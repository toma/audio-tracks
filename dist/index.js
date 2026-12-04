import { finite, SampleClock } from "./clock.js";
import { MarkerQueue } from "./markers.js";
import { PcmRing } from "./pcm-ring.js";
import { pcm16Wav } from "./wav.js";
export { pcm16Wav };
/** A bounded PCM16 timeline for named, independently editable mono sources. No I/O or implicit clock. */
export class AudioTracks {
    #clock;
    #tracks = new Map();
    #marks = new MarkerQueue();
    constructor({ tracks, sampleRate, capacityMs, startMs = 0, }) {
        if (!tracks.length ||
            tracks.some((n) => typeof n !== "string" || !n) ||
            new Set(tracks).size !== tracks.length)
            throw new RangeError("Track names must be nonempty and unique");
        this.#clock = new SampleClock(sampleRate, capacityMs, startMs, tracks.length);
        for (const name of tracks)
            this.#tracks.set(name, new PcmRing(this.capacityFrames));
    }
    get sampleRate() {
        return this.#clock.rate;
    }
    get startMs() {
        return this.#clock.time(0);
    }
    get capacityFrames() {
        return this.#clock.capacity;
    }
    get byteLength() {
        return (this.capacityFrames * this.#tracks.size * Int16Array.BYTES_PER_ELEMENT);
    }
    #get(name) {
        const source = this.#tracks.get(name);
        if (!source)
            throw new RangeError(`Unknown track: ${name}`);
        return source;
    }
    endMs(track) {
        return this.#clock.time(this.#get(track).end);
    }
    /** Overwrite only the addressed samples; late arrivals do not shorten a track. */
    insert(track, pcm, atMs) {
        this.#get(track).write(this.#clock.offset(atMs), pcm);
    }
    /** Append on the sample clock, without accumulating packet-duration rounding. */
    append(track, pcm) {
        const source = this.#get(track);
        source.write(source.end, pcm);
    }
    /** Copy [startMs, endMs); gaps and discarded frames read as silence. */
    sample(track, startMs, endMs) {
        const { start, length } = this.#clock.window(startMs, endMs);
        return this.#get(track).read(start, length);
    }
    /** Sum selected sources with linear gains; round and saturate once, after mixing. */
    mix(startMs, endMs, tracks) {
        const { start, length } = this.#clock.window(startMs, endMs);
        const sum = new Float64Array(length);
        if (tracks === undefined) {
            for (const source of this.#tracks.values())
                source.addTo(sum, start, 1);
        }
        else {
            for (const { track, gain = 1 } of tracks)
                this.#get(track).addTo(sum, start, finite(gain, "gain"));
        }
        return Int16Array.from(sum, (n) => Math.min(32767, Math.max(-32768, Math.round(n))));
    }
    /** Render a mono mix (default) or isolate a named source on each stereo channel. */
    renderWav(startMs, endMs, layout = { mode: "mix" }) {
        if (layout.mode === "mix")
            return pcm16Wav([this.mix(startMs, endMs, layout.tracks)], this.sampleRate);
        if (layout.mode === "stereo")
            return pcm16Wav([
                this.sample(layout.left, startMs, endMs),
                this.sample(layout.right, startMs, endMs),
            ], this.sampleRate);
        throw new RangeError("Unknown WAV layout");
    }
    /** Remove a track's tail, optionally retaining a linear fade starting at the cut. */
    clearAfter(track, atMs, fadeMs = 0) {
        if (finite(fadeMs, "fadeMs") < 0)
            throw new RangeError("Negative fade");
        this.#get(track).cut(this.#clock.offset(atMs), Math.round((fadeMs * this.sampleRate) / 1000));
    }
    mark(track, value, atMs = this.endMs(track)) {
        this.#get(track);
        if (finite(atMs, "atMs") < this.startMs)
            throw new RangeError("Mark precedes retained audio");
        this.#marks.push(track, value, atMs);
    }
    /** Drain due markers exactly once; equal times retain their insertion order. */
    popMarks(throughMs, track) {
        if (track !== undefined)
            this.#get(track);
        return this.#marks.drain(finite(throughMs, "throughMs"), track);
    }
    clearMarksAtOrAfter(track, atMs) {
        this.#get(track);
        return this.#marks.cancel(track, finite(atMs, "atMs"));
    }
    /** Drop the prefix from all rings. Export it first to keep a complete recording. */
    compact(beforeMs) {
        const frames = this.#clock.offset(beforeMs);
        if (frames <= 0)
            return;
        for (const source of this.#tracks.values())
            source.discard(frames);
        this.#clock.advance(frames);
        this.#marks.discardBefore(this.startMs);
    }
}

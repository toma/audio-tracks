export { pcm16Wav } from "./wav.js";
function finite(value, label) {
    if (!Number.isFinite(value))
        throw new RangeError(`${label} must be finite`);
    return value;
}
/** A bounded, interleaved PCM16 timeline. One instance per call; no implicit clock or I/O. */
export class CallTracks {
    sampleRate;
    #names;
    #positions = new Map();
    #ends;
    #samples;
    #frames;
    #origin;
    #marks = [];
    constructor({ tracks, sampleRate, capacityMs, startMs = 0, }) {
        if (!Number.isSafeInteger(sampleRate) ||
            sampleRate < 1 ||
            sampleRate > 192000)
            throw new RangeError("sampleRate must be 1–192000 Hz");
        if (!tracks.length ||
            tracks.some((name) => typeof name !== "string" || !name) ||
            new Set(tracks).size !== tracks.length)
            throw new Error("Track names must be nonempty and unique");
        this.sampleRate = sampleRate;
        this.#names = [...tracks];
        this.#origin = finite(startMs, "startMs");
        this.#frames = Math.ceil((finite(capacityMs, "capacityMs") * sampleRate) / 1000);
        const slots = this.#frames * tracks.length;
        if (this.#frames < 1 || !Number.isSafeInteger(slots) || slots > 0x3fffffff)
            throw new RangeError("Invalid PCM capacity");
        this.#samples = new Int16Array(slots);
        this.#ends = tracks.map(() => 0);
        tracks.forEach((name, i) => this.#positions.set(name, i));
    }
    get startMs() {
        return this.#origin;
    }
    get capacityFrames() {
        return this.#frames;
    }
    get byteLength() {
        return this.#samples.byteLength;
    }
    #index(name) {
        const index = this.#positions.get(name);
        if (index === undefined)
            throw new Error(`Unknown track: ${name}`);
        return index;
    }
    #frame(atMs) {
        const frame = ((finite(atMs, "timestamp") - this.#origin) * this.sampleRate) / 1000;
        // Snap only numerical roundoff at a sample boundary, not arbitrary sub-frame times.
        const nearest = Math.round(frame);
        return Math.abs(frame - nearest) <= 1e-8 ? nearest : Math.floor(frame);
    }
    #time(frame) {
        return this.#origin + (frame * 1000) / this.sampleRate;
    }
    endMs(track) {
        return this.#time(this.#ends[this.#index(track)]);
    }
    #write(index, frame, pcm) {
        if (frame < 0 || frame + pcm.length > this.#frames)
            throw new RangeError("Audio outside the timeline; export and compact first");
        if (!pcm.length)
            return;
        const stride = this.#names.length;
        for (let i = 0, to = frame * stride + index; i < pcm.length; i++, to += stride)
            this.#samples[to] = pcm[i];
        this.#ends[index] = Math.max(this.#ends[index], frame + pcm.length);
    }
    /** Overwrite exactly this interval; a late packet does not shorten a track. */
    insert(track, pcm, atMs) {
        this.#write(this.#index(track), this.#frame(atMs), pcm);
    }
    /** Append on the sample clock, without cumulative timestamp rounding. */
    append(track, pcm) {
        const i = this.#index(track);
        this.#write(i, this.#ends[i], pcm);
    }
    /** Half-open [start, end). Unwritten or discarded frames read as zero. */
    sample(track, startMs, endMs) {
        const index = this.#index(track);
        const start = this.#frame(startMs), end = this.#frame(endMs);
        if (endMs < startMs || end - start > this.#frames)
            throw new RangeError("Invalid or oversized sample window");
        const output = new Int16Array(end - start);
        const stop = Math.min(this.#ends[index], end);
        for (let i = Math.max(0, start); i < stop; i++)
            output[i - start] = this.#samples[i * this.#names.length + index];
        return output;
    }
    /** Sum weighted tracks and saturate once, after mixing. Gains are linear, not decibels. */
    mix(startMs, endMs, tracks = this.#names.map((track) => ({ track }))) {
        const start = this.#frame(startMs), end = this.#frame(endMs);
        if (endMs < startMs || end - start > this.#frames)
            throw new RangeError("Invalid or oversized mix window");
        const sums = new Float64Array(end - start);
        for (const { track, gain = 1 } of tracks) {
            finite(gain, "gain");
            const samples = this.sample(track, startMs, endMs);
            for (let i = 0; i < samples.length; i++)
                sums[i] += samples[i] * gain;
        }
        return Int16Array.from(sums, (value) => Math.min(32767, Math.max(-32768, Math.round(value))));
    }
    /** Keep an optional fade starting at the cut. Marks are independent; clear them explicitly. */
    clearAfter(track, atMs, fadeMs = 0) {
        if (finite(fadeMs, "fadeMs") < 0)
            throw new RangeError("Negative fade");
        const index = this.#index(track), end = this.#ends[index];
        const start = Math.max(0, this.#frame(atMs));
        if (start >= end)
            return;
        const length = Math.min(end - start, Math.round((fadeMs * this.sampleRate) / 1000));
        for (let i = start; i < end; i++) {
            const p = i * this.#names.length + index;
            this.#samples[p] =
                i - start < length && length > 1
                    ? Math.round(this.#samples[p] * (1 - (i - start) / (length - 1)))
                    : 0;
        }
        this.#ends[index] = start + length;
    }
    mark(track, value, atMs = this.endMs(track)) {
        this.#index(track);
        if (finite(atMs, "atMs") < this.#origin)
            throw new RangeError("Mark precedes retained audio");
        this.#marks.push({ track, atMs, value });
    }
    /** Drain due marks in chronological order; equal times retain insertion order. */
    popMarks(throughMs, track) {
        finite(throughMs, "throughMs");
        if (track !== undefined)
            this.#index(track);
        const due = [], keep = [];
        for (const mark of this.#marks)
            ((track === undefined || mark.track === track) && mark.atMs <= throughMs
                ? due
                : keep).push(mark);
        this.#marks = keep;
        return due.sort((a, b) => a.atMs - b.atMs);
    }
    clearMarksAtOrAfter(track, atMs) {
        this.#index(track);
        finite(atMs, "atMs");
        const before = this.#marks.length;
        this.#marks = this.#marks.filter((mark) => mark.track !== track || mark.atMs < atMs);
        return before - this.#marks.length;
    }
    /** Reclaim storage in place. Export the prefix first if you need a complete recording. */
    compact(beforeMs) {
        const frames = this.#frame(beforeMs);
        if (frames <= 0)
            return;
        const slots = Math.min(frames, this.#frames) * this.#names.length;
        this.#samples.copyWithin(0, slots);
        this.#samples.fill(0, this.#samples.length - slots);
        this.#origin = this.#time(frames);
        for (let i = 0; i < this.#ends.length; i++)
            this.#ends[i] = Math.max(0, this.#ends[i] - frames);
        this.#marks = this.#marks.filter((mark) => mark.atMs >= this.#origin);
    }
}

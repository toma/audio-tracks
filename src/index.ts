export { pcm16Wav } from "./wav.js";

export interface CallTracksOptions<N extends string> {
  tracks: readonly N[];
  sampleRate: number;
  capacityMs: number;
  /** All times use the same millisecond clock; zero is convenient for replay. */
  startMs?: number;
}
export interface TrackMark<N extends string, M> {
  track: N;
  atMs: number;
  value: M;
}
export interface MixTrack<N extends string> {
  track: N;
  gain?: number;
}

function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value;
}

/** A bounded, interleaved PCM16 timeline. One instance per call; no implicit clock or I/O. */
export class CallTracks<N extends string = string, M = string> {
  readonly sampleRate: number;
  readonly #names: N[];
  readonly #positions = new Map<N, number>();
  readonly #ends: number[];
  readonly #samples: Int16Array;
  readonly #frames: number;
  #origin: number;
  #marks: TrackMark<N, M>[] = [];

  constructor({
    tracks,
    sampleRate,
    capacityMs,
    startMs = 0,
  }: CallTracksOptions<N>) {
    if (
      !Number.isSafeInteger(sampleRate) ||
      sampleRate < 1 ||
      sampleRate > 192000
    )
      throw new RangeError("sampleRate must be 1–192000 Hz");
    if (
      !tracks.length ||
      tracks.some((name) => typeof name !== "string" || !name) ||
      new Set(tracks).size !== tracks.length
    )
      throw new Error("Track names must be nonempty and unique");
    this.sampleRate = sampleRate;
    this.#names = [...tracks];
    this.#origin = finite(startMs, "startMs");
    this.#frames = Math.ceil(
      (finite(capacityMs, "capacityMs") * sampleRate) / 1000,
    );
    const slots = this.#frames * tracks.length;
    if (this.#frames < 1 || !Number.isSafeInteger(slots) || slots > 0x3fffffff)
      throw new RangeError("Invalid PCM capacity");
    this.#samples = new Int16Array(slots);
    this.#ends = tracks.map(() => 0);
    tracks.forEach((name, i) => this.#positions.set(name, i));
  }

  get startMs(): number {
    return this.#origin;
  }
  get capacityFrames(): number {
    return this.#frames;
  }
  get byteLength(): number {
    return this.#samples.byteLength;
  }

  #index(name: N): number {
    const index = this.#positions.get(name);
    if (index === undefined) throw new Error(`Unknown track: ${name}`);
    return index;
  }

  #frame(atMs: number): number {
    const frame =
      ((finite(atMs, "timestamp") - this.#origin) * this.sampleRate) / 1000;
    // Snap only numerical roundoff at a sample boundary, not arbitrary sub-frame times.
    const nearest = Math.round(frame);
    return Math.abs(frame - nearest) <= 1e-8 ? nearest : Math.floor(frame);
  }

  #time(frame: number): number {
    return this.#origin + (frame * 1000) / this.sampleRate;
  }

  endMs(track: N): number {
    return this.#time(this.#ends[this.#index(track)]);
  }

  #write(index: number, frame: number, pcm: Int16Array): void {
    if (frame < 0 || frame + pcm.length > this.#frames)
      throw new RangeError(
        "Audio outside the timeline; export and compact first",
      );
    if (!pcm.length) return;
    const stride = this.#names.length;
    for (
      let i = 0, to = frame * stride + index;
      i < pcm.length;
      i++, to += stride
    )
      this.#samples[to] = pcm[i];
    this.#ends[index] = Math.max(this.#ends[index], frame + pcm.length);
  }

  /** Overwrite exactly this interval; a late packet does not shorten a track. */
  insert(track: N, pcm: Int16Array, atMs: number): void {
    this.#write(this.#index(track), this.#frame(atMs), pcm);
  }

  /** Append on the sample clock, without cumulative timestamp rounding. */
  append(track: N, pcm: Int16Array): void {
    const i = this.#index(track);
    this.#write(i, this.#ends[i], pcm);
  }

  /** Half-open [start, end). Unwritten or discarded frames read as zero. */
  sample(track: N, startMs: number, endMs: number): Int16Array {
    const index = this.#index(track);
    const start = this.#frame(startMs),
      end = this.#frame(endMs);
    if (endMs < startMs || end - start > this.#frames)
      throw new RangeError("Invalid or oversized sample window");
    const output = new Int16Array(end - start);
    const stop = Math.min(this.#ends[index], end);
    for (let i = Math.max(0, start); i < stop; i++)
      output[i - start] = this.#samples[i * this.#names.length + index];
    return output;
  }

  /** Sum weighted tracks and saturate once, after mixing. Gains are linear, not decibels. */
  mix(
    startMs: number,
    endMs: number,
    tracks: readonly MixTrack<N>[] = this.#names.map((track) => ({ track })),
  ): Int16Array {
    const start = this.#frame(startMs),
      end = this.#frame(endMs);
    if (endMs < startMs || end - start > this.#frames)
      throw new RangeError("Invalid or oversized mix window");
    const sums = new Float64Array(end - start);
    for (const { track, gain = 1 } of tracks) {
      finite(gain, "gain");
      const samples = this.sample(track, startMs, endMs);
      for (let i = 0; i < samples.length; i++) sums[i] += samples[i] * gain;
    }
    return Int16Array.from(sums, (value) =>
      Math.min(32767, Math.max(-32768, Math.round(value))),
    );
  }

  /** Keep an optional fade starting at the cut. Marks are independent; clear them explicitly. */
  clearAfter(track: N, atMs: number, fadeMs = 0): void {
    if (finite(fadeMs, "fadeMs") < 0) throw new RangeError("Negative fade");
    const index = this.#index(track),
      end = this.#ends[index];
    const start = Math.max(0, this.#frame(atMs));
    if (start >= end) return;
    const length = Math.min(
      end - start,
      Math.round((fadeMs * this.sampleRate) / 1000),
    );
    for (let i = start; i < end; i++) {
      const p = i * this.#names.length + index;
      this.#samples[p] =
        i - start < length && length > 1
          ? Math.round(this.#samples[p] * (1 - (i - start) / (length - 1)))
          : 0;
    }
    this.#ends[index] = start + length;
  }

  mark(track: N, value: M, atMs = this.endMs(track)): void {
    this.#index(track);
    if (finite(atMs, "atMs") < this.#origin)
      throw new RangeError("Mark precedes retained audio");
    this.#marks.push({ track, atMs, value });
  }

  /** Drain due marks in chronological order; equal times retain insertion order. */
  popMarks(throughMs: number, track?: N): TrackMark<N, M>[] {
    finite(throughMs, "throughMs");
    if (track !== undefined) this.#index(track);
    const due: TrackMark<N, M>[] = [],
      keep: TrackMark<N, M>[] = [];
    for (const mark of this.#marks)
      ((track === undefined || mark.track === track) && mark.atMs <= throughMs
        ? due
        : keep
      ).push(mark);
    this.#marks = keep;
    return due.sort((a, b) => a.atMs - b.atMs);
  }

  clearMarksAtOrAfter(track: N, atMs: number): number {
    this.#index(track);
    finite(atMs, "atMs");
    const before = this.#marks.length;
    this.#marks = this.#marks.filter(
      (mark) => mark.track !== track || mark.atMs < atMs,
    );
    return before - this.#marks.length;
  }

  /** Reclaim storage in place. Export the prefix first if you need a complete recording. */
  compact(beforeMs: number): void {
    const frames = this.#frame(beforeMs);
    if (frames <= 0) return;
    const slots = Math.min(frames, this.#frames) * this.#names.length;
    this.#samples.copyWithin(0, slots);
    this.#samples.fill(0, this.#samples.length - slots);
    this.#origin = this.#time(frames);
    for (let i = 0; i < this.#ends.length; i++)
      this.#ends[i] = Math.max(0, this.#ends[i] - frames);
    this.#marks = this.#marks.filter((mark) => mark.atMs >= this.#origin);
  }
}

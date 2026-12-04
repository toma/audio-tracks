/** One mono track. Offsets are relative to the shared retained window, not wall time. */
export class PcmRing {
  readonly #pcm: Int16Array;
  #head = 0;
  #end = 0;

  constructor(capacity: number) {
    this.#pcm = new Int16Array(capacity);
  }

  get end(): number {
    return this.#end;
  }

  /** Visit at most two contiguous pieces of a valid logical [start, end) range. */
  #pieces(
    start: number,
    end: number,
    visit: (physical: number, count: number, logical: number) => void,
  ): void {
    if (start >= end) return;
    const capacity = this.#pcm.length;
    const pos = (this.#head + start) % capacity;
    const count = Math.min(end - start, capacity - pos);
    visit(pos, count, start);
    if (count < end - start) visit(0, end - start - count, start + count);
  }

  write(start: number, input: Int16Array): void {
    const end = start + input.length;
    if (start < 0 || end > this.#pcm.length)
      throw new RangeError(
        "Audio outside the timeline; export and compact first",
      );
    if (!input.length) return;
    this.#pieces(start, end, (pos, count, logical) => {
      const from = logical - start;
      this.#pcm.set(input.subarray(from, from + count), pos);
    });
    this.#end = Math.max(this.#end, end);
  }

  read(start: number, length: number): Int16Array {
    const out = new Int16Array(length);
    this.#pieces(
      Math.max(0, start),
      Math.min(this.#end, start + length),
      (pos, count, logical) => {
        out.set(this.#pcm.subarray(pos, pos + count), logical - start);
      },
    );
    return out;
  }

  /** Accumulate directly into the mix; no per-track output copy or intermediate clipping. */
  addTo(out: Float64Array, start: number, gain: number): void {
    this.#pieces(
      Math.max(0, start),
      Math.min(this.#end, start + out.length),
      (pos, count, logical) => {
        const dst = logical - start;
        for (let i = 0; i < count; i++)
          out[dst + i] += this.#pcm[pos + i] * gain;
      },
    );
  }

  cut(start: number, fadeFrames: number): void {
    const from = Math.max(0, start);
    if (from >= this.#end) return;
    const fade = Math.min(fadeFrames, this.#end - from);
    this.#pieces(from, from + fade, (pos, count, logical) => {
      for (let i = 0; i < count; i++) {
        const gain = fade <= 1 ? 0 : 1 - (logical + i - from) / (fade - 1);
        this.#pcm[pos + i] = Math.round(this.#pcm[pos + i] * gain);
      }
    });
    this.#zero(from + fade, this.#end);
    this.#end = from + fade;
  }

  #zero(start: number, end: number): void {
    this.#pieces(start, end, (pos, count) =>
      this.#pcm.fill(0, pos, pos + count),
    );
  }

  discard(frames: number): void {
    if (frames >= this.#pcm.length) {
      this.#pcm.fill(0);
      this.#head = this.#end = 0;
      return;
    }
    // Clear the freed slots only. Retained samples never move or leak into a new gap.
    this.#zero(0, frames);
    this.#head = (this.#head + frames) % this.#pcm.length;
    this.#end = Math.max(0, this.#end - frames);
  }
}

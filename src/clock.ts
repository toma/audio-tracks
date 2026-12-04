/** Translate one external millisecond clock to integer PCM frames. */
export class SampleClock {
  readonly rate: number;
  readonly capacity: number;
  readonly #zero: number;
  #first = 0;

  constructor(
    rate: number,
    capacityMs: number,
    startMs: number,
    tracks: number,
  ) {
    if (!Number.isSafeInteger(rate) || rate < 1 || rate > 192000)
      throw new RangeError("sampleRate must be 1–192000 Hz");
    const frames = Math.ceil((finite(capacityMs, "capacityMs") * rate) / 1000);
    const slots = frames * tracks;
    if (frames < 1 || !Number.isSafeInteger(slots) || slots > 0x3fffffff)
      throw new RangeError("Invalid PCM capacity");
    this.rate = rate;
    this.capacity = frames;
    this.#zero = finite(startMs, "startMs");
  }

  /** Offset relative to the retained window. Only numerical noise is snapped. */
  offset(ms: number): number {
    const raw = ((finite(ms, "timestamp") - this.#zero) * this.rate) / 1000;
    const nearest = Math.round(raw);
    const absolute =
      Math.abs(raw - nearest) <= 1e-8 ? nearest : Math.floor(raw);
    const relative = absolute - this.#first;
    if (!Number.isSafeInteger(absolute) || !Number.isSafeInteger(relative))
      throw new RangeError("Timestamp outside the supported frame range");
    return relative;
  }

  time(offset: number): number {
    return this.#zero + ((this.#first + offset) * 1000) / this.rate;
  }

  window(startMs: number, endMs: number): { start: number; length: number } {
    const start = this.offset(startMs);
    const length = this.offset(endMs) - start;
    if (endMs < startMs || length > this.capacity)
      throw new RangeError("Invalid or oversized sample window");
    return { start, length };
  }

  advance(frames: number): void {
    // Keep an integer origin; repeated compaction must not accumulate fractional ms.
    this.#first += frames;
  }
}

export function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value;
}

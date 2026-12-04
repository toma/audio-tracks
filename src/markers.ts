export interface TrackMark<N extends string, M> {
  track: N;
  atMs: number;
  value: M;
}

/** Marker lifetime is explicit: an audio cut need not invalidate every application cue. */
export class MarkerQueue<N extends string, M> {
  #items: TrackMark<N, M>[] = [];

  push(track: N, value: M, atMs: number): void {
    this.#items.push({ track, value, atMs });
  }

  drain(throughMs: number, track?: N): TrackMark<N, M>[] {
    const due: TrackMark<N, M>[] = [],
      keep: TrackMark<N, M>[] = [];
    for (const mark of this.#items)
      ((track === undefined || track === mark.track) && mark.atMs <= throughMs
        ? due
        : keep
      ).push(mark);
    this.#items = keep;
    return due.sort((a, b) => a.atMs - b.atMs); // stable for equal timestamps
  }

  cancel(track: N, atMs: number): number {
    const before = this.#items.length;
    this.#items = this.#items.filter(
      (mark) => mark.track !== track || mark.atMs < atMs,
    );
    return before - this.#items.length;
  }

  discardBefore(atMs: number): void {
    this.#items = this.#items.filter((mark) => mark.atMs >= atMs);
  }
}

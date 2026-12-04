/** Marker lifetime is explicit: an audio cut need not invalidate every application cue. */
export class MarkerQueue {
    #items = [];
    push(track, value, atMs) {
        this.#items.push({ track, value, atMs });
    }
    drain(throughMs, track) {
        const due = [], keep = [];
        for (const mark of this.#items)
            ((track === undefined || track === mark.track) && mark.atMs <= throughMs
                ? due
                : keep).push(mark);
        this.#items = keep;
        return due.sort((a, b) => a.atMs - b.atMs); // stable for equal timestamps
    }
    cancel(track, atMs) {
        const before = this.#items.length;
        this.#items = this.#items.filter((mark) => mark.track !== track || mark.atMs < atMs);
        return before - this.#items.length;
    }
    discardBefore(atMs) {
        this.#items = this.#items.filter((mark) => mark.atMs >= atMs);
    }
}

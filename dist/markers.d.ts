export interface TrackMark<N extends string, M> {
    track: N;
    atMs: number;
    value: M;
}
/** Marker lifetime is explicit: an audio cut need not invalidate every application cue. */
export declare class MarkerQueue<N extends string, M> {
    #private;
    push(track: N, value: M, atMs: number): void;
    drain(throughMs: number, track?: N): TrackMark<N, M>[];
    cancel(track: N, atMs: number): number;
    discardBefore(atMs: number): void;
}

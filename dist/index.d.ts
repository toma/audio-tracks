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
/** A bounded, interleaved PCM16 timeline. One instance per call; no implicit clock or I/O. */
export declare class CallTracks<N extends string = string, M = string> {
    #private;
    readonly sampleRate: number;
    constructor({ tracks, sampleRate, capacityMs, startMs, }: CallTracksOptions<N>);
    get startMs(): number;
    get capacityFrames(): number;
    get byteLength(): number;
    endMs(track: N): number;
    /** Overwrite exactly this interval; a late packet does not shorten a track. */
    insert(track: N, pcm: Int16Array, atMs: number): void;
    /** Append on the sample clock, without cumulative timestamp rounding. */
    append(track: N, pcm: Int16Array): void;
    /** Half-open [start, end). Unwritten or discarded frames read as zero. */
    sample(track: N, startMs: number, endMs: number): Int16Array;
    /** Sum weighted tracks and saturate once, after mixing. Gains are linear, not decibels. */
    mix(startMs: number, endMs: number, tracks?: readonly MixTrack<N>[]): Int16Array;
    /** Keep an optional fade starting at the cut. Marks are independent; clear them explicitly. */
    clearAfter(track: N, atMs: number, fadeMs?: number): void;
    mark(track: N, value: M, atMs?: number): void;
    /** Drain due marks in chronological order; equal times retain insertion order. */
    popMarks(throughMs: number, track?: N): TrackMark<N, M>[];
    clearMarksAtOrAfter(track: N, atMs: number): number;
    /** Reclaim storage in place. Export the prefix first if you need a complete recording. */
    compact(beforeMs: number): void;
}

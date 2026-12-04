import { type TrackMark } from "./markers.js";
import { pcm16Wav } from "./wav.js";
export { pcm16Wav };
export type { TrackMark };
export interface AudioTracksOptions<N extends string = string> {
    tracks: readonly N[];
    sampleRate: number;
    capacityMs: number;
    /** All timestamps share this clock, in milliseconds. Use zero for a replay. */
    startMs?: number;
}
export interface MixTrack<N extends string = string> {
    track: N;
    gain?: number;
}
export type WavLayout<N extends string = string> = {
    mode: "mix";
    tracks?: readonly MixTrack<N>[];
} | {
    mode: "stereo";
    left: N;
    right: N;
};
/** A bounded PCM16 timeline for named, independently editable mono sources. No I/O or implicit clock. */
export declare class AudioTracks<N extends string = string, M = string> {
    #private;
    constructor({ tracks, sampleRate, capacityMs, startMs, }: AudioTracksOptions<N>);
    get sampleRate(): number;
    get startMs(): number;
    get capacityFrames(): number;
    get byteLength(): number;
    endMs(track: N): number;
    /** Overwrite only the addressed samples; late arrivals do not shorten a track. */
    insert(track: N, pcm: Int16Array, atMs: number): void;
    /** Append on the sample clock, without accumulating packet-duration rounding. */
    append(track: N, pcm: Int16Array): void;
    /** Copy [startMs, endMs); gaps and discarded frames read as silence. */
    sample(track: N, startMs: number, endMs: number): Int16Array;
    /** Sum selected sources with linear gains; round and saturate once, after mixing. */
    mix(startMs: number, endMs: number, tracks?: readonly MixTrack<N>[]): Int16Array;
    /** Render a mono mix (default) or isolate a named source on each stereo channel. */
    renderWav(startMs: number, endMs: number, layout?: WavLayout<N>): Uint8Array;
    /** Remove a track's tail, optionally retaining a linear fade starting at the cut. */
    clearAfter(track: N, atMs: number, fadeMs?: number): void;
    mark(track: N, value: M, atMs?: number): void;
    /** Drain due markers exactly once; equal times retain their insertion order. */
    popMarks(throughMs: number, track?: N): TrackMark<N, M>[];
    clearMarksAtOrAfter(track: N, atMs: number): number;
    /** Drop the prefix from all rings. Export it first to keep a complete recording. */
    compact(beforeMs: number): void;
}

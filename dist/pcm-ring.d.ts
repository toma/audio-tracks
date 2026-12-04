/** One mono track. Offsets are relative to the shared retained window, not wall time. */
export declare class PcmRing {
    #private;
    constructor(capacity: number);
    get end(): number;
    write(start: number, input: Int16Array): void;
    read(start: number, length: number): Int16Array;
    /** Accumulate directly into the mix; no per-track output copy or intermediate clipping. */
    addTo(out: Float64Array, start: number, gain: number): void;
    cut(start: number, fadeFrames: number): void;
    discard(frames: number): void;
}

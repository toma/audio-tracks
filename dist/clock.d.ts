/** Translate one external millisecond clock to integer PCM frames. */
export declare class SampleClock {
    #private;
    readonly rate: number;
    readonly capacity: number;
    constructor(rate: number, capacityMs: number, startMs: number, tracks: number);
    /** Offset relative to the retained window. Only numerical noise is snapped. */
    offset(ms: number): number;
    time(offset: number): number;
    window(startMs: number, endMs: number): {
        start: number;
        length: number;
    };
    advance(frames: number): void;
}
export declare function finite(value: number, label: string): number;

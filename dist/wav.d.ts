/** Wrap equally long PCM16 channels in a RIFF/WAVE file, interleaved in the supplied order. */
export declare function pcm16Wav(channels: readonly Int16Array[], rate: number): Uint8Array;

/** Wrap equally long PCM16 channels in a RIFF/WAVE file, interleaved in the supplied order. */
export function pcm16Wav(channels, rate) {
    const frames = channels[0]?.length ?? 0;
    if (!channels.length ||
        channels.length > 2 ||
        channels.some((ch) => ch.length !== frames))
        throw new RangeError("Expected one or two equal-length channels");
    if (!Number.isSafeInteger(rate) || rate < 1 || rate > 192000)
        throw new RangeError("Invalid sample rate");
    const stride = channels.length * 2, size = frames * stride;
    if (size + 36 > 0xffffffff)
        throw new RangeError("Too large for RIFF/WAVE");
    const bytes = new Uint8Array(44 + size), view = new DataView(bytes.buffer);
    const text = (at, tag) => bytes.set(new TextEncoder().encode(tag), at);
    text(0, "RIFF");
    view.setUint32(4, size + 36, true);
    text(8, "WAVE");
    text(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels.length, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * stride, true);
    view.setUint16(32, stride, true);
    view.setUint16(34, 16, true);
    text(36, "data");
    view.setUint32(40, size, true);
    for (let f = 0, at = 44; f < frames; f++) {
        for (const channel of channels) {
            view.setInt16(at, channel[f], true);
            at += 2;
        }
    }
    return bytes;
}

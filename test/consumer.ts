import {
  AudioTracks,
  pcm16Wav,
  type AudioTracksOptions,
  type MixTrack,
  type TrackMark,
  type WavLayout,
} from "@toma.com/audio-tracks";

type Source = "mic" | "music";
const setup: AudioTracksOptions<Source> = {
  tracks: ["mic", "music"],
  sampleRate: 48000,
  capacityMs: 200,
};
const t = new AudioTracks<Source, { cue: number }>(setup);
const weights: MixTrack<Source>[] = [{ track: "mic", gain: 0.5 }];
const stereo: WavLayout<Source> = {
  mode: "stereo",
  left: "mic",
  right: "music",
};
t.insert("music", Int16Array.of(12), 5);
t.mark("mic", { cue: 2 });
const marks: TrackMark<Source, { cue: number }>[] = t.popMarks(10);
const outputs: Uint8Array[] = [
  t.renderWav(0, 10, stereo),
  t.renderWav(0, 10, { mode: "mix", tracks: weights }),
  pcm16Wav([t.mix(0, 10)], t.sampleRate),
];
void [marks, outputs];
// @ts-expect-error unknown track name
t.append("voice", Int16Array.of(0));
// @ts-expect-error missing the right stereo source
t.renderWav(0, 10, { mode: "stereo", left: "mic" });
// @ts-expect-error cue payload is not a string
t.mark("mic", "wrong");

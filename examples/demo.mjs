import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CallTracks, pcm16Wav } from "@toma.com/call-tracks";

const rate = 8000;
const tone = (hz, ms) =>
  Int16Array.from({ length: (rate * ms) / 1000 }, (_, i) =>
    Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / rate)),
  );
const call = new CallTracks({
  tracks: ["caller", "agent"],
  sampleRate: rate,
  capacityMs: 1500,
});
call.insert("agent", tone(500, 1000), 0);
call.insert("caller", tone(750, 500), 600);
call.mark("agent", "greeting-completed", 1000);
call.clearAfter("agent", 600, 5);
call.clearMarksAtOrAfter("agent", 600);
console.log(
  `Agent stops at ${call.endMs("agent")} ms; caller at ${call.endMs("caller")} ms; ${call.popMarks(1500).length} completed marks.`,
);
if (process.argv[2]) {
  await mkdir(process.argv[2], { recursive: true });
  const channels = ["caller", "agent"].map((track) =>
    call.sample(track, 0, 1200),
  );
  await writeFile(
    join(process.argv[2], "separate.wav"),
    pcm16Wav(channels, rate),
  );
  await writeFile(
    join(process.argv[2], "mix.wav"),
    pcm16Wav([call.mix(0, 1200)], rate),
  );
}

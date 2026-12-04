import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { makeSession, renderMs } from "./session.mjs";

const { audio, cancelled } = makeSession();
console.log(
  `Mic: 600–${audio.endMs("mic")} ms; music fades to silence by ${audio.endMs("music")} ms. Cancelled ${cancelled} music cue.`,
);
if (process.argv[2]) {
  const dir = process.argv[2];
  await mkdir(dir, { recursive: true });
  await Promise.all([
    writeFile(
      join(dir, "separate.wav"),
      audio.renderWav(0, renderMs, {
        mode: "stereo",
        left: "mic",
        right: "music",
      }),
    ),
    writeFile(join(dir, "mix.wav"), audio.renderWav(0, renderMs)),
  ]);
}

// Render the README waveforms from the demonstration's actual PCM samples, not decorative paths.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  makeSession,
  cueMs,
  fadeMs,
  musicEndMs,
  renderMs,
} from "./session.mjs";

const { audio, planned } = makeSession();
const mic = audio.sample("mic", 0, renderMs),
  music = audio.sample("music", 0, renderMs);
const green = "#0c7366",
  blue = "#245b9e",
  purple = "#6b3e91",
  text = "#172d36",
  muted = "#465d66";
const width = 880,
  left = 152,
  right = 836;
const label = (
  x,
  y,
  value,
  size = 16,
  color = text,
  weight = 400,
  anchor = "start",
) =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${value}</text>`;
const line = (x1, y1, x2, y2, color, extra = "") =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" ${extra}/>`;
const scale = (ms, from, to) =>
  Math.round(left + ((ms - from) * (right - left)) / (to - from));
function grid(ticks, from, to, top, bottom) {
  return ticks
    .map((ms) => {
      const x = scale(ms, from, to);
      return (
        line(x, top, x, bottom, "#dce5e7") +
        label(x, bottom + 20, `${ms} ms`, 13, muted, 500, "middle")
      );
    })
    .join("\n");
}
// One vertical peak range per 4 px. Silence stays on the center line. All lanes share a scale.
function lane(name, sub, samples, from, to, y, color) {
  const cols = Math.floor((right - left) / 4),
    begin = Math.round((samples.length * from) / renderMs),
    end = Math.round((samples.length * to) / renderMs);
  const paths = [];
  for (let c = 0; c < cols; c++) {
    const a = begin + Math.floor(((end - begin) * c) / cols),
      b = begin + Math.floor(((end - begin) * (c + 1)) / cols);
    let min = 0,
      max = 0;
    for (let i = a; i < b; i++) {
      min = Math.min(min, samples[i]);
      max = Math.max(max, samples[i]);
    }
    if (min !== 0 || max !== 0)
      paths.push(
        `M${left + 2 + c * 4} ${y - Math.round(max / 950)}V${y - Math.round(min / 950)}`,
      );
  }
  return [
    label(30, y - 2, name, 17, color, 700),
    label(30, y + 15, sub, 12, muted),
    line(left, y, right, y, "#9aafb5"),
    `<path d="${paths.join(" ")}" fill="none" stroke="${color}" stroke-width="2.6"/>`,
  ].join("\n");
}
const shell = (
  title,
  desc,
  height,
  body,
) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
<title id="title">${title}</title><desc id="desc">${desc}</desc>
<rect width="${width}" height="${height}" rx="16" fill="#f7faf9"/>
<g font-family="system-ui, -apple-system, sans-serif">${body}</g></svg>\n`;
const title = (n, h, sub) =>
  [
    label(28, 29, n, 12, green, 700),
    label(28, 62, h, 26, text, 700),
    label(28, 87, sub, 15, muted),
  ].join("\n");
const sync = shell(
  "Two sources on one clock",
  "Music starts at zero. The mic starts at 600 ms. The mix contains both during their 50 ms overlap; the sources remain separate.",
  332,
  [
    title(
      "01  /  ALIGN",
      "Two sources, one clock",
      "A late packet belongs at its timestamp, not at the end of the last packet.",
    ),
    `<rect x="${scale(cueMs, 0, renderMs)}" y="105" width="${scale(cueMs + fadeMs, 0, renderMs) - scale(cueMs, 0, renderMs)}" height="157" fill="#f7dfb3"/>`,
    grid([0, 300, 600, 900, 1200], 0, renderMs, 104, 264),
    lane("Music", "intro bed", music, 0, renderMs, 134, blue),
    lane("Mic", "host cue", mic, 0, renderMs, 188, green),
    lane(
      "Mono mix",
      "both sources",
      audio.mix(0, renderMs),
      0,
      renderMs,
      242,
      purple,
    ),
    label(
      30,
      314,
      "Shaded: 600–650 ms. The mic arrives while the music is fading out.",
      15,
      text,
      500,
    ),
  ].join("\n"),
);
const lo = 550,
  hi = 750,
  cut = scale(cueMs, lo, hi),
  stop = scale(cueMs + fadeMs, lo, hi);
const fade = shell(
  "The same music before and after a cut",
  "Zoom from 550 to 750 ms. The original intro continues. The edited intro fades from 600 to 650 ms, then stays silent. The mic is untouched.",
  279,
  [
    title(
      "02  /  EDIT",
      "Cut one source, leave the other alone",
      "Zoomed in on the music track. Both lanes use the same amplitude scale.",
    ),
    `<rect x="${cut}" y="104" width="${stop - cut}" height="94" fill="#f7dfb3"/>`,
    grid([550, 600, 650, 700, 750], lo, hi, 102, 200),
    lane("Planned", "before the cue", planned, lo, hi, 132, blue),
    lane("Edited", "after clearAfter", music, lo, hi, 180, purple),
    line(cut, 102, cut, 200, "#af5a13", 'stroke-dasharray="4 4"'),
    line(stop, 102, stop, 200, "#af5a13", 'stroke-dasharray="4 4"'),
    label(
      30,
      253,
      `The ${fadeMs} ms fade ends at ${cueMs + fadeMs} ms. The planned ${musicEndMs} ms completion cue is cancelled separately.`,
      15,
      text,
      500,
    ),
  ].join("\n"),
);
const dir = new URL("../docs/figures/", import.meta.url);
const check = process.argv.includes("--check");
if (!check) await mkdir(dir, { recursive: true });
for (const [name, content] of [
  ["aligned-tracks.svg", sync],
  ["edit-detail.svg", fade],
]) {
  const target = new URL(name, dir);
  if (!check) await writeFile(target, content);
  else if ((await readFile(target, "utf8")) !== content)
    throw new Error(`Stale figure: ${name}; run npm run figures`);
}

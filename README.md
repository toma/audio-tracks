# audio-tracks

Put independent audio sources on **one sample clock**. Insert a packet at the time it belongs, trim or fade just one source, and export a synchronized mix or isolated left/right channels. A TypeScript/ESM library with **zero runtime dependencies**; it never opens a microphone, starts a timer, or writes a file for you.

![Mic, music and their mono mix on one timeline. The mic starts at 600 ms; both sources are audible until the music fades out at 650 ms.](./docs/figures/aligned-tracks.svg)

## Why not just concatenate the buffers?

Imagine a podcast intro: the music starts at **0 ms**, the host comes in at **600 ms**, and their packets arrive in the opposite order. Concatenation puts one *after* the other. Mixing on arrival loses the originals, so cutting the music later also damages the host. Here each source keeps its own samples and end time. The clock decides where they go; you choose the mix when you export.

- **Live shows and podcasts:** fade the intro under the mic, then export an isolated pair for editing and a mono file for review.
- **Voice agents:** trim a queued response at the playback timestamp reported by your transport. Keep the listener’s interruption on its own track. A generated sentence and one that actually finished playing are not the same event.
- **Audio tests and replays:** feed packets out of order on a synthetic clock and assert exactly which samples are audible at a given time. No sound device, sleeps or network required.

## Install and try it

Install from GitHub with **Bun** or **npm** (choose one):

```sh
bun add github:toma/audio-tracks
```

```sh
npm install github:toma/audio-tracks
```

Import as `@toma.com/audio-tracks`. The Git package includes built JavaScript and TypeScript declarations. One source is one mono `Int16Array`; all sources must already use the same sample rate and timestamp clock. There is no decoding, resampling, drift correction or device I/O here. For raw speech codecs and 16→8 kHz conversion, see [audio-kit](https://github.com/toma/audio-kit).

```js
import { AudioTracks } from "@toma.com/audio-tracks";

const rate = 16_000;
const audio = new AudioTracks({ tracks: ["mic", "music"], sampleRate: rate, capacityMs: 1200 });
const tone = (hz, ms) => Int16Array.from({ length: rate * ms / 1000 }, (_, i) =>
  Math.round(8000 * Math.sin(2 * Math.PI * hz * i / rate)));

// The mic packet arrives first, but belongs 600 ms into the session.
audio.insert("mic", tone(440, 450), 600);
audio.insert("music", tone(220, 1000), 0);
audio.mark("music", "intro:finished", 1000);
audio.clearAfter("music", 600, 50);             // keep a 50 ms fade, then silence
audio.clearMarksAtOrAfter("music", 600);       // the intro never finished
console.log(audio.endMs("music"));             // 650
console.log(audio.endMs("mic"));               // 1050 — unaffected

const mix = audio.renderWav(0, 1200);          // mono WAV bytes
const pair = audio.renderWav(0, 1200, { mode: "stereo", left: "mic", right: "music" });
```

![Zoomed view of the music before and after an edit. The original continues; the edit fades only the music from 600 to 650 ms and then leaves silence.](./docs/figures/edit-detail.svg)

The figures plot samples from the [runnable session](./examples/session.mjs), not an artist’s approximation. To **hear** it, run these commands in a clone (Node 22+):

```sh
npm ci
npm test
npm run demo -- ./audio-demo
```

Open `audio-demo/separate.wav`: mic on the left, music on the right. `audio-demo/mix.wav` is the same 1.2 seconds summed to mono. Both files use synthetic tones, not a recording. `npm run demo` with no directory prints the edit times without writing files. Regenerate both diagrams with `npm run figures`.

## Timeline reference

| Operation | Contract |
| --- | --- |
| `insert(name, pcm, atMs)` / `append(name, pcm)` | Overwrite only the addressed interval, or append at that track’s end. Late packets never shorten a track. Gaps are silence. |
| `sample(name, start, end)` | Copy a half-open interval `[start, end)`. Unwritten or discarded frames read as zero; modifying the copy does not change a track. |
| `mix(start, end, tracks?)` | Sum all tracks, or a list of `{ track, gain }` with linear gains. Clamp to signed PCM16 **after** summing, not per source. |
| `renderWav(start, end, layout?)` | Default: mono mix of all sources. `{ mode: "mix", tracks: [...] }` selects and weights sources. `{ mode: "stereo", left, right }` isolates one named track per channel. Returns `Uint8Array`. |
| `clearAfter(name, atMs, fadeMs = 0)` | Cut just this track. A fade starts **at** the cut and is clamped to the available tail; a zero fade cuts immediately. |
| `mark(name, value, atMs?)` / `popMarks(throughMs, name?)` | Attach an application cue (default time: track end). Drain due cues once, in chronological order, preserving insertion order on ties. Your app supplies the playback clock. |
| `clearMarksAtOrAfter(name, atMs)` | Cancel that track’s future cues, including a cue exactly on the boundary; returns the count. Cutting audio does not silently remove unrelated cues. |
| `compact(beforeMs)` | Discard the prefix on **all** tracks and drop earlier cues. Export that prefix first if you want a permanent recording. |

**Memory and time.** `capacityMs` is the maximum *retained window*, not the session length. Two tracks at 48 kHz with a 10-second window reserve `2 × 48,000 × 10 × 2 = 1,920,000` PCM bytes, plus bookkeeping, marks and render outputs. Separate circular buffers reuse discarded slots without shifting retained samples. Writes outside the window throw rather than overwrite old audio; no single read or render may exceed the window. Read a prefix, export it, then compact to continue indefinitely within the retained PCM budget. Consume or clear future marks if you enqueue them far ahead.

Use timestamps in milliseconds on one clock (`startMs` defaults to `0`); sub-frame timestamps round down. The clock advances in whole frames, so repeated compaction doesn’t accumulate fractional-millisecond drift. The track count is independent of WAV output: mix any number of sources to mono, or isolate two in stereo. `pcm16Wav(channels, rate)` is also exported if you already have one or two equal-length sample arrays.

## Migrating from `call-tracks`

Install from `github:toma/audio-tracks`, change the import from `@toma.com/call-tracks` to `@toma.com/audio-tracks`, and rename `CallTracks` / `CallTracksOptions` to `AudioTracks` / `AudioTracksOptions`. These are intentional breaking names in `0.2.0`; there are no legacy aliases. Existing `insert`, `append`, `sample`, `mix`, marker, cut and compaction calls retain their semantics. Your track names are your own: `caller` and `agent` still work just as well as `mic` and `music`.

## Provenance and license

The original timestamped track engine was developed for Toma voice calls in June 2024. This standalone library, general-purpose track refactor and synthetic examples were produced in December 2026. [MIT](./LICENSE).

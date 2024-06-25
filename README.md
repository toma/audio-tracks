# call-tracks

A bounded, in-memory audio timeline for voice calls. Insert caller and agent audio using the same clock, cut off queued speech when someone interrupts, and export the parties separately or as a mix. No telephony SDK, worker pool, filesystem service or runtime dependencies.

## Install

```sh
npm install github:toma/call-tracks
```

Import as `@toma.com/call-tracks`. ESM JavaScript and TypeScript declarations are included. Development and examples use Node 22+.

## Replay an interruption

```js
import { CallTracks, pcm16Wav } from "@toma.com/call-tracks";

const call = new CallTracks({
  tracks: ["caller", "agent"],
  sampleRate: 8000,
  capacityMs: 2000,
});
call.insert("agent", new Int16Array(8000).fill(400), 0); // generated for a full second
call.insert("caller", new Int16Array(2400).fill(800), 600); // caller starts at 600 ms
call.mark("agent", "sentence-complete", 1000);
call.clearAfter("agent", 600, 5); // fade its tail over 5 ms
call.clearMarksAtOrAfter("agent", 600); // it never finished that sentence
console.log(call.endMs("agent")); // 605
const stereo = pcm16Wav(
  ["caller", "agent"].map((t) => call.sample(t, 0, 1000)),
  8000,
);
const mono = pcm16Wav([call.mix(0, 1000)], 8000);
```

`stereo` and `mono` are playable WAV bytes. Audio in the timeline is **mono signed PCM16 per track, at one shared sample rate**. Raw μ-law bytes or PCM of different rates must be decoded/resampled first; `phone-audio` can do that at the edge, but is not a dependency. There is no network transport, time-stretching or speaker detection.

## Timeline semantics

| Operation                                         | Behavior                                                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `insert(track, pcm, atMs)` / `append(track, pcm)` | Insert at a timestamp or the track's current end. Late inserts overwrite only their interval. New gaps contain zeroes.          |
| `sample(track, start, end)`                       | Copy one half-open interval `[start, end)`; unwritten or discarded frames read as zero.                                         |
| `mix(start, end, [{ track, gain }])`              | Sum selected tracks with linear gains (default `1`) and saturate to 16-bit. Original tracks are unchanged.                      |
| `mark` / `popMarks(throughMs, track?)`            | Attach any application value to a track timestamp. Drain once, in time order; ties preserve insertion order.                    |
| `clearAfter(track, atMs, fadeMs?)`                | Cut future audio on one track. A nonzero fade is clamped to the available tail. Audio edits **do not** implicitly delete marks. |
| `compact(beforeMs)`                               | Discard older samples and marks without reallocating the buffer. Export that prefix first if you need a full-call recording.    |

Timestamps are milliseconds relative to the same clock (default origin `0`, or supply `startMs`). Sub-frame timestamps round down to a sample boundary. `capacityMs` is mandatory: two 8 kHz tracks for 60 seconds use **1,920,000 bytes** of retained PCM, plus small bookkeeping. Reads and mixes allocate their own outputs; a single output request cannot exceed the configured capacity. Writes beyond the retained interval throw rather than silently wrapping. Compact periodically for long calls.

## Listen to the replay

```sh
npm ci
npm test
npm run demo -- ./call-demo
```

Open `call-demo/separate.wav` (caller left, agent right) and `call-demo/mix.wav`. Two generated tones make the handoff audible without sharing a recording. With no output directory the demo prints the stop times only. Tests cover late packets, zero-filled gaps, weighted clipping, independent fades, stable marks, compaction and stereo channel order.

## Provenance and license

Toma's timestamped track engine originated June 25, 2024 and evolved in production. The standalone, single-threaded PCM interface and examples were assembled in December 2026. MIT; see [LICENSE](./LICENSE).

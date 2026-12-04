import test from "node:test";
import assert from "node:assert/strict";
import { AudioTracks } from "@toma.com/audio-tracks";
import {
  makeSession,
  cueMs,
  fadeMs,
  musicEndMs,
  rate,
  renderMs,
} from "../examples/session.mjs";

const pcm = (...n) => Int16Array.of(...n);
const small = (names = ["a", "b"]) =>
  new AudioTracks({ tracks: names, sampleRate: 1000, capacityMs: 6 });
const wavData = (bytes) => {
  const b = Buffer.from(bytes);
  assert.equal(b.toString("ascii", 8, 12), "WAVE");
  assert.equal(b.readUInt32LE(4), b.length - 8);
  return {
    channels: b.readUInt16LE(22),
    rate: b.readUInt32LE(24),
    samples: Array.from({ length: (b.length - 44) / 2 }, (_, i) =>
      b.readInt16LE(44 + 2 * i),
    ),
  };
};

test("WAV mix and isolated channels use the same window, track order and rate", () => {
  const t = small(["drums", "bass", "vox"]);
  t.append("drums", pcm(30000, -30000));
  t.append("bass", pcm(30000, -30000));
  t.append("vox", pcm(-28000, 28000));
  assert.deepEqual(wavData(t.renderWav(0, 3)), {
    channels: 1,
    rate: 1000,
    samples: [32000, -32000, 0],
  });
  assert.deepEqual(
    wavData(
      t.renderWav(0, 2, {
        mode: "mix",
        tracks: [{ track: "drums", gain: 0.5 }],
      }),
    ).samples,
    [15000, -15000],
  );
  assert.deepEqual(
    wavData(t.renderWav(1, 3, { mode: "stereo", left: "vox", right: "bass" })),
    { channels: 2, rate: 1000, samples: [28000, -30000, 0, 0] },
  );
  assert.deepEqual([...t.mix(0, 2, [])], [0, 0]);
  assert.throws(() => t.renderWav(0, 1, { mode: "5.1" }), RangeError);
  assert.throws(
    () => t.renderWav(0, 1, { mode: "stereo", left: "vox", right: "missing" }),
    /Unknown track/,
  );
});

test("writes, fades and mixes across the physical end of a ring never resurrect a discarded sample", () => {
  const t = small();
  t.append("a", pcm(1, 2, 3, 4, 5, 6));
  t.compact(4);
  t.append("a", pcm(7, 8, 9, 10));
  t.insert("b", pcm(20, 20, 20), 5);
  t.clearAfter("a", 5, 4);
  assert.deepEqual([...t.sample("a", 4, 10)], [5, 6, 5, 3, 0, 0]);
  assert.deepEqual([...t.mix(4, 10)], [5, 26, 25, 23, 0, 0]);
  t.compact(8);
  t.insert("a", pcm(17), 13);
  assert.deepEqual([...t.sample("a", 8, 14)], [0, 0, 0, 0, 0, 17]);
  assert.deepEqual([...t.sample("b", 8, 14)], [0, 0, 0, 0, 0, 0]);
});

test("out-of-window reads pad both ends, return copies, and reject unsafe frame numbers", () => {
  const t = small();
  t.append("a", pcm(2, 3));
  const read = t.sample("a", -2, 4);
  assert.deepEqual([...read], [0, 0, 2, 3, 0, 0]);
  read[2] = 99;
  assert.deepEqual([...t.sample("a", 0, 1)], [2]);
  assert.throws(() => t.compact(Number.MAX_VALUE), RangeError);
  assert.throws(() => t.mix(0, 1, [{ track: "a", gain: NaN }]), RangeError);
  assert.equal(t.startMs, 0);
});

test("an integer origin stays aligned at 44.1 kHz after thousands of compactions", () => {
  const rate = 44100,
    origin = 123.25,
    at = (i) => origin + (i * 1000) / rate;
  const t = new AudioTracks({
    tracks: ["music"],
    sampleRate: rate,
    startMs: origin,
    capacityMs: 1,
  });
  for (let i = 0; i < 7000; i++) {
    t.append("music", pcm(1));
    t.compact(at(i + 1));
  }
  t.append("music", pcm(91));
  assert.equal(t.startMs, at(7000));
  assert.equal(t.endMs("music"), at(7001));
  assert.deepEqual([...t.sample("music", at(6999), at(7001))], [0, 91]);
});

test("seeded edit sequence agrees with a simple non-circular reference timeline", () => {
  let seed = 40503,
    origin = 0;
  const n = 9,
    names = ["mic", "music", "effects"];
  const rand = (max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % max;
  };
  const t = new AudioTracks({ tracks: names, sampleRate: 1000, capacityMs: n });
  let ref = names.map(() => Array(n).fill(0)),
    end = [0, 0, 0];
  for (let step = 0; step < 1500; step++) {
    const k = rand(names.length),
      action = rand(4),
      p = rand(n);
    if (action < 2) {
      const at = action === 0 ? p : end[k],
        len = rand(n - at + 1);
      const input = Int16Array.from({ length: len }, () => rand(201) - 100);
      if (action === 0) t.insert(names[k], input, origin + at);
      else t.append(names[k], input);
      ref[k].splice(at, len, ...input);
      if (len) end[k] = Math.max(end[k], at + len);
    } else if (action === 2) {
      const fade = rand(5);
      t.clearAfter(names[k], origin + p, fade);
      if (p < end[k]) {
        const count = Math.min(end[k] - p, fade);
        for (let i = p; i < end[k]; i++)
          ref[k][i] =
            i < p + count && count > 1
              ? Math.round(ref[k][i] * (1 - (i - p) / (count - 1))) || 0
              : 0;
        end[k] = p + count;
      }
    } else {
      const skip = 1 + rand(n + 2);
      origin += skip;
      t.compact(origin);
      ref = ref.map((r) => [
        ...r.slice(skip),
        ...Array(Math.min(skip, n)).fill(0),
      ]);
      end = end.map((e) => Math.max(0, e - skip));
    }
    for (const [i, name] of names.entries()) {
      assert.deepEqual(
        [...t.sample(name, origin, origin + n)],
        ref[i],
        `source ${name}, edit ${step}`,
      );
      assert.equal(t.endMs(name), origin + end[i]);
    }
    assert.deepEqual(
      [...t.mix(origin, origin + n)],
      ref[0].map((v, j) => v + ref[1][j] + ref[2][j]),
    );
  }
});

test("the illustrated session keeps the mic cue, cancels the music cue and renders the advertised endpoints", () => {
  const { audio, planned, cancelled } = makeSession();
  assert.equal(audio.endMs("music"), cueMs + fadeMs);
  assert.equal(audio.endMs("mic"), 1050);
  assert.equal(cancelled, 1);
  assert.deepEqual(
    audio.popMarks(renderMs).map((m) => m.value),
    ["mic:open"],
  );
  assert.ok(
    planned
      .subarray(((cueMs + fadeMs) * rate) / 1000, (musicEndMs * rate) / 1000)
      .some((v) => v !== 0),
  );
  assert.ok(
    audio.sample("music", cueMs + fadeMs, renderMs).every((v) => v === 0),
  );
  assert.ok(audio.sample("mic", 0, cueMs).every((v) => v === 0));
});

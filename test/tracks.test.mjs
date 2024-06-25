import test from "node:test";
import assert from "node:assert/strict";
import { CallTracks, pcm16Wav } from "@toma.com/call-tracks";
const track = (extra = {}) =>
  new CallTracks({
    tracks: ["left", "right"],
    sampleRate: 1000,
    capacityMs: 8,
    ...extra,
  });
const pcm = (...n) => Int16Array.of(...n);

test("append, offset insert, zero gaps and independent channels", () => {
  const t = track({ startMs: 100 });
  t.append("left", pcm(1, 2));
  t.insert("right", pcm(5, 6), 102);
  assert.deepEqual([...t.sample("right", 101, 105)], [0, 5, 6, 0]);
  assert.deepEqual([...t.mix(100, 105)], [1, 2, 5, 6, 0]);
  assert.equal(t.endMs("right"), 104);
  assert.equal(t.byteLength, 32);
});
test("late packet overwrites only its interval, append still uses high-water mark", () => {
  const t = track();
  t.insert("left", pcm(9), 5);
  t.insert("left", pcm(3), 2);
  t.append("left", pcm(4));
  assert.deepEqual([...t.sample("left", 2, 7)], [3, 0, 0, 9, 4]);
});
test("weighted mixes saturate and do not mutate tracks", () => {
  const t = track();
  t.append("left", pcm(30000, -30000));
  t.append("right", pcm(30000, -30000));
  assert.deepEqual([...t.mix(0, 2)], [32767, -32768]);
  assert.deepEqual(
    [
      ...t.mix(0, 2, [
        { track: "left", gain: 0.5 },
        { track: "right", gain: -0.5 },
      ]),
    ],
    [0, 0],
  );
  assert.deepEqual([...t.sample("right", 0, 2)], [30000, -30000]);
});
test("interruption can hard-cut or fade only one speaker; silence does not reappear on append", () => {
  const t = track();
  t.append("left", pcm(10, 10, 10, 10, 10, 10));
  t.append("right", pcm(50, 50, 50));
  t.clearAfter("left", 1, 3);
  assert.deepEqual([...t.sample("left", 0, 7)], [10, 10, 5, 0, 0, 0, 0]);
  t.clearAfter("left", 2);
  t.append("left", pcm(7));
  assert.deepEqual([...t.sample("left", 0, 6)], [10, 10, 7, 0, 0, 0]);
  assert.deepEqual([...t.sample("right", 0, 3)], [50, 50, 50]);
});
test("future marks can be canceled per track independently of a playback cut", () => {
  const t = track();
  t.mark("left", "a", 2);
  t.mark("left", "b", 5);
  t.mark("right", "c", 5);
  t.clearAfter("left", 1);
  assert.equal(t.clearMarksAtOrAfter("left", 5), 1);
  assert.deepEqual(
    t.popMarks(5).map((x) => x.value),
    ["a", "c"],
  );
});
test("marks preserve ties, sort by time, and drain just once", () => {
  const t = track();
  t.mark("right", "z", 2);
  t.mark("left", "x", 2);
  t.mark("left", "y", 1);
  assert.deepEqual(
    t.popMarks(2, "left").map((x) => x.value),
    ["y", "x"],
  );
  assert.deepEqual(
    t.popMarks(2).map((x) => x.value),
    ["z"],
  );
  assert.deepEqual(t.popMarks(3), []);
});
test("compaction releases capacity, zero-pads the lost head and drops old marks", () => {
  const t = track();
  t.append("left", pcm(0, 1, 2, 3, 4, 5, 6, 7));
  assert.throws(() => t.append("left", pcm(8)), RangeError);
  t.mark("left", "old", 2);
  t.mark("left", "keep", 4);
  t.compact(4);
  t.append("left", pcm(8, 9));
  assert.equal(t.startMs, 4);
  assert.deepEqual([...t.sample("left", 2, 10)], [0, 0, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(
    t.popMarks(12).map((x) => x.value),
    ["keep"],
  );
});
test("compacting beyond retained data resets all tracks to the new origin", () => {
  const t = track();
  t.append("right", pcm(9));
  t.compact(50);
  t.compact(49);
  t.append("right", pcm(2));
  assert.equal(t.endMs("left"), 50);
  assert.deepEqual([...t.sample("right", 49, 52)], [0, 2, 0]);
});
test("fractional millisecond input is aligned to a sample at telephone rate", () => {
  const t = track({ sampleRate: 8000 });
  t.insert("left", pcm(43), 0.125);
  assert.deepEqual([...t.sample("left", 0, 0.25)], [0, 43]);
});
test("validation rejects invalid layouts, track names and unbounded output requests", () => {
  assert.throws(() => track({ tracks: ["a", "a"] }));
  assert.throws(() => track({ capacityMs: -1 }));
  assert.throws(() => track({ sampleRate: Infinity }));
  const t = track();
  assert.throws(() => t.append("missing", pcm(1)));
  assert.throws(() => t.sample("left", 0, 9));
  assert.throws(() => t.mix(2, 1));
  assert.throws(() => t.insert("left", pcm(1), -1));
  assert.throws(() => t.clearAfter("left", 0, -1));
});
test("writes mono and stereo little-endian WAVs in requested channel order", () => {
  const b = Buffer.from(pcm16Wav([pcm(1, -2), pcm(3, -4)], 8000));
  assert.equal(b.toString("ascii", 0, 4), "RIFF");
  assert.equal(b.readUInt16LE(22), 2);
  assert.equal(b.readUInt32LE(40), 8);
  assert.deepEqual(
    [44, 46, 48, 50].map((i) => b.readInt16LE(i)),
    [1, 3, -2, -4],
  );
  assert.equal(pcm16Wav([pcm()], 16000).length, 44);
  assert.throws(() => pcm16Wav([pcm(1), pcm()], 8000));
});

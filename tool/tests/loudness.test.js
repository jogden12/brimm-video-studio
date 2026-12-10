// How loud a recording is, 20 ms at a time, read from the import's own 16 kHz mono .wav: the level its pauses are found at, and
// the gaps between words a cut is moved into (spec 2026-12-10, rough-cut joins). The sound is made up here, sample by sample, so
// no test needs ffmpeg or a recording.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FRAME, DEFAULT_LEVEL, framesOf, pauseLevel, edgeInGap, edgesInGaps, gapsOf, soundOfGaps } from "../loudness.js";

/** A .wav as ffmpegArgs has ffmpeg write it, with each 20 ms frame as loud as `levels` says (dBFS, or null for none at all).
    ffmpeg puts a LIST chunk before the sound, so one is put there unless `list` is false. */
function wav(levels, { rate = 16000, channels = 1, bits = 16, list = true } = {}) {
  const per = Math.round(rate * FRAME);
  const samples = Buffer.alloc(levels.length * per * channels * (bits / 8));
  levels.forEach((db, f) => {
    const a = db === null ? 0 : Math.round(32768 * 10 ** (db / 20));
    for (let i = 0; i < per * channels; i++) {
      const at = (f * per * channels + i) * (bits / 8);
      if (bits === 16) samples.writeInt16LE(Math.min(32767, i % 2 ? -a : a), at);
    }
  });
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0);
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8);
  fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE(rate * channels * (bits / 8), 16);
  fmt.writeUInt16LE(channels * (bits / 8), 20);
  fmt.writeUInt16LE(bits, 22);
  const info = Buffer.from("LIST\x1a\x00\x00\x00INFOISFT\x0e\x00\x00\x00Lavf61.7.100\x00\x00", "latin1");
  const data = Buffer.alloc(8);
  data.write("data", 0);
  data.writeUInt32LE(samples.length, 4);
  const body = Buffer.concat([Buffer.from("WAVE"), fmt, ...(list ? [info] : []), data, samples]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0);
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

/** Frames of speech at -20 dB and of quiet at -60 dB, as a string read 20 ms at a time: "s" speech, "." quiet. */
const sound = (pattern, shift = 0) => ({ frames: [...pattern].map((c) => (c === "s" ? -20 : -60)), level: -45, shift });
const near = (a, b) => Math.abs(a - b) < 1e-6;

describe("framesOf: how loud each 20 ms of the sound is", () => {
  it("reads the .wav ffmpeg writes, past its LIST chunk, as dBFS a frame", () => {
    const frames = framesOf(wav([-20, -33, -60, -6]));
    assert.equal(frames.length, 4);
    [-20, -33, -60, -6].forEach((db, i) => assert.ok(Math.abs(frames[i] - db) < 0.1, `frame ${i}: ${frames[i]}`));
    assert.equal(framesOf(wav([-20, -40], { list: false })).length, 2);
  });
  it("gives a frame of no sound at all as the quietest there is, not as minus infinity", () => {
    const [none] = framesOf(wav([null]));
    assert.ok(Number.isFinite(none) && none <= -100);
  });
  it("leaves out a part frame at the end", () => {
    const whole = wav([-20, -20]);
    assert.equal(framesOf(whole.subarray(0, whole.length - 10)).length, 1);
  });
  it("gives nothing for what is not that .wav: no file, a stand-in's few bytes, another rate, two channels", () => {
    assert.deepEqual(framesOf(Buffer.alloc(0)), []);
    assert.deepEqual(framesOf(Buffer.from("RIFF")), []);
    assert.deepEqual(framesOf(Buffer.alloc(44 + 32000)), []);
    assert.deepEqual(framesOf(wav([-20, -20], { rate: 48000 })), []);
    assert.deepEqual(framesOf(wav([-20, -20], { channels: 2 })), []);
    assert.deepEqual(framesOf(null), []);
  });
});

describe("pauseLevel: the level a recording's pauses are found at", () => {
  it("is the median frame less 12 dB: the recording of 22 October, median -33 dB, has its pauses below -45 dB", () => {
    assert.equal(pauseLevel([-33, -33, -60, -70, -20, -25, -33]), -45);
    assert.equal(pauseLevel([-30, -40]), -47);
  });
  it("is held between -55 and -35 dB", () => {
    assert.equal(pauseLevel([-10, -12, -9]), -35);
    assert.equal(pauseLevel([-80, -90, -75]), -55);
  });
  it("is -35 dB, the level the pauses were found at before, when nothing could be read", () => {
    assert.equal(DEFAULT_LEVEL, -35);
    assert.equal(pauseLevel([]), -35);
    assert.equal(pauseLevel(undefined), -35);
  });
});

describe("edgeInGap: one edge of a cut moved into the gap between two words", () => {
  // Frames 0 to 9 speech, 10 to 14 quiet (0.2 to 0.3 s), 15 to 29 speech, 30 to 59 quiet, 60 on speech.
  const s = sound("s".repeat(10) + ".".repeat(5) + "s".repeat(15) + ".".repeat(30) + "s".repeat(20));
  it("moves an end edge that is in speech back to the nearest quiet frame, and keeps the gap's quiet as `keep` allows", () => {
    // A kept range ends at 0.5 s, in the speech of frames 15 to 29: back to the gap of 0.2 to 0.3 s, which is shorter than 0.3 s
    // and is all kept.
    assert.ok(near(edgeInGap(0.5, "end", s, { keep: 0.3 }), 0.3));
    // With less quiet kept, the edge is that far after the words that are kept.
    assert.ok(near(edgeInGap(0.5, "end", s, { keep: 0.04 }), 0.24));
  });
  it("moves a start edge that is in speech forward to the nearest quiet frame, the quiet kept before the words", () => {
    // A kept range starts at 0.4 s, in the speech of frames 15 to 29: forward to the quiet of 0.6 to 1.2 s, 0.3 s of it kept.
    assert.ok(near(edgeInGap(0.4, "start", s, { keep: 0.3 }), 0.9));
  });
  it("moves an edge no more than half a second, and leaves it where it was when no quiet frame is that near", () => {
    const long = sound(".".repeat(5) + "s".repeat(40) + ".".repeat(5));
    assert.equal(edgeInGap(0.7, "end", long, { keep: 0.3 }), 0.7);
    assert.equal(edgeInGap(0.3, "start", long, { keep: 0.3 }), 0.3);
    // 0.48 s from the quiet is near enough.
    assert.ok(near(edgeInGap(0.58, "end", long, { keep: 0.3 }), 0.1));
  });
  it("puts an edge that is in quiet `keep` from the words on the kept side, or at the far end of a shorter gap", () => {
    // In the quiet of 0.6 to 1.2 s: an end edge 0.3 s after the words before it, a start edge 0.3 s before the words after it.
    assert.ok(near(edgeInGap(0.7, "end", s, { keep: 0.3 }), 0.9));
    assert.ok(near(edgeInGap(1.1, "start", s, { keep: 0.3 }), 0.9));
    assert.ok(near(edgeInGap(0.25, "start", s, { keep: 0.3 }), 0.2));
  });
  it("stays between `lo` and `hi`, and looks for quiet only there", () => {
    assert.equal(edgeInGap(0.5, "end", s, { keep: 0.3, lo: 0.32 }), 0.5);
    assert.ok(near(edgeInGap(0.7, "end", s, { keep: 0.3, hi: 0.8 }), 0.8));
    assert.ok(near(edgeInGap(0.7, "end", s, { keep: 0.3, lo: 0.65 }), 0.9));
  });
  it("reads times on the video's clock, for a sound that starts after its picture", () => {
    const later = { ...s, shift: 0.5 };
    assert.ok(near(edgeInGap(1.0, "end", later, { keep: 0.3 }), 0.8));
  });
  it("takes the time before the sound starts and after it ends as quiet: there is nothing to hear there", () => {
    // The sound is 0.2 s of speech. After it, an end edge keeps 0.3 s of the quiet; before it starts, half a second after the
    // picture, a start edge keeps 0.3 s of the quiet before the first words.
    const short = sound("s".repeat(10));
    assert.ok(near(edgeInGap(0.3, "end", short, { keep: 0.3 }), 0.5));
    assert.ok(near(edgeInGap(0.3, "start", { ...short, shift: 0.5 }, { keep: 0.3 }), 0.2));
    // A start edge in a quiet that never ends has no words after it to keep quiet before, and stays where it is.
    assert.equal(edgeInGap(0.3, "start", short, { keep: 0.3 }), 0.3);
  });
  it("leaves an edge where it is when there are no frames to go by", () => {
    assert.equal(edgeInGap(0.5, "end", { frames: [], level: -35, shift: 0 }, { keep: 0.3 }), 0.5);
    assert.equal(edgeInGap(0.5, "end", null, { keep: 0.3 }), 0.5);
  });
});

describe("edgesInGaps: the edges of a plan's cuts moved into gaps", () => {
  const range = (start, end, keep, kind = keep ? "keep" : "retake") => ({ start, end, keep, kind, why: "", phrases: [], text: "" });
  it("moves each edge between a kept range and a cut into the kept side, and leaves the ends of the recording", () => {
    // Speech 0 to 0.6 s, quiet 0.6 to 0.7 s, speech 0.7 to 1.0 s (a retake), quiet 1.0 to 1.6 s, speech after.
    const s = sound("s".repeat(30) + ".".repeat(5) + "s".repeat(15) + ".".repeat(30) + "s".repeat(20));
    const moved = edgesInGaps([range(0, 0.85, true), range(0.85, 1.1, false), range(1.1, 2, true)], s, 0.3);
    assert.deepEqual(moved.map((r) => [r.start, r.end]), [[0, 0.7], [0.7, 1.3], [1.3, 2]]);
    assert.deepEqual(moved.map((r) => r.kind), ["keep", "retake", "keep"]);
  });
  it("never leaves a kept range shorter than half a second, or shorter than it was when it was shorter already", () => {
    // A kept range of 0.4 s of speech, with speech on both sides and no quiet in reach but in its middle: moved, it would keep
    // 0.04 s of quiet and none of its words. Its edges stay where they were.
    const s = sound("s".repeat(29) + ".".repeat(2) + "s".repeat(29));
    const ranges = [range(0, 0.4, false), range(0.4, 0.8, true), range(0.8, 1.2, false)];
    assert.deepEqual(edgesInGaps(ranges, s, 0.3), ranges);
    // With 0.64 s of it left, the move is made.
    const longer = sound("s".repeat(30) + ".".repeat(2) + "s".repeat(48));
    const moved = edgesInGaps([range(0, 0.8, true), range(0.8, 1.6, false)], longer, 0.3);
    assert.deepEqual(moved.map((r) => [r.start, r.end]), [[0, 0.64], [0.64, 1.6]]);
  });
  it("never lets a cut come to nothing when the edges on both sides of it move into it", () => {
    // A pause cut from 0.5 to 0.7 s in a quiet of 0.3 to 0.9 s: both edges would keep 0.3 s of it and meet at 0.6 s.
    const s = sound("s".repeat(15) + ".".repeat(30) + "s".repeat(35));
    const ranges = [range(0, 0.5, true), range(0.5, 0.7, false, "pause"), range(0.7, 1.6, true)];
    const moved = edgesInGaps(ranges, s, 0.3);
    assert.ok(moved.every((r) => r.end > r.start), JSON.stringify(moved));
    assert.deepEqual(moved.map((r) => [r.start, r.end]), ranges.map((r) => [r.start, r.end]));
  });
  it("leaves an edge between two cuts, and the plan as it was with no sound to go by", () => {
    const ranges = [range(0, 0.45, true), range(0.45, 0.7, false), range(0.7, 0.9, false, "pause"), range(0.9, 1.6, true)];
    assert.deepEqual(edgesInGaps(ranges, null, 0.3), ranges);
    const s = sound("s".repeat(80));
    assert.deepEqual(edgesInGaps(ranges, s, 0.3).map((r) => r.start), [0, 0.45, 0.7, 0.9]);
  });
});

describe("gapsOf and soundOfGaps: the gaps a plan keeps, for a plan changed later with no sound file", () => {
  it("keeps each run of quiet frames, how many frames there are and when the sound starts", () => {
    assert.deepEqual(gapsOf(sound("..sss...s.", 0.5)), { shift: 0.5, frames: 10, quiet: [[0, 2], [5, 8], [9, 10]] });
    assert.deepEqual(gapsOf(sound("ssss")), { shift: 0, frames: 4, quiet: [] });
  });
  it("gives no gaps with no frames to go by", () => {
    assert.equal(gapsOf(null), null);
    assert.equal(gapsOf({ frames: [], level: -45, shift: 0 }), null);
  });
  it("gives back a sound that moves every edge as the sound it was made from moves it", () => {
    const s = sound("s".repeat(10) + ".".repeat(5) + "s".repeat(15) + ".".repeat(30) + "s".repeat(20), 0.1);
    const again = soundOfGaps(JSON.parse(JSON.stringify(gapsOf(s))));
    for (const t of [0.3, 0.5, 0.7, 0.95, 1.1, 1.5]) {
      for (const side of ["start", "end"]) assert.equal(edgeInGap(t, side, again, { keep: 0.3 }), edgeInGap(t, side, s, { keep: 0.3 }), `${side} at ${t}`);
    }
  });
  it("gives no sound for gaps that are missing or cannot be read, so the edges stay where the words put them", () => {
    for (const bad of [undefined, null, "gaps", { shift: 0, frames: 4 }, { shift: 0, frames: 0, quiet: [] }, { shift: "0", frames: 4, quiet: [] }, { shift: 0, frames: 4, quiet: [[2, 1]] }, { shift: 0, frames: 4, quiet: [[0, 5]] }, { shift: 0, frames: 4, quiet: [[0.5, 2]] }]) {
      assert.equal(soundOfGaps(bad), null, JSON.stringify(bad));
    }
  });
});

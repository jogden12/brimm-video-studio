// The check of an edit's joins (spec 2026-12-10, rough-cut joins, goal 1): where the main video's page puts pieces of the recording, read
// against how loud the recording is, names each piece kept between two cuts that is shorter than half a second, and each join that cuts
// while she is speaking. The sound is made up here, sample by sample, and ffmpeg is a stand-in that writes it, so no test runs ffmpeg.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkJoins, joinFaults, joinsNote, piecesOf } from "../joins.js";

/** A placement as on-timeline.js recordingPlacements gives one: where on the timeline, for how long, from where in the recording. */
const placed = (start, mediaStart, duration, rate = 1) => ({ start, duration, mediaStart, rate });
/** The loudness of a made-up recording of `seconds`, 20 ms a frame: speech at -20 dB in each of `speech` ([start, end]), and quiet at
    -60 dB elsewhere, at the level the recording's own median less 12 dB gives (-55 dB here, its lowest). */
const heard = (seconds, speech) => ({ frames: Array.from({ length: Math.round(seconds / 0.02) }, (_, f) => (speech.some(([a, b]) => f * 0.02 >= a - 1e-9 && f * 0.02 < b - 1e-9) ? -20 : -60)), level: -55, shift: 0 });
/** A 16 kHz mono .wav, as ffmpegArgs has ffmpeg write it, of the frames `heard` gives. */
function wavOf({ frames }) {
  const samples = Buffer.alloc(frames.length * 320 * 2);
  frames.forEach((db, f) => {
    const a = Math.round(32768 * 10 ** (db / 20));
    for (let i = 0; i < 320; i++) samples.writeInt16LE(i % 2 ? -a : a, (f * 320 + i) * 2);
  });
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + samples.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(16000, 24);
  head.writeUInt32LE(32000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

// A recording of 10 seconds, spoken at 1 to 2, 3 to 4.1, 5 to 6 and 7 to 8. Its edit keeps five pieces of it: the second ends at 4.05,
// while "4.1" is still being said; the fourth is 0.15 s of quiet between two cuts; the third is split in two where a graphic goes in,
// which cuts nothing.
const SPEECH = [[1, 2], [3, 4.1], [5, 6], [7, 8]];
const SOUND = heard(10, SPEECH);
const EDIT = [placed(0, 0.75, 1.5), placed(1.5, 2.75, 1.3), placed(2.8, 4.7, 0.8), placed(3.6, 5.5, 0.75), placed(4.35, 6.5, 0.15), placed(4.5, 6.75, 1.55)];

describe("piecesOf: the pieces of the recording an edit keeps", () => {
  it("are its placements in the timeline's order, on the recording's clock, with a placement split where nothing was cut taken as one", () => {
    assert.deepEqual(piecesOf(EDIT), [{ start: 0.75, end: 2.25 }, { start: 2.75, end: 4.05 }, { start: 4.7, end: 6.25 }, { start: 6.5, end: 6.65 }, { start: 6.75, end: 8.3 }]);
  });
  it("are in the timeline's order however the page lists them, and a placement played faster shows more of the recording", () => {
    assert.deepEqual(piecesOf([placed(5, 4.5, 1), placed(0, 1, 2, 1.5)]), [{ start: 1, end: 4 }, { start: 4.5, end: 5.5 }]);
  });
  it("are none for no placements", () => {
    assert.deepEqual(piecesOf([]), []);
    assert.deepEqual(piecesOf(undefined), []);
  });
});

describe("joinFaults: what is wrong with an edit's joins, by the sound", () => {
  it("names a piece kept between two cuts that is shorter than half a second, and a join that ends a piece while she is speaking", () => {
    assert.deepEqual(joinFaults(EDIT, SOUND), { short: [{ start: 6.5, end: 6.65 }], speaking: [{ at: 4.05, from: 4.05, to: 4.7 }] });
  });
  it("names a join that starts a piece while she is speaking, or within 60 ms of it on either side, and not one with more quiet than that", () => {
    // The second piece starts at 2.95, 50 ms before she speaks at 3: the start of a word is cut into. At 2.93 it is 70 ms away.
    assert.deepEqual(joinFaults([placed(0, 0.75, 1.5), placed(1.5, 2.95, 1.3)], SOUND).speaking, [{ at: 2.95, from: 2.25, to: 2.95 }]);
    assert.deepEqual(joinFaults([placed(0, 0.75, 1.5), placed(1.5, 2.93, 1.3)], SOUND).speaking, []);
    // A piece that ends 50 ms after she stops speaking at 2 ends on the tail of the word.
    assert.deepEqual(joinFaults([placed(0, 0.75, 1.3), placed(1.3, 2.75, 1)], SOUND).speaking, [{ at: 2.05, from: 2.05, to: 2.75 }]);
  });
  it("names a join once, at its end, when both its edges are in speech", () => {
    assert.deepEqual(joinFaults([placed(0, 0.75, 0.75), placed(0.75, 3.5, 1)], SOUND).speaking, [{ at: 1.5, from: 1.5, to: 3.5 }]);
  });
  it("names nothing in an edit whose joins keep a quarter of a second of quiet and whose pieces are long enough", () => {
    assert.deepEqual(joinFaults([placed(0, 0.75, 1.5), placed(1.5, 2.75, 1.6), placed(3.1, 4.75, 1.5)], SOUND), { short: [], speaking: [] });
  });
  it("names a short piece only between two cuts: at the very start of the recording nothing is cut before it", () => {
    assert.deepEqual(joinFaults([placed(0, 0, 0.3), placed(0.3, 0.75, 1.5)], SOUND).short, []);
    assert.deepEqual(joinFaults([placed(0, 0.4, 0.3), placed(0.3, 0.75, 1.5)], SOUND).short, [{ start: 0.4, end: 0.7 }]);
    // Nor at its very end; a piece of half a second is not short.
    assert.deepEqual(joinFaults([placed(0, 0.75, 1.5), placed(1.5, 9.7, 0.3)], SOUND).short, []);
    assert.deepEqual(joinFaults([placed(0, 0.75, 1.5), placed(1.5, 6.4, 0.5), placed(2, 8.3, 1)], SOUND).short, []);
  });
  it("reads the sound on the video's clock when it starts later than the picture", () => {
    const later = { ...heard(10, SPEECH.map(([a, b]) => [a - 0.5, b - 0.5])), shift: 0.5 };
    assert.deepEqual(joinFaults(EDIT, later), joinFaults(EDIT, SOUND));
  });
  it("names nothing with no sound to go by, or with one piece and so no join", () => {
    assert.deepEqual(joinFaults(EDIT, { frames: [], level: -35, shift: 0 }), { short: [], speaking: [] });
    assert.deepEqual(joinFaults(EDIT, null), { short: [], speaking: [] });
    assert.deepEqual(joinFaults([placed(0, 0.75, 0.2)], SOUND), { short: [], speaking: [] });
  });
});

describe("joinsNote: what the hand-off says of them", () => {
  it("says nothing when nothing was found", () => {
    assert.equal(joinsNote({ short: [], speaking: [] }), "");
    assert.equal(joinsNote(null), "");
  });
  it("names each join that cuts while she is speaking, by its time on the recording's clock", () => {
    assert.equal(joinsNote({ short: [], speaking: [{ at: 466.2, from: 466.2, to: 470 }, { at: 549.9, from: 540, to: 549.9 }] }), "A check of the main video's edit: 2 joins cut while she is speaking, at 7:46 and 9:09 of the recording. Listen to them in HyperFrames.");
    assert.equal(joinsNote({ short: [], speaking: [{ at: 466.2, from: 466.2, to: 470 }] }), "A check of the main video's edit: 1 join cuts while she is speaking, at 7:46 of the recording. Listen to it in HyperFrames.");
  });
  it("names each piece shorter than half a second between two cuts, which can play as a stray syllable", () => {
    assert.equal(joinsNote({ short: [{ start: 723.4, end: 723.55 }], speaking: [] }), "A check of the main video's edit: 1 piece of the recording shorter than half a second is kept between two cuts, at 12:03, and can play as a stray syllable. Listen to it in HyperFrames.");
    assert.equal(joinsNote({ short: [{ start: 723.4, end: 723.55 }, { start: 800, end: 800.2 }], speaking: [{ at: 466.2, from: 466.2, to: 470 }] }), "A check of the main video's edit: 1 join cuts while she is speaking, at 7:46 of the recording; 2 pieces of the recording shorter than half a second are kept between two cuts, at 12:03 and 13:20, and can play as a stray syllable. Listen to them in HyperFrames.");
  });
  it("names at most eight times of each, and says how many more", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ at: 60 * (i + 1), from: 60 * (i + 1), to: 60 * (i + 1) + 5 }));
    assert.equal(joinsNote({ short: [], speaking: many }), "A check of the main video's edit: 11 joins cut while she is speaking, at 1:00, 2:00, 3:00, 4:00, 5:00, 6:00, 7:00, 8:00 and 3 more of the recording. Listen to them in HyperFrames.");
  });
});

describe("checkJoins: the check of a project's edit, from its page and its recording", () => {
  /** A project folder with `page` as its index.html (none when null) and a recording, and a stand-in for ffmpeg that writes `wav` where
      it is asked to (nothing when null) and ends with `code`. */
  function made({ page, wav = wavOf(SOUND), code = 0, recording = true }) {
    const root = mkdtempSync(join(tmpdir(), "brimm-joins-"));
    const dir = join(root, "Pricing talk");
    mkdirSync(join(dir, "media"), { recursive: true });
    if (page !== null) writeFileSync(join(dir, "index.html"), page);
    if (recording) writeFileSync(join(dir, "media", "recording.mp4"), "a recording");
    const work = join(root, "work");
    mkdirSync(work);
    const calls = [];
    const run = async (program, args) => {
      calls.push({ program, args });
      if (wav !== null) writeFileSync(args[args.length - 1], wav);
      return { code, stdout: "", stderr: "" };
    };
    return { dir, work, calls, deps: { run, tools: { ffmpeg: "FFMPEG" } }, done: () => rmSync(root, { recursive: true, force: true }) };
  }
  const video = (p) => `<video src="media/recording.mp4" data-start="${p.start}" data-media-start="${p.mediaStart}" data-duration="${p.duration}"></video>`;
  const pageOf = (placements) => `<!doctype html><html><body><div id="root" data-composition-id="main" data-start="0" data-duration="20">${placements.map(video).join("")}</div></body></html>`;

  it("reads the page and the recording's sound, which ffmpeg takes from the project's recording, and says what it found", async () => {
    const p = made({ page: pageOf(EDIT) });
    try {
      assert.equal(await checkJoins({ dir: p.dir, work: p.work, ...p.deps }), "A check of the main video's edit: 1 join cuts while she is speaking, at 0:04 of the recording; 1 piece of the recording shorter than half a second is kept between two cuts, at 0:06, and can play as a stray syllable. Listen to them in HyperFrames.");
      assert.equal(p.calls.length, 1);
      assert.equal(p.calls[0].program, "FFMPEG");
      assert.equal(p.calls[0].args[p.calls[0].args.indexOf("-i") + 1], join(p.dir, "media", "recording.mp4"));
    } finally {
      p.done();
    }
  });
  it("says nothing of an edit with nothing wrong", async () => {
    const p = made({ page: pageOf([placed(0, 0.75, 1.5), placed(1.5, 2.75, 1.6)]) });
    try {
      assert.equal(await checkJoins({ dir: p.dir, work: p.work, ...p.deps }), "");
    } finally {
      p.done();
    }
  });
  it("says nothing, and runs nothing, for a project with no page, or a page with no join in it, or no recording", async () => {
    for (const given of [{ page: null }, { page: pageOf([placed(0, 0, 10)]) }, { page: pageOf([placed(0, 0.75, 1.5), placed(1.5, 4.05, 1)]).replace(/src="media\/recording.mp4"/g, 'src="media/other.mp4"') }, { page: pageOf(EDIT), recording: false }]) {
      const p = made(given);
      try {
        assert.equal(await checkJoins({ dir: p.dir, work: p.work, ...p.deps }), "");
        assert.equal(p.calls.length, 0);
      } finally {
        p.done();
      }
    }
  });
  it("says nothing when the sound cannot be read: ffmpeg fails, writes nothing, writes what is not the .wav, or cannot be started", async () => {
    for (const given of [{ code: 1 }, { wav: null }, { wav: Buffer.from("RIFF") }]) {
      const p = made({ page: pageOf(EDIT), ...given });
      try {
        assert.equal(await checkJoins({ dir: p.dir, work: p.work, ...p.deps }), "");
      } finally {
        p.done();
      }
    }
    const p = made({ page: pageOf(EDIT) });
    try {
      assert.equal(await checkJoins({ dir: p.dir, work: p.work, run: async () => { throw new Error("spawn EAGAIN"); }, tools: { ffmpeg: "FFMPEG" } }), "");
      assert.equal(await checkJoins({ dir: "", work: p.work, ...p.deps }), "");
    } finally {
      p.done();
    }
  });
});

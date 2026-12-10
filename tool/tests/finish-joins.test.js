// finish from HyperFrames' exports and the check of the main video's joins (spec 2026-12-10, rough-cut joins, goal 1): once the hand-off is
// written, the main project's page is read against the loudness of its recording, and what joins.js finds is said as a note in the finish's
// result. The check never stops the hand-off, and one that cannot be made says nothing. It runs in the made-up world of exports-world.js, with
// stand-ins for ffprobe, ffmpeg and the transcriber; the stand-in for ffmpeg writes a made-up .wav of the recording, so no program is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { finishEpisode } from "../edit.js";
import { finishNow } from "../finish.js";
import { reread } from "./episodes.js";
import { LOWER_THIRD, exportOf, fw, screen } from "./exports-world.js";

const HANDOFF = "Pricing- what to charge-.brimm-ops.json";
/** The note the made-up edit below gets: its second join ends a piece while she is still speaking, and its fourth piece is 0.15 s long.
    Its times are on the edit's timeline, where she finds them in HyperFrames: the join at 2.8 s, the piece at 4.35 s (4.05 s and 6.5 s of
    the recording). */
const NOTE = "A check of the main video's edit: 1 join cuts while she is speaking, at 0:02 in the edit; 1 piece of the recording shorter than half a second is kept between two cuts, at 0:04 in the edit, and can play as a stray syllable. Listen to them in HyperFrames.";

/** A 16 kHz mono .wav, as ffmpegArgs has ffmpeg write it, of 10 seconds spoken at 1 to 2, 3 to 4.1, 5 to 6 and 7 to 8 (-20 dB), and
    quiet at -60 dB elsewhere. */
function recordingWav() {
  const speech = [[1, 2], [3, 4.1], [5, 6], [7, 8]];
  const frames = Array.from({ length: 500 }, (_, f) => (speech.some(([a, b]) => f * 0.02 >= a - 1e-9 && f * 0.02 < b - 1e-9) ? -20 : -60));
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

/** The main project's page as the app's agent left it: the lower third the made-up world has, and the recording cut into five pieces
    (0.75 to 2.25, 2.75 to 4.05, 4.7 to 6.25 split in two, 6.5 to 6.65 and 6.75 to 8.3). */
const CUT = [[0, 0.75, 1.5], [1.5, 2.75, 1.3], [2.8, 4.7, 0.8], [3.6, 5.5, 0.75], [4.35, 6.5, 0.15], [4.5, 6.75, 1.55]];
const pageOf = (placements) => LOWER_THIRD["index.html"].replace(/ *<video [^\n]*<\/video>\n/, placements.map(([start, from, length], i) => `  <video id="a-roll-${i}" class="clip" src="media/recording.mp4" playsinline data-start="${start}" data-media-start="${from}" data-duration="${length}" data-track-index="0" data-has-audio="true"></video>\n`).join(""));

/** The made-up world with both exports in Downloads, the main project's page cut as `placements` say, and its recording. `ffmpeg` answers
    for ffmpeg when it is asked for the recording's sound (the made-up .wav unless a test gives another), and the world's stand-in for the rest. */
function ready({ placements = CUT, ffmpeg = null } = {}) {
  const sounds = [];
  const w = fw({
    programs: {
      FFMPEG: (args) => {
        const out = args[args.length - 1];
        if (args.includes(join(w.dirOf("main"), "media", "recording.mp4"))) {
          sounds.push({ args, handedOff: existsSync(join(w.found.folder, "final", HANDOFF)) });
          if (ffmpeg) return ffmpeg(args);
          writeFileSync(out, recordingWav());
          return { code: 0, stderr: "" };
        }
        if (out === "-") return { code: 0, stderr: "" };
        writeFileSync(out, args.includes("pcm_s16le") ? "RIFF" : "a part of a Story");
        return { code: 0, stderr: "" };
      }
    }
  });
  screen(w, "main", { "index.html": pageOf(placements), "media/recording.mp4": "the working copy of the recording" });
  exportOf(w, "main");
  exportOf(w, "reel 2");
  return { w, sounds };
}
/** finish asked with a yes, and run to its end. */
async function finished(w) {
  assert.equal(await finishEpisode(w.t.ctx, { ...w.found, record: reread(w.found) }, { yes: true }), 0, w.t.said());
  const found = { ...w.found, record: reread(w.found) };
  return { found, result: await finishNow(w.t.ctx, found) };
}

describe("the hand-off and the check of the main video's joins", () => {
  it("says what the check found as a note, once the hand-off is written, and hands off all the same", async () => {
    const { w, sounds } = ready();
    const { found, result } = await finished(w);
    assert.equal(result.ok, true, result.failed.join(" "));
    assert.ok(result.next.includes(NOTE), result.next);
    assert.ok(existsSync(join(found.folder, "final", HANDOFF)));
    // The recording's sound is taken once, after the hand-off is in final/: the check delays nothing.
    assert.equal(sounds.length, 1);
    assert.equal(sounds[0].handedOff, true);
    w.t.done();
  });
  it("says nothing of an edit whose joins are in the gaps, with no short piece", async () => {
    const { w } = ready({ placements: [[0, 0.75, 1.5], [1.5, 2.75, 1.6], [3.1, 4.75, 1.5]] });
    const { result } = await finished(w);
    assert.equal(result.ok, true, result.failed.join(" "));
    assert.doesNotMatch(result.next, /check of the main video's edit/);
    w.t.done();
  });
  it("says nothing, and takes no sound, when the page cuts nothing: the recording is one piece, as Studio made it", async () => {
    const { w, sounds } = ready({ placements: [[0, 0, 10]] });
    const { result } = await finished(w);
    assert.equal(result.ok, true, result.failed.join(" "));
    assert.equal(sounds.length, 0);
    assert.doesNotMatch(result.next, /check of the main video's edit/);
    w.t.done();
  });
  it("says nothing, and still hands off, when the recording's sound cannot be had or read", async () => {
    const answers = [
      () => ({ code: 1, stderr: "Invalid data found when processing input" }),
      (args) => (writeFileSync(args[args.length - 1], "RIFF"), { code: 0, stderr: "" }),
      () => { throw new Error("spawn EAGAIN"); }
    ];
    for (const ffmpeg of answers) {
      const { w, sounds } = ready({ ffmpeg });
      const { found, result } = await finished(w);
      assert.equal(result.ok, true, result.failed.join(" "));
      assert.equal(sounds.length, 1);
      assert.doesNotMatch(result.next, /check of the main video's edit/);
      assert.ok(existsSync(join(found.folder, "final", HANDOFF)));
      w.t.done();
    }
  });
});

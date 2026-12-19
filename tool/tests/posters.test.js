// A video's poster (spec 2026-12-16-library-window-design 5.10; plan L3, Task 11): where it is kept, the ffmpeg arguments that make it, and the one rule that
// says whether it may be made and shown. The rule asks the library's own hold rule, so the poster and the row cannot disagree. Every world is a made-up
// root and home (episodes.js); only the metadata test runs the real ffmpeg, on a clip it makes itself, and is skipped where there is none.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isLibraryGated } from "../library-gate.js";
import { isPart } from "../episode.js";
import { sessionHoldOf, episodeFolders } from "../duplicates.js";
import { linksOf } from "../finish.js";
import { keptOnAMac } from "../where.js";
import { arrivingFolders, posterAllowed, posterArgs, posterPath, posterRel } from "../posters.js";
import { setup, episodeAs } from "./episodes.js";
import { manyVideos } from "./library-world.js";

const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Mac Studio", on: "Mac Studio", at: "2026-10-20T08:00:00-05:00", private: "no" };
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null };
const LOCAL = { on: "Mac Studio" };
/** An answered video kept on this Mac, with a picture: what a poster may be made of. */
const VIDEO = { kind: "short video", answer: ANSWERED, label: "Video of 21 Oct, 10:00 (Mac Studio)", local: LOCAL };
const SESSION = { ...VIDEO, kind: "session", answer: { ...ANSWERED, private: "yes" }, session: MARK };
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

describe("posterRel and posterPath: a poster is named by its video's id", () => {
  it("is poster/<id>.jpg, never a file's name", () => {
    const record = { id: "e-20261021-b1b1b1", video: { file: "ZZCLIENTZZ call.mov" } };
    assert.equal(posterRel(record), "poster/e-20261021-b1b1b1.jpg");
    assert.equal(posterPath("/made/up/Episode", record), "/made/up/Episode/poster/e-20261021-b1b1b1.jpg");
  });
});

describe("posterArgs: the one frame ffmpeg takes", () => {
  const fixed = (at) => ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", String(at), "-i", "/v/in.mov", "-frames:v", "1", "-an", "-map_metadata", "-1", "-vf", "scale=288:-2", "-q:v", "5", "/w/out.jpg"];
  it("takes the frame a third of the way in, at most 5 seconds in, and the first from a clip it cannot measure", () => {
    assert.deepEqual(posterArgs("/v/in.mov", "/w/out.jpg", 42), fixed(5));
    assert.deepEqual(posterArgs("/v/in.mov", "/w/out.jpg", 9), fixed(3));
    assert.deepEqual(posterArgs("/v/in.mov", "/w/out.jpg", 10), fixed(3.3));
    assert.deepEqual(posterArgs("/v/in.mov", "/w/out.jpg", null), fixed(0));
    assert.deepEqual(posterArgs("/v/in.mov", "/w/out.jpg", undefined), fixed(0));
    assert.deepEqual(posterArgs("/v/in.mov", "/w/out.jpg", 0), fixed(0));
  });
});

describe("posterAllowed: whether a video may have a poster", () => {
  const allowed = (t, found, { skip = new Set(), links = null } = {}) => posterAllowed({ folder: found.folder, record: found.record, links: links || linksOf(t.root, { skip }) });
  const make = (t, id, record) => episodeAs(t, { id, name: `2026-10-21 ${id.slice(-6)} (Mac Studio)`, record });

  it("is false for a video not answered, one left alone, a part, a session, a cleared session, a video held beside a session, and a plan with no video", () => {
    const t = setup();
    const waiting = make(t, "e-20261021-a1a1a1", { ...VIDEO, kind: null, answer: { state: "waiting" } });
    const left = make(t, "e-20261021-a2a2a2", { ...VIDEO, kind: null, answer: { state: "not for brimm-video" } });
    const part = make(t, "e-20261021-a3a3a3", { ...VIDEO, kind: null, answer: { ...ANSWERED, state: "part" }, partOf: { id: "e-20261021-a9a9a9", as: "talking", shot: null, client: false } });
    const session = make(t, "e-20261021-a4a4a4", SESSION);
    const cleared = make(t, "e-20261021-a5a5a5", { ...SESSION, kind: "finished", session: { ...MARK, cleared: { at: "2026-10-21T11:00:00-05:00", on: "Mac Studio", to: "finished", confirmed: "dialog" } } });
    const beside = make(t, "e-20261021-a7a7a7", { ...VIDEO, versionOf: "e-20261021-a4a4a4" });
    const plan = { folder: session.folder, record: { ...VIDEO, id: "e-20261021-a8a8a8", kind: null, video: null, answer: { state: "planned" } } };
    assert.equal(isPart(part.record), true, "the part is shaped as one");
    for (const [what, found] of [["waiting", waiting], ["left alone", left], ["a part", part], ["a session", session], ["a cleared session", cleared], ["held beside a session", beside], ["a plan", plan]]) {
      assert.equal(allowed(t, found), false, what);
    }
    t.done();
  });

  it("is true for a finished video, a raw one and a short one, and false for a video that came as sound alone, or is kept on no Mac", () => {
    const t = setup();
    for (const [i, kind] of ["finished", "raw", "short video", "episode"].entries()) {
      const found = make(t, `e-20261021-b${i}b${i}b${i}`, { ...VIDEO, kind });
      assert.equal(allowed(t, found), true, kind);
    }
    const sound = make(t, "e-20261021-c1c1c1", { ...VIDEO, answer: { ...ANSWERED, came: "sound" } });
    assert.equal(allowed(t, sound), false, "no picture");
    const elsewhere = make(t, "e-20261021-c2c2c2", { ...VIDEO, local: undefined });
    assert.equal(keptOnAMac(elsewhere.record), false);
    assert.equal(allowed(t, elsewhere), false, "not kept on a Mac");
    t.done();
  });

  it("is false while a folder of Episodes is arriving (unsure fails closed), and true again once it is whole", () => {
    const t = setup();
    const main = make(t, "e-20261021-d1d1d1", VIDEO);
    const coming = make(t, "e-20261021-d2d2d2", SESSION);
    assert.equal(allowed(t, main, { skip: new Set([coming.name]) }), false, "a folder is set aside");
    assert.equal(allowed(t, main), true, "no folder is");
    t.done();
  });

  it("is false for a video whose import matched a session's words, though the library's row would show its title", () => {
    const t = setup();
    const session = make(t, "e-20261021-e1e1e1", SESSION);
    const matched = make(t, "e-20261021-e2e2e2", { ...VIDEO, answer: { ...ANSWERED, match: session.record.id } });
    const links = linksOf(t.root);
    const hold = sessionHoldOf({ records: [matched.record], newer: null, folder: matched.folder, linked: () => links });
    assert.equal(isLibraryGated(matched.record, { held: hold.held || hold.unsure, part: false }), false, "the row is not gated");
    assert.equal(allowed(t, matched, { links }), false, "the poster is not made");
    t.done();
  });

  it("agrees with the library row on every video but a matched one", () => {
    const t = setup();
    const { ids } = manyVideos(t, 20);
    const session = make(t, "e-20261021-f1f1f1", SESSION);
    make(t, "e-20261021-f2f2f2", { ...VIDEO, versionOf: session.record.id });
    make(t, "e-20261021-f3f3f3", { ...VIDEO, answer: { ...ANSWERED, match: session.record.id } });
    for (const skip of [new Set(), new Set([session.name])]) {
      const links = linksOf(t.root, { skip });
      let compared = 0;
      for (const one of episodeFolders(t.root, { skip })) {
        if (one.skipped || !one.inForce) continue;
        const record = { ...one.inForce, local: LOCAL };
        if (!record.video || !record.video.file || (record.answer && record.answer.came === "sound")) continue;
        const hold = sessionHoldOf({ records: [record], newer: null, folder: one.folder, linked: () => links });
        const row = !isLibraryGated(record, { held: hold.held || hold.unsure, part: isPart(record) });
        const matched = Boolean(record.answer && record.answer.match === session.record.id);
        assert.equal(posterAllowed({ folder: one.folder, record, links }), matched ? false : row, `${one.name}, skipping ${skip.size}`);
        compared += 1;
      }
      assert.ok(compared >= ids.length, "every video of the world was compared");
    }
    t.done();
  });
});

describe("arrivingFolders: the folders of Episodes with a record file not whole", () => {
  it("names a folder any of whose record files is not whole, and none else", () => {
    const t = setup();
    episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 A (Mac Studio)", record: VIDEO });
    const b = episodeAs(t, { id: "e-20261021-b1b1b1", name: "2026-10-21 B (Mac Studio)", record: VIDEO });
    const bFile = join(b.folder, "record", "0001.json");
    assert.deepEqual([...arrivingFolders(t.root, { whole: () => true })], []);
    assert.deepEqual([...arrivingFolders(t.root, { whole: (path) => path !== bFile })], [b.name]);
    t.done();
  });
});

describe("a poster carries no metadata", { skip: !hasFfmpeg }, () => {
  it("holds neither the clip's location nor its tag, by ffprobe", () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-poster-"));
    try {
      const clip = join(dir, "clip.mov");
      const out = join(dir, "poster.jpg");
      const made = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=green:s=640x360:d=1:r=10", "-metadata", "location=ZZCLIENTZZ", "-metadata", "title=ZZCLIENTZZ", clip]);
      assert.equal(made.status, 0, String(made.stderr));
      const probed = spawnSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", clip], { encoding: "utf8" });
      assert.match(probed.stdout, /ZZCLIENTZZ/, "the clip itself carries it");
      const poster = spawnSync("ffmpeg", posterArgs(clip, out, 1));
      assert.equal(poster.status, 0, String(poster.stderr));
      const after = spawnSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", out], { encoding: "utf8" });
      assert.equal(after.status, 0);
      assert.doesNotMatch(after.stdout, /ZZCLIENTZZ/);
      assert.doesNotMatch(after.stdout, /TAG:/i, "no tag of any name (chroma_location is a stream's own field, not a tag)");
      assert.doesNotMatch(after.stdout, /TAG:location/i);
      assert.match(probed.stdout, /TAG:location=ZZCLIENTZZ/i, "the clip had the location");
      assert.equal(readFileSync(out).includes("ZZCLIENTZZ"), false, "nor its bytes");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

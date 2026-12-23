// A video's poster (spec 2026-12-16-library-window-design 5.10; plan L3, Task 11): where it is kept, the ffmpeg arguments that make it, and the one rule that
// says whether it may be made and shown. The rule asks the library's own hold rule, so the poster and the row cannot disagree. Every world is a made-up
// root and home (episodes.js); only the metadata test runs the real ffmpeg, on a clip it makes itself, and is skipped where there is none.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isLibraryGated } from "../library-gate.js";
import { LOCAL_VERSION, isPart, layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { sessionHoldOf, episodeFolders } from "../duplicates.js";
import { linksOf } from "../finish.js";
import { keptOnAMac } from "../where.js";
import { arrivingFolders, checkPoster, dropPosterFiles, makePosterNow, owePoster, owePostersMissing, posterAllowed, posterArgs, posterBeforeRelease, posterPath, posterRel, sweepPosters } from "../posters.js";
import { ORIGINALS_WAIT } from "../access.js";
import { editMain } from "../edit.js";
import { clearRuns, logTo, readEveryPending, readPendingAt, removePending, LOCK_AGAIN_MS } from "../filing.js";
import { nameIn } from "../originals.js";
import { episodeFilesFolder, episodeWork, runsFolder } from "../settings.js";
import { lockOf, releaseEpisodeLock, takeEpisodeLock } from "../detached.js";
import { LATE_CHECK_MS } from "../dropbox.js";
import { setup, episodeAs, episodeFor, giveWord, takeWord } from "./episodes.js";
import { manyVideos } from "./library-world.js";
import { deleted } from "./deleted-world.js";
import { deletedNote, noteDeleted } from "../deleted-note.js";

const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Mac Studio", on: "Mac Studio", at: "2026-10-20T08:00:00-05:00", private: "no" };
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null };
const LOCAL = { on: "Mac Studio" };
/** An answered video kept on this Mac, with a picture: what a poster may be made of. */
const VIDEO = { kind: "short video", answer: ANSWERED, label: "Video of 21 Oct, 10:00 (Mac Studio)", local: LOCAL };
const SESSION = { ...VIDEO, kind: "session", answer: { ...ANSWERED, private: "yes" }, session: MARK };
/** An answer still asked for: a record that reads, and a video that is not answered. */
const WAITING = { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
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
  const allowed = (t, found, { skip = new Set(), links = null } = {}) => posterAllowed({ folder: found.folder, record: found.record, links: links || linksOf(t.root, { skip }), home: t.home });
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
        assert.equal(posterAllowed({ folder: one.folder, record, links, home: t.home }), matched ? false : row, `${one.name}, skipping ${skip.size}`);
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

// --- Making a poster (plan L3, Task 12) ---

const STUDIO = "Mac Studio";
const JPEG = "a JPEG of the video";
/** A Mac with ffmpeg stood in: the one frame it is asked for is written as JPEG, and each call is kept in `t.ffmpeg`. */
function world() {
  const t = setup();
  let at = t.now();
  t.at = () => at;
  t.advance = (ms) => {
    at += ms;
  };
  t.logs = [];
  t.ffmpeg = [];
  t.spawn = (cmd, args) => {
    t.ffmpeg.push({ cmd, args });
    writeFileSync(args[args.length - 1], JPEG);
    return { status: 0 };
  };
  t.ctx2 = { home: t.home, root: t.root, machine: STUDIO, now: () => at, isWhole: () => true, agentRunning: () => false, kickstart: () => t.kicks.push("kickstart") };
  return t;
}
/** The deps of a check, as filing.js gives them: the log (and `once`) collect in `t.logs`, the notices in `t.notices`. */
function depsOf(t, over = {}) {
  const said = new Set();
  return {
    episode: { root: t.root, machine: STUDIO, home: t.home, checkout: "/checkout" }, commit: "c709b57",
    log: (line) => t.logs.push(line), notify: (text) => t.notices.push(text), clock: () => t.at(), alive: (pid) => pid === process.pid,
    once: (line) => {
      if (said.has(line)) return;
      said.add(line);
      t.logs.push(line);
    },
    clone: t.ctx.deps.clone, sameDisk: () => true, isWhole: () => true, tools: { ffmpeg: "FFMPEG" }, spawnSync: t.spawn, ...over
  };
}
const AT = "2026-10-21T09:00:00-05:00";
/** An answered video kept on this Mac, with its own copy in its video/ folder unless `copy` is false. */
function video(t, id, { file = "Talk.mp4", name = `2026-10-21 ${id.slice(-6)} (Mac Studio)`, record = {}, copy = true } = {}) {
  const found = episodeAs(t, { id, name, record: { ...VIDEO, video: { file, bytes: 1, seconds: 30, recorded: "2026-10-22", recordedFrom: "video" }, ...record } });
  if (copy) {
    mkdirSync(episodeFilesFolder(t.home, name), { recursive: true });
    writeFileSync(join(episodeFilesFolder(t.home, name), file), "the video");
  }
  return found;
}
const ID1 = "e-20261021-b1b1b1";
const owe = (t, found) => owePoster(t.ctx2, { folder: found.folder, name: found.name, record: found.record });
const pendingOf = (t, found) => readPendingAt(t.home, `poster/${found.record.id}.json`);
const look = (t, found, deps = depsOf(t)) => checkPoster(pendingOf(t, found), deps);
const posterOf = (found) => posterPath(found.folder, found.record);
/** The record rev 2 of `found`, written over it. */
const rewrite = (found, over) => {
  const next = { ...readEpisode(found.folder).record, rev: 2, ...over };
  writeFileSync(recordFile(found.folder, 2), recordText({ ...next, version: layoutOf(next) }));
};
const asSession = { kind: "session", answer: { ...ANSWERED, private: "yes" }, session: MARK };

describe("a poster is owed, and made from the Mac's own copy", () => {
  it("makes a poster for an answered video from the Mac's own copy", () => {
    const t = world();
    const found = video(t, ID1);
    assert.deepEqual(owe(t, found), { owed: true });
    assert.deepEqual(pendingOf(t, found), { version: 1, kind: "poster", id: ID1, name: found.name, folder: found.folder, root: t.root, machine: STUDIO, label: nameIn(found.record), owed: true, entries: [], work: null, lastCopy: t.at() });
    look(t, found);
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
    assert.deepEqual(t.ffmpeg.length, 1);
    const [{ cmd, args }] = t.ffmpeg;
    assert.equal(cmd, "FFMPEG");
    assert.equal(args[args.indexOf("-i") + 1], join(episodeFilesFolder(t.home, found.name), "Talk.mp4"));
    const p = pendingOf(t, found);
    assert.ok(p.work.startsWith(join(runsFolder(t.home), "poster-")), p.work);
    assert.deepEqual([p.owed, p.entries], [false, [{ from: join(p.work, `${ID1}.jpg`), to: posterOf(found), bytes: JPEG.length }]]);
    assert.equal(args[args.length - 1], p.entries[0].from);
    assert.deepEqual(readdirSync(join(found.folder, "poster")), [`${ID1}.jpg`]);
    t.done();
  });

  it("owes nothing for a video that is not answered, is a session, is kept elsewhere, or already has a poster or a pending", () => {
    const t = world();
    const waiting = video(t, "e-20261021-a1a1a1", { record: WAITING });
    const session = video(t, "e-20261021-a2a2a2", { record: asSession });
    const elsewhere = video(t, "e-20261021-a3a3a3", { record: { local: { on: "Jason's MacBook" } } });
    const had = video(t, "e-20261021-a4a4a4");
    mkdirSync(join(had.folder, "poster"));
    writeFileSync(posterOf(had), "there");
    const owed = video(t, "e-20261021-a5a5a5");
    assert.deepEqual(owe(t, owed), { owed: true });
    const before = readEveryPending(t.home).map((p) => p.lastCopy);
    t.advance(1000);
    assert.deepEqual(owe(t, owed), { owed: false });
    for (const found of [waiting, session, elsewhere, had]) assert.deepEqual(owe(t, found), { owed: false });
    assert.deepEqual(readEveryPending(t.home).map((p) => p.lastCopy), before);
    t.done();
  });

  it("never makes one from an online-only file: ffmpeg is never called", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    // Only the video's own file is online-only: every record is whole, so it is the copy that stops the poster, not the gate.
    const own = join(episodeFilesFolder(t.home, found.name), "Talk.mp4");
    const deps = depsOf(t, { isWhole: (path) => path !== own, spawnSync: () => assert.fail("ffmpeg was called") });
    assert.equal(makePosterNow({ p: pendingOf(t, found), record: found.record, deps }), "no");
    look(t, found, deps);
    assert.equal(existsSync(join(found.folder, "poster")), false);
    assert.equal(pendingOf(t, found), null, "put away: nothing can be made of it now");
    // Nor from a video with no copy on the Mac, never falling back to Original files.
    const away = video(t, "e-20261021-c1c1c1", { copy: false });
    mkdirSync(join(away.folder, "Original files"));
    writeFileSync(join(away.folder, "Original files", "Talk.mp4"), "in Dropbox");
    owe(t, away);
    look(t, away, depsOf(t, { spawnSync: () => assert.fail("ffmpeg was called") }));
    assert.equal(existsSync(join(away.folder, "poster")), false);
    t.done();
  });

  it("spawns nothing when the world has no ffmpeg stand-in", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    const none = depsOf(t, { tools: undefined, spawnSync: () => assert.fail("spawned") });
    assert.equal(makePosterNow({ p: pendingOf(t, found), record: found.record, deps: none }), "no");
    t.done();
  });

  it("waits for the word and for Dropbox, with one notice", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    takeWord(t.root);
    look(t, found);
    look(t, found);
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.word]);
    assert.equal(pendingOf(t, found).owed, true);
    giveWord(t.root, t.at());
    look(t, found, depsOf(t, { rootGone: () => true }));
    look(t, found, depsOf(t, { rootGone: () => true }));
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.word, ORIGINALS_WAIT.gone]);
    assert.equal(t.ffmpeg.length, 0);
    assert.equal(existsSync(join(found.folder, "poster")), false, "no folder is made while it waits");
    assert.equal(pendingOf(t, found).owed, true);
    look(t, found);
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
    t.done();
  });

  it("puts the pending off while a run is at work on the episode", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    mkdirSync(episodeWork(t.home, found.name), { recursive: true });
    const took = takeEpisodeLock(lockOf(t.home, found.name), "finish", () => true);
    assert.equal(took.taken, true);
    look(t, found);
    assert.equal(t.ffmpeg.length, 0);
    assert.equal(pendingOf(t, found).nextLook, t.at() + LOCK_AGAIN_MS);
    releaseEpisodeLock(lockOf(t.home, found.name), took.text);
    look(t, found);
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
    t.done();
  });

  it("puts back a missing poster, and a short one, once the check comes round, and leaves a whole one", () => {
    const t = world();
    const [missing, short, whole] = ["e-20261021-b1b1b1", "e-20261021-b2b2b2", "e-20261021-b3b3b3"].map((id) => video(t, id));
    for (const found of [missing, short, whole]) {
      owe(t, found);
      look(t, found);
    }
    const work = pendingOf(t, missing).work;
    rmSync(posterOf(missing));
    writeFileSync(posterOf(short), "short");
    const kept = lstatSync(posterOf(whole)).ino;
    t.advance(LATE_CHECK_MS);
    for (const found of [missing, short, whole]) look(t, found);
    assert.equal(readFileSync(posterOf(missing), "utf8"), JPEG);
    assert.equal(readFileSync(posterOf(short), "utf8"), JPEG, t.logs.join("\n"));
    assert.equal(lstatSync(posterOf(whole)).ino, kept, "a whole poster is left as it is");
    for (const found of [missing, short, whole]) assert.equal(pendingOf(t, found), null);
    assert.equal(existsSync(work), false, "its work folder goes with the pending");
    t.done();
  });

  it("its work folder is kept while owed, and cleared after", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found);
    const p = pendingOf(t, found);
    assert.deepEqual(clearRuns(t.home, () => false), [], "the run is dead, and the pending names the folder");
    assert.equal(existsSync(p.work), true);
    removePending(t.home, p);
    assert.deepEqual(clearRuns(t.home, () => false), [p.work.split("/").pop()]);
    assert.equal(existsSync(p.work), false);
    t.done();
  });

  it("lists no poster in the record, and writes no record", () => {
    const t = world();
    const found = video(t, ID1);
    const before = readdirSync(join(found.folder, "record"));
    owe(t, found);
    look(t, found);
    t.advance(LATE_CHECK_MS);
    look(t, found);
    assert.deepEqual(readdirSync(join(found.folder, "record")), before);
    assert.equal(Object.keys(readEpisode(found.folder).record.files || {}).some((rel) => rel.startsWith("poster/")), false);
    t.done();
  });
});

describe("dropPosterFiles", () => {
  it("removes only a plain poster file, its conflicted copies and its own pending, and leaves poster/ and a link", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found);
    const dir = join(found.folder, "poster");
    const conflicted = join(dir, `${ID1} (Jason's MacBook's conflicted copy 2026-12-19).jpg`);
    writeFileSync(conflicted, "copy");
    writeFileSync(join(dir, "notes.txt"), "not ours");
    const work = pendingOf(t, found).work;
    const lines = [];
    dropPosterFiles(found.folder, found.record, { home: t.home, log: (line) => lines.push(line) });
    assert.deepEqual(readdirSync(dir), ["notes.txt"], "poster/ stays, whatever is left in it");
    assert.equal(pendingOf(t, found), null);
    assert.equal(existsSync(work), false);
    assert.deepEqual(lines.filter((l) => !l.startsWith(nameIn(found.record))), []);
    // A link at poster/<id>.jpg is left alone, whatever it points at.
    const outside = join(t.dir, "outside.jpg");
    writeFileSync(outside, "mine");
    symlinkSync(outside, posterOf(found));
    dropPosterFiles(found.folder, found.record, { home: t.home, log: () => {} });
    assert.equal(lstatSync(posterOf(found)).isSymbolicLink(), true);
    assert.equal(readFileSync(outside, "utf8"), "mine");
    t.done();
  });

  it("never throws, whatever is there", () => {
    const t = world();
    const found = video(t, ID1);
    assert.doesNotThrow(() => dropPosterFiles(join(t.dir, "not there"), found.record, { home: t.home, log: () => {} }));
    t.done();
  });
});

describe("a poster of a video that is a session, or may be", () => {
  it("is never made when the video turns out to be a session while ffmpeg ran, and the pending goes", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found, depsOf(t, { spawnSync: (cmd, args) => {
      t.spawn(cmd, args);
      rewrite(found, asSession);
      return { status: 0 };
    } }));
    assert.equal(existsSync(join(found.folder, "poster")), false, "nothing was put into Dropbox");
    assert.equal(pendingOf(t, found), null);
    assert.deepEqual(readdirSync(runsFolder(t.home)), [], "nor is its work folder left");
    t.done();
  });

  it("is deleted again when the video is marked a session while its poster was being put in", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found, depsOf(t, { clone: (from, to) => {
      t.ctx.deps.clone(from, to);
      rewrite(found, asSession);
    } }));
    assert.equal(existsSync(posterOf(found)), false);
    assert.equal(pendingOf(t, found), null);
    assert.deepEqual(readdirSync(runsFolder(t.home)), []);
    t.done();
  });

  it("is deleted at the late check once the video is certainly a session, and left alone when only unsure", () => {
    const t = world();
    const found = video(t, ID1);
    const coming = video(t, "e-20261021-d2d2d2");
    owe(t, found);
    look(t, found);
    // One folder of Episodes is arriving: the answer is unsure, and nothing is deleted or put back.
    t.advance(LATE_CHECK_MS);
    const arriving = (path) => !path.includes(coming.name);
    look(t, found, depsOf(t, { isWhole: arriving }));
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG, "an unsure poster stays");
    assert.equal(pendingOf(t, found), null);
    owe(t, found);
    assert.equal(owe(t, found).owed, false);
    // Certainly a session now.
    const second = video(t, "e-20261021-e1e1e1");
    owe(t, second);
    look(t, second);
    rewrite(second, asSession);
    t.advance(LATE_CHECK_MS);
    look(t, second);
    assert.equal(existsSync(posterOf(second)), false);
    assert.equal(pendingOf(t, second), null);
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG, "no other poster is touched");
    t.done();
  });
});

describe("owePostersMissing: the run's start", () => {
  it("owes a poster for each video kept here with its copy whole and no poster or pending, and for no other", () => {
    const t = world();
    const a = video(t, "e-20261021-a1a1a1");
    const b = video(t, "e-20261021-a2a2a2");
    mkdirSync(join(b.folder, "poster"));
    writeFileSync(posterOf(b), "there");
    const c = video(t, "e-20261021-a3a3a3");
    owe(t, c);
    const d = video(t, "e-20261021-a4a4a4");
    video(t, "e-20261021-a5a5a5", { record: asSession });
    video(t, "e-20261021-a6a6a6", { record: { local: { on: "Jason's MacBook" } } });
    video(t, "e-20261021-a7a7a7", { copy: false });
    const lines = [];
    const run = (whole) => owePostersMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.at, log: (line) => lines.push(line), isWhole: whole });
    assert.deepEqual(run((path) => !path.startsWith(episodeFilesFolder(t.home, d.name))).owed, [a.record.id]);
    assert.deepEqual(readEveryPending(t.home).filter((p) => p.kind === "poster").map((p) => p.id).sort(), [a.record.id, c.record.id]);
    assert.deepEqual(run(() => true).owed, [d.record.id], "once its copy is whole too");
    assert.deepEqual(lines.filter((l) => !l.includes("Video of")), []);
    t.done();
  });
});

describe("a poster names nothing but the label", () => {
  it("holds no client's name in a notice or a log line, through every path", () => {
    const t = world();
    const found = video(t, ID1, { file: "ZZCLIENTZZ call.mp4", name: "2026-10-21 ZZCLIENTZZ (Mac Studio)", record: { name: { text: "ZZCLIENTZZ call", placeholder: false } } });
    // Each line the checks log also goes to the tool's own log file, which is then read whole: the test fails if nothing was written to it.
    const toFile = logTo(t.home);
    const deps = (over = {}) => depsOf(t, { log: (line) => { t.logs.push(line); toFile(line); }, ...over });
    owe(t, found);
    takeWord(t.root);
    look(t, found, deps());
    giveWord(t.root, t.at());
    look(t, found, deps({ rootGone: () => true }));
    look(t, found, deps());
    t.advance(LATE_CHECK_MS);
    rmSync(posterOf(found));
    look(t, found, deps());
    rmSync(posterOf(found));
    owe(t, found);
    look(t, found, deps());
    rewrite(found, asSession);
    t.advance(LATE_CHECK_MS);
    look(t, found, deps());
    const logFile = join(t.home, "Library", "Logs", "brimm-video.log");
    assert.equal(existsSync(logFile), true, "the log file was written");
    assert.ok(readFileSync(logFile, "utf8").trim().split("\n").length > 3, "and holds the lines");
    const seen = [...t.logs, ...t.notices, readFileSync(logFile, "utf8")];
    assert.ok(t.logs.length > 3, "the paths said something");
    assert.equal(seen.some((line) => line.includes("ZZCLIENTZZ")), false);
    assert.ok(t.logs.every((line) => line.startsWith(nameIn(readEpisode(found.folder).record)) || line.startsWith("an episode")), t.logs.join("\n"));
    t.done();
  });
});

describe("answering a video as a kind owes its poster", () => {
  const ARGS = (kind) => ["kind", "Video of 20 Oct, 15:00 (Mac Studio)", kind, "--private", kind === "session" ? "yes" : "no"];
  const waitingHere = (t) => {
    const found = episodeFor(t, { record: { version: LOCAL_VERSION, kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null }, label: "Video of 20 Oct, 15:00 (Mac Studio)", local: { on: STUDIO } } });
    const own = episodeFilesFolder(t.home, found.name);
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, "Pricing talk.mp4"), "the video");
    return found;
  };
  const run = async (t, ...argv) => {
    const said = [];
    const code = await editMain(argv, { ...t.ctx.deps, say: (line) => said.push(line) });
    return { code, said };
  };
  it("owes a poster and asks the agent, for a kind that is not a session", async () => {
    const t = setup();
    const found = waitingHere(t);
    const r = await run(t, ...ARGS("finished"));
    assert.equal(r.code, 0, r.said.join("\n"));
    const p = readPendingAt(t.home, `poster/${found.record.id}.json`);
    assert.deepEqual([p.kind, p.owed, p.machine], ["poster", true, STUDIO]);
    assert.ok(t.kicks.includes("kickstart"));
    t.done();
  });
  it("starts Claude's reading first, and owes the poster and asks the agent after it", async () => {
    const t = setup();
    const found = waitingHere(t);
    const order = [];
    const said = [];
    const code = await editMain(ARGS("finished"), { ...t.ctx.deps, say: (line) => said.push(line), start: (cmd, args) => order.push(`start ${args[1]}`), kickstart: () => order.push("kick") });
    assert.equal(code, 0, said.join("\n"));
    assert.deepEqual(order, ["start read", "kick"], "the reading is started before the agent is kicked");
    assert.notEqual(readPendingAt(t.home, `poster/${found.record.id}.json`), null);
    t.done();
  });
  it("owes the poster when readings are off on this Mac, as before", async () => {
    const t = setup();
    const found = waitingHere(t);
    const said = [];
    const code = await editMain(ARGS("finished"), { ...t.ctx.deps, say: (line) => said.push(line), settings: { ...t.ctx.settings, readings: false } });
    assert.equal(code, 0, said.join("\n"));
    assert.ok(said.some((l) => l.includes("Readings are off")), said.join("\n"));
    assert.notEqual(readPendingAt(t.home, `poster/${found.record.id}.json`), null);
    assert.ok(t.kicks.includes("kickstart"));
    t.done();
  });
  it("owes none for a session", async () => {
    const t = setup();
    const found = waitingHere(t);
    const r = await run(t, ...ARGS("session"));
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.equal(readPendingAt(t.home, `poster/${found.record.id}.json`), null);
    t.done();
  });
});

// --- The final review's fixes (L3b fix wave): whatever cannot be read for certain makes nothing and deletes nothing ---

const TRUNCATED = '{"id": "e-2026';
const brokenNewest = (found, n = 2) => writeFileSync(recordFile(found.folder, n), TRUNCATED);
const putPoster = (found, text = JPEG) => {
  mkdirSync(join(found.folder, "poster"), { recursive: true });
  writeFileSync(posterOf(found), text);
};
const sweepOf = (t, over = {}) => {
  const lines = [];
  const r = sweepPosters({ episode: { root: t.root, home: t.home }, log: (line) => lines.push(line), isWhole: () => true, ...over });
  return { ...r, lines };
};
/** The record of `found` written back over its rev 1, as `over` says. */
const rewriteFirst = (found, over) => writeFileSync(recordFile(found.folder, 1), recordText({ ...readEpisode(found.folder).record, ...over }));

describe("I-1: a newest record that cannot be read is never passed over for an older one", () => {
  it("the sweep keeps a good poster whose newest record is half-written, and still deletes a certain one", () => {
    const t = world();
    const found = video(t, ID1, { record: WAITING });
    putPoster(found);
    brokenNewest(found);
    assert.equal(readEpisode(found.folder).record.rev, 1, "readEpisode itself falls back to the older record");
    assert.deepEqual(sweepOf(t).dropped, 0);
    assert.equal(existsSync(posterOf(found)), true, "not deleted from a record that cannot be believed");
    const sure = video(t, "e-20261021-b2b2b2", { record: WAITING });
    putPoster(sure);
    assert.equal(sweepOf(t).dropped, 1, "a record that can be read for certain still deletes");
    assert.equal(existsSync(posterOf(sure)), false);
    assert.equal(existsSync(posterOf(found)), true);
    t.done();
  });

  for (const [what, isWhole] of [["half-written", () => true], ["a placeholder that cannot be read", (path) => !path.endsWith("0002.json")]]) {
    it(`the late check keeps its poster, and makes nothing, when the newest record is ${what}`, () => {
      const t = world();
      const found = video(t, ID1);
      owe(t, found);
      look(t, found);
      assert.equal(existsSync(posterOf(found)), true);
      rewriteFirst(found, { ...WAITING, rev: 1 });
      brokenNewest(found);
      t.advance(LATE_CHECK_MS);
      look(t, found, depsOf(t, { isWhole }));
      assert.equal(existsSync(posterOf(found)), true, "the poster is not deleted");
      assert.notEqual(pendingOf(t, found), null, "it is looked at again later");
      assert.ok(t.logs.some((l) => l.includes("record cannot be read now")), t.logs.join("\n"));
      t.done();
    });
  }

  it("makes no poster, and owes none, when the newest record (the session mark) is half-written", () => {
    const t = world();
    const owed = video(t, ID1);
    owe(t, owed);
    const fresh = video(t, "e-20261021-b2b2b2");
    const released = video(t, "e-20261021-b3b3b3");
    for (const found of [owed, fresh, released]) brokenNewest(found);
    look(t, owed);
    assert.equal(t.ffmpeg.length, 0, "ffmpeg was never started");
    assert.equal(existsSync(join(owed.folder, "poster")), false);
    assert.deepEqual(owePostersMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.at, isWhole: () => true }).owed, [], "none is owed either");
    const before = t.ffmpeg.length;
    assert.equal(posterBeforeRelease({ p: { root: t.root, folder: released.folder, name: released.name }, record: released.record, deps: depsOf(t) }), "skipped");
    assert.equal(t.ffmpeg.length, before);
    assert.equal(existsSync(posterOf(released)), false);
    t.done();
  });

  it("makes no poster while a record file of the folder is not whole on this Mac, though the older one reads", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    writeFileSync(recordFile(found.folder, 2), recordText({ ...readEpisode(found.folder).record, rev: 2 }));
    look(t, found, depsOf(t, { isWhole: (path) => !path.endsWith("0002.json") }));
    assert.equal(t.ffmpeg.length, 0);
    assert.equal(existsSync(join(found.folder, "poster")), false);
    t.done();
  });
});

describe("I-2: the gate fails closed on what it cannot see of other episodes", () => {
  const session = (t, id = "e-20261021-5e5e5e") => episodeAs(t, { id, name: `2026-10-21 ${id.slice(-6)} (Mac Studio)`, record: SESSION });
  const whole = () => true;

  it("arrivingFolders throws when Episodes cannot be listed, so nothing is made or deleted", () => {
    const t = world();
    assert.throws(() => arrivingFolders(join(t.dir, "nowhere"), { whole }), /ENOENT/);
    t.done();
  });

  it("sets aside a folder whose record/ is empty, cannot be listed, or whose newest record cannot be read; never one with no record/ at all", () => {
    const t = world();
    const empty = session(t, "e-20261021-5e0001");
    rmSync(recordFile(empty.folder, 1));
    const closed = session(t, "e-20261021-5e0002");
    const half = session(t, "e-20261021-5e0003");
    brokenNewest(half);
    const stray = join(t.root, "Episodes", "2026-10-21 stray");
    mkdirSync(stray);
    const sound = session(t, "e-20261021-5e0004");
    chmodSync(join(closed.folder, "record"), 0);
    try {
      assert.deepEqual([...arrivingFolders(t.root, { whole })].sort(), [empty.name, closed.name, half.name].sort());
    } finally {
      chmodSync(join(closed.folder, "record"), 0o755);
    }
    assert.equal(arrivingFolders(t.root, { whole }).has(sound.name), false);
    t.done();
  });

  it("sets aside a folder with a conflicted copy of a record that cannot be read, or whose newest record a newer Studio wrote; not one whose copy reads", () => {
    const t = world();
    const copyOf = (found) => join(found.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-21).json");
    const cut = session(t, "e-20261021-5e0001");
    writeFileSync(copyOf(cut), recordText(cut.record).slice(0, 60));
    const newer = session(t, "e-20261021-5e0002");
    writeFileSync(recordFile(newer.folder, 2), JSON.stringify({ ...newer.record, rev: 2, version: 99 }));
    const reads = session(t, "e-20261021-5e0003");
    writeFileSync(copyOf(reads), recordText(reads.record));
    assert.deepEqual([...arrivingFolders(t.root, { whole })].sort(), [cut.name, newer.name].sort());
    t.done();
  });

  it("says once a run, with a count and no name, why posters wait, and says nothing when none is refused for it", () => {
    const t = world();
    const owing = () => owePostersMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.at, log: (line) => t.logs.push(line), isWhole: whole }).owed;
    video(t, ID1);
    video(t, "e-20261021-b2b2b2");
    const bad = [session(t, "e-20261021-5e0001"), session(t, "e-20261021-5e0002")];
    for (const one of bad) brokenNewest(one);
    assert.deepEqual(owing(), []);
    assert.deepEqual(t.logs, ["Posters wait: the records of 2 episodes cannot be read whole on this Mac."]);
    rmSync(recordFile(bad[0].folder, 2));
    t.logs.length = 0;
    assert.deepEqual(owing(), []);
    assert.deepEqual(t.logs, ["Posters wait: the records of 1 episode cannot be read whole on this Mac."]);
    rmSync(recordFile(bad[1].folder, 2));
    t.logs.length = 0;
    assert.equal(owing().length, 2);
    assert.equal(t.logs.some((line) => line.startsWith("Posters wait")), false);
    t.done();
  });

  it("makes no poster of a version of a session while the session's record cannot be seen, but one stray folder stops nothing", () => {
    const t = world();
    const s = session(t);
    const v = video(t, ID1, { record: { versionOf: s.record.id } });
    const ask = () => owePostersMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.at, isWhole: whole }).owed;
    rmSync(recordFile(s.folder, 1));
    assert.deepEqual(ask(), [], "the session's record/ is empty");
    writeFileSync(recordFile(s.folder, 1), recordText(s.record));
    brokenNewest(s);
    assert.deepEqual(ask(), [], "the session's newest record cannot be read");
    rmSync(recordFile(s.folder, 2));
    mkdirSync(join(t.root, "Episodes", "2026-10-21 stray"));
    assert.deepEqual(ask(), [], "a version of a session that is read is held");
    const plain = video(t, "e-20261021-b2b2b2");
    assert.deepEqual(ask(), [plain.record.id], "a stray folder with no record/ stops no one else's poster");
    assert.equal(v.record.versionOf, s.record.id);
    t.done();
  });

  it("posterAllowed is false for a video whose chain of versions has a gap, or whose matched episode is not known", () => {
    const t = world();
    const gap = video(t, ID1, { record: { versionOf: "e-20261021-fafafa" } });
    const guess = video(t, "e-20261021-b2b2b2", { record: { answer: { ...ANSWERED, match: "e-20261021-fbfbfb" } } });
    const plain = video(t, "e-20261021-b3b3b3");
    const links = linksOf(t.root);
    assert.equal(posterAllowed({ folder: gap.folder, record: gap.record, links, home: t.home }), false, "its first version is not here");
    assert.equal(posterAllowed({ folder: guess.folder, record: guess.record, links, home: t.home }), false, "the session it matched is not here");
    assert.equal(posterAllowed({ folder: plain.folder, record: plain.record, links, home: t.home }), true);
    t.done();
  });
});

describe("I-3: a poster's check holds no lock of the episode through ffmpeg", () => {
  it("lets the episode's lock be taken, and a reading run, while ffmpeg works", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    const taken = [];
    look(t, found, depsOf(t, { spawnSync: (cmd, args) => {
      mkdirSync(episodeWork(t.home, found.name), { recursive: true });
      const got = takeEpisodeLock(lockOf(t.home, found.name), "read", () => true);
      taken.push(got.taken);
      if (got.taken) releaseEpisodeLock(lockOf(t.home, found.name), got.text);
      return t.spawn(cmd, args);
    } }));
    assert.deepEqual(taken, [true], "the lock was free while ffmpeg ran");
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
    t.done();
  });

  it("is put off, and starts nothing, while a reading holds the episode's lock", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    mkdirSync(episodeWork(t.home, found.name), { recursive: true });
    const took = takeEpisodeLock(lockOf(t.home, found.name), "read", () => true);
    look(t, found);
    assert.equal(t.ffmpeg.length, 0);
    assert.equal(pendingOf(t, found).nextLook, t.at() + LOCK_AGAIN_MS);
    releaseEpisodeLock(lockOf(t.home, found.name), took.text);
    t.done();
  });
});

describe("M-1, M-2: only a poster's own conflicted copies go, and never through a link", () => {
  const COPY = (id) => `${id} (Jason's MacBook's conflicted copy 2026-12-19).jpg`;
  it("leaves a linked poster/ folder and what is in it alone, in the sweep and in dropPosterFiles", () => {
    const t = world();
    const found = video(t, ID1, { record: WAITING });
    const other = join(t.dir, "elsewhere");
    mkdirSync(other);
    writeFileSync(join(other, "x (conflicted copy 2026-12-19).key"), "mine");
    writeFileSync(join(other, `${ID1}.jpg`), "mine too");
    symlinkSync(other, join(found.folder, "poster"));
    sweepOf(t);
    dropPosterFiles(found.folder, found.record, { home: t.home, log: () => {} });
    assert.deepEqual(readdirSync(other).sort(), [`${ID1}.jpg`, "x (conflicted copy 2026-12-19).key"]);
    assert.equal(lstatSync(join(found.folder, "poster")).isSymbolicLink(), true);
    t.done();
  });

  it("takes away exactly <id>.jpg's conflicted copies, 'Case Conflict' ones too, and no other file with those words", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found);
    const dir = join(found.folder, "poster");
    const keep = ["notes (conflicted copy 2026-12-19).txt", "e-20261021-b9b9b9 (Case Conflict) other.key", `${ID1}.jpg.bak (conflicted copy).jpg`];
    for (const name of [...keep, COPY("e-20261021-d1d1d1"), COPY(ID1), `${ID1} (Case Conflict).jpg`]) writeFileSync(join(dir, name), "x");
    const lines = [];
    // The sweep: every conflicted copy of any poster by id, whatever the video is.
    assert.equal(sweepOf(t, { log: (line) => lines.push(line) }).dropped, 3);
    assert.deepEqual(readdirSync(dir).sort(), [...keep, `${ID1}.jpg`].sort());
    writeFileSync(join(dir, COPY(ID1)), "x");
    writeFileSync(join(dir, COPY("e-20261021-d1d1d1")), "x");
    dropPosterFiles(found.folder, found.record, { home: t.home, log: () => {} });
    assert.deepEqual(readdirSync(dir).sort(), [...keep, COPY("e-20261021-d1d1d1")].sort(), "only this video's own copies go");
    t.done();
  });

  it("goes on to the pending and its work folder when the poster itself cannot be removed", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found);
    const work = pendingOf(t, found).work;
    const dir = join(found.folder, "poster");
    chmodSync(dir, 0o500);
    try {
      assert.doesNotThrow(() => dropPosterFiles(found.folder, found.record, { home: t.home, log: () => {} }));
    } finally {
      chmodSync(dir, 0o755);
    }
    assert.equal(pendingOf(t, found), null, "the pending is put away");
    assert.equal(existsSync(work), false);
    t.done();
  });
});

describe("the sweep is quiet while there is nothing to look at", () => {
  it("says nothing when BRIMM Video's folder or Episodes is not there", () => {
    const t = world();
    assert.deepEqual(sweepOf(t, { episode: { root: join(t.dir, "No BRIMM Video"), home: t.home } }).lines, []);
    rmSync(join(t.root, "Episodes"), { recursive: true });
    assert.deepEqual(sweepOf(t).lines, []);
    t.done();
  });
});

describe("a poster made just before the release keeps a pending, to be put back", () => {
  it("is taken away at once, with its pending, when the video is marked a session while it is put in", () => {
    const t = world();
    const found = video(t, ID1);
    const deps = depsOf(t, { clone: (from, to) => {
      t.ctx.deps.clone(from, to);
      rewrite(found, asSession);
    } });
    posterBeforeRelease({ p: { root: t.root, folder: found.folder, name: found.name }, record: found.record, deps });
    assert.equal(t.ffmpeg.length, 1, "it was made");
    assert.equal(existsSync(posterOf(found)), false);
    assert.equal(pendingOf(t, found), null);
    t.done();
  });

  it("is looked at again 15 minutes on, and put back if Dropbox undid it", () => {
    const t = world();
    const found = video(t, ID1);
    assert.equal(posterBeforeRelease({ p: { root: t.root, folder: found.folder, name: found.name }, record: found.record, deps: depsOf(t) }), "made");
    const p = pendingOf(t, found);
    assert.equal(p.owed, false);
    assert.ok(existsSync(p.work), "its picture is kept");
    rmSync(posterOf(found));
    t.advance(LATE_CHECK_MS);
    look(t, found);
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
    assert.equal(pendingOf(t, found), null);
    t.done();
  });
});

describe("a poster that could not be made says it is owed again only while it still may be", () => {
  it("is silent about it for a video that has become a session meanwhile", () => {
    const t = world();
    const found = video(t, ID1);
    owe(t, found);
    look(t, found, depsOf(t, { spawnSync: () => {
      rewrite(found, asSession);
      return { status: 1 };
    } }));
    assert.equal(t.logs.some((l) => l.includes("owed again")), false, t.logs.join("\n"));
    const other = video(t, "e-20261021-b2b2b2");
    owe(t, other);
    look(t, other, depsOf(t, { spawnSync: () => ({ status: 1 }) }));
    assert.ok(t.logs.some((l) => l.includes("owed again")), "a video that is still allowed says it");
    t.done();
  });
});

/** The three ways a deleted video can be left (plan L4c, Task 2), as originals.test.js has them. */
const LEFT = ["after the delete", "by the note alone", "by the record alone"];
function leftDeleted(t, found, state) {
  const before = readEpisode(found.folder).record;
  deleted(t, { id: before.id, name: found.name, folder: found.folder, file: before.video.file });
  if (state === "by the note alone") {
    const rev = readEpisode(found.folder).record.rev + 1;
    writeFileSync(recordFile(found.folder, rev), recordText({ ...before, rev, version: layoutOf(before) }));
  }
  if (state === "by the record alone") rmSync(deletedNote(t.home));
}

describe("L4c: no poster is made or put back for a recording deleted from Dropbox", () => {
  for (const state of LEFT) {
    it(`makes and puts back no poster for a deleted recording: at an answer, a run's start, its late check and before a release: ${state}`, () => {
      /** Each moment at which a poster is made or put back, as { before(t, found), run(t, found) }: `run` gives whether the video got, or was owed, one. */
      const moments = {
        "at an answer": { run: (t, found) => owe(t, { ...found, record: readEpisode(found.folder).record }).owed },
        "at a run's start": { run: (t) => owePostersMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.at, isWhole: () => true }).owed.length > 0 },
        "made now": {
          run: (t, found) => {
            const made = makePosterNow({ p: { root: t.root, folder: found.folder, name: found.name }, record: readEpisode(found.folder).record, deps: depsOf(t) });
            return made !== "no" || existsSync(posterOf(found));
          }
        },
        "a check of one owed": {
          before: (t, found) => assert.equal(owe(t, found).owed, true),
          run: (t, found) => {
            look(t, found);
            return existsSync(posterOf(found));
          }
        },
        "a late check": {
          before: (t, found) => {
            owe(t, found);
            look(t, found);
          },
          after: (t, found) => rmSync(posterOf(found), { force: true }),
          run: (t, found) => {
            look(t, found);
            return existsSync(posterOf(found));
          }
        },
        "before a release": {
          run: (t, found) => posterBeforeRelease({ p: { root: t.root, folder: found.folder, name: found.name }, record: readEpisode(found.folder).record, deps: depsOf(t) }) !== "skipped"
        }
      };
      for (const [what, moment] of Object.entries(moments)) {
        for (const gone of [false, true]) {
          const t = world();
          const found = video(t, ID1);
          moment.before?.(t, found);
          if (gone) leftDeleted(t, found, state);
          moment.after?.(t, found);
          assert.equal(moment.run(t, found), !gone, `${what}, ${gone ? "deleted" : "not deleted"}`);
          if (gone) {
            assert.equal(existsSync(posterOf(found)), false, what);
            assert.equal(pendingOf(t, found), null, what);
          }
          t.done();
        }
      }
    });

    it(`posterAllowed is false for a deleted recording: ${state}`, () => {
      const t = world();
      const found = video(t, ID1);
      const allowed = () => posterAllowed({ folder: found.folder, record: readEpisode(found.folder).record, links: linksOf(t.root), home: t.home });
      assert.equal(allowed(), true);
      leftDeleted(t, found, state);
      assert.equal(allowed(), false);
      t.done();
    });
  }
});

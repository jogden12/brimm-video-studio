// The library window's engine (spec 2026-12-16, L1): `edit.js library`, and the guide pass it is built on. Each test has a made-up root
// and home of its own (episodes.js setup, library-world.js); nothing here touches the real home, Downloads, Dropbox or a program.
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeAccess } from "../access.js";
import { UPDATING, markUpdating } from "../busy.js";
import { lockOf, takeEpisodeLock } from "../detached.js";
import { HELP, contextFor, editMain, episodeAtForTest, guidePass } from "../edit.js";
import { acceptRev, layoutOf, localStamp, readEpisode, recordFile, recordText } from "../episode.js";
import { fixedZone } from "../exports.js";
import { nextFor } from "../guide.js";
import { readGuideNotes, writeGuideNotes } from "../guide-note.js";
import { afterAllNoted, wordsFolder } from "../held.js";
import { PIN } from "../hyperframes.js";
import { FILES_JOBS, LIFECYCLE, VIEWS, WORDS, dropKey, filesAction, mayRun } from "../library.js";
import { mayUse, videoOf } from "../app-only.js";
import { itemsOf } from "../dropdelete.js";
import { projectName } from "../project.js";
import { entryOf, projectFolderOf, writeState } from "../reel-kit-project.js";
import { enqueue } from "../reel-kit-worker.js";
import { writeStatusIn } from "../importing.js";
import { downloadsFolder, episodeFilesFolder, episodeWork, importingFolder, statusFileName, workFolder, writtenFile } from "../settings.js";
import { ORIGINALS_FOLDER } from "../where.js";
import { writeUpkeep } from "../upkeep-record.js";
import { noteTrashed, trashNoteFile } from "../trash-note.js";
import { workCopyKey, workCopyLockOf, workCopyPaths } from "../workcopy.js";
import { setup, episodeAs, otherMac } from "./episodes.js";
import { deletedNote, forgetDeleted, noteDeleted } from "../deleted-note.js";
import { STAMP, deleted, kept, marked } from "./deleted-world.js";
import { idOf, manyVideos, snapshotOf, timeGuidePass, timeLibrary } from "./library-world.js";
import { watched } from "./watched-fs.js";

/** The lines Jason approves, word for word (tests/fixtures/library-words.json). */
/** The checkout this edit.js runs from: the folder above tool/. */
const THIS_CHECKOUT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPROVAL = new Set(JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8")).engine);

describe("300 made-up videos", () => {
  it("the guide pass that library is built on reads them within the loose bound", async () => {
    const t = setup(); manyVideos(t, 300);
    const { ms, code, said } = await timeGuidePass(t);
    assert.equal(code, 0);
    assert.ok(said.includes("Under way:"), said.slice(0, 3).join(" | "));   // a real pass, not NOT_SET_UP
    assert.ok(ms < 5000, `${ms} ms`);   // CI bound; the 1 s budget is measured by library-timing.js
    t.done();
  });

  it("library lists 300 made-up videos within the loose bound", async () => {
    const t = setup();
    const { parts } = manyVideos(t, 300);
    const { ms, code, said, line } = await timeLibrary(t);
    assert.deepEqual([code, said.length], [0, 1], said.slice(0, 3).join(" | "));
    assert.ok(line && !line.error, said[0]);
    // Every video but the footage parts, which the library does not list as videos of their own.
    assert.equal(line.videos.length, 300 - parts);
    assert.ok(ms < 5000, `${ms} ms`);   // CI bound; the 1 s budget is measured by library-timing.js
    t.done();
  });
});

const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Mac Studio", on: "Mac Studio", at: "2026-10-20T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: "Mac Studio", account: "a", outcome: "read" });
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null };
/** A client session, answered and marked, as the import and her answer leave one. */
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 21 Oct, 10:00 (Mac Studio)", name: { text: "Session, 2026-10-21", placeholder: false }, session: MARK, imported: { on: "Mac Studio", at: "2026-10-21T10:00:00-05:00" } };
/** This Mac's ctx on the light import, handing off version 2, as `guide` runs it; `over` lays other deps on it, as a stand-in isWhole. */
const ctxOf = (t, over = {}) => contextFor({ ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 }, ...over });
/** A video in this Mac's drop folder, as the import finds one. */
const dropIn = (t, name) => {
  mkdirSync(join(t.root, "Drop", "Mac Studio"), { recursive: true });
  writeFileSync(join(t.root, "Drop", "Mac Studio", name), "video");
};
/** The import's status that holds `name` in this Mac's drop folder at its size (filing.js hold): `over` gives its label, its words and, for a copy
    of a video Episodes holds, `duplicate`. */
const heldStatus = (t, name, over) => writeStatusIn(importingFolder(t.root), { version: 1, machine: "Mac Studio", pid: 1, video: name, bytes: 5, seconds: null, step: "Held", at: "2026-10-20T14:58:00-05:00", ...over }, (to, text) => writeFileSync(to, text));
/** A duplicate hold's words, as filing.js holdWords says them. */
const ALREADY = "already imported as 2026-10-20 Talk (Mac Studio). It stays in the drop folder for you to delete.";

describe("guidePass: the guide's pass, for the library", () => {
  it("guidePass with note false leaves held/ untouched for a session after all", () => {
    const t = setup();
    const after = episodeAs(t, { id: "e-20261021-d1d1d1", name: "2026-10-21 Group call (Mac Studio)", record: { ...SESSION, session: { ...MARK, emptyRevision: 1 } } });
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const pass = guidePass(ctxOf(t), { note: false });
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    assert.deepEqual([pass.items.map((item) => item.record.id), afterAllNoted(t.home, after.record.id, 1)], [[after.record.id], false]);
    // The guide's own pass notes it, as it always has: what the test above would have seen.
    guidePass(ctxOf(t));
    assert.equal(afterAllNoted(t.home, after.record.id, 1), true);
    assert.notDeepEqual(snapshotOf(t.home), before[0]);
    t.done();
  });

  it("reads no record that is not whole, and names it arriving", async () => {
    // Every stage of the made-up world: a video waiting for her answer and a session (gated), a plan and its footage part, one handed off and
    // one named (so that `held`, the links, the hand-off and the parts are all read), and a video in the drop folder (which looks for the
    // episode that holds it).
    const t = setup(); manyVideos(t, 10);
    dropIn(t, "New talk.mov");
    const coming = episodeAs(t, { id: "e-20261021-c0c0c0", name: "2026-10-21 Coming (Mac Studio)", record: { ...SESSION, versionOf: idOf(2) } });
    const file = recordFile(coming.folder, 1);
    const isWhole = (path) => path !== file;
    const reads = ["readFileSync", "openSync"];
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const { result, calls } = await watched(() => guidePass(ctxOf(t, { isWhole }), { note: false, whole: true }), { names: reads });
    assert.deepEqual(calls.filter((call) => call.path === file), []);
    // The whole pass writes nothing: not its facts, its drops, the import's finding, Downloads or the hand-offs it reads.
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    // The 3rd video, whose version the arriving session is, is not held beside a session on what cannot be read: its stage stays the guide's
    // own. It is unsure (episodeAt's `unsure`), which the library names and gates by, fail closed while a folder is set aside.
    const two = result.items.find((item) => item.record && item.record.id === idOf(2));
    assert.deepEqual([two.facts.heldAsSession, two.held, two.unsure], [false, false, true]);
    assert.deepEqual(result.arriving, [{ name: coming.name, folder: coming.folder }]);
    assert.equal([...result.items.map((item) => item.folder), ...result.skipped.map((s) => s.e.folder)].includes(coming.folder), false);
    assert.ok(result.items.some((item) => item.facts.planned && item.facts.planned.footage), "the plan was given its parts");
    assert.ok(result.drops.some((drop) => drop.name), "the drop folder was read");
    // Without `whole`, the same pass reads it: the watch above would have seen it.
    const again = await watched(() => guidePass(ctxOf(t, { isWhole }), { note: false }), { names: reads });
    assert.ok(again.calls.some((call) => call.path === file));
    assert.deepEqual(again.result.arriving, []);
    t.done();
  });

  it("sets aside a folder any of whose record files is not whole, an older one or a conflicted copy too", () => {
    const t = setup();
    const older = episodeAs(t, { id: "e-20261021-c1c1c1", name: "2026-10-21 Older (Mac Studio)", record: SESSION });
    writeFileSync(recordFile(older.folder, 2), JSON.stringify({ ...older.record, rev: 2 }));
    const copied = episodeAs(t, { id: "e-20261021-c2c2c2", name: "2026-10-21 Copied (Mac Studio)", record: SESSION });
    const copy = join(copied.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-21).json");
    writeFileSync(copy, JSON.stringify(copied.record));
    const whole = episodeAs(t, { id: "e-20261021-c3c3c3", name: "2026-10-21 Whole (Mac Studio)", record: SESSION });
    const isWhole = (path) => path !== recordFile(older.folder, 1) && path !== copy;
    const pass = guidePass(ctxOf(t, { isWhole }), { note: false, whole: true });
    // `arriving` is in the guide's folder order, newest first by name (edit.js folders): "… Older …" sorts after "… Copied …", so it comes first.
    assert.deepEqual(pass.arriving, [older, copied].map(({ name, folder }) => ({ name, folder })));
    assert.deepEqual(pass.items.map((item) => item.record.id), [whole.record.id]);
    t.done();
  });

  it("episodeAt with whole reads no record that is not whole, and is unsure of a version beside it, never holding it on what it cannot read", async () => {
    const t = setup(); manyVideos(t, 3);   // the 2nd is read, the 3rd named: both answered
    const coming = episodeAs(t, { id: "e-20261021-c4c4c4", name: "2026-10-21 Coming (Mac Studio)", record: { ...SESSION, versionOf: idOf(2) } });
    const file = recordFile(coming.folder, 1);
    const ctx = ctxOf(t, { isWhole: (path) => path !== file });
    const names = ["readFileSync", "openSync"];
    const nameOf = (i) => `2026-10-${String(1 + i).padStart(2, "0")} Talk ${i + 1} (Mac Studio)`;
    const { result, calls } = await watched(() => {
      const arriving = episodeAtForTest(ctx, coming.name, null, { note: false, whole: true });
      const version = episodeAtForTest(ctx, nameOf(2), null, { note: false, whole: true });
      return { arriving, held: version.held, unsure: version.unsure };
    }, { names });
    assert.deepEqual(result.arriving, { name: coming.name, folder: coming.folder, arriving: true });
    assert.deepEqual([result.held, result.unsure], [false, true]);
    assert.deepEqual(calls.filter((call) => call.path === file), []);
    // Once it is whole, it is read: the 3rd is held by it, and the 2nd, not its version, is not held.
    const all = ctxOf(t, { isWhole: () => true });
    assert.equal(episodeAtForTest(all, coming.name, null, { note: false, whole: true }).inForce.id, coming.record.id);
    assert.deepEqual([1, 2].map((i) => episodeAtForTest(all, nameOf(i), null, { note: false, whole: true }).held), [false, true]);
    assert.deepEqual([1, 2].map((i) => episodeAtForTest(all, nameOf(i), null, { note: false, whole: true }).unsure), [false, false]);
    t.done();
  });

  it("hands back what the guide skips", () => {
    const t = setup(); manyVideos(t, 10);   // the 5th is handed off; the 8th is footage, the 9th left alone and the 10th archived
    // A later version of the 5th, handed off under its id at revision 2: the 5th's own hand-off is then the older.
    const handoff = "final/Talk 5 again.brimm-ops.json";
    const later = episodeAs(t, { id: "e-20261021-a5a5a5", name: "2026-10-21 Talk 5 again (Mac Studio)", record: { kind: "finished", answer: ANSWERED, reading: READ("finished"), name: { text: "Talk 5 again", placeholder: false }, versionOf: idOf(4), finished: { revision: 2, at: "2026-10-21T13:00:00-05:00", on: "Mac Studio", handoff, parts: {} } } });
    mkdirSync(join(later.folder, "final"), { recursive: true });
    writeFileSync(join(later.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: idOf(4), kind: "finished", name: "Talk 5 again" }, main: { file: "Talk 5 again.mov" } }));
    // From before the card: no answer.
    const old = episodeAs(t, { id: "e-20261014-eeeeee", name: "2026-10-14 Old talk (Mac Studio)" });
    // Written by a newer brimm-video, and a record that cannot be read.
    const newer = join(t.root, "Episodes", "2026-10-15 Newer (Mac Studio)");
    mkdirSync(join(newer, "record"), { recursive: true });
    writeFileSync(recordFile(newer, 1), JSON.stringify({ id: "e-20261015-0d0d0d", rev: 1, version: 99 }));
    const broken = join(t.root, "Episodes", "2026-10-16 Broken (Mac Studio)");
    mkdirSync(join(broken, "record"), { recursive: true });
    writeFileSync(recordFile(broken, 1), "{");
    const pass = guidePass(ctxOf(t), { note: false });
    const byWhy = (why) => pass.skipped.filter((s) => s.why === why).map((s) => (s.record ? s.record.id : s.e));
    assert.deepEqual(Object.fromEntries(["archived", "left", "part", "newer", "before-card", "older", "unreadable"].map((why) => [why, byWhy(why)])), {
      archived: [idOf(9)], left: [idOf(8)], part: [idOf(7)], newer: ["e-20261015-0d0d0d"], "before-card": [old.record.id], older: [idOf(4)],
      unreadable: [{ name: "2026-10-16 Broken (Mac Studio)", folder: broken }]
    });
    assert.equal(pass.skipped.length, 7);
    // Each skipped one but the unreadable is given as episodeAt reads it, with its record in force.
    for (const s of pass.skipped.filter((one) => one.why !== "unreadable")) assert.equal(s.e.inForce, s.record, s.why);
    assert.equal(pass.old, 1);
    assert.equal(pass.items.some((item) => item.record && item.record.id === idOf(4)), false);
    assert.equal(pass.items.some((item) => item.record && item.record.id === later.record.id), true);
    t.done();
  });
});

/** The made-up Mac's settings on the light import, as ctxOf gives them. */
const lightOf = (t) => ({ ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 });
/** `words` (by default `library`) through editMain on the made-up Mac of `t`, on the light import: its code, what it said, and its one line read
    as JSON (null unless it said one line of JSON). `over` lays other deps on it. */
async function libraryOn(t, words = ["library"], over = {}) {
  const said = [];
  const code = await editMain(words, { ...t.ctx.deps, settings: lightOf(t), ...over, say: (line) => said.push(line) });
  let line = null;
  try {
    line = said.length === 1 ? JSON.parse(said[0]) : null;
  } catch {
    line = null;
  }
  return { code, said, line };
}
/** A file in another Mac's drop folder, `parent` being Drop or Unedited Video. */
const dropOn = (t, mac, name, parent = "Drop") => {
  mkdirSync(join(t.root, parent, mac), { recursive: true });
  writeFileSync(join(t.root, parent, mac, name), "video");
};
/** The top-level fields of the library's line, in order (spec 5.2 Output). */
const FIELDS = ["library", "at", "mac", "dev", "studio", "disk", "update", "drop", "views", "places", "notes", "watch", "videos"];

describe("library: the form", () => {
  it("prints one JSON line and ends with 0", async () => {
    const t = setup(); manyVideos(t, 10);
    dropOn(t, "Sallie's laptop", "Her talk.mov");
    const r = await libraryOn(t, ["library"], { statfs: () => ({ bavail: 1000, bsize: 4096 }) });
    assert.deepEqual([r.code, r.said.length], [0, 1], r.said.join("\n"));
    assert.deepEqual(Object.keys(r.line), FIELDS);
    assert.equal(r.line.library, 1);
    assert.equal(r.line.at, localStamp(new Date(t.now())));
    assert.deepEqual([r.line.mac, r.line.dev], ["Mac Studio", false]);
    // The made-up Mac runs from a checkout (dev mode), which has no version or build; L1c gives the commit.
    assert.deepEqual(r.line.studio, { version: "", build: 0, commit: null });
    assert.deepEqual([r.line.disk, r.line.update, r.line.places, r.line.notes], [{ free: 4096000 }, { ready: false }, [], []]);
    assert.ok(Array.isArray(r.line.views) && Array.isArray(r.line.videos));
    // The top folders the window watches: Episodes, the work folder, the support folder, the exports folder, and every drop folder the guide reads.
    assert.deepEqual(r.line.watch, [
      join(t.root, "Episodes"), join(t.home, "BRIMM Video Work"), join(t.home, "Library", "Application Support", "BRIMM Video"), join(t.home, "Downloads"),
      join(t.root, "Drop", "Mac Studio"), join(t.root, "Drop", "Sallie's laptop"), join(t.root, "Unedited Video", "Sallie's laptop")
    ]);
    // An installed Mac's version and build; a Mac whose settings are a dev Mac's; free space that cannot be read.
    const build = { mode: "installed", version: "1.5.0", build: 11, commit: "", short: "abc1234", feed: "https://example.invalid/appcast.xml", channel: "stable", support: "", broken: false };
    assert.deepEqual((await libraryOn(t, ["library"], { build })).line.studio, { version: "1.5.0", build: 11, commit: null });
    assert.equal((await libraryOn(t, ["library"], { settings: { ...lightOf(t), mode: "dev" } })).line.dev, true);
    const eio = () => {
      throw Object.assign(new Error("EIO: i/o error"), { code: "EIO" });
    };
    assert.deepEqual((await libraryOn(t, ["library"], { statfs: eio })).line.disk, { free: null });
    // On any Mac, not only one on the light import, where `guide` only refuses.
    assert.deepEqual(Object.keys((await libraryOn(t, ["library"], { settings: t.ctx.settings })).line), FIELDS);
    // With --json it says the same one line, never wrapped in a reply.
    const json = await libraryOn(t, ["library", "--json"]);
    assert.deepEqual([json.code, json.said.length, Object.keys(json.line)], [0, 1, FIELDS]);
    t.done();
  });

  it("gives studio.commit on a dev Mac from git in the checkout its settings name, and null on any other or when git does not say one (design 5.5)", async () => {
    const t = setup(); manyVideos(t, 3);
    // The checkout the settings name is the one this edit.js runs from: the window's routing reached it.
    const dev = { ...lightOf(t), mode: "dev", checkout: THIS_CHECKOUT };
    const asked = [];
    /** A stand-in for the program runner whose git answers `answer` ({ code, stdout }), and which writes down every git it is asked. */
    const gitSays = (answer) => async (cmd, args, opts = {}) => {
      if (cmd === "/usr/bin/git") {
        asked.push({ args, out: opts.out, limit: opts.limit });
        return { code: 0, stderr: "", ...answer };
      }
      return { code: 0, stderr: "" };
    };
    const commitOn = async (over) => (await libraryOn(t, ["library"], over)).line.studio.commit;
    assert.equal(await commitOn({ settings: dev, run: gitSays({ stdout: "987decd0\n" }) }), "987decd0");
    assert.deepEqual(asked.map(({ args }) => args), [["-C", dev.checkout, "rev-parse", "--short=8", "HEAD"]]);
    assert.ok(asked[0].out > 0 && asked[0].limit > 0, "git's answer is read, and git is given a time limit");
    // Git that fails, that runs out of time, or that says no commit: no commit, and never its words.
    assert.equal(await commitOn({ settings: dev, run: gitSays({ code: 128, stdout: "fatal: not a git repository\n" }) }), null);
    assert.equal(await commitOn({ settings: dev, run: gitSays({ outOfTime: true, stdout: "" }) }), null);
    assert.equal(await commitOn({ settings: dev, run: gitSays({ stdout: "fatal: ZZCLIENTZZ\n" }) }), null);
    assert.equal(await commitOn({ settings: dev, run: async () => { throw new Error("no git"); } }), null);
    // A Mac not marked for development is never asked: its commit is null.
    asked.length = 0;
    assert.equal(await commitOn({ settings: lightOf(t), run: gitSays({ stdout: "987decd0\n" }) }), null);
    assert.deepEqual(asked, []);
    t.done();
  });

  it("gives no studio.commit on a dev Mac when this edit.js is not the checkout's own: the routing did not happen, so the foot names no checkout (design 5.5)", async () => {
    const t = setup(); manyVideos(t, 3);
    const asked = [];
    const run = async (cmd, args) => {
      if (cmd === "/usr/bin/git") asked.push(args);
      return { code: 0, stdout: "987decd0\n", stderr: "" };
    };
    // The app's own copy, run on the Mac Studio when the window could not learn the checkout: its settings name another folder.
    for (const checkout of ["/Users/jason/Elsewhere/brimm-video-studio", join(THIS_CHECKOUT, "tool"), dirname(THIS_CHECKOUT)]) {
      const line = (await libraryOn(t, ["library"], { settings: { ...lightOf(t), mode: "dev", checkout }, run })).line;
      assert.deepEqual([line.dev, line.studio.commit], [true, null], checkout);
    }
    assert.deepEqual(asked, [], "git is never asked of a checkout this edit.js does not run from");
    // The same checkout named through another spelling of its path is still this one.
    const line = (await libraryOn(t, ["library"], { settings: { ...lightOf(t), mode: "dev", checkout: `${THIS_CHECKOUT}/tool/..` }, run })).line;
    assert.equal(line.studio.commit, "987decd0");
    t.done();
  });

  it("writes `at` with this Mac's own offset from UTC, never as toISOString's Z", async () => {
    const t = setup(); manyVideos(t, 3);
    const was = process.env.TZ;
    try {
      for (const tz of ["America/New_York", "Asia/Kolkata", "UTC", "Pacific/Chatham"]) {
        process.env.TZ = tz;
        const { line } = await libraryOn(t);
        assert.match(line.at, /T\d\d:\d\d:\d\d[+-]\d\d:\d\d$/, `${tz}: ${line.at}`);
        assert.equal(Date.parse(line.at), Math.floor(t.now() / 1000) * 1000, `${tz}: the same moment`);
      }
    } finally {
      if (was === undefined) delete process.env.TZ;
      else process.env.TZ = was;
    }
    t.done();
  });

  it("says update.ready only while upkeep's note names a build newer than the one this Mac runs, never on a dev Mac (design 5.6)", async () => {
    const t = setup(); manyVideos(t, 3);
    const installed = (build) => ({ mode: "installed", version: "1.5.0", build, commit: "", short: "abc1234", feed: "https://example.invalid/appcast.xml", channel: "stable", support: "", broken: false });
    const ready = async (over) => (await libraryOn(t, ["library"], over)).line.update;
    const note = (build) => assert.equal(writeUpkeep(t.home, { ready: build === null ? null : { build, at: "2026-10-20T19:00:00.000Z" } }), true);
    // No note: nothing waits.
    assert.deepEqual(await ready({ build: installed(11) }), { ready: false });
    note(12);
    assert.deepEqual(await ready({ build: installed(11) }), { ready: true });
    // The same build, or an older one, noted: nothing to restart for.
    assert.deepEqual(await ready({ build: installed(12) }), { ready: false });
    assert.deepEqual(await ready({ build: installed(13) }), { ready: false });
    // A dev Mac: one run from a checkout (no build number), or one whose settings mark it dev, is never offered it.
    assert.deepEqual(await ready({}), { ready: false });
    assert.deepEqual(await ready({ build: installed(11), settings: { ...lightOf(t), mode: "dev" } }), { ready: false });
    // The note cleared: nothing waits again.
    note(null);
    assert.deepEqual(await ready({ build: installed(11) }), { ready: false });
    t.done();
  });

  it("with no settings prints the settings error line, still 0", async () => {
    const t = setup();
    const home = join(t.dir, "not set up");
    mkdirSync(home, { recursive: true });
    for (const words of [["library"], ["library", "--json"]]) {
      const r = await libraryOn(t, words, { home, settings: undefined });
      assert.deepEqual([r.code, r.said.length], [0, 1], words.join(" "));
      assert.deepEqual(r.line, { library: 1, error: { code: "settings", words: "This Mac is not set up for episodes yet. Jason runs install.sh --machine on it." } });
    }
    t.done();
  });

  it("says Dropbox's error when BRIMM Video's folder is gone, the episodes' when Episodes can't be read, and only its code for any other, still 0", async () => {
    const t = setup(); manyVideos(t, 3);
    const gone = await libraryOn(t, ["library"], { settings: { ...lightOf(t), root: join(t.dir, "gone", "BRIMM Video") } });
    assert.deepEqual([gone.code, gone.line], [0, { library: 1, error: { code: "dropbox", words: WORDS.dropboxGone } }]);
    chmodSync(t.ctx.episodes, 0o000);
    try {
      const shut = await libraryOn(t);
      assert.deepEqual([shut.code, shut.line], [0, { library: 1, error: { code: "episodes", words: WORDS.episodesUnreadable("EACCES") } }]);
    } finally {
      chmodSync(t.ctx.episodes, 0o755);
    }
    // Something nobody foresaw: a video in the drop folder whose size cannot be read. Its error names the file; the line says only its code.
    dropIn(t, "ZZCLIENTZZ call.mov");
    const stat = () => {
      throw Object.assign(new Error(`EIO: i/o error, stat '${join(t.root, "Drop", "Mac Studio", "ZZCLIENTZZ call.mov")}'`), { code: "EIO" });
    };
    const odd = await libraryOn(t, ["library"], { stat });
    assert.deepEqual([odd.code, odd.line], [0, { library: 1, error: { code: "internal", words: WORDS.stopped("EIO") } }]);
    assert.equal(odd.said.join("\n").includes("ZZCLIENTZZ"), false);
    t.done();
  });

  it("runs while an update is under way", async () => {
    const t = setup(); manyVideos(t, 3);
    assert.equal(markUpdating({ home: t.home, now: t.now() }), true);
    const r = await libraryOn(t);
    assert.deepEqual([r.code, Object.keys(r.line)], [0, FIELDS]);
    // Any other command waits for the update: the marker is live.
    assert.deepEqual((await libraryOn(t, ["guide"])).said, [UPDATING]);
    t.done();
  });

  it("says the help for words it does not know, and ends with 2", async () => {
    const t = setup();
    assert.ok(HELP.includes("  node edit.js library "), "the help has library");
    for (const words of [["library", "nothing"], ["library", "--now"]]) assert.deepEqual(await libraryOn(t, words).then((r) => [r.code, r.said]), [2, [HELP]], words.join(" "));
    t.done();
  });

  it("lists every view in sidebar order with its empty line and a count", async () => {
    const t = setup(); manyVideos(t, 10);
    const { line } = await libraryOn(t);
    // Each Mac's own view comes after them (Task 10).
    const own = line.views.filter((view) => !String(view.id).startsWith("mac:"));
    assert.deepEqual(own.map((view) => view.id), VIEWS.map((view) => view.id));
    for (const view of own) {
      const known = VIEWS.find((v) => v.id === view.id);
      assert.deepEqual([view.words, view.empty], [known.words, known.empty], view.id);
      assert.equal(view.count, line.videos.filter((video) => video.views.includes(view.id)).length, view.id);
    }
    t.done();
  });

  it("says how many videos wait in this Mac's drop folder", async () => {
    const t = setup();
    assert.deepEqual((await libraryOn(t)).line.drop, { waiting: 0, words: "" });
    // Two videos and a dotfile; another Mac's video is not this Mac's to open.
    dropIn(t, "A talk.mov"); dropIn(t, "B talk.mp4"); dropIn(t, ".DS_Store");
    dropOn(t, "Sallie's laptop", "C talk.mov");
    assert.deepEqual((await libraryOn(t)).line.drop, { waiting: 2, words: "2 videos are waiting in your drop folder." });
    // A video and a file that is none: the videos are said, as guide drop --json says them.
    const one = setup();
    dropIn(one, "A talk.mov"); dropIn(one, "notes.txt");
    assert.deepEqual((await libraryOn(one)).line.drop, { waiting: 1, words: "1 video is waiting in your drop folder." });
    t.done(); one.done();
  });

  it("lists no row for a copy held as a duplicate, and keeps the Zoom hold's row", async () => {
    const t = setup();
    // A copy of a video Episodes holds, found by its size and length whatever its name (spec 5.9): the import held it as a duplicate.
    dropIn(t, "ZZCLIENTZZ copy.mov");
    heldStatus(t, "ZZCLIENTZZ copy.mov", { import: "d1", label: "Video of 20 Oct, 14:40 (Mac Studio)", held: ALREADY, duplicate: true });
    // A Zoom download, held by a status that is no duplicate's.
    dropIn(t, "GMT20261020-140000_Recording.mp4");
    heldStatus(t, "GMT20261020-140000_Recording.mp4", { import: "d2", label: "GMT20261020-140000_Recording", held: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer." });
    const { code, said, line } = await libraryOn(t);
    assert.equal(code, 0);
    const drops = line.videos.filter((video) => video.id === null);
    assert.deepEqual(drops.map((video) => [video.name, video.stage.id]), [["a Zoom download of 5 bytes", "zoom"]]);
    assert.doesNotMatch(said[0], /ZZCLIENTZZ|14:40|already imported/);
    // The same name at another size is another recording: the hold was of the first, so it has a row, coming in.
    writeFileSync(join(t.root, "Drop", "Mac Studio", "ZZCLIENTZZ copy.mov"), "a longer video");
    const again = (await libraryOn(t)).line.videos.filter((video) => video.id === null);
    assert.deepEqual(again.map((video) => video.stage.id).sort(), ["arriving", "zoom"]);
    t.done();
  });

  it("still counts it in the drop folder's box", async () => {
    const t = setup();
    dropIn(t, "ZZCLIENTZZ copy.mov");
    heldStatus(t, "ZZCLIENTZZ copy.mov", { import: "d1", label: "Video of 20 Oct, 14:40 (Mac Studio)", held: ALREADY, duplicate: true });
    const { line } = await libraryOn(t);
    assert.deepEqual(line.videos.filter((video) => video.id === null), []);
    assert.deepEqual(line.drop, { waiting: 1, words: "1 video is waiting in your drop folder." });
    t.done();
  });

  it("says how many items wait when none is a video, naming none", async () => {
    const t = setup();
    dropIn(t, "ZZCLIENTZZ notes.txt");
    const r = await libraryOn(t);
    assert.deepEqual(r.line.drop, { waiting: 1, words: "1 item is waiting in your drop folder." });
    assert.equal(r.said[0].includes("ZZCLIENTZZ"), false);
    t.done();
  });

  it("fails closed when macOS does not let Studio look in the drop folder, and says so in the import's own words", async () => {
    const t = setup(); manyVideos(t, 3);
    dropIn(t, "A talk.mov");
    const drop = join(t.root, "Drop", "Mac Studio");
    const deny = (name, path) => (path === drop ? Object.assign(new Error(`EPERM: operation not permitted, scandir '${path}'`), { code: "EPERM" }) : null);
    const { result } = await watched(() => libraryOn(t), { names: ["readdirSync"], deny });
    assert.deepEqual([result.code, result.line.drop, result.line.notes], [0, { waiting: null, words: "" }, [WORDS.dropUnreadable]]);
    t.done();
  });

  it("gives one dropUnreadable note and drop {waiting: null} for any error reading the drop folder but ENOENT", async () => {
    for (const code of ["EACCES", "ENOTDIR", "EIO", "EPERM"]) {
      const t = setup(); manyVideos(t, 3);
      dropIn(t, "A talk.mov");
      const drop = join(t.root, "Drop", "Mac Studio");
      const deny = (name, path) => (path === drop ? Object.assign(new Error(`${code}: no, scandir '${path}'`), { code }) : null);
      const { result } = await watched(() => libraryOn(t), { names: ["readdirSync"], deny });
      assert.deepEqual([result.code, result.line.drop, result.line.notes], [0, { waiting: null, words: "" }, [WORDS.dropUnreadable]], code);
      t.done();
    }
  });

  it("says the import's finding in plain place words, naming no folder and no log", async () => {
    const t = setup(); manyVideos(t, 3);
    const drop = join(t.root, "Drop", "Mac Studio");
    mkdirSync(drop, { recursive: true });
    writeAccess(t.home, { version: 1, places: { drop: { state: "error", code: "EIO", folder: drop, at: t.now() } }, looking: null, told: {} });
    const { line } = await libraryOn(t);
    assert.deepEqual(line.notes, ["The import could not look in your drop folder (EIO). Ask Jason."]);
    // The guide's chat says where it is, and the log, for Jason: the library's foot says neither.
    const guide = (await libraryOn(t, ["guide"])).said.join("\n");
    assert.ok(guide.includes("The import could not look in your drop folder, ") && guide.includes("brimm-video.log"), guide);
    for (const words of ["›", "Drop", "Library", "brimm-video.log"]) assert.equal(line.notes.join(" ").includes(words), false, words);
    t.done();
  });

  it("gives the import's finding in notes, as the guide's overview says it", async () => {
    const t = setup(); manyVideos(t, 3);
    writeAccess(t.home, { version: 1, places: { episodes: { state: "refused", folder: t.ctx.episodes, at: t.now() } }, looking: null, told: {} });
    const { line } = await libraryOn(t);
    assert.equal(line.notes.length, 1);
    assert.ok((await libraryOn(t, ["guide"])).said.includes(line.notes[0]), line.notes[0]);
    t.done();
  });

  it("calls no findEpisode", async () => {
    const t = setup(); manyVideos(t, 10);
    dropIn(t, "New talk.mov");
    const found = [];
    const onFindEpisode = (ctx, said) => found.push(said);
    const r = await libraryOn(t, ["library"], { onFindEpisode });
    assert.deepEqual([r.code, Object.keys(r.line), found], [0, FIELDS, []]);
    // `library fetch` (Task 13) finds none either, for a record still arriving, an answered video's key or one made up (the ledger's F11).
    const coming = episodeAs(t, { id: "e-20261218-c0c0c0", name: "2026-12-18 Coming (Mac Studio)", record: SESSION });
    const isWhole = (path) => path !== recordFile(coming.folder, 1);
    const arriving = (await libraryOn(t, ["library"], { isWhole, onFindEpisode })).line.videos.find((v) => v.problem === "arriving").key;
    const readAll = async () => {};
    for (const key of [arriving, idOf(2), "a-0000000000000000"]) {
      const fetched = await libraryOn(t, ["library", "fetch", key, "--json"], { isWhole, readAll, onFindEpisode });
      assert.deepEqual([fetched.line.ok, found], [key === arriving, []], key);
    }
    // Nor does `library places` (Task 22), in any of its forms: a listing, an open of a project listed and of a key no longer listed.
    const project = join(t.home, ".hyperframes-studio", "Holiday hours");
    mkdirSync(project, { recursive: true });
    mkdirSync(join(t.home, "BRIMM Video Work", "Saved test recordings"), { recursive: true });
    writeFileSync(join(t.home, "BRIMM Video Work", "Saved test recordings", "Test.mov"), "a test");
    mkdirSync(join(dirname(t.root), "BRIMM VIDEO Transfer", "2026-10-13"), { recursive: true });
    const spawn = () => ({ status: 0, stdout: JSON.stringify({ opened: true }), stderr: "" });
    const app = { cli: process.execPath, node: process.execPath, spawn };
    const settings = { ...lightOf(t), app: "hyperframes" };
    // ffprobe's stand-in, for the test recording's length.
    const run = async () => ({ code: 0, stdout: "1.000000\n", stderr: "" });
    const listed = await libraryOn(t, ["library", "places", "hyperframes"], { onFindEpisode });
    for (const words of [["library", "places", "transcripts"], ["library", "places", "tests"], listed.line.items[0].action, ["library", "places", "hyperframes", "open", "h-000000000000", "--json"]]) {
      await libraryOn(t, words, { onFindEpisode, app, settings, run });
    }
    assert.deepEqual([listed.line.items.length, found], [1, []]);
    // The stand-in is called: a command that finds its episode calls it, so the test above would have seen it.
    await libraryOn(t, ["which", idOf(2)], { onFindEpisode });
    assert.deepEqual(found, [idOf(2)]);
    t.done();
  });

  it("under CLAUDECODE writes no chat note and clears no words", async () => {
    const t = setup(); manyVideos(t, 3);
    // A chat's words file two days old, which a chat's command takes away (held.js clearOldWords).
    const old = join(wordsFolder(t.home), "chat-1", "words.txt");
    mkdirSync(dirname(old), { recursive: true });
    writeFileSync(old, "words");
    const then = new Date(t.now() - 2 * 24 * 3600 * 1000);
    utimesSync(old, then, then);
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const r = await libraryOn(t, ["library"], { env: { CLAUDECODE: "1" } });
    assert.deepEqual([r.code, Object.keys(r.line)], [0, FIELDS]);
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    // Any other command a chat runs notes the chat and takes the old words away: the test above would have seen it.
    await libraryOn(t, ["episodes"], { env: { CLAUDECODE: "1" } });
    assert.equal(existsSync(old), false);
    assert.notDeepEqual(snapshotOf(t.home), before[0]);
    t.done();
  });
});

// Task 10: this Mac's rows and the views. ZZCLIENTZZ stands for a client's name: it is in the folder's name, the file's, the name she gave,
// the aliases and source the guide's facts hold, and the Reel titles of every gated video below, and nothing the library says may hold it.
const MAC = "Mac Studio";
const CLIENT_REEL = [{ n: 1, status: "candidate", from: 1, to: 9, title: "ZZCLIENTZZ tip", why: "It stands alone.", files: [], pushed: [] }];
/** A video's own fields, its recording named for a client. */
const clientVideo = (day, what) => ({ video: { file: `ZZCLIENTZZ ${what}.mov`, bytes: 1200, seconds: 600, recorded: `2026-12-${day}`, recordedFrom: "video" }, imported: { on: MAC, at: `2026-12-${day}T10:00:00-05:00` }, label: `Video of ${Number(day)} Dec, 10:00 (${MAC})`, reels: CLIENT_REEL });
/** An episode of the made-up world, with its recording in its folder. */
const clientEpisode = (t, id, day, what, record) => {
  const found = episodeAs(t, { id, name: `2026-12-${day} ZZCLIENTZZ ${what} (${MAC})`, record: { ...clientVideo(day, what), ...record } });
  writeFileSync(join(found.folder, `ZZCLIENTZZ ${what}.mov`), "a recording");
  return found;
};
/** Every gated row the library lists or passes over, each named for a client, and a drop file: a video waiting for her answer, a session she
    gave her own name, a session cleared, a video held beside a session, a video left alone, a plan and its footage part, and a video in this
    Mac's drop folder. Gives the ids. */
function clientWorld(t) {
  const ids = { waiting: "e-20261201-a10001", session: "e-20261202-a10002", cleared: "e-20261203-a10003", held: "e-20261204-a10004", left: "e-20261205-a10005", plan: "e-20261206-a10006", part: "e-20261207-a10007" };
  clientEpisode(t, ids.waiting, "01", "call", { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 10:00", came: "camera", match: null }, name: { text: "ZZCLIENTZZ call", placeholder: true } });
  clientEpisode(t, ids.session, "02", "coaching", { ...SESSION, label: "Session, 2026-12-02", name: { text: "ZZCLIENTZZ coaching", placeholder: false }, imported: { on: MAC, at: "2026-12-02T10:00:00-05:00" }, versionOf: ids.held });
  clientEpisode(t, ids.cleared, "03", "cleared", { kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "ZZCLIENTZZ cleared", placeholder: false }, session: { ...MARK, cleared: { at: "2026-10-20T09:00:00-05:00", on: MAC, to: "raw", confirmed: "dialog" } } });
  clientEpisode(t, ids.held, "04", "again", { kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "ZZCLIENTZZ again", placeholder: false } });
  clientEpisode(t, ids.left, "05", "left", { kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null }, name: { text: "ZZCLIENTZZ left", placeholder: true } });
  const at = "2026-12-06T10:00:00-05:00";
  episodeAs(t, { id: ids.plan, name: `2026-12-06 Spring offer (${MAC})`, record: { kind: null, video: null, imported: { on: MAC, at }, files: {}, name: { text: "Spring offer", placeholder: false }, answer: { state: "planned", by: "plan new", on: MAC, at, private: "no" },
    planned: { route: "script", title: "Spring offer", voice: null, at, on: MAC, set: at, cues: [], shots: [{ n: 1, kind: "talking", what: "Open to the camera." }], lines: ["One."], filmed: null } } });
  clientEpisode(t, ids.part, "07", "part", { kind: null, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: "2026-12-07T10:00:00-05:00", private: "no" }, name: { text: "ZZCLIENTZZ part", placeholder: true }, partOf: { id: ids.plan, as: "talking", shot: null, client: false } });
  dropIn(t, "ZZCLIENTZZ new.mov");
  return ids;
}
/** A path no library run may open: a recording, a copy in Original files, or a video in an episode's work folder. */
const isVideoPath = (t) => (path) => /\.(mov|mp4|m4v)$/i.test(path) || path.includes("/Original files/") || (path.startsWith(workFolder(t.home)) && path.split("/").includes("video"));
/** A record of the made-up world kept or imported on another Mac (`on`), answered and named, that Mac's spelling as given. */
const elsewhere = (t, id, day, { imported, local } = {}) =>
  episodeAs(t, { id, name: `2026-12-${day} Talk on ${day} (${MAC})`, record: { kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: `Talk on ${day}`, placeholder: false }, imported: { on: imported, at: `2026-12-${day}T10:00:00-05:00` }, ...(local ? { version: 6, local: { on: local } } : {}) } });
/** A row's place in the sidebar's order of lifecycle views: a row in none comes after them all. */
const groupOf = (row) => {
  const at = LIFECYCLE.findIndex((view) => row.views.includes(view));
  return at < 0 ? LIFECYCLE.length : at;
};

describe("library: this Mac's rows and the views", () => {
  it("never says ZZCLIENTZZ", async () => {
    const t = setup(); manyVideos(t, 10);
    const ids = clientWorld(t);
    // And Task 12's: the videos another Mac keeps, and the stray items in Episodes (strayWorld).
    const stray = strayWorld(t);
    const deny = (name, path) => (isVideoPath(t)(path) ? Object.assign(new Error(`EPERM: a video was opened: ${path}`), { code: "EPERM" }) : null);
    const { result, calls } = await watched(() => libraryOn(t, ["library"], { isWhole: stray.isWhole }), { names: ["readFileSync", "openSync", "createReadStream"], deny });
    assert.deepEqual(calls.filter((call) => isVideoPath(t)(call.path)), [], "no video is opened");
    assert.equal(result.code, 0);
    assert.ok(result.line && Array.isArray(result.line.videos), result.said.join("\n"));
    assert.equal(JSON.stringify(result.line).includes("ZZCLIENTZZ"), false, result.said[0]);
    // The rows it names are there, each named by its label, and the drop file by what it is and its size.
    const byId = Object.fromEntries(result.line.videos.filter((v) => v.id).map((v) => [v.id, v]));
    assert.deepEqual([ids.waiting, ids.session, ids.cleared, ids.held].map((id) => byId[id] && byId[id].name), ["Video of 1 Dec, 10:00 (Mac Studio)", "Session, 2026-12-02", "Video of 3 Dec, 10:00 (Mac Studio)", "Video of 4 Dec, 10:00 (Mac Studio)"]);
    for (const id of [ids.waiting, ids.session, ids.cleared, ids.held]) assert.equal(byId[id].gated, true, id);
    const drop = result.line.videos.find((v) => v.id === null && v.problem === null);
    assert.deepEqual([drop.name, drop.gated, drop.tile], ["a video of 5 bytes", true, { kind: "unanswered", words: "?" }]);
    assert.match(drop.key, /^[0-9a-f]{12}$/);
    // Task 12's rows are there too, each by its label or its day: the laptop's session and its video waiting for an answer, the copied session's
    // two folders, the newer record, the session still arriving, and the two hand-made folders with no record yet, arriving too.
    const all = JSON.stringify(result.line);
    for (const words of ["conflicted copy", "Call", "notes.txt"]) assert.equal(all.includes(words), false, words);
    assert.deepEqual([stray.ids.there, stray.ids.unanswered].map((id) => byId[id] && [byId[id].name, byId[id].here]), [["Session, 2026-12-08", false], ["Video of 9 Dec, 10:00 (Sallie's laptop)", false]]);
    assert.equal(result.line.videos.filter((v) => v.id === stray.ids.copied).length, 2);
    assert.deepEqual(["newer", "arriving", "unreadable"].map((problem) => result.line.videos.filter((v) => v.problem === problem).length), [1, 3, 0]);
    t.done();
  });

  it("changes no file, its bytes or its times", async () => {
    const t = setup(); manyVideos(t, 10);
    clientWorld(t);
    writeGuideNotes(t.home, { version: 1, handoffs: {}, finished: { [idOf(1)]: "2026-10-20T09:00:00-05:00" } });
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const r = await libraryOn(t);
    assert.ok(r.line.videos.length > 10, r.said.join("\n"));
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    t.done();
  });

  it("puts each unarchived row in at most one lifecycle view, and the counts match", async () => {
    const t = setup(); manyVideos(t, 20);
    clientWorld(t);
    elsewhere(t, "e-20261210-b10010", "10", { imported: "Sallie's laptop" });
    const { line } = await libraryOn(t);
    // 20 made-up videos less the two parts, two of them archived, the world's waiting, session, cleared, held, left alone, plan and drop,
    // and the video imported on the laptop. A video left alone is a row of Left alone (Task 12).
    assert.equal(line.videos.length, 20 - 2 + 7 + 1);
    const archived = line.videos.filter((video) => video.stage.id === "archived");
    assert.deepEqual(archived.map((video) => video.views), [["archived"], ["archived"]], "an archived video is in Archived alone");
    for (const video of line.videos.filter((one) => !archived.includes(one))) {
      assert.ok(video.views.filter((view) => LIFECYCLE.includes(view)).length <= 1, `${video.name}: ${video.views}`);
      assert.ok(video.views.includes("all"), video.name);
      assert.equal(video.views.filter((view) => view.startsWith("mac:")).length, 1, video.name);
    }
    for (const view of line.views) assert.equal(view.count, line.videos.filter((video) => video.views.includes(view.id)).length, view.id);
    assert.equal(line.views.find((view) => view.id === "all").count, line.videos.length - archived.length);
    t.done();
  });

  it("lists a session, and a video held beside one, in Sessions and in its lifecycle view", async () => {
    const t = setup(); manyVideos(t, 10);
    const ids = clientWorld(t);
    const { line } = await libraryOn(t);
    const byId = Object.fromEntries(line.videos.filter((v) => v.id).map((v) => [v.id, v]));
    for (const id of [ids.session, ids.cleared, ids.held, idOf(5)]) {
      assert.ok(byId[id].views.includes("sessions"), id);
      assert.equal(byId[id].views.filter((view) => LIFECYCLE.includes(view)).length, 1, id);
      assert.equal(byId[id].session, true, id);
      assert.deepEqual(byId[id].tile, { kind: "session", words: "S" }, id);
    }
    assert.equal(byId[ids.held].stage.id, "held-session");
    // A session's line says "session" once: its stage's words say it, so its kind's are left out.
    for (const video of line.videos) assert.ok((video.line.match(/session/gi) || []).length <= 1, video.line);
    assert.match(byId[ids.session].line, /^Session: /);
    for (const id of [ids.waiting, idOf(2), ids.plan]) assert.equal(byId[id].views.includes("sessions"), false, id);
    assert.equal(line.views.find((view) => view.id === "sessions").count, 4);
    t.done();
  });

  it("groups All and each Mac view by lifecycle view in sidebar order", async () => {
    const t = setup(); manyVideos(t, 20);
    clientWorld(t);
    elsewhere(t, "e-20261210-b10010", "10", { imported: "Mac Studio", local: "Sallie's laptop" });
    elsewhere(t, "e-20261211-b10011", "11", { imported: "Sallie's laptop" });
    const { line } = await libraryOn(t);
    for (const view of line.views.filter((v) => v.id === "all" || v.id.startsWith("mac:"))) {
      const rows = line.videos.filter((video) => video.views.includes(view.id));
      const groups = rows.map(groupOf);
      assert.deepEqual(groups, [...groups].sort((a, b) => a - b), view.id);
      // Within Waiting on you, a video waiting for her answer comes first, as the guide says them.
      const waiting = rows.filter((row) => row.views.includes("waiting")).map((row) => row.stage.id === "waiting");
      assert.deepEqual(waiting, [...waiting].sort((a, b) => Number(b) - Number(a)), view.id);
    }
    assert.ok(new Set(line.videos.map(groupOf)).size >= 4, "the world reaches four lifecycle views");
    t.done();
  });

  it("puts a row in its Mac's view by local.on, else imported.on", async () => {
    const t = setup(); manyVideos(t, 3);
    const keptHere = elsewhere(t, "e-20261210-b10010", "10", { imported: "Sallie's laptop", local: MAC });
    const keptThere = elsewhere(t, "e-20261211-b10011", "11", { imported: MAC, local: "Sallie's laptop" });
    const importedThere = elsewhere(t, "e-20261212-b10012", "12", { imported: "Sallie's laptop" });
    const { line } = await libraryOn(t);
    const macs = line.views.filter((view) => view.id.startsWith("mac:"));
    assert.deepEqual(macs.map(({ id, words, count }) => ({ id, words, count })), [{ id: "mac:mac-studio", words: "This Mac", count: 4 }, { id: "mac:sallie-s-laptop", words: "Sallie's laptop", count: 2 }]);
    const byId = Object.fromEntries(line.videos.map((v) => [v.id, v]));
    assert.deepEqual([keptHere, keptThere, importedThere].map((e) => [byId[e.record.id].views.at(-1), byId[e.record.id].mac]), [["mac:mac-studio", "This Mac"], ["mac:sallie-s-laptop", "Sallie's laptop"], ["mac:sallie-s-laptop", "Sallie's laptop"]]);
    // A video kept on another Mac is not this Mac's to change: never in Waiting on you, and no button.
    const there = byId[keptThere.record.id];
    assert.deepEqual([there.here, there.stage.view, there.button], [false, "progress", null]);
    assert.equal(byId[keptHere.record.id].here, true);
    t.done();
  });

  it("says the guide's sentence word for word, with the library's name", async () => {
    const t = setup(); manyVideos(t, 20);
    clientWorld(t);
    const { line } = await libraryOn(t);
    const ctx = contextFor({ ...t.ctx.deps, settings: lightOf(t) });
    const pass = guidePass(ctx, { note: false, whole: true });
    const notes = readGuideNotes(t.home);
    let compared = 0;
    for (const item of pass.items.filter((one) => one.record)) {
      const row = line.videos.find((video) => video.id === item.record.id);
      const next = nextFor({ ...item.facts, name: row.name }, notes, ctx.now());
      assert.deepEqual(row.next, { text: next.text, after: next.after || "" }, row.name);
      assert.equal(row.stage.id, next.stage, row.name);
      compared += 1;
    }
    assert.ok(compared >= 15, `${compared} rows compared`);
    assert.ok(line.videos.some((video) => video.next.after), "a row with an after: BRIMM Ops' step");
    t.done();
  });

  it("gives a finished video the done stage in Handed off", async () => {
    const t = setup(); manyVideos(t, 5);   // the 5th is handed off
    // Until she says it is finished, it waits in BRIMM Ops, at its hand-off's revision.
    const ops = (await libraryOn(t)).line.videos.find((video) => video.id === idOf(4));
    assert.deepEqual(ops.stage, { id: "ops", words: "Handed off · revision 1 · waiting in BRIMM Ops", view: "handed" });
    writeGuideNotes(t.home, { version: 1, handoffs: {}, finished: { [idOf(4)]: "2026-10-20T09:00:00-05:00" } });
    const { line } = await libraryOn(t);
    const row = line.videos.find((video) => video.id === idOf(4));
    assert.deepEqual(row.stage, { id: "done", words: "Done", view: "handed" });
    assert.deepEqual(row.next, { text: "Talk 5 is done: nothing is left to do for it.", after: "" });
    assert.ok(row.views.includes("handed"));
    assert.equal(row.button, null);
    assert.ok(row.trail.every((step) => step.state === "done"), JSON.stringify(row.trail));
    // Its second line says where its recording is, Dropbox, before its kind.
    assert.equal(row.line, "Done · Dropbox · finished video");
    t.done();
  });

  it("gives one Mac view, one id and one count for one Mac spelled two ways", async () => {
    const t = setup();
    // Episodes are read newest first by name: the 13th's spelling is the first seen.
    elsewhere(t, "e-20261213-b10013", "13", { imported: "Sallie's laptop" });
    elsewhere(t, "e-20261212-b10012", "12", { imported: "Sallie’s laptop" });
    const { line } = await libraryOn(t);
    const macs = line.views.filter((view) => view.id.startsWith("mac:"));
    assert.deepEqual(macs.map(({ id, words, count }) => ({ id, words, count })), [{ id: "mac:mac-studio", words: "This Mac", count: 0 }, { id: "mac:sallie-s-laptop", words: "Sallie's laptop", count: 2 }]);
    assert.deepEqual(line.videos.map((video) => [video.mac, video.views.at(-1)]), [["Sallie's laptop", "mac:sallie-s-laptop"], ["Sallie's laptop", "mac:sallie-s-laptop"]]);
    t.done();
  });
});

// Task 11: a row's details: its FILES, its HyperFrames projects, its Reel Kit edits, BRIMM Ops, and Play.
/** The episode folder of the i-th made-up video (library-world.js manyVideos). */
const folderOf = (i) => `2026-10-${String(1 + (i % 20)).padStart(2, "0")} Talk ${i + 1} (${MAC})`;
/** The i-th made-up video's main project, on this Mac: its folder made in the episode's work folder. Gives its name. */
const projectHere = (t, i, part = "main") => {
  const name = projectName({ name: `Talk ${i + 1}`, part, id: idOf(i) });
  mkdirSync(join(episodeWork(t.home, folderOf(i)), name), { recursive: true });
  return name;
};
/** Every action a row offers, in its details and its button: { at, action }. */
const ARCHIVE = (video) => ({ do: "run", label: "Archive", run: ["archive", video.id, "--json"], say: `What's next for “${video.name}”?` });
const FREE = (video) => ({ do: "run", label: "Free up space", run: ["free", video.id, "--json"], say: `What's next for “${video.name}”?` });
const PLAY = (video) => ({ do: "run", label: "Play", run: ["which", video.id, "--copy-only", "--json"], say: `What's next for “${video.name}”?` });
const SHOW = (video, role) => ({ do: "run", label: "Show in Finder", run: ["reveal", video.id, role, "--json"], say: `What's next for “${video.name}”?` });
const DOWNLOAD = (video) => ({ do: "files", label: "Download", job: "download", id: video.id, name: video.name });
const KEEP = (video) => ({ do: "files", label: "Keep in the cloud only", job: "online", id: video.id, name: video.name });
const COPY = (video, job = "copy-original") => ({ do: "files", label: "Copy to…", job, id: video.id, name: video.name });
/** A video of this Mac's, "<text>", answered and kept on this Mac: its recording's copy is in Original files, which its record lists unless
    `listed` is false, and this Mac has a copy of its own unless `mac` is false. `over` lays other fields on its record. */
function keptVideo(t, id, text, { listed = true, mac = true, over = {} } = {}) {
  const file = `${text}.mov`;
  const found = episodeAs(t, { id, name: `2026-12-14 ${text} (${MAC})`, record: {
    kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text, placeholder: false }, version: 6,
    video: { file, bytes: 300, seconds: 60, recorded: "2026-12-14", recordedFrom: "video" }, imported: { on: MAC, at: "2026-12-14T10:00:00-05:00" },
    local: { on: MAC, ...(listed ? { original: { file, bytes: 300, mtimeMs: 1 } } : {}) },
    files: { [file]: 300, ...(listed ? { [`${ORIGINALS_FOLDER}/${file}`]: 300 } : {}) }, ...over } });
  const original = join(found.folder, ORIGINALS_FOLDER, file);
  if (listed) {
    mkdirSync(dirname(original), { recursive: true });
    writeFileSync(original, "v".repeat(300));
  }
  const own = join(episodeFilesFolder(t.home, found.name), file);
  if (mac) {
    mkdirSync(dirname(own), { recursive: true });
    writeFileSync(own, "v".repeat(300));
  }
  return { ...found, id, original, own };
}
/** A hand-off at `revision` for keptVideo's `over`, whose parts are `keys` ("main", "reel 1"), each a file of final/; and `write` its files into the
    episode `found`, each but those of `lost`. */
function handedOff(text, keys, revision = 1) {
  const at = "2026-12-15T10:00:00-05:00";
  const handoff = `final/${text}.brimm-ops.json`;
  const parts = Object.fromEntries(keys.map((key) => [key, { v: 0, file: `final/${text} ${key}.mp4`, bytes: 9, seconds: 60, source: { bytes: 9, mtimeMs: 1 }, project: `${text} ${key}` }]));
  const write = (found, lost = []) => {
    mkdirSync(join(found.folder, "final"), { recursive: true });
    writeFileSync(join(found.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision, video: { id: found.id, kind: "finished", name: text }, main: { file: `${text}.mov` } }));
    for (const [key, part] of Object.entries(parts)) if (!lost.includes(key)) writeFileSync(join(found.folder, part.file), "an export");
  };
  return { finished: { revision, at, on: MAC, handoff, parts }, write };
}
/** Each FILES row's actions, by its role. */
const byRole = (video) => Object.fromEntries(video.files.map((file) => [file.role, file.actions]));
const actionsOf = (video) => [
  ...video.actions.map((action) => ({ at: "actions", action })),
  ...video.files.flatMap((file) => file.actions.map((action) => ({ at: `files ${file.role}`, action }))),
  ...video.projects.filter((project) => project.action).map((project) => ({ at: `project ${project.words}`, action: project.action })),
  ...(video.button ? [{ at: "button", action: video.button }] : [])
];
const REVEAL_ROLES = ["recording", "original", "copy", "final"];

describe("library: a row's details", () => {
  it("leaves the export's place out when Downloads cannot be read", async () => {
    const t = setup(); manyVideos(t, 5);
    const project = projectHere(t, 3);
    const downloads = downloadsFolder(t.home);
    mkdirSync(downloads, { recursive: true });
    writeFileSync(join(downloads, `${project} 2026-10-20 14.00.mp4`), "an export");
    // While Downloads can be read, the export is found there, and its project says when it was exported.
    const seen = (await libraryOn(t)).line.videos.find((video) => video.id === idOf(3));
    const found = seen.files.find((file) => file.role === "exports");
    assert.deepEqual([found.words, found.place, found.where, found.cloud, found.bytes, found.actions], ["Exports", "downloads", "Downloads", false, 9, []]);
    assert.deepEqual(seen.projects, [{ words: "Main video, exported 20 Oct", action: { do: "run", label: "Open", run: ["app", idOf(3), "--json"], say: `Open “${seen.name}” in HyperFrames` } }]);
    // The import noted that this Mac refused it Downloads; and Downloads now refuses this pass too.
    writeAccess(t.home, { version: 1, places: { downloads: { state: "refused", folder: downloads, at: t.now() } }, looking: null, told: {} });
    const readdir = (path, ...rest) => {
      if (resolve(String(path)) === resolve(downloads)) throw Object.assign(new Error(`EPERM: operation not permitted, scandir '${path}'`), { code: "EPERM" });
      return readdirSync(path, ...rest);
    };
    const r = await libraryOn(t, ["library"], { readdir });
    assert.equal(r.code, 0);
    assert.equal(r.said.length, 1, r.said.join("\n"));
    assert.equal(r.line.error, undefined);
    const row = r.line.videos.find((video) => video.id === idOf(3));
    const exports = row.files.find((file) => file.role === "exports");
    assert.deepEqual([exports.words, exports.place, exports.where, exports.cloud, exports.bytes, exports.actions], ["Exports", null, "", false, null, []]);
    // Its project is still listed, with no word of an export it could not look for.
    assert.deepEqual(row.projects.map((p) => p.words), ["Main video"]);
    // The foot gives the import's own words for a refused Downloads, once, and the library adds none of its own.
    assert.equal(r.line.notes.length, 1, r.line.notes.join("\n"));
    assert.ok(r.line.notes[0].startsWith("This Mac does not let the import look in Downloads, so the exports HyperFrames put there stay there."), r.line.notes[0]);
    t.done();
  });

  it("says in a row's second line where its recording is, and for an exported video where its export was found", async () => {
    const t = setup(); manyVideos(t, 5);
    const project = projectHere(t, 3);
    const downloads = downloadsFolder(t.home);
    mkdirSync(downloads, { recursive: true });
    writeFileSync(join(downloads, `${project} 2026-10-20 14.00.mp4`), "an export");
    // A video kept on this Mac, its recording here.
    const kept = episodeAs(t, { id: "e-20261214-c10014", name: `2026-12-14 Kept here (${MAC})`, record: {
      kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Kept here", placeholder: false }, version: 6, local: { on: MAC },
      video: { file: "Kept here.mov", bytes: 300, seconds: 60, recorded: "2026-12-14", recordedFrom: "video" }, imported: { on: MAC, at: "2026-12-14T10:00:00-05:00" },
      files: { "Kept here.mov": 300 } } });
    mkdirSync(episodeFilesFolder(t.home, kept.name), { recursive: true });
    writeFileSync(join(episodeFilesFolder(t.home, kept.name), "Kept here.mov"), "v".repeat(300));
    const byId = rowsById((await libraryOn(t)).line);
    // The stage's words, one detail, the place and the kind (spec 5.1 Rows): the detail is where an exported video's export was found.
    assert.deepEqual([idOf(3), idOf(1), idOf(0), kept.record.id].map((id) => byId[id].line), [
      "Exported · found in Downloads · Dropbox · raw video", "Check spellings · Dropbox · raw video", "Needs your answer · Dropbox", "Check spellings · This Mac · raw video"
    ]);
    // An export found in the folder this Mac picked for them, not Downloads, is found on this Mac.
    const picked = join(t.home, "Exports");
    mkdirSync(picked, { recursive: true });
    writeFileSync(join(picked, `${project} 2026-10-20 15.00.mp4`), "an export");
    rmSync(join(downloads, `${project} 2026-10-20 14.00.mp4`));
    const there = rowsById((await libraryOn(t, ["library"], { settings: { ...lightOf(t), exportsPath: picked } })).line)[idOf(3)];
    assert.equal(there.line, "Exported · found on this Mac · Dropbox · raw video");
    for (const words of [WORDS.exportsFound("downloads"), WORDS.exportsFound("here")]) assert.ok(APPROVAL.has(words), words);
    t.done();
  });

  it("says the day an export was made in this Mac's zone, not the process's", async () => {
    const t = setup(); manyVideos(t, 5);
    const project = projectHere(t, 3);
    const downloads = downloadsFolder(t.home);
    mkdirSync(downloads, { recursive: true });
    const exported = join(downloads, `${project} 2026-10-20 23.30.mp4`);
    writeFileSync(exported, "an export");
    // Half past eleven at night on the 20th at UTC-12 is the 21st from UTC-11 to UTC+12: the day said is the zone's.
    const late = (await libraryOn(t, ["library"], { zone: fixedZone(-720) })).line.videos.find((video) => video.id === idOf(3));
    assert.deepEqual(late.projects.map((p) => p.words), ["Main video, exported 20 Oct"]);
    // And half past midnight on the 20th at UTC+14 is the 19th from UTC-10 to UTC+13.
    rmSync(exported);
    writeFileSync(join(downloads, `${project} 2026-10-20 00.30.mp4`), "an export");
    const early = (await libraryOn(t, ["library"], { zone: fixedZone(840) })).line.videos.find((video) => video.id === idOf(3));
    assert.deepEqual(early.projects.map((p) => p.words), ["Main video, exported 20 Oct"]);
    t.done();
  });

  it("says the day a handed-off part's export was made in this Mac's zone", async () => {
    const t = setup(); manyVideos(t, 3);
    const at = "2026-12-15T10:00:00-05:00";
    const name = "Handed main";
    // Its export was last changed at 2026-12-14 11:30 UTC: the 14th at UTC-12 (half past eleven at night on the 13th), the 15th at UTC+14.
    const mtimeMs = Date.UTC(2026, 11, 14, 11, 30);
    const handed = episodeAs(t, { id: "e-20261215-c20015", name: `2026-12-15 Handed (${MAC})`, record: {
      kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Handed", placeholder: false },
      video: { file: "Handed.mov", bytes: 12, seconds: 60, recorded: "2026-12-15", recordedFrom: "video" }, imported: { on: MAC, at },
      app: { toolchain: PIN.version, projects: [{ key: "main", name, madeAt: at, on: MAC, from: { file: "Handed.mov", bytes: 12, modified: at }, workingCopy: { bytes: 16, seconds: 60, fps: 30 }, opened: [at], handover: false, fromSuggestion: null, state: "opened" }] },
      finished: { revision: 1, at, on: MAC, handoff: "final/Handed.brimm-ops.json", parts: { main: { v: 0, file: "final/Handed main.mp4", bytes: 9, seconds: 60, source: { bytes: 9, mtimeMs }, project: name } } } } });
    const wordsAt = async (minutes) => (await libraryOn(t, ["library"], { zone: fixedZone(minutes) })).line.videos.find((video) => video.id === handed.record.id).projects.map((p) => p.words);
    assert.deepEqual(await wordsAt(-720), ["Main video, exported 13 Dec"]);
    assert.deepEqual(await wordsAt(840), ["Main video, exported 15 Dec"]);
    t.done();
  });

  it("marks Missing a file the record expects here", async () => {
    const t = setup(); manyVideos(t, 3);
    const kept = episodeAs(t, { id: "e-20261214-c10014", name: `2026-12-14 Kept here (${MAC})`, record: {
      kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Kept here", placeholder: false }, version: 6, local: { on: MAC },
      video: { file: "Kept here.mov", bytes: 300, seconds: 60, recorded: "2026-12-14", recordedFrom: "video" }, imported: { on: MAC, at: "2026-12-14T10:00:00-05:00" },
      files: { "Kept here.mov": 300, "Kept here.transcript.txt": 40, "Kept here.srt": 20 } } });
    // Its transcript is on this Mac; its recording and its captions are not.
    const own = episodeFilesFolder(t.home, kept.name);
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, "Kept here.transcript.txt"), "w".repeat(40));
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const r = await libraryOn(t);
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before, "nothing is written");
    const row = r.line.videos.find((video) => video.id === kept.record.id);
    const byRole = Object.fromEntries(row.files.map((file) => [file.role, file]));
    assert.deepEqual(row.files.map((file) => file.role), ["recording", "words", "record"]);
    assert.deepEqual([byRole.recording.words, byRole.recording.place, byRole.recording.where, byRole.recording.bytes, byRole.recording.actions], ["Recording, for editing", "missing", "Missing", null, []]);
    assert.deepEqual([byRole.words.words, byRole.words.place, byRole.words.where, byRole.words.bytes], ["Words and captions", "missing", "Missing", null]);
    assert.deepEqual([byRole.record.words, byRole.record.place, byRole.record.where, byRole.record.cloud], ["Record", "dropbox", "Dropbox", false]);
    assert.ok(byRole.record.bytes > 0, String(byRole.record.bytes));
    // The row stays, and nothing plays.
    assert.deepEqual(row.actions, [FREE(row), ARCHIVE(row)]);
    // Once both are there, the words are This Mac's, with their sizes added up, and the recording plays.
    writeFileSync(join(own, "Kept here.srt"), "c".repeat(20));
    writeFileSync(join(own, "Kept here.mov"), "v".repeat(300));
    const again = (await libraryOn(t)).line.videos.find((video) => video.id === kept.record.id);
    const now = Object.fromEntries(again.files.map((file) => [file.role, file]));
    assert.deepEqual([now.recording.place, now.recording.where, now.recording.bytes], ["here", "This Mac", 300]);
    assert.deepEqual([now.words.place, now.words.where, now.words.bytes], ["here", "This Mac", 60]);
    assert.deepEqual(again.actions, [{ do: "run", label: "Play", run: ["which", kept.record.id, "--copy-only", "--json"], say: "What's next for “Kept here”?" }, FREE(again), ARCHIVE(again)]);
    t.done();
  });

  it("offers Free up space between Play and Archive, only for a video of its own on this Mac that is not gated, archived, left alone, a plan or an older version (plan L4b, Task 1)", async () => {
    const t = setup(); manyVideos(t, 10);   // the 5th is handed off
    const ids = clientWorld(t);
    /** Keep the episode `name`'s files on `on`, as a version 6 record says it, laid over the record it has. */
    const keep = (name, on, over = {}) => {
      const folder = join(t.root, "Episodes", name);
      const { record } = readEpisode(folder);
      const next = { ...record, ...over, local: { on } };
      writeFileSync(recordFile(folder, record.rev), recordText({ ...next, version: Math.max(6, layoutOf(next)) }));
    };
    const nameOfId = (id) => readdirSync(join(t.root, "Episodes")).find((name) => readEpisode(join(t.root, "Episodes", name)).record?.id === id);
    const record = (text) => ({ kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text, placeholder: false }, version: 6, local: { on: MAC }, video: { file: `${text}.mov`, bytes: 300, seconds: 60, recorded: "2026-12-14", recordedFrom: "video" }, imported: { on: MAC, at: "2026-12-14T10:00:00-05:00" }, files: { [`${text}.mov`]: 300 } });
    const made = (id, text, over = {}) => episodeAs(t, { id, name: `2026-12-14 ${text} (${MAC})`, record: { ...record(text), ...over } });
    const keptVideo = made("e-20261214-c10014", "Kept here");
    const kept = keptVideo.record.id;
    mkdirSync(episodeFilesFolder(t.home, keptVideo.name), { recursive: true });
    writeFileSync(join(episodeFilesFolder(t.home, keptVideo.name), "Kept here.mov"), "v".repeat(300));
    const archived = made("e-20261214-c10015", "Put away", { archived: { at: "2026-12-15T10:00:00-05:00" } }).record.id;
    const away = made("e-20261214-c10016", "Kept there", { local: { on: "Sallie's laptop" } }).record.id;
    // One from before the card, which the guide passes over (passedOverRows): it gets Archive, so this too.
    const old = episodeAs(t, { id: "e-20261014-eeeeee", name: `2026-10-14 Old talk (${MAC})`, record: { version: 6, local: { on: MAC } } }).record.id;
    // Each of these is kept on this Mac too, so that only what it is keeps the button off it.
    const left = ids.left;
    for (const id of [ids.session, ids.cleared, ids.waiting, ids.held, ids.plan, left]) keep(nameOfId(id), MAC);
    // An older version of a video handed off again, and one Dropbox left in two copies.
    const older = idOf(4);
    keep(nameOfId(older), MAC);
    const handoff = "final/Talk 5 again.brimm-ops.json";
    const later = made("e-20261021-a5a5a5", "Talk 5 again", { versionOf: older, finished: { revision: 2, at: "2026-10-21T13:00:00-05:00", on: MAC, handoff, parts: {} } });
    mkdirSync(join(later.folder, "final"), { recursive: true });
    writeFileSync(join(later.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: older, kind: "finished", name: "Talk 5 again" }, main: { file: "Talk 5 again.mov" } }));
    const two = made("e-20261214-c10017", "Two copies");
    writeFileSync(join(two.folder, "record", "0001 (Mac Studio's conflicted copy 2026-10-28).json"), recordText({ ...two.record, name: { text: "Another", placeholder: false } }));
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const byId = rowsById(line);
    assert.deepEqual(byId[idOf(1)].actions, [PLAY(byId[idOf(1)]), ARCHIVE(byId[idOf(1)])]);   // manyVideos' records have no `local`
    assert.deepEqual(byId[kept].actions, [PLAY(byId[kept]), FREE(byId[kept]), ARCHIVE(byId[kept])]);
    assert.ok(byId[later.record.id].actions.some((a) => a.label === "Free up space"), "a video handed off keeps it");
    assert.deepEqual([byId[old].stage.id, byId[old].actions], ["before-card", [FREE(byId[old]), ARCHIVE(byId[old])]]);
    assert.equal(byId[two.record.id].problem, "conflicted");
    assert.deepEqual([byId[ids.plan].gated, byId[older].views.includes("handed"), byId[away].here], [false, false, false]);
    for (const id of [ids.session, ids.cleared, ids.waiting, ids.held, ids.plan, archived, left, away, older, two.record.id]) {
      assert.ok(byId[id], `${id} has a row`);
      assert.ok(!byId[id].actions.some((a) => a.label === "Free up space"), id);
    }
    // While a folder still arrives, which may hold a version of it, a session, the row is gated: no button.
    const coming = episodeAs(t, { id: "e-20261218-c0c0c0", name: `2026-12-18 Coming (${MAC})`, record: SESSION });
    const arriving = rowsById((await libraryOn(t, ["library"], { isWhole: (path) => path !== recordFile(coming.folder, 1) })).line)[kept];
    assert.deepEqual([arriving.gated, arriving.actions.map((a) => a.label)], [true, ["Play", "Archive"]]);
    t.done();
  });

  it("reads In the Trash for a file the note names whose own file is not on this Mac, and the real place for one that is back (plan L4b, Task 9)", async () => {
    const t = setup(); manyVideos(t, 3);
    /** A video of this Mac's with a recording, words and a copy for HyperFrames, each a file here. Gives it, with `put` and `take` for the three. */
    const made = (id, text, over = {}) => {
      const file = `${text}.mov`;
      const found = keptVideo(t, id, text, { over: { files: { [file]: 300, [`${text}.srt`]: 40, [`${ORIGINALS_FOLDER}/${file}`]: 300 }, ...over } });
      const own = join(episodeFilesFolder(t.home, found.name), file);
      // A whole second, so the copy's key, made of the recording's size and time, stays the same when the recording is put back.
      const when = new Date("2026-12-14T15:00:00Z");
      const copy = workCopyPaths(t.home, found.name, workCopyKey({ bytes: 300, mtimeMs: when.getTime() }));
      mkdirSync(copy.dir, { recursive: true });
      const paths = [own, join(episodeFilesFolder(t.home, found.name), `${text}.srt`), copy.video, copy.facts];
      const put = () => {
        writeFileSync(own, "v".repeat(300));
        utimesSync(own, when, when);
        writeFileSync(paths[1], "c".repeat(40));
        writeFileSync(copy.video, "w".repeat(20));
        writeFileSync(copy.facts, "{}");
      };
      put();
      return { ...found, put, take: () => paths.forEach((path) => rmSync(path, { force: true })) };
    };
    const one = made("e-20261214-c90001", "Trashed");
    const gated = made("e-20261214-c90002", "ZZCLIENTZZ call", { ...SESSION, name: { text: "ZZCLIENTZZ call", placeholder: false } });
    const away = made("e-20261214-c90003", "There", { local: { on: "Sallie's laptop", original: { file: "There.mov", bytes: 300, mtimeMs: 1 } } });
    const rows = async () => rowsById((await libraryOn(t)).line);
    const filesOf = (row) => Object.fromEntries(row.files.map((file) => [file.role, [file.place, file.where, file.bytes]]));
    const HERE = { recording: ["here", "This Mac", 300], copy: ["here", "This Mac", 20], words: ["here", "This Mac", 40] };
    const TRASHED = ["trash", "In the Trash", null];
    const three = (row) => { const files = filesOf(row); return { recording: files.recording, copy: files.copy, words: files.words }; };
    const both3 = [one, gated];
    let byId = await rows();
    for (const video of both3) assert.deepEqual(three(byId[video.id]), HERE, byId[video.id].name);
    // Noted, but every file still here: each shows where it is.
    for (const video of [...both3, away]) noteTrashed(t.home, video.id, ["recording", "copy", "words"], "2026-12-23T10:00:00-05:00");
    byId = await rows();
    for (const video of both3) assert.deepEqual(three(byId[video.id]), HERE, byId[video.id].name);
    assert.equal(byId[gated.id].gated, true);
    // Gone and noted.
    for (const video of both3) video.take();
    const before = both(t);
    byId = await rows();
    assert.deepEqual(both(t), before, "nothing is written");
    for (const video of both3) {
      const row = byId[video.id];
      assert.deepEqual(three(row), { recording: TRASHED, copy: TRASHED, words: TRASHED }, row.name);
      assert.deepEqual(row.files.filter((file) => file.place === "trash").flatMap((file) => file.actions), [], row.name);
      assert.doesNotMatch(row.line, /undefined|Missing|In the Trash|^ · | · $| ·  · /, row.name);
      // Its original in Dropbox still plays it, and its row there is as ever.
      assert.deepEqual([filesOf(row).original, row.actions[0]], [["dropbox", "Dropbox", 300], PLAY(row)], row.name);
    }
    // Another Mac's row asks nothing of the note.
    const there = byId[away.id];
    assert.deepEqual([filesOf(there).recording.slice(0, 2), filesOf(there).copy], [["other", "On Sallie's laptop"], undefined]);
    // A garbled note changes nothing: the recording is the original in Dropbox, the words are Missing, and there is no copy row.
    const note = readFileSync(trashNoteFile(t.home), "utf8");
    writeFileSync(trashNoteFile(t.home), note.slice(0, 40));
    byId = await rows();
    const IN_DROPBOX = ["dropbox", "Dropbox", 300];
    assert.deepEqual(three(byId[one.id]), { recording: IN_DROPBOX, copy: undefined, words: ["missing", "Missing", null] });
    // Only the roles the note names read so.
    rmSync(trashNoteFile(t.home));
    noteTrashed(t.home, one.id, ["copy"], "2026-12-23T11:00:00-05:00");
    byId = await rows();
    assert.deepEqual(three(byId[one.id]), { recording: IN_DROPBOX, copy: TRASHED, words: ["missing", "Missing", null] });
    // Put back by hand: its real place again, whatever the note says.
    writeFileSync(trashNoteFile(t.home), note);
    one.put();
    byId = await rows();
    assert.deepEqual(three(byId[one.id]), HERE);
    t.done();
  });

  it("offers Download or Keep in the cloud only on the Original row, and Copy to… on one row of each video (plan L4b, Task 6)", async () => {
    const t = setup(); manyVideos(t, 3);
    const archived = { archived: { at: "2026-12-15T10:00:00-05:00" } };
    const whole = keptVideo(t, "e-20261214-c20001", "Whole");
    const online = keptVideo(t, "e-20261214-c20002", "Online", { mac: false });
    const onlineHere = keptVideo(t, "e-20261214-c20003", "Online with a copy here");
    const freed = keptVideo(t, "e-20261214-c20004", "Copy gone", { mac: false });
    const awayWhole = keptVideo(t, "e-20261214-c20005", "Put away whole", { over: archived });
    const awayOnline = keptVideo(t, "e-20261214-c20006", "Put away online", { mac: false, over: archived });
    const awayFreed = keptVideo(t, "e-20261214-c20007", "Put away, copy gone", { mac: false, over: archived });
    // One from before the card (no answer), which the guide passes over.
    const old = keptVideo(t, "e-20261214-c20008", "Old talk", { over: { kind: "episode", answer: null, reading: undefined } });
    // No copy in Original files that the record lists, as a video made from a plan has none: Copy to… is on the Recording row.
    const unlisted = keptVideo(t, "e-20261214-c20009", "Only here", { listed: false });
    const unlistedGone = keptVideo(t, "e-20261214-c2000a", "Nowhere", { listed: false, mac: false });
    // Its copy in Original files is lost, and this Mac's is there: the Original row stays, so the Recording row offers no copy.
    const lost = keptVideo(t, "e-20261214-c2000b", "Original lost");
    rmSync(lost.original);
    const offline = [online, onlineHere, awayOnline].map((one) => one.original);
    const before = both(t);
    const { line } = await libraryOn(t, ["library"], { isWhole: (path) => !offline.includes(path) });
    assert.deepEqual(both(t), before, "nothing is written");
    const byId = rowsById(line);
    const row = (one) => byId[one.id];
    assert.deepEqual([old, awayWhole].map((one) => row(one).stage.id), ["before-card", "archived"]);
    assert.ok([whole, online, onlineHere, freed, awayWhole, awayOnline, awayFreed, old, unlisted, unlistedGone, lost].every((one) => row(one).gated === false));
    for (const one of [whole, awayWhole, old]) {
      assert.deepEqual(byRole(row(one)).original, [SHOW(row(one), "original"), COPY(row(one))], row(one).name);
      assert.deepEqual(byRole(row(one)).recording, [SHOW(row(one), "recording")], row(one).name);
    }
    for (const one of [online, onlineHere, awayOnline]) assert.deepEqual(byRole(row(one)).original, [SHOW(row(one), "original"), DOWNLOAD(row(one)), COPY(row(one))], row(one).name);
    for (const one of [freed, awayFreed]) assert.deepEqual(byRole(row(one)).original, [SHOW(row(one), "original"), KEEP(row(one)), COPY(row(one))], row(one).name);
    // The Recording row never offers Download, though with the Mac's copy gone both rows are one file, online only.
    const recording = row(online).files.find((file) => file.role === "recording");
    assert.deepEqual([recording.place, recording.cloud, recording.actions], ["dropbox", true, [SHOW(row(online), "recording")]]);
    for (const one of [online, onlineHere, awayOnline, freed, awayFreed]) assert.deepEqual(byRole(row(one)).recording, [SHOW(row(one), "recording")], row(one).name);
    assert.deepEqual([byRole(row(unlisted)).original, byRole(row(unlisted)).recording], [undefined, [SHOW(row(unlisted), "recording"), COPY(row(unlisted))]]);
    assert.deepEqual([byRole(row(unlistedGone)).original, byRole(row(unlistedGone)).recording], [undefined, []]);
    assert.deepEqual([byRole(row(lost)).original, byRole(row(lost)).recording], [[], [SHOW(row(lost), "recording")]]);
    // Only the Original, Recording and Final rows offer a job, and the foot Move to Trash… (Task 12) and Delete from Dropbox… (plan L4c); every job is exactly its five keys, as
    // library.js builds it.
    let jobs = 0;
    for (const video of line.videos) {
      for (const { at, action } of actionsOf(video).filter(({ action }) => action.do === "files")) {
        const foot = ["trash", "dropdelete"].includes(action.job);
        assert.ok(at === "actions" ? foot : ["files original", "files recording", "files final"].includes(at) && !foot, `${video.name}, ${at}`);
        assert.deepEqual(Object.keys(action), ["do", "label", "job", "id", "name"], `${video.name}, ${at}`);
        assert.deepEqual(action, filesAction(action.job, video.id, video.name), `${video.name}, ${at}`);
        assert.ok(FILES_JOBS.includes(action.job) && APPROVAL.has(action.label), `${video.name}, ${at}: ${action.label}`);
        jobs += 1;
      }
    }
    // Fourteen on the files' rows, one Move to Trash…, on the one archived video with a file here (Put away whole), and Delete from Dropbox… on each of
    // the nine whose recording is listed in Original files.
    assert.equal(jobs, 24);
    t.done();
  });

  it("offers Copy to… on the Final row when the main video of the hand-off is there (plan L4b, Task 6)", async () => {
    const t = setup(); manyVideos(t, 3);
    const hand = (id, text, keys, { gone = [], over = {} } = {}) => {
      const made = handedOff(text, keys);
      const found = keptVideo(t, id, text, { over: { finished: made.finished, ...over } });
      made.write(found, gone);
      return found;
    };
    const main = hand("e-20261215-c30001", "Handed", ["main", "reel 1"]);
    const reels = hand("e-20261215-c30002", "Reels alone", ["reel 1", "reel 2"]);
    const noMain = hand("e-20261215-c30003", "Main lost", ["main", "reel 1"], { gone: ["main"] });
    const noReel = hand("e-20261215-c30004", "Reel lost", ["main", "reel 1"], { gone: ["reel 1"] });
    const away = hand("e-20261215-c30005", "Put away", ["main"], { over: { archived: { at: "2026-12-16T10:00:00-05:00" } } });
    const byId = rowsById((await libraryOn(t)).line);
    const row = (one) => byId[one.id];
    const final = (one) => row(one).files.find((file) => file.role === "final");
    for (const one of [main, away]) assert.deepEqual(final(one).actions, [SHOW(row(one), "final"), COPY(row(one), "copy-final")], row(one).name);
    assert.deepEqual(final(reels).actions, [SHOW(row(reels), "final")]);
    assert.deepEqual([final(noMain).place, final(noMain).actions], ["missing", []]);
    // The row says Missing for the Reel, and the main video is there to copy.
    assert.deepEqual([final(noReel).place, final(noReel).actions], ["missing", [COPY(row(noReel), "copy-final")]]);
    // The handed-off video's recording is copied too, from its Original row.
    assert.deepEqual(byRole(row(main)).original, [SHOW(row(main), "original"), COPY(row(main))]);
    t.done();
  });

  it("offers no job on a video that is gated, another Mac's, not kept here, an older version, or one whose record cannot be believed (plan L4b, Task 6)", async () => {
    const t = setup(); manyVideos(t, 3);
    const ids = clientWorld(t);
    /** Keep the episode of `id` on `on`, with a copy of its recording in Original files that its record lists, laid over the record it has. */
    const keep = (id, on = MAC) => {
      const name = readdirSync(join(t.root, "Episodes")).find((one) => readEpisode(join(t.root, "Episodes", one)).record?.id === id);
      const folder = join(t.root, "Episodes", name);
      const { record } = readEpisode(folder);
      const file = record.video.file;
      const next = { ...record, local: { on, original: { file, bytes: 5, mtimeMs: 1 } }, files: { ...record.files, [`${ORIGINALS_FOLDER}/${file}`]: 5 } };
      writeFileSync(recordFile(folder, record.rev), recordText({ ...next, version: Math.max(6, layoutOf(next)) }));
      mkdirSync(join(folder, ORIGINALS_FOLDER), { recursive: true });
      writeFileSync(join(folder, ORIGINALS_FOLDER, file), "video");
    };
    const gatedIds = [ids.session, ids.cleared, ids.waiting, ids.held, ids.left];
    for (const id of gatedIds) keep(id);
    const there = keptVideo(t, "e-20261214-c40001", "Kept there", { over: { local: { on: "Sallie's laptop", original: { file: "Kept there.mov", bytes: 300, mtimeMs: 1 } } } });
    // Listed in Original files, and on no Mac.
    const unkept = keptVideo(t, "e-20261214-c40002", "In Dropbox alone", { over: { local: undefined, version: 5 } });
    writeFileSync(join(unkept.folder, "In Dropbox alone.mov"), "v".repeat(300));
    // An older version of a video handed off again.
    const first = handedOff("First", ["main"], 1);
    const older = keptVideo(t, "e-20261215-c40003", "First", { over: { finished: first.finished } });
    first.write(older);
    const second = handedOff("Second", ["main"], 2);
    const later = keptVideo(t, "e-20261216-c40004", "Second", { over: { versionOf: older.id, finished: { ...second.finished, at: "2026-12-16T10:00:00-05:00" } } });
    second.write({ ...later, id: older.id });
    // Dropbox left two copies of its record.
    const two = keptVideo(t, "e-20261214-c40005", "Two copies");
    writeFileSync(join(two.folder, "record", "0001 (Mac Studio's conflicted copy 2026-10-28).json"), recordText({ ...two.record, name: { text: "Another", placeholder: false } }));
    // Its newest record is half written: the one before it is read.
    const half = keptVideo(t, "e-20261214-c40006", "Half written");
    writeFileSync(recordFile(half.folder, 2), "{");
    // Dropbox took away a change this Mac wrote.
    const undid = keptVideo(t, "e-20261214-c40007", "Undone");
    const undidAway = keptVideo(t, "e-20261214-c40008", "Undone, put away", { over: { archived: { at: "2026-12-15T10:00:00-05:00" } } });
    const fine = keptVideo(t, "e-20261214-c40009", "Fine");
    mkdirSync(dirname(writtenFile(t.home)), { recursive: true });
    writeFileSync(writtenFile(t.home), JSON.stringify({ [undid.id]: 2, [undidAway.id]: 2, [fine.id]: 1 }));
    const { line } = await libraryOn(t);
    const byId = rowsById(line);
    const none = [...gatedIds, there.id, unkept.id, older.id, two.record.id, half.id, undid.id, undidAway.id];
    // Delete from Dropbox… (plan L4c) is offered on a gated row and on an older version, as dropdelete.js takes them.
    const deletable = [...gatedIds, older.id];
    for (const id of none) {
      const video = byId[id];
      assert.ok(video, `${id} has a row`);
      assert.ok(video.files.some((file) => file.role === "original"), `${id} has an Original row`);
      assert.deepEqual(actionsOf(video).filter(({ action }) => action.do === "files").map(({ action }) => action.job), deletable.includes(id) ? ["dropdelete"] : [], `${id} ${video.name}`);
    }
    for (const id of gatedIds) assert.equal(byId[id].gated, true, id);
    assert.deepEqual([byId[there.id].here, byId[older.id].views.includes("handed"), byId[two.record.id].problem], [false, false, "conflicted"]);
    // Each is as it was but for the one thing that keeps the jobs off it: the newer version and a video with nothing wrong have them.
    for (const id of [later.record.id, fine.id]) assert.ok(byId[id].files.some((file) => file.actions.some((a) => a.do === "files")), id);
    // While a folder still arrives, which may hold a version of it, a session, the row is gated: no job.
    const coming = episodeAs(t, { id: "e-20261218-c0c0c0", name: `2026-12-18 Coming (${MAC})`, record: SESSION });
    const arriving = rowsById((await libraryOn(t, ["library"], { isWhole: (path) => path !== recordFile(coming.folder, 1) })).line)[fine.id];
    assert.deepEqual([arriving.gated, actionsOf(arriving).filter(({ action }) => action.do === "files")], [true, []]);
    t.done();
  });

  it("offers no job on a video the script would refuse for what another folder says (plan L4b, Task 6)", async () => {
    const t = setup(); manyVideos(t, 3);
    const fine = keptVideo(t, "e-20261214-c50001", "Fine");
    // A later version of a video that is not in Episodes: what it was may have been a session.
    const orphan = keptVideo(t, "e-20261214-c50002", "Orphan", { over: { versionOf: "e-20261201-dead00" } });
    // Two versions of one video, and Dropbox took away a change this Mac wrote to the second.
    const first = keptVideo(t, "e-20261214-c50003", "First cut");
    const second = keptVideo(t, "e-20261215-c50004", "Second cut", { over: { versionOf: first.id } });
    const away = keptVideo(t, "e-20261214-c50005", "Put away orphan", { over: { versionOf: "e-20261201-dead01", archived: { at: "2026-12-15T10:00:00-05:00" } } });
    mkdirSync(dirname(writtenFile(t.home)), { recursive: true });
    writeFileSync(writtenFile(t.home), JSON.stringify({ [second.id]: 2 }));
    const all = [fine, orphan, first, second, away];
    /** Which of the videos offer a job, and which the scripts would take (app-only.js videoOf and mayUse): the two must agree. */
    const offered = async (when) => {
      const byId = rowsById((await libraryOn(t)).line);
      const jobs = all.filter((one) => byId[one.id].files.some((file) => file.actions.some((action) => action.do === "files"))).map((one) => one.id);
      const taken = all.filter((one) => mayUse(ctxOf(t), videoOf(ctxOf(t), one.id)) === null).map((one) => one.id);
      assert.deepEqual(jobs, taken, `${when}: the rows and the scripts`);
      return jobs;
    };
    assert.deepEqual(await offered("versions"), [fine.id]);
    // A folder with no record/ at all is a stray one, and says nothing.
    mkdirSync(join(t.root, "Episodes", "A stray folder"), { recursive: true });
    assert.deepEqual(await offered("a stray folder"), [fine.id]);
    // While a folder holds a record that cannot be believed, it may be a session that any video is a version of.
    const newer = join(t.root, "Episodes", "2026-12-18 Newer (Mac Studio)");
    mkdirSync(join(newer, "record"), { recursive: true });
    writeFileSync(recordFile(newer, 1), JSON.stringify({ id: "e-20261218-0d0d0d", rev: 1, version: 99 }));
    assert.deepEqual(await offered("a newer Studio's folder"), []);
    rmSync(newer, { recursive: true });
    const broken = join(t.root, "Episodes", "2026-12-19 Broken (Mac Studio)");
    mkdirSync(join(broken, "record"), { recursive: true });
    writeFileSync(recordFile(broken, 1), "{");
    assert.deepEqual(await offered("a folder whose record does not read"), []);
    rmSync(broken, { recursive: true });
    // A record/ with no record in it yet, as a stopped import leaves one.
    mkdirSync(join(t.root, "Episodes", "2026-12-20 Empty (Mac Studio)", "record"), { recursive: true });
    assert.deepEqual(await offered("a folder with no record in its record/ yet"), []);
    t.done();
  });

  it("offers Delete from Dropbox… last on the foot of each video kept here with its recording in Dropbox, whatever else its row offers (plan L4c, Task 5)", async () => {
    const t = setup(); manyVideos(t, 3);
    const AWAY = { archived: { at: "2026-12-15T10:00:00-05:00" } };
    const at = { at: "2026-12-16T10:00:00-05:00" };
    const planned = { route: "script", title: "Spring offer", voice: null, at: at.at, on: MAC, set: at.at, cues: [], shots: [{ n: 1, kind: "talking", what: "Open to the camera." }], lines: ["One."], filmed: at.at };
    /** A video handed off, its files there. */
    const hand = (id, text) => { const made = handedOff(text, ["main"]); const found = keptVideo(t, id, text, { over: { finished: made.finished } }); made.write(found); return found; };
    const handed = hand("e-20261214-c60001", "Handed over");
    const archived = keptVideo(t, "e-20261214-c60002", "Away", { over: AWAY });
    const session = keptVideo(t, "e-20261214-c60003", "ZZCLIENTZZ call", { over: SESSION });
    const left = keptVideo(t, "e-20261214-c60004", "Left", { over: { kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null }, label: "Video of 14 Dec, 11:00 (Mac Studio)", reading: undefined } });
    const waiting = keptVideo(t, "e-20261214-c60005", "Unanswered", { over: { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 10:00", came: "camera", match: null }, label: "Video of 14 Dec, 12:00 (Mac Studio)", reading: undefined } });
    const beforeCard = keptVideo(t, "e-20261214-c60006", "Old talk", { over: { kind: "episode", answer: null, reading: undefined } });
    const first = handedOff("First", ["main"], 1);
    const older = keptVideo(t, "e-20261215-c60007", "First", { over: { finished: first.finished } });
    first.write(older);
    const second = handedOff("Second", ["main"], 2);
    const later = keptVideo(t, "e-20261216-c60008", "Second", { over: { versionOf: older.id, finished: { ...second.finished, at: at.at } } });
    second.write({ ...later, id: older.id });
    /** `video` marked as writeDeleted leaves a record, its recording still in Original files (or, with `gone`, taken from there). */
    const mark = (video, gone = false) => {
      const read = readEpisode(video.folder);
      const next = marked(read.record);
      writeFileSync(recordFile(video.folder, read.record.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
      if (gone) rmSync(video.original);
    };
    const back = keptVideo(t, "e-20261214-c60009", "Back again");
    mark(back);
    const gone = keptVideo(t, "e-20261214-c6000a", "Gone already");
    mark(gone, true);
    const joined = keptVideo(t, "e-20261214-c6000b", "Joined", { over: { planned } });
    const elsewhere = keptVideo(t, "e-20261214-c6000c", "Kept there", { over: { local: { on: "Sallie's laptop", original: { file: "Kept there.mov", bytes: 300, mtimeMs: 1 } } } });
    const before = keptVideo(t, "e-20261214-c6000d", "In Dropbox alone", { over: { local: undefined, version: 5 } });
    const unlisted = keptVideo(t, "e-20261214-c6000e", "Only here", { listed: false });
    const orphan = keptVideo(t, "e-20261214-c6000f", "Orphan", { over: { versionOf: "e-20261201-dead00" } });
    const two = keptVideo(t, "e-20261214-c60010", "Two copies");
    writeFileSync(join(two.folder, "record", "0001 (Mac Studio's conflicted copy 2026-10-28).json"), recordText({ ...two.record, name: { text: "Another", placeholder: false } }));
    const before2 = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before2, "nothing is written");
    const byId = rowsById(line);
    const offered = [handed, archived, session, left, waiting, beforeCard, older, later, back];
    for (const one of offered) assert.ok(byId[one.id], one.id);
    for (const one of offered) {
      assert.deepEqual(byId[one.id].actions.at(-1), { do: "files", label: "Delete from Dropbox…", job: "dropdelete", id: one.id, name: byId[one.id].name }, `${one.id} ${byId[one.id].name}`);
    }
    // After Move to Trash…, where a video has both.
    assert.deepEqual(byId[handed.id].actions.slice(-2).map((action) => action.job), ["trash", "dropdelete"]);
    // A gated row's button carries the label and the library's name for it, and nothing of what she calls it.
    for (const one of [session, left, waiting]) assert.equal(byId[one.id].gated, true, one.id);
    assert.doesNotMatch(JSON.stringify(byId[session.id]), /ZZCLIENTZZ/);
    const none = [gone, joined, elsewhere, before, unlisted, orphan, two];
    for (const one of none) assert.ok(!byId[one.id].actions.some((action) => action.job === "dropdelete"), `${one.id} ${byId[one.id].name}`);
    // The rows and dropdelete.js agree: a button exactly where look has something to say of the video.
    for (const one of [...offered, ...none]) {
      const video = videoOf(ctxOf(t), one.id);
      const script = mayUse(ctxOf(t), video, { gated: true }) === null && !itemsOf(ctxOf(t), video).code;
      assert.equal(byId[one.id].actions.some((action) => action.job === "dropdelete"), script, `${one.id} ${byId[one.id].name}: the row and the script`);
    }
    t.done();
  });

  it("offers Play only when the recording is whole here, and every action is runnable", async () => {
    const t = setup(); manyVideos(t, 10);
    const ids = clientWorld(t);
    projectHere(t, 3);
    // One kept on this Mac, whose rows offer the jobs only the app runs.
    const kept = keptVideo(t, "e-20261214-c20001", "Kept here");
    // The 3rd video's recording is online only on this Mac.
    const isWhole = (path) => !path.endsWith("Talk 3.mp4");
    const { line } = await libraryOn(t, ["library"], { isWhole });
    const byId = Object.fromEntries(line.videos.filter((v) => v.id).map((v) => [v.id, v]));
    assert.deepEqual(byId[idOf(1)].actions, [{ do: "run", label: "Play", run: ["which", idOf(1), "--copy-only", "--json"], say: `What's next for “${byId[idOf(1)].name}”?` }, ARCHIVE(byId[idOf(1)])]);
    assert.deepEqual(byId[idOf(2)].actions, [ARCHIVE(byId[idOf(2)])], "not whole here");
    const online = byId[idOf(2)].files.find((file) => file.role === "recording");
    assert.deepEqual([online.place, online.where, online.cloud], ["dropbox", "Dropbox", true]);
    assert.deepEqual(byId[ids.plan].actions, [], "a plan has no recording, and `archive` refuses one that has footage");
    // A gated video plays too, through `which --copy-only`, which names it by its label.
    for (const id of [ids.session, ids.waiting, ids.held]) assert.deepEqual(byId[id].actions, [{ do: "run", label: "Play", run: ["which", id, "--copy-only", "--json"], say: `What's next for “${byId[id].name}”?` }, ARCHIVE(byId[id])], id);
    assert.deepEqual(line.videos.find((v) => v.id === null).actions, [], "a drop file has no details");
    let runs = 0;
    let jobs = 0;
    for (const video of line.videos) {
      for (const { at, action } of actionsOf(video)) {
        assert.ok(action.do === "run" || action.do === "say" || action.do === "files", `${video.name}, ${at}: ${JSON.stringify(action)}`);
        if (action.do === "files") {
          // A job only the app runs: on a file's row, never of a gated video, with no command and no path. Delete from Dropbox… (plan L4c) is on the
          // foot, a gated row's too.
          if (action.job === "dropdelete") assert.equal(at, "actions", video.name);
          else {
            assert.deepEqual([at.startsWith("files "), video.gated, video.id], [true, false, kept.id], `${video.name}, ${at}`);
            jobs += 1;
          }
          assert.deepEqual(action, filesAction(action.job, video.id, video.name), `${video.name}, ${at}`);
        } else if (action.do === "run") {
          assert.ok(mayRun(action.run), `${video.name}, ${at}: ${action.run.join(" ")} is runnable`);
          // Every run carries the sentence the window copies when its reply asks her something (5.4), naming the row as the row does.
          assert.ok(typeof action.say === "string" && action.say.includes(`“${video.name}”`), `${video.name}, ${at}: ${JSON.stringify(action)}`);
          assert.ok(APPROVAL.has(action.say.split(video.name).join("<name>")), `${video.name}, ${at}: "${action.say}" is on the approval list`);
          runs += 1;
        } else {
          assert.equal(typeof action.say, "string");
        }
      }
    }
    assert.ok(runs >= 10, `${runs} runs`);
    assert.equal(jobs, 1, "the kept video's Copy to…");
    t.done();
  });

  it("offers Show in Finder only for a role reveal accepts, and it is every file's only command, before any job of the app's", async () => {
    const t = setup(); manyVideos(t, 10);
    const ids = clientWorld(t);
    projectHere(t, 3);
    // One kept on this Mac, whose rows offer the jobs only the app runs after Show in Finder.
    keptVideo(t, "e-20261214-c20001", "Kept here");
    const { line } = await libraryOn(t);
    const shown = [];
    const jobs = [];
    for (const video of line.videos) {
      for (const file of video.files) {
        const commands = file.actions.filter((action) => action.do !== "files");
        assert.ok(commands.length <= 1, `${video.name}'s ${file.role}: ${JSON.stringify(commands)}`);
        assert.deepEqual(file.actions.slice(0, commands.length), commands, `${video.name}'s ${file.role}: Show in Finder comes first`);
        for (const action of file.actions.slice(commands.length)) {
          assert.ok(["original", "recording", "final"].includes(file.role), `${video.name}: ${action.label} on ${file.role}`);
          jobs.push(`${video.id} ${file.role} ${action.job}`);
        }
        for (const action of commands) {
          assert.ok(REVEAL_ROLES.includes(file.role), `${video.name}: Show in Finder on ${file.role}`);
          assert.equal(video.gated, false, `${video.name} is gated`);
          assert.deepEqual(action, { do: "run", label: "Show in Finder", run: ["reveal", video.id, file.role, "--json"], say: `What's next for “${video.name}”?` });
          shown.push(`${video.id} ${file.role}`);
        }
        if (["words", "exports", "record"].includes(file.role)) assert.deepEqual(file.actions, [], `${video.name}'s ${file.role}`);
      }
      // Show in Finder is a file's, never the row's own.
      assert.ok(video.actions.every((action) => ["Play", "Free up space", "Archive", "Delete from Dropbox…"].includes(action.label)), video.name);
    }
    assert.ok(shown.includes(`${idOf(1)} recording`), shown.join(", "));
    assert.ok(shown.includes(`${idOf(4)} final`), shown.join(", "));
    assert.deepEqual(jobs, ["e-20261214-c20001 original copy-original"]);
    // A gated video shows its places and sizes, and nothing else: no Show in Finder, no HYPERFRAMES, REEL KIT or BRIMM OPS.
    const byId = Object.fromEntries(line.videos.filter((v) => v.id).map((v) => [v.id, v]));
    for (const id of [ids.waiting, ids.session, ids.cleared, ids.held, idOf(5)]) {
      const video = byId[id];
      assert.ok(video.files.length > 0, id);
      assert.deepEqual([video.files.flatMap((file) => file.actions), video.projects, video.reelKit, video.ops], [[], [], [], null], id);
    }
    t.done();
  });

  it("lists HyperFrames projects with Reels under their video, Reel Kit's edits, and BRIMM Ops for a hand-off", async () => {
    const t = setup(); manyVideos(t, 5);
    const at = "2026-12-15T10:00:00-05:00";
    const project = (key, name, over = {}) => ({ key, name, madeAt: at, on: MAC, from: { file: "Reels.mov", bytes: 12, modified: at }, workingCopy: { bytes: 16, seconds: 60, fps: 30 }, opened: [at], handover: false, fromSuggestion: key === "main" ? null : Number(key.slice(5)), state: "opened", ...over });
    const reel = (n, status) => ({ n, status, from: n, to: n + 9, title: `Tip ${n}`, why: "It stands alone.", files: [], pushed: [] });
    const reels = episodeAs(t, { id: "e-20261215-c10015", name: `2026-12-15 Reels (${MAC})`, record: {
      kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Reels", placeholder: false }, offers: { spellings: [], answered: { reading: at, at, on: MAC, applied: [], left: [] } },
      video: { file: "Reels.mov", bytes: 12, seconds: 60, recorded: "2026-12-15", recordedFrom: "video" }, imported: { on: MAC, at },
      reels: [reel(1, "candidate"), reel(2, "picked"), reel(3, "dropped"), reel(4, "candidate")],
      app: { toolchain: PIN.version, projects: [project("main", "Reels main"), project("reel 2", "Reels reel 2"), project("reel 4", "Reels reel 4 kit", { maker: "reel-kit", version: 1 })] } } });
    writeFileSync(join(reels.folder, "Reels.mov"), "a recording");
    // The main project is on this Mac; Reel 2's is not.
    mkdirSync(join(episodeWork(t.home, reels.name), "Reels main"), { recursive: true });
    const notes = { version: 1, handoffs: { [idOf(4)]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-06T09:00:00-05:00" } }, finished: {} };
    writeGuideNotes(t.home, notes);
    const { line } = await libraryOn(t);
    const row = line.videos.find((video) => video.id === reels.record.id);
    assert.deepEqual(row.projects, [
      { words: "Main video", action: { do: "run", label: "Open", run: ["app", reels.record.id, "--json"], say: "Open “Reels” in HyperFrames" } },
      { words: "Reel 1 suggested by Claude, not made", action: { do: "say", label: "Make this Reel…", say: "Make Reel 1 of “Reels”" } },
      { words: "Reel 2", action: null }
    ]);
    // Reel 4 is a Reel Kit edit: in REEL KIT, not suggested again; its studio.json is not on this Mac, so it can't be read.
    assert.deepEqual(row.reelKit, [{ words: "Reel 4 · Reel Kit: can't be read" }]);
    assert.equal(row.ops, null, "no hand-off yet");
    // A handed-off video: BRIMM Ops with the hand-off's day and revision, and the steps she told the guide she has done.
    const handed = line.videos.find((video) => video.id === idOf(4));
    assert.deepEqual(handed.ops, { words: "Handed off 5 Oct · revision 1 · waiting in BRIMM Ops", note: "Steps done, as you told the guide: 2 of 5" });
    writeGuideNotes(t.home, { ...notes, handoffs: {} });
    const plain = (await libraryOn(t)).line.videos.find((video) => video.id === idOf(4));
    assert.deepEqual(plain.ops, { words: "Handed off 5 Oct · revision 1 · waiting in BRIMM Ops", note: null });
    // A note of another kind of hand-off's steps (a short video's) is not this one's: the guide starts it again at the first step.
    writeGuideNotes(t.home, { ...notes, handoffs: { [idOf(4)]: { kind: "short video", step: "posted", revision: 1, at: "2026-10-06T09:00:00-05:00" } } });
    const other = (await libraryOn(t)).line.videos.find((video) => video.id === idOf(4));
    assert.deepEqual(other.ops, { words: "Handed off 5 Oct · revision 1 · waiting in BRIMM Ops", note: null });
    t.done();
  });
});

// Task 12: the videos another Mac keeps, the problems (a conflicted copy, a record that can't be read, a newer one, one still arriving), and
// what the guide passes over (left alone, from before the card, an older version, a part). Nothing of them is written.
const LAPTOP = "Sallie's laptop";
const OPENED_AT = "2026-12-11T10:00:00-05:00";
/** Her answers on the spellings card of a video answered on `on`. */
const offeredOn = (on) => ({ spellings: [], answered: { reading: READ("raw").at, at: OPENED_AT, on, applied: [], left: [] } });
/** A video kept on the Mac `on` (Sallie's laptop unless said), answered, read and named, its recording and its transcript kept there; `over` laid
    over its record. */
function keptThere(t, id, day, over = {}, on = LAPTOP) {
  return episodeAs(t, { id, name: `2026-12-${day} Kept ${day} (${on})`, record: {
    kind: "raw", answer: { ...ANSWERED, by: on, on }, reading: READ("raw"), name: { text: `Kept ${day}`, placeholder: false }, version: 6, local: { on },
    video: { file: `Kept ${day}.mov`, bytes: 300, seconds: 60, recorded: `2026-12-${day}`, recordedFrom: "video" }, imported: { on, at: `2026-12-${day}T10:00:00-05:00` },
    files: { [`Kept ${day}.mov`]: 300, [`Kept ${day}.transcript.txt`]: 40 }, ...over } });
}
/** A HyperFrames project of the record `id`, made and opened on the laptop. */
const projectOn = (id, text, key = "main", over = {}) => ({ key, name: projectName({ name: text, part: key, id }), madeAt: OPENED_AT, on: LAPTOP, from: { file: `${text}.mov`, bytes: 300, modified: OPENED_AT }, workingCopy: { bytes: 16, seconds: 60, fps: 30 }, opened: [OPENED_AT], handover: false, fromSuggestion: key === "main" ? null : Number(key.slice(5)), state: "opened", ...over });
/** `library` on Sallie's laptop, seeing the same root (episodes.js otherMac): its one line, read as JSON. */
async function libraryOnLaptop(t) {
  const laptop = otherMac(t);
  const said = [];
  const code = await editMain(["library"], { ...laptop.deps, settings: { ...laptop.settings, import: "light", drop: "Drop", handoffVersion: 2 }, say: (line) => said.push(line) });
  assert.deepEqual([code, said.length], [0, 1], said.join("\n"));
  return JSON.parse(said[0]);
}
/** The rows of a line by their record's id (a row with no id left out). */
const rowsById = (line) => Object.fromEntries(line.videos.filter((v) => v.id).map((v) => [v.id, v]));
/** Every file of the made-up root and home, as snapshotOf takes them. */
const both = (t) => [snapshotOf(t.home), snapshotOf(t.root)];
/** A folder made by hand in Episodes, with what it holds. */
const handMade = (t, name, files = {}) => {
  const folder = join(t.root, "Episodes", name);
  mkdirSync(folder, { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
  return folder;
};
/** The two-Mac world and the stray items in Episodes of the sentinel test (Task 10's, extended), each named for a client (ZZCLIENTZZ): a session
    and a video waiting for its answer, both kept on Sallie's laptop; a stray file, a dotfile, a hand-made folder with no record and Dropbox's
    conflicted copy of it; a session and Dropbox's conflicted copy of its whole folder; a record written by a newer Studio; and a session whose
    record Dropbox has not brought whole yet. Gives { ids, isWhole }: `isWhole` the stand-in that says so. */
function strayWorld(t) {
  const ids = { there: "e-20261208-a20008", unanswered: "e-20261209-a20009", copied: "e-20261210-a20010", newer: "e-20261211-a20011", arriving: "e-20261213-a20013" };
  const on = (day, what, over) => episodeAs(t, { id: over.id, name: `2026-12-${day} ZZCLIENTZZ ${what} (${LAPTOP})`, record: { ...clientVideo(day, what), imported: { on: LAPTOP, at: `2026-12-${day}T10:00:00-05:00` }, label: `${over.label || `Video of ${Number(day)} Dec, 10:00 (${LAPTOP})`}`, version: 6, local: { on: LAPTOP }, files: { [`ZZCLIENTZZ ${what}.mov`]: 1200 }, ...over } });
  const { imported: _, ...session } = SESSION;
  on("08", "coaching", { ...session, id: ids.there, label: "Session, 2026-12-08", name: { text: "ZZCLIENTZZ coaching", placeholder: false }, session: { ...MARK, on: LAPTOP } });
  on("09", "call", { id: ids.unanswered, kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 10:00", came: "camera", match: null }, name: { text: "ZZCLIENTZZ call", placeholder: true } });
  writeFileSync(join(t.root, "Episodes", "2026-12-12 ZZCLIENTZZ notes.txt"), "notes");
  writeFileSync(join(t.root, "Episodes", ".DS_Store"), "");
  handMade(t, "2026-12-12 Call (ZZCLIENTZZ)", { "ZZCLIENTZZ call.mov": "a recording" });
  handMade(t, "2026-12-12 Call (ZZCLIENTZZ) (Sallie's laptop's conflicted copy 2026-12-12)");
  const copied = clientEpisode(t, ids.copied, "10", "group", { ...SESSION, label: "Session, 2026-12-10", name: { text: "ZZCLIENTZZ group", placeholder: false } });
  cpSync(copied.folder, `${copied.folder} (Sallie's laptop's conflicted copy 2026-12-10)`, { recursive: true });
  const newer = handMade(t, `2026-12-11 ZZCLIENTZZ newer (${MAC})`);
  mkdirSync(join(newer, "record"), { recursive: true });
  writeFileSync(recordFile(newer, 1), JSON.stringify({ id: ids.newer, rev: 1, version: 99, label: "ZZCLIENTZZ", name: { text: "ZZCLIENTZZ" } }));
  const coming = clientEpisode(t, ids.arriving, "13", "coming", { ...SESSION, label: "Session, 2026-12-13", name: { text: "ZZCLIENTZZ coming", placeholder: false } });
  const file = recordFile(coming.folder, 1);
  return { ids, isWhole: (path) => path !== file };
}

describe("library: other Macs, problems, and what the guide leaves out", () => {
  it("gives another Mac's video the stage its record gives, In progress where that is Waiting on you", async () => {
    const t = setup(); manyVideos(t, 3);
    const spellings = keptThere(t, "e-20261210-f10010", "10");
    const project = projectOn("e-20261211-f10011", "Kept 11");
    const editing = keptThere(t, "e-20261211-f10011", "11", { offers: offeredOn(LAPTOP), app: { toolchain: PIN.version, projects: [project] } });
    // An export of it in this Mac's Downloads: only its own Mac's renders could say it is exported, and those are not read here.
    t.exported(`${project.name}.mp4`);
    const unanswered = keptThere(t, "e-20261212-f10012", "12", { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 1:00", came: "camera", match: null }, reading: null, name: { text: "Kept 12", placeholder: true }, label: `Video of 12 Dec, 10:00 (${LAPTOP})` });
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const byId = rowsById(line);
    assert.deepEqual([spellings, editing, unanswered].map((e) => byId[e.record.id].stage), [
      { id: "spellings", words: "Check spellings · on Sallie's laptop", view: "progress" },
      { id: "in-app", words: "In HyperFrames · on Sallie's laptop", view: "progress" },
      { id: "waiting", words: "Needs your answer · on Sallie's laptop", view: "progress" }
    ]);
    for (const e of [spellings, editing, unanswered]) {
      const row = byId[e.record.id];
      // Its Next box keeps the guide's own first answer; nothing of it is hers to do here.
      assert.deepEqual([row.next, row.here, row.button, row.mac], [{ text: "It is on Sallie's laptop. Carry on there.", after: "" }, false, null, "Sallie's laptop"], row.name);
      assert.deepEqual(row.views, ["progress", "all", "mac:sallie-s-laptop"], row.name);
      assert.equal(row.line, `${row.stage.words}${row.kind ? ` · ${row.kind.toLowerCase()}` : ""}`, row.name);
      assert.equal(row.trail.filter((step) => step.state === "now").length, 1, row.name);
    }
    assert.equal(byId[editing.record.id].trail.find((step) => step.state === "now").words, "In HyperFrames");
    assert.deepEqual([byId[unanswered.record.id].name, byId[unanswered.record.id].gated], ["Video of 12 Dec, 10:00 (Sallie's laptop)", true]);
    assert.equal(line.views.find((view) => view.id === "waiting").count, line.videos.filter((v) => v.here && v.views.includes("waiting")).length);
    // Seen from Sallie's laptop, the Mac Studio's own video is the other Mac's.
    const own = keptThere(t, "e-20261213-f10013", "13", {}, MAC);
    const theirs = rowsById(await libraryOnLaptop(t))[own.record.id];
    assert.deepEqual([theirs.stage, theirs.next.text, theirs.here, theirs.mac], [{ id: "spellings", words: "Check spellings · on the Mac Studio", view: "progress" }, "It is on the Mac Studio. Carry on there.", false, "the Mac Studio"]);
    t.done();
  });

  it("shows its files as On <Mac> only, with no exports, Reel Kit, note or free space", async () => {
    const t = setup(); manyVideos(t, 3);
    const reel = (n, status) => ({ n, status, from: n, to: n + 9, title: `Tip ${n}`, why: "It stands alone.", files: [], pushed: [] });
    const project = projectOn("e-20261211-f10011", "Kept 11");
    const kit = projectOn("e-20261211-f10011", "Kept 11", "reel 1", { name: "Kept 11 reel 1 kit", maker: "reel-kit", version: 1 });
    const editing = keptThere(t, "e-20261211-f10011", "11", { offers: offeredOn(LAPTOP), reels: [reel(1, "picked"), reel(2, "candidate")], app: { toolchain: PIN.version, projects: [project, kit] } });
    // Its project's folder in this Mac's work folder, and an export of it in Downloads, all the same: neither is its own Mac's.
    mkdirSync(join(episodeWork(t.home, editing.name), project.name), { recursive: true });
    t.exported(`${project.name}.mp4`);
    const handoff = "final/Kept 14.brimm-ops.json";
    const handed = keptThere(t, "e-20261214-f10014", "14", { kind: "finished", reading: READ("finished"), offers: offeredOn(LAPTOP), finished: { revision: 1, at: "2026-12-14T13:00:00-05:00", on: LAPTOP, handoff, parts: {} } });
    mkdirSync(join(handed.folder, "final"), { recursive: true });
    writeFileSync(join(handed.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 1, video: { id: handed.record.id, kind: "finished", name: "Kept 14" }, main: { file: "Kept 14.mov" } }));
    // Her note on this Mac of how far she is in BRIMM Ops with it: not shown for another Mac's video.
    writeGuideNotes(t.home, { version: 1, handoffs: { [handed.record.id]: { kind: "episode", step: "kit", revision: 1, at: OPENED_AT } }, finished: {} });
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const byId = rowsById(line);
    const there = (place) => (place === "other" ? "On Sallie's laptop" : "Dropbox");
    const file = (role, words, place) => ({ role, words, place, where: there(place), cloud: false, bytes: null, actions: [] });
    const row = byId[editing.record.id];
    assert.deepEqual(row.files, [file("recording", "Recording, for editing", "other"), file("words", "Words and captions", "other"), file("record", "Record", "dropbox")]);
    assert.deepEqual([row.actions, row.reelKit, row.ops], [[], [], null]);
    // Its HyperFrames projects, from its record, with no day of an export and nothing to open here: Reel 1 is a Reel Kit edit.
    assert.deepEqual(row.projects, [{ words: "Main video", action: null }, { words: "Reel 2 suggested by Claude, not made", action: null }]);
    const done = byId[handed.record.id];
    assert.deepEqual(done.stage, { id: "ops", words: "Handed off · revision 1 · waiting in BRIMM Ops · on Sallie's laptop", view: "handed" });
    assert.deepEqual(done.ops, { words: "Handed off 14 Dec · revision 1 · waiting in BRIMM Ops", note: null });
    assert.deepEqual(done.files.map((f) => [f.role, f.place, f.bytes]), [["recording", "other", null], ["words", "other", null], ["record", "dropbox", null], ["final", "dropbox", null]]);
    assert.deepEqual([done.actions, done.reelKit], [[], []]);
    for (const video of [row, done]) assert.equal(JSON.stringify(video).includes("free"), false, video.name);
    t.done();
  });

  it("lists a conflicted episode with the guide's step, Dropbox kept two copies", async () => {
    const t = setup(); manyVideos(t, 3);
    const copied = episodeAs(t, { id: "e-20261216-d10016", name: `2026-12-16 Copied (${MAC})`, record: { kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Copied", placeholder: false } } });
    writeFileSync(join(copied.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-12-16).json"), JSON.stringify(copied.record));
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const row = rowsById(line)[copied.record.id];
    assert.deepEqual([row.stage, row.problem, row.key], [{ id: "conflicted", words: "Dropbox kept two copies", view: "waiting" }, "conflicted", copied.record.id]);
    assert.deepEqual(row.next, { text: 'Dropbox kept two copies of a change to it. Say "sort out the conflict".', after: "" });
    assert.deepEqual(row.button, { do: "say", label: "Talk to Claude", say: "Sort out the conflict" });
    assert.ok(line.videos.filter((v) => v.id !== copied.record.id).every((v) => v.problem === null));
    t.done();
  });

  it("lists a record that can't be read by its day and Mac, with Ask Jason", async () => {
    const t = setup(); manyVideos(t, 3);
    const broken = handMade(t, `2026-12-16 Broken (${MAC})`);
    mkdirSync(join(broken, "record"), { recursive: true });
    writeFileSync(recordFile(broken, 1), "{");
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const rows = line.videos.filter((v) => v.problem === "unreadable");
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.deepEqual([row.id, row.name, row.gated, row.tile, row.stage, row.next, row.button, row.views, row.mac], [
      null, "Video of 2026-12-16 (Mac Studio)", true, { kind: "unanswered", words: "?" }, { id: "unreadable", words: "Record can't be read", view: "waiting" },
      { text: "Ask Jason.", after: "" }, null, ["waiting", "all", "mac:mac-studio"], "This Mac"
    ]);
    assert.match(row.key, /^u-[0-9a-f]{12}$/);
    assert.deepEqual([row.files, row.projects, row.actions, row.reelKit, row.ops], [[], [], [], [], null]);
    // The same key on the next look.
    assert.equal((await libraryOn(t)).line.videos.find((v) => v.problem === "unreadable").key, row.key);
    t.done();
  });

  it("lists a folder with no record yet as arriving, and keeps Record can't be read for a record that is there and can't be read", async () => {
    const t = setup(); manyVideos(t, 3);
    // An import still under way, or a folder Dropbox brought before its record: no record folder, or one with only a record being written.
    handMade(t, `2026-12-16 Coming (${MAC})`, { "Coming.mov": "a recording" });
    const writing = handMade(t, `2026-12-17 Writing (${MAC})`);
    mkdirSync(join(writing, "record"), { recursive: true });
    writeFileSync(join(writing, "record", "0001.json.writing"), "{");
    // A folder that cannot be listed, and one whose only record is Dropbox's conflicted copy of another file, with nothing in force.
    const shut = handMade(t, `2026-12-18 Shut (${MAC})`);
    handMade(t, `2026-12-19 Copied (${MAC})`, { "notes (Sallie's laptop's conflicted copy 2026-12-19).txt": "notes" });
    chmodSync(shut, 0o000);
    try {
      // The root cannot be walked whole while a folder in it is shut: the home is.
      const before = snapshotOf(t.home);
      const { line } = await libraryOn(t);
      assert.deepEqual(snapshotOf(t.home), before, "nothing is written");
      const byName = Object.fromEntries(line.videos.filter((v) => v.problem).map((v) => [v.name, v]));
      for (const name of ["Video of 2026-12-16 (Mac Studio)", "Video of 2026-12-17 (Mac Studio)"]) {
        const row = byName[name];
        assert.deepEqual([row.problem, row.stage, row.next, row.button, row.gated], ["arriving", { id: "record-arriving", words: "Arriving from Dropbox…", view: "progress" }, { text: "", after: "" }, null, true], name);
        assert.match(row.key, /^a-[0-9a-f]{12}$/, name);
      }
      for (const name of ["Video of 2026-12-18 (Mac Studio)", "Video of 2026-12-19 (Mac Studio)"]) {
        assert.deepEqual([byName[name].problem, byName[name].stage.id, byName[name].next.text], ["unreadable", "unreadable", "Ask Jason."], name);
      }
      // The same keys on the next look.
      const again = (await libraryOn(t)).line.videos.filter((v) => v.problem === "arriving").map((v) => v.key).sort();
      assert.deepEqual(again, line.videos.filter((v) => v.problem === "arriving").map((v) => v.key).sort());
    } finally {
      chmodSync(shut, 0o755);
    }
    t.done();
  });

  it("lists a record made by a newer Studio in All and its Mac's view only, never by what it says", async () => {
    const t = setup(); manyVideos(t, 3);
    const newer = handMade(t, `2026-12-15 Newer (${MAC})`);
    mkdirSync(join(newer, "record"), { recursive: true });
    writeFileSync(recordFile(newer, 1), JSON.stringify({ id: "e-20261215-0d0d0d", rev: 1, version: 99, label: "A label a newer Studio wrote", kind: "raw", video: { seconds: 60 } }));
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const row = rowsById(line)["e-20261215-0d0d0d"];
    assert.deepEqual([row.key, row.name, row.gated, row.tile, row.kind, row.seconds, row.stage, row.problem, row.views, row.next, row.button], [
      "e-20261215-0d0d0d", "Video of 2026-12-15 (Mac Studio)", true, { kind: "unanswered", words: "?" }, "", null,
      { id: "newer", words: "Made by a newer Studio", view: null }, "newer", ["all", "mac:mac-studio"], { text: "", after: "" }, null
    ]);
    // Appendix A gives "Ask Jason." only to a record that can't be read: a newer Studio's record has no Next box.
    t.done();
  });

  it("lists a record not yet whole as arriving, named by its day and Mac, keyed by its newest record file", async () => {
    const t = setup(); manyVideos(t, 3);
    const coming = episodeAs(t, { id: "e-20261218-c0c0c0", name: `2026-12-18 ZZCLIENTZZ coming (${MAC})`, record: SESSION });
    writeFileSync(recordFile(coming.folder, 2), JSON.stringify({ ...coming.record, rev: 2 }));
    const newest = recordFile(coming.folder, 2);
    const isWhole = (path) => path !== newest;
    const before = both(t);
    const { result, calls } = await watched(() => libraryOn(t, ["library"], { isWhole }), { names: ["readFileSync", "openSync"] });
    assert.deepEqual(both(t), before, "nothing is written");
    assert.deepEqual(calls.filter((call) => call.path.startsWith(coming.folder)), [], "nothing of it is read");
    const rows = result.line.videos.filter((v) => v.problem === "arriving");
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.deepEqual([row.id, row.key, row.name, row.gated, row.stage, row.views, row.button, row.files], [
      null, `a-${dropKey(statSync(newest))}`, "Video of 2026-12-18 (Mac Studio)", true, { id: "record-arriving", words: "Arriving from Dropbox…", view: "progress" },
      ["progress", "all", "mac:mac-studio"], null, []
    ]);
    assert.equal(JSON.stringify(result.line).includes("ZZCLIENTZZ"), false);
    assert.equal(rowsById(result.line)[coming.record.id], undefined);
    t.done();
  });

  it("keeps every answered row at its own stage and view while an unrelated folder arrives, gated and named by its label, and reveal and which refuse it until the folder is whole", async () => {
    const t = setup(); manyVideos(t, 12);   // answered: the 2nd and 12th read, the 3rd named, the 4th in HyperFrames, the 5th handed off
    const whole = await libraryOn(t);
    // One folder whose record Dropbox has not brought whole yet, a version of none of them.
    const coming = episodeAs(t, { id: "e-20261218-c0c0c0", name: `2026-12-18 Coming (${MAC})`, record: SESSION });
    const isWhole = (path) => path !== recordFile(coming.folder, 1);
    const arriving = await libraryOn(t, ["library"], { isWhole });
    const [before, during] = [rowsById(whole.line), rowsById(arriving.line)];
    const answered = [1, 2, 3, 4, 11].map(idOf);
    for (const id of answered) assert.equal(before[id].gated, false, `${id} is not gated while every folder is whole`);
    assert.deepEqual(before[idOf(4)].stage, { id: "ops", words: "Handed off · revision 1 · waiting in BRIMM Ops", view: "handed" });
    // Every row keeps its stage and its views: a handed-off video stays handed off, and none becomes a session.
    for (const [id, row] of Object.entries(before)) {
      assert.deepEqual([during[id].stage, during[id].views, during[id].session], [row.stage, row.views, row.session], id);
    }
    assert.equal(arriving.line.views.find((view) => view.id === "sessions").count, whole.line.views.find((view) => view.id === "sessions").count);
    // Each answered row is gated while the folder arrives, named by its label (heldName: none has one, so by its short id), with a plain tile,
    // nothing of HYPERFRAMES, REEL KIT, BRIMM OPS or Show in Finder, and a button that only copies Talk to Claude's sentence, by that name.
    for (const id of answered) {
      const row = during[id];
      assert.deepEqual([row.gated, row.name, row.tile], [true, `a video (${id.slice(-6)})`, before[id].tile], id);
      assert.deepEqual([row.files.flatMap((file) => file.actions), row.projects, row.reelKit, row.ops], [[], [], [], null], id);
      assert.ok(row.button === null || JSON.stringify(row.button) === JSON.stringify({ do: "say", label: "Talk to Claude", say: `What's next for “${row.name}”?` }), `${id}: ${JSON.stringify(row.button)}`);
      assert.equal(JSON.stringify(row).includes(`Talk ${Number(id.slice(-2), 16) + 1}`), false, `${id} says its own name`);
    }
    // A gated row, a plan and the arriving folder's own row are as they were, or as Task 12 lists one arriving.
    for (const id of [idOf(0), idOf(5), idOf(6), idOf(8)]) assert.deepEqual(during[id], before[id], id);
    assert.equal(arriving.line.videos.filter((v) => v.problem === "arriving").length, 1);
    // reveal and which --copy-only, the window's Show in Finder and Play, refuse an answered video while the folder arrives, and say why.
    const reply = async (words, over = {}) => JSON.parse((await libraryOn(t, words, over)).said.at(-1));
    for (const words of [["reveal", idOf(4), "final", "--json"], ["which", idOf(1), "--copy-only", "--json"]]) {
      assert.deepEqual(await reply(words, { isWhole }), { ok: false, code: 1, words: [WORDS.stillArriving], ask: null }, words.join(" "));
    }
    assert.ok(APPROVAL.has(WORDS.stillArriving), WORDS.stillArriving);
    // A gated video still plays, by its label: it is named so whatever arrives.
    assert.equal((await reply(["which", idOf(0), "--copy-only", "--json"], { isWhole })).ok, true);
    // Once the folder is whole, both go on.
    for (const words of [["reveal", idOf(4), "final", "--json"], ["which", idOf(1), "--copy-only", "--json"]]) assert.equal((await reply(words)).ok, true, words.join(" "));
    t.done();
  });

  it("lists a video left alone in Left alone, by its label", async () => {
    const t = setup(); manyVideos(t, 10);   // the 9th is left alone
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const row = rowsById(line)[idOf(8)];
    assert.deepEqual([row.name, row.gated, row.tile, row.stage, row.views, row.button, row.next, row.problem], [
      "Video of 9 Oct, 09:00 (Mac Studio)", true, { kind: "unanswered", words: "?" }, { id: "left-alone", words: "Left alone", view: "left" },
      ["left", "all", "mac:mac-studio"], null, { text: "", after: "" }, null
    ]);
    assert.equal(line.views.find((view) => view.id === "left").count, 1);
    t.done();
  });

  it("lists a video from before the card in All and its Mac's view", async () => {
    const t = setup(); manyVideos(t, 3);
    const old = episodeAs(t, { id: "e-20261014-eeeeee", name: `2026-10-14 Old talk (${MAC})` });
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const row = rowsById(line)[old.record.id];
    assert.deepEqual([row.stage, row.views, row.button, row.problem], [{ id: "before-card", words: "From an earlier Studio", view: null }, ["all", "mac:mac-studio"], null, null]);
    t.done();
  });

  it("lists an archived video in Archived alone, named and gated as before, with Unarchive and nothing that changes it", async () => {
    const t = setup(); manyVideos(t, 10);   // the 10th is archived
    const ids = clientWorld(t);
    const archive = (found) => {
      const { record } = readEpisode(found);
      const next = { ...record, rev: record.rev + 1, archived: { at: "2026-10-20T12:00:00-05:00" } };
      writeFileSync(recordFile(found, next.rev), recordText({ ...next, version: layoutOf(next) }));
    };
    const folderOf = (id) => join(t.root, "Episodes", readdirSync(join(t.root, "Episodes")).find((name) => readEpisode(join(t.root, "Episodes", name)).record?.id === id));
    const shown = [ids.waiting, ids.session, ids.held, ids.left, ids.plan, idOf(3)];
    const was = rowsById((await libraryOn(t)).line);
    for (const id of shown) archive(folderOf(id));
    const away = elsewhere(t, "e-20261211-b10011", "11", { imported: "Sallie's laptop", local: "Sallie's laptop" });
    archive(away.folder);
    // One Dropbox left in two copies.
    const two = folderOf(idOf(9));
    const { record } = readEpisode(two);
    writeFileSync(join(two, "record", `000${record.rev} (Mac Studio's conflicted copy 2026-10-28).json`), recordText({ ...record, name: { text: "Another", placeholder: false } }));
    const before = both(t);
    const { line, said } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    assert.equal(said[0].includes("ZZCLIENTZZ"), false);
    const byId = rowsById(line);
    for (const id of [...shown, idOf(9)]) {
      const row = byId[id];
      assert.deepEqual([row.stage, row.views], [{ id: "archived", words: "Archived", view: "archived" }, ["archived"]], id);
      assert.deepEqual(row.button, { do: "run", label: "Unarchive", run: ["unarchive", id, "--json"], say: `What's next for “${row.name}”?` }, id);
      assert.ok(row.actions.every((action) => action.label === "Play"), id);
      assert.ok([...row.projects, ...row.reelKit].every((one) => !one.action), id);
      if (was[id] && id !== idOf(9)) assert.deepEqual([row.name, row.gated, row.session, row.tile], [was[id].name, was[id].gated, was[id].session, was[id].tile], id);
    }
    const other = byId[away.record.id];
    assert.deepEqual([other.views, other.button, other.actions, other.stage.words], [["archived"], null, [], "Archived · on Sallie's laptop"]);
    assert.equal(line.videos.filter((video) => video.id === idOf(9)).length, 1);
    assert.equal(line.views.find((view) => view.id === "archived").count, shown.length + 2);
    t.done();
  });

  it("does not bring an older version back when the newest is archived", async () => {
    const t = setup(); manyVideos(t, 10);   // the 5th is handed off
    const handoff = "final/Talk 5 again.brimm-ops.json";
    const later = episodeAs(t, { id: "e-20261021-a5a5a5", name: `2026-10-21 Talk 5 again (${MAC})`, record: { kind: "finished", answer: ANSWERED, reading: READ("finished"), name: { text: "Talk 5 again", placeholder: false }, versionOf: idOf(4), finished: { revision: 2, at: "2026-10-21T13:00:00-05:00", on: MAC, handoff, parts: {} }, archived: { at: "2026-10-22T13:00:00-05:00" } } });
    mkdirSync(join(later.folder, "final"), { recursive: true });
    writeFileSync(join(later.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: idOf(4), kind: "finished", name: "Talk 5 again" }, main: { file: "Talk 5 again.mov" } }));
    const byId = rowsById((await libraryOn(t)).line);
    assert.deepEqual(byId[later.record.id].views, ["archived"]);
    assert.deepEqual([byId[idOf(4)].stage.view, byId[idOf(4)].button, byId[idOf(4)].actions.map((action) => action.label)], [null, null, ["Play"]]);
    assert.equal((await timeGuidePass(t)).said.join("\n").includes("Talk 5"), false, "the guide says neither");
    t.done();
  });

  it("lists an older version of a handed-off video in All and its Mac's view, with its own stage", async () => {
    const t = setup(); manyVideos(t, 10);   // the 5th is handed off
    const handoff = "final/Talk 5 again.brimm-ops.json";
    const later = episodeAs(t, { id: "e-20261021-a5a5a5", name: `2026-10-21 Talk 5 again (${MAC})`, record: { kind: "finished", answer: ANSWERED, reading: READ("finished"), name: { text: "Talk 5 again", placeholder: false }, versionOf: idOf(4), finished: { revision: 2, at: "2026-10-21T13:00:00-05:00", on: MAC, handoff, parts: {} } } });
    mkdirSync(join(later.folder, "final"), { recursive: true });
    writeFileSync(join(later.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: idOf(4), kind: "finished", name: "Talk 5 again" }, main: { file: "Talk 5 again.mov" } }));
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const byId = rowsById(line);
    assert.deepEqual([byId[idOf(4)].stage, byId[idOf(4)].views], [{ id: "ops", words: "Handed off · revision 1 · waiting in BRIMM Ops", view: null }, ["all", "mac:mac-studio"]]);
    assert.deepEqual([byId[later.record.id].stage.view, byId[later.record.id].views], ["handed", ["handed", "all", "mac:mac-studio"]]);
    assert.equal(line.views.find((view) => view.id === "handed").count, 1);
    t.done();
  });

  it("lists a footage part by its label in its plan's row, never as a row", async () => {
    const t = setup(); manyVideos(t, 10);   // the 7th is a plan, the 8th its footage, the 10th archived
    const before = both(t);
    const { line } = await libraryOn(t);
    assert.deepEqual(both(t), before, "nothing is written");
    const byId = rowsById(line);
    assert.deepEqual(byId[idOf(6)].parts, ["Video of 8 Oct, 09:00 (Mac Studio)"]);
    assert.equal(byId[idOf(7)], undefined, "a part is no row");
    for (const video of line.videos.filter((v) => v.id !== idOf(6))) assert.deepEqual(video.parts, [], video.name);
    t.done();
  });

  it("lists a stray folder in Episodes as arriving, a stray file not at all, never by its name", async () => {
    const t = setup(); manyVideos(t, 3);
    const stray = strayWorld(t);
    handMade(t, "Untitled folder");
    handMade(t, "2026-12-14 Lost (Sallie's laptop)");
    // A Mac Studio knows by its status file alone (health.js), and one it does not know at all.
    mkdirSync(join(t.root, ".studio-status"), { recursive: true });
    writeFileSync(join(t.root, ".studio-status", "jason-s-macbook.json"), "{}");
    handMade(t, "2026-12-15 Gone (Jason's MacBook)");
    handMade(t, "2026-12-15 Gone (ZZCLIENTZZ's iPad)");
    const before = both(t);
    const r = await libraryOn(t, ["library"], { isWhole: stray.isWhole });
    assert.deepEqual(both(t), before, "nothing is written");
    assert.deepEqual([r.code, r.said.length], [0, 1], r.said.join("\n"));
    // A folder with no record yet is arriving (the L1a final fix wave, 3): the hand-made folder and Dropbox's copy of it by their day; one with no
    // day as a video; one in brackets Studio knows by its Mac too; and the session whose record is not whole yet. Neither the stray file nor the
    // dotfile is a row, and none can't be read.
    assert.deepEqual(r.line.videos.filter((v) => v.problem === "unreadable"), []);
    const unread = r.line.videos.filter((v) => v.problem === "arriving");
    assert.deepEqual(unread.map((v) => [v.name, v.mac]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)), [
      ["Video", ""], ["Video of 2026-12-12", ""], ["Video of 2026-12-12", ""], ["Video of 2026-12-13 (Mac Studio)", "This Mac"], ["Video of 2026-12-14 (Sallie's laptop)", "Sallie's laptop"],
      ["Video of 2026-12-15", ""], ["Video of 2026-12-15 (Jason's MacBook)", "Jason's MacBook"]
    ]);
    for (const v of unread) assert.deepEqual(v.stage, { id: "record-arriving", words: "Arriving from Dropbox…", view: "progress" }, v.name);
    assert.equal(new Set(unread.map((v) => v.key)).size, 7);
    for (const v of unread) assert.deepEqual(v.views.filter((view) => view.startsWith("mac:")), v.mac === "This Mac" ? ["mac:mac-studio"] : v.mac ? [`mac:${statusFileName(v.mac).replace(/\.json$/, "")}`] : [], v.name);
    const all = JSON.stringify(r.line);
    for (const words of ["ZZCLIENTZZ", "conflicted copy", "Untitled", "Lost", "notes.txt", ".DS_Store", "Call"]) assert.equal(all.includes(words), false, words);
    // Dropbox's copy of a whole folder is listed, with its own key.
    const copies = r.line.videos.filter((v) => v.id === stray.ids.copied);
    assert.deepEqual([copies.length, copies.map((v) => v.name)], [2, ["Session, 2026-12-10", "Session, 2026-12-10"]]);
    t.done();
  });

  it("gives every row its own key when two folders hold one record id", async () => {
    const t = setup(); manyVideos(t, 3);
    const id = "e-20261214-e10014";
    const first = episodeAs(t, { id, name: `2026-12-14 Talk (${MAC})`, record: { kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Talk", placeholder: false } } });
    const copy = `${first.name} (Sallie's laptop's conflicted copy 2026-12-14)`;
    const hand = `${first.name} copy`;
    for (const name of [copy, hand]) cpSync(first.folder, join(t.root, "Episodes", name), { recursive: true });
    const { line } = await libraryOn(t);
    const rows = line.videos.filter((v) => v.id === id);
    const hash = (name) => createHash("sha256").update(name).digest("hex").slice(0, 8);
    assert.deepEqual(rows.map((v) => v.key).sort(), [id, `${id}-${hash(copy)}`, `${id}-${hash(hand)}`].sort());
    assert.equal(new Set(line.videos.map((v) => v.key)).size, line.videos.length, "every key is its own");
    // The same keys on the next look.
    assert.deepEqual((await libraryOn(t)).line.videos.filter((v) => v.id === id).map((v) => v.key).sort(), rows.map((v) => v.key).sort());
    t.done();
  });

  it("keys a growing drop file the same on two passes, and lists no dotfile or non-video", async () => {
    const t = setup(); manyVideos(t, 3);
    dropIn(t, "New talk.mov"); dropIn(t, ".hidden.mov"); dropIn(t, "notes.txt"); dropIn(t, "Big talk.mov.crdownload");
    const drops = async () => (await libraryOn(t)).line.videos.filter((v) => v.id === null);
    const first = await drops();
    assert.equal(first.length, 1, JSON.stringify(first.map((v) => v.name)));
    const file = join(t.root, "Drop", "Mac Studio", "New talk.mov");
    assert.equal(first[0].key, dropKey(statSync(file)));
    appendFileSync(file, "x".repeat(4096));
    const second = await drops();
    assert.deepEqual([second.length, second[0].key], [1, first[0].key]);
    assert.notEqual(second[0].name, first[0].name, "its size has changed, its key has not");
    t.done();
  });
});

// Archive (5.11) is offered by the rule `archive` itself goes by. Each video below is looked for in the library and then archived as the window's press
// runs it: its row offers Archive when that press takes it, and never when it is refused.
describe("library: where Archive is offered", () => {
  const ID = "e-20261215-a30015";
  const LABEL = `Video of 15 Dec, 10:00 (${MAC})`;
  const AT = "2026-12-15T10:00:00-05:00";
  const RAW = { kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: "Offer", placeholder: false } };
  const PLAN = { kind: null, video: null, imported: { on: MAC, at: AT }, files: {}, name: { text: "Spring offer", placeholder: false }, answer: { state: "planned", by: "plan new", on: MAC, at: AT, private: "no" },
    planned: { route: "script", title: "Spring offer", voice: null, at: AT, on: MAC, set: AT, cues: [], shots: [{ n: 1, kind: "talking", what: "Open to the camera." }], lines: ["One."], filmed: null } };
  const video = (t, record = RAW, over = {}) => episodeAs(t, { id: ID, name: `2026-12-15 Offer (${MAC})`, record: { ...record, ...over } });
  /** Whether a row of the video offers Archive, and whether `archive` takes it: [offered, taken]. The library's look writes nothing, and an archived row
      never offers it. */
  const pressed = async (t, over = {}) => {
    const before = both(t);
    const rows = (await libraryOn(t, ["library"], over)).line.videos.filter((row) => row.id === ID);
    assert.deepEqual(both(t), before, "nothing is written");
    assert.ok(rows.length > 0, "it has a row");
    const offers = rows.filter((row) => row.actions.some(({ label }) => label === "Archive"));
    for (const row of offers) assert.deepEqual([row.stage.id === "archived", row.actions.at(-1)], [false, ARCHIVE(row)]);
    const reply = JSON.parse((await libraryOn(t, ["archive", ID, "--json"], over)).said.at(-1));
    return [offers.length > 0, reply.ok];
  };

  it("offers it on every kind of video kept here, and on none that Dropbox left in two copies, which `archive` refuses", async () => {
    const kinds = {
      "waiting for her answer": { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 1:00", came: "camera", match: null }, label: LABEL },
      "left alone": { kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null }, label: LABEL },
      "from before the card": {},
      raw: RAW,
      session: { ...SESSION, label: LABEL },
      plan: PLAN
    };
    const got = {};
    for (const [what, record] of Object.entries(kinds)) {
      const t = setup();
      const found = video(t, record);
      const copy = join(found.folder, "record", `0001 (${LAPTOP}'s conflicted copy 2026-12-16).json`);
      writeFileSync(copy, readFileSync(recordFile(found.folder, 1)));
      const two = await pressed(t);
      rmSync(copy);
      got[what] = { two, one: await pressed(t) };
      t.done();
    }
    assert.deepEqual(got, Object.fromEntries(Object.keys(kinds).map((what) => [what, { two: [false, false], one: [true, true] }])));
  });

  it("offers it on no video `archive` would refuse for any other reason", async () => {
    const PID = 4242;
    const at = { alive: (pid) => pid === PID || pid === process.pid, reelKit: { startOf: () => null } };
    const lock = (file, command) => {
      mkdirSync(dirname(file), { recursive: true });
      assert.equal(takeEpisodeLock(file, command, () => true).taken, true);
      return at;
    };
    // A video with a Reel Kit edit of its main video, whose studio.json says `state`.
    const kit = (state) => (t) => {
      const entry = entryOf({ key: "main", name: "Offer main Reel Kit v1", mode: "hifi", version: 1, at: AT, machine: MAC, from: { file: "Offer.mov", bytes: 12, modified: AT }, workingCopy: { bytes: 16, seconds: 60, fps: 30 } });
      const found = video(t, RAW, { version: 4, app: { toolchain: PIN.version, projects: [entry] } });
      const dir = projectFolderOf(t.home, found.name, entry.name);
      mkdirSync(dir, { recursive: true });
      writeState(dir, { step: "", ...state });
      return at;
    };
    const part = (t) => episodeAs(t, { id: "e-20261216-a30016", name: `2026-12-16 Take (${MAC})`, record: { kind: null, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: AT, private: "no" }, label: `Video of 16 Dec, 10:00 (${MAC})`, partOf: { id: ID, as: "talking", shot: null, client: false } } });
    const again = (t, over = {}) => {
      const found = video(t);
      episodeAs(t, { id: ID, name: `${found.name} copy`, record: { ...RAW, ...over } });
    };
    const states = [
      // [what, whether `archive` takes it, how the video is laid, which gives the deps it is looked at with]
      ["a reading at work", false, (t) => lock(lockOf(t.home, video(t).name), "read")],
      ["its copy for HyperFrames being made", false, (t) => lock(workCopyLockOf(t.home, video(t).name), "workcopy")],
      ["its Reel Kit edit queued", false, (t) => { video(t); enqueue(t.home, { id: "q1", episode: ID, key: "main", version: null, mode: "hifi", job: "edit", at: AT, pid: PID }, () => true); return at; }],
      ["its Reel Kit edit being made", false, kit({ state: "working", pid: PID })],
      ["its Reel Kit edit being rendered", false, kit({ state: "ready", rendering: { pid: PID } })],
      ["its Reel Kit edit built, and no run at work", true, kit({ state: "ready", pid: 1 })],
      ["another answer for it being written here", false, (t) => lock(join(episodeWork(t.home, video(t).name), "answer.lock"), "kind")],
      ["being answered on the other Mac", false, (t) => { video(t, RAW, { editing: { by: LAPTOP, since: AT } }); }],
      ["another file of it left in two copies", false, (t) => writeFileSync(join(video(t).folder, `Offer (${LAPTOP}'s conflicted copy 2026-12-16).srt`), "words")],
      ["a newer record of it still coming", false, (t) => writeFileSync(recordFile(video(t).folder, 2), '{ "id": "e-2026')],
      ["kept on another Mac", false, (t) => { video(t, RAW, { version: 6, local: { on: LAPTOP } }); }],
      ["its id held by two folders", false, (t) => again(t)],
      ["its id held by two folders, the other archived", true, (t) => again(t, { archived: { at: AT } })],
      ["a plan with footage", false, (t) => { video(t, PLAN); part(t); }],
      ["a plan with footage whose record a newer Studio wrote", false, (t) => {
        video(t, PLAN);
        writeFileSync(recordFile(part(t).folder, 2), JSON.stringify({ id: "e-20261216-a30016", rev: 2, version: 99, partOf: { id: ID } }));
      }]
    ];
    const got = {};
    for (const [what, , lay] of states) {
      const t = setup();
      got[what] = await pressed(t, lay(t) || {});
      t.done();
    }
    assert.deepEqual(got, Object.fromEntries(states.map(([what, taken]) => [what, [taken, taken]])));
  });

  // The one state in which the button stays though the press is refused (edit.js takesArchive): the press is how she is told, and the next one is taken.
  it("keeps it on a video whose last change Dropbox undid: that press says so, once, and the next is taken", async () => {
    const t = setup();
    const found = video(t);
    acceptRev(t.home, ID, found.record.rev + 1);
    const offered = async () => (await libraryOn(t, ["library"])).line.videos.filter((row) => row.id === ID && row.actions.some(({ label }) => label === "Archive")).length;
    assert.equal(await offered(), 1);
    const first = await libraryOn(t, ["archive", ID, "--json"]);
    const reply = JSON.parse(first.said.at(-1));
    assert.deepEqual([first.code, reply.ok], [1, false]);
    assert.ok(JSON.stringify(reply).includes("Dropbox undid this Mac's last change to Offer. Say it again."), first.said.at(-1));
    assert.ok(!readEpisode(found.folder).record.archived);
    assert.deepEqual(await pressed(t), [true, true]);
    assert.equal(typeof readEpisode(found.folder).record.archived.at, "string");
    t.done();
  });
});

// Move to Trash… (plan L4b, Task 12): the last button of the foot, offered from the record alone, on a video with a file on this Mac it could take.
describe("library: where Move to Trash… is offered", () => {
  const TRASH = (video) => ({ do: "files", label: "Move to Trash…", job: "trash", id: video.id, name: video.name });
  const AT = "2026-12-15T10:00:00-05:00";
  const ARCHIVED = { archived: { at: AT } };
  const SESSION_HERE = { ...SESSION, local: { on: MAC }, video: { file: "s.mov", bytes: 300, seconds: 60, recorded: "2026-12-14", recordedFrom: "video" }, imported: { on: MAC, at: AT }, files: { "s.mov": 300 }, version: 6 };
  const staging = (t, found) => mkdirSync(join(episodeWork(t.home, found.name), ".brimm-trash"), { recursive: true });
  /** A video laid by `lay`, and its row: whether the foot has the button, which, when it is there, is the last of the foot's actions. */
  const offered = async (lay) => {
    const t = setup();
    const found = lay(t);
    const before = both(t);
    const row = (await libraryOn(t)).line.videos.find((video) => video.id === found.id);
    assert.deepEqual(both(t), before, "nothing is written");
    const jobs = row.actions.filter((action) => action.job === "trash");
    // Only Delete from Dropbox… comes after it (plan L4c).
    if (jobs.length) assert.deepEqual(row.actions.filter((action) => action.job !== "dropdelete").at(-1), TRASH(row), row.name);
    assert.deepEqual(row.files.flatMap((file) => file.actions.filter((action) => action.job === "trash")), [], "no file's row");
    t.done();
    return jobs.length === 1;
  };
  const video = (id, over = {}, opts = {}) => (t) => {
    const found = keptVideo(t, id, "Offer", { over: over.over, ...opts });
    over.then?.(t, found);
    return found;
  };
  const session = (over = {}, { here = true, then } = {}) => (t) => {
    const found = episodeAs(t, { id: "e-20261214-a1b2c3", name: `2026-12-14 Session (${MAC})`, record: { ...SESSION_HERE, ...over } });
    if (here) {
      const own = join(episodeFilesFolder(t.home, found.name), "s.mov");
      mkdirSync(dirname(own), { recursive: true });
      writeFileSync(own, "v".repeat(300));
    }
    then?.(t, found);
    return { ...found, id: "e-20261214-a1b2c3" };
  };

  it("is on an archived video, a handed-off one, an archived session and an archived one left alone, with a file here", async () => {
    const left = { kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null }, label: `Video of 14 Dec, 10:00 (${MAC})` };
    const got = {
      archived: await offered(video("e-20261214-a40001", { over: ARCHIVED })),
      "handed off": await offered(video("e-20261214-a40002", { over: { finished: handedOff("Offer", ["main"]).finished } })),
      "archived, with only its words here": await offered(video("e-20261214-a40003", { over: { ...ARCHIVED, files: { "Offer.mov": 300, "Offer.srt": 3 } }, then: (t, found) => {
        mkdirSync(episodeFilesFolder(t.home, found.name), { recursive: true });
        writeFileSync(join(episodeFilesFolder(t.home, found.name), "Offer.srt"), "one");
      } }, { mac: false })),
      "archived session": await offered(session(ARCHIVED)),
      "archived, left alone": await offered(video("e-20261214-a40004", { over: { ...left, ...ARCHIVED } }))
    };
    assert.deepEqual(got, Object.fromEntries(Object.keys(got).map((what) => [what, true])));
  });

  it("is on one whose files are all on their way to the Trash, archived or not, so that a press puts them back", async () => {
    const got = {
      "archived": await offered(video("e-20261214-a40005", { over: ARCHIVED, then: staging }, { mac: false })),
      "not archived, not handed off": await offered(video("e-20261214-a40006", { then: staging }, { mac: false })),
      "a session, not archived": await offered(session({}, { here: false, then: staging }))
    };
    assert.deepEqual(got, Object.fromEntries(Object.keys(got).map((what) => [what, true])));
  });

  it("is not offered for the project's own copy of the video, which the Trash never takes, but is for a working copy or a rough cut alone", async () => {
    // Handed off, the recording released, and the main project whole: its media/recording.mp4 is what the Copy row names.
    const at = "2026-12-15T10:00:00-05:00";
    const project = { key: "main", name: "Offer main", madeAt: at, on: MAC, from: { file: "Offer.mov", bytes: 300, modified: at }, workingCopy: { bytes: 16, seconds: 60, fps: 30 }, opened: [at], handover: false, fromSuggestion: null, state: "opened" };
    const over = { finished: handedOff("Offer", ["main"]).finished, app: { toolchain: PIN.version, projects: [project] } };
    const released = (then) => video("e-20261214-a40013", { over, then: (t, found) => {
      const work = episodeWork(t.home, found.name);
      mkdirSync(join(work, "Offer main", "media"), { recursive: true });
      writeFileSync(join(work, "Offer main", "media", "recording.mp4"), "the project's own");
      mkdirSync(join(work, "working copy"), { recursive: true });
      mkdirSync(join(work, "renders"), { recursive: true });
      then?.(work);
    } }, { mac: false });
    const got = {
      "both folders empty": await offered(released()),
      "files the Trash does not take": await offered(released((work) => {
        writeFileSync(join(work, "renders", "Offer – version 1.mp4"), "hers");
        writeFileSync(join(work, "working copy", "1-2.part"), "half");
        mkdirSync(join(work, "working copy", "3-4.mp4"));
        symlinkSync(join(work, "Offer main", "media", "recording.mp4"), join(work, "working copy", "5-6.mp4"));
      })),
      "a rough cut": await offered(released((work) => writeFileSync(join(work, "renders", "Offer – version 0.mp4"), "rough"))),
      "a working copy": await offered(released((work) => writeFileSync(join(work, "working copy", "300-1.mp4"), "copy")))
    };
    assert.deepEqual(got, { "both folders empty": false, "files the Trash does not take": false, "a rough cut": true, "a working copy": true });
  });

  it("is on no other video", async () => {
    const got = {
      "neither archived nor handed off": await offered(video("e-20261214-a40007")),
      "a session not archived": await offered(session()),
      "a session archived with nothing here": await offered(session(ARCHIVED, { here: false })),
      "archived with nothing here": await offered(video("e-20261214-a40008", { over: ARCHIVED }, { mac: false })),
      "archived, nothing here and no .brimm-trash": await offered(video("e-20261214-a40009", { over: ARCHIVED }, { mac: false })),
      "kept on the other Mac": await offered(video("e-20261214-a40010", { over: { ...ARCHIVED, local: { on: LAPTOP } } })),
      "its record in two copies": await offered(video("e-20261214-a40011", { over: ARCHIVED, then: (t, found) => writeFileSync(join(found.folder, "record", `0001 (${LAPTOP}'s conflicted copy 2026-12-16).json`), readFileSync(recordFile(found.folder, 1))) })),
      "its id held by two folders": await offered(video("e-20261214-a40012", { over: ARCHIVED, then: (t) => episodeAs(t, { id: "e-20261214-a40012", name: "2026-12-14 Offer copy (Mac Studio)", record: { ...ARCHIVED, version: 6, imported: { on: MAC, at: AT }, local: { on: MAC }, files: {} } }) }))
    };
    assert.deepEqual(got, Object.fromEntries(Object.keys(got).map((what) => [what, false])));
  });
});

// Task 14 (plan L3, lane D): a row carries the path of its video's poster only when the video is certainly no session and the poster is whole.
describe("library: a poster on a row", () => {
  const readOf = (id, day, over = {}) => ({ kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: `Talk ${day}`, placeholder: false }, version: 6, local: { on: MAC }, video: { file: `Talk ${day}.mov`, bytes: 300, seconds: 60, recorded: `2026-12-${day}`, recordedFrom: "video" }, imported: { on: MAC, at: `2026-12-${day}T10:00:00-05:00` }, files: { [`Talk ${day}.mov`]: 300 }, ...over });
  const plain = (t, day) => episodeAs(t, { id: `e-202612${day}-d0d0${day}`, name: `2026-12-${day} Talk ${day} (${MAC})`, record: readOf(null, day) });
  const putPoster = (found, bytes = 2000) => {
    mkdirSync(join(found.folder, "poster"), { recursive: true });
    writeFileSync(join(found.folder, "poster", `${found.record.id}.jpg`), "j".repeat(bytes));
    return join(found.folder, "poster", `${found.record.id}.jpg`);
  };

  it("sends a poster's path for a non-gated row whose poster is whole", async () => {
    const t = setup();
    const withPoster = plain(t, "14");
    const without = plain(t, "15");
    const path = putPoster(withPoster);
    const r = await libraryOn(t);
    const byId = Object.fromEntries(r.line.videos.filter((v) => v.id).map((v) => [v.id, v]));
    assert.equal(byId[withPoster.record.id].poster, path);
    assert.equal(byId[without.record.id].poster, null);
    t.done();
  });

  it("never sends one for a gated row", async () => {
    const t = setup(); manyVideos(t, 10);
    clientWorld(t);
    for (const name of readdirSync(join(t.root, "Episodes"))) {
      const folder = join(t.root, "Episodes", name);
      const { record } = readEpisode(folder);
      if (!record || !record.id) continue;
      mkdirSync(join(folder, "poster"), { recursive: true });
      writeFileSync(join(folder, "poster", `${record.id}.jpg`), "j".repeat(2000));
    }
    const r = await libraryOn(t);
    const gated = r.line.videos.filter((v) => v.gated);
    assert.ok(gated.length > 5, "gated rows are there");
    for (const row of gated) assert.equal(row.poster, null, row.key);
    for (const row of r.line.videos) assert.ok(Object.hasOwn(row, "poster"), `${row.key} has the field`);
    for (const row of gated) assert.equal(JSON.stringify(row).includes("ZZCLIENTZZ"), false, row.key);
    for (const row of gated) assert.equal(row.files.some((f) => f.role === "poster"), false, `${row.key} lists no Poster file`);
    t.done();
  });

  it("sends none for a placeholder poster, with no spawn", async () => {
    const t = setup(); manyVideos(t, 300);
    const touched = [];
    const fake = { isFile: () => true, isDirectory: () => false, size: 4000, blocks: 0, mtimeMs: 1, ctimeMs: 1, dev: 1, ino: 1 };
    const real = t.ctx.deps.stat || ((path) => statSync(path, { throwIfNoEntry: false }));
    const stat = (path) => (String(path).includes("/poster/") ? (touched.push(path), fake) : real(path));
    const isWhole = (path) => {
      if (String(path).includes("/poster/")) throw new Error(`a poster was asked of isWhole: ${path}`);
      return true;
    };
    const spawn = () => { throw new Error("a program was started"); };
    const began = performance.now();
    const r = await libraryOn(t, ["library"], { stat, lstat: stat, isWhole, spawn, spawnSync: spawn });
    const ms = performance.now() - began;
    assert.equal(r.code, 0);
    assert.ok(r.line && r.line.videos.length > 100, r.said[0]);
    for (const row of r.line.videos) assert.equal(row.poster, null, row.key);
    assert.ok(touched.length > 0, "the posters were looked at by stat");
    for (const row of r.line.videos) for (const file of row.files.filter((f) => f.role === "poster")) assert.deepEqual([file.place, file.cloud], ["dropbox", true], "a placeholder is online only");
    assert.ok(ms < 5000, `${ms} ms`);
    t.done();
  });

  it("adds a Poster row only when the poster is there", async () => {
    const t = setup();
    const withPoster = plain(t, "14");
    const without = plain(t, "15");
    putPoster(withPoster, 1234);
    const r = await libraryOn(t);
    const byId = Object.fromEntries(r.line.videos.filter((v) => v.id).map((v) => [v.id, v]));
    assert.deepEqual(byId[without.record.id].files.map((f) => f.role), ["recording", "words", "record"].filter((role) => byId[without.record.id].files.some((f) => f.role === role)));
    assert.equal(byId[without.record.id].files.some((f) => f.role === "poster"), false);
    const files = byId[withPoster.record.id].files;
    const at = files.findIndex((f) => f.role === "poster");
    assert.ok(at > 0 && files[at - 1].role === "record", "after the record");
    assert.deepEqual([files[at].words, files[at].place, files[at].where, files[at].bytes, files[at].cloud, files[at].actions], ["Poster", "dropbox", "Dropbox", 1234, false, []]);
    t.done();
  });

  it("leaves the files and the times alone while posters are present", async () => {
    const t = setup();
    putPoster(plain(t, "14"));
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    await libraryOn(t);
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    t.done();
  });
});

// The final review's fixes to the poster on a row (I-4, (a)-(d), the placeholder test's own seam).
describe("library: a poster on a row, the final review's fixes", () => {
  const readOf = (day, over = {}) => ({ kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: `Talk ${day}`, placeholder: false }, version: 6, local: { on: MAC }, video: { file: `Talk ${day}.mov`, bytes: 300, seconds: 60, recorded: `2026-12-${day}`, recordedFrom: "video" }, imported: { on: MAC, at: `2026-12-${day}T10:00:00-05:00` }, files: { [`Talk ${day}.mov`]: 300 }, ...over });
  const plain = (t, day, over = {}) => episodeAs(t, { id: `e-202612${day}-d0d0${day}`, name: `2026-12-${day} Talk ${day} (${MAC})`, record: readOf(day, over) });
  const putPoster = (found, bytes = 2000) => {
    mkdirSync(join(found.folder, "poster"), { recursive: true });
    writeFileSync(join(found.folder, "poster", `${found.record.id}.jpg`), "j".repeat(bytes));
    return join(found.folder, "poster", `${found.record.id}.jpg`);
  };
  const byId = (r) => Object.fromEntries(r.line.videos.filter((v) => v.id).map((v) => [v.id, v]));

  it("sends no poster for a video whose words matched a session, though the row is not gated and its poster is in Dropbox", async () => {
    const t = setup();
    const session = episodeAs(t, { id: "e-20261221-5e5e5e", name: "2026-12-21 Session (Mac Studio)", record: { ...SESSION, local: { on: MAC } } });
    const matched = plain(t, "14", { answer: { ...ANSWERED, match: session.record.id } });
    const free = plain(t, "15");
    putPoster(matched);
    putPoster(free);
    const rows = byId(await libraryOn(t));
    assert.equal(rows[matched.record.id].gated, false, "the row itself is not gated");
    assert.equal(rows[matched.record.id].poster, null);
    assert.equal(rows[matched.record.id].files.some((f) => f.role === "poster"), false, "and lists no Poster file");
    assert.notEqual(rows[free.record.id].poster, null, "a video that matched nothing keeps its poster");
    t.done();
  });

  it("sends no poster for a row with a conflicted copy of its record that says session", async () => {
    const t = setup();
    const found = plain(t, "14");
    putPoster(found);
    writeFileSync(join(found.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-12-19).json"), JSON.stringify({ ...found.record, ...SESSION, local: { on: MAC } }));
    const row = byId(await libraryOn(t))[found.record.id];
    assert.equal(row.problem, "conflicted");
    assert.equal(row.gated, false);
    assert.equal(row.poster, null);
    assert.equal(row.files.some((f) => f.role === "poster"), false);
    t.done();
  });

  it("sends no poster where the poster's own gate would refuse one: a newest record cut off, an earlier version that is not here, and a match that is not here", async () => {
    const t = setup();
    const cut = plain(t, "14");
    writeFileSync(join(cut.folder, "record", "0002.json"), JSON.stringify({ ...cut.record, rev: 2, ...SESSION }).slice(0, 120));
    const gap = plain(t, "15", { versionOf: "e-20261201-fafafa" });
    const guess = plain(t, "16", { answer: { ...ANSWERED, match: "e-20261201-fbfbfb" } });
    const free = plain(t, "17");
    for (const one of [cut, gap, guess, free]) putPoster(one);
    const rows = byId(await libraryOn(t));
    for (const [why, one] of [["cut off", cut], ["a gap", gap], ["an unknown match", guess]]) {
      assert.ok(rows[one.record.id], why);
      assert.equal(rows[one.record.id].poster, null, why);
      assert.equal(rows[one.record.id].files.some((f) => f.role === "poster"), false, why);
    }
    assert.notEqual(rows[free.record.id].poster, null);
    t.done();
  });

  it("sends none for an empty poster (0 bytes), and none for a link, nor lists it", async () => {
    const t = setup();
    const empty = plain(t, "14");
    putPoster(empty, 0);
    const linked = plain(t, "15");
    const outside = join(t.dir, "outside.jpg");
    writeFileSync(outside, "j".repeat(2000));
    mkdirSync(join(linked.folder, "poster"));
    symlinkSync(outside, join(linked.folder, "poster", `${linked.record.id}.jpg`));
    const rows = byId(await libraryOn(t));
    for (const found of [empty, linked]) {
      assert.equal(rows[found.record.id].poster, null, found.name);
      assert.equal(rows[found.record.id].files.some((f) => f.role === "poster"), false, found.name);
    }
    t.done();
  });

  it("sends none for a poster only partly hydrated, or one byte over the most", async () => {
    const t = setup();
    const partly = plain(t, "14");
    const big = plain(t, "15");
    const exact = plain(t, "16");
    putPoster(partly);
    putPoster(big, 524289);
    putPoster(exact, 524288);
    const real = (path) => statSync(path, { throwIfNoEntry: false });
    // Dropbox keeps only half of the blocks of one poster here.
    const half = (path) => {
      const found = real(path);
      return found && String(path).endsWith(`${partly.record.id}.jpg`) ? Object.assign(Object.create(found), { blocks: 1 }) : found;
    };
    const rows = byId(await libraryOn(t, ["library"], { stat: half, lstat: half }));
    assert.equal(rows[partly.record.id].poster, null, "partly hydrated");
    assert.equal(rows[big.record.id].poster, null, "524289 bytes");
    assert.notEqual(rows[exact.record.id].poster, null, "524288 bytes is the most");
    t.done();
  });

  it("lists the Poster file of a video another Mac keeps, for a poster that is whole in Dropbox, and none of a gated one", async () => {
    const t = setup();
    const mine = plain(t, "14");
    putPoster(mine, 1234);
    const gatedOne = episodeAs(t, { id: "e-20261221-5e5e5e", name: "2026-12-21 Session (Mac Studio)", record: { ...SESSION, local: { on: MAC } } });
    mkdirSync(join(gatedOne.folder, "poster"));
    writeFileSync(join(gatedOne.folder, "poster", `${gatedOne.record.id}.jpg`), "j".repeat(2000));
    const rows = rowsById(await libraryOnLaptop(t));
    const row = rows[mine.record.id];
    assert.ok(row, "the laptop shows the Mac Studio's video");
    const file = row.files.find((f) => f.role === "poster");
    assert.deepEqual([file.words, file.place, file.bytes], ["Poster", "dropbox", 1234]);
    assert.equal(row.poster, join(mine.folder, "poster", `${mine.record.id}.jpg`), "and the poster itself, as it is in Dropbox");
    assert.equal(rows[gatedOne.record.id].files.some((f) => f.role === "poster"), false);
    assert.equal(rows[gatedOne.record.id].poster, null);
    t.done();
  });
});

describe("library: a video whose recording she deleted from Dropbox (plan L4c, Task 1)", () => {
  const roleOfRow = (row, role) => row.files.find((file) => file.role === role);
  const whereOf = (row, role) => roleOfRow(row, role)?.where;
  const gone = (role) => ({ role, words: role === "original" ? "Original" : "Recording, for editing", place: "deleted", where: "Deleted", cloud: false, bytes: null, actions: [] });
  /** A video kept by this Mac (or `machine`), each with a folder, id and recording of its own. */
  const video = (t, n, over = {}) => kept(t, { id: `e-20261214-d0000${n}`, name: `2026-12-14 Delete ${n} (${MAC})`, file: `Take ${n}.mov`, ...over });
  const putBack = (one, text = "back again") => writeFileSync(one.original, text);
  const rows = async (t, over = {}) => rowsById((await libraryOn(t, ["library"], over)).line);
  const LINE = /undefined|Missing|^ · | · $| ·  · /;

  it("reads Deleted for the Original, with no button, and for the Recording once no copy is on this Mac", async () => {
    const t = setup();
    const here = video(t, 1);
    const nowhere = video(t, 2);
    deleted(t, here);
    deleted(t, nowhere, { macCopy: false });
    const before = both(t);
    const byId = await rows(t);
    assert.deepEqual(both(t), before, "nothing is written");
    assert.deepEqual(roleOfRow(byId[here.id], "original"), gone("original"));
    assert.deepEqual([roleOfRow(byId[here.id], "recording").place, whereOf(byId[here.id], "recording")], ["here", "This Mac"], "the Mac's copy is still there");
    assert.equal(byId[here.id].actions[0].label, "Play");
    assert.equal(whereOf(byId[nowhere.id], "original"), "Deleted");
    assert.deepEqual(roleOfRow(byId[nowhere.id], "recording"), gone("recording"));
    assert.ok(!byId[nowhere.id].actions.some((action) => action.label === "Play"), "nothing to play");
    for (const row of Object.values(byId)) assert.doesNotMatch(row.line, LINE, row.name);
    t.done();
  });

  it("shows a file that is in Original files again where it is, with its size and cloud, and no button of any kind", async () => {
    const t = setup();
    const whole = video(t, 1);
    const online = video(t, 2);
    for (const one of [whole, online]) {
      deleted(t, one);
      putBack(one);
    }
    const byId = await rows(t, { isWhole: (path) => path !== online.original });
    assert.deepEqual(roleOfRow(byId[whole.id], "original"), { role: "original", words: "Original", place: "dropbox", where: "Dropbox", cloud: false, bytes: 10, actions: [] });
    assert.deepEqual([roleOfRow(byId[online.id], "original").cloud, roleOfRow(byId[online.id], "original").actions], [true, []]);
    t.done();
  });

  it("reads Deleted, never Missing, when the record lists it again and only this Mac's note remembers", async () => {
    const t = setup();
    const listed = video(t, 1);
    noteDeleted(t.home, listed.id, { at: STAMP, rev: listed.record.rev + 1 });
    rmSync(listed.original);
    rmSync(listed.macCopy);
    const unmarked = video(t, 2);
    rmSync(unmarked.original);
    rmSync(unmarked.macCopy);
    const byId = await rows(t);
    assert.deepEqual(roleOfRow(byId[listed.id], "original"), gone("original"));
    assert.deepEqual(roleOfRow(byId[listed.id], "recording"), gone("recording"));
    assert.deepEqual([whereOf(byId[unmarked.id], "original"), whereOf(byId[unmarked.id], "recording")], ["Missing", "Missing"], "one not deleted reads as before");
    t.done();
  });

  it("has no Original row for a link or a folder in the file's place, or for a look that fails some other way", async () => {
    const t = setup();
    const linked = video(t, 1);
    const folded = video(t, 2);
    const unseen = video(t, 3);
    for (const one of [linked, folded, unseen]) deleted(t, one);
    symlinkSync(unseen.macCopy, linked.original);
    mkdirSync(folded.original);
    const lstat = (path) => {
      if (path === unseen.original) throw Object.assign(new Error("EACCES"), { code: "EACCES" });
      return lstatSync(path, { throwIfNoEntry: false });
    };
    const byId = await rows(t, { lstat });
    for (const one of [linked, folded, unseen]) assert.equal(roleOfRow(byId[one.id], "original"), undefined, one.id);
    t.done();
  });

  it("looks at Original files with lstat only for a video deleted on purpose, and reads the note once for the whole list", async () => {
    const t = setup();
    const plain = video(t, 1);
    const one = video(t, 2);
    deleted(t, one);
    const two = video(t, 3);
    deleted(t, two);
    const asked = [];
    const lstat = (path) => {
      asked.push(path);
      return lstatSync(path, { throwIfNoEntry: false });
    };
    const { result, calls } = await watched(() => rows(t, { lstat }), { names: ["readFileSync"] });
    assert.ok(result[plain.id]);
    assert.deepEqual(asked.filter((path) => path.includes(`${ORIGINALS_FOLDER}/`)).sort(), [one.original, two.original].sort());
    assert.equal(calls.filter((call) => call.path === deletedNote(t.home)).length, 1);
    t.done();
  });

  it("reads In the Trash for a Recording the Trash took, over Deleted", async () => {
    const t = setup();
    const one = video(t, 1);
    deleted(t, one, { macCopy: false });
    noteTrashed(t.home, one.id, ["recording"], "2026-12-23T10:00:00-05:00");
    const byId = await rows(t);
    assert.deepEqual([whereOf(byId[one.id], "recording"), whereOf(byId[one.id], "original")], ["In the Trash", "Deleted"]);
    t.done();
  });

  it("goes by the record's mark alone for a video another Mac keeps", async () => {
    const t = setup();
    const laptop = "Sallie's laptop";
    const there = video(t, 1, { machine: laptop });
    const back = video(t, 2, { machine: laptop });
    const unlisted = video(t, 3, { machine: laptop });
    const noted = video(t, 4, { machine: laptop });
    const unmarked = video(t, 5, { machine: laptop });
    for (const one of [there, back, unlisted]) {
      deleted(t, one, { macCopy: one !== unlisted });
      forgetDeleted(t.home, one.id);
    }
    putBack(back);
    // This Mac's own note says nothing of another Mac's video.
    noteDeleted(t.home, noted.id, { at: STAMP, rev: noted.record.rev });
    for (const one of [noted, unmarked]) rmSync(one.original);
    const byId = await rows(t);
    assert.deepEqual([whereOf(byId[there.id], "original"), whereOf(byId[there.id], "recording")], ["Deleted", `On ${laptop}`]);
    assert.deepEqual([whereOf(byId[back.id], "original"), whereOf(byId[back.id], "recording")], ["Dropbox", `On ${laptop}`]);
    assert.deepEqual([whereOf(byId[unlisted.id], "original"), whereOf(byId[unlisted.id], "recording")], ["Deleted", "Deleted"]);
    for (const one of [noted, unmarked]) assert.deepEqual([whereOf(byId[one.id], "original"), whereOf(byId[one.id], "recording")], ["Dropbox", `On ${laptop}`], one.id);
    for (const one of [there, back, unlisted]) assert.deepEqual(byId[one.id].files.flatMap((file) => file.actions), [], one.id);
    t.done();
  });

  it("says Deleted on a gated row too, and names nothing", async () => {
    const t = setup();
    const call = video(t, 1, { name: `2026-12-14 ZZCLIENTZZ call (${MAC})`, file: "ZZCLIENTZZ call.mov", kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 14 Oct, 11:00 (Mac Studio)", session: MARK });
    deleted(t, call, { macCopy: false });
    const row = (await rows(t))[call.id];
    assert.equal(row.gated, true);
    assert.deepEqual([roleOfRow(row, "original"), roleOfRow(row, "recording")], [gone("original"), gone("recording")]);
    assert.equal(JSON.stringify(row).includes("ZZCLIENTZZ"), false);
    t.done();
  });
});

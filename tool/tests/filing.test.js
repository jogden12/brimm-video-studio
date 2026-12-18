// The episode import's own steps that need no video: whether a watched folder is this Mac's drop folder, what kind of
// episode a video makes, which folder in Episodes it goes into, and which brimm-video wrote its record. The import itself, with
// stand-ins for every program, is in unedited.test.js. Each test has a temp folder of its own; nothing touches Dropbox.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ZOOM_HELD, holdsZoom } from "../filing.js";
import { episodeMode, episodeKind, fileEpisode, fileId, findFolder, finishLate, commitOf, isGitCheckout, thisCheckout, importEpisodes, clearRuns, clearCrashes, heldBy, dueAt, lateCheckLockOf, takeLateCheckLock, releaseLateCheckLock, LOCK_AGAIN_MS } from "../filing.js";
import { episodeWork } from "../settings.js";
import { LATE_CHECK_MS } from "../dropbox.js";
import { newEpisode, recordFile, recordText } from "../episode.js";
import { readStatusesIn, writeStatusIn } from "../importing.js";
import { importingFolder } from "../settings.js";
import { zoomTimeOf } from "../kinds.js";
import { OWN_CHECKOUT, OWN_COMMIT, WITHOUT_COMMIT } from "./own-checkout.js";
import { UPDATING, endUpdating, markUpdating, updatingWaitedFile } from "../busy.js";

const ROOT = "/Users/jasonogden/Library/CloudStorage/Dropbox/The BRIMM DB/BRIMM Video";
const SETTINGS = { version: 1, machine: "Mac Studio", root: ROOT, checkout: "/Users/jasonogden/Claude Code/BRIMM video" };
const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

describe("whether a watched folder is this Mac's drop folder", () => {
  it("is, when this Mac has settings and the folder is its own drop folder, however the path is written", () => {
    assert.equal(episodeMode(`${ROOT}/Unedited Video/Mac Studio`, SETTINGS), true);
    assert.equal(episodeMode(`${ROOT}/Unedited Video/Mac Studio/`, SETTINGS), true);
    assert.equal(episodeMode(`${ROOT}/Unedited Video/../Unedited Video/Mac Studio`, SETTINGS), true);
  });
  it("is not, with no settings, or for another folder, such as today's or the other Mac's", () => {
    assert.equal(episodeMode(`${ROOT}/Unedited Video/Mac Studio`, null), false);
    assert.equal(episodeMode("/Users/jasonogden/Dropbox/BRIMM VIDEO Transfer/Unedited Video Transfer", SETTINGS), false);
    assert.equal(episodeMode(`${ROOT}/Unedited Video/Sallie's laptop`, SETTINGS), false);
  });
  // A Mac whose settings say Drop watches Drop/<Mac>. If the import still took the old folder for the drop folder, it would file
  // each video the old way, renaming it into a folder for the day inside Dropbox, which the rule for Dropbox forbids.
  it("is, when this Mac's settings name Drop, for Drop/<this Mac>, and no longer for Unedited Video/<this Mac>", () => {
    const drop = { ...SETTINGS, drop: "Drop" };
    assert.equal(episodeMode(`${ROOT}/Drop/Mac Studio`, drop), true);
    assert.equal(episodeMode(`${ROOT}/Drop/Mac Studio/`, drop), true);
    assert.equal(episodeMode(`${ROOT}/Unedited Video/Mac Studio`, drop), false);
    assert.equal(episodeMode(`${ROOT}/Drop/Sallie's laptop`, drop), false);
  });
  it("is as it was when the settings name Unedited Video or no drop folder: Drop/<this Mac> is then no drop folder of this Mac's", () => {
    for (const settings of [SETTINGS, { ...SETTINGS, drop: "Unedited Video" }]) {
      assert.equal(episodeMode(`${ROOT}/Unedited Video/Mac Studio`, settings), true);
      assert.equal(episodeMode(`${ROOT}/Drop/Mac Studio`, settings), false);
    }
  });
});

describe("whether a watched folder is the drop folder this Mac picked (Phase 3, L1)", () => {
  const local = { ...SETTINGS, import: "light", drop: "Drop", dropPath: "/Users/sallie/BRIMM Video Work/Drop" };
  it("is the picked folder, however it is written, and no longer the one in BRIMM Video", () => {
    assert.equal(episodeMode("/Users/sallie/BRIMM Video Work/Drop", local, "/Users/sallie"), true);
    assert.equal(episodeMode("/Users/sallie/BRIMM Video Work/Drop/", local, "/Users/sallie"), true);
    assert.equal(episodeMode(`${ROOT}/Drop/Mac Studio`, local, "/Users/sallie"), false);
    assert.equal(episodeMode("/Users/sallie/BRIMM Video Work", local, "/Users/sallie"), false);
  });
});

describe("the kind of episode a video makes", () => {
  const facts = (width, height, duration) => ({ width, height, duration });
  it("is an episode when its picture is wider than it is tall and it lasts 90 seconds or more", () => {
    assert.equal(episodeKind(facts(1280, 720, 1834)), "episode");
    assert.equal(episodeKind(facts(1920, 1080, 90)), "episode");
  });
  it("is a short video when it is upright or square, or shorter than 90 seconds", () => {
    assert.equal(episodeKind(facts(1080, 1920, 600)), "short video");
    assert.equal(episodeKind(facts(1080, 1080, 300)), "short video");
    assert.equal(episodeKind(facts(1280, 720, 60)), "short video");
  });
  it("is an episode when it has no picture, as a recording of sound alone", () => {
    assert.equal(episodeKind(facts(0, 0, 30)), "episode");
  });
});

describe("the folder in Episodes a video goes into", () => {
  /** One test's Episodes folder. `folder` makes a folder in it, with files by their sizes, and a whole first record when
      `record` is true. */
  function setup() {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    const episodes = join(dir, "Episodes");
    mkdirSync(episodes);
    const folder = (name, { files = {}, record = false } = {}) => {
      mkdirSync(join(episodes, name));
      for (const [file, bytes] of Object.entries(files)) {
        mkdirSync(dirname(join(episodes, name, file)), { recursive: true });
        writeFileSync(join(episodes, name, file), "x".repeat(bytes));
      }
      if (record) {
        const r = { ...newEpisode({ id: "e-20261014-3fa9c1", machine: "Mac Studio", at: "2026-10-14T09:12:00-05:00", video: { file: "Talk.mp4", bytes: 5, seconds: 23.4, created: null }, kind: "episode", writer: { commit: "abc1234", on: "Mac Studio" } }), rev: 1 };
        mkdirSync(join(episodes, name, "record"));
        writeFileSync(recordFile(join(episodes, name), 1), recordText(r));
      }
    };
    return { dir, episodes, folder, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  const asked = { video: "Talk.mp4", bytes: 5, machine: "Mac Studio", day: "2026-10-14" };
  it("is a new folder named for the day, the video and this Mac", () => {
    const t = setup();
    assert.deepEqual(findFolder(t.episodes, asked), { name: "2026-10-14 Talk (Mac Studio)", reused: false });
    t.done();
  });
  it("is the next free name when an episode of that name is there", () => {
    const t = setup();
    t.folder("2026-10-14 Talk (Mac Studio)", { files: { "Talk.mp4": 5 }, record: true });
    assert.deepEqual(findFolder(t.episodes, asked), { name: "2026-10-14 Talk (Mac Studio)-2", reused: false });
    t.done();
  });
  it("is the folder of an import of this video by this Mac that stopped before its record, whatever its day", () => {
    const t = setup();
    t.folder("2026-10-13 Talk (Mac Studio)", { files: { "Talk.mp4": 5, "Talk.srt": 3, "record/0001.json": 4 } });
    assert.deepEqual(findFolder(t.episodes, asked), { name: "2026-10-13 Talk (Mac Studio)", reused: true });
    t.done();
  });
  it("is the folder of a stopped import that had not yet put the video in", () => {
    const t = setup();
    t.folder("2026-10-14 Talk (Mac Studio)-2", { files: { "Talk.srt": 3 } });
    assert.deepEqual(findFolder(t.episodes, asked), { name: "2026-10-14 Talk (Mac Studio)-2", reused: true });
    t.done();
  });
  it("is never a stopped import of another video of that name, the other Mac's folder, or one with a whole record", () => {
    const t = setup();
    t.folder("2026-10-14 Talk (Mac Studio)", { files: { "Talk.mp4": 9 } });
    t.folder("2026-10-14 Talk (Sallie's laptop)", { files: { "Talk.mp4": 5 } });
    assert.deepEqual(findFolder(t.episodes, asked), { name: "2026-10-14 Talk (Mac Studio)-2", reused: false });
    t.done();
  });
});

describe("the folder a local import goes into (Phase 3, L3)", () => {
  const asked = { video: "Talk.mp4", bytes: 5, machine: "Mac Studio", day: "2026-10-14" };
  /** An Episodes folder, and a work folder beside it in which an episode's own files are in <name>/video. `mark` is its marker. */
  function setup() {
    const dir = mkdtempSync(join(tmpdir(), "brimm-find-"));
    const episodes = join(dir, "Episodes");
    const work = join(dir, "work");
    mkdirSync(episodes);
    mkdirSync(work);
    const local = (name, mark) => {
      mkdirSync(join(work, name, "video"), { recursive: true });
      if (mark) writeFileSync(join(work, name, "video", ".import.json"), JSON.stringify(mark));
    };
    return { dir, episodes, work, local, ask: { ...asked, work, importId: "3k9", dropId: "11:5:1700" }, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  it("throws when Episodes cannot be listed for any reason but its not being there", () => {
    const t = setup();
    writeFileSync(join(t.dir, "Episodes is a file"), "x");
    assert.throws(() => findFolder(join(t.dir, "Episodes is a file"), t.ask), (e) => e.code === "ENOTDIR");
    assert.deepEqual(findFolder(join(t.dir, "nowhere"), t.ask), { name: "2026-10-14 Talk (Mac Studio)", reused: false });
    t.done();
  });
  it("is free only when neither Episodes/<name> nor <work>/<name>/video is there", () => {
    const t = setup();
    mkdirSync(join(t.episodes, "2026-10-14 Talk (Mac Studio)"));
    assert.equal(findFolder(t.episodes, t.ask).name, "2026-10-14 Talk (Mac Studio)-2");
    t.local("2026-10-14 Talk (Mac Studio)-2", { import: "other", drop: "1:9:1" });
    assert.equal(findFolder(t.episodes, t.ask).name, "2026-10-14 Talk (Mac Studio)-3");
    t.done();
  });
  it("is never the folder of a first record lost, which has no record and no video in Episodes but holds the episode's files on the Mac", () => {
    const t = setup();
    mkdirSync(join(t.episodes, "2026-10-14 Talk (Mac Studio)"));
    t.local("2026-10-14 Talk (Mac Studio)", { import: "other", drop: "1:9:1" });
    assert.deepEqual(findFolder(t.episodes, t.ask), { name: "2026-10-14 Talk (Mac Studio)-2", reused: false });
    t.done();
  });
  it("is the folder whose marker names this import, whatever day it was named on, whether or not Episodes has it", () => {
    const t = setup();
    t.local("2026-10-12 Talk (Mac Studio)", { import: "3k9", drop: "11:5:1700" });
    assert.deepEqual(findFolder(t.episodes, t.ask), { name: "2026-10-12 Talk (Mac Studio)", reused: true });
    mkdirSync(join(t.episodes, "2026-10-12 Talk (Mac Studio)"));
    assert.deepEqual(findFolder(t.episodes, { ...t.ask, day: "2026-11-01" }), { name: "2026-10-12 Talk (Mac Studio)", reused: true });
    t.done();
  });
  it("is not a folder whose marker names another import, only the import's id or only the drop file's, or one with no marker", () => {
    const t = setup();
    t.local("2026-10-12 Talk (Mac Studio)", { import: "3k9", drop: "11:6:1700" });
    t.local("2026-10-12 Talk (Mac Studio)-2", { import: "other", drop: "11:5:1700" });
    t.local("2026-10-12 Talk (Mac Studio)-3");
    assert.equal(findFolder(t.episodes, t.ask).reused, false);
    t.done();
  });
  it("does not reuse a folder by its marker when Episodes has a whole record for it", () => {
    const t = setup();
    t.local("2026-10-12 Talk (Mac Studio)", { import: "3k9", drop: "11:5:1700" });
    const folder = join(t.episodes, "2026-10-12 Talk (Mac Studio)");
    mkdirSync(join(folder, "record"), { recursive: true });
    const r = { ...newEpisode({ id: "e-20261012-3fa9c1", machine: "Mac Studio", at: "2026-10-12T09:12:00-05:00", video: { file: "Talk.mp4", bytes: 5, seconds: 23.4, created: null }, kind: "episode", writer: { commit: "abc1234", on: "Mac Studio" } }), rev: 1 };
    writeFileSync(recordFile(folder, 1), recordText(r));
    assert.deepEqual(findFolder(t.episodes, t.ask), { name: "2026-10-14 Talk (Mac Studio)", reused: false });
    t.done();
  });
  it("is as it was for an import that gives no work folder", () => {
    const t = setup();
    assert.deepEqual(findFolder(t.episodes, asked), { name: "2026-10-14 Talk (Mac Studio)", reused: false });
    t.done();
  });
});

describe("which BRIMM Video Studio wrote a record", () => {
  it("is unknown when the folder is not a checkout", () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    assert.equal(commitOf(dir), "unknown");
    assert.equal(commitOf(join(dir, "not there")), "unknown");
    rmSync(dir, { recursive: true, force: true });
  });
  it("is a git checkout only where the folder has a .git of its own: a folder, or a worktree's file", () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    for (const name of ["main", "worktree", "copy"]) mkdirSync(join(dir, name));
    mkdirSync(join(dir, "main", ".git"));
    writeFileSync(join(dir, "worktree", ".git"), "gitdir: /somewhere/.git/worktrees/x\n");
    assert.deepEqual(["main", "worktree", "copy", "not there"].map((n) => isGitCheckout(join(dir, n))), [true, true, false, false]);
    assert.equal(isGitCheckout(REPO), false);
    rmSync(dir, { recursive: true, force: true });
  });
  it("is unknown, and git is not asked, where the folder has no .git of its own, as the app's copy of the code has none", () => {
    const asked = [];
    const spawn = (...a) => (asked.push(a), { status: 0, stdout: "abc1234\n" });
    // A made-up app's copy, never the real /Applications one: on a Mac with BRIMM Video Studio installed, buildOf reads its build.json.
    const copy = join(mkdtempSync(join(tmpdir(), "brimm-filing-")), "BRIMM Video Studio.app", "Contents", "Resources", "studio");
    assert.equal(commitOf(copy, { spawn, exists: () => false }), "unknown");
    assert.equal(commitOf(REPO, { spawn }), "unknown");
    assert.deepEqual(asked, []);
  });
  it("is unknown, and git is not asked, for a checkout that is not a folder's name, as an episode with none", () => {
    const spawn = () => assert.fail("git was asked");
    for (const none of [undefined, null, ""]) {
      assert.equal(isGitCheckout(none, { exists: () => true }), false);
      assert.equal(commitOf(none, { spawn, exists: () => true }), "unknown");
    }
  });
  it("is unknown when git fails", () => {
    assert.equal(commitOf("/checkout", { spawn: () => ({ status: 128, stdout: "abc1234\n" }), exists: () => true }), "unknown");
  });
  it("is asked of git as before where there is one", () => {
    const asked = [];
    const spawn = (...a) => (asked.push(a), { status: 0, stdout: "abc1234\n" });
    assert.equal(commitOf("/checkout", { spawn, exists: (p) => p === "/checkout/.git" }), "abc1234");
    assert.deepEqual(asked, [["git", ["-C", "/checkout", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }]]);
    assert.equal(commitOf("/checkout", { spawn: () => ({ status: 0, stdout: "not a commit\n" }), exists: () => true }), "unknown");
  });
  it("is, for the checkout this code is in, the folder above tool/: no setting names it", () => {
    assert.equal(thisCheckout(), OWN_CHECKOUT);
  });
  it("is, for the checkout this code is in, the commit git says there", { skip: WITHOUT_COMMIT }, () => {
    assert.equal(commitOf(thisCheckout()), OWN_COMMIT);
  });
});

describe("the wait for late checks", () => {
  it("checks each pending late check once in a run, so one that cannot be put away never holds the run", async () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    const home = join(dir, "home");
    const root = join(dir, "BRIMM Video");
    const drop = join(root, "Unedited Video", "Mac Studio");
    mkdirSync(drop, { recursive: true });
    const pending = join(home, "Library", "Application Support", "BRIMM Video", "pending");
    mkdirSync(pending, { recursive: true });
    // A late check that is due, of a file that is whole, whose pending file cannot be taken away: its folder is read-only.
    const to = join(dir, "whole.txt");
    writeFileSync(to, "whole");
    writeFileSync(join(pending, "e-20261013-000001.json"), JSON.stringify({ version: 1, id: "e-20261013-000001", name: "x", folder: dir, video: "x.mov", bytes: 5, seconds: 1, drop: join(drop, "x.mov"), work: join(dir, "work"), entries: [{ from: to, to, bytes: 5 }], lastCopy: 0, root, machine: "Mac Studio", planTxt: "x.cut-plan.txt" }));
    chmodSync(pending, 0o555);
    let waits = 0;
    const deps = { episode: { root, machine: "Mac Studio", home }, clock: () => 10 ** 13, wait: async () => { waits += 1; }, keepAwake: () => {}, log: () => {} };
    const results = await importEpisodes(drop, deps, async () => assert.fail("nothing is waiting"));
    chmodSync(pending, 0o755);
    assert.deepEqual([results, waits], [[], 0]);
    rmSync(dir, { recursive: true, force: true });
  });

  /** A test's own BRIMM Video and home, with this Mac's drop folder holding `names`, each of the bytes "the bytes of <name>". */
  function world(names) {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    const home = join(dir, "home");
    const root = join(dir, "BRIMM Video");
    const folder = join(root, "Unedited Video", "Mac Studio");
    mkdirSync(folder, { recursive: true });
    for (const name of names) writeFileSync(join(folder, name), `the bytes of ${name}`);
    const statuses = () => readStatusesIn([importingFolder(root)]).map(({ status }) => status);
    return { dir, home, root, folder, statuses, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  /** A late check this Mac holds of `video`, imported into its own episode, `lastCopy` milliseconds from the epoch: the pending
      check, kept on this Mac's disk, and the episode with its record. The one file the check looks at is whole in the episode,
      unless `whole` is false, and then it is not there, and nor is its work copy. Gives back the pending, as it was written. */
  function holdCheck(w, video, lastCopy, { whole = true, id = `e-20261027-${video.slice(0, 1).toLowerCase()}00001` } = {}) {
    const folder = join(w.root, "Episodes", `2026-10-27 ${video} (Mac Studio)`);
    mkdirSync(join(folder, "record"), { recursive: true });
    const bytes = Buffer.byteLength(`the bytes of ${video}`);
    const record = { ...newEpisode({ id, machine: "Mac Studio", at: "2026-10-27T09:00:00-05:00", video: { file: video, bytes, seconds: 120, created: null }, kind: "episode", writer: { commit: "abc1234", on: "Mac Studio" } }), rev: 1 };
    writeFileSync(recordFile(folder, 1), recordText(record));
    const to = join(folder, `${video}.rough-cut.mp4`);
    if (whole) writeFileSync(to, "whole");
    const pending = { version: 1, id, name: `2026-10-27 ${video} (Mac Studio)`, folder, video, bytes, seconds: 120, drop: join(w.folder, video), work: join(w.dir, "work", id), entries: [{ from: join(w.dir, "work", id, "cut"), to, bytes: 5 }], lastCopy, root: w.root, machine: "Mac Studio", importId: "k3j9x", planTxt: `${video}.cut-plan.txt` };
    const pendings = join(w.home, "Library", "Application Support", "BRIMM Video", "pending");
    mkdirSync(pendings, { recursive: true });
    writeFileSync(join(pendings, `${id}.json`), JSON.stringify(pending));
    return { ...pending, pendingFile: join(pendings, `${id}.json`) };
  }

  it("36. says in the status of an import waiting for its late check when the check is due: lastCopy plus LATE_CHECK_MS", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const X = holdCheck(w, "X.mov", L);
    let now = L + 60 * 1000;
    const seen = [];
    // A minute into the wait, the status is read; the wait then runs on until the check is due, which makes it.
    const wait = async () => {
      seen.push(...w.statuses());
      now = dueAt(X) + 1;
    };
    await importEpisodes(w.folder, { episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => now, wait, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: () => {} }, async () => assert.fail("nothing is waiting"));
    assert.equal(seen.length, 1);
    assert.equal(seen[0].step, "Waiting for its late check");
    assert.equal(seen[0].due, L + LATE_CHECK_MS);
    assert.deepEqual([w.statuses(), existsSync(X.pendingFile)], [[], false]);
    w.done();
  });
  /** A run with one late check open, of X, and nothing in the drop folder at its start. Each wait moves the clock on a minute. At the
      first wait a second video, Y, is put in the drop folder, and from then on `updating` gives UPDATING, until `over` waits have
      passed, when it gives "" again. With `real`, no `updating` is given: the marker itself is written in the made-up Mac's home at
      the first wait, by the wall clock, which is what the watcher's own look reads, and taken away (busy.js endUpdating) when the
      update is over. Gives back the videos the run took in, whether X's check was made, what is in the drop folder at the end, how
      many waits there were, and whether the note that a run waited for the marker is there at the end. */
  async function waitingWhileUpdating(over = Infinity, { real = false } = {}) {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const X = holdCheck(w, "X.mov", L);
    let now = L + 60 * 1000;
    let waits = 0;
    const wait = async (ms) => {
      waits += 1;
      if (waits === 1) writeFileSync(join(w.folder, "Y.mov"), "the bytes of Y.mov");
      if (real && waits === 1) assert.equal(markUpdating({ home: w.home, now: Date.now() }), true);
      if (real && waits === over + 1) endUpdating({ home: w.home });
      now += ms;
    };
    const updating = () => (waits >= 1 && waits <= over ? UPDATING : "");
    const imported = [];
    const importOne = async (name) => {
      imported.push(name);
      return { ok: true, name };
    };
    const deps = { episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => now, wait, ...(real ? {} : { updating }), clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: () => {} };
    await importEpisodes(w.folder, deps, importOne);
    const seen = { imported, checked: !existsSync(X.pendingFile), drop: readdirSync(w.folder), waits, noted: existsSync(updatingWaitedFile(w.home)) };
    w.done();
    return seen;
  }
  for (const real of [false, true]) {
    const by = real ? " (by the marker in its home)" : "";
    it(`a watcher that is waiting for a late check takes no new video in${by}, and notes that it waited`, async () => {
      const seen = await waitingWhileUpdating(Infinity, { real });
      assert.deepEqual([seen.imported, seen.checked, seen.drop], [[], true, ["Y.mov"]]);
      assert.ok(seen.waits > 1, "the run waited for the check, and then ended");
      assert.equal(seen.noted, true);
    });
    it(`once the update is over it takes in what waited${by}`, async () => {
      const seen = await waitingWhileUpdating(1, { real });
      assert.deepEqual([seen.imported, seen.checked], [["Y.mov"], true]);
    });
  }
  /** A run with one late check open, of X, which keeps it waiting, and two videos, A and B, in the drop folder at its start.
      `updating` gives "" until A's import has returned, and UPDATING after it; with `back`, "" again from the first wait on. Gives
      back the videos the run took in, what is in the drop folder at the end, and whether the note that a run waited is there. */
  async function batchWhileUpdating(back) {
    const w = world(["A.mov", "B.mov"]);
    const L = Date.parse("2026-10-27T10:00:00");
    holdCheck(w, "X.mov", L);
    let now = L + 60 * 1000;
    let waits = 0;
    const wait = async (ms) => {
      waits += 1;
      now += ms;
    };
    let aDone = false;
    const updating = () => (!aDone || (back && waits >= 1) ? "" : UPDATING);
    const imported = [];
    const importOne = async (name) => {
      imported.push(name);
      if (name === "A.mov") aDone = true;
      return { ok: true, name };
    };
    const deps = { episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => now, wait, updating, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: () => {} };
    await importEpisodes(w.folder, deps, importOne);
    const seen = { imported, drop: readdirSync(w.folder).sort(), noted: existsSync(updatingWaitedFile(w.home)) };
    w.done();
    return seen;
  }
  it("a watcher that is taking in a batch takes no more of it in once an update is under way, and notes that it waited", async () => {
    const seen = await batchWhileUpdating(false);
    assert.deepEqual(seen.imported, ["A.mov"]);
    assert.ok(seen.drop.includes("B.mov"), "B is still in the drop folder");
    assert.equal(seen.noted, true);
  });
  it("once that update is over it takes in the rest of the batch", async () => {
    const seen = await batchWhileUpdating(true);
    assert.deepEqual(seen.imported, ["A.mov", "B.mov"]);
  });
  it("36. gives the status of a check that found a problem no due", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    // Its file is not in the episode and has no work copy: the check finds a problem, and says so in the status it writes.
    const X = holdCheck(w, "X.mov", L, { whole: false });
    const deps = { episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => dueAt(X) + 1, wait: async () => {}, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: () => {} };
    await importEpisodes(w.folder, deps, async () => assert.fail("nothing is waiting"));
    const [status, ...others] = w.statuses();
    assert.equal(others.length, 0);
    assert.equal(status.step, "Late check");
    assert.match(status.problem, /is not whole/);
    assert.equal("due" in status, false);
    w.done();
  });
  it("37. makes a late check that has come due at the per-minute timer while another video imports, and then passes over the drop file the check took out", async () => {
    // B is imported first, and takes a long time. X is a video this Mac imported before: its check is pending, and its drop file
    // is still in the folder, so its episode holds it. The check comes due while B imports.
    const w = world(["B.mov", "X.mov"]);
    const L = Date.parse("2026-10-27T10:00:00");
    const X = holdCheck(w, "X.mov", L);
    writeStatusIn(importingFolder(w.root), { version: 1, machine: "Mac Studio", pid: process.pid, import: "k3j9x", video: "X.mov", bytes: X.bytes, seconds: 120, step: "Waiting for its late check", at: new Date().toISOString(), due: dueAt(X) }, (to, text) => writeFileSync(to, text));
    let now = L + 60 * 1000;
    let tick = null;
    const imported = [];
    let during = null;
    const importOne = async (name) => {
      imported.push(name);
      if (name === "B.mov") {
        // A long import: the timer fires once X's check is due, and goes on before B's import ends.
        now = dueAt(X) + 1000;
        tick();
        await Promise.resolve();
        during = { status: w.statuses().filter((s) => s.video === "X.mov").length, dropFile: existsSync(join(w.folder, "X.mov")), pending: existsSync(X.pendingFile) };
      }
      return { ok: true, name };
    };
    const deps = { episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => now, wait: async () => {}, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: () => {}, every: (fn) => { tick = fn; return 1; }, cancel: () => {} };
    const results = await importEpisodes(w.folder, deps, importOne);
    assert.deepEqual(during, { status: 0, dropFile: false, pending: false });
    assert.deepEqual(imported, ["B.mov"]);
    assert.deepEqual(results, [{ ok: true, name: "B.mov" }]);
    assert.deepEqual([w.statuses(), readdirSync(w.folder)], [[], ["B.mov"]]);
    w.done();
  });
  it("37. logs a late check that cannot be made at the per-minute timer, and throws nothing, so the import of the other video goes on", async () => {
    const w = world(["B.mov"]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { pendingFile, ...pending } = holdCheck(w, "X.mov", L);
    // A folder that cannot be searched is where one of X's episode's files should be, so that looking at the file throws
    // (EACCES), and does not say that the file is not there.
    const locked = join(w.dir, "locked");
    mkdirSync(locked);
    writeFileSync(pendingFile, JSON.stringify({ ...pending, entries: [{ ...pending.entries[0], to: join(locked, "X.mov.rough-cut.mp4") }] }));
    chmodSync(locked, 0o000);
    try {
      let now = L + 60 * 1000;
      let tick = null;
      const imported = [];
      const logs = [];
      let ticked = null;
      const importOne = async (name) => {
        imported.push(name);
        // A long import: the timer fires once X's check is due. An uncaught throw in a timer would end the whole import process.
        now = dueAt(pending) + 1000;
        assert.doesNotThrow(() => tick());
        ticked = { pending: existsSync(pendingFile), dropFile: existsSync(join(w.folder, "X.mov")) };
        await Promise.resolve();
        return { ok: true, name };
      };
      const deps = { episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => now, wait: async () => {}, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: (line) => logs.push(line), every: (fn) => { tick = fn; return 1; }, cancel: () => {} };
      const results = await importEpisodes(w.folder, deps, importOne);
      assert.deepEqual(imported, ["B.mov"]);
      assert.deepEqual(results, [{ ok: true, name: "B.mov" }]);
      // finishDue's own guard (A2) now catches it, by the pending's label ("A video" when it has none), in the words a kind's check uses.
      assert.deepEqual(logs.filter((line) => line.includes("could not be made")), ["A video: its check could not be made (EACCES). The next run makes it again."]);
      // Nothing of X's was put away, so that the next run's look makes its check again.
      assert.deepEqual(ticked, { pending: true, dropFile: false });
      assert.equal(existsSync(pendingFile), true);
    } finally {
      chmodSync(locked, 0o700);
      w.done();
    }
  });

  // --- plan R1c: a reading that puts its files in takes them out of the late check, under a lock the check also takes ---
  const mine = (pid) => pid === process.pid;
  /** X's late check with two files the reading may have replaced: A, in the episode at the reading's size (a longer text), and B,
      which is not there, each with its work copy as the import made it. The record in force lists A at `listedA` bytes. */
  function readingWorld(w, L, { listedA, mark = null }) {
    // An id a record can have (hex), as the record in force must read for the check to be settled by it.
    const X = holdCheck(w, "X.mov", L, { id: "e-20261027-ab0001" });
    const work = join(w.dir, "work", X.id);
    mkdirSync(work, { recursive: true });
    const A =join(X.folder, "X.mov.cut-plan.json");
    const B = join(X.folder, "X.mov.srt");
    writeFileSync(join(work, "A"), "import A!");
    writeFileSync(join(work, "B"), "import B!");
    writeFileSync(A, "the reading's A, longer");
    const files = listedA === undefined ? {} : { "X.mov.cut-plan.json": listedA };
    const record = { ...newEpisode({ id: X.id, machine: "Mac Studio", at: "2026-10-27T09:00:00-05:00", video: { file: "X.mov", bytes: X.bytes, seconds: 120, created: null }, kind: "episode", writer: { commit: "abc1234", on: "Mac Studio" }, files }), rev: 1 };
    writeFileSync(recordFile(X.folder, 1), recordText(record));
    const entries = [{ from: join(work, "A"), to: A, bytes: 9 }, { from: join(work, "B"), to: B, bytes: 9 }];
    const pending = { ...X, entries, ...(mark ? { reading: { pid: 999999, at: L, to: [A] } } : {}) };
    delete pending.pendingFile;
    writeFileSync(X.pendingFile, JSON.stringify(pending));
    return { X, A, B, pending };
  }
  const deadLock = (w, X) => {
    mkdirSync(episodeWork(w.home, X.name), { recursive: true });
    writeFileSync(lateCheckLockOf(w.home, X.name), JSON.stringify({ pid: 999999, command: "read", nonce: "dead" }));
  };
  const runs = (w, now, over = {}) => ({ episode: { root: w.root, machine: "Mac Studio", home: w.home }, clock: () => now, wait: async () => {}, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, keepAwake: () => {}, log: () => {}, alive: mine, ...over });

  it("10. puts off a check due while a reading holds its lock: no file is put back, it waits LOCK_AGAIN_MS between tries, and it is made once the lock is let go", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { X, A, pending } = readingWorld(w, L, { listedA: 23 });
    writeStatusIn(importingFolder(w.root), { version: 1, machine: "Mac Studio", pid: process.pid, import: "k3j9x", video: "X.mov", bytes: X.bytes, seconds: 120, step: "Waiting for its late check", at: new Date(dueAt(X)).toISOString(), due: dueAt(X) }, (to, text) => writeFileSync(to, text));
    const held = takeLateCheckLock(w.home, X.name, "read", mine);
    assert.ok(held);
    const waits = [];
    const logs = [];
    const wait = async (ms) => {
      waits.push(ms);
      if (waits.length === 2) {
        // The reading's put is done: what end({ put: true }) does.
        writeFileSync(X.pendingFile, JSON.stringify({ ...pending, entries: pending.entries.slice(1) }));
        releaseLateCheckLock(held);
      }
    };
    await importEpisodes(w.folder, runs(w, dueAt(X) + 1, { wait, log: (line) => logs.push(line) }), async () => assert.fail("nothing is waiting"));
    assert.equal(readFileSync(A, "utf8"), "the reading's A, longer");
    assert.deepEqual(waits, [LOCK_AGAIN_MS, LOCK_AGAIN_MS]);
    assert.equal(existsSync(join(X.folder, "X.mov.srt")), true, "the import's other file is checked, and put in again");
    assert.deepEqual([w.statuses(), existsSync(X.pendingFile)], [[], false]);
    assert.equal(logs.filter((line) => line.includes("its late check waits a moment")).length, 1);
    w.done();
  });
  it("11. settles a mark left by a reading that stopped after its record was written by the record: the reading's file is left, and the rest is checked", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { X, A, B } = readingWorld(w, L, { listedA: 23, mark: true });
    deadLock(w, X);
    const logs = [];
    await importEpisodes(w.folder, runs(w, dueAt(X) + 1, { log: (line) => logs.push(line) }), async () => assert.fail("nothing is waiting"));
    assert.equal(readFileSync(A, "utf8"), "the reading's A, longer");
    assert.equal(readFileSync(B, "utf8"), "import B!");
    assert.equal(existsSync(X.pendingFile), false);
    assert.equal(existsSync(lateCheckLockOf(w.home, X.name)), false);
    assert.deepEqual(logs.filter((line) => line.includes("a reading stopped")), ["X.mov: a reading stopped while it put its files in. Its late check leaves out 1 file the record says is the reading's."]);
    w.done();
  });
  it("12. keeps every entry of a mark left by a reading that stopped before its record, and the import's file is put back", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { X, A } = readingWorld(w, L, { listedA: 9, mark: true });
    deadLock(w, X);
    await importEpisodes(w.folder, runs(w, dueAt(X) + 1), async () => assert.fail("nothing is waiting"));
    assert.equal(readFileSync(A, "utf8"), "import A!");
    assert.equal(existsSync(X.pendingFile), false);
    w.done();
  });
  it("13. leaves a mark whose record cannot be read (a conflicted copy) for the next run: the run ends, the pending keeps its mark, and the log says so once", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { X, A } = readingWorld(w, L, { listedA: 23, mark: true });
    deadLock(w, X);
    writeFileSync(join(X.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-27).json"), "{}");
    const logs = [];
    await importEpisodes(w.folder, runs(w, dueAt(X) + 1, { log: (line) => logs.push(line) }), async () => assert.fail("nothing is waiting"));
    assert.equal(existsSync(X.pendingFile), true);
    assert.ok(JSON.parse(readFileSync(X.pendingFile, "utf8")).reading, "the mark stays");
    assert.equal(readFileSync(A, "utf8"), "the reading's A, longer");
    assert.equal(existsSync(lateCheckLockOf(w.home, X.name)), false);
    assert.deepEqual(logs.filter((line) => line.includes("cannot be read now")), ["X.mov: its late check waits for the next run: a reading stopped while it put its files in, and the episode's record cannot be read now."]);
    w.done();
  });
  it("15. while a check is put off for a long hold, keeps looking in the drop folder and rewriting the waiting status each LOOK_AGAIN_MS of the clock", async () => {
    const w = world([]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { X } = readingWorld(w, L, { listedA: 23 });
    writeStatusIn(importingFolder(w.root), { version: 1, machine: "Mac Studio", pid: process.pid, import: "k3j9x", video: "X.mov", bytes: X.bytes, seconds: 120, step: "Waiting for its late check", at: new Date().toISOString(), due: dueAt(X) }, (to, text) => writeFileSync(to, text));
    const held = takeLateCheckLock(w.home, X.name, "read", mine);
    assert.ok(held);
    let now = dueAt(X) + 1;
    let waits = 0;
    const imported = [];
    const numbers = [];
    const wait = async (ms) => {
      waits += 1;
      now += ms;
      numbers.push(readStatusesIn([importingFolder(w.root)]).find(({ status }) => status && status.video === "X.mov")?.n);
      // A video is dropped at the first wait; the hold lasts 90 waits (15 minutes) of LOCK_AGAIN_MS.
      if (waits === 1) writeFileSync(join(w.folder, "B.mov"), "the bytes of B.mov");
      if (waits === 90) releaseLateCheckLock(held);
    };
    await importEpisodes(w.folder, runs(w, 0, { clock: () => now, wait }), async (name) => {
      imported.push([name, waits]);
      return { ok: true, name };
    });
    assert.ok(imported.length === 1 && imported[0][1] <= 8, `B.mov imported at wait ${imported[0] && imported[0][1]}`);
    // The status was written again every minute or so while the check was put off (a new number each time), so it never went stale.
    assert.ok(new Set(numbers.filter((n) => n !== undefined)).size >= 10, `status numbers: ${[...new Set(numbers)].join(",")}`);
    w.done();
  });
  it("14. puts off, at the per-minute timer, a check whose lock a reading holds, and throws nothing", async () => {
    const w = world(["B.mov"]);
    const L = Date.parse("2026-10-27T10:00:00");
    const { X, A } = readingWorld(w, L, { listedA: 23 });
    assert.ok(takeLateCheckLock(w.home, X.name, "read", mine));
    let now = L + 60 * 1000;
    let tick = null;
    const importOne = async (name) => {
      now = dueAt(X) + 1000;
      assert.doesNotThrow(() => tick());
      assert.equal(existsSync(X.pendingFile), true);
      assert.equal(readFileSync(A, "utf8"), "the reading's A, longer");
      return { ok: true, name };
    };
    // The lock is let go when the run first waits, and the check is made then.
    const deps = runs(w, 0, { clock: () => now, every: (fn) => { tick = fn; return 1; }, cancel: () => {}, wait: async () => rmSync(lateCheckLockOf(w.home, X.name)) });
    await importEpisodes(w.folder, deps, importOne);
    assert.equal(existsSync(X.pendingFile), false);
    w.done();
  });
});

describe("what the lead's review of PR 11 found in the runs' own folders", () => {
  it("4. takes away the folders of runs that stopped, and keeps those of a live run and those a late check still needs", () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    const home = join(dir, "home");
    const runs = join(home, "BRIMM Video Work", ".runs");
    for (const name of ["99999999-1", "99999998-2", `${process.pid}-3`, "push-99999997-4", "notes"]) mkdirSync(join(runs, name), { recursive: true });
    const pending = { version: 1, id: "e-20261013-000001", work: join(runs, "99999998-2"), entries: [], lastCopy: 0 };
    const pendings = join(home, "Library", "Application Support", "BRIMM Video", "pending");
    mkdirSync(pendings, { recursive: true });
    writeFileSync(join(pendings, "e-20261013-000001.json"), JSON.stringify(pending));
    clearRuns(home, (pid) => pid === process.pid);
    assert.deepEqual(readdirSync(runs).sort(), [`${process.pid}-3`, "99999998-2", "notes"].sort());
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("Zoom's files in a light drop folder, held until phase Z", () => {
  const HELD = "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer.";
  it("exports the Zoom rule and its words", () => {
    assert.equal(holdsZoom("GMT20261212-101500_Recording.mp4"), true);
    assert.equal(holdsZoom("Talk.mov"), false);
    assert.equal(ZOOM_HELD, HELD);
  });
  /** A recording and the separate sound and picture of a meeting, as Zoom names them. */
  const ZOOM = ["GMT20261013-142933_Recording_gvo_1280x720.mp4", "audio1449382767.m4a", "video1449382767.mp4"];
  const bytesOf = (name) => Buffer.byteLength(`the bytes of ${name}`);
  /** A test's own BRIMM Video, with this Mac's drop folder holding `names`, and one run of the import of it: `run()`. The
      import "imports" each video it takes by noting its name in `imported`, and leaves it where it is. */
  function drop(names) {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    const home = join(dir, "home");
    const root = join(dir, "BRIMM Video");
    const folder = join(root, "Unedited Video", "Mac Studio");
    mkdirSync(folder, { recursive: true });
    for (const name of names) writeFileSync(join(folder, name), `the bytes of ${name}`);
    const logs = [];
    const imported = [];
    const deps = { episode: { root, machine: "Mac Studio", home }, clock: () => Date.parse("2026-10-23T10:00:00"), wait: async () => {}, keepAwake: () => {}, log: (line) => logs.push(line), clone: (from, to) => copyFileSync(from, to), sameDisk: () => true };
    const run = () => importEpisodes(folder, deps, async (name) => {
      imported.push(name);
      return { ok: true, name };
    });
    const statuses = () => readStatusesIn([importingFolder(root)]).map((s) => s.status);
    return { dir, home, root, folder, logs, imported, deps, run, statuses, done: () => rmSync(dir, { recursive: true, force: true }) };
  }

  it("are not imported: each stays where it is, its status says why, and the log says so once however often the folder is looked at", async () => {
    const t = drop([...ZOOM, "Talk.mov"]);
    const results = await t.run();
    assert.deepEqual(t.imported, ["Talk.mov"]);
    assert.deepEqual(results.filter((r) => r.held).map((r) => [r.ok, r.name, r.held]).sort(), ZOOM.map((name) => [true, name, HELD]).sort());
    assert.deepEqual(readdirSync(t.folder).sort(), [...ZOOM, "Talk.mov"].sort());
    const held = t.statuses().filter((s) => ZOOM.includes(s.video)).sort((a, b) => a.video.localeCompare(b.video));
    assert.equal(held.length, 3);
    for (const { at, ...status } of held) {
      // Its label is its Zoom time alone, the part of its name Zoom's own names match (final fix 19).
      assert.deepEqual(status, { version: 1, machine: "Mac Studio", pid: process.pid, video: status.video, bytes: bytesOf(status.video), seconds: null, step: "Held", held: HELD, label: zoomTimeOf(status.video) });
      assert.ok(Number.isFinite(Date.parse(at)), at);
    }
    for (const name of ZOOM) assert.equal(t.logs.filter((line) => line === `${zoomTimeOf(name)}: ${HELD}`).length, 1, t.logs.join("\n"));
    t.done();
  });
  it("36. are held by a status that carries no due, which only a status waiting for a late check does", async () => {
    const t = drop([ZOOM[0]]);
    await t.run();
    const [status, ...others] = t.statuses();
    assert.equal(others.length, 0);
    assert.deepEqual([status.step, "due" in status], ["Held", false]);
    t.done();
  });
  it("name a Zoom download renamed with a client's words after Zoom's own name by its Zoom time alone, in the log and the status (final fix 19)", async () => {
    const RENAMED = "GMT20261020-150000_Recording_Jane Doe coaching.mp4";
    const t = drop([RENAMED]);
    await t.run();
    assert.equal(zoomTimeOf(RENAMED), "GMT20261020-150000_Recording");
    assert.deepEqual(t.imported, []);
    assert.deepEqual(t.statuses().map((s) => [s.video, s.label, s.held]), [[RENAMED, "GMT20261020-150000_Recording", HELD]]);
    assert.ok(t.logs.includes(`GMT20261020-150000_Recording: ${HELD}`), t.logs.join("\n"));
    assert.doesNotMatch(t.logs.join("\n"), /jane|coaching/i);
    // It leaves the folder: the status goes, and the log names it so too.
    rmSync(join(t.folder, RENAMED));
    await t.run();
    assert.deepEqual(t.statuses(), []);
    assert.doesNotMatch(t.logs.join("\n"), /jane|coaching/i);
    t.done();
  });
  it("are held by the status for the next run too, which says so again", async () => {
    const t = drop([ZOOM[0]]);
    await t.run();
    t.logs.length = 0;
    await t.run();
    assert.deepEqual(t.imported, []);
    assert.deepEqual(t.logs.filter((line) => line.startsWith(`${zoomTimeOf(ZOOM[0])}:`)), [`${zoomTimeOf(ZOOM[0])}: ${HELD}`]);
    assert.equal(t.statuses().length, 1);
    t.done();
  });
  it("are the only files held: any other name is imported, even one that holds a Zoom name", async () => {
    const names = ["Talk.mov", "My GMT20261013-142933_Recording.mp4", "audio12.m4a", "video1449382767.mov"];
    const t = drop(names);
    await t.run();
    assert.deepEqual(t.imported.sort(), [...names].sort());
    assert.deepEqual(t.statuses(), []);
    t.done();
  });
  it("lose their status when the file leaves the folder or is another file", async () => {
    const t = drop([ZOOM[0]]);
    await t.run();
    assert.equal(t.statuses().length, 1);
    // The file is put in BRIMM VIDEO Transfer: nothing says it is held any more.
    rmSync(join(t.folder, ZOOM[0]));
    await t.run();
    assert.deepEqual(t.statuses(), []);
    // A recording of that name put in the folder is held, by its own status.
    writeFileSync(join(t.folder, ZOOM[0]), "another recording");
    await t.run();
    assert.deepEqual(t.statuses().map((s) => s.bytes), [17]);
    // Another file of that name, of another size, is held by its own status and not by the old one.
    writeFileSync(join(t.folder, ZOOM[0]), "a third recording, a longer one");
    t.logs.length = 0;
    await t.run();
    assert.deepEqual(t.statuses().map((s) => s.bytes), [31]);
    assert.ok(t.logs.includes(`${zoomTimeOf(ZOOM[0])}: ${HELD}`), t.logs.join("\n"));
    t.done();
  });
  it("keep their status through the next run of this Mac, which is no crash's to take away", async () => {
    const t = drop([ZOOM[0]]);
    await t.run();
    // The run that wrote it is gone, and the status is old: a crash's status goes then, but not a hold's.
    const cleared = clearCrashes({ statusFolders: [importingFolder(t.root)], machine: "Mac Studio", now: Date.parse("2026-10-23T12:00:00"), alive: () => false, pid: 1 });
    assert.deepEqual([cleared, t.statuses().map((s) => s.held)], [[], [HELD]]);
    t.done();
  });
  it("are said to be held, by the status, to whoever asks why the video is not imported, whichever Mac wrote it", async () => {
    const t = drop([ZOOM[0]]);
    await t.run();
    assert.equal(heldBy({ root: t.root, video: ZOOM[0], bytes: bytesOf(ZOOM[0]) }), HELD);
    // Another recording of that name, of another size, is not held by it, and nor is another video.
    assert.equal(heldBy({ root: t.root, video: ZOOM[0], bytes: 1 }), "");
    assert.equal(heldBy({ root: t.root, video: "Talk.mov", bytes: bytesOf(ZOOM[0]) }), "");
    // The other Mac's status is there for this Mac to read, as it is for the person asking on either.
    writeStatusIn(importingFolder(t.root), { version: 1, machine: "Sallie's laptop", pid: 1, video: ZOOM[1], bytes: 7, seconds: null, step: "Held", at: "2026-10-23T10:00:00-04:00", held: HELD }, (to, text) => writeFileSync(to, text));
    assert.equal(heldBy({ root: t.root, video: ZOOM[1], bytes: 7 }), HELD);
    t.done();
  });
});

describe("heldBy, for a video whose episode has a conflicted copy of its record", () => {
  it("finds the episode past the copy, so the import holds the video, and names a session with no label by its short id once", () => {
    // Before, readEpisode stopped at the copy, nothing held the video, and the import would have imported it again.
    const root = join(mkdtempSync(join(tmpdir(), "brimm-held-")), "BRIMM Video");
    const folder = join(root, "Episodes", "2026-10-22 Coaching call Jane Doe (Mac Studio)");
    mkdirSync(join(folder, "record"), { recursive: true });
    const at = "2026-10-22T10:00:00-04:00";
    const record = {
      ...newEpisode({ id: "e-20261022-3fa9c1", machine: "Mac Studio", at, video: { file: "Coaching call Jane Doe.mp4", bytes: 5, seconds: 120, created: null }, kind: "episode", writer: { commit: "abc1234", on: "Mac Studio" } }),
      rev: 1, version: 3, kind: "session",
      answer: { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at, private: "yes" },
      session: { marked: at, on: "Mac Studio", teachings: null, cleared: null }
    };
    writeFileSync(recordFile(folder, 1), recordText(record));
    writeFileSync(join(folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-22).json"), recordText(record));
    assert.equal(heldBy({ root, video: "Coaching call Jane Doe.mp4", bytes: 5 }), "already imported as a client or group session (3fa9c1). It stays in the drop folder until Dropbox's check of its copies passes, or for a person to delete.");
    rmSync(dirname(root), { recursive: true, force: true });
  });
});

describe("heldBy, for a video marked to be added anyway (L2, spec 5.9)", () => {
  const ZOOM = "GMT20261013-142933_Recording_gvo_1280x720.mp4";
  const DUPLICATE = "already imported as Video of 13 Oct, 10:00 (Mac Studio) (3fa9c1). It stays in the drop folder for you to delete.";
  /** A root whose Episodes holds Talk.mov at 5 bytes, imported on this Mac, and whose statuses `statuses` are written in Episodes/.importing. */
  function world(statuses = []) {
    const dir = mkdtempSync(join(tmpdir(), "brimm-anyway-"));
    const root = join(dir, "BRIMM Video");
    const folder = join(root, "Episodes", "2026-10-13 Talk (Mac Studio)");
    mkdirSync(join(folder, "record"), { recursive: true });
    const at = "2026-10-13T10:00:00-04:00";
    // A video not yet answered, filed on this Mac, as a local import writes it: named by its label.
    const answer = { state: "needs your answer", guess: null, seen: "", came: null, match: null };
    const record = { ...newEpisode({ id: "e-20261013-3fa9c1", machine: "Mac Studio", at, video: { file: "Talk.mov", bytes: 5, seconds: 120, created: null }, kind: null, label: "Video of 13 Oct, 10:00 (Mac Studio)", answer, writer: { commit: "abc1234", on: "Mac Studio" } }), rev: 1, version: 6, local: { on: "Mac Studio" } };
    writeFileSync(recordFile(folder, 1), recordText(record));
    for (const status of statuses) writeStatusIn(importingFolder(root), { version: 1, machine: "Mac Studio", pid: process.pid, video: "Talk.mov", bytes: 5, seconds: null, at: new Date().toISOString(), ...status }, (to, text) => {
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, text);
    });
    return { root, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  it("honours a mark over a same-name copy too, never over a failed import", () => {
    const same = world();
    assert.equal(heldBy({ root: same.root, video: "Talk.mov", bytes: 5 }), DUPLICATE);
    assert.equal(heldBy({ root: same.root, video: "Talk.mov", bytes: 5, anyway: true }), "");
    same.done();
    // A copy held by the import as a duplicate is let go by the mark, and held without it.
    const duplicate = world([{ step: "Held", held: DUPLICATE, label: "Video of 13 Oct, 10:00 (Mac Studio) (2)", duplicate: true }]);
    assert.equal(heldBy({ root: duplicate.root, video: "Talk.mov", bytes: 5 }), DUPLICATE);
    assert.equal(heldBy({ root: duplicate.root, video: "Talk.mov", bytes: 5, anyway: true }), "");
    duplicate.done();
    // A failed import, a problem, an import running and a Zoom hold still hold the video, mark or no mark.
    for (const [status, says] of [
      [{ step: "Reading the sound", failed: "the transcriber stopped" }, /^its import failed on Mac Studio: the transcriber stopped\. /],
      [{ step: "Late check", problem: "a copy is not the same" }, /^copied in, but Dropbox found a problem/],
      [{ step: "Reading the sound" }, /^it is being imported on Mac Studio\.$/],
      [{ step: "Held", held: ZOOM_HELD, label: "GMT20261013-142933_Recording" }, new RegExp(`^${ZOOM_HELD.replace(/\./g, "\\.")}$`)]
    ]) {
      const t = world([status]);
      assert.match(heldBy({ root: t.root, video: "Talk.mov", bytes: 5, anyway: true }), says);
      t.done();
    }
  });
});

describe("which commit a record names when the episode's checkout is made up", () => {
  it("is this checkout's commit, or the one given, never that of the path the episode names", () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-"));
    try {
      // The made-up checkout is an installed Mac's, so commitOf of it would say abcdef0.
      const made = join(dir, "made up");
      mkdirSync(made);
      writeFileSync(join(made, "build.json"), JSON.stringify({ version: "1.4.2", build: 142, commit: "abcdef0".padEnd(40, "1"), short: "abcdef0", feed: "https://updates.example.invalid/a.xml" }));
      const root = join(dir, "root");
      const home = join(dir, "home");
      const work = join(dir, "work");
      const drop = join(dir, "drop");
      for (const d of [root, home, work, drop]) mkdirSync(d, { recursive: true });
      const file = join(drop, "Talk.mov");
      writeFileSync(file, "a talk");
      const facts = { duration: 60, width: 1920, height: 1080, fps: "30/1", sound: true };
      const wrote = (extra) => {
        const filed = fileEpisode({ file, made: [], at: (to) => to, facts, printed: "", kind: "episode", read: null, reels: [], work, dropFile: file, fingerprint: "" }, { episode: { root, machine: "Mac Studio", checkout: made, home }, clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, log: () => {}, ...extra });
        return filed.record.writer.commit;
      };
      assert.equal(wrote({ commit: "c709b57" }), "c709b57");
      rmSync(root, { recursive: true, force: true });
      mkdirSync(root);
      const own = wrote({});
      assert.notEqual(own, "abcdef0");
      assert.match(own, /^[0-9a-f]{7,40}$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the filing on a Mac with a drop folder of its own, when BRIMM Video's folder is gone", () => {
  /** A Mac with a drop folder of its own, in a folder of the test's own: BRIMM Video's folder there with no Episodes in it, the home
      folder, the run's folder and the drop folder with a video in it. `file()` files the video as the import does. */
  function setup() {
    const dir = mkdtempSync(join(tmpdir(), "brimm-filing-gone-"));
    const root = join(dir, "BRIMM Video");
    const home = join(dir, "home");
    const work = join(dir, "work");
    const drop = join(dir, "drop");
    for (const d of [root, home, work, drop]) mkdirSync(d, { recursive: true });
    const video = join(drop, "Talk.mov");
    writeFileSync(video, "a talk");
    const facts = { duration: 60, width: 1920, height: 1080, fps: "30/1", sound: true };
    const file = () => fileEpisode({ file: video, made: [], at: (to) => to, facts, printed: "", kind: "episode", read: null, reels: [], work, dropFile: fileId(video), label: "Video of 14 Oct, 10:00 (Mac Studio)", fingerprint: "" }, { episode: { root, machine: "Mac Studio", checkout: "/checkout", home, local: true }, commit: "abc1234", clone: (from, to) => copyFileSync(from, to), sameDisk: () => true, today: () => "2026-10-14", log: () => {} });
    return { dir, root, home, drop, video, file, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  it("never makes BRIMM Video's folder: it stops with ROOT_GONE, and the video stays in the drop folder, with nothing made of it", () => {
    const t = setup();
    rmSync(t.root, { recursive: true, force: true });
    assert.throws(() => t.file(), (e) => e.code === "ROOT_GONE");
    assert.equal(existsSync(t.root), false, "no BRIMM Video folder is made where Dropbox's was");
    assert.deepEqual(readdirSync(t.drop), ["Talk.mov"]);
    assert.equal(existsSync(episodeWork(t.home, "2026-10-14 Talk (Mac Studio)")), false);
    t.done();
  });
  it("makes no late check of a Mac whose drop folder is in Dropbox while the folder is gone, and so never makes it again: the check waits", () => {
    const t = setup();
    const folder = join(t.root, "Episodes", "2026-10-14 Talk (Mac Studio)");
    const copy = join(t.dir, "work", "made", "Talk.srt");
    mkdirSync(dirname(copy), { recursive: true });
    writeFileSync(copy, "the captions");
    const pending = { version: 1, id: "e-20261014-3fa9c1", name: basename(folder), folder, video: "Talk.mov", bytes: 6, seconds: 60, drop: t.video, dropFile: null, importId: "", work: join(t.dir, "work"), entries: [{ from: copy, to: join(folder, "Talk.srt"), bytes: 12 }], lastCopy: 0, root: t.root, machine: "Mac Studio", planTxt: "Talk.cut-plan.txt", label: "Video of 14 Oct, 10:00 (Mac Studio)" };
    rmSync(t.root, { recursive: true, force: true });
    const logs = [];
    const notices = [];
    const r = finishLate(pending, { episode: { root: t.root, machine: "Mac Studio", home: t.home }, log: (line) => logs.push(line), notify: (text) => notices.push(text) });
    assert.deepEqual([r.ok, r.problems, r.waits], [false, [], true]);
    assert.equal(existsSync(t.root), false, "no BRIMM Video folder is made where Dropbox's was");
    assert.deepEqual([readdirSync(t.drop), notices], [["Talk.mov"], []]);
    assert.deepEqual(logs, ["Video of 14 Oct, 10:00 (Mac Studio): its late check waits: BRIMM Video's folder is not where this Mac's settings say. It is made at a later run."]);
    t.done();
  });
  it("files as today into a BRIMM Video folder that is there with no Episodes in it yet", () => {
    const t = setup();
    const filed = t.file();
    assert.equal(filed.name, "2026-10-14 Talk (Mac Studio)");
    assert.deepEqual(readdirSync(join(t.root, "Episodes")), ["2026-10-14 Talk (Mac Studio)"]);
    assert.deepEqual(readdirSync(t.drop), []);
    t.done();
  });
});

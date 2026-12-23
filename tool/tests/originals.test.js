// The recordings moved into Original files after the hand-off (Phase 3, L6; design D6). A video kept on this Mac, handed off, owes each recording she
// dropped for it a copy in its episode's Original files/ in Dropbox; the Mac's copy is deleted only once Dropbox's check of that copy has passed and
// Dropbox says it is uploaded (a stand-in gives that flag, or, in O12, two stand-in helpers, short shell scripts in the test's own folder. No test runs swift). A session's
// recording moves as any other does (L3), and only its recording: nothing in Original files is removed because a video is a session. Every notice and log line names a
// video by its label, never by a name that may be a client's. Nothing here runs a real program, touches Dropbox or asks launchctl: each test has a root and a home of
// its own, episodes.js's clone and clock, and a kick stand-in.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync as renameSyncSafe, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { acceptRev, fileProblems, layoutOf, undone, writeEpisode, newEpisode, newPlannedEpisode, readEpisode, recordFile, recordText } from "../episode.js";
import { LATE_CHECK_MS } from "../dropbox.js";
import { FOLDER_GONE, LOCK_AGAIN_MS, WAIT_LOOK_FOR_MS, WAIT_LOOK_MS, dueAt, fileId, pendingKeyOf, readEveryPending, readPendingAt, writePending } from "../filing.js";
import { lockOf, releaseEpisodeLock, takeEpisodeLock } from "../detached.js";
import { episodeFilesFolder, episodeWork, pendingFolder, runsFolder } from "../settings.js";
import { footageCopyPaths, workCopyKey, workCopyLockOf } from "../workcopy.js";
import { planProject } from "../plan-project.js";
import { ORIGINALS_COMMAND, ORIGINALS_PROBLEM, ORIGINALS_RUNNING, UPLOAD_LOOK_MS, checkOriginal, keepOthersOnline, listsOriginal, moved, nameIn, noteUploaded, originalUploaded, originalUploading, originalsNote, oweAtImport, oweMissing, releaseOriginals, startMark, originalsOf, readOriginalsNote, releaseDue, stageOf, writeDeleted, writeUndeleted, settleDeleted } from "../originals.js";
import { linksOf } from "../finish.js";
import { posterPath } from "../posters.js";
import * as filing from "../filing.js";
import { logTo } from "../filing.js";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { giveWord, otherMac, setup, takeWord } from "./episodes.js";
import { ORIGINALS_WAIT, readAccess, writeAccess } from "../access.js";
import { wordFile } from "../dropbox-word.js";
import { episodesFolder } from "../settings.js";
import { agentRun, finalPending, finishRun, localExported, makeLocal } from "./local-world.js";
import { finishedWorld } from "./reels-world.js";
import { on, seeing } from "./checking-world.js";
import { READ as READING, guideWorld } from "./guide-world.js";
import { exportOf, whisper } from "./exports-world.js";
import { STAMP, deleted } from "./deleted-world.js";
import { deletedNote, forgetDeleted, noteDeleted, readDeletedNote } from "../deleted-note.js";
import { WORDS } from "../library.js";

const STUDIO = "Mac Studio";
const MACBOOK = "Jason's MacBook";
export const ID = "e-20261014-3fa9c1";
export const FOLDER = "2026-10-14 Pricing talk (Mac Studio)";
const WRITER = { commit: "c709b57", on: STUDIO };
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: STUDIO, at: "2026-10-14T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-14T08:05:00-05:00", on: STUDIO, account: "a", outcome: "read" });
const OFFERS = { spellings: [], answered: { reading: "2026-10-14T08:05:00-05:00", at: "2026-10-14T08:06:00-05:00", on: STUDIO, applied: [], left: [] } };
const OWN = (stem) => ({
  [`${stem}.mov`]: "the recording",
  [`${stem}.transcript.txt`]: "[0:00] words\n",
  [`${stem}.words.json`]: JSON.stringify({ video: `${stem}.mov`, duration: 42, words: [] }),
  [`${stem}.cut-plan.json`]: JSON.stringify({ version: 1, video: `${stem}.mov` })
});
const FINISHED = (stem) => ({ revision: 1, at: "2026-10-14T13:00:00-05:00", on: STUDIO, handoff: `final/${stem}.brimm-ops.json`, parts: {} });
/** A moment L3 reached this Mac (its note's `from`): after local()'s import, before its hand-off. */
const BEFORE_HANDOFF = Date.parse("2026-10-14T12:00:00-05:00");

/** The world of one test: episodes.js' root, home, clock and clone stand-in, on the Mac Studio. */
export function world() {
  const t = setup({ machine: STUDIO });
  t.logFile = join(t.home, "Library", "Logs", "brimm-video.log");
  t.fileLog = () => (existsSync(t.logFile) ? readFileSync(t.logFile, "utf8").split("\n").filter(Boolean) : []);
  // The clock of the checks: it moves only when a test says.
  let at = t.now();
  t.now = () => at;
  t.advance = (ms) => {
    at += ms;
  };
  t.logs = [];
  t.ctx2 = { home: t.home, root: t.root, machine: STUDIO, now: () => t.now(), agentRunning: () => false, kickstart: () => t.kicks.push("kickstart") };
  return t;
}

/** An episode kept on the Mac Studio, handed off (its record 2): its files (`own`) in its video/, listed; `record` laid over the hand-off's. */
export function local(t, { id = ID, name = FOLDER, stem = "Pricing talk", record = {}, own = OWN(stem), on = STUDIO, handoff = true } = {}) {
  const folder = join(t.root, "Episodes", name);
  const video = episodeFilesFolder(t.home, name);
  mkdirSync(join(folder, "record"), { recursive: true });
  const sizes = {};
  for (const [rel, text] of Object.entries(own)) {
    mkdirSync(dirname(join(video, rel)), { recursive: true });
    writeFileSync(join(video, rel), text);
    // A time to the millisecond, which the clone stand-in keeps exactly.
    utimesSync(join(video, rel), new Date(Date.parse("2026-10-14T08:30:00-05:00")), new Date(Date.parse("2026-10-14T08:30:00-05:00")));
    sizes[rel] = Buffer.byteLength(text);
  }
  const made = newEpisode({ id, machine: STUDIO, at: "2026-10-14T09:00:00-05:00", video: { file: `${stem}.mov`, bytes: sizes[`${stem}.mov`] ?? 1, seconds: 42, created: null }, kind: null, writer: WRITER, files: sizes });
  const first = { ...made, rev: 1, ...(on ? { local: { on } } : {}) };
  writeFileSync(recordFile(folder, 1), recordText({ ...first, version: layoutOf(first) }));
  const second = { ...first, rev: 2, kind: "raw", answer: ANSWERED, reading: READ("raw"), offers: OFFERS, name: { text: "Pricing talk", placeholder: false }, label: "Video of 14 Oct, 09:00 (Mac Studio)", ...(handoff ? { finished: FINISHED(stem) } : {}), ...record };
  writeFileSync(recordFile(folder, 2), recordText({ ...second, version: layoutOf(second) }));
  return { id, name, folder, video, stem, file: `${stem}.mov`, record: readEpisode(folder).record };
}
export const reread = (found) => readEpisode(found.folder).record;

const SESSION_ID = "e-20261014-bbbbbb";
const SESSION_FOLDER = "2026-10-14 Coaching call Jane Doe (Mac Studio)";
/** A client or group session kept on the Mac Studio, its mark not cleared. */
export const session = (t) => local(t, { id: SESSION_ID, name: SESSION_FOLDER, stem: "Coaching call Jane Doe", record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 14 Oct, 11:00 (Mac Studio)", name: { text: "Session, 2026-10-14", placeholder: false }, session: { marked: "2026-10-14T08:00:00-05:00", on: STUDIO, teachings: null, cleared: null } } });

const PLAN_ID = "e-20261014-4aa9c2";
const PLAN_FOLDER = "2026-10-14 Too many SKUs (Mac Studio)";
/** A part dropped for the plan: its own episode, answered as `as`, kept on `on` (null: in Dropbox, before the switch). */
export function part(t, n, { as = "talking", client, on = STUDIO, match = null } = {}) {
  const stem = `Take ${n}`;
  const name = `2026-10-14 Drop ${n} (Mac Studio)`;
  const folder = join(t.root, "Episodes", name);
  const own = on ? episodeFilesFolder(t.home, name) : folder;
  mkdirSync(join(folder, "record"), { recursive: true });
  const files = OWN(stem);
  const sizes = {};
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(own, rel)), { recursive: true });
    writeFileSync(join(own, rel), text);
    sizes[rel] = Buffer.byteLength(text);
  }
  const partOf = as === "talking" ? { id: PLAN_ID, as, shot: null, client: false } : as === "voiceover" ? { id: PLAN_ID, as, shot: null, client: null } : { id: PLAN_ID, as, shot: 2, client: client ?? false };
  const made = newEpisode({
    id: `e-20261014-a${String(n).repeat(5)}`, machine: STUDIO, at: "2026-10-14T09:00:00-05:00", video: { file: `${stem}.mov`, bytes: sizes[`${stem}.mov`], seconds: 60, created: null }, kind: null, writer: WRITER,
    files: sizes, label: `Video of 14 Oct, 0${n}:00 (Mac Studio)`, fingerprint: `fp${n}`, answer: { state: "needs your answer", guess: "raw", seen: "wide, 1:00", came: "camera", match }
  });
  const next = { ...made, rev: 2, ...(on ? { local: { on } } : {}), answer: { ...made.answer, state: "part", by: STUDIO, on: STUDIO, at: `2026-10-14T09:3${n}:00-05:00`, private: "no" }, partOf };
  writeFileSync(recordFile(folder, 2), recordText({ ...next, version: layoutOf(next) }));
  return { id: next.id, name, folder, video: own, stem, file: `${stem}.mov`, record: readEpisode(folder).record };
}

/** A plan that made its video from `parts`, handed off; kept on the Mac Studio unless `on` is null (a plan from before the switch). */
export function planMade(t, parts, { on = STUDIO } = {}) {
  const folder = join(t.root, "Episodes", PLAN_FOLDER);
  const video = episodeFilesFolder(t.home, PLAN_FOLDER);
  mkdirSync(join(folder, "record"), { recursive: true });
  const joined = "the joined video";
  const own = on ? video : folder;
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, "Too many SKUs.mov"), joined);
  const { files: _files, ...plan } = newPlannedEpisode({ id: PLAN_ID, machine: STUDIO, at: "2026-10-14T07:00:00-05:00", title: "Too many SKUs", route: "script", voice: null, writer: WRITER });
  const planned = { ...plan.planned, set: "2026-10-14T07:10:00-05:00", shots: [{ n: 1, kind: "talking", what: "Open on the problem." }, { n: 2, kind: "b-roll", what: "Sallie at her desk." }], lines: ["Too many SKUs."], filmed: { at: "2026-10-14T10:00:00-05:00", parts: parts.map((p) => p.id) } };
  const next = {
    ...plan, rev: 1, planned, kind: "raw", video: { file: "Too many SKUs.mov", bytes: Buffer.byteLength(joined), seconds: 120, recorded: "2026-10-14", recordedFrom: "import" },
    files: { "Too many SKUs.mov": Buffer.byteLength(joined) }, answer: ANSWERED, finished: FINISHED("Too many SKUs"), ...(on ? { local: { on } } : {})
  };
  writeFileSync(recordFile(folder, 1), recordText({ ...next, version: layoutOf(next) }));
  return { id: PLAN_ID, name: PLAN_FOLDER, folder, video, file: "Too many SKUs.mov", record: readEpisode(folder).record };
}

const pendingOf = (t, id = ID) => readPendingAt(t.home, `original/${id}.json`);

describe("L6: the owe", () => {
  it("M1: a raw video kept on this Mac, imported before L3 and not moved, is owed its release at its hand-off, and the agent asked once", () => {
    const t = world();
    const found = local(t);
    assert.deepEqual(releaseOriginals(t.ctx2, found), { owed: [ID] });
    assert.deepEqual(pendingOf(t), { version: 1, kind: "original", id: ID, name: FOLDER, folder: found.folder, root: t.root, machine: STUDIO, of: { id: ID, name: FOLDER }, file: "Pricing talk.mov", owed: true, entries: [], work: null, lastCopy: t.now(), stage: "release" });
    assert.deepEqual(t.kicks, ["kickstart"]);
    t.done();
    const u = world();
    const other = local(u);
    releaseOriginals(u.ctx2, other, { ask: false });
    assert.deepEqual(u.kicks, []);
    assert.ok(pendingOf(u));
    u.done();
  });

  it("asks the agent once when a recording's upload under way is past its hour of looks, and not while it is still looked at", () => {
    // Moved by its upload, which waits for Dropbox when she hands it off: its run looks again within the hour, so the hand-off asks nothing.
    const t = world();
    const found = local(t);
    oweUpload(t, found);
    look(t, depsOf(t));
    look(t, depsOf(t, { uploaded: () => false }));
    const text = readFileSync(join(pendingFolder(t.home), "original", `${ID}.json`), "utf8");
    assert.ok(Number.isFinite(pendingOf(t).lookUntil));
    assert.deepEqual(releaseOriginals(t.ctx2, found), { owed: [] });
    assert.deepEqual(t.kicks, []);
    // Past its hour, no run looks at it until the agent next starts: the hand-off asks it once, and leaves the upload to release itself.
    t.advance(WAIT_LOOK_FOR_MS + 1);
    assert.deepEqual(releaseOriginals(t.ctx2, found), { owed: [] });
    assert.deepEqual(t.kicks, ["kickstart"]);
    assert.equal(readFileSync(join(pendingFolder(t.home), "original", `${ID}.json`), "utf8"), text);
    // Not when the caller asks for itself.
    releaseOriginals(t.ctx2, found, { ask: false });
    assert.deepEqual(t.kicks, ["kickstart"]);
    t.done();
  });

  it("M2: owing again changes nothing; a recording already moved is owed its release, and one no longer on this Mac nothing", () => {
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    const text = readFileSync(join(pendingFolder(t.home), `original/${ID}.json`), "utf8");
    t.kicks.length = 0;
    assert.deepEqual(releaseOriginals(t.ctx2, found), { owed: [] });
    assert.equal(readFileSync(join(pendingFolder(t.home), `original/${ID}.json`), "utf8"), text);
    assert.deepEqual(t.kicks, []);
    t.done();
    // Moved (it holds local.original): owed as the move left it, waiting for its check.
    const u = world();
    const a = local(u, { record: { local: { on: STUDIO, original: { file: "Pricing talk.mov", bytes: 13, mtimeMs: 1000 } } } });
    assert.deepEqual(releaseOriginals(u.ctx2, a), { owed: [ID] });
    const from = join(a.video, "Pricing talk.mov");
    const to = join(a.folder, "Original files", "Pricing talk.mov");
    assert.deepEqual(pendingOf(u), { version: 1, kind: "original", id: ID, name: FOLDER, folder: a.folder, root: u.root, machine: STUDIO, of: { id: ID, name: FOLDER }, file: "Pricing talk.mov", stage: "release", owed: false, rev: 2, entries: [{ from, to, bytes: 13 }], macCopy: { size: 13, mtimeMs: 1000 }, work: null, lastCopy: u.now() });
    assert.deepEqual(u.kicks, ["kickstart"]);
    u.done();
    // Listed in Original files without local.original: the move is owed again, and finds its copy there.
    const v = world();
    const b = local(v);
    writeFileSync(recordFile(b.folder, 3), recordText({ ...reread(b), rev: 3, files: { ...reread(b).files, "Original files/Pricing talk.mov": 13 } }));
    assert.deepEqual(releaseOriginals(v.ctx2, { ...b, record: reread(b) }), { owed: [ID] });
    assert.deepEqual([pendingOf(v).stage, pendingOf(v).owed], ["release", true]);
    v.done();
    // Moved, its Mac copy taken off already: nothing is owed.
    const w = world();
    const c = local(w, { record: { local: { on: STUDIO, original: { file: "Pricing talk.mov", bytes: 13, mtimeMs: 1000 } } } });
    rmSync(join(c.video, "Pricing talk.mov"));
    assert.deepEqual(releaseOriginals(w.ctx2, c), { owed: [] });
    assert.equal(pendingOf(w), null);
    assert.deepEqual(w.kicks, []);
    w.done();
  });

  it("M3: a video made from a plan owes each of its parts kept on this Mac, a client's included, and not its own video", () => {
    const t = world();
    const a = part(t, 1, { as: "talking" });
    const b = part(t, 2, { as: "b-roll", client: true });
    const c = part(t, 3, { as: "voiceover" });
    const away = part(t, 4, { as: "screen", on: MACBOOK });
    const dropbox = part(t, 5, { as: "b-roll", on: null });
    const plan = planMade(t, [a, b, c, away, dropbox]);
    const out = releaseOriginals(t.ctx2, plan);
    assert.deepEqual(out.owed.sort(), [a.id, b.id, c.id].sort());
    for (const one of [a, b, c]) {
      const p = pendingOf(t, one.id);
      assert.deepEqual([p.name, p.folder, p.of, p.file, p.stage, p.owed], [one.name, one.folder, { id: PLAN_ID, name: PLAN_FOLDER }, one.file, "release", true]);
    }
    assert.equal(pendingOf(t, PLAN_ID), null);
    assert.equal(pendingOf(t, away.id), null);
    assert.equal(pendingOf(t, dropbox.id), null);
    t.done();
  });

  it("M4: an old plan's part dropped after the switch is owed, and an old record owes nothing", () => {
    const t = world();
    const a = part(t, 1, { as: "talking" });
    const old = part(t, 2, { as: "b-roll", on: null });
    const plan = planMade(t, [a, old], { on: null });
    assert.deepEqual(releaseOriginals(t.ctx2, plan), { owed: [a.id] });
    t.done();
    const u = world();
    const raw = local(u, { on: null });
    assert.deepEqual(releaseOriginals(u.ctx2, raw), { owed: [] });
    assert.equal(existsSync(join(pendingFolder(u.home), "original")), false);
    assert.deepEqual(u.kicks, []);
    u.done();
  });

  it("owes a session's recording too, and only its recording", () => {
    const t = world();
    const s = session(t);
    assert.deepEqual(releaseOriginals(t.ctx2, s), { owed: [SESSION_ID] });
    const p = pendingOf(t, SESSION_ID);
    assert.deepEqual([p.owed, p.file, p.of], [true, "Coaching call Jane Doe.mov", { id: SESSION_ID, name: SESSION_FOLDER }]);
    look(t, depsOf(t), SESSION_ID);
    // In Dropbox: its record, and Original files/<its recording> alone. Its transcript, its words and its cut plan stay on this Mac.
    assert.deepEqual(readdirSync(s.folder).sort(), ["Original files", "record"]);
    assert.deepEqual(readdirSync(join(s.folder, "Original files")), ["Coaching call Jane Doe.mov"]);
    assert.deepEqual(Object.keys(reread(s).files).filter((rel) => rel.startsWith("Original files/")), ["Original files/Coaching call Jane Doe.mov"]);
    for (const rel of Object.keys(OWN("Coaching call Jane Doe"))) assert.equal(existsSync(join(s.video, rel)), true, rel);
    assert.equal(reread(s).kind, "session");
    t.done();
  });
});

/** The deps of a check: the log (and `once`, which says a line once) collect in `t.logs`; the notices in `t.notices`; the flag is a stand-in. */
export function depsOf(t, over = {}) {
  const said = new Set();
  return {
    episode: { root: t.root, machine: STUDIO, home: t.home, checkout: "/checkout" }, commit: "c709b57",
    log: (line) => t.logs.push(line), notify: (text) => t.notices.push(text), clock: () => t.now(), alive: (pid) => pid === process.pid,
    once: (line) => {
      if (said.has(line)) return;
      said.add(line);
      t.logs.push(line);
    },
    clone: t.ctx.deps.clone, sameDisk: () => true, isWhole: () => true, uploaded: (path) => (existsSync(path) ? true : null), onlineOnly: () => true, ...over
  };
}
/** The pending of a recording, read again, and checked. */
export const look = (t, deps, id = ID) => checkOriginal(readPendingAt(t.home, `original/${id}.json`), deps);
/** A recording owed and moved: the Mac's copy is cloned into Original files, listed, and the pending is waiting for its check. */
function moveIt(t, found, deps = depsOf(t)) {
  releaseOriginals(t.ctx2, found);
  look(t, deps, found.id);
  return deps;
}
const RECORDING = "the recording";
const FILE = "Pricing talk.mov";
const originalOf = (found) => join(found.folder, "Original files", found.file);
/** How every line of the move and the check names the video: by its label, with its short id (nameIn), never by its name. */
const SHOWN = "Video of 14 Oct, 09:00 (Mac Studio) (3fa9c1)";
const MOVED = `${SHOWN}: its recording is copied into Original files in Dropbox. It leaves this Mac once Dropbox has it uploaded.`;
const TAKEN = `${SHOWN}: Dropbox has its copy in Original files uploaded, so the recording is taken off this Mac.`;
const count = (t, line) => t.logs.filter((l) => l === line).length;
const textOf = (...parts) => readFileSync(join(...parts), "utf8");
const sessionRecord = (found, over = {}) => ({ ...reread(found), kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: "Session, 2026-10-14", placeholder: false }, session: { marked: "2026-10-14T08:00:00-05:00", on: STUDIO, teachings: null, cleared: null }, ...over });
const writeRecord = (found, rev, record) => writeFileSync(recordFile(found.folder, rev), recordText({ ...record, rev, version: layoutOf(record) }));

describe("L6: the move", () => {
  it("M6: the move clones the recording into Original files and lists it, and the Mac keeps its copy", () => {
    const t = world();
    const found = local(t);
    const before = reread(found);
    releaseOriginals(t.ctx2, found);
    const deps = depsOf(t);
    look(t, deps);
    const to = originalOf(found);
    assert.equal(textOf(to), RECORDING);
    assert.equal(statSync(to).mtimeMs, statSync(join(found.video, FILE)).mtimeMs);
    assert.deepEqual(t.clones.find(([, dest]) => dest === to), [join(found.video, FILE), to]);
    const now = reread(found);
    const { rev, writer, files, local: place, ...rest } = now;
    const { rev: r0, writer: w0, files: f0, local: l0, ...rest0 } = before;
    assert.deepEqual(rest, rest0);
    assert.equal(rev, before.rev + 1);
    assert.deepEqual(files, { ...before.files, "Original files/Pricing talk.mov": 13 });
    assert.deepEqual(place, { on: STUDIO, original: { file: FILE, bytes: 13, mtimeMs: statSync(join(found.video, FILE)).mtimeMs } });
    const p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.owed, p.rev, p.entries, p.macCopy, p.lastCopy], [false, before.rev + 1, [{ from: join(found.video, FILE), to, bytes: 13 }], fileId(join(found.video, FILE)), t.now()]);
    assert.deepEqual(["problem", "nextLook", "lookUntil"].map((k) => p[k]), [undefined, undefined, undefined]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    assert.equal(count(t, MOVED), 1);
    assert.deepEqual(existsSync(runsFolder(t.home)) ? readdirSync(runsFolder(t.home)).filter((n) => n.startsWith("originals-")) : [], []);
    assert.equal(existsSync(lockOf(t.home, FOLDER)), false);
    t.done();
  });

  it("M7: a run at work puts the move off", () => {
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
    assert.equal(takeEpisodeLock(lockOf(t.home, FOLDER), "read", () => true).taken, true);
    const deps = depsOf(t);
    look(t, deps);
    look(t, deps);
    assert.equal(existsSync(originalOf(found)), false);
    assert.equal(reread(found).rev, 2);
    const p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.owed, p.nextLook], [true, t.now() + LOCK_AGAIN_MS]);
    assert.equal(count(t, `${SHOWN}: its recording waits for the run at work on it to end.`), 1);
    t.done();
  });

  it("M8: a record write refused takes the clone away, and waits", () => {
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    const deps = depsOf(t, { clone: (from, to) => { if (to.endsWith("0003.json")) throw new Error("refused"); return t.ctx.deps.clone(from, to); } });
    look(t, deps);
    assert.equal(existsSync(originalOf(found)), false);
    assert.equal(reread(found).rev, 2);
    const p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.owed, Number.isFinite(p.nextLook), Number.isFinite(p.lookUntil)], [true, true, true]);
    assert.equal(t.logs.filter((l) => l.startsWith(`${SHOWN}: its copy in Original files could not be listed in its record`)).length, 1);
    assert.equal(existsSync(lockOf(t.home, FOLDER)), false);
    t.done();
  });

  it("M9: a move stopped after its clone is made again with no second clone", () => {
    const t = world();
    const found = local(t);
    mkdirSync(join(found.folder, "Original files"), { recursive: true });
    copyFileSync(join(found.video, FILE), originalOf(found));
    releaseOriginals(t.ctx2, found);
    look(t, depsOf(t));
    assert.equal(reread(found).files["Original files/Pricing talk.mov"], 13);
    assert.equal(t.clones.some(([from]) => from === join(found.video, FILE)), false);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).owed, false);
    t.done();
  });

  it("M10: another file at its name in Original files is a problem, told once", () => {
    const t = world();
    const found = local(t);
    mkdirSync(join(found.folder, "Original files"), { recursive: true });
    writeFileSync(originalOf(found), "the recordinG");
    releaseOriginals(t.ctx2, found);
    const deps = depsOf(t);
    look(t, deps);
    look(t, deps);
    assert.equal(reread(found).rev, 2);
    assert.deepEqual(t.notices, [ORIGINALS_PROBLEM(SHOWN)]);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).problem, "Original files in Dropbox holds another file of its name.");
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
  });

  it("M11: a held finish's lost record is put back first, and its number is never taken", () => {
    for (const workCopy of [true, false]) {
      const t = world();
      const found = local(t);
      const rec3 = { ...reread(found), rev: 3, finished: { ...FINISHED("Pricing talk"), revision: 2 } };
      const work = join(t.dir, "work", "final-1");
      const from = join(work, "r", "0003.json");
      if (workCopy) {
        mkdirSync(dirname(from), { recursive: true });
        writeFileSync(from, recordText(rec3));
      }
      writePending(t.home, { version: 1, kind: "final", id: ID, name: FOLDER, folder: found.folder, root: t.root, machine: STUDIO, revision: 2, rev: 3, entries: [], took: [], work, lastCopy: t.now(), copied: true, record: { from, to: recordFile(found.folder, 3), bytes: Buffer.byteLength(recordText(rec3)) } });
      releaseOriginals(t.ctx2, found);
      const deps = depsOf(t);
      look(t, deps);
      if (workCopy) {
        assert.equal(textOf(recordFile(found.folder, 3)), recordText(rec3));
        assert.equal(reread(found).rev, 4);
        assert.ok(reread(found).local.original);
        // Its line, by the label alone, is said; Dropbox's own lines, which name the file and its folder, are not.
        assert.equal(count(t, "an episode (3fa9c1): its record 0003.json was lost in Dropbox, so it is put back from its copy on this Mac."), 1, t.logs.join("\n"));
        for (const line of t.logs) assert.ok(!line.includes(FOLDER) && !line.includes("Pricing talk"), line);
      } else {
        assert.equal(reread(found).rev, 2);
        assert.equal(existsSync(originalOf(found)), false);
        assert.equal(readPendingAt(t.home, `original/${ID}.json`).owed, true);
        assert.equal(t.logs.filter((l) => l.includes("the episode's record cannot be read now")).length, 1);
      }
      t.done();
    }
  });

  it("M12: a change Dropbox undid waits for her command; the move's own does not", () => {
    const t = world();
    const found = local(t);
    acceptRev(t.home, ID, 3);
    releaseOriginals(t.ctx2, found);
    look(t, depsOf(t));
    assert.equal(existsSync(originalOf(found)), false);
    assert.equal(reread(found).rev, 2);
    assert.equal(t.logs.filter((l) => l === `${SHOWN}: its recording waits: Dropbox undid this Mac's last change to it, which the next command on it says first. It is looked at again later.`).length, 1);
    assert.ok(readPendingAt(t.home, `original/${ID}.json`).nextLook);
    writePending(t.home, { ...readPendingAt(t.home, `original/${ID}.json`), rev: 3 });
    look(t, depsOf(t));
    assert.equal(reread(found).rev, 3);
    assert.ok(existsSync(originalOf(found)));
    t.done();
  });

  it("M13: a stopped writer's mark is settled before the move writes", () => {
    const t = world();
    const found = local(t, { record: { files: { ...Object.fromEntries(Object.entries(OWN("Pricing talk")).map(([k, v]) => [k, Buffer.byteLength(v)])), "final/x.srt": 5 } } });
    const entry = { from: join(t.dir, "work", "x.srt"), to: join(found.folder, "final", "x.srt"), bytes: 5 };
    writePending(t.home, { version: 1, kind: "final", id: ID, name: FOLDER, folder: found.folder, root: t.root, machine: STUDIO, revision: 2, rev: 3, entries: [entry], took: [], work: null, lastCopy: t.now(), reading: { pid: 999999, at: t.now(), to: [entry.to], nonce: "n", rev: 3 } });
    releaseOriginals(t.ctx2, found);
    look(t, depsOf(t));
    const settled = readPendingAt(t.home, `final/${ID}-2.json`);
    assert.equal(settled.reading, undefined);
    assert.equal(settled.entries.length, 1);
    assert.equal(reread(found).rev, 3);
    t.done();
  });

  it("M14: a recording gone from the Mac is put away", () => {
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    rmSync(join(found.video, FILE));
    look(t, depsOf(t));
    assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
    assert.equal(existsSync(join(found.folder, "Original files")), false);
    assert.equal(reread(found).rev, 2);
    assert.equal(count(t, `${SHOWN}: its recording is no longer on this Mac, so nothing is copied or taken off.`), 1);
    t.done();
  });

  it("M15: a gone folder is put away with a short notice; Episodes renamed away waits", () => {
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    renameSyncSafe(found.folder, `${found.folder}.away`);
    look(t, depsOf(t));
    assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
    assert.deepEqual(t.notices, [FOLDER_GONE("an episode (3fa9c1)")]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
    const u = world();
    const other = local(u);
    releaseOriginals(u.ctx2, other);
    const episodes = join(u.root, "Episodes");
    renameSyncSafe(episodes, `${episodes}.away`);
    try {
      look(u, depsOf(u));
    } finally {
      renameSyncSafe(`${episodes}.away`, episodes);
    }
    const p = readPendingAt(u.home, `original/${ID}.json`);
    assert.deepEqual([p.owed, p.nextLook, Number.isFinite(p.lookUntil)], [true, u.now() + WAIT_LOOK_MS, true]);
    u.done();
  });
});

describe("L3: sessions go too", () => {
  it("moves a video marked a session after it was owed", () => {
    // Marked before the look.
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    writeRecord(found, 3, sessionRecord(found));
    look(t, depsOf(t));
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.deepEqual([reread(found).kind, reread(found).rev, reread(found).files["Original files/Pricing talk.mov"]], ["session", 4, Buffer.byteLength(RECORDING)]);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).owed, false);
    assert.equal(existsSync(join(found.video, FILE)), true);
    assert.equal(count(t, MOVED), 1);
    t.done();
    // Marked while the move settles the earlier writes, after its first look at the gate (F2's world).
    const u = world();
    const other = local(u, { record: { files: { ...Object.fromEntries(Object.entries(OWN("Pricing talk")).map(([k, v]) => [k, Buffer.byteLength(v)])), "final/x.srt": 5 } } });
    const entry = { from: join(u.dir, "work", "x.srt"), to: join(other.folder, "final", "x.srt"), bytes: 5 };
    writePending(u.home, { version: 1, kind: "final", id: ID, name: FOLDER, folder: other.folder, root: u.root, machine: STUDIO, revision: 2, rev: 3, entries: [entry], took: [], work: null, lastCopy: u.now(), reading: { pid: 999999, at: u.now(), to: [entry.to], nonce: "n", rev: 3 } });
    releaseOriginals(u.ctx2, other);
    let written = false;
    look(u, depsOf(u, { log: (line) => { u.logs.push(line); if (!written) { written = true; writeRecord(other, 3, sessionRecord(other)); } } }));
    assert.equal(written, true);
    assert.equal(textOf(originalOf(other)), RECORDING);
    assert.equal(reread(other).kind, "session");
    assert.equal(reread(other).files["Original files/Pricing talk.mov"], Buffer.byteLength(RECORDING));
    assert.equal(readPendingAt(u.home, `original/${ID}.json`).owed, false);
    u.done();
    // A move stopped after its clone and before its record: the clone is kept, listed, and never made a second time.
    const v = world();
    const stopped = local(v);
    mkdirSync(join(stopped.folder, "Original files"), { recursive: true });
    copyFileSync(join(stopped.video, FILE), originalOf(stopped));
    releaseOriginals(v.ctx2, stopped);
    writeRecord(stopped, 3, sessionRecord(stopped));
    look(v, depsOf(v));
    assert.equal(textOf(originalOf(stopped)), RECORDING);
    assert.equal(reread(stopped).files["Original files/Pricing talk.mov"], Buffer.byteLength(RECORDING));
    assert.deepEqual(v.clones.filter(([, to]) => to.includes("/Original files/")), []);
    v.done();
  });

  it("moves a video held beside a session", () => {
    const t = world();
    const found = local(t);
    local(t, { id: "e-20261014-cccccc", name: "2026-10-14 Later version (Mac Studio)", stem: "Later", record: { kind: "session", versionOf: ID, answer: { ...ANSWERED, private: "yes" }, session: { marked: "2026-10-14T08:00:00-05:00", on: STUDIO, teachings: null, cleared: null } } });
    assert.deepEqual(releaseOriginals(t.ctx2, found), { owed: [ID] });
    look(t, depsOf(t));
    assert.equal(textOf(originalOf(found)), RECORDING);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(count(t, TAKEN), 1);
    t.done();
    // A video that is a version of a session is owed as well.
    const u = world();
    session(u);
    const held = local(u, { id: "e-20261014-dddddd", name: "2026-10-14 Jane Doe pricing (Mac Studio)", stem: "Jane Doe pricing", record: { versionOf: SESSION_ID } });
    assert.deepEqual(releaseOriginals(u.ctx2, held), { owed: [held.id] });
    look(u, depsOf(u), held.id);
    assert.deepEqual(readdirSync(join(held.folder, "Original files")), ["Jane Doe pricing.mov"]);
    u.done();
  });

  it("moves a video whose words matched a session", () => {
    const t = world();
    session(t);
    const found = local(t, { record: { answer: { ...ANSWERED, match: SESSION_ID } } });
    assert.deepEqual(releaseOriginals(t.ctx2, found), { owed: [ID] });
    look(t, depsOf(t));
    assert.equal(textOf(originalOf(found)), RECORDING);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(count(t, TAKEN), 1);
    t.done();
    // A plan's part whose words matched a session is owed beside the others.
    const u = world();
    session(u);
    const p = part(u, 1, { as: "talking", match: SESSION_ID });
    const q = part(u, 2, { as: "b-roll" });
    const plan = planMade(u, [p, q]);
    assert.deepEqual(releaseOriginals(u.ctx2, plan).owed.sort(), [p.id, q.id].sort());
    look(u, depsOf(u), p.id);
    assert.deepEqual(readdirSync(join(p.folder, "Original files")), [p.file]);
    u.done();
  });

  it("deletes the Mac's copy of a session once uploaded", () => {
    // Marked after the move.
    const t = world();
    const found = local(t);
    moveIt(t, found);
    const listed = reread(found);
    writeRecord(found, 4, sessionRecord(found));
    t.advance(LATE_CHECK_MS);
    const asked = [];
    const freed = [];
    look(t, depsOf(t, { uploaded: (path) => { asked.push(path); return true; }, onlineOnly: (path) => { freed.push(path); return true; } }));
    assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(reread(found).files["Original files/Pricing talk.mov"], listed.files["Original files/Pricing talk.mov"]);
    assert.deepEqual(asked, [originalOf(found)]);
    assert.deepEqual(freed, [originalOf(found)]);
    assert.equal(count(t, TAKEN), 1);
    t.done();
    // Marked after the flag was asked and before the delete (F1's world).
    const u = world();
    const other = local(u);
    moveIt(u, other);
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u, { uploaded: () => { writeRecord(other, 4, sessionRecord(other)); return true; } }));
    assert.equal(reread(other).kind, "session");
    assert.equal(existsSync(join(other.video, FILE)), false);
    assert.equal(readPendingAt(u.home, `original/${ID}.json`), null);
    assert.equal(textOf(originalOf(other)), RECORDING);
    u.done();
  });

  it("names every video by its label in its notices and its log", () => {
    const CLIENT = "ZZCLIENTZZ";
    const LABEL = "Video of 14 Oct, 11:00 (Mac Studio)";
    const named = `${LABEL} (bbbbbb)`;
    const stem = `Coaching call ${CLIENT}`;
    const client = (t) => local(t, {
      id: SESSION_ID, name: `2026-10-14 Coaching call ${CLIENT} (Mac Studio)`, stem, own: { ...OWN(stem), [`${stem}.vtt`]: "WEBVTT\n" },
      record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: LABEL, name: { text: `Session with ${CLIENT}`, placeholder: false }, session: { marked: "2026-10-14T08:00:00-05:00", on: STUDIO, teachings: null, cleared: null } }
    });
    const toFile = (t) => ({ log: logTo(t.home), once: logTo(t.home) });
    // Through M, with the clone refused: the problem is posted.
    const t = world();
    const s = client(t);
    assert.equal(nameIn(s.record), named);
    assert.deepEqual(releaseOriginals(t.ctx2, s), { owed: [SESSION_ID] });
    look(t, depsOf(t, { ...toFile(t), clone: () => { throw new Error(`${stem}.mov could not be cloned`); } }), SESSION_ID);
    assert.deepEqual(t.notices, [ORIGINALS_PROBLEM(named)]);
    assert.ok(t.fileLog().some((l) => l.startsWith(`${named}: `)), t.fileLog().join("\n"));
    for (const line of [...t.notices, ...t.fileLog()]) assert.doesNotMatch(line, /ZZCLIENTZZ/);
    t.done();
    // Owed at a run's start (its hand-off made after L3 reached this Mac), then through M and O: not uploaded yet, then uploaded, deleted and made online-only.
    const u = world();
    const v = client(u);
    startMark(u.home, BEFORE_HANDOFF);
    assert.deepEqual(oweMissing({ episode: { root: u.root, machine: STUDIO, home: u.home }, clock: () => u.now(), log: logTo(u.home) }).released, [SESSION_ID]);
    look(u, depsOf(u, toFile(u)), SESSION_ID);
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u, { ...toFile(u), uploaded: () => false }), SESSION_ID);
    u.advance(UPLOAD_LOOK_MS);
    look(u, depsOf(u, toFile(u)), SESSION_ID);
    assert.equal(existsSync(join(v.video, `${stem}.mov`)), false);
    const lines = u.fileLog();
    for (const ending of [": its recording is noted to go into Original files.", ": its recording is copied into Original files in Dropbox.", ": Dropbox has not uploaded its copy in Original files yet", ": Dropbox has its copy in Original files uploaded", ": its recording in Original files is made online-only."]) {
      assert.ok(lines.some((l) => l.startsWith(`${named}${ending}`)), `${ending}\n${lines.join("\n")}`);
    }
    for (const line of [...u.notices, ...lines]) assert.doesNotMatch(line, /ZZCLIENTZZ/);
    u.done();
  });

  it("removes nothing from Original files when the record is a session", () => {
    // Each world is a session at the check: a clone a stopped move made, unlisted; the same as a placeholder; another file at its name; the Mac's copy gone;
    // and a session moved, at its delete.
    for (const how of ["stopped", "placeholder", "other", "gone", "moved"]) {
      const t = world();
      const found = local(t);
      if (how === "moved") {
        moveIt(t, found);
        writeRecord(found, 4, sessionRecord(found));
        t.advance(LATE_CHECK_MS);
      } else {
        mkdirSync(join(found.folder, "Original files"), { recursive: true });
        if (how === "other") writeFileSync(originalOf(found), "another recording, longer than the Mac's");
        else copyFileSync(join(found.video, FILE), originalOf(found));
        releaseOriginals(t.ctx2, found);
        if (how === "gone") rmSync(join(found.video, FILE));
        writeRecord(found, 3, sessionRecord(found));
      }
      const p = readPendingAt(t.home, `original/${ID}.json`);
      const real = fs.rmSync;
      const removed = [];
      fs.rmSync = (path, ...rest) => {
        if (String(path).startsWith(p.folder)) removed.push(String(path));
        return real(path, ...rest);
      };
      syncBuiltinESMExports();
      try {
        checkOriginal(p, depsOf(t, { isWhole: (path) => (how === "placeholder" ? path !== originalOf(found) : true) }));
      } finally {
        fs.rmSync = real;
        syncBuiltinESMExports();
      }
      assert.deepEqual(removed, [], how);
      assert.equal(existsSync(originalOf(found)), true, how);
      t.done();
    }
  });
});

/** The pending an import writes (L3, Task 3's oweAtImport): its recording owed as an upload, due at once. */
function oweUpload(t, found) {
  writePending(t.home, { version: 1, kind: "original", stage: "upload", id: found.id, name: found.name, folder: found.folder, root: t.root, machine: STUDIO, of: { id: found.id, name: found.name }, file: found.file, label: found.record.label, owed: true, entries: [], work: null, lastCopy: t.now() });
}
/** The keys of the pendings written while `fn` runs, each with what it held, read as it was put in place. */
function pendingsWritten(t, fn) {
  const real = fs.renameSync;
  const written = [];
  const into = pendingFolder(t.home);
  fs.renameSync = (from, to, ...rest) => {
    if (String(to).startsWith(into)) written.push({ key: String(to).slice(into.length + 1), held: JSON.parse(readFileSync(from, "utf8")) });
    return real(from, to, ...rest);
  };
  syncBuiltinESMExports();
  try {
    fn();
  } finally {
    fs.renameSync = real;
    syncBuiltinESMExports();
  }
  return written;
}
const KEPT = `${SHOWN}: Dropbox has its copy in Original files uploaded. The recording stays on this Mac until its hand-off.`;

describe("L3: two stages, the upload and the release", () => {
  it("upload never deletes the Mac's copy, even once uploaded and whole", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    assert.equal(originalUploading(t.home, ID), true);
    const freed = [];
    const deps = (over = {}) => depsOf(t, { onlineOnly: (path) => { freed.push(path); return true; }, ...over });
    look(t, deps());
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.label], ["upload", false, "Video of 14 Oct, 09:00 (Mac Studio)"]);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(count(t, `${SHOWN}: its recording is copied into Original files in Dropbox. It stays on this Mac until its hand-off.`), 1);
    assert.equal(originalUploaded(t.home, reread(found)), false);
    t.advance(LATE_CHECK_MS);
    look(t, deps({ uploaded: () => true }));
    assert.equal(textOf(join(found.video, FILE)), RECORDING);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.deepEqual(freed, []);
    assert.equal(pendingOf(t), null);
    assert.equal(originalUploading(t.home, ID), false);
    assert.equal(originalUploaded(t.home, reread(found)), true);
    assert.deepEqual(JSON.parse(readFileSync(originalsNote(t.home), "utf8")), { version: 1, from: null, uploaded: { [ID]: { bytes: Buffer.byteLength(RECORDING), at: t.now() } }, kept: {} });
    assert.equal(count(t, KEPT), 1);
    assert.equal(count(t, TAKEN), 0);
    t.done();
  });

  it("upload looks again while Dropbox has not uploaded it", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    look(t, depsOf(t));
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t, { uploaded: () => null }));
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.nextLook], ["upload", false, t.now() + UPLOAD_LOOK_MS]);
    assert.equal(textOf(join(found.video, FILE)), RECORDING);
    assert.equal(originalUploading(t.home, ID), true);
    assert.equal(originalUploaded(t.home, reread(found)), false);
    assert.equal(existsSync(originalsNote(t.home)), false);
    t.done();
  });

  it("an upload that finds the hand-off carries on as the release", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    look(t, depsOf(t));
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t, { uploaded: () => false }));
    assert.equal(pendingOf(t).stage, "upload");
    // The hand-off, five minutes after the import: Dropbox has not said the copy is uploaded. It owes nothing more.
    writeRecord(found, 4, { ...reread(found), finished: FINISHED("Pricing talk") });
    assert.deepEqual(releaseOriginals(t.ctx2, { ...found, record: reread(found) }), { owed: [] });
    assert.deepEqual(readdirSync(join(pendingFolder(t.home), "original")), [`${ID}.json`]);
    t.advance(UPLOAD_LOOK_MS);
    const freed = [];
    const written = pendingsWritten(t, () => look(t, depsOf(t, { uploaded: () => true, onlineOnly: (path) => { freed.push(path); return true; } })));
    // In that same check: the release written, under the one pending's own key, then the Mac's copy deleted, once.
    assert.deepEqual(written.map((w) => [w.key, w.held.stage, w.held.owed]), [[`original/${ID}.json`, "release", false]]);
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.deepEqual(freed, [originalOf(found)]);
    assert.equal(pendingOf(t), null);
    assert.equal(existsSync(join(pendingFolder(t.home), "original", `${ID}.json`)), false);
    assert.equal(count(t, TAKEN), 1);
    assert.equal(originalUploaded(t.home, reread(found)), true);
    t.done();
  });

  it("reads a pending with no stage as a release", () => {
    assert.deepEqual([stageOf({}), stageOf({ stage: "release" }), stageOf({ stage: "upload" }), stageOf({ stage: "uploads" })], ["release", "release", "upload", "release"]);
    // O1's world, its pending written before L3: no stage key.
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    const { stage: _stage, ...before } = pendingOf(t);
    writePending(t.home, before);
    look(t, depsOf(t));
    assert.equal("stage" in pendingOf(t), false);
    assert.equal(originalUploading(t.home, ID), false);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t, { uploaded: () => true }));
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(pendingOf(t), null);
    assert.equal(count(t, TAKEN), 1);
    assert.equal(originalUploaded(t.home, reread(found)), true);
    t.done();
  });

  it("puts a short copy back during upload, and keeps the Mac's copy", () => {
    // J2, the copy not there; J3, the copy at another size.
    for (const harm of [(to) => rmSync(to), (to) => writeFileSync(to, "the rec")]) {
      const t = world();
      const found = local(t, { handoff: false });
      oweUpload(t, found);
      look(t, depsOf(t));
      harm(originalOf(found));
      t.advance(LATE_CHECK_MS);
      const freed = [];
      const deps = depsOf(t, { onlineOnly: (path) => { freed.push(path); return true; } });
      look(t, deps);
      assert.equal(textOf(originalOf(found)), RECORDING);
      const p = pendingOf(t);
      assert.deepEqual([p.stage, p.owed, p.lastCopy], ["upload", false, t.now()]);
      assert.equal(t.logs.filter((l) => l.startsWith(`${SHOWN}: its copy in Original files was not whole in Dropbox (`)).length, 1);
      assert.equal(textOf(join(found.video, FILE)), RECORDING);
      t.advance(LATE_CHECK_MS);
      look(t, deps);
      assert.equal(pendingOf(t), null);
      assert.equal(textOf(join(found.video, FILE)), RECORDING);
      assert.deepEqual(freed, []);
      assert.equal(originalUploaded(t.home, reread(found)), true);
      t.done();
    }
  });

  it("a part's upload releases when its plan's video is handed off", () => {
    // No video made of its plan yet: the upload ends, and the part's copy stays on this Mac.
    const t = world();
    const a = part(t, 1);
    oweUpload(t, a);
    look(t, depsOf(t), a.id);
    t.advance(LATE_CHECK_MS);
    assert.equal(releaseDue(t.root, reread(a)), false);
    look(t, depsOf(t), a.id);
    assert.equal(pendingOf(t, a.id), null);
    assert.equal(textOf(join(a.video, a.file)), RECORDING);
    assert.equal(originalUploaded(t.home, reread(a)), true);
    t.done();
    // Its plan's video handed off while the upload waits for Dropbox: the part's copy goes, and the plan's video stays.
    const u = world();
    const b = part(u, 1);
    oweUpload(u, b);
    look(u, depsOf(u), b.id);
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u, { uploaded: () => false }), b.id);
    assert.equal(textOf(join(b.video, b.file)), RECORDING);
    const plan = planMade(u, [b]);
    assert.equal(releaseDue(u.root, reread(b)), true);
    u.advance(UPLOAD_LOOK_MS);
    look(u, depsOf(u), b.id);
    assert.equal(existsSync(join(b.video, b.file)), false);
    assert.equal(existsSync(join(plan.video, plan.file)), true);
    assert.equal(pendingOf(u, b.id), null);
    assert.equal(count(u, "Video of 14 Oct, 01:00 (Mac Studio) (a11111): Dropbox has its copy in Original files uploaded, so the recording is taken off this Mac."), 1);
    u.done();
  });

  it("a part's upload that carries on as the release waits for a run at work on its plan's video (O7b)", () => {
    const t = world();
    const a = part(t, 1);
    oweUpload(t, a);
    look(t, depsOf(t), a.id);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t, { uploaded: () => false }), a.id);
    const plan = planMade(t, [a]);
    mkdirSync(episodeWork(t.home, plan.name), { recursive: true });
    const work = takeEpisodeLock(workCopyLockOf(t.home, plan.name), "workcopy", () => true);
    assert.equal(work.taken, true);
    t.advance(UPLOAD_LOOK_MS);
    look(t, depsOf(t), a.id);
    assert.equal(textOf(join(a.video, a.file)), RECORDING);
    const p = pendingOf(t, a.id);
    assert.deepEqual([p.stage, p.nextLook], ["release", t.now() + LOCK_AGAIN_MS]);
    assert.deepEqual(p.of, { id: plan.record.id, name: plan.name });
    releaseEpisodeLock(workCopyLockOf(t.home, plan.name), work.text);
    look(t, depsOf(t), a.id);
    assert.equal(existsSync(join(a.video, a.file)), false);
    assert.equal(existsSync(join(plan.video, plan.file)), true);
    assert.equal(pendingOf(t, a.id), null);
    t.done();
  });

  it("an upload whose video is handed off before the move says it leaves this Mac once uploaded", () => {
    const t = world();
    const found = local(t);
    oweUpload(t, found);
    look(t, depsOf(t));
    assert.equal(pendingOf(t).stage, "upload");
    assert.equal(count(t, MOVED), 1);
    assert.equal(count(t, `${SHOWN}: its recording is copied into Original files in Dropbox. It stays on this Mac until its hand-off.`), 0);
    t.done();
  });

  it("releaseDue asks for a whole hand-off: the video's own, or for a part its plan's video's", () => {
    const t = world();
    const found = local(t);
    assert.equal(releaseDue(t.root, found.record), true);
    assert.equal(releaseDue(t.root, { ...found.record, finished: undefined }), false);
    assert.equal(releaseDue(t.root, { ...found.record, finished: { ...FINISHED("Pricing talk"), revision: "1" } }), false);
    const a = part(t, 2);
    assert.equal(releaseDue(t.root, a.record), false);
    // A part's own `finished` is not asked.
    assert.equal(releaseDue(t.root, { ...a.record, finished: FINISHED("Take 2") }), false);
    planMade(t, [a]);
    assert.equal(releaseDue(t.root, a.record), true);
    t.done();
  });

  it("the note is written through a temporary file of this process's own, so another writer's is never touched", () => {
    const t = world();
    const file = originalsNote(t.home);
    mkdirSync(dirname(file), { recursive: true });
    // Another process part way through its own write of the note.
    const theirs = `${file}.99999999.writing`;
    writeFileSync(theirs, "theirs");
    writeFileSync(`${file}.writing`, "an old writer's");
    noteUploaded(t.home, ID, 13, 5000);
    assert.equal(readFileSync(theirs, "utf8"), "theirs");
    assert.equal(readFileSync(`${file}.writing`, "utf8"), "an old writer's");
    assert.equal(existsSync(`${file}.${process.pid}.writing`), false);
    assert.deepEqual(readOriginalsNote(t.home).uploaded, { [ID]: { bytes: 13, at: 5000 } });
    t.done();
  });

  it("the note of what is uploaded is written whole, and a note that can't be read counts as empty", () => {
    const t = world();
    const found = local(t, { record: { local: { on: STUDIO, original: { file: FILE, bytes: 13, mtimeMs: 1000 } } } });
    assert.equal(originalsNote(t.home), join(t.home, "Library", "Application Support", "BRIMM Video", "originals.json"));
    assert.equal(originalUploaded(t.home, found.record), false);
    mkdirSync(dirname(originalsNote(t.home)), { recursive: true });
    writeFileSync(originalsNote(t.home), "{ half");
    assert.deepEqual(readOriginalsNote(t.home), { version: 1, from: null, uploaded: {}, kept: {} });
    noteUploaded(t.home, ID, 13, 5000);
    noteUploaded(t.home, "e-20261014-eeeeee", 7, 6000);
    assert.deepEqual(JSON.parse(readFileSync(originalsNote(t.home), "utf8")), { version: 1, from: null, uploaded: { [ID]: { bytes: 13, at: 5000 }, "e-20261014-eeeeee": { bytes: 7, at: 6000 } }, kept: {} });
    assert.deepEqual(readdirSync(dirname(originalsNote(t.home))).filter((n) => n.endsWith(".writing")), []);
    assert.equal(originalUploaded(t.home, found.record), true);
    // At other bytes than the record's, or for a record with no original, it is not uploaded.
    assert.equal(originalUploaded(t.home, { ...found.record, local: { on: STUDIO, original: { file: FILE, bytes: 14, mtimeMs: 1000 } } }), false);
    assert.equal(originalUploaded(t.home, { ...found.record, local: { on: STUDIO } }), false);
    // A note's `from` is kept as it is.
    writeFileSync(originalsNote(t.home), JSON.stringify({ version: 1, from: 4000, uploaded: {} }));
    noteUploaded(t.home, ID, 13, 7000);
    assert.deepEqual(readOriginalsNote(t.home), { version: 1, from: 4000, uploaded: { [ID]: { bytes: 13, at: 7000 } }, kept: {} });
    writeFileSync(originalsNote(t.home), JSON.stringify({ version: 1, from: 4000 }));
    assert.deepEqual(readOriginalsNote(t.home), { version: 1, from: 4000, uploaded: {}, kept: {} });
    t.done();
  });
});

describe("L6: the check", () => {
  it("O1: the check deletes the Mac's copy only when whole, listed, uploaded and unchanged", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    const listed = reread(found);
    t.advance(LATE_CHECK_MS);
    const asked = [];
    look(t, depsOf(t, { uploaded: (path) => { asked.push(path); return true; } }));
    assert.equal(existsSync(join(found.video, FILE)), false);
    for (const rel of ["Pricing talk.transcript.txt", "Pricing talk.words.json", "Pricing talk.cut-plan.json"]) assert.equal(existsSync(join(found.video, rel)), true, rel);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.deepEqual(reread(found), listed);
    assert.deepEqual(asked, [originalOf(found)]);
    assert.equal(count(t, TAKEN), 1);
    t.done();
  });

  it("B0-F23 the delete under the lock asks again that the record in force lists the copy: a record Dropbox lost meanwhile keeps the Mac's copy", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    const lostRev = reread(found).rev;
    t.advance(LATE_CHECK_MS);
    const asked = [];
    look(t, depsOf(t, { uploaded: () => { rmSync(recordFile(found.folder, lostRev)); return true; }, onlineOnly: (path) => { asked.push(path); return true; } }));
    assert.equal(existsSync(join(found.video, FILE)), true);
    assert.deepEqual(asked, [], "the copy is not made online-only when the delete is refused");
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).owed, true);
    t.done();
  });

  it("O2: not uploaded yet keeps the Mac's copy", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    const deps = depsOf(t, { uploaded: () => false });
    const first = t.now();
    look(t, deps);
    let p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.nextLook, p.lookUntil], [first + UPLOAD_LOOK_MS, first + WAIT_LOOK_FOR_MS]);
    t.advance(UPLOAD_LOOK_MS);
    look(t, { ...deps, uploaded: () => null });
    p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.nextLook, p.lookUntil], [t.now() + UPLOAD_LOOK_MS, first + WAIT_LOOK_FOR_MS]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    assert.equal(t.logs.filter((l) => l.includes("has not uploaded its copy in Original files yet")).length, 1);
    t.advance(UPLOAD_LOOK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    t.done();
  });

  it("O3: a copy Dropbox lost, cut short, or put back older at its size is put back from the Mac's copy, and its 15 minutes start again", () => {
    for (const [harm, sameSize] of [[(to) => rmSync(to), false], [(to) => writeFileSync(to, "the rec"), false], [(to) => writeFileSync(to, "the recordinG"), true]]) {
      const t = world();
      const found = local(t);
      moveIt(t, found);
      harm(originalOf(found));
      t.advance(LATE_CHECK_MS);
      const asked = [];
      look(t, depsOf(t, { uploaded: (path) => { asked.push(path); return existsSync(path) ? true : null; } }));
      assert.equal(textOf(originalOf(found)), RECORDING);
      assert.equal(readPendingAt(t.home, `original/${ID}.json`).lastCopy, t.now());
      // A copy not there or at another size is put back at once (table J's stat rows), asking Dropbox nothing; a copy at its size is asked about first.
      assert.deepEqual(asked, sameSize ? [originalOf(found)] : []);
      assert.equal(existsSync(join(found.video, FILE)), true);
      assert.equal(t.logs.filter((l) => l.startsWith(`${SHOWN}: its copy in Original files was not whole in Dropbox (`)).length, 1);
      t.done();
    }
  });

  it("O4: a copy that cannot be put back is a problem, told once", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    rmSync(originalOf(found));
    t.advance(LATE_CHECK_MS);
    const failing = depsOf(t, { clone: (from, to) => { if (to === originalOf(found)) throw new Error("no"); return t.ctx.deps.clone(from, to); } });
    look(t, failing);
    look(t, failing);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).problem, "its copy in Original files could not be put back in Dropbox (an error).");
    assert.deepEqual(t.notices, [ORIGINALS_PROBLEM(SHOWN)]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    look(t, depsOf(t));
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).problem, undefined);
    t.done();
  });

  it("O5: the Mac's copy changed since the move is kept, and nothing is put back from it", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    writeFileSync(join(found.video, FILE), "the recordinG");
    utimesSync(join(found.video, FILE), new Date(t.now() + 5000), new Date(t.now() + 5000));
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(existsSync(join(found.video, FILE)), true);
    assert.equal(count(t, `${SHOWN}: its recording on this Mac changed after it was copied into Original files, so it is kept on this Mac.`), 1);
    t.done();
  });

  it("O6: the Mac's copy gone is no problem", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    rmSync(join(found.video, FILE));
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
    assert.equal(count(t, `${SHOWN}: its recording is no longer on this Mac, so nothing is copied or taken off.`), 1);
    assert.deepEqual(t.notices, []);
    t.done();
  });

  it("O7: a run at work puts the delete off", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
    const lock = takeEpisodeLock(lockOf(t.home, FOLDER), "read", () => true);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), true);
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).nextLook, t.now() + LOCK_AGAIN_MS);
    releaseEpisodeLock(lockOf(t.home, FOLDER), lock.text);
    const work = takeEpisodeLock(workCopyLockOf(t.home, FOLDER), "workcopy", () => true);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), true);
    releaseEpisodeLock(workCopyLockOf(t.home, FOLDER), work.text);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    t.done();
  });

  it("O7b: for a part, a run at work on its plan puts the delete off", () => {
    const t = world();
    const a = part(t, 1);
    const plan = planMade(t, [a]);
    releaseOriginals(t.ctx2, plan);
    look(t, depsOf(t), a.id);
    t.advance(LATE_CHECK_MS);
    mkdirSync(episodeWork(t.home, plan.name), { recursive: true });
    const work = takeEpisodeLock(workCopyLockOf(t.home, plan.name), "workcopy", () => true);
    look(t, depsOf(t), a.id);
    assert.equal(existsSync(join(a.video, a.file)), true);
    assert.equal(readPendingAt(t.home, `original/${a.id}.json`).nextLook, t.now() + LOCK_AGAIN_MS);
    releaseEpisodeLock(workCopyLockOf(t.home, plan.name), work.text);
    look(t, depsOf(t), a.id);
    assert.equal(existsSync(join(a.video, a.file)), false);
    t.done();
  });

  it("O8: a record that lost the move lists it again, with no second clone", () => {
    const t = world();
    const found = local(t);
    const before = reread(found);
    moveIt(t, found);
    writeRecord(found, 4, { ...before });
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    let p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.owed, p.lastCopy], [true, t.now()]);
    const clones = t.clones.length;
    look(t, depsOf(t));
    assert.equal(reread(found).rev, 5);
    assert.equal(reread(found).files["Original files/Pricing talk.mov"], 13);
    assert.equal(t.clones.slice(clones).some(([from]) => from === join(found.video, FILE)), false);
    p = readPendingAt(t.home, `original/${ID}.json`);
    assert.equal(p.owed, false);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    t.done();
  });

  it("O9: a placeholder copy is taken as whole and not read", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    writeFileSync(originalOf(found), "the recordinG");
    t.advance(LATE_CHECK_MS);
    const asked = [];
    look(t, depsOf(t, { isWhole: (path) => path !== originalOf(found), uploaded: (path) => { asked.push(path); return true; } }));
    assert.deepEqual(asked, [originalOf(found)]);
    assert.equal(existsSync(join(found.video, FILE)), false);
    t.done();
  });

  it("O10: a part's recording is taken off its own video/, and the plan's video stays", () => {
    const t = world();
    const a = part(t, 1);
    const plan = planMade(t, [a]);
    releaseOriginals(t.ctx2, plan);
    look(t, depsOf(t), a.id);
    assert.ok(existsSync(join(a.folder, "Original files", a.file)));
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t), a.id);
    assert.equal(existsSync(join(a.video, a.file)), false);
    assert.equal(existsSync(join(plan.video, plan.file)), true);
    t.done();
  });

  it("O11: Episodes away a moment waits, and is looked at again", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    const episodes = join(t.root, "Episodes");
    renameSyncSafe(episodes, `${episodes}.away`);
    try {
      look(t, depsOf(t));
    } finally {
      renameSyncSafe(`${episodes}.away`, episodes);
    }
    const p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual([p.nextLook, Number.isFinite(p.lookUntil)], [t.now() + WAIT_LOOK_MS, true]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
  });

  it("O12: with no swift, the flag and the request to make the copy online-only are asked of the helpers beside node (tools.bin)", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    const bin = join(t.dir, "bin");
    const asked = join(t.dir, "asked.txt");
    mkdirSync(bin, { recursive: true });
    const standIn = (name, said) => {
      writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${asked}'\nprintf '%s' '${said}'\n`);
      chmodSync(join(bin, name), 0o755);
    };
    standIn("brimm-uploaded", '{"uploaded": true}');
    standIn("brimm-online-only", '{"onlineOnly": true}');
    look(t, depsOf(t, { uploaded: undefined, onlineOnly: undefined, tools: { swift: "", bin } }));
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.deepEqual(readFileSync(asked, "utf8").trim().split("\n"), [originalOf(found), originalOf(found)]);
    assert.ok(t.logs.some((l) => l.endsWith("its recording in Original files is made online-only.")), t.logs.join("\n"));
    t.done();
  });
});

describe("L6: through L5's worlds", () => {
  const CHECKS_ON = { original: checkOriginal };
  const originalPending = (w) => readPendingAt(w.t.home, `original/${ID}.json`);
  const fileOf = (w) => reread(w.found).video.file;

  /** Before its hand-off, the recording of `w` uploaded as its import owes it (L3): moved into Original files, and the upload's check made and put away. */
  const uploadedFirst = (w) => {
    const t = w.t;
    t.logs = [];
    const found = { id: ID, name: FOLDER, folder: w.found.folder, file: fileOf(w), record: reread(w.found) };
    oweUpload(t, found);
    look(t, depsOf(t));
    look(t, depsOf(t));
    assert.equal(originalPending(w), null, t.logs.join("|"));
    assert.ok(moved(reread(w.found)));
  };

  it("X1: the hand-off owes the release of a recording already in Original files", async () => {
    const w = await localExported("raw", { before: uploadedFirst });
    const original = reread(w.found).local.original;
    assert.equal(await finishRun(w), 0, w.t.said());
    const p = originalPending(w);
    assert.deepEqual([p.kind, p.stage, p.owed, p.of, p.file], ["original", "release", false, { id: ID, name: FOLDER }, fileOf(w)]);
    assert.deepEqual(p.macCopy, { size: original.bytes, mtimeMs: original.mtimeMs });
    assert.deepEqual(p.entries, [{ from: join(episodeFilesFolder(w.t.home, FOLDER), fileOf(w)), to: join(w.found.folder, "Original files", fileOf(w)), bytes: original.bytes }]);
    assert.deepEqual(w.t.kicks, ["kickstart"]);
    // Its check takes the Mac's copy off.
    const own = join(episodeFilesFolder(w.t.home, FOLDER), fileOf(w));
    const finalP = filing.readPendingsOf(w.t.home, "final")[0];
    const r = await agentRun(w, { at: Math.max(finalP.lastCopy, p.lastCopy) + LATE_CHECK_MS + 1, over: { checks: CHECKS_ON, uploaded: () => true, onlineOnly: () => true } });
    assert.equal(existsSync(own), false, r.logs.join("|"));
    assert.equal(originalPending(w), null);
    w.t.done();
  });

  it("owes nothing for a deleted recording at a run's start, 200 days on, through the agent's own run", async () => {
    const w = await localExported("raw", { before: (w) => { uploadedFirst(w); deleted(w.t, { id: ID, name: FOLDER, folder: w.found.folder, file: fileOf(w) }); } });
    assert.equal(await finishRun(w), 0, w.t.said());
    const later = w.t.now() + 200 * 24 * 3600 * 1000;
    giveWord(w.t.root, later);
    const r = await agentRun(w, { at: later, over: { checks: CHECKS_ON, uploaded: () => true, onlineOnly: () => true } });
    assert.deepEqual(filing.readPendingsOf(w.t.home, "original"), []);
    assert.equal(existsSync(join(w.found.folder, "Original files", fileOf(w))), false);
    assert.equal(existsSync(join(episodeFilesFolder(w.t.home, FOLDER), fileOf(w))), true);
    assert.ok([...w.t.logs, ...r.logs, ...r.notices].every((line) => !line.includes(fileOf(w)) && !line.includes("ZZCLIENTZZ")));
    w.t.done();
  });

  it("marks it again at the run's start, through the agent's own run", async () => {
    const w = await localExported("raw", { before: uploadedFirst });
    const before = reread(w.found);
    deleted(w.t, { id: ID, name: FOLDER, folder: w.found.folder, file: fileOf(w) });
    const rev = reread(w.found).rev + 1;
    writeFileSync(recordFile(w.found.folder, rev), recordText({ ...before, rev, version: layoutOf(before) }));
    await agentRun(w, { at: w.t.now() + 1000 });
    assert.deepEqual(reread(w.found).originalDeleted, { at: STAMP });
    assert.equal(reread(w.found).files[`Original files/${fileOf(w)}`], undefined);
    w.t.done();
  });

  it("X2: the agent's run moves it at once, and takes it off once Dropbox has it uploaded", async () => {
    const w = await localExported("raw");
    assert.equal(await finishRun(w), 0, w.t.said());
    const finalP = filing.readPendingsOf(w.t.home, "final")[0];
    const owed = originalPending(w);
    const own = join(episodeFilesFolder(w.t.home, FOLDER), fileOf(w));
    assert.ok(existsSync(own));
    const r = await agentRun(w, { at: Math.max(finalP.lastCopy, owed.lastCopy) + 1, over: { checks: CHECKS_ON, uploaded: () => true, onlineOnly: () => true } });
    assert.equal(existsSync(own), false, r.logs.join("|"));
    assert.ok(existsSync(join(w.found.folder, "Original files", fileOf(w))));
    assert.equal(reread(w.found).files[`Original files/${fileOf(w)}`] > 0, true);
    assert.equal(originalPending(w), null);
    assert.equal(filing.readPendingsOf(w.t.home, "final").length, 0);
    for (const t of finalP.took) assert.equal(existsSync(t.path), false, t.path);
    w.t.done();
  });

  it("X3: a paused upload is looked at for an hour, and the loop then ends", async () => {
    const w = await localExported("raw");
    assert.equal(await finishRun(w), 0, w.t.said());
    const calls = [];
    const owed = originalPending(w);
    const first = await agentRun(w, { at: owed.lastCopy + 1, over: { checks: CHECKS_ON, uploaded: () => { calls.push(1); return false; } } });
    assert.equal(calls.length, 7, first.logs.join("|"));
    assert.ok(first.waits.every((ms) => ms > 0));
    assert.ok(originalPending(w));
    const p = originalPending(w);
    calls.length = 0;
    await agentRun(w, { at: p.lastCopy + 3 * 60 * 60 * 1000, over: { checks: CHECKS_ON, uploaded: () => { calls.push(1); return false; } } });
    assert.equal(calls.length, 1);
    w.t.done();
  });

  it("X4: the hand-off of a video imported before L3 moves it, then releases it", async () => {
    const w = await localExported("raw");
    assert.equal(moved(reread(w.found)), false);
    assert.equal(await finishRun(w), 0, w.t.said());
    const p = originalPending(w);
    assert.deepEqual([p.stage, p.owed], ["release", true]);
    const own = join(episodeFilesFolder(w.t.home, FOLDER), fileOf(w));
    const finalP = filing.readPendingsOf(w.t.home, "final")[0];
    const r = await agentRun(w, { at: Math.max(finalP.lastCopy, p.lastCopy) + 1, over: { checks: CHECKS_ON, uploaded: () => true, onlineOnly: () => true } });
    // M, then O: copied and listed, then taken off this Mac.
    assert.ok(r.logs.some((l) => l.endsWith("its recording is copied into Original files in Dropbox. It leaves this Mac once Dropbox has it uploaded.")), r.logs.join("|"));
    assert.ok(r.logs.some((l) => l.endsWith("Dropbox has its copy in Original files uploaded, so the recording is taken off this Mac.")), r.logs.join("|"));
    assert.equal(existsSync(own), false);
    assert.ok(existsSync(join(w.found.folder, "Original files", fileOf(w))));
    assert.ok(reread(w.found).local.original);
    assert.equal(originalPending(w), null);
    w.t.done();
  });

  it("X5: the hand-off leaves an upload still under way to release itself", async () => {
    // Moved by its upload, which waits for Dropbox when she hands it off.
    const w = await localExported("raw", { before: (w_) => {
      w_.t.logs = [];
      oweUpload(w_.t, { id: ID, name: FOLDER, folder: w_.found.folder, file: fileOf(w_), record: reread(w_.found) });
      look(w_.t, depsOf(w_.t));
    } });
    const text = readFileSync(join(pendingFolder(w.t.home), "original", `${ID}.json`), "utf8");
    assert.equal(await finishRun(w), 0, w.t.said());
    assert.equal(readFileSync(join(pendingFolder(w.t.home), "original", `${ID}.json`), "utf8"), text);
    assert.equal(originalPending(w).stage, "upload");
    const own = join(episodeFilesFolder(w.t.home, FOLDER), fileOf(w));
    assert.ok(existsSync(own));
    // Once Dropbox says it is uploaded, the upload finds the hand-off made, and carries on as the release.
    const finalP = filing.readPendingsOf(w.t.home, "final")[0];
    const r = await agentRun(w, { at: Math.max(finalP.lastCopy, originalPending(w).lastCopy) + LATE_CHECK_MS + 1, over: { checks: CHECKS_ON, uploaded: () => true, onlineOnly: () => true } });
    assert.equal(existsSync(own), false, r.logs.join("|"));
    assert.equal(originalPending(w), null);
    w.t.done();
  });

  it("X6: the first hand-off of a finished video from its spellings owes its recording's release", async () => {
    const w = await finishedWorld({ projects: ["reel 1", "reel 2"], handoff: false, over: { reading: READING("finished"), offers: { spellings: [] } } });
    makeLocal(w);
    const r = await on(seeing(w), "spell", FOLDER, "offers", "all");
    assert.equal(r.code, 0, r.text);
    const p = originalPending(w);
    assert.deepEqual([p.stage, p.owed, p.of.id], ["release", true, ID]);
    assert.deepEqual(w.t.kicks, ["kickstart"]);
    w.t.done();
  });
  it("X7: the first hand-off from its spellings asks the agent once when the recording's upload is past its hour of looks", async () => {
    const w = await finishedWorld({ projects: ["reel 1", "reel 2"], handoff: false, over: { reading: READING("finished"), offers: { spellings: [] } } });
    makeLocal(w);
    // Its upload, moved, waits for Dropbox past the hour its run looked at it.
    writePending(w.t.home, { version: 1, kind: "original", stage: "upload", id: ID, name: FOLDER, folder: w.found.folder, root: w.t.root, machine: STUDIO, of: { id: ID, name: FOLDER }, file: fileOf(w), label: reread(w.found).label, owed: false, entries: [], work: null, lastCopy: w.t.now() - WAIT_LOOK_FOR_MS - 2, lookUntil: w.t.now() - 1 });
    const text = readFileSync(join(pendingFolder(w.t.home), "original", `${ID}.json`), "utf8");
    const r = await on(seeing(w), "spell", FOLDER, "offers", "all");
    assert.equal(r.code, 0, r.text);
    assert.equal(readFileSync(join(pendingFolder(w.t.home), "original", `${ID}.json`), "utf8"), text);
    assert.deepEqual(w.t.kicks, ["kickstart"]);
    w.t.done();
  });
});

describe("L6: A9 a plan's footage copy", () => {
  it("A9 is found by the key of its part's recording as it was, after the part is moved off", () => {
    const t = world();
    const a = part(t, 1, { as: "b-roll", client: false });
    const plan = planMade(t, [a]);
    const before = statSync(join(a.video, a.file));
    const paths = footageCopyPaths(t.home, plan.name, 2, workCopyKey({ bytes: before.size, mtimeMs: before.mtimeMs }));
    mkdirSync(paths.dir, { recursive: true });
    writeFileSync(paths.video, "the footage");
    writeFileSync(paths.facts, "{}");
    const ctx = { home: t.home, root: t.root, machine: STUDIO };
    const found = { name: plan.name, folder: plan.folder, record: plan.record };
    const footage = () => planProject(ctx, { found, record: plan.record }).footage;
    assert.deepEqual(footage().map((f) => f.from), [paths.video]);
    releaseOriginals(t.ctx2, plan);
    look(t, depsOf(t), a.id);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t), a.id);
    assert.equal(existsSync(join(a.video, a.file)), false);
    assert.deepEqual(footage().map((f) => f.from), [paths.video]);
    t.done();
  });
});

describe("L6: P2 her command during the move", () => {
  it("P2 is told so, and nothing is written", async () => {
    const w = await guideWorld({ kind: "raw", projects: ["main", "reel 2"], programs: { WHISPER: whisper() } });
    makeLocal(w);
    exportOf(w, "main");
    mkdirSync(episodeWork(w.t.home, FOLDER), { recursive: true });
    assert.equal(takeEpisodeLock(lockOf(w.t.home, FOLDER), "originals", () => true).taken, true);
    const before = reread(w.found).rev;
    const r = await on(seeing(w, { alive: () => true }), "finish", FOLDER);
    assert.ok(r.text.includes('Its recording is being copied into Dropbox. Say "hand it off" again then.'), r.text);
    assert.equal(reread(w.found).rev, before);
    w.t.done();
  });
});

describe("L6: the review's fix round", () => {
  it("F3 an unlisted placeholder at the target is a problem, and the Mac's copy stays", () => {
    const t = world();
    const found = local(t);
    mkdirSync(join(found.folder, "Original files"), { recursive: true });
    writeFileSync(originalOf(found), "the recordinG");
    releaseOriginals(t.ctx2, found);
    look(t, depsOf(t, { isWhole: (path) => path !== originalOf(found) }));
    assert.equal(readPendingAt(t.home, `original/${ID}.json`).problem, "Original files in Dropbox holds another file of its name.");
    assert.equal(reread(found).rev, 2);
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
  });

  it("F4 an archived video is not owed again at a run's start", () => {
    const t = world();
    const found = local(t, { record: { archived: { at: "2026-10-15T09:00:00-05:00", by: "Sallie Ogden" } } });
    assert.ok(found.record.archived);
    startMark(t.home, BEFORE_HANDOFF);
    assert.deepEqual(oweMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: () => t.now(), log: () => {} }), { owed: [], released: [] });
    t.done();
    const u = world();
    local(u);
    startMark(u.home, BEFORE_HANDOFF);
    assert.deepEqual(oweMissing({ episode: { root: u.root, machine: STUDIO, home: u.home }, clock: () => u.now(), log: () => {} }).released, [ID]);
    u.done();
  });

  it("F5 a look that finds the copy not uploaded reads nothing of it", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    const read = [];
    look(t, depsOf(t, { uploaded: () => false, isWhole: (path) => { read.push(path); return true; } }));
    assert.equal(read.includes(originalOf(found)), false);
    // Once it says uploaded, the copy is looked at (put back when it is not whole), and then the Mac's copy goes.
    writeFileSync(originalOf(found), "the recordinG");
    look(t, depsOf(t));
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
  });
});


describe("L6b: the copy in Original files made online-only", () => {
  const MADE = `${SHOWN}: its recording in Original files is made online-only.`;
  const COULD = (why) => `${SHOWN}: its recording in Original files could not be made online-only (${why}); it stays on this Mac's disk until Dropbox frees it.`;

  it("the check makes the copy in Original files online-only once the Mac's copy is deleted", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    const asked = [];
    look(t, depsOf(t, { onlineOnly: (path) => { asked.push([path, existsSync(join(found.video, FILE))]); return true; } }));
    assert.deepEqual(asked, [[originalOf(found), false]]);
    assert.equal(count(t, MADE), 1);
    t.done();
  });

  it("it is never asked while the Mac's copy stays", () => {
    for (const over of [{ uploaded: () => false }, { uploaded: () => null }, { isWhole: undefined, short: true }]) {
      const t = world();
      const found = local(t);
      moveIt(t, found);
      t.advance(LATE_CHECK_MS);
      if (over.short) writeFileSync(originalOf(found), "the");
      const asked = [];
      look(t, depsOf(t, { ...over, short: undefined, onlineOnly: (path) => { asked.push(path); return true; } }));
      assert.equal(existsSync(join(found.video, FILE)), true, Object.keys(over).join());
      assert.deepEqual(asked, []);
      t.done();
    }
  });

  it("a copy that cannot be made online-only is logged, and the check is still done", () => {
    // A throw is said by its code, never its message, which may name the file.
    for (const [onlineOnly, why] of [[() => false, "no answer"], [(path, said) => { said("NSCocoaErrorDomain 256"); return false; }, "NSCocoaErrorDomain 256"], [(path) => { throw new Error(`${path} is in use`); }, "an error"], [(path) => { throw Object.assign(new Error(`${path} is in use`), { code: "EBUSY" }); }, "EBUSY"]]) {
      const t = world();
      const found = local(t);
      moveIt(t, found);
      t.advance(LATE_CHECK_MS);
      look(t, depsOf(t, { onlineOnly }));
      assert.equal(existsSync(join(found.video, FILE)), false);
      assert.equal(count(t, COULD(why)), 1);
      assert.equal(readPendingAt(t.home, `original/${ID}.json`), null);
      assert.deepEqual(t.notices, []);
      t.done();
    }
  });

  it("the helper is called after the episode's lock is let go", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    t.advance(LATE_CHECK_MS);
    let free = null;
    look(t, depsOf(t, { onlineOnly: () => {
      const took = takeEpisodeLock(lockOf(t.home, FOLDER), "probe", (pid) => pid === process.pid);
      free = took.taken;
      if (took.taken) releaseEpisodeLock(lockOf(t.home, FOLDER), took.text);
      return true;
    } }));
    assert.equal(free, true);
    assert.equal(count(t, MADE), 1);
    t.done();
  });
});

describe("L3: the import owes the upload (oweAtImport)", () => {
  const ctxOf = (t) => ({ home: t.home, root: t.root, machine: STUDIO, now: () => t.now() });
  const owedFile = (t, id = ID) => join(pendingFolder(t.home), `original/${id}.json`);

  it("owes the recording of a video kept on this Mac at the upload stage, due at once, and asks no agent", () => {
    const t = world();
    const found = local(t, { handoff: false });
    assert.deepEqual(oweAtImport(ctxOf(t), { folder: found.folder, name: FOLDER, record: found.record }), { owed: true });
    const p = readPendingAt(t.home, `original/${ID}.json`);
    assert.deepEqual(p, {
      version: 1, kind: "original", stage: "upload", id: ID, name: FOLDER, folder: found.folder, root: t.root, machine: STUDIO, of: { id: ID, name: FOLDER },
      file: "Pricing talk.mov", label: `Video of 14 Oct, 09:00 (Mac Studio) (${ID.slice(-6)})`, owed: true, entries: [], work: null, lastCopy: t.now()
    });
    assert.equal(dueAt(p), t.now());
    assert.equal(stageOf(p), "upload");
    assert.deepEqual(t.kicks, []);
    t.done();
  });

  it("owes nothing for a video kept on another Mac or in Dropbox, one with no recording named, or one owed already", () => {
    const t = world();
    const away = local(t, { handoff: false, on: MACBOOK });
    assert.deepEqual(oweAtImport(ctxOf(t), { folder: away.folder, name: FOLDER, record: away.record }), { owed: false });
    assert.equal(existsSync(owedFile(t)), false);
    t.done();
    const u = world();
    const before = local(u, { handoff: false, on: null });
    assert.deepEqual(oweAtImport(ctxOf(u), { folder: before.folder, name: FOLDER, record: before.record }), { owed: false });
    assert.deepEqual(oweAtImport(ctxOf(u), { folder: before.folder, name: FOLDER, record: { ...before.record, local: { on: STUDIO }, video: null } }), { owed: false });
    assert.equal(existsSync(owedFile(u)), false);
    u.done();
    const v = world();
    const found = local(v, { handoff: false });
    oweAtImport(ctxOf(v), { folder: found.folder, name: FOLDER, record: found.record });
    const text = readFileSync(owedFile(v), "utf8");
    v.advance(60 * 1000);
    assert.deepEqual(oweAtImport(ctxOf(v), { folder: found.folder, name: FOLDER, record: found.record }), { owed: false });
    assert.equal(readFileSync(owedFile(v), "utf8"), text);
    v.done();
  });

  it("a write that fails is logged by the label alone, and never throws", () => {
    const t = world();
    const CLIENT = "ZZCLIENTZZ";
    const found = local(t, { handoff: false, name: `2026-10-14 ${CLIENT} call (Mac Studio)`, stem: `${CLIENT} call`, record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: `Session with ${CLIENT}`, placeholder: false }, session: { marked: "2026-10-14T08:00:00-05:00", on: STUDIO, teachings: null, cleared: null } } });
    // The folder of `original` pendings cannot be made: a file stands in its place.
    mkdirSync(pendingFolder(t.home), { recursive: true });
    writeFileSync(join(pendingFolder(t.home), "original"), "not a folder");
    assert.deepEqual(oweAtImport(ctxOf(t), { folder: found.folder, name: basename(found.folder), record: found.record }), { owed: false });
    const lines = t.fileLog();
    assert.equal(lines.length, 1, lines.join("\n"));
    assert.match(lines[0], /^Video of 14 Oct, 09:00 \(Mac Studio\) \(3fa9c1\): its recording could not be noted to go into Original files \(E[A-Z]+\)\./);
    assert.ok(!lines[0].includes(CLIENT), lines[0]);
    t.done();
  });
});

describe("L3: the run's start owes what a hand-off or an import missed (oweMissing)", () => {
  const runStart = (t) => oweMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: () => t.now(), log: (line) => t.logs.push(line) });
  const LATER_ID = "e-20261014-cccccc";
  const LATER_FOLDER = "2026-10-14 Later talk (Mac Studio)";
  /** When L3 reached this Mac, in these tests: after local()'s import at 09:00, before the later one's at 10:00 and every hand-off at 13:00. */
  const FROM = Date.parse("2026-10-14T09:30:00-05:00");
  /** How long the release of a Mac copy that could not be taken off is not owed again by a run's start. */
  const DAY = 24 * 60 * 60 * 1000;

  it("owes an archived video's missed upload too, so its only copy does not stay on this Mac, and keeps the Mac's copy", () => {
    const t = world();
    startMark(t.home, FROM);
    const found = local(t, { id: LATER_ID, name: LATER_FOLDER, stem: "Later talk", handoff: false, record: { imported: { on: STUDIO, at: "2026-10-14T10:00:00-05:00" }, label: "Video of 14 Oct, 10:00 (Mac Studio)", archived: { at: "2026-10-15T09:00:00-05:00" } } });
    assert.ok(found.record.archived);
    assert.deepEqual(runStart(t), { owed: [LATER_ID], released: [] });
    assert.equal(pendingOf(t, LATER_ID).stage, "upload");
    assert.equal(existsSync(join(found.video, "Later talk.mov")), true);
    t.done();
  });
  for (const when of ["before its upload was owed", "with its release owed"]) {
    it(`keeps the Mac's copy of a handed-off video archived ${when}, uploads it, and releases it once it is unarchived`, () => {
      const t = world();
      startMark(t.home, FROM);
      const archived = { at: "2026-10-14T14:00:00-05:00", by: "Sallie Ogden", on: STUDIO };
      const early = when === "before its upload was owed";
      const found = local(t, { id: LATER_ID, name: LATER_FOLDER, stem: "Later talk", record: { imported: { on: STUDIO, at: "2026-10-14T10:00:00-05:00" }, label: "Video of 14 Oct, 10:00 (Mac Studio)", ...(early ? { archived } : {}) } });
      const mac = join(found.video, "Later talk.mov");
      const again = (over) => writeRecord(found, reread(found).rev + 1, { ...reread(found), ...over });
      assert.deepEqual(runStart(t), early ? { owed: [LATER_ID], released: [] } : { owed: [], released: [LATER_ID] });
      look(t, depsOf(t), LATER_ID);
      if (!early) again({ archived });
      t.advance(LATE_CHECK_MS);
      look(t, depsOf(t, { uploaded: () => true }), LATER_ID);
      assert.equal(existsSync(mac), true, "archiving takes nothing off this Mac");
      assert.equal(pendingOf(t, LATER_ID), null);
      assert.equal(originalUploaded(t.home, reread(found)), true);
      assert.deepEqual(runStart(t), { owed: [], released: [] });
      again({ archived: null });
      assert.deepEqual(runStart(t), { owed: [], released: [LATER_ID] });
      look(t, depsOf(t, { uploaded: () => true }), LATER_ID);
      if (pendingOf(t, LATER_ID)) {
        t.advance(LATE_CHECK_MS);
        look(t, depsOf(t, { uploaded: () => true }), LATER_ID);
      }
      assert.equal(existsSync(mac), false, "released once it is unarchived");
      t.done();
    });
  }
  it("the run's start owes a missed upload, but not one from before L3", () => {
    const t = world();
    startMark(t.home, FROM);
    local(t, { handoff: false });
    const later = local(t, { id: LATER_ID, name: LATER_FOLDER, stem: "Later talk", handoff: false, record: { imported: { on: STUDIO, at: "2026-10-14T10:00:00-05:00" }, label: "Video of 14 Oct, 10:00 (Mac Studio)" } });
    // A video made from a plan, imported after L3 too, is not uploaded: its originals are its parts.
    const a = part(t, 1);
    const plan = planMade(t, [a]);
    writeRecord(plan, 2, { ...plan.record, finished: null, imported: { on: STUDIO, at: "2026-10-14T10:00:00-05:00" } });
    assert.deepEqual(runStart(t), { owed: [LATER_ID], released: [] });
    assert.equal(pendingOf(t, ID), null);
    assert.equal(pendingOf(t, PLAN_ID), null);
    assert.equal(pendingOf(t, a.id), null);
    const p = pendingOf(t, LATER_ID);
    assert.deepEqual([p.stage, p.owed, p.of, p.file, p.label, p.lastCopy], ["upload", true, { id: LATER_ID, name: LATER_FOLDER }, "Later talk.mov", nameIn(reread(later)), t.now()]);
    assert.equal(count(t, `${nameIn(reread(later))}: its recording is noted to go into Original files.`), 1);
    // Owed once: the next run's start finds its pending.
    assert.deepEqual(runStart(t), { owed: [], released: [] });
    t.done();
  });

  it("the run's start owes a missed release", () => {
    // Moved, handed off, its Mac copy still there, its pending lost: owed as the move left it, and released at its check.
    const t = world();
    const found = local(t);
    moveIt(t, found);
    const moved_ = reread(found);
    rmSync(join(pendingFolder(t.home), `original/${ID}.json`));
    // Handed off after L3 reached this Mac: one moved is owed by the same limit as one not moved.
    startMark(t.home, FROM);
    assert.deepEqual(runStart(t), { owed: [], released: [ID] });
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.rev, p.entries, p.macCopy], ["release", false, moved_.rev, [{ from: join(found.video, FILE), to: originalOf(found), bytes: moved_.local.original.bytes }], { size: moved_.local.original.bytes, mtimeMs: moved_.local.original.mtimeMs }]);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(pendingOf(t), null);
    t.done();
    // Not moved, handed off after L3 reached this Mac (a hand-off writer stopped before it owed): owed, moved and released.
    const u = world();
    const other = local(u);
    startMark(u.home, FROM);
    assert.deepEqual(runStart(u), { owed: [], released: [ID] });
    assert.deepEqual([pendingOf(u).stage, pendingOf(u).owed], ["release", true]);
    look(u, depsOf(u));
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u));
    assert.equal(existsSync(join(other.video, FILE)), false);
    assert.equal(textOf(originalOf(other)), RECORDING);
    u.done();
    // A part whose plan's video was handed off after L3: owed for that video.
    const v = world();
    const a = part(v, 1);
    const plan = planMade(v, [a]);
    startMark(v.home, FROM);
    assert.deepEqual(runStart(v), { owed: [], released: [a.id] });
    assert.deepEqual(pendingOf(v, a.id).of, { id: PLAN_ID, name: plan.name });
    assert.equal(pendingOf(v, PLAN_ID), null);
    v.done();
  });

  it("the run's start owes the release of a part whose words matched a session, once its plan's video is handed off", () => {
    const t = world();
    const a = part(t, 1, { match: SESSION_ID });
    assert.equal(reread(a).answer.match, SESSION_ID);
    const plan = planMade(t, [a]);
    startMark(t.home, FROM);
    assert.deepEqual(runStart(t), { owed: [], released: [a.id] });
    const p = pendingOf(t, a.id);
    assert.deepEqual([p.stage, p.owed, p.of], ["release", true, { id: PLAN_ID, name: plan.name }]);
    t.done();
  });

  it("the run's start owes nothing for a session handed off before L3", () => {
    const t = world();
    const s = session(t);
    const clones = t.clones.length;
    // The first run: L3 reaches this Mac now, long after the session's hand-off.
    assert.deepEqual(runStart(t), { owed: [], released: [] });
    assert.equal(readOriginalsNote(t.home).from, t.now());
    assert.equal(pendingOf(t, SESSION_ID), null);
    assert.equal(existsSync(join(pendingFolder(t.home), "original")), false);
    assert.equal(t.clones.length, clones);
    assert.equal(existsSync(join(s.folder, "Original files")), false);
    assert.equal(existsSync(join(s.video, "Coaching call Jane Doe.mov")), true);
    // The same for a video handed off before L3, and for a part whose plan's video was.
    const u = world();
    local(u);
    const a = part(u, 1);
    planMade(u, [a]);
    assert.deepEqual(runStart(u), { owed: [], released: [] });
    assert.equal(existsSync(join(pendingFolder(u.home), "original")), false);
    u.done();
    t.done();
  });

  it("a recording moved before L3, its video now a session and its copy in Original files removed, gets no clone and keeps its Mac copy", () => {
    // Moved at a hand-off before L3; the old check put its release away when the video became a session, and kept the Mac's copy; Jason then
    // removed the copy in Original files by hand.
    const t = world();
    const found = local(t);
    moveIt(t, found);
    rmSync(join(pendingFolder(t.home), `original/${ID}.json`));
    writeRecord(found, 4, sessionRecord(found));
    rmSync(originalOf(found));
    const clones = t.clones.length;
    // The first run with L3: it reaches this Mac now, long after that hand-off.
    assert.deepEqual(runStart(t), { owed: [], released: [] });
    assert.equal(pendingOf(t), null);
    t.advance(LATE_CHECK_MS);
    assert.deepEqual(runStart(t), { owed: [], released: [] });
    assert.equal(t.clones.length, clones);
    assert.equal(existsSync(originalOf(found)), false);
    assert.equal(textOf(found.video, FILE), RECORDING);
    t.done();
  });

  it("a release a check put away on purpose, keeping the Mac's copy, is not owed again at the next run's start", () => {
    const KEPT = `${SHOWN}: its recording on this Mac changed after it was copied into Original files, so it is kept on this Mac.`;
    const STAYS = `${SHOWN}: its recording could not be taken off this Mac (EACCES), so it stays there.`;
    // The Mac's copy changed after the move: the check keeps it.
    const t = world();
    startMark(t.home, FROM);
    const found = local(t);
    moveIt(t, found);
    utimesSync(join(found.video, FILE), new Date(t.now() + 5000), new Date(t.now() + 5000));
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(count(t, KEPT), 1);
    assert.equal(pendingOf(t), null);
    for (let run = 0; run < 2; run += 1) {
      assert.deepEqual(runStart(t), { owed: [], released: [] });
      assert.equal(pendingOf(t), null);
      t.advance(LATE_CHECK_MS);
    }
    assert.equal(count(t, KEPT), 1);
    assert.equal(textOf(found.video, FILE), RECORDING);
    // A copy kept because it changed is kept for good: a day later, its release is still not owed.
    t.advance(DAY);
    assert.deepEqual(runStart(t), { owed: [], released: [] });
    assert.equal(pendingOf(t), null);
    t.done();
    // The Mac's copy could not be taken off (a folder she locked): the check keeps it, and its release is not owed again for a day from then, even
    // with the folder open. After a day it is owed once more, and the folder now open, the Mac's copy is taken off.
    const u = world();
    startMark(u.home, FROM);
    const other = local(u);
    moveIt(u, other);
    u.advance(LATE_CHECK_MS);
    chmodSync(other.video, 0o555);
    try {
      look(u, depsOf(u));
    } finally {
      chmodSync(other.video, 0o755);
    }
    assert.equal(count(u, STAYS), 1, u.logs.join("\n"));
    assert.equal(pendingOf(u), null);
    const lockedAt = u.now();
    for (let run = 0; run < 2; run += 1) {
      assert.deepEqual(runStart(u), { owed: [], released: [] });
      assert.equal(pendingOf(u), null);
      u.advance(LATE_CHECK_MS);
    }
    assert.equal(textOf(other.video, FILE), RECORDING);
    // Just short of a day from when it was kept: not owed.
    u.advance(lockedAt + DAY - 1 - u.now());
    assert.deepEqual(runStart(u), { owed: [], released: [] });
    assert.equal(pendingOf(u), null);
    // A day from then: owed once more, and released at its check.
    u.advance(1);
    assert.deepEqual(runStart(u), { owed: [], released: [ID] });
    assert.equal(pendingOf(u).stage, "release");
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u));
    assert.equal(existsSync(join(other.video, FILE)), false, u.logs.join("\n"));
    assert.equal(pendingOf(u), null);
    u.done();
  });

  it("is made at the run's start: from is marked at the first run, and what a hand-off or an import missed after it is owed", async () => {
    const t = world();
    const drop = join(t.dir, "a drop folder of this test");
    mkdirSync(drop, { recursive: true });
    // The original checks are left out of these runs, so the pendings the run's start writes are seen as it wrote them.
    const deps = { episode: { root: t.root, machine: STUDIO, home: t.home }, clock: () => t.now(), wait: async () => {}, keepAwake: () => {}, log: (line) => t.logs.push(line), notify: (text) => t.notices.push(text), isWhole: () => true, onlineOnly: () => true, readThrough: async () => {}, checks: { original: null } };
    await filing.importEpisodes(drop, deps, async () => assert.fail("nothing is waiting"));
    assert.equal(readOriginalsNote(t.home).from, t.now());
    // Since then: a video moved and handed off, whose hand-off writer stopped before it owed its release; and a video imported, whose upload was not owed.
    const AFTER = new Date(t.now() + 60 * 60 * 1000).toISOString();
    const found = local(t, { record: { finished: { ...FINISHED("Pricing talk"), at: AFTER } } });
    moveIt(t, found);
    rmSync(join(pendingFolder(t.home), `original/${ID}.json`));
    const later = local(t, { id: LATER_ID, name: LATER_FOLDER, stem: "Later talk", handoff: false, record: { imported: { on: STUDIO, at: AFTER }, label: "Video of 14 Oct, 10:00 (Mac Studio)" } });
    t.logs = [];
    await filing.importEpisodes(drop, deps, async () => assert.fail("nothing is waiting"));
    assert.deepEqual([pendingOf(t, ID).stage, pendingOf(t, ID).owed], ["release", false]);
    assert.deepEqual([pendingOf(t, LATER_ID).stage, pendingOf(t, LATER_ID).owed], ["upload", true]);
    for (const one of [found, later]) assert.equal(count(t, `${nameIn(reread(one))}: its recording is noted to go into Original files.`), 1, t.logs.join("\n"));
    t.done();
  });

  it("writes from once, at the first run", () => {
    const t = world();
    assert.equal(readOriginalsNote(t.home).from, null);
    const first = t.now();
    runStart(t);
    assert.equal(readOriginalsNote(t.home).from, first);
    t.advance(60 * 60 * 1000);
    runStart(t);
    assert.equal(readOriginalsNote(t.home).from, first);
    // What is noted uploaded is kept, and `from` is kept by a later note.
    noteUploaded(t.home, ID, 13, t.now());
    assert.deepEqual(readOriginalsNote(t.home), { version: 1, from: first, uploaded: { [ID]: { bytes: 13, at: t.now() } }, kept: {} });
    assert.equal(startMark(t.home, t.now() + 1), first);
    assert.deepEqual(readOriginalsNote(t.home).uploaded, { [ID]: { bytes: 13, at: t.now() } });
    t.done();
  });
});

describe("L3: a session's original stays online-only on the other Macs (keepOthersOnline)", () => {
  const MARK = { marked: "2026-10-14T08:00:00-05:00", on: MACBOOK, teachings: null, cleared: null };
  const CLEARED = { ...MARK, cleared: { at: "2026-10-14T10:00:00-05:00", on: MACBOOK, to: "raw", confirmed: "dialog" } };
  const SESSION_ON = { kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: "Session, 2026-10-14", placeholder: false }, session: MARK };
  /** An episode kept on `on` whose record lists its recording in Original files, which Dropbox holds (unless `listed` is false: the record lists none). */
  const kept = (t, { id, name, stem, record = {}, on = MACBOOK, listed = true, own } = {}) => {
    const found = local(t, { id, name, stem, record, on, ...(own ? { own } : {}) });
    if (!listed) return found;
    mkdirSync(join(found.folder, "Original files"), { recursive: true });
    writeFileSync(originalOf(found), RECORDING);
    writeRecord(found, 3, { ...found.record, files: { ...found.record.files, [`Original files/${found.file}`]: Buffer.byteLength(RECORDING) } });
    return { ...found, record: reread(found) };
  };
  const keep = (t, over = {}) => keepOthersOnline({ episode: { root: t.root, machine: STUDIO, home: t.home }, isWhole: () => true, log: (line) => t.logs.push(line), tools: {}, ...over });
  const recordsOf = (found) => readdirSync(join(found.folder, "record")).sort();

  it("asks for the original on another Mac of a session, its mark cleared or not, of a video held beside one, and (Claude's call) of a video whose words matched one", () => {
    const t = world();
    // A session kept on the MacBook; one whose mark is cleared; a video held beside a session (a version of it): Jason's answer C, with its default (call 8).
    // A video whose words matched one: Claude's call, for Jason to overturn.
    const s = kept(t, { id: SESSION_ID, name: SESSION_FOLDER, stem: "Coaching call Jane Doe", record: SESSION_ON });
    const cleared = kept(t, { id: "e-20261014-cccccc", name: "2026-10-14 Cleared call (MacBook)", stem: "Cleared call", record: { kind: "raw", session: CLEARED } });
    const held = kept(t, { id: "e-20261014-dddddd", name: "2026-10-14 Jane Doe pricing (MacBook)", stem: "Jane Doe pricing", record: { versionOf: SESSION_ID } });
    const matched = kept(t, { id: "e-20261014-eeeeee", name: "2026-10-14 Matched talk (MacBook)", stem: "Matched talk", record: { answer: { ...ANSWERED, match: SESSION_ID } } });
    const asked = [];
    const done = keep(t, { onlineOnly: (path) => { asked.push(path); return true; } });
    assert.deepEqual(done, { asked: 4 });
    assert.deepEqual(asked.sort(), [s, cleared, held, matched].map(originalOf).sort());
    for (const one of [s, cleared, held, matched]) assert.equal(count(t, `${nameIn(one.record)}: its recording in Original files is kept online-only on this Mac.`), 1);
    assert.deepEqual(t.notices, []);
    t.done();
  });

  it("leaves this Mac's own and non-session originals alone", () => {
    const t = world();
    // A session kept on this Mac; a video on the MacBook that is no session and held beside none; a session on the MacBook whose record lists no
    // copy in Original files; a session from before the switch, kept in Dropbox.
    kept(t, { id: SESSION_ID, name: SESSION_FOLDER, stem: "Coaching call Jane Doe", record: { ...SESSION_ON, session: { ...MARK, on: STUDIO } }, on: STUDIO });
    kept(t, { id: ID, name: FOLDER, stem: "Pricing talk" });
    kept(t, { id: "e-20261014-cccccc", name: "2026-10-14 Unlisted call (MacBook)", stem: "Unlisted call", record: SESSION_ON, listed: false });
    kept(t, { id: "e-20261014-dddddd", name: "2026-10-14 Old call (MacBook)", stem: "Old call", record: SESSION_ON, on: null });
    const asked = [];
    assert.deepEqual(keep(t, { onlineOnly: (path) => { asked.push(path); return true; } }), { asked: 0 });
    assert.deepEqual(asked, []);
    assert.deepEqual(t.logs, []);
    t.done();
  });

  it("never asks for one that is already online-only", () => {
    const t = world();
    const s = kept(t, { id: SESSION_ID, name: SESSION_FOLDER, stem: "Coaching call Jane Doe", record: SESSION_ON });
    const looked = [];
    const asked = [];
    assert.deepEqual(keep(t, { isWhole: (path) => { looked.push(path); return false; }, onlineOnly: (path) => { asked.push(path); return true; } }), { asked: 0 });
    assert.deepEqual(looked, [originalOf(s)]);
    assert.deepEqual(asked, []);
    // Nor for one Dropbox has not brought down at all: Dropbox's own isWhole is false for a file that is not there.
    rmSync(originalOf(s));
    assert.deepEqual(keep(t, { isWhole: undefined, onlineOnly: (path) => { asked.push(path); return true; } }), { asked: 0 });
    assert.deepEqual(asked, []);
    // A whole copy is asked for, by Dropbox's own isWhole, once in a run.
    writeFileSync(originalOf(s), RECORDING);
    assert.deepEqual(keep(t, { isWhole: undefined, onlineOnly: (path) => { asked.push(path); return true; } }), { asked: 1 });
    assert.deepEqual(asked, [originalOf(s)]);
    t.done();
  });

  it("logs by label only", () => {
    const CLIENT = "ZZCLIENTZZ";
    const t = world();
    const client = (id, n) => {
      const stem = `Coaching call ${CLIENT} ${n}`;
      return kept(t, {
        id, name: `2026-10-14 Coaching call ${CLIENT} ${n} (MacBook)`, stem, own: { ...OWN(stem), [`${stem}.vtt`]: "WEBVTT\n" },
        record: { ...SESSION_ON, label: `Video of 14 Oct, 1${n}:00 (MacBook)`, name: { text: `Session with ${CLIENT} ${n}`, placeholder: false } }
      });
    };
    const made = client("e-20261014-cccc01", 1);
    const refused = client("e-20261014-cccc02", 2);
    const threw = client("e-20261014-cccc03", 3);
    const before = [made, refused, threw].map(recordsOf);
    const onlineOnly = (path, said) => {
      if (path === originalOf(made)) return true;
      if (path === originalOf(refused)) {
        said(`${path} could not be made online-only`);
        return false;
      }
      throw new Error(`${path} is in use`);
    };
    assert.deepEqual(keep(t, { onlineOnly }), { asked: 3 });
    assert.equal(count(t, `${nameIn(made.record)}: its recording in Original files is kept online-only on this Mac.`), 1);
    for (const one of [refused, threw]) assert.equal(count(t, `${nameIn(one.record)}: its recording in Original files could not be made online-only on this Mac; it is asked again at its next run.`), 1, t.logs.join("\n"));
    assert.equal(t.logs.length, 3, t.logs.join("\n"));
    for (const line of t.logs) assert.doesNotMatch(line, /ZZCLIENTZZ/);
    // It never posts a notice, and it writes no record and no pending.
    assert.deepEqual(t.notices, []);
    assert.deepEqual([made, refused, threw].map(recordsOf), before);
    assert.equal(existsSync(pendingFolder(t.home)), false);
    t.done();
  });

  it("is asked at the run's start, and a copy that cannot be looked at there is logged by the label", async () => {
    const t = world();
    const s = kept(t, { id: SESSION_ID, name: SESSION_FOLDER, stem: "Coaching call Jane Doe", record: SESSION_ON });
    const drop = join(t.home, "a drop folder of this test");
    mkdirSync(drop, { recursive: true });
    const asked = [];
    const deps = { episode: { root: t.root, machine: STUDIO, home: t.home }, clock: () => t.now(), wait: async () => {}, keepAwake: () => {}, log: (line) => t.logs.push(line), isWhole: () => true, onlineOnly: (path) => { asked.push(path); return true; } };
    await filing.importEpisodes(drop, deps, async () => assert.fail("nothing is waiting"));
    assert.deepEqual(asked, [originalOf(s)]);
    // The run's start says how many it asked for.
    assert.equal(count(t, "Recordings in Original files that another Mac took in, asked to stay online-only on this Mac: 1."), 1, t.logs.join("\n"));
    // A copy whose look throws: the run goes on, and its line names the video by its label alone.
    const lines = [];
    await filing.importEpisodes(drop, { ...deps, log: (line) => lines.push(line), isWhole: () => { throw Object.assign(new Error(`${originalOf(s)} is unreadable`), { code: "EIO" }); } }, async () => assert.fail("nothing is waiting"));
    assert.ok(lines.some((l) => l.startsWith(`${nameIn(s.record)}: its recording in Original files could not be made online-only on this Mac`)), lines.join("\n"));
    for (const line of lines) assert.ok(!line.includes("Coaching call"), line);
    t.done();
  });
});

describe("L3: the upload waits for Jason's word and for Dropbox, with one notice (Task 8)", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  /** The line a check says while the word is not current, and while BRIMM Video's folder is gone: by the label, ending so. */
  const WORD_LINE = ": its recording stays on this Mac for now: Jason's check of Dropbox is not current. It is looked at again at the next run.";
  const GONE_LINE = ": its recording stays on this Mac for now: BRIMM Video's folder in Dropbox can't be found. It is looked at again later.";
  const said = (t, end) => t.logs.filter((l) => l.endsWith(end)).length;
  const told = (t) => readAccess(t.home).told.originals;
  /** The launch agent's run on world() `t`, at its clock: the run's start, its checks and its loop, with nothing in its drop folder. The flag says
      uploaded, so a copy made is put away in the run. */
  const runOf = async (t, over = {}) => {
    const drop = join(t.dir, "a drop folder of this test");
    mkdirSync(drop, { recursive: true });
    let now = t.now();
    await filing.importEpisodes(drop, {
      episode: { root: t.root, machine: STUDIO, home: t.home }, clock: () => now, wait: async (ms) => { now += ms; }, keepAwake: () => {},
      log: (line) => t.logs.push(line), notify: (text) => t.notices.push(text), alive: (pid) => pid === process.pid, clone: t.ctx.deps.clone, sameDisk: () => true,
      commit: "c709b57", isWhole: () => true, readThrough: async () => {}, uploaded: () => true, onlineOnly: () => true, ...over
    }, async () => assert.fail("nothing is waiting"));
    return now;
  };
  /** Whatever is in the folder `dir` (none when it is not there), sorted. */
  const names = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
  /** What `fn` lists with readdirSync of a path under `under`, while it runs. */
  const listsUnder = (under, fn) => {
    const real = fs.readdirSync;
    const seen = [];
    fs.readdirSync = (path, ...rest) => {
      if (String(path).startsWith(under)) seen.push(String(path));
      return real(path, ...rest);
    };
    syncBuiltinESMExports();
    try {
      fn();
    } finally {
      fs.readdirSync = real;
      syncBuiltinESMExports();
    }
    return seen;
  };

  for (const [state, make] of [
    ["none", (t) => takeWord(t.root)],
    ["lapsed", (t) => giveWord(t.root, t.now() - 91 * DAY_MS)],
    ["unread", (t) => ({ isWhole: (path) => path !== wordFile(t.root) })],
    ["conflicted", (t) => writeFileSync(join(dirname(wordFile(t.root)), "dropbox-word (Jason's conflicted copy 2026-10-20).json"), "{}")],
    ["future", (t) => giveWord(t.root, t.now() + DAY_MS)]
  ]) {
    it(`waits for Jason's word: no clone, one notice, the pending kept (${state})`, async () => {
      const t = world();
      const found = local(t, { handoff: false });
      oweUpload(t, found);
      const over = make(t) || {};
      const clones = t.clones.length;
      for (let run = 0; run < 3; run += 1) {
        look(t, depsOf(t, over));
        t.advance(LATE_CHECK_MS);
      }
      assert.deepEqual(t.notices, [ORIGINALS_WAIT.word]);
      assert.equal(t.clones.length, clones);
      assert.equal(existsSync(join(found.folder, "Original files")), false);
      assert.equal(reread(found).rev, found.record.rev);
      const p = pendingOf(t);
      assert.deepEqual([p.stage, p.owed, p.problem, p.nextLook], ["upload", true, undefined, undefined]);
      assert.ok(Number.isFinite(p.lookUntil) && p.lookUntil < t.now(), JSON.stringify(p));
      assert.equal(said(t, WORD_LINE), 3, t.logs.join("\n"));
      assert.deepEqual(t.logs.filter((l) => l.endsWith(WORD_LINE)), Array(3).fill(`${SHOWN}${WORD_LINE}`));
      assert.equal(told(t).key, "word");
      // Given now: the next run's start clones it, and the notice's mark is taken away.
      takeWord(t.root);
      giveWord(t.root, t.now());
      await runOf(t);
      assert.equal(textOf(originalOf(found)), RECORDING);
      assert.equal(told(t), undefined);
      assert.deepEqual(t.notices, [ORIGINALS_WAIT.word]);
      t.done();
    });
  }

  it("posts one notice when Dropbox is gone before the check, and makes no folder", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    rmSync(t.root, { recursive: true, force: true });
    const listed = listsUnder(t.root, () => {
      look(t, depsOf(t));
      t.advance(WAIT_LOOK_MS);
      look(t, depsOf(t));
    });
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.gone]);
    assert.equal(existsSync(t.root), false, "no BRIMM Video, Episodes or Original files folder is made");
    // Step 1's look at Episodes is never reached.
    assert.deepEqual(listed, []);
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.problem, p.nextLook], ["upload", true, undefined, t.now() + WAIT_LOOK_MS]);
    assert.ok(Number.isFinite(p.lookUntil));
    assert.deepEqual(t.logs.filter((l) => l.endsWith(GONE_LINE)), Array(2).fill(`Video of 14 Oct, 09:00 (Mac Studio)${GONE_LINE}`));
    assert.equal(told(t).key, "gone");
    t.done();
  });

  it("makes no folder when Dropbox has gone between the look and the clone", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    const there = names(t.dir);
    // Dropbox signs out once step 1 has looked at Episodes: BRIMM Video's folder goes with it.
    let seen = false;
    const real = fs.readdirSync;
    fs.readdirSync = (path, ...rest) => {
      if (String(path) === episodesFolder(t.root)) seen = true;
      return real(path, ...rest);
    };
    syncBuiltinESMExports();
    try {
      look(t, depsOf(t, { rootGone: (root) => {
        if (!seen) return false;
        rmSync(root, { recursive: true, force: true });
        return true;
      } }));
    } finally {
      fs.readdirSync = real;
      syncBuiltinESMExports();
    }
    assert.ok(seen, "step 1 looked at Episodes");
    assert.ok(there.includes("BRIMM Video"));
    assert.deepEqual(names(t.dir), there.filter((n) => n !== "BRIMM Video"), "nothing is made under BRIMM Video's parent");
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.problem], ["upload", true, undefined]);
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.gone]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
  });

  it("makes no folder when the episode's folder goes between the look and the clone, or the put-back", () => {
    const FOLDER_LATER = ": its check waits: its folder in Episodes cannot be read now. It is looked at again later.";
    /** A rootGone that stays false, and takes the episode's folder away at its second ask: after step 1's look, at the look before the upload. */
    const goesAway = (found) => {
      let asks = 0;
      return () => {
        if ((asks += 1) === 2) rmSync(found.folder, { recursive: true, force: true });
        return false;
      };
    };
    // The move.
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    look(t, depsOf(t, { rootGone: goesAway(found) }));
    assert.equal(existsSync(found.folder), false, "the episode's folder is not made again");
    assert.ok(!t.clones.some(([, to]) => to === originalOf(found)));
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.problem], ["upload", true, undefined]);
    assert.equal(t.logs.filter((l) => l.endsWith(FOLDER_LATER)).length, 1, t.logs.join("\n"));
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
    // The put-back of a copy Dropbox lost.
    const u = world();
    const other = local(u);
    moveIt(u, other);
    rmSync(originalOf(other));
    const clones = u.clones.length;
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u, { rootGone: goesAway(other) }));
    assert.equal(existsSync(other.folder), false, "the episode's folder is not made again");
    assert.equal(u.clones.length, clones);
    const q = pendingOf(u);
    assert.deepEqual([q.stage, q.owed, q.problem], ["release", false, undefined]);
    assert.equal(u.logs.filter((l) => l.endsWith(FOLDER_LATER)).length, 1, u.logs.join("\n"));
    assert.equal(textOf(other.video, FILE), RECORDING);
    u.done();
  });

  it("clears the notice's mark once a clone or a put-back is made, so that the next wait is told", () => {
    const SECOND_ID = "e-20261014-dddddd";
    const second = (t) => {
      const found = local(t, { id: SECOND_ID, name: "2026-10-14 Second talk (Mac Studio)", stem: "Second talk", handoff: false, record: { label: "Video of 14 Oct, 10:00 (Mac Studio)" } });
      oweUpload(t, found);
      return found;
    };
    // The move: Dropbox is gone at the first look, back at the next, which clones.
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    look(t, depsOf(t, { rootGone: () => true }));
    assert.equal(told(t).key, "gone");
    look(t, depsOf(t));
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(told(t), undefined);
    // Dropbox goes again in the same run: the next upload's wait is told.
    second(t);
    look(t, depsOf(t, { rootGone: () => true }), SECOND_ID);
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.gone, ORIGINALS_WAIT.gone]);
    t.done();
    // The put-back: Dropbox is gone at the release's look, back at the next, which puts the lost copy back.
    const u = world();
    const other = local(u);
    moveIt(u, other);
    rmSync(originalOf(other));
    u.advance(LATE_CHECK_MS);
    look(u, depsOf(u, { rootGone: () => true }));
    assert.equal(told(u).key, "gone");
    look(u, depsOf(u, { uploaded: () => null }));
    assert.equal(textOf(originalOf(other)), RECORDING);
    assert.equal(told(u), undefined);
    second(u);
    look(u, depsOf(u, { rootGone: () => true }), SECOND_ID);
    assert.deepEqual(u.notices, [ORIGINALS_WAIT.gone, ORIGINALS_WAIT.gone]);
    u.done();
  });

  it("takes the clone away when Dropbox goes before the record write", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    const records = names(join(found.folder, "record"));
    // Dropbox is said gone once the clone is made: just before the record is written.
    look(t, depsOf(t, { rootGone: () => existsSync(originalOf(found)) }));
    assert.equal(existsSync(originalOf(found)), false, "the clone is taken away");
    assert.ok(t.clones.some(([, to]) => to === originalOf(found)), "it was made");
    assert.deepEqual(names(join(found.folder, "record")), records, "no record is written");
    assert.equal(reread(found).rev, found.record.rev);
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.problem], ["upload", true, undefined]);
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.gone]);
    assert.equal(existsSync(join(found.video, FILE)), true);
    t.done();
  });

  it("says nothing more when the import has just said Dropbox is gone", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    const note = readAccess(t.home);
    writeAccess(t.home, { ...note, told: { ...note.told, root: { key: "gone", at: t.now() - 1000 } } });
    rmSync(t.root, { recursive: true, force: true });
    look(t, depsOf(t));
    assert.deepEqual(t.notices, []);
    assert.deepEqual(told(t), { key: "gone", at: t.now() });
    assert.equal(pendingOf(t).owed, true);
    t.done();
  });

  it("clears the mark at a run's start once Dropbox and the word are back", async () => {
    const t = world();
    const note = readAccess(t.home);
    writeAccess(t.home, { ...note, told: { ...note.told, originals: { key: "gone", at: t.now() - 1000 } } });
    await runOf(t);
    assert.equal(told(t), undefined);
    assert.deepEqual(t.notices, []);
    // The next outage is told.
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    rmSync(t.root, { recursive: true, force: true });
    look(t, depsOf(t));
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.gone]);
    t.done();
  });

  it("brings the word down once at the run's start", async () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    const asked = [];
    // The word's file is a placeholder on this Mac, and Dropbox does not bring it down: the read is refused.
    await runOf(t, {
      isWhole: (path) => path !== wordFile(t.root),
      readThrough: async (path) => {
        asked.push(path);
        throw Object.assign(new Error("timed out"), { code: "ETIMEDOUT" });
      }
    });
    assert.deepEqual(asked, [wordFile(t.root)]);
    // The run went on: its check was made, and waits for the word.
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.word]);
    assert.equal(pendingOf(t).owed, true);
    t.done();
  });

  it("a release deletes the Mac's copy while the word has lapsed", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    giveWord(t.root, t.now() - 91 * DAY_MS);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(count(t, TAKEN), 1);
    assert.equal(pendingOf(t), null);
    assert.deepEqual(t.notices, []);
    t.done();
  });

  it("a put-back waits for the word too", () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    rmSync(originalOf(found));
    takeWord(t.root);
    t.advance(LATE_CHECK_MS);
    look(t, depsOf(t));
    assert.equal(existsSync(originalOf(found)), false, "nothing is put back");
    assert.equal(textOf(found.video, FILE), RECORDING);
    const p = pendingOf(t);
    assert.deepEqual([p.stage, p.owed, p.problem, p.nextLook], ["release", false, undefined, undefined]);
    assert.deepEqual(t.notices, [ORIGINALS_WAIT.word]);
    // Given: the copy is put back.
    giveWord(t.root, t.now());
    look(t, depsOf(t, { uploaded: () => null }));
    assert.equal(textOf(originalOf(found)), RECORDING);
    assert.equal(told(t), undefined);
    t.done();
  });
});

describe("L3b: a poster is made before the release deletes the Mac's copy (Task 12)", () => {
  /** ffmpeg's stand-in: it writes its one frame, and notes whether the Mac's copy was still there. */
  const ffmpeg = (found, seen, { status = 0 } = {}) => (cmd, args) => {
    seen.push({ cmd, from: args[args.indexOf("-i") + 1], copy: existsSync(join(found.video, FILE)) });
    if (status === 0) writeFileSync(args[args.length - 1], "a JPEG");
    return { status };
  };
  /** A moved video whose release is now due: the check that deletes the Mac's copy is the next one. */
  const due = (t, found, deps) => {
    moveIt(t, found, deps);
    t.advance(LATE_CHECK_MS);
  };

  it("makes the poster from the Mac's copy, while it is still there, and then the copy is taken off", () => {
    const t = world();
    const found = local(t);
    const seen = [];
    const deps = depsOf(t, { tools: { ffmpeg: "FFMPEG" }, spawnSync: ffmpeg(found, seen) });
    due(t, found, deps);
    look(t, deps);
    assert.deepEqual(seen, [{ cmd: "FFMPEG", from: join(found.video, FILE), copy: true }]);
    assert.equal(existsSync(join(found.video, FILE)), false, "the copy is then taken off");
    assert.equal(textOf(posterPath(found.folder, reread(found))), "a JPEG");
    assert.equal(count(t, TAKEN), 1);
    // M-6: a poster's pending is kept, with its picture, so that its late check puts it back if Dropbox undoes it (the Mac's copy is gone by then).
    const kept = readEveryPending(t.home).filter((p) => p.kind === "poster");
    assert.deepEqual(kept.map((p) => [p.owed, p.entries.length]), [[false, 1]]);
    assert.deepEqual(readdirSync(runsFolder(t.home)).filter((n) => n.startsWith("poster-")), [basename(kept[0].work)], "its work folder is kept with it");
    assert.equal(reread(found).files["poster/" + reread(found).id + ".jpg"], undefined);
    t.done();
  });

  it("goes on with the release when the poster waits for the word or cannot be made, and says so by the label", () => {
    const t = world();
    const found = local(t);
    const seen = [];
    const deps = depsOf(t, { tools: { ffmpeg: "FFMPEG" }, spawnSync: ffmpeg(found, seen) });
    due(t, found, deps);
    takeWord(t.root);
    look(t, deps);
    assert.deepEqual(seen, [], "no word: no picture");
    assert.equal(existsSync(join(found.video, FILE)), false);
    assert.equal(count(t, TAKEN), 1);
    assert.equal(existsSync(join(found.folder, "poster")), false);
    assert.deepEqual(t.notices, [], "no notice from a release");
    assert.ok(t.logs.some((line) => line.startsWith(SHOWN) && line.includes("poster")), t.logs.join("\n"));
    const u = world();
    const other = local(u);
    const failed = [];
    const failing = depsOf(u, { tools: { ffmpeg: "FFMPEG" }, spawnSync: ffmpeg(other, failed, { status: 1 }) });
    due(u, other, failing);
    look(u, failing);
    assert.equal(failed.length, 1);
    assert.equal(existsSync(join(other.video, FILE)), false, "the release goes on");
    assert.equal(existsSync(join(other.folder, "poster", `${ID}.jpg`)), false);
    t.done();
    u.done();
  });

  it("makes none for a session, and none when there is one already", () => {
    const t = world();
    const s = session(t);
    const seen = [];
    const deps = depsOf(t, { tools: { ffmpeg: "FFMPEG" }, spawnSync: ffmpeg(s, seen) });
    moveIt(t, s, deps);
    t.advance(LATE_CHECK_MS);
    look(t, deps, s.id);
    assert.deepEqual(seen, []);
    assert.equal(existsSync(join(s.folder, "poster")), false);
    t.done();
    const u = world();
    const found = local(u);
    const had = depsOf(u, { tools: { ffmpeg: "FFMPEG" }, spawnSync: () => assert.fail("a poster was there already") });
    due(u, found, had);
    mkdirSync(join(found.folder, "poster"));
    writeFileSync(posterPath(found.folder, reread(found)), "there");
    look(u, had);
    assert.equal(textOf(posterPath(found.folder, reread(found))), "there");
    u.done();
  });
});

describe("L4c: the record after a delete from Dropbox, and its undoing", () => {
  const ctxOf = (t) => ({ home: t.home, machine: STUDIO, now: () => t.now(), deps: t.ctx.deps });
  /** A video whose recording has moved: in Original files and in the Mac's folder, both listed. */
  const movedVideo = () => {
    const t = world();
    const found = local(t);
    moveIt(t, found);
    return { t, found };
  };
  const write = (t, found, at = STAMP) => writeDeleted(ctxOf(t), { folder: found.folder, name: FOLDER, read: readEpisode(found.folder), at });
  const runs = (t) => (existsSync(runsFolder(t.home)) ? readdirSync(runsFolder(t.home)) : []);

  it("marks the record and takes its listing in Original files off, leaving the Mac's copy listed while it is there, and nothing then refuses", () => {
    const { t, found } = movedVideo();
    const read = readEpisode(found.folder);
    const before = runs(t);
    const next = write(t, found);
    assert.deepEqual(next.originalDeleted, { at: STAMP });
    assert.equal(Object.hasOwn(next.files, `Original files/${FILE}`), false);
    assert.equal(Object.hasOwn(next.files, FILE), true);
    assert.deepEqual([next.local, next.video, next.version, next.rev], [read.record.local, read.record.video, 6, read.record.rev + 1]);
    assert.deepEqual(reread(found), next);
    assert.deepEqual(runs(t), before, "its work folder is taken away");
    assert.equal(moved(next), true, "no upload is owed again");
    rmSync(originalOf(found));
    assert.deepEqual(fileProblems(found.folder, next, { machine: STUDIO, localFolder: found.video }), []);
    t.done();
  });

  it("takes the recording's own listing off too when the Mac's copy is gone, and nothing then refuses", () => {
    const { t, found } = movedVideo();
    rmSync(join(found.video, FILE));
    const next = write(t, found);
    assert.equal(Object.hasOwn(next.files, FILE), false);
    assert.equal(Object.hasOwn(next.files, `Original files/${FILE}`), false);
    rmSync(originalOf(found));
    assert.deepEqual(fileProblems(found.folder, next, { machine: STUDIO, localFolder: found.video }), []);
    t.done();
  });

  it("leaves the recording listed when it cannot tell whether the Mac's copy is there", () => {
    const { t, found } = movedVideo();
    chmodSync(found.video, 0o000);
    try {
      const next = write(t, found);
      assert.equal(Object.hasOwn(next.files, FILE), true);
      assert.equal(Object.hasOwn(next.files, `Original files/${FILE}`), false);
    } finally {
      chmodSync(found.video, 0o755);
    }
    t.done();
  });

  it("writes nothing, with writeEpisode's own code, over a record written since it was read", () => {
    const { t, found } = movedVideo();
    const read = readEpisode(found.folder);
    writeRecord(found, read.record.rev + 1, read.record);
    const before = runs(t);
    assert.throws(() => writeDeleted(ctxOf(t), { folder: found.folder, name: FOLDER, read, at: STAMP }), { code: "CHANGED" });
    assert.equal(Object.hasOwn(reread(found), "originalDeleted"), false);
    assert.deepEqual(runs(t), before);
    t.done();
  });

  it("puts the listings back as they were, with no mark where there was none and an earlier mark where there was one", () => {
    const { t, found } = movedVideo();
    const was = reread(found);
    write(t, found);
    const back = writeUndeleted(ctxOf(t), { folder: found.folder, name: FOLDER, read: readEpisode(found.folder), was });
    assert.deepEqual([back.files, back.rev, Object.hasOwn(back, "originalDeleted")], [was.files, was.rev + 2, false]);
    const earlier = { at: "2026-10-01T10:00:00-05:00" };
    writeRecord(found, back.rev + 1, { ...back, originalDeleted: earlier });
    const was2 = reread(found);
    write(t, found);
    const again = writeUndeleted(ctxOf(t), { folder: found.folder, name: FOLDER, read: readEpisode(found.folder), was: was2 });
    assert.deepEqual([again.originalDeleted, again.files], [earlier, was2.files]);
    assert.deepEqual(reread(found), again);
    t.done();
  });
});

/** The three ways a deleted video can be left (plan L4c, Task 2): as `take` leaves it; with its record as it was before (an older Studio's resolve, or
    Dropbox taking the mark back), so that this Mac's note alone says it was deleted; and with the mark in the record and no note, as another Mac has it. */
const STATES = ["after the delete", "by the note alone", "by the record alone"];
/** Delete `found`'s recording and leave it as `state` says. */
function leftDeleted(t, found, state = STATES[0]) {
  const before = reread(found);
  deleted(t, found);
  if (state === "by the note alone") writeRecord(found, reread(found).rev + 1, before);
  if (state === "by the record alone") rmSync(deletedNote(t.home));
}
const originalPendings = (t) => filing.readPendingsOf(t.home, "original");
const PURPOSED = `${SHOWN}: its recording was deleted from Dropbox on purpose, so nothing is copied into Original files or taken off this Mac.`;
const DAYS_200 = 200 * 24 * 3600 * 1000;

describe("L4c: nothing puts a deleted recording back", () => {
  for (const state of STATES) {
    for (const stage of ["upload", "release"]) {
      for (const already of ["before the move", "after the move"]) {
        it(`puts a deleted recording back at neither stage, and puts its pending away: ${stage}, ${already}, ${state}`, () => {
          // What the same look does for the video not deleted: it copies the recording in, or (the release, moved) takes the Mac's copy off.
          const u = world();
          const plain = local(u);
          if (stage === "upload") oweUpload(u, plain);
          else releaseOriginals(u.ctx2, plain);
          if (already === "after the move") look(u, depsOf(u));
          const cloned = u.clones.length;
          look(u, depsOf(u));
          if (already === "before the move") assert.equal(u.clones.length > cloned, true, "it is copied in");
          else assert.equal(existsSync(join(plain.video, FILE)), false, "the Mac's copy is taken off");
          u.done();

          const t = world();
          const found = local(t);
          if (stage === "upload") oweUpload(t, found);
          else releaseOriginals(t.ctx2, found);
          if (already === "after the move") look(t, depsOf(t));
          leftDeleted(t, found, state);
          const mine = readFileSync(join(found.video, FILE));
          const clones = t.clones.length;
          t.logs = [];
          look(t, depsOf(t));
          assert.equal(t.clones.length, clones, "nothing is copied");
          assert.equal(existsSync(originalOf(found)), false);
          assert.equal(pendingOf(t), null);
          assert.deepEqual(originalPendings(t), []);
          assert.deepEqual(readFileSync(join(found.video, FILE)), mine);
          assert.ok(t.logs.includes(PURPOSED), t.logs.join("\n"));
          assert.deepEqual(t.notices, []);
          t.done();
        });
      }
    }

    it(`owes no release at the hand-off of a deleted recording, and the Mac's copy stays: ${state}`, () => {
      const u = world();
      const plain = local(u);
      assert.deepEqual(releaseOriginals(u.ctx2, plain), { owed: [ID] });
      u.done();
      const t = world();
      const found = local(t);
      leftDeleted(t, found, state);
      assert.deepEqual(releaseOriginals(t.ctx2, { folder: found.folder, record: reread(found) }), { owed: [] });
      assert.deepEqual(originalPendings(t), []);
      assert.deepEqual(t.kicks, []);
      assert.equal(readFileSync(join(found.video, FILE), "utf8"), RECORDING);
      t.done();
    });

    it(`owes no release of a deleted part at its plan's video's hand-off, and its other parts' as ever: ${state}`, () => {
      const t = world();
      const one = part(t, 1);
      const two = part(t, 2);
      const video = planMade(t, [one, two]);
      leftDeleted(t, one, state);
      assert.deepEqual(releaseOriginals(t.ctx2, video), { owed: [two.record.id] });
      t.done();
    });

    for (const handoff of [true, false]) {
      it(`owes nothing for a deleted recording at a run's start, 200 days on, handed off or not, or when the Dropbox word is given again: ${handoff ? "handed off" : "not handed off"}, ${state}`, () => {
        const run = (t) => {
          startMark(t.home, Date.parse("2026-10-14T00:00:00-05:00"));
          t.advance(DAYS_200);
          giveWord(t.root, t.now());
          return oweMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.now });
        };
        const u = world();
        local(u, { handoff });
        assert.deepEqual(run(u), handoff ? { owed: [], released: [ID] } : { owed: [ID], released: [] });
        u.done();
        const t = world();
        const found = local(t, { handoff });
        leftDeleted(t, found, state);
        assert.deepEqual(run(t), { owed: [], released: [] });
        assert.deepEqual(originalPendings(t), []);
        assert.equal(existsSync(originalOf(found)), false);
        assert.equal(readFileSync(join(found.video, FILE), "utf8"), RECORDING);
        t.done();
      });
    }
  }

  it("owes nothing for a recording that is back in Original files after her Delete", () => {
    const t = world();
    const found = local(t);
    leftDeleted(t, found);
    mkdirSync(dirname(originalOf(found)), { recursive: true });
    writeFileSync(originalOf(found), "back again");
    startMark(t.home, Date.parse("2026-10-14T00:00:00-05:00"));
    assert.deepEqual(releaseOriginals(t.ctx2, { folder: found.folder, record: reread(found) }), { owed: [] });
    assert.deepEqual(oweMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.now }), { owed: [], released: [] });
    oweUpload(t, found);
    look(t, depsOf(t));
    assert.deepEqual(originalPendings(t), []);
    assert.equal(readFileSync(originalOf(found), "utf8"), "back again");
    assert.equal(readFileSync(join(found.video, FILE), "utf8"), RECORDING);
    t.done();
  });

  it("the other Mac owes and copies nothing for a recording deleted on this one", () => {
    const t = world();
    const found = local(t);
    leftDeleted(t, found);
    const laptop = otherMac(t);
    const episode = { root: t.root, machine: "Sallie's laptop", home: laptop.home };
    assert.deepEqual(oweMissing({ episode, clock: t.now }), { owed: [], released: [] });
    assert.deepEqual(releaseOriginals({ ...t.ctx2, home: laptop.home, machine: "Sallie's laptop" }, { folder: found.folder, record: reread(found) }), { owed: [] });
    assert.deepEqual(keepOthersOnline({ episode, isWhole: (path) => existsSync(path), onlineOnly: () => assert.fail("nothing to ask for") }), { asked: 0 });
    assert.equal(existsSync(originalOf(found)), false);
    t.done();
  });

  it("asks a session's recording that came back to stay online-only on the other Mac", () => {
    const t = world();
    const s = session(t);
    mkdirSync(dirname(originalOf(s)), { recursive: true });
    writeFileSync(originalOf(s), RECORDING);
    writeRecord(s, 3, { ...reread(s), files: { ...reread(s).files, [`Original files/${s.file}`]: Buffer.byteLength(RECORDING) } });
    deleted(t, s);
    mkdirSync(dirname(originalOf(s)), { recursive: true });
    writeFileSync(originalOf(s), "back again");
    const asked = [];
    const episode = { root: t.root, machine: "Sallie's laptop", home: otherMac(t).home };
    assert.deepEqual(keepOthersOnline({ episode, isWhole: () => true, onlineOnly: (path) => (asked.push(path), true), log: (line) => t.logs.push(line) }), { asked: 1 });
    assert.deepEqual(asked, [originalOf(s)]);
    assert.ok(t.logs.every((line) => !line.includes("Jane") && !line.includes("Coaching")), t.logs.join("\n"));
    t.done();
  });
});

describe("L4c: the run's start marks a deleted video again (settleDeleted)", () => {
  const settle = (t, over = {}) => settleDeleted({
    episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.now, log: (line) => t.logs.push(line), notify: (text) => t.notices.push(text), alive: (pid) => pid === process.pid, ...over
  });
  const BACK = `its recording was marked as deleted from Dropbox again.`;
  const listing = (found) => `Original files/${found.file}`;
  const revsOf = (found) => readdirSync(join(found.folder, "record")).length;
  const marked = (t, found) => {
    const record = reread(found);
    assert.deepEqual(record.originalDeleted, { at: STAMP });
    assert.equal(record.files[listing(found)], undefined);
    assert.equal(readDeletedNote(t.home).videos[found.id].rev, record.rev);
    assert.deepEqual(fileProblems(found.folder, record, { machine: STUDIO, localFolder: found.video }), []);
  };

  it("does nothing, and reads nothing of Episodes, when the note names nothing", () => {
    const t = world();
    const found = local(t);
    assert.deepEqual(settle(t), { settled: [] });
    assert.equal(revsOf(found), 2);
    t.done();
  });

  it("marks it again at the next run's start when a record came back without the mark", () => {
    const t = world();
    const found = local(t);
    releaseOriginals(t.ctx2, found);
    look(t, depsOf(t));
    leftDeleted(t, found, "by the note alone");
    assert.ok(listsOriginal(reread(found)));
    t.logs = [];
    assert.deepEqual(settle(t), { settled: [ID] });
    marked(t, found);
    assert.ok(t.logs.includes(`${SHOWN}: ${BACK}`), t.logs.join("\n"));
    assert.deepEqual(t.notices, []);
    const revs = revsOf(found);
    assert.deepEqual(settle(t), { settled: [] });
    assert.equal(revsOf(found), revs);
    t.done();
  });

  it("marks it again when Dropbox took the marked record back", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    const rev = reread(found).rev;
    rmSync(recordFile(found.folder, rev));
    assert.notEqual(undone(reread(found), t.home), "");
    assert.deepEqual(settle(t), { settled: [ID] });
    marked(t, found);
    assert.equal(reread(found).rev, rev);
    assert.equal(undone(reread(found), t.home), "");
    t.done();
  });

  it("leaves a deleted recording unmarked, and undone still said, when Dropbox took back a later change with the mark", () => {
    const t = world();
    const found = local(t);
    const before = reread(found);
    deleted(t, found);
    const at = reread(found).rev;
    writeEpisode(found.folder, { ...reread(found), name: { text: "A later name", placeholder: false } }, { expectRev: at, writeText: (to, text) => writeFileSync(to, text), writer: WRITER, home: t.home });
    rmSync(recordFile(found.folder, at + 1));
    rmSync(recordFile(found.folder, at));
    assert.equal(reread(found).rev, before.rev);
    t.logs = [];
    assert.deepEqual(settle(t), { settled: [] });
    assert.equal(reread(found).originalDeleted, undefined);
    assert.equal(reread(found).rev, before.rev);
    assert.notEqual(undone(reread(found), t.home), "");
    assert.ok(t.logs.some((line) => line.startsWith(`${SHOWN}: `) && line.includes("next command")), t.logs.join("\n"));
    t.done();
  });

  it("writes nothing while the episode's lock or its late check's lock is held, and marks at the next run", () => {
    const t = world();
    const found = local(t);
    leftDeleted(t, found, "by the note alone");
    const revs = revsOf(found);
    mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
    const held = takeEpisodeLock(lockOf(t.home, FOLDER), "test", (pid) => pid === process.pid);
    assert.deepEqual(settle(t), { settled: [] });
    releaseEpisodeLock(lockOf(t.home, FOLDER), held.text);
    const late = filing.takeLateCheckLock(t.home, FOLDER, "test", (pid) => pid === process.pid);
    assert.deepEqual(settle(t), { settled: [] });
    filing.releaseLateCheckLock(late);
    assert.equal(revsOf(found), revs);
    assert.deepEqual(settle(t), { settled: [ID] });
    marked(t, found);
    t.done();
  });

  it("leaves another Mac's record alone, and a note naming an id no folder holds", () => {
    const t = world();
    const found = local(t, { on: "Sallie's laptop" });
    noteDeleted(t.home, ID, { at: STAMP, rev: 3 });
    noteDeleted(t.home, "e-20261014-999999", { at: STAMP, rev: 3 });
    const note = readDeletedNote(t.home);
    assert.deepEqual(settle(t), { settled: [] });
    assert.equal(revsOf(found), 2);
    assert.deepEqual(readDeletedNote(t.home), note);
    assert.deepEqual(t.notices, []);
    t.done();
  });

  it("marks again a record whose mark was taken off while the note names it, and leaves it once it does not", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    const takeMarkOff = () => {
      const { originalDeleted: _mark, ...rest } = reread(found);
      writeEpisode(found.folder, rest, { expectRev: rest.rev, writeText: (to, text) => writeFileSync(to, text), writer: WRITER, home: t.home });
    };
    takeMarkOff();
    assert.deepEqual(settle(t), { settled: [ID] });
    marked(t, found);
    forgetDeleted(t.home, ID);
    takeMarkOff();
    const revs = revsOf(found);
    assert.deepEqual(settle(t), { settled: [] });
    assert.equal(reread(found).originalDeleted, undefined);
    assert.equal(revsOf(found), revs);
    t.done();
  });

  it("unlists this Mac's copy too once it is gone for certain, keeping the mark's moment", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    rmSync(join(found.video, FILE));
    assert.equal(reread(found).files[FILE] > 0, true);
    assert.deepEqual(settle(t), { settled: [ID] });
    marked(t, found);
    assert.equal(reread(found).files[FILE], undefined);
    t.done();
  });

  it("leaves the listing, and logs the code, when the Mac's video folder cannot be looked into", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    const revs = revsOf(found);
    chmodSync(found.video, 0o000);
    t.logs = [];
    try {
      assert.deepEqual(settle(t), { settled: [] });
    } finally {
      chmodSync(found.video, 0o700);
    }
    assert.equal(revsOf(found), revs);
    assert.ok(t.logs.some((line) => line.startsWith(`${SHOWN}: `) && line.includes("EACCES")), t.logs.join("\n"));
    t.done();
  });

  it("notes a marked record's copy on this Mac as kept", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    assert.equal(readOriginalsNote(t.home).kept[ID], undefined);
    assert.deepEqual(settle(t), { settled: [] });
    assert.deepEqual(readOriginalsNote(t.home).kept[ID], fileId(join(found.video, FILE)));
    t.done();
  });

  it("settles a noted video whose work folder is gone, and one whose video folder is empty", () => {
    for (const gone of ["the work folder", "the file alone"]) {
      const t = world();
      const found = local(t);
      leftDeleted(t, found, "by the note alone");
      rmSync(gone === "the work folder" ? episodeWork(t.home, FOLDER) : join(found.video, FILE), { recursive: true });
      assert.deepEqual(settle(t), { settled: [ID] }, gone);
      const record = reread(found);
      assert.deepEqual([record.originalDeleted, record.files[listing(found)], record.files[FILE]], [{ at: STAMP }, undefined, undefined], gone);
      t.done();
    }
  });

  it("says once, by the label, that a deleted recording is in Dropbox again, and deletes nothing", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    const back = () => {
      mkdirSync(dirname(originalOf(found)), { recursive: true });
      writeFileSync(originalOf(found), "back again");
    };
    back();
    t.logs = [];
    settle(t);
    settle(t);
    assert.deepEqual(t.notices, [WORDS.recordingBack(SHOWN)]);
    assert.equal(WORDS.recordingBack(SHOWN), `The recording of ${SHOWN} was to be deleted from Dropbox, but a file is there. Delete it again in the library window, or ask Jason.`);
    assert.equal(readFileSync(originalOf(found), "utf8"), "back again");
    assert.ok(readDeletedNote(t.home).videos[ID].back);
    rmSync(originalOf(found));
    settle(t);
    assert.equal(readDeletedNote(t.home).videos[ID].back, undefined);
    back();
    settle(t);
    assert.deepEqual(t.notices, [WORDS.recordingBack(SHOWN), WORDS.recordingBack(SHOWN)]);
    assert.ok([...t.logs, ...t.notices].every((line) => !line.includes(FILE)));
    t.done();
  });

  it("says nothing of a file in Original files while the episode's lock or its late check's is held, as a Delete holds them", () => {
    const t = world();
    const found = local(t);
    deleted(t, found);
    mkdirSync(dirname(originalOf(found)), { recursive: true });
    writeFileSync(originalOf(found), "not yet unlinked");
    mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
    const held = takeEpisodeLock(lockOf(t.home, FOLDER), "test", (pid) => pid === process.pid);
    assert.deepEqual(settle(t), { settled: [] });
    releaseEpisodeLock(lockOf(t.home, FOLDER), held.text);
    const late = filing.takeLateCheckLock(t.home, FOLDER, "test", (pid) => pid === process.pid);
    assert.deepEqual(settle(t), { settled: [] });
    filing.releaseLateCheckLock(late);
    assert.deepEqual(t.notices, []);
    assert.equal(readDeletedNote(t.home).videos[ID].back, undefined);
    settle(t);
    assert.deepEqual(t.notices, [WORDS.recordingBack(SHOWN)]);
    t.done();
  });

  it("writes no mark when the note stopped naming the video before the locks were taken, as a Delete that failed leaves it", () => {
    const t = world();
    const found = local(t);
    noteDeleted(t.home, ID, { at: STAMP, rev: reread(found).rev + 1 });
    mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
    takeEpisodeLock(lockOf(t.home, FOLDER), "test", () => true);
    // The lock's holder is asked after as it is taken: the Delete takes its note back just before it lets go.
    const alive = () => {
      forgetDeleted(t.home, ID);
      return false;
    };
    assert.deepEqual(settle(t, { alive }), { settled: [] });
    assert.equal(reread(found).originalDeleted, undefined);
    assert.deepEqual(readDeletedNote(t.home).videos, {});
    t.done();
  });

  it("marks a footage part the note names: its plan's hand-off puts nothing back and its join does not stop over it", () => {
    const t = world();
    const one = part(t, 1);
    const two = part(t, 2);
    const video = planMade(t, [one, two]);
    noteDeleted(t.home, one.record.id, { at: STAMP, rev: one.record.rev + 1 });
    assert.deepEqual(settle(t), { settled: [one.record.id] });
    assert.deepEqual(reread(one).originalDeleted, { at: STAMP });
    assert.deepEqual(fileProblems(one.folder, reread(one), { machine: STUDIO, localFolder: one.video }), []);
    assert.deepEqual(releaseOriginals(t.ctx2, video), { owed: [two.record.id] });
    t.done();
  });

  it("puts a pending with a problem away, and owes no upload when the Dropbox word is given again, once the note names the id", () => {
    const t = world();
    const found = local(t, { handoff: false });
    oweUpload(t, found);
    writePending(t.home, { ...pendingOf(t), problem: "it could not be copied into Original files (EIO)." });
    noteDeleted(t.home, ID, { at: STAMP, rev: reread(found).rev + 1 });
    assert.deepEqual(settle(t), { settled: [ID] });
    look(t, depsOf(t));
    assert.deepEqual(originalPendings(t), []);
    startMark(t.home, Date.parse("2026-10-14T00:00:00-05:00"));
    t.advance(DAYS_200);
    giveWord(t.root, t.now());
    assert.deepEqual(oweMissing({ episode: { root: t.root, machine: STUDIO, home: t.home }, clock: t.now }), { owed: [], released: [] });
    assert.equal(existsSync(originalOf(found)), false);
    t.done();
  });

  it("puts a hand-off's lost record back before it marks, and never takes its number", async () => {
    const w = await localExported("raw");
    assert.equal(await finishRun(w), 0, w.t.said());
    const p = finalPending(w, 1);
    assert.ok(p.record && existsSync(p.record.to));
    const rev = p.rev;
    rmSync(p.record.to);
    noteDeleted(w.t.home, ID, { at: STAMP, rev: rev + 1 });
    const lines = [];
    const done = settleDeleted({ episode: { root: w.t.root, machine: STUDIO, home: w.t.home }, clock: () => w.t.now(), log: (line) => lines.push(line), alive: () => false });
    assert.deepEqual(done, { settled: [ID] }, lines.join("|"));
    const record = readEpisode(w.found.folder).record;
    assert.equal(record.rev, rev + 1);
    assert.equal(record.finished.revision, 1);
    assert.deepEqual(record.originalDeleted, { at: STAMP });
    assert.ok(finalPending(w, 1), "the hand-off's check is still owed");
    const r = await agentRun(w, { at: finalPending(w, 1).lastCopy + LATE_CHECK_MS + 1 });
    assert.deepEqual(r.notices, [], r.logs.join("|"));
    assert.equal(finalPending(w, 1), null);
    w.t.done();
  });

  it("leaves a video for the next run while a hand-off's lost record is still owed", async () => {
    const w = await localExported("raw");
    assert.equal(await finishRun(w), 0, w.t.said());
    const p = finalPending(w, 1);
    rmSync(p.record.to);
    rmSync(p.record.from);
    writePending(w.t.home, { ...p, copied: true });
    noteDeleted(w.t.home, ID, { at: STAMP, rev: p.rev + 1 });
    const done = settleDeleted({ episode: { root: w.t.root, machine: STUDIO, home: w.t.home }, clock: () => w.t.now(), alive: () => false });
    assert.deepEqual(done, { settled: [] });
    assert.equal(readEpisode(w.found.folder).record.originalDeleted, undefined);
    w.t.done();
  });
});

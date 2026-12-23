// Move to Trash… (tool/trash.js look and take; spec 2026-12-16-library-window-design 5.11, plan 2026-12-22-library-window-l4b, Tasks 10 and 11):
// what of a video this Mac may move into a folder of its own in the Trash, and the moving. Each test is in a made-up home of its own (episodes.js),
// whose .Trash stands for the Trash: no test touches the real one. The process table, whether HyperFrames is open and whether Dropbox has a file
// uploaded are stand-ins. Every file's and folder's name here holds a client's marker (MARKER), and nothing the script says may hold it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, truncateSync, utimesSync, writeFileSync, lstatSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { FILES_WORDS } from "../app-only.js";
import { lockOf, takeEpisodeLock, whenReadyLockOf } from "../detached.js";
import { dropKey } from "../drop-key.js";
import { layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { lateCheckLockOf } from "../filing.js";
import { sizeText } from "../kinds.js";
import { noteUploaded, oweMissing, releaseOriginals } from "../originals.js";
import { enqueue } from "../reel-kit-worker.js";
import { entryOf } from "../reel-kit-project.js";
import { episodeFilesFolder, episodeWork, pendingFolder } from "../settings.js";
import { trashMain } from "../trash.js";
import { readTrashNote } from "../trash-note.js";
import { ORIGINALS_FOLDER } from "../where.js";
import { workCopyKey, workCopyLockOf } from "../workcopy.js";
import { episodeAs, listAll, setup } from "./episodes.js";
import { snapshotOf } from "./library-world.js";
import { deleted } from "./deleted-world.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAC = "Mac Studio";
const LAPTOP = "Sallie's laptop";
/** What stands for a client's name: it is in every file's and folder's name here, and nothing the script says may hold it. */
const MARKER = "ZZCLIENTZZ";
/** When each recording of this Mac's was last written: a whole second, so that its time is kept as it is. */
const WHEN = new Date("2026-10-14T15:00:00Z");

/** The process table as `ps` gives it, this process started by the app, with no claude above it. */
const START = "Thu Dec 17 09:00:00 2026";
const noClaude = () =>
  [`    1     0 ${START} /sbin/launchd`, `  500     1 ${START} /Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, `${String(process.pid).padStart(5)}   500 ${START} node trash.js look`, ""].join("\n");

const AT = "2026-10-20T08:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: AT, private: "no" };
const MARK = { marked: AT, on: MAC, teachings: null, cleared: null };
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: `${MARKER} coaching`, placeholder: false }, session: MARK };
const UNANSWERED = { kind: null, reading: undefined, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
const LEFT = { kind: null, reading: undefined, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null } };
const ARCHIVED = { at: "2026-10-20T12:00:00-05:00" };
/** The label of the video `video(t, 1)`, which is how a private one is named. */
const LABEL = `Video of 14 Oct, 10:01 (${MAC})`;
/** A HyperFrames project as the record lists it, and what holds the record's projects. */
const hyperframes = (name) => ({ key: "main", name, madeAt: AT, on: MAC, from: { file: "x.mov", bytes: 1, modified: AT }, workingCopy: { bytes: 1, seconds: 60, fps: 30 }, opened: [], handover: false, fromSuggestion: null, state: "made" });
const app = (projects) => ({ toolchain: "1.0.0", projects });
const HANDOFF = `final/${MARKER}.brimm-ops.json`;
const finishedWith = (parts) => ({ revision: 1, at: "2026-10-20T13:00:00-05:00", on: MAC, handoff: HANDOFF, parts: Object.fromEntries(parts.map((key, i) => [key, { file: `final/${MARKER} ${i + 1}.mp4`, project: `${MARKER} ${key}`, bytes: 5, source: { bytes: 5, mtimeMs: 1 } }])) });
const MAIN = finishedWith(["main", "reel 1"]);
const REELS = finishedWith(["reel 1", "reel 2"]);

/** The files of the parts of this Mac's own of a video, by their role: the working copies, this Mac's recording, the captions and Claude's notes,
    and the rough cuts. Every working copy's name Studio writes is here. */
function ownFiles(file, key) {
  const stem = file.replace(/\.mov$/, "");
  return {
    copy: [
      ...[".mp4", ".json", ".m4a", "-4k.mp4", "-4k.json"].map((end) => `working copy/${key}${end}`),
      ...[".mp4", ".json", ".faces.json", ".cues.json"].map((end) => `working copy/reel-1-${key}-1000-2000${end}`),
      ...[".mp4", ".json"].map((end) => `working copy/footage-2-${key}${end}`)
    ],
    recording: [`video/${file}`],
    words: [...[".srt", ".words.json", ".transcript.txt", ".cut-plan.json", ".cut-plan.txt", ".edit-notes.txt", ".reel-suggestions.txt"].map((end) => `video/${stem}${end}`), "video/reels.json"],
    rough: [`renders/${MARKER} before – version 0.mp4`, `renders/${MARKER} after – version 0.mp4`]
  };
}
/** What this Mac holds of a video that the Trash never takes, by its path in the work folder. */
const NEVER = (project, key) => [
  `${project}/index.html`, `${project}/renders/${MARKER} – version 0.mp4`, `shown/${MARKER}.mp4`, `put back/${MARKER}.mp4`, "agreements.txt", `${MARKER}.result.json`, `.principles.${MARKER}.json`, ".reel-ideas.txt",
  `${MARKER}.mov`, `renders/${MARKER} – version 1.mp4`, `renders/${MARKER} - version 0.mp4`, `renders/${MARKER} – version 0.mp4.bak`, `working copy/${MARKER}.mp4`, `working copy/${key}.part`, `working copy/reel-0-${key}-1000-2000.mp4`,
  `video/${MARKER} other.srt`, `video/${MARKER}.mov`
];
const BYTES = { copy: 10, recording: 300, words: 5, rough: 7 };

/** The n-th video of the made-up Mac of `t`, "Talk <n>", kept on this Mac, answered, `over` laid over its record, with everything this Mac may hold
    of it (ownFiles) and what it never takes (NEVER), its recording's copy in Original files, noted as uploaded. `roles` gives which of this Mac's own
    are written. Gives { id, name, folder, record, file, work, original, own, roles, project }: `own` every path of the roles written, in the work folder. */
function video(t, n, { over = {}, roles = ["copy", "recording", "words", "rough"], listed = true, uploaded = true } = {}) {
  const text = `Talk ${n}`;
  const id = `e-20261014-c1000${n}`;
  const file = `${MARKER} ${n}.mov`;
  const stem = file.replace(/\.mov$/, "");
  const project = `${MARKER} project ${n}`;
  const words = [".srt", ".words.json", ".transcript.txt", ".cut-plan.json", ".cut-plan.txt", ".edit-notes.txt", ".reel-suggestions.txt"].map((end) => `${stem}${end}`);
  const found = episodeAs(t, { id, name: `2026-10-14 ${text} ${MARKER} (${MAC})`, record: {
    kind: "raw", answer: ANSWERED, reading: { kind: "raw", model: "m", at: AT, on: MAC, account: "a", outcome: "read" }, name: { text, placeholder: false },
    label: `Video of 14 Oct, 10:0${n} (${MAC})`, video: { file, bytes: 300, seconds: 60, recorded: "2026-10-14", recordedFrom: "video" }, imported: { on: MAC, at: `2026-10-14T10:0${n}:00-05:00` },
    files: Object.fromEntries([file, ...words, "reels.json", ...(listed ? [`${ORIGINALS_FOLDER}/${file}`] : [])].map((name) => [name, 5])), version: 6,
    local: { on: MAC, ...(listed ? { original: { file, bytes: 300, mtimeMs: WHEN.getTime() } } : {}) }, ...over } });
  const work = episodeWork(t.home, found.name);
  const key = workCopyKey({ bytes: 300, mtimeMs: WHEN.getTime() });
  const write = (rel, bytes) => {
    const at = join(work, rel);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, "x".repeat(bytes));
    utimesSync(at, WHEN, WHEN);
  };
  const files = ownFiles(file, key);
  for (const role of roles) for (const rel of files[role]) write(rel, BYTES[role]);
  for (const rel of NEVER(project, key)) write(rel, 3);
  const original = join(found.folder, ORIGINALS_FOLDER, file);
  if (listed) {
    mkdirSync(dirname(original), { recursive: true });
    writeFileSync(original, "x".repeat(300));
    if (uploaded) noteUploaded(t.home, id, 300, t.now());
  }
  for (const part of Object.values(over.finished?.parts ?? {})) {
    mkdirSync(join(found.folder, "final"), { recursive: true });
    writeFileSync(join(found.folder, part.file), "final");
  }
  mkdirSync(join(t.home, ".Trash"), { recursive: true });
  return { id, file, work, original, project, key, roles, own: roles.flatMap((role) => files[role]), ...found };
}

/** `record`'s next revision written over `found`, `over` laid over it, as another command or Mac writes one. */
function changed(found, over) {
  const { record } = readEpisode(found.folder);
  const next = { ...record, ...over, rev: record.rev + 1 };
  writeFileSync(recordFile(found.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
}

/** `running`, or a failure when it has not ended in 20 s. */
function inTime(running) {
  let timer;
  const late = new Promise((resolve, reject) => (timer = setTimeout(() => reject(new Error("the script did not end in 20 s")), 20000)));
  return Promise.race([running, late]).finally(() => clearTimeout(timer));
}

/** trash.js `verb` run in this process as the app runs it, `request` written to stdin: its code, its lines and the last of them, and everything on
    stdout and stderr. HyperFrames is not open and Dropbox has every file uploaded unless `deps` say otherwise. */
async function run(verb, t, request, { deps = {}, env = {} } = {}) {
  const stdin = new PassThrough();
  const signals = new EventEmitter();
  const [out, lines, err] = [[], [], []];
  const stdout = {
    write: (chunk) => {
      out.push(String(chunk));
      for (const one of String(chunk).split("\n").filter(Boolean)) lines.push(JSON.parse(one));
      return true;
    }
  };
  const realErr = process.stderr.write;
  const realError = console.error;
  process.stderr.write = (chunk) => (err.push(String(chunk)), true);
  console.error = (...args) => err.push(args.join(" "));
  try {
    const running = trashMain([verb], { home: t.home, env, stdin, stdout, deps: { ...t.ctx.deps, ps: noClaude, signals, running: () => false, uploaded: () => true, ...(typeof deps === "function" ? deps({ stdin, signals }) : deps) } });
    stdin.write(`${JSON.stringify(request)}\n`);
    const code = await inTime(running);
    const logAt = join(t.home, "Library", "Logs", "brimm-video.log");
    const log = existsSync(logAt) ? readFileSync(logAt, "utf8") : "";
    const said = `${out.join("")}${err.join("")}${t.said()}${log}`;
    assert.equal(said.includes(MARKER), false, said);
    return { code, lines, last: lines.at(-1) ?? null, out: out.join(""), err: err.join("") };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}
const look = (t, video, more) => run("look", t, { id: video.id }, more);
const take = (t, video, keys, more) => run("take", t, { id: video.id, keys }, more);

/** The keys of the files at `rels` of `video`'s work folder, as look gives them: each file's device and inode. */
const keysOf = (video, rels) => rels.map((rel) => dropKey(lstatSync(join(video.work, rel)))).sort();
const sum = (rels) => rels.reduce((n, rel) => n + Number(BYTES[rel.startsWith("working copy") ? "copy" : rel.startsWith("renders") ? "rough" : /\.mov$/.test(rel) ? "recording" : "words"]), 0);
const sizeOf = (video, role) => sizeText(sum(video.own.filter((rel) => (role === "copy" ? rel.startsWith("working copy") : role === "rough" ? rel.startsWith("renders") : role === "recording" ? /\.mov$/.test(rel) && rel.startsWith("video/") : rel.startsWith("video/") && !/\.mov$/.test(rel)))));
const W = () => FILES_WORDS.trash;
/** The lines of a look's list for `video`, with `roles` of the list, in the list's order. */
const listOf = (video, roles) => [W().these, ...roles.map((role) => W()[role](sizeOf(video, role)))];

/** What look says of `video` when it lists `roles`, `stays` and `warning`: the whole line, its keys those of the files of `roles`. */
const listing = (video, { name = "Talk 1", roles, stays, warning = null }) => ({
  files: 1, title: W().title(name), list: listOf(video, roles), stays, warning, button: W().button,
  keys: keysOf(video, video.own.filter((rel) => roles.includes(rel.startsWith("working copy") ? "copy" : rel.startsWith("renders") ? "rough" : /\.mov$/.test(rel) ? "recording" : "words")))
});
/** A listing with its keys in order, since the order of the files within a role says nothing. */
const sorted = (line) => ({ ...line, keys: [...(line.keys ?? [])].sort() });
const ALL = ["copy", "recording", "rough", "words"];

/** Every file of the made-up root and home, as snapshotOf takes them: what a look must leave as it was. */
const both = (t) => [snapshotOf(t.home), snapshotOf(t.root)];

describe("the Trash, for a recording she deleted from Dropbox (plan L4c)", () => {
  const LAST = () => W()["last-copy"];
  /** A video whose recording is deleted from Dropbox, this Mac's own copy kept. */
  const gone = (t, over) => {
    const one = video(t, 1, { over });
    deleted(t, one);
    return one;
  };

  it("takes it though Dropbox has nothing, and says it is the last copy", async () => {
    for (const [over, warning] of [[{ archived: ARCHIVED }, () => `${W().warning} ${LAST()}`], [{ finished: MAIN }, LAST]]) {
      const t = setup();
      const one = gone(t, over);
      const r = await look(t, one, { deps: { uploaded: () => false } });
      assert.equal(r.last.warning, warning(), r.out);
      assert.ok(r.last.list.includes(W()["recording-gone"](sizeOf(one, "recording"))), r.out);
      t.done();
    }
  });

  /** Neither of the two claims that Dropbox holds the original, which a deleted recording's sheet may not make. */
  const claimsNone = (r) => assert.doesNotMatch(`${r.last.list.join(" ")} ${r.last.stays}`, /Its original stays in Dropbox|the original in Dropbox/, r.out);
  const older = (one) => {
    const at = join(one.folder, "history", "2026-10-20", one.file);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, "x".repeat(300));
  };

  it("names no original in Dropbox: archived, handed off with a final and without one, and with an older copy in history/", async () => {
    for (const [over, stays, also] of [
      [{ archived: ARCHIVED }, "stays-gone"],
      [{ finished: MAIN }, "stays-final-gone"],
      [{ finished: REELS }, "stays-handoff-gone"],
      [{ finished: MAIN }, "stays-final-gone", older]
    ]) {
      const t = setup();
      const one = gone(t, over);
      also?.(one);
      const r = await look(t, one);
      claimsNone(r);
      assert.ok(r.last.list.includes(W()["recording-gone"](sizeOf(one, "recording"))), r.out);
      assert.ok(r.last.stays.startsWith(W()[stays]), r.out);
      t.done();
    }
  });

  it("names none when the recording is not among what goes, or Original files can't be looked at", async () => {
    const t = setup();
    const one = gone(t, { finished: MAIN });
    rmSync(join(one.work, "video", one.file));
    const r = await look(t, one);
    claimsNone(r);
    assert.ok(r.last.stays.startsWith(W()["stays-final-gone"]), r.out);
    t.done();
    const u = setup();
    const two = gone(u, { finished: MAIN });
    // A file where the folder was: what is in it can't be looked at, and the look fails with ENOTDIR, not ENOENT.
    rmSync(dirname(two.original), { recursive: true, force: true });
    writeFileSync(dirname(two.original), "not a folder");
    const s = await look(u, two);
    claimsNone(s);
    assert.ok(s.last.stays.startsWith(W()["stays-final-gone"]), s.out);
    u.done();
  });

  it("keeps today's lines for a recording she did not delete, and for a deleted one that is in Original files again", async () => {
    for (const back of [false, true]) {
      const t = setup();
      const one = back ? gone(t, { finished: MAIN }) : video(t, 1, { over: { finished: MAIN } });
      if (back) {
        mkdirSync(dirname(one.original), { recursive: true });
        writeFileSync(one.original, "x".repeat(300));
      }
      const r = await look(t, one);
      assert.ok(r.last.list.includes(W().recording(sizeOf(one, "recording"))), r.out);
      assert.ok(r.last.stays.startsWith(W()["stays-final"]), r.out);
      t.done();
    }
  });

  it("does not say so while a file is back in Original files, or history holds it set aside", async () => {
    for (const back of [(one) => [one.original], (one) => [join(one.folder, "history", "2026-10-20", one.file)]]) {
      const t = setup();
      const one = gone(t, { finished: MAIN });
      const [at] = back(one);
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, "x".repeat(300));
      const r = await look(t, one);
      assert.equal(r.last.warning, null, r.out);
      t.done();
    }
  });

  it("asks the launch agent once it has taken the last copy, and not otherwise", async () => {
    for (const [make, kicks] of [[(t) => gone(t, { finished: MAIN }), 1], [(t) => video(t, 1, { over: { finished: MAIN } }), 0]]) {
      const t = setup();
      const one = make(t);
      const seen = await look(t, one);
      const before = t.kicks.length;
      const r = await take(t, one, seen.last.keys, { deps: { agentRunning: () => false } });
      assert.equal(r.last.ok, true, r.out);
      assert.equal(t.kicks.length - before, kicks);
      assert.equal(existsSync(join(one.work, "video", one.file)), false);
      t.done();
    }
  });

  it("keeps the only-copy rule for a recording she did not delete", async () => {
    const t = setup();
    const one = video(t, 1, { over: { finished: MAIN } });
    const r = await look(t, one, { deps: { uploaded: () => false } });
    assert.deepEqual(r.last.error.code, "only-copy", r.out);
    t.done();
  });
});

describe("trash.js look: what would go to the Trash", () => {
  it("lists an archived video's copy, recording, rough cuts and working files, and nothing else this Mac holds of it", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const before = both(t);
    const r = await look(t, one);
    assert.deepEqual(both(t), before, "look changes nothing");
    assert.deepEqual([r.code, r.lines.length], [0, 1], r.out);
    assert.deepEqual(sorted(r.last), listing(one, { roles: ALL, stays: W().stays, warning: W().warning }));
    for (const key of r.last.keys) assert.match(key, /^[0-9a-f]{12}$/);
    t.done();
  });

  it("lists no captions or notes for a video handed off and not archived, and says what stays", async () => {
    for (const [finished, stays] of [[MAIN, `${W()["stays-final"]} ${W().captions}`], [REELS, `${W()["stays-handoff"]} ${W().captions}`]]) {
      const t = setup();
      const one = video(t, 1, { over: { finished } });
      const r = await look(t, one);
      assert.deepEqual(sorted(r.last), listing(one, { roles: ["copy", "recording", "rough"], stays }));
      t.done();
    }
  });

  it("says the final video stays only while it is there", async () => {
    const t = setup();
    const one = video(t, 1, { over: { finished: MAIN, archived: ARCHIVED } });
    assert.equal((await look(t, one)).last.stays, W()["stays-final"]);
    rmSync(join(one.folder, MAIN.parts.main.file));
    assert.equal((await look(t, one)).last.stays, W()["stays-handoff"]);
    t.done();
  });

  it("says its HyperFrames projects and Reel Kit edits stay too, when the record lists them", async () => {
    const t = setup();
    const made = hyperframes(`${MARKER} project 1`);
    const kit = entryOf({ key: "main", name: `${MARKER} kit`, mode: "hifi", version: 1, at: AT, machine: MAC, from: { file: "x.mov", bytes: 1, modified: AT }, workingCopy: { bytes: 1, seconds: 60, fps: 30 } });
    const one = video(t, 1, { over: { archived: ARCHIVED, app: app([made, kit]) } });
    assert.equal((await look(t, one)).last.stays, `${W().stays} ${W().projects} ${W()["reel-kit"]}`);
    changed(one, { app: app([made]) });
    assert.equal((await look(t, one)).last.stays, `${W().stays} ${W().projects}`);
    changed(one, { app: app([kit]) });
    assert.equal((await look(t, one)).last.stays, `${W().stays} ${W()["reel-kit"]}`);
    t.done();
  });

  it("names a session, one not yet answered and one left alone by their labels, and says nothing of their projects", async () => {
    const projects = { app: app([hyperframes(`${MARKER} project 1`)]) };
    for (const [why, over, roles, stays] of [
      ["an archived session", { ...SESSION, ...projects, archived: ARCHIVED }, ALL, W().stays],
      ["a session handed off", { ...SESSION, ...projects, finished: REELS }, ["copy", "recording", "rough"], `${W()["stays-handoff"]} ${W().captions}`],
      ["an archived video not yet answered", { ...UNANSWERED, archived: ARCHIVED }, ALL, W().stays],
      ["an archived video left alone", { ...LEFT, archived: ARCHIVED }, ALL, W().stays]
    ]) {
      const t = setup();
      const one = video(t, 1, { over });
      const r = await look(t, one);
      assert.deepEqual(sorted(r.last), listing(one, { name: LABEL, roles, stays, warning: over.archived ? W().warning : null }), why);
      t.done();
    }
  });

  /** Each refusal: [why, its code, its words for the video "Talk 1", over the record (archived unless it says), how the world is made worse, deps]. */
  const REFUSALS = [
    ["neither archived nor handed off", "not-now", () => FILES_WORDS["not-now"]("Talk 1"), { archived: undefined }],
    ["handed off, with a check of the hand-off owed", "not-now", () => FILES_WORDS["not-now"]("Talk 1"), { archived: undefined, finished: MAIN }, (t, one) => pendingOf(t, "final", `${one.id}-1.json`, "{")],
    ["handed off, where this Mac's pending checks cannot be listed", "not-now", () => FILES_WORDS["not-now"]("Talk 1"), { archived: undefined, finished: MAIN }, (t) => shut(t, "final")],
    ["kept on another Mac", "not-now", () => FILES_WORDS["not-now"]("Talk 1"), { local: { on: LAPTOP, original: { file: `${MARKER} 1.mov`, bytes: 300, mtimeMs: WHEN.getTime() } } }],
    ["its newest record cut in half", "not-now", () => FILES_WORDS["not-now"](""), {}, (t, one) => writeFileSync(join(one.folder, "record", "0002.json"), '{"rev":')],
    ["HyperFrames open", "open", () => W().open, {}, () => {}, { running: () => true }],
    ["not told whether HyperFrames is open", "cant-tell", () => W()["cant-tell"], {}, () => {}, { running: () => null }],
    ["a run at work on it", "at-work", () => FILES_WORDS["at-work"]("Talk 1"), {}, (t, one) => void takeEpisodeLock(lockOf(t.home, one.name), "read", () => true), { alive: () => true }],
    ["its copy for HyperFrames being made", "at-work", () => FILES_WORDS["at-work"]("Talk 1"), {}, (t, one) => void takeEpisodeLock(workCopyLockOf(t.home, one.name), "workcopy", () => true), { alive: () => true }],
    ["a when-ready run waiting on it", "at-work", () => FILES_WORDS["at-work"]("Talk 1"), {}, (t, one) => void takeEpisodeLock(whenReadyLockOf(t.home, one.name), "when-ready", () => true), { alive: () => true }],
    ["a late check looking at it", "at-work", () => FILES_WORDS["at-work"]("Talk 1"), {}, (t, one) => void takeEpisodeLock(lateCheckLockOf(t.home, one.name), "late check", () => true), { alive: () => true }],
    ["a Reel Kit edit of it queued", "at-work", () => FILES_WORDS["at-work"]("Talk 1"), {}, (t, one) => enqueue(t.home, { id: "q1", episode: one.id, key: "main", version: null, mode: "lofi", job: "edit", at: "now", pid: 4242 }, () => true), { alive: () => true }],
    ["its record listing no original", "only-copy", () => W()["only-copy"]("Talk 1"), { files: {}, local: { on: MAC } }],
    ["Dropbox's copy not noted as uploaded", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t) => rmSync(join(t.home, "Library", "Application Support", "BRIMM Video", "originals.json"))],
    ["a check of the original owed, its note garbled", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => pendingOf(t, "original", `${one.id}.json`, "{")],
    ["this Mac's pending checks not to be listed", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t) => shut(t, "original")],
    ["the original gone", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => rmSync(one.original)],
    ["the original of another size", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => truncateSync(one.original, 299)],
    ["the original a link", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => { renameSync(one.original, `${one.original}.moved`); symlinkSync(`${one.original}.moved`, one.original); }],
    ["Dropbox not saying the original is uploaded", "only-copy", () => W()["only-copy"]("Talk 1"), {}, () => {}, { uploaded: () => false }],
    ["Dropbox not to be asked", "only-copy", () => W()["only-copy"]("Talk 1"), {}, () => {}, { uploaded: () => null }],
    ["this Mac's recording of another size", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => { truncateSync(join(one.work, "video", one.file), 301); utimesSync(join(one.work, "video", one.file), WHEN, WHEN); }],
    ["this Mac's recording written since", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => utimesSync(join(one.work, "video", one.file), WHEN, new Date(WHEN.getTime() + 1000))],
    ["no recording here and the original gone", "only-copy", () => W()["only-copy"]("Talk 1"), {}, (t, one) => { rmSync(join(one.work, "video", one.file)); rmSync(one.original); }],
    ["its copy the only thing, no original listed, as a video made from a plan", "only-copy", () => W()["only-copy"]("Talk 1"), { files: {}, local: { on: MAC } }, (t, one) => rmSync(join(one.work, "video"), { recursive: true })],
    ["nothing of it on this Mac", "nothing", () => W().nothing("Talk 1"), {}, (t, one) => { for (const at of ["video", "working copy", "renders"]) rmSync(join(one.work, at), { recursive: true }); }],
    ["video/ a link", "partial", () => W().partial("Talk 1"), {}, (t, one) => linked(one, "video")],
    ["working copy/ a link", "partial", () => W().partial("Talk 1"), {}, (t, one) => linked(one, "working copy")],
    ["renders/ a link", "partial", () => W().partial("Talk 1"), {}, (t, one) => linked(one, "renders")],
    ["renders/ the folder of one of its projects", "partial", () => W().partial("Talk 1"), { app: app([hyperframes("renders")]) }],
    ["its work folder a link into BRIMM Video", "partial", () => W().partial("Talk 1"), {}, (t, one) => {
      const away = join(t.root, "work moved");
      renameSync(one.work, away);
      symlinkSync(away, one.work);
    }]
  ];
  /** A file in this Mac's folder of pending checks of `kind`. */
  const pendingOf = (t, kind, name, text) => {
    mkdirSync(join(pendingFolder(t.home), kind), { recursive: true });
    writeFileSync(join(pendingFolder(t.home), kind, name), text);
  };
  /** The folder of pending checks of `kind`, not to be listed. */
  const shut = (t, kind) => {
    mkdirSync(join(pendingFolder(t.home), kind), { recursive: true });
    chmodSync(join(pendingFolder(t.home), kind), 0o000);
  };
  /** The folder `name` of `one`'s work folder moved aside, a link to it in its place. */
  const linked = (one, name) => {
    renameSync(join(one.work, name), join(one.work, `${name} moved`));
    symlinkSync(join(one.work, `${name} moved`), join(one.work, name));
  };

  it("refuses, saying why, and moves nothing", async () => {
    for (const [why, code, words, over, worse = () => {}, deps = {}] of REFUSALS) {
      const t = setup();
      const one = video(t, 1, { over: { archived: ARCHIVED, ...over }, listed: over.local?.original !== undefined || !over.local });
      worse(t, one);
      const r = await look(t, one, { deps });
      assert.deepEqual([r.code, r.last], [0, { files: 1, error: { code, words: words() } }], why);
      for (const kind of ["original", "final"]) if (existsSync(join(pendingFolder(t.home), kind))) chmodSync(join(pendingFolder(t.home), kind), 0o700);
      t.done();
    }
  });

  it("leaves out a link in the place of any file it would list", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const other = join(one.work, "elsewhere");
    writeFileSync(other, "x".repeat(300));
    const swapped = [`working copy/${one.key}.mp4`, `video/${one.file.replace(".mov", ".srt")}`, `renders/${MARKER} before – version 0.mp4`];
    for (const rel of swapped) {
      rmSync(join(one.work, rel));
      symlinkSync(other, join(one.work, rel));
    }
    const r = await look(t, one);
    const kept = one.own.filter((rel) => !swapped.includes(rel));
    assert.deepEqual([...r.last.keys].sort(), keysOf(one, kept));
    // This Mac's recording as a link: not listed, and the original stands.
    rmSync(join(one.work, "video", one.file));
    symlinkSync(one.original, join(one.work, "video", one.file));
    const again = await look(t, one);
    assert.deepEqual([...again.last.keys].sort(), keysOf(one, kept.filter((rel) => rel !== `video/${one.file}`)));
    assert.equal(again.last.list.some((line) => line.startsWith("The recording")), false);
    t.done();
  });

  it("runs nothing under Claude", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const r = await look(t, one, { env: { CLAUDECODE: "1" } });
    assert.deepEqual([r.code, r.out, r.err], [2, "", ""]);
    t.done();
  });
});

describe("trash.js take: moving it", () => {
  /** What is in the folder of the made-up Trash named for the label, or for `name`. */
  const trashed = (t, name = "Talk 1") => listAll(join(t.home, ".Trash", `${name.replace(/[/:]/g, "-")}, from BRIMM Video Studio`));
  /** Every file of `video`'s work folder and episode folder but `gone`, with its size and hash. */
  const filesOf = (dir) => Object.fromEntries(Object.entries(snapshotOf(dir)).filter(([, seen]) => seen.length === 3));
  const left = (video) => Object.keys(filesOf(video.work)).map((path) => path.slice(1)).sort();
  /** look then take, as the window does. */
  const move = async (t, one, more) => {
    const found = await look(t, one, more);
    assert.ok(found.last.keys, found.out);
    return take(t, one, found.last.keys, more);
  };

  it("moves exactly what look listed into a folder of its own in the Trash, changing nothing else, and notes it", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const stays = Object.keys(filesOf(one.work)).map((path) => path.slice(1)).filter((rel) => !one.own.includes(rel)).sort();
    const [episodeBefore, record] = [filesOf(one.folder), readFileSync(recordFile(one.folder, 1), "utf8")];
    const r = await move(t, one);
    const size = sizeText(sum(one.own));
    assert.deepEqual([r.code, r.lines], [0, [{ files: 1, event: "done", ok: true, code: "done", words: W().done("Talk 1", size) }]], r.out);
    assert.deepEqual(trashed(t), [...one.own].sort());
    assert.deepEqual(left(one), stays);
    assert.deepEqual(filesOf(one.folder), episodeBefore, "Dropbox's folder is as it was");
    assert.equal(readFileSync(recordFile(one.folder, 1), "utf8"), record);
    assert.equal(existsSync(join(one.work, ".brimm-trash")), false);
    assert.deepEqual([existsSync(lockOf(t.home, one.name)), readdirSync(one.work).filter((name) => name.endsWith(".lock"))], [false, []]);
    assert.deepEqual(Object.keys(readTrashNote(t.home).videos[one.id]).sort(), ["copy", "recording", "words"]);
    t.done();
  });

  it("takes an archived video left alone, and a session, saying only its label", async () => {
    for (const over of [{ ...LEFT, archived: ARCHIVED }, { ...SESSION, archived: ARCHIVED }, { ...SESSION, finished: REELS }]) {
      const t = setup();
      const one = video(t, 1, { over });
      const found = await look(t, one);
      const r = await take(t, one, found.last.keys);
      assert.equal(r.last.code, "done", r.out);
      assert.match(r.last.words, new RegExp(`^Video of 14 Oct, 10:01 \\(Mac Studio\\): `));
      assert.ok(trashed(t, LABEL).length > 0);
      t.done();
    }
  });

  it("owes and deletes nothing afterwards, at a run's start or at a hand-off", async () => {
    const t = setup();
    const one = video(t, 1, { over: { finished: MAIN } });
    assert.equal((await move(t, one)).last.code, "done");
    const { record } = readEpisode(one.folder);
    assert.deepEqual(releaseOriginals(t.ctx, { folder: one.folder, record }, { ask: false }), { owed: [] });
    assert.deepEqual(oweMissing({ episode: { root: t.root, machine: MAC, home: t.home }, clock: () => t.now(), log: () => {} }), { owed: [], released: [] });
    assert.equal(existsSync(join(pendingFolder(t.home), "original")) && readdirSync(join(pendingFolder(t.home), "original")).length, false);
    assert.equal(existsSync(one.original), true);
    t.done();
  });

  it("moves nothing when the keys are not those of the files that are there now", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const other = video(t, 2, { over: { archived: ARCHIVED } });
    const [mine, theirs] = [(await look(t, one)).last.keys, (await look(t, other)).last.keys];
    const before = filesOf(t.home);
    for (const keys of [mine.slice(1), [...mine, "000000000000"], theirs, []]) {
      const r = await take(t, one, keys);
      assert.deepEqual(r.last, { files: 1, event: "done", ok: false, code: "changed", words: W().changed("Talk 1") });
      assert.deepEqual(filesOf(t.home), before);
    }
    t.done();
  });

  it("moves nothing when anything has changed between the look and the take", async () => {
    for (const [why, code, change, deps = {}] of [
      // The new file is made while the old one is still there, so it can't be given the old one's inode (Linux gives a freed one out again).
      ["a file replaced under its name", "changed", (t, one) => { const at = join(one.work, `working copy/${one.key}.mp4`); writeFileSync(`${at}.new`, readFileSync(at)); renameSync(`${at}.new`, at); }],
      ["this Mac's recording swapped for a link to the original", "changed", (t, one) => { rmSync(join(one.work, "video", one.file)); symlinkSync(one.original, join(one.work, "video", one.file)); }],
      ["video/ swapped for a link", "partial", (t, one) => { renameSync(join(one.work, "video"), join(one.work, "moved")); symlinkSync(join(one.work, "moved"), join(one.work, "video")); }],
      ["a check of the original owed since", "only-copy", (t, one) => { mkdirSync(join(pendingFolder(t.home), "original"), { recursive: true }); writeFileSync(join(pendingFolder(t.home), "original", `${one.id}.json`), "{}"); }],
      ["Dropbox no longer saying it is uploaded", "only-copy", () => {}, { uploaded: () => null }],
      ["HyperFrames opened", "open", () => {}, { running: () => true }],
      ["the video unarchived", "not-now", (t, one) => changed(one, { archived: undefined })]
    ]) {
      const t = setup();
      const one = video(t, 1, { over: { archived: ARCHIVED } });
      const { keys } = (await look(t, one)).last;
      change(t, one);
      const before = [filesOf(t.home), filesOf(t.root)];
      const r = await take(t, one, keys, { deps });
      assert.deepEqual([r.last.ok, r.last.code], [false, code], `${why}: ${r.out}`);
      assert.deepEqual([filesOf(t.home), filesOf(t.root)], before, why);
      assert.deepEqual(readdirSync(join(t.home, ".Trash")), [], why);
      t.done();
    }
  });

  it("puts every file back and says so when Dropbox, the original or a check changes once the files are staged", async () => {
    const owe = (t, one) => {
      mkdirSync(join(pendingFolder(t.home), "original"), { recursive: true });
      writeFileSync(join(pendingFolder(t.home), "original", `${one.id}.json`), "{}");
    };
    for (const [why, deps] of [
      ["Dropbox says nothing once they are staged", (t, one) => ({ uploaded: () => (existsSync(join(one.work, ".brimm-trash")) ? null : true) })],
      ["the original is deleted then", (t, one) => ({ uploaded: () => (existsSync(join(one.work, ".brimm-trash")) && existsSync(one.original) && rmSync(one.original), true) })],
      ["a check of the original is written then", (t, one) => ({ rename: (from, to) => { renameSync(from, to); if (to.startsWith(".brimm-trash")) owe(t, one); } })]
    ]) {
      const t = setup();
      const one = video(t, 1, { over: { archived: ARCHIVED } });
      const { keys } = (await look(t, one)).last;
      const before = filesOf(one.work);
      const r = await take(t, one, keys, { deps: deps(t, one) });
      assert.deepEqual(r.last, { files: 1, event: "done", ok: false, code: "only-copy", words: W()["only-copy"]("Talk 1") }, why);
      assert.deepEqual(filesOf(one.work), before, why);
      assert.deepEqual([readdirSync(join(t.home, ".Trash")), existsSync(join(one.work, ".brimm-trash")), readTrashNote(t.home).videos], [[], false, {}], why);
      t.done();
    }
  });

  it("gives the folder the next name when the Trash holds one of that name, and uses an empty one", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const folder = join(t.home, ".Trash", "Talk 1, from BRIMM Video Studio");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "kept"), "hers");
    assert.equal((await move(t, one)).last.code, "done");
    assert.deepEqual(readdirSync(folder), ["kept"]);
    assert.deepEqual(listAll(join(t.home, ".Trash", "Talk 1, from BRIMM Video Studio 2")), [...one.own].sort());
    const two = video(t, 2, { over: { archived: ARCHIVED } });
    mkdirSync(join(t.home, ".Trash", "Talk 2, from BRIMM Video Studio"));
    assert.equal((await move(t, two)).last.code, "done");
    assert.deepEqual(trashed(t, "Talk 2"), [...two.own].sort());
    t.done();
  });

  it("cuts a very long title in the folder's name, on a whole character, so that the Trash still takes it", async () => {
    const t = setup();
    // 300 characters, most of them of two bytes and some of four: far past the 255 bytes a name may be.
    const title = "é👩‍🎤 ".repeat(75);
    const one = video(t, 1, { over: { archived: ARCHIVED, name: { text: title, placeholder: false } } });
    assert.equal((await move(t, one)).last.code, "done");
    const [folder, ...others] = readdirSync(join(t.home, ".Trash"));
    assert.deepEqual(others, []);
    assert.ok(Buffer.byteLength(folder) <= 255 && folder.endsWith(", from BRIMM Video Studio"), folder);
    const kept = folder.slice(0, -", from BRIMM Video Studio".length);
    assert.ok(Buffer.byteLength(kept) > 150 && Buffer.byteLength(kept) <= 200 && title.startsWith(`${kept} `.slice(0, kept.length)), kept);
    assert.match(kept, /(é|👩‍🎤)$/u, "no character is cut in two");
    assert.deepEqual(listAll(join(t.home, ".Trash", folder)), [...one.own].sort());
    t.done();
  });

  it("puts everything back when the Trash will not take the folder", async () => {
    for (const code of ["EPERM", "EXDEV"]) {
      const t = setup();
      const one = video(t, 1, { over: { archived: ARCHIVED } });
      const before = filesOf(one.work);
      const rename = (from, to) => {
        if (to.startsWith(join(t.home, ".Trash"))) throw Object.assign(new Error(`${code}: ${from}`), { code });
        renameSync(from, to);
      };
      const r = await move(t, one, { deps: { rename } });
      assert.deepEqual(r.last, { files: 1, event: "done", ok: false, code: "refused", words: W().refused("Talk 1") }, code);
      assert.deepEqual(filesOf(one.work), before, code);
      assert.deepEqual([readdirSync(join(t.home, ".Trash")), existsSync(join(one.work, ".brimm-trash")), readTrashNote(t.home).videos], [[], false, {}], code);
      t.done();
    }
  });

  it("says something went wrong when a file cannot be put back, and leaves it where it can be found", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const rename = (from, to) => {
      if (to.startsWith(join(t.home, ".Trash")) || (from.startsWith(".brimm-trash") && from.endsWith(".mov"))) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
      renameSync(from, to);
    };
    const r = await move(t, one, { deps: { rename } });
    assert.deepEqual(r.last, { files: 1, event: "done", ok: false, code: "partial", words: W().partial("Talk 1") });
    assert.deepEqual(listAll(join(one.work, ".brimm-trash")), [`video/${one.file}`]);
    assert.deepEqual(readdirSync(join(t.home, ".Trash")), []);
    t.done();
  });

  it("goes on when a note cannot be written, and logs its code", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    mkdirSync(join(t.home, "Library", "Application Support", "BRIMM Video", "trashed.json"), { recursive: true });
    const r = await move(t, one);
    assert.equal(r.last.code, "done", r.out);
    assert.match(readFileSync(join(t.home, "Library", "Logs", "brimm-video.log"), "utf8"), /could not be noted .*\(E[A-Z]+\)/);
    t.done();
  });

  it("heeds a stop that comes before anything is moved", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const { keys } = (await look(t, one)).last;
    const before = filesOf(t.home);
    const r = await take(t, one, keys, { deps: ({ signals }) => ({ running: () => (signals.emit("SIGTERM"), false) }) });
    assert.deepEqual(r.last, { files: 1, event: "done", ok: false, code: "stopped", words: FILES_WORDS.copy.stopped });
    assert.deepEqual(filesOf(t.home), before);
    t.done();
  });

  /** What a take killed once every role was staged leaves: each listed file under its own path in .brimm-trash. */
  const killed = (one, rels) => {
    for (const rel of rels) {
      const to = join(one.work, ".brimm-trash", rel);
      mkdirSync(dirname(to), { recursive: true });
      renameSync(join(one.work, rel), to);
    }
  };

  it("puts back what a killed take left, at the next look, and then lists it; after unarchiving, puts it back and refuses", async () => {
    for (const [unarchived, code] of [[false, undefined], [true, "not-now"]]) {
      const t = setup();
      const one = video(t, 1, { over: { archived: ARCHIVED } });
      const before = filesOf(one.work);
      const { keys } = (await look(t, one)).last;
      killed(one, one.own);
      if (unarchived) changed(one, { archived: undefined });
      const r = await look(t, one);
      assert.deepEqual(filesOf(one.work), before);
      assert.equal(existsSync(join(one.work, ".brimm-trash")), false);
      assert.deepEqual(r.last.error?.code, code, r.out);
      if (!unarchived) assert.deepEqual([...r.last.keys].sort(), [...keys].sort());
      t.done();
    }
  });

  it("leaves what cannot be put back where nothing is now, and says so", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    killed(one, one.own);
    writeFileSync(join(one.work, "video", one.file), "new");
    const r = await look(t, one);
    assert.deepEqual(r.last, { files: 1, error: { code: "partial", words: W().partial("Talk 1") } });
    assert.equal(readFileSync(join(one.work, "video", one.file), "utf8"), "new");
    assert.deepEqual(listAll(join(one.work, ".brimm-trash")), [`video/${one.file}`]);
    t.done();
  });

  it("leaves a leftover alone while another run holds a lock on the video", async () => {
    for (const lock of [(t, one) => lockOf(t.home, one.name), (t, one) => join(one.work, "answer.lock")]) {
      const t = setup();
      const one = video(t, 1, { over: { archived: ARCHIVED } });
      killed(one, one.own);
      takeEpisodeLock(lock(t, one), "kind", () => true);
      const before = filesOf(one.work);
      const r = await look(t, one, { deps: { alive: () => true } });
      assert.deepEqual(r.last, { files: 1, error: { code: "at-work", words: FILES_WORDS["at-work"]("Talk 1") } });
      assert.deepEqual(filesOf(one.work), before);
      t.done();
    }
  });

  it("removes no file: its source has no remover but rmdirSync, for folders of its own", () => {
    const source = readFileSync(join(TOOL, "trash.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(source, /\b(rm|rmSync|unlink|unlinkSync|copyFile|copyFileSync|cp|cpSync|truncate|truncateSync|writeFile|writeFileSync|osascript|Finder)\b/);
    assert.match(source, /\brmdirSync\b/);
  });
});

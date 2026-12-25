// Download and Keep in the cloud only (tool/cloud.js down and online; spec 2026-12-16-library-window-design 5.11, plan 2026-12-22-library-window-l4b,
// Tasks 3 and 4): the original of a video brought down from Dropbox for the library window, or kept in the cloud only again. Each test is in a
// made-up home of its own (episodes.js), with stand-ins for the process table, the reader brimm-read-through would be, whether a file is whole here,
// the room on its disk and Dropbox's two helpers (whether a file is uploaded, and asking for it to be kept in the cloud only): no test reads this
// computer's own table, starts a real reader or asks anything of Dropbox. The recording's file name stands for a client's (MARKER), and nothing the
// script says may hold it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { PROGRESS_BYTES, ROOM_SPARE, partWords } from "../add.js";
import { FILES_WORDS, pendingState } from "../app-only.js";
import { cloudMain, originalOf } from "../cloud.js";
import { lockOf, runningCommand, takeEpisodeLock } from "../detached.js";
import { editMain } from "../edit.js";
import { layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { noteUploaded, oweAtImport, releaseOriginals } from "../originals.js";
import { enqueue } from "../reel-kit-worker.js";
import { episodeFilesFolder, episodeWork, pendingFolder, writeSettings } from "../settings.js";
import { ORIGINALS_FOLDER } from "../where.js";
import { workCopyLockOf } from "../workcopy.js";
import { episodeAs, setup } from "./episodes.js";
import { snapshotOf } from "./library-world.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAC = "Mac Studio";
const LAPTOP = "Sallie's laptop";
/** What stands for a client's name: it is in every recording's file name here, and nothing the script says may hold it. */
const MARKER = "ZZCLIENTZZ";
const MiB = 1024 ** 2;

/** The process table as `ps` gives it, this process started by the app, with no claude above it. */
const START = "Thu Dec 17 09:00:00 2026";
const noClaude = () =>
  [`    1     0 ${START} /sbin/launchd`, `  500     1 ${START} /Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, `${String(process.pid).padStart(5)}   500 ${START} node cloud.js down`, ""].join("\n");

const AT = "2026-10-20T08:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: AT, private: "no" };
const MARK = { marked: AT, on: MAC, teachings: null, cleared: null };
const CLEARED = { ...MARK, cleared: { at: "2026-10-20T09:00:00-05:00", on: MAC, to: "finished", confirmed: "dialog" } };
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: `${MARKER} coaching`, placeholder: false }, session: MARK };
const UNANSWERED = { kind: null, reading: undefined, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
const LEFT = { kind: null, reading: undefined, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null } };
const ARCHIVED = { at: "2026-10-20T12:00:00-05:00" };
/** The label of the video `video(t, 1)`, which is how a private one is named. */
const LABEL = `Video of 14 Oct, 10:01 (${MAC})`;
/** A footage part of a plan, which has no row of its own. */
const PART = { kind: null, reading: undefined, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: AT, private: "no" }, partOf: { id: "e-20261014-c10009", as: "talking", shot: null, client: false } };

/** The n-th video of the made-up Mac of `t`, "Talk <n>", answered and kept on this Mac, its recording (`bytes` long, a sparse file) in its
    episode's Original files as its record lists it, `over` laid over the record: { id, name, folder, record, file, path }. */
function video(t, n, { bytes = 300, over = {} } = {}) {
  const text = `Talk ${n}`;
  const id = `e-20261014-c1000${n}`;
  const file = `${MARKER} ${n}.mov`;
  const at = `2026-10-14T10:0${n}:00-05:00`;
  const found = episodeAs(t, { id, name: `2026-10-14 ${text} (${MAC})`, record: {
    kind: "raw", answer: ANSWERED, reading: { kind: "raw", model: "m", at: AT, on: MAC, account: "a", outcome: "read" }, name: { text, placeholder: false },
    label: `Video of 14 Oct, 10:0${n} (${MAC})`, video: { file, bytes, seconds: 60, recorded: "2026-10-14", recordedFrom: "video" }, imported: { on: MAC, at },
    files: { [`${ORIGINALS_FOLDER}/${file}`]: bytes }, version: 6, local: { on: MAC, original: { file, bytes, mtimeMs: 1 } }, ...over } });
  const path = join(found.folder, ORIGINALS_FOLDER, file);
  mkdirSync(join(found.folder, ORIGINALS_FOLDER), { recursive: true });
  writeFileSync(path, "");
  truncateSync(path, bytes);
  return { id, file, path, ...found };
}
/** `record`'s next revision written over `found`, `over` laid over it, as another command or Mac writes one. */
function changed(found, over) {
  const { record } = readEpisode(found.folder);
  const next = { ...record, ...over, rev: record.rev + 1 };
  writeFileSync(recordFile(found.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
}

/** A stand-in for the program readThrough starts, brimm-read-through, which prints how much of the file it has read, a number a line: each of
    `steps`, a tick apart (a string is printed as it is, so a line can come in two pieces), and then ends with `code` once `then` has run. With `hold`, it does not end until it is killed. `stubborn` has it go on
    past a kill and end as if it had read it all. `spawn` is what is given in place of node's; `started` holds each start's program and arguments,
    `killed` each signal sent, and `said` how many steps it has printed. */
function reader({ steps = [], code = 0, then = () => {}, hold = false, stubborn = false } = {}) {
  const started = [];
  const killed = [];
  const world = { started, killed, said: 0 };
  world.spawn = (program, args) => {
    started.push([program, ...args]);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    let over = false;
    const end = (status) => {
      if (over) return;
      over = true;
      child.stdout.end();
      child.stderr.end();
      setImmediate(() => child.emit("close", status));
    };
    child.kill = (signal) => {
      killed.push(signal);
      if (!stubborn) end(null);
      return true;
    };
    const next = () => {
      if (over) return;
      if (world.said < steps.length) {
        const step = steps[world.said++];
        child.stdout.write(typeof step === "string" ? step : `${step}\n`);
        return setImmediate(next);
      }
      // A stubborn one that was killed ends now, as if it had read it all; any other that holds waits for its kill.
      if (hold && !(stubborn && killed.length)) return setImmediate(next);
      then();
      end(code);
    };
    setImmediate(next);
    return child;
  };
  return world;
}

/** `running`, or a failure when it has not ended in 20 s: a script here ends in milliseconds, and one that never does would hold up the whole suite. */
function inTime(running) {
  let timer;
  const late = new Promise((resolve, reject) => (timer = setTimeout(() => reject(new Error("the script did not end in 20 s")), 20000)));
  return Promise.race([running, late]).finally(() => clearTimeout(timer));
}

/** cloud.js `verb` run in this process as the app runs it on `video` (or on its `id`): its line written to stdin, which is left open, and each line
    it says read as JSON and given to `onLine(line, { stdin, signals })`. Gives its code, its lines, the last of them and everything on stdout and
    stderr. The video's recording is whole on this Mac when `whole()` says so; every other file, its records among them, is. */
async function asApp(verb, t, video, { whole, deps = {}, onLine = () => {} }) {
  const stdin = new PassThrough();
  const signals = new EventEmitter();
  const [out, lines, err] = [[], [], []];
  const stdout = {
    write: (chunk) => {
      out.push(String(chunk));
      for (const one of String(chunk).split("\n").filter(Boolean)) {
        lines.push(JSON.parse(one));
        onLine(lines.at(-1), { stdin, signals });
      }
      return true;
    }
  };
  const realErr = process.stderr.write;
  const realError = console.error;
  process.stderr.write = (chunk) => (err.push(String(chunk)), true);
  console.error = (...args) => err.push(args.join(" "));
  try {
    const isWhole = (path) => path !== video.path || whole();
    const running = cloudMain([verb], { home: t.home, env: {}, stdin, stdout, deps: { ...t.ctx.deps, ps: noClaude, signals, isWhole, xcodeTools: () => true, bin: join(t.dir, "no-helpers"), ...deps } });
    stdin.write(`${JSON.stringify({ id: video.id })}\n`);
    const code = await inTime(running);
    return { code, lines, last: lines.at(-1) ?? null, out: out.join(""), err: err.join("") };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}

/** cloud.js `down` on `video`, whose recording is not whole on this Mac unless `whole` says so. The reader is `deps.spawn`'s. */
const down = (t, video, { whole = () => false, ...more } = {}) => asApp("down", t, video, { whole, ...more });

/** cloud.js `online` on `video`, whose recording is whole on this Mac unless `whole` says not, with stand-ins for Dropbox's two helpers: `uploaded`
    says whether Dropbox reports a file uploaded (yes unless given), and `onlineOnly` what asking it to keep one in the cloud only answers (yes unless
    given). Gives `asked`, each path the first was asked of, and `evicted`, each the second was asked to free of this Mac's room. */
async function online(t, video, { whole = () => true, uploaded = () => true, onlineOnly = () => true, deps = {}, onLine } = {}) {
  const asked = [];
  const evicted = [];
  const helpers = { uploaded: (path) => (asked.push(path), uploaded(path)), onlineOnly: (path, said) => (evicted.push(path), onlineOnly(path, said)) };
  const r = await asApp("online", t, video, { whole, onLine, deps: { ...helpers, ...deps } });
  return { ...r, asked, evicted };
}

/** What `run` gives, which must change nothing in BRIMM Video or the home (Download writes and deletes nothing) and say nothing that holds MARKER. */
async function untouched(t, run) {
  const before = [snapshotOf(t.root), snapshotOf(t.home)];
  const r = await run();
  assert.deepEqual([snapshotOf(t.root), snapshotOf(t.home)], before, "nothing is written or deleted");
  assert.equal(`${r.out}${r.err}${t.said()}`.includes(MARKER), false, r.out);
  return r;
}

/** The files of `dir`, without the folders' own times: each by its path, with its size, time and hash. */
const filesOf = (dir) => Object.fromEntries(Object.entries(snapshotOf(dir)).filter(([, seen]) => seen.length === 3));

/** What `run` gives, which must change no file in BRIMM Video or the home, leave no lock behind, and say nothing that holds MARKER. Keep in the cloud
    only takes the episode's lock, so it may make the episode's work folder, where the lock is, but no file that stays. */
async function filesKept(t, run) {
  const before = [filesOf(t.root), filesOf(t.home)];
  const r = await run();
  assert.deepEqual([filesOf(t.root), filesOf(t.home)], before, "no file is written, changed or deleted, and no lock is left");
  assert.equal(`${r.out}${r.err}${t.said()}`.includes(MARKER), false, r.out);
  return r;
}

/** What makes a video one a files verb may not be used for: [why, over its record, how it is then named, what else is done to it]. */
const MAY_NOT = [
  ["a session", SESSION, LABEL],
  ["a session whose mark is cleared", { ...SESSION, kind: "finished", session: CLEARED }, LABEL],
  ["a version of a session", {}, LABEL, (t, one) => video(t, 2, { over: { ...SESSION, versionOf: one.id } })],
  ["one not answered", UNANSWERED, LABEL],
  ["one left alone", LEFT, LABEL],
  ["another Mac's", { local: { on: LAPTOP, original: { file: `${MARKER} 1.mov`, bytes: 300, mtimeMs: 1 } } }, "Talk 1"],
  ["a footage part", PART, LABEL],
  ["one whose newest record is cut in half", {}, "", (t, one) => writeFileSync(recordFile(one.folder, 2), "{")],
  ["one that is not there", {}, "", (t, one) => rmSync(one.folder, { recursive: true })]
];

/** What makes a video's original not as its record lists it: [why, over its record (null: its size is a link's, so that only its being a link tells),
    what else is done to it]. */
const NOT_AS_LISTED = [
  ["no original listed", { files: {} }],
  ["its record does not keep what the original was", { local: { on: MAC } }],
  ["it keeps it of another file", { local: { on: MAC, original: { file: "other.mov", bytes: 300, mtimeMs: 1 } } }],
  ["the file is missing", {}, (t, one) => rmSync(one.path)],
  ["the Original files folder is missing", {}, (t, one) => rmSync(join(one.folder, ORIGINALS_FOLDER), { recursive: true })],
  ["a link in its place, to a file of its size", {}, (t, one) => { renameSync(one.path, join(t.dir, "elsewhere.mov")); symlinkSync(join(t.dir, "elsewhere.mov"), one.path); }],
  ["Original files is a link to another folder", {}, (t, one) => { renameSync(join(one.folder, ORIGINALS_FOLDER), join(t.dir, "Originals")); symlinkSync(join(t.dir, "Originals"), join(one.folder, ORIGINALS_FOLDER)); }],
  ["a folder in its place", {}, (t, one) => { rmSync(one.path); mkdirSync(one.path); }],
  ["it is a byte short", {}, (t, one) => truncateSync(one.path, 299)],
  ["it is a byte long", {}, (t, one) => truncateSync(one.path, 301)],
  // A link's own size is the length of the path it points to: here that is the recording's size, so only its being a link tells.
  ["a link whose own size is the recording's", null, (t, one) => { renameSync(one.path, join(t.dir, "elsewhere.mov")); symlinkSync(join(t.dir, "elsewhere.mov"), one.path); }]
];

/** The videos of NOT_AS_LISTED, each in a home of its own: [why, t, video]. */
function* notAsListed() {
  for (const [why, over, more = () => {}] of NOT_AS_LISTED) {
    const t = setup();
    const one = video(t, 1, over ? { over } : { bytes: Buffer.byteLength(join(t.dir, "elsewhere.mov")) });
    more(t, one);
    yield [why, t, one];
  }
}

const done = (ok, code, words) => ({ files: 1, event: "done", ok, code, words });
const BRINGING = (at, total) => ({ files: 1, event: "progress", done: at, total, words: FILES_WORDS.down.bringing(partWords(at, total)) });

describe("Download: the original brought down from Dropbox", () => {
  it("reads it through, saying how far it has got in the approved words, at most every PROGRESS_BYTES, and then that it is here", async () => {
    assert.equal(PROGRESS_BYTES, 64 * MiB);
    const total = 200 * MiB + 5;
    const every16 = [];
    for (let n = 16 * MiB; n < total; n += 16 * MiB) every16.push(n);
    for (const [why, steps, said] of [
      ["a reader that says every 16 MiB", [...every16, total], [0, 64 * MiB, 128 * MiB, 192 * MiB, total]],
      ["a reader that says every 64 MiB", [64 * MiB, 128 * MiB, 192 * MiB, total], [0, 64 * MiB, 128 * MiB, 192 * MiB, total]],
      ["a reader that says the last twice, and past the end", [total, total, total + 9], [0, total]],
      ["a reader that says nothing", [], [0]]
    ]) {
      const t = setup();
      const one = video(t, 1, { bytes: total });
      let whole = false;
      const read = reader({ steps, then: () => (whole = true) });
      const r = await untouched(t, () => down(t, one, { whole: () => whole, deps: { spawn: read.spawn } }));
      assert.equal(r.code, 0, why);
      assert.deepEqual(r.lines, [...said.map((at) => BRINGING(at, total)), done(true, "done", FILES_WORDS.down.done("Talk 1"))], why);
      // The reader is given the video's own recording in Original files, and is not stopped.
      assert.deepEqual([read.started.length, read.started[0].at(-1), read.killed], [1, one.path, []], why);
      t.done();
    }
    // A step is every 64 MiB, and is said in thousands, as every size is: 67 of the 210 MB that 200 MiB and 5 bytes are.
    assert.equal(BRINGING(64 * MiB, total).words, "Bringing it from Dropbox · 67 of 210 MB");
  });

  it("reads each number the reader prints, one split between two chunks too, and passes over a line that is none", async () => {
    const t = setup();
    const one = video(t, 1);
    let whole = false;
    const read = reader({ steps: ["1", "00\nx 5\n2", "00\n", "300\n"], then: () => (whole = true) });
    const r = await untouched(t, () => down(t, one, { whole: () => whole, deps: { spawn: read.spawn, progressBytes: 1 } }));
    assert.deepEqual(r.lines.filter((line) => line.event === "progress"), [0, 100, 200, 300].map((at) => BRINGING(at, 300)));
    t.done();
  });

  it("starts no reader for a file that is whole already, and says it is on this Mac", async () => {
    const t = setup();
    const one = video(t, 1);
    const read = reader();
    const r = await untouched(t, () => down(t, one, { whole: () => true, deps: { spawn: read.spawn } }));
    assert.deepEqual([r.lines, read.started], [[done(true, "here", FILES_WORDS.down.here("Talk 1"))], []]);
    t.done();
  });

  it("downloads an archived video's original too", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    let whole = false;
    const read = reader({ steps: [300], then: () => (whole = true) });
    const r = await untouched(t, () => down(t, one, { whole: () => whole, deps: { spawn: read.spawn } }));
    assert.deepEqual([r.last, read.started.length], [done(true, "done", FILES_WORDS.down.done("Talk 1")), 1]);
    t.done();
  });
});

describe("Download refuses, and starts no reader", () => {
  const notNow = (name) => done(false, "not-now", FILES_WORDS["not-now"](name));

  it("for a video it may not be used for: a private one, another Mac's, a plan's part, one that is not there or cannot be believed", async () => {
    for (const [why, over, name, more = () => {}] of MAY_NOT) {
      const t = setup();
      const one = video(t, 1, { over });
      more(t, one);
      const read = reader();
      const r = await untouched(t, () => down(t, one, { deps: { spawn: read.spawn } }));
      assert.deepEqual([r.code, r.lines, read.started], [0, [notNow(name)], []], why);
      t.done();
    }
  });

  it("when the original is not as its record lists it, saying it isn't where Studio left it", async () => {
    const missing = done(false, "missing", FILES_WORDS.missing("Talk 1"));
    for (const [why, t, one] of notAsListed()) {
      const read = reader();
      const r = await untouched(t, () => down(t, one, { deps: { spawn: read.spawn } }));
      assert.deepEqual([r.code, r.lines, read.started], [0, [missing], []], why);
      t.done();
    }
  });

  it("when the disk has not room for it and ROOM_SPARE, or cannot be looked at", async () => {
    const t = setup();
    const one = video(t, 1, { bytes: 4096 });
    const room = (free) => () => ({ bavail: free, bsize: 1 });
    for (const [why, statfs, said] of [
      ["a byte too little", room(4096 + ROOM_SPARE - 1), done(false, "room", FILES_WORDS.down.room("Talk 1"))],
      ["a disk that will not say", () => { throw Object.assign(new Error(`EIO ${MARKER}`), { code: "EIO" }); }, done(false, "failed", FILES_WORDS.down.failed("Talk 1"))]
    ]) {
      const read = reader();
      const r = await untouched(t, () => down(t, one, { deps: { spawn: read.spawn, statfs } }));
      assert.deepEqual([r.code, r.lines, read.started], [0, [said], []], why);
    }
    // Just enough, and the disk of the file itself is the one asked.
    const asked = [];
    let whole = false;
    const read = reader({ then: () => (whole = true) });
    const r = await untouched(t, () => down(t, one, { whole: () => whole, deps: { spawn: read.spawn, statfs: (path) => (asked.push(path), { bavail: 4096 + ROOM_SPARE, bsize: 1 }) } }));
    assert.deepEqual([r.last.code, read.started.length, asked], ["done", 1, [one.path]]);
    t.done();
  });
});

describe("Download fails or is stopped, and leaves the file in the cloud as it was", () => {
  const failed = done(false, "failed", FILES_WORDS.down.failed("Talk 1"));
  const stopped = done(false, "stopped", FILES_WORDS.down.stopped("Talk 1"));

  it("says it couldn't bring it when the reader fails, goes quiet, cannot be started, or ends with the file still not whole", async () => {
    let whole = false;
    for (const [why, read, more = {}] of [
      ["it ends with an error", reader({ steps: [100], code: 1 })],
      ["it goes quiet", reader({ hold: true }), { quietMs: 30 }],
      ["it cannot be started", { started: [], spawn: () => { throw Object.assign(new Error(`ENOENT ${MARKER}`), { code: "ENOENT" }); } }],
      ["there is no reader on this Mac", reader(), { xcodeTools: () => false }],
      ["it ends well with the file still not whole", reader({ steps: [300] })],
      ["it fails though the file is whole by then", reader({ code: 1, then: () => (whole = true) })]
    ]) {
      const t = setup();
      const one = video(t, 1);
      whole = false;
      const r = await untouched(t, () => down(t, one, { whole: () => whole, deps: { spawn: read.spawn, ...more } }));
      assert.deepEqual([r.code, r.last], [0, failed], why);
      if (why === "it goes quiet") assert.deepEqual(read.killed, ["SIGKILL"], why);
      if (why === "there is no reader on this Mac") assert.deepEqual(read.started, [], why);
      t.done();
    }
  });

  it("stops the reader with SIGTERM when she stops it, whichever way the stop comes, and says so", async () => {
    for (const [why, stopIt] of Object.entries({
      "a cancel line": ({ stdin }) => stdin.write('{"cancel":true}\n'),
      "the end of stdin, as the app quits or crashes": ({ stdin }) => stdin.end(),
      SIGTERM: ({ signals }) => setImmediate(() => signals.emit("SIGTERM"))
    })) {
      const t = setup();
      const one = video(t, 1);
      const read = reader({ hold: true });
      let once = false;
      // A quiet limit of its own, short, so that a stop that stops nothing fails here in seconds and not after the two minutes of a real read.
      const r = await untouched(t, () => down(t, one, { deps: { spawn: read.spawn, quietMs: 10000 }, onLine: (line, world) => line.event === "progress" && !once && (once = true) && stopIt(world) }));
      assert.deepEqual([r.code, r.last, read.started.length, read.killed], [0, stopped, 1, ["SIGTERM"]], why);
      t.done();
    }
  });

  it("starts no reader when the stop has come first, and says no step after a stop, though the reader goes on", async () => {
    const t = setup();
    const one = video(t, 1);
    const early = reader({ hold: true });
    const r = await untouched(t, () => down(t, one, { deps: { spawn: early.spawn, quietMs: 10000 }, onLine: (line, { signals }) => line.event === "progress" && signals.emit("SIGTERM") }));
    assert.deepEqual([r.lines, early.started], [[BRINGING(0, 300), stopped], []]);
    // One that does not stop at once, and reads all of it: the file is not said to be brought down, nor how far it got.
    let whole = false;
    const stubborn = reader({ steps: [100, 200, 300], hold: true, stubborn: true, then: () => (whole = true) });
    let once = false;
    const late = await untouched(t, () => down(t, one, {
      whole: () => whole, deps: { spawn: stubborn.spawn, progressBytes: 1, quietMs: 10000 },
      onLine: (line, { signals }) => line.event === "progress" && line.done === 100 && !once && (once = true) && signals.emit("SIGTERM")
    }));
    assert.deepEqual([late.lines, stubborn.said, stubborn.killed], [[BRINGING(0, 300), BRINGING(100, 300), stopped], 3, ["SIGTERM"]]);
    t.done();
  });

  it("says it couldn't bring it when the file, read, is no longer the one its record lists", async () => {
    for (const [why, then] of Object.entries({
      "another size": (t, one) => truncateSync(one.path, 301),
      "a link in its place": (t, one) => { renameSync(one.path, join(t.dir, "elsewhere.mov")); symlinkSync(join(t.dir, "elsewhere.mov"), one.path); }
    })) {
      const t = setup();
      const one = video(t, 1);
      let whole = false;
      const read = reader({ then: () => { whole = true; then(t, one); } });
      const r = await down(t, one, { whole: () => whole, deps: { spawn: read.spawn } });
      assert.deepEqual([r.code, r.last, `${r.out}${r.err}`.includes(MARKER)], [0, failed, false], why);
      t.done();
    }
  });
});

describe("Download names the video as it is known when it ends", () => {
  it("by its label when it was answered a session meanwhile, and as this video when its record can no longer be believed", async () => {
    for (const [why, then, code, words] of [
      ["answered a session meanwhile", (one) => changed(one, SESSION), "done", FILES_WORDS.down.done(`Video of 14 Oct, 10:01 (${MAC})`)],
      ["renamed meanwhile", (one) => changed(one, { name: { text: "Talk one", placeholder: false } }), "done", FILES_WORDS.down.done("Talk one")],
      ["its newest record cut in half", (one) => writeFileSync(recordFile(one.folder, 2), "{"), "not-now", FILES_WORDS["not-now"]("")],
      ["gone", (one) => rmSync(join(one.folder, "record"), { recursive: true }), "not-now", FILES_WORDS["not-now"]("")]
    ]) {
      const t = setup();
      const one = video(t, 1);
      let whole = false;
      const read = reader({ then: () => { whole = true; then(one); } });
      const r = await down(t, one, { whole: () => whole, deps: { spawn: read.spawn } });
      assert.deepEqual([r.last.code, r.last.words, `${r.out}${r.err}`.includes(MARKER)], [code, words, false], why);
      t.done();
    }
  });
});

describe("originalOf: the one file either verb touches", () => {
  it("is the recording in the episode's Original files, with its size, device and inode, whatever the window sends", () => {
    const t = setup();
    const one = video(t, 1);
    const videoNow = { found: { name: one.name, folder: one.folder }, record: one.record };
    const got = originalOf(t.ctx, videoNow);
    assert.deepEqual(Object.keys(got), ["path", "bytes", "dev", "ino"]);
    assert.deepEqual([got.path, got.bytes], [join(one.folder, ORIGINALS_FOLDER, one.file), 300]);
    t.done();
  });

  it("is never a file by a name that leaves Original files, though a record might name one", () => {
    const t = setup();
    const one = video(t, 1);
    // A name the record's own check would not let through (it has a "/"), but originalOf is asked of what it is given.
    const file = `../${ORIGINALS_FOLDER}/${one.file}`;
    const record = { ...one.record, video: { ...one.record.video, file }, files: { [`${ORIGINALS_FOLDER}/${file}`]: 300 }, local: { on: MAC, original: { file, bytes: 300, mtimeMs: 1 } } };
    assert.deepEqual(originalOf(t.ctx, { found: { name: one.name, folder: one.folder }, record }), { code: "missing" });
    t.done();
  });
});

/** The line `online` ends with when it has kept the original of `name` in the cloud only. */
const keptDone = (name = "Talk 1") => done(true, "done", FILES_WORDS.online.done(name));
/** The line `online` ends with when it refuses or fails with `code`, naming `name`. */
const refused = (code, name = "Talk 1") => done(false, code, (FILES_WORDS.online[code] ?? FILES_WORDS[code])(name));
/** The Mac's own copy of `one`'s recording, in its work folder's video/, where it is until a release takes it off. */
function macCopy(t, one) {
  const at = join(episodeFilesFolder(t.home, one.name), one.file);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, "x".repeat(300));
  return at;
}
/** The pending file of the check of `one`'s original, in this Mac's pending folder. */
const pendingOf = (t, one) => join(pendingFolder(t.home), "original", `${one.id}.json`);
/** `pendingOf` written as `text`, its folder made. */
function owed(t, one, text, ending = "") {
  mkdirSync(dirname(pendingOf(t, one)), { recursive: true });
  writeFileSync(`${pendingOf(t, one)}${ending}`, text);
}
const ROOT = process.getuid?.() === 0 && "root reads a folder that is shut";
/** What the episode's lock is held for while Keep in the cloud only works (originals.js KEEPING_COMMAND), which her chat never says. */
const HELD_FOR = "Keep in the cloud only";

describe("Keep in the cloud only: the original left to Dropbox alone, once Dropbox says it has it", () => {
  it("asks Dropbox whether it has it uploaded, then to keep it in the cloud only, and says so, for a video with no work folder on this Mac too", async () => {
    const t = setup();
    const one = video(t, 1);
    assert.equal(existsSync(episodeWork(t.home, one.name)), false);
    const r = await filesKept(t, () => online(t, one));
    assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [keptDone()], [one.path], [one.path]]);
    assert.deepEqual(readdirSync(episodeWork(t.home, one.name)), [], "its lock is let go");
    t.done();
  });

  it("keeps an archived video's original in the cloud only too", async () => {
    const t = setup();
    const one = video(t, 1, { over: { archived: ARCHIVED } });
    const r = await filesKept(t, () => online(t, one));
    assert.deepEqual([r.lines, r.evicted], [[keptDone()], [one.path]]);
    t.done();
  });

  it("says it is in the cloud only already, and asks Dropbox nothing, whatever Studio still owes of it", async () => {
    for (const [why, more] of [
      ["online only", () => {}],
      ["online only, with a check owed and the Mac's copy there", (t, one) => { macCopy(t, one); owed(t, one, "{"); }]
    ]) {
      const t = setup();
      const one = video(t, 1);
      more(t, one);
      const r = await filesKept(t, () => online(t, one, { whole: () => false }));
      assert.deepEqual([r.lines, r.asked, r.evicted], [[done(true, "cloud", FILES_WORDS.online.cloud("Talk 1"))], [], []], why);
      t.done();
    }
  });

  it("frees nothing unless Dropbox says then and there that it has it uploaded, whatever this Mac noted before", async () => {
    for (const [why, uploaded, more = () => {}] of [
      ["Dropbox says it has not", () => false],
      ["that cannot be told", () => null],
      ["an answer that is not a plain yes", () => "true"],
      ["though this Mac noted it uploaded at its size", () => false, (t, one) => noteUploaded(t.home, one.id, 300, Date.parse(AT))]
    ]) {
      const t = setup();
      const one = video(t, 1);
      more(t, one);
      const r = await filesKept(t, () => online(t, one, { uploaded }));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("not-uploaded")], [one.path], []], why);
      t.done();
    }
  });

  it("says it couldn't when Dropbox will not, or cannot tell, and says none of its words", async () => {
    for (const [why, answer] of [["it says no", false], ["it cannot tell", null], ["an answer that is not a plain yes", "true"]]) {
      const t = setup();
      const one = video(t, 1);
      // Dropbox's words may name the file, whose name stands for a client's.
      const r = await filesKept(t, () => online(t, one, { onlineOnly: (path, said) => (said(`NSCocoaErrorDomain 512 ${path}`), answer) }));
      assert.deepEqual([r.code, r.lines, r.evicted], [0, [refused("failed")], [one.path]], why);
      t.done();
    }
  });

  it("frees nothing while a check of the original is owed, of either stage, whether it reads or not", async () => {
    for (const [why, stage, owe] of [
      ["the upload owed at the import", "upload", (t, one) => { const copy = macCopy(t, one); oweAtImport(t.ctx, one); rmSync(copy); }],
      ["the release owed at the hand-off", "release", (t, one) => { const copy = macCopy(t, one); releaseOriginals(t.ctx, one, { ask: false }); rmSync(copy); }],
      ["one that cannot be read", null, (t, one) => owed(t, one, "{")],
      ["one half written", null, (t, one) => owed(t, one, '{"ver', ".writing")]
    ]) {
      const t = setup();
      const one = video(t, 1);
      owe(t, one);
      assert.equal(pendingState(t.home, "original", one.id), "there", why);
      if (stage) assert.equal(JSON.parse(readFileSync(pendingOf(t, one), "utf8")).stage, stage, why);
      const r = await filesKept(t, () => online(t, one));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("not-done")], [], []], why);
      t.done();
    }
  });

  it("frees nothing while it cannot be told whether a check of it is owed", { skip: ROOT }, async () => {
    const t = setup();
    const one = video(t, 1);
    const folder = dirname(pendingOf(t, one));
    mkdirSync(folder, { recursive: true });
    const r = await filesKept(t, async () => {
      chmodSync(folder, 0o000);
      try {
        return await online(t, one);
      } finally {
        chmodSync(folder, 0o755);
      }
    });
    assert.deepEqual([r.lines, r.asked, r.evicted], [[refused("not-done")], [], []]);
    t.done();
  });

  it("is not held by a check of another video's original", async () => {
    const t = setup();
    const one = video(t, 1);
    owed(t, { id: "e-20261014-c10002" }, "{");
    const r = await filesKept(t, () => online(t, one));
    assert.deepEqual([r.lines, r.evicted], [[keptDone()], [one.path]]);
    t.done();
  });

  it("frees nothing while the Mac's own copy of the recording is there", async () => {
    for (const [why, put] of [
      ["the copy", macCopy],
      ["a link in its place", (t, one) => { const at = macCopy(t, one); rmSync(at); symlinkSync(one.path, at); }],
      ["a folder in its place", (t, one) => { const at = macCopy(t, one); rmSync(at); mkdirSync(at); }]
    ]) {
      const t = setup();
      const one = video(t, 1);
      put(t, one);
      const r = await filesKept(t, () => online(t, one));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("not-done")], [], []], why);
      t.done();
    }
  });

  it("frees nothing while it cannot be told whether the Mac's own copy is there", { skip: ROOT }, async () => {
    const t = setup();
    const one = video(t, 1);
    const folder = dirname(macCopy(t, one));
    const r = await filesKept(t, async () => {
      chmodSync(folder, 0o000);
      try {
        return await online(t, one);
      } finally {
        chmodSync(folder, 0o755);
      }
    });
    assert.deepEqual([r.lines, r.asked, r.evicted], [[refused("not-done")], [], []]);
    t.done();
  });

  it("is not held by the episode's other files on this Mac", async () => {
    const t = setup();
    const one = video(t, 1);
    const other = join(dirname(macCopy(t, one)), "Talk 1.transcript.txt");
    rmSync(join(dirname(other), one.file));
    writeFileSync(other, "words");
    const r = await filesKept(t, () => online(t, one));
    assert.deepEqual([r.lines, r.evicted], [[keptDone()], [one.path]]);
    t.done();
  });

  it("frees nothing while Studio is at work on the video: a reading or a hand-off, the copy for HyperFrames, or Reel Kit", async () => {
    for (const [why, begin] of [
      ["a reading", (t, { name }) => takeEpisodeLock(lockOf(t.home, name), "read", () => true)],
      ["a hand-off", (t, { name }) => takeEpisodeLock(lockOf(t.home, name), "finish", () => true)],
      ["the copy for HyperFrames being made", (t, { name }) => takeEpisodeLock(workCopyLockOf(t.home, name), "workcopy", () => true)],
      ["a Reel Kit edit queued", (t, { id }) => enqueue(t.home, { id: "q1", episode: id, key: "main", version: null, mode: "lofi", job: "edit", at: "now", pid: 4242 }, () => true)]
    ]) {
      const t = setup();
      const one = video(t, 1);
      mkdirSync(episodeWork(t.home, one.name), { recursive: true });
      begin(t, one);
      const r = await untouched(t, () => online(t, one, { deps: { alive: () => true } }));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("at-work")], [], []], why);
      t.done();
    }
  });

  it("frees nothing when another run takes the episode's lock just as it would", async () => {
    for (const [why, take] of Object.entries({
      // A lock that the look for a run at work finds left by a run that has gone, and that the take finds held: as when one takes it between the two.
      "a run that has it": (lock) => {
        writeFileSync(lock, JSON.stringify({ pid: 4242, command: "read" }));
        let looks = 0;
        return (pid) => pid === 4242 && ++looks > 1;
      },
      // A lock left behind that another run is taking over now.
      "a run that is taking it over": (lock) => {
        writeFileSync(lock, JSON.stringify({ pid: 1111, command: "read" }));
        writeFileSync(`${lock}.takeover`, JSON.stringify({ pid: 4242, command: "finish" }));
        return (pid) => pid === 4242;
      }
    })) {
      const t = setup();
      const one = video(t, 1);
      mkdirSync(episodeWork(t.home, one.name), { recursive: true });
      const alive = take(lockOf(t.home, one.name));
      const r = await filesKept(t, () => online(t, one, { deps: { alive } }));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("at-work")], [], []], why);
      t.done();
    }
  });

  it("holds the episode's lock while it asks Dropbox each thing, and lets it go after", async () => {
    const t = setup();
    const one = video(t, 1);
    const seen = [];
    const look = () => {
      seen.push(runningCommand(t.home, one.name), takeEpisodeLock(lockOf(t.home, one.name), "originals", () => true).running);
      return true;
    };
    const r = await online(t, one, { uploaded: look, onlineOnly: look });
    assert.deepEqual([r.lines, seen], [[keptDone()], [HELD_FOR, HELD_FOR, HELD_FOR, HELD_FOR]]);
    assert.equal(existsSync(lockOf(t.home, one.name)), false);
    t.done();
  });

  it("asks again, with the lock held, whether the video may be used and where its original is", async () => {
    for (const [why, change, code, name] of [
      ["answered a session meanwhile", (t, one) => changed(one, SESSION), "not-now", LABEL],
      ["taken in by another Mac meanwhile", (t, one) => changed(one, { local: { on: LAPTOP, original: one.record.local.original } }), "not-now", "Talk 1"],
      ["its newest record cut in half", (t, one) => writeFileSync(recordFile(one.folder, 2), "{"), "not-now", ""],
      ["its folder moved, where the lock is not", (t, one) => renameSync(one.folder, join(t.ctx.episodes, "2026-10-14 Talk 1 moved")), "not-now", "Talk 1"],
      ["its original gone", (t, one) => rmSync(one.path), "missing", "Talk 1"]
    ]) {
      const t = setup();
      const one = video(t, 1);
      mkdirSync(episodeWork(t.home, one.name), { recursive: true });
      // The look for a run at work asks whether the run of a lock left behind is alive: the change is made then, before the lock is taken.
      writeFileSync(lockOf(t.home, one.name), JSON.stringify({ pid: 1111, command: "read" }));
      let made = false;
      const alive = () => {
        if (!made) {
          made = true;
          change(t, one);
        }
        return false;
      };
      const r = await online(t, one, { deps: { alive } });
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted, `${r.out}${r.err}`.includes(MARKER)], [0, [refused(code, name)], [], [], false], why);
      t.done();
    }
  });

  it("frees nothing when the file is no longer the one it looked at, once Dropbox has answered", async () => {
    for (const [why, swap] of Object.entries({
      "another file of its size in its place": (t, one) => { const other = join(t.dir, "other.mov"); writeFileSync(other, ""); truncateSync(other, 300); renameSync(other, one.path); },
      "a link in its place": (t, one) => { renameSync(one.path, join(t.dir, "elsewhere.mov")); symlinkSync(join(t.dir, "elsewhere.mov"), one.path); },
      "another size": (t, one) => truncateSync(one.path, 299),
      "gone": (t, one) => rmSync(one.path)
    })) {
      const t = setup();
      const one = video(t, 1);
      const r = await online(t, one, { uploaded: () => (swap(t, one), true) });
      assert.deepEqual([r.code, r.lines, r.evicted, `${r.out}${r.err}`.includes(MARKER)], [0, [refused("failed")], [], false], why);
      t.done();
    }
  });

  it("never for a video it may not be used for, and asks Dropbox nothing", async () => {
    for (const [why, over, name, more = () => {}] of MAY_NOT) {
      const t = setup();
      const one = video(t, 1, { over });
      more(t, one);
      const r = await untouched(t, () => online(t, one));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("not-now", name)], [], []], why);
      t.done();
    }
  });

  it("asks Dropbox nothing when the original is not as its record lists it, saying it isn't where Studio left it", async () => {
    for (const [why, t, one] of notAsListed()) {
      const r = await filesKept(t, () => online(t, one));
      assert.deepEqual([r.code, r.lines, r.asked, r.evicted], [0, [refused("missing")], [], []], why);
      t.done();
    }
  });

  it("names the video as it is known once Dropbox has answered, and as this video when its record can no longer be believed", async () => {
    for (const [why, at, then, answer, said] of [
      ["answered a session while Dropbox was asked whether it has it", "uploaded", (one) => changed(one, SESSION), true, keptDone(LABEL)],
      ["answered a session while Dropbox was asked to free it", "onlineOnly", (one) => changed(one, SESSION), true, keptDone(LABEL)],
      ["answered a session, and Dropbox says it has not got it", "uploaded", (one) => changed(one, SESSION), false, refused("not-uploaded", LABEL)],
      ["renamed while Dropbox was asked to free it", "onlineOnly", (one) => changed(one, { name: { text: "Talk one", placeholder: false } }), true, keptDone("Talk one")],
      ["its newest record cut in half", "onlineOnly", (one) => writeFileSync(recordFile(one.folder, 2), "{"), true, refused("not-now", "")]
    ]) {
      const t = setup();
      const one = video(t, 1);
      const r = await online(t, one, { [at]: () => (then(one), answer) });
      assert.deepEqual([r.lines, `${r.out}${r.err}`.includes(MARKER)], [[said], false], why);
      t.done();
    }
  });

  it("removes, moves and writes no file: all that frees this Mac's room is Dropbox's own helper", () => {
    const source = readFileSync(join(TOOL, "cloud.js"), "utf8");
    for (const word of ["rmSync", "unlink", "rename", "writeFile"]) assert.equal(source.includes(word), false, word);
  });

  it("asks brimm-uploaded and brimm-online-only, beside node, unless it is given others", async () => {
    for (const [uploaded, said, freed] of [["true", keptDone(), true], ["null", refused("not-uploaded"), false]]) {
      const t = setup();
      const one = video(t, 1);
      const bin = join(t.dir, "bin");
      const log = join(t.dir, "asked.log");
      mkdirSync(bin);
      // The programs as the app has them, made up: each notes what it was asked of and prints its helper's document.
      for (const [program, document] of [["brimm-uploaded", `{"uploaded": ${uploaded}}`], ["brimm-online-only", '{"onlineOnly": true}']]) {
        writeFileSync(join(bin, program), `#!/bin/sh\nprintf '${program} %s\\n' "$1" >> '${log}'\necho '${document}'\n`);
        chmodSync(join(bin, program), 0o755);
      }
      const r = await asApp("online", t, one, { whole: () => true, deps: { tools: { swift: "", bin } } });
      assert.deepEqual(r.lines, [said], uploaded);
      assert.deepEqual(readFileSync(log, "utf8").split("\n").filter(Boolean), [`brimm-uploaded ${one.path}`, ...(freed ? [`brimm-online-only ${one.path}`] : [])], uploaded);
      t.done();
    }
  });
});

describe("cloud.js as a program", () => {
  it("ends 2 under Claude, saying nothing", () => {
    const t = setup();
    const before = snapshotOf(t.home);
    const r = spawnSync(process.execPath, [join(TOOL, "cloud.js"), "down"], { env: { HOME: t.home, BRIMM_VIDEO_HOME: t.home, CLAUDECODE: "1", PATH: process.env.PATH }, input: `${JSON.stringify({ id: "e-20261014-c10001" })}\n`, encoding: "utf8", timeout: 20000 });
    assert.deepEqual([r.status, r.stdout, r.stderr], [2, "", ""]);
    assert.deepEqual(snapshotOf(t.home), before);
    t.done();
  });
});

// Keep in the cloud only holds the episode's lock, and her chat prints what a lock is held for: under this one it says the library's own line of
// a video Studio is still at work on, and never the name the lock is held by, which is on no list of words (review of Task 4).
describe("what her chat says of a video while Keep in the cloud only works on it", () => {
  /** The video `video(t, 1)` as her chat names it, and the line it says of it. */
  const CHAT = `2026-10-14 Talk 1 (${MAC})`;
  const ACCOUNT = "sallie@example.com (BRIMM)";
  const READ = (kind) => ({ kind, model: "m", at: AT, on: MAC, account: "a", outcome: "read" });
  /** An iPhone clip with its spellings answered, which `finish --as-it-is` would hand off. */
  const CLIP = { kind: "short video", reading: READ("short video"), offers: { answered: { reading: AT, at: AT, on: MAC, applied: [], left: [] } } };

  /** Keep in the cloud only at work on `one`: its episode's lock held as cloud.js holds it, which is read from the lock while Dropbox is asked. This
      Mac does the hand-off of version 2, with HyperFrames and the teachings on. Gives { as, say }: what the lock is held for, and `say(argv, deps)`,
      which runs a command of her chat's and gives the lines it said. */
  async function keeping(t, one) {
    let as = "";
    await online(t, one, { uploaded: () => ((as = runningCommand(t.home, one.name)), false) });
    takeEpisodeLock(lockOf(t.home, one.name), as, () => true);
    writeSettings(t.home, { app: "hyperframes", handoffVersion: 2, sessionTeachings: { on: true, at: "2026-10-19T08:00:00-05:00", accounts: { cli: ACCOUNT, app: ACCOUNT } } });
    const say = async (argv, over = {}) => {
      const said = [];
      const run = async () => ({ code: 0, stderr: "", stdout: JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "sallie@example.com", orgName: "BRIMM" }) });
      await editMain(argv, { ...t.ctx.deps, tools: { ...t.ctx.deps.tools, claude: "CLAUDE" }, run, alive: () => true, say: (line) => said.push(line), ...over });
      return said;
    };
    return { as, say };
  }

  it("says the library's line in \"how far is it?\", and not what the lock is held for", async () => {
    const t = setup();
    const one = video(t, 1);
    const { as, say } = await keeping(t, one);
    assert.equal(as, HELD_FOR);
    assert.deepEqual(await say(["status"]), [FILES_WORDS["at-work"](CHAT)]);
    t.done();
  });

  it("says the same line of every command of her chat's that the lock stops", async () => {
    for (const [argv, over] of [
      [["spell", "Talk 1", "add", "a", "b"]],
      [["kind", "Talk 1", "raw", "--private", "no", "--again"]],
      [["ask", "Talk 1"]],
      [["finish", "--now", CHAT]],
      [["finish", "Talk 1", "--as-it-is"], CLIP],
      [["ask", "--now", CHAT]],
      [["read", "--now", CHAT, "--kind", "raw", "--rev", "1"]],
      [["bring", "--now", CHAT]]
    ]) {
      const t = setup();
      const one = video(t, 1, { over });
      const { say } = await keeping(t, one);
      assert.deepEqual(await say(argv), [FILES_WORDS["at-work"](CHAT)], argv.join(" "));
      t.done();
    }
  });

  // The lock is never held for a session but in the moment a video is answered one while it is held: the line is the same then.
  it("says it too of a video answered a session while the lock is held", async () => {
    const t = setup();
    const one = video(t, 1);
    const { say } = await keeping(t, one);
    changed(one, { ...SESSION, name: { text: LABEL, placeholder: false } });
    assert.deepEqual(await say(["teachings", one.id]), [FILES_WORDS["at-work"](`${LABEL} (c10001)`)]);
    t.done();
  });

  it("says it when the lock is taken between a command's look for a run and the work it would start", async () => {
    for (const [argv, after] of [
      [["kind", "Talk 1", "raw", "--private", "no", "--again"]],
      // Answered a session while the lock is held.
      [["teachings", "e-20261014-c10001"], { ...SESSION, name: { text: LABEL, placeholder: false } }]
    ]) {
      const t = setup();
      const one = video(t, 1);
      const { say } = await keeping(t, one);
      if (after) changed(one, after);
      // The first look finds no run; the next finds Keep in the cloud only's.
      let looks = 0;
      const said = await say(argv, { alive: () => ++looks > 1 });
      assert.deepEqual(said.filter((line) => line.startsWith("Studio is still at work on ")).length, 1, `${argv.join(" ")}: ${said.join(" | ")}`);
      assert.deepEqual(said.filter((line) => line.includes("cloud only")), [], argv.join(" "));
      t.done();
    }
  });
});

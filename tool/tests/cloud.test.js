// Download (tool/cloud.js down; spec 2026-12-16-library-window-design 5.11, plan 2026-12-22-library-window-l4b, Task 3): the original of a video
// brought down from Dropbox for the library window. Each test is in a made-up home of its own (episodes.js), with stand-ins for the process table,
// the reader brimm-read-through would be, whether a file is whole here and the room on its disk: no test reads this computer's own table, starts
// a real reader or touches Dropbox. The recording's file name stands for a client's (MARKER), and nothing the script says may hold it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { PROGRESS_BYTES, ROOM_SPARE, partWords } from "../add.js";
import { FILES_WORDS } from "../app-only.js";
import { cloudMain, originalOf } from "../cloud.js";
import { layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { ORIGINALS_FOLDER } from "../where.js";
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

/** cloud.js `down` run in this process as the app runs it on `video` (or on its `id`): its line written to stdin, which is left open, and each line
    it says read as JSON and given to `onLine(line, { stdin, signals })`. Gives its code, its lines, the last of them and everything on stdout and
    stderr. The reader is `deps.spawn`'s. The video's recording is whole on this Mac when `whole()` says so (never, unless given); every other file,
    its records among them, is. */
async function down(t, video, { whole = () => false, deps = {}, onLine = () => {} } = {}) {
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
    const running = cloudMain(["down"], { home: t.home, env: {}, stdin, stdout, deps: { ...t.ctx.deps, ps: noClaude, signals, isWhole, xcodeTools: () => true, bin: join(t.dir, "no-helpers"), ...deps } });
    stdin.write(`${JSON.stringify({ id: video.id })}\n`);
    const code = await inTime(running);
    return { code, lines, last: lines.at(-1) ?? null, out: out.join(""), err: err.join("") };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}

/** What `run` gives, which must change nothing in BRIMM Video or the home (Download writes and deletes nothing) and say nothing that holds MARKER. */
async function untouched(t, run) {
  const before = [snapshotOf(t.root), snapshotOf(t.home)];
  const r = await run();
  assert.deepEqual([snapshotOf(t.root), snapshotOf(t.home)], before, "nothing is written or deleted");
  assert.equal(`${r.out}${r.err}${t.said()}`.includes(MARKER), false, r.out);
  return r;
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
    assert.equal(BRINGING(64 * MiB, total).words, "Bringing it from Dropbox · 64 of 200 MB");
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
  const LABEL = `Video of 14 Oct, 10:01 (${MAC})`;

  it("for a video it may not be used for: a private one, another Mac's, a plan's part, one that is not there or cannot be believed", async () => {
    const PART = { kind: null, reading: undefined, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: AT, private: "no" }, partOf: { id: "e-20261014-c10009", as: "talking", shot: null, client: false } };
    for (const [why, over, name, more = () => {}] of [
      ["a session", SESSION, LABEL],
      ["a session whose mark is cleared", { ...SESSION, kind: "finished", session: CLEARED }, LABEL],
      ["a version of a session", {}, LABEL, (t, one) => video(t, 2, { over: { ...SESSION, versionOf: one.id } })],
      ["one not answered", UNANSWERED, LABEL],
      ["one left alone", LEFT, LABEL],
      ["another Mac's", { local: { on: LAPTOP, original: { file: `${MARKER} 1.mov`, bytes: 300, mtimeMs: 1 } } }, "Talk 1"],
      ["a footage part", PART, LABEL],
      ["one whose newest record is cut in half", {}, "", (t, one) => writeFileSync(recordFile(one.folder, 2), "{")],
      ["one that is not there", {}, "", (t, one) => rmSync(one.folder, { recursive: true })]
    ]) {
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
    for (const [why, over, more = () => {}] of [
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
    ]) {
      const t = setup();
      const one = video(t, 1, over ? { over } : { bytes: Buffer.byteLength(join(t.dir, "elsewhere.mov")) });
      more(t, one);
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

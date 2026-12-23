// Copy to… (tool/copyout.js copy; spec 2026-12-16-library-window-design 5.11, plan 2026-12-22-library-window-l4b, Task 5): a copy of a video's original
// recording, or of the main video of its hand-off, into a folder she picks, never one in Dropbox or one of Studio's own. Each test is in a made-up
// home of its own (episodes.js), and every copy goes from one temporary folder to another, with stand-ins for the process table, the reader that
// brings a file down from Dropbox, whether a file is whole here and the room on a disk. The exFAT tests copy onto a small disk image of their own,
// mounted in their temporary folder, as a USB stick would be. The recording's file name stands for a client's (MARKER), and nothing the script says
// may hold it, nor any path.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, truncateSync,
  utimesSync, writeFileSync
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { PROGRESS_BYTES, ROOM_SPARE, partWords } from "../add.js";
import { FILES_WORDS } from "../app-only.js";
import { copyoutMain, destinationOf } from "../copyout.js";
import { layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { episodeFilesFolder, episodeWork, readSettings, workFolder, writeSettings } from "../settings.js";
import { ORIGINALS_FOLDER } from "../where.js";
import { episodeAs, setup } from "./episodes.js";
import { snapshotOf } from "./library-world.js";
import { watched } from "./watched-fs.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAC = "Mac Studio";
const LAPTOP = "Sallie's laptop";
/** What stands for a client's name: it is in every recording's file name here, and nothing the script says may hold it. */
const MARKER = "ZZCLIENTZZ";
const MiB = 1024 ** 2;
const ROOT = process.getuid?.() === 0 && "root reads a folder that is shut";
const NOT_A_MAC = process.platform !== "darwin" && "a Mac's: hdiutil, exFAT and /.vol, by which a folder moved aside is reached";

/** The process table as `ps` gives it, this process started by the app, with no claude above it. */
const START = "Thu Dec 17 09:00:00 2026";
const noClaude = () =>
  [`    1     0 ${START} /sbin/launchd`, `  500     1 ${START} /Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, `${String(process.pid).padStart(5)}   500 ${START} node copyout.js copy`, ""].join("\n");
/** A disk with all the room a test needs. */
const plenty = () => ({ bavail: 2 ** 50, bsize: 1 });

const AT = "2026-10-20T08:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: AT, private: "no" };
const MARK = { marked: AT, on: MAC, teachings: null, cleared: null };
const CLEARED = { ...MARK, cleared: { at: "2026-10-20T09:00:00-05:00", on: MAC, to: "finished", confirmed: "dialog" } };
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, name: { text: `${MARKER} coaching`, placeholder: false }, session: MARK };
const UNANSWERED = { kind: null, reading: undefined, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
const LEFT = { kind: null, reading: undefined, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null } };
const PART = { kind: null, reading: undefined, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: AT, private: "no" }, partOf: { id: "e-20261014-c10009", as: "talking", shot: null, client: false } };
/** The label of the video `video(t, 1)`, which is how a private one is named. */
const LABEL = `Video of 14 Oct, 10:01 (${MAC})`;

/** `bytes` bytes that tell one file from another, `seed` their first. */
const content = (bytes, seed) => Buffer.from(Uint8Array.from({ length: Math.min(bytes, 251) }, (_, i) => (i + seed) % 251)).toString("latin1").repeat(Math.ceil(bytes / 251) || 1).slice(0, bytes);
/** `path` written with `bytes` bytes of its own, its folder made. */
function put(path, bytes, seed) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content(bytes, seed), "latin1");
  return path;
}

/** The n-th video of the made-up Mac of `t`, "Talk <n>", answered, kept on this Mac and handed off: its recording (`bytes` long) in this Mac's work
    folder and in Original files, as its record lists it, and the main video of its hand-off (`final` long) in final/, `over` laid over the record.
    Gives { id, name, folder, record, file, mac, kept, handed }, `mac`, `kept` and `handed` being the paths of the three files. */
function video(t, n, { bytes = 300, final = 400, over = {} } = {}) {
  const text = `Talk ${n}`;
  const id = `e-20261014-c1000${n}`;
  const file = `${MARKER} ${n}.mov`;
  const at = `2026-10-14T10:0${n}:00-05:00`;
  const handed = `final/${text} main.mp4`;
  const found = episodeAs(t, { id, name: `2026-10-14 ${text} (${MAC})`, record: {
    kind: "raw", answer: ANSWERED, reading: { kind: "raw", model: "m", at: AT, on: MAC, account: "a", outcome: "read" }, name: { text, placeholder: false },
    label: `Video of 14 Oct, 10:0${n} (${MAC})`, video: { file, bytes, seconds: 60, recorded: "2026-10-14", recordedFrom: "video" }, imported: { on: MAC, at },
    files: { [`${ORIGINALS_FOLDER}/${file}`]: bytes, [handed]: final }, version: 6, local: { on: MAC, original: { file, bytes, mtimeMs: 1 } },
    finished: { revision: 1, at, on: MAC, handoff: `final/${text}.brimm-ops.json`, parts: { main: { v: 1, file: handed, bytes: final, seconds: 60, source: { bytes: final, mtimeMs: 1 }, project: `${text} main` } } },
    ...over } });
  const mac = put(join(episodeFilesFolder(t.home, found.name), file), bytes, n);
  const kept = put(join(found.folder, ORIGINALS_FOLDER, file), bytes, n);
  const handedAt = put(join(found.folder, handed), final, n + 100);
  return { id, file, mac, kept, handed: handedAt, ...found };
}
/** `record`'s next revision written over `found`, `over` laid over it, as another command or Mac writes one. */
function changed(found, over) {
  const { record } = readEpisode(found.folder);
  const next = { ...record, ...over, rev: record.rev + 1 };
  writeFileSync(recordFile(found.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
}

/** A made-up Mac with one folder she picks, `t.chosen`, empty, outside BRIMM Video and the home. */
function world(options) {
  const t = setup(options);
  t.chosen = join(t.dir, "chosen");
  mkdirSync(t.chosen);
  return t;
}
/** A made-up Dropbox in the home of `t`, as each Mac has it: its folder. */
function madeDropbox(t, name = "Dropbox-Test") {
  const dir = join(t.home, "Library", "CloudStorage", name);
  mkdirSync(dir, { recursive: true });
  return dir;
}
/** `dir`, made. */
const made = (dir) => (mkdirSync(dir, { recursive: true }), dir);

/** A stand-in for the program readThrough starts, as cloud.test.js has it: it prints each of `steps`, then ends with `code` once `then` has run. With
    `hold` it does not end until it is killed. */
function reader({ steps = [], code = 0, then = () => {}, hold = false } = {}) {
  const started = [];
  const killed = [];
  const world = { started, killed };
  let said = 0;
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
      end(null);
      return true;
    };
    const next = () => {
      if (over) return;
      if (said < steps.length) {
        child.stdout.write(`${steps[said++]}\n`);
        return setImmediate(next);
      }
      if (hold) return setImmediate(next);
      then();
      end(code);
    };
    setImmediate(next);
    return child;
  };
  return world;
}

/** `running`, or a failure when it has not ended in 60 s. */
function inTime(running) {
  let timer;
  const late = new Promise((resolve, reject) => (timer = setTimeout(() => reject(new Error("the script did not end in 60 s")), 60000)));
  return Promise.race([running, late]).finally(() => clearTimeout(timer));
}

/** copyout.js copy run in this process as the app runs it, `request` its line, written to stdin, which is left open; each line it says read as JSON
    and given to `onLine(line, { stdin, signals })`. Gives its code, its lines, the last of them and everything on stdout and stderr. Every file is whole
    here unless `deps.isWhole` says not, and every disk has room unless `deps.statfs` says not. */
async function asApp(t, request, { deps = {}, onLine = () => {} } = {}) {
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
    const running = copyoutMain(["copy"], { home: t.home, env: {}, stdin, stdout, deps: { ...t.ctx.deps, ps: noClaude, signals, statfs: plenty, xcodeTools: () => true, bin: join(t.dir, "no-helpers"), ...deps } });
    stdin.write(`${JSON.stringify(request)}\n`);
    const code = await inTime(running);
    return { code, lines, last: lines.at(-1) ?? null, out: out.join(""), err: err.join("") };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}
/** Copy to…: the video `one`'s `what` into `to` (t.chosen unless given). */
const copy = (t, one, { what = "original", to = t.chosen, ...more } = {}) => asApp(t, { id: one.id, what, to }, more);

/** What `run` gives, which must change nothing in BRIMM Video or the home (the record among them: Copy to… writes only in the folder she picked) and
    say no path and nothing that holds MARKER. */
async function untouched(t, run) {
  const before = [snapshotOf(t.root), snapshotOf(t.home)];
  const r = await run();
  assert.deepEqual([snapshotOf(t.root), snapshotOf(t.home)], before, "nothing in BRIMM Video or the home is written or deleted");
  quiet(t, r);
  return r;
}
/** `r` says no path and nothing that holds MARKER. */
function quiet(t, r) {
  const said = `${r.out}${r.err}${t.said()}`;
  assert.equal(said.includes(MARKER), false, said);
  assert.equal(said.includes(t.dir), false, said);
}

/** What is in `dir`, sorted; a "._" file (where a disk that keeps no extended attributes keeps them) is not counted. */
const holds = (dir) => readdirSync(dir).filter((name) => !name.startsWith("._")).sort();

const done = (name) => ({ files: 1, event: "done", ok: true, code: "done", words: FILES_WORDS.copy.done(name) });
const line = (code, words) => ({ files: 1, event: "done", ok: false, code, words });
/** The line copy ends with when it refuses or fails with `code`, naming `name`. */
const refused = (code, name = "Talk 1") => {
  const words = FILES_WORDS.copy[code] ?? FILES_WORDS[code];
  return line(code, typeof words === "function" ? words(name) : words);
};
const COPYING = (name, at, total) => ({ files: 1, event: "progress", done: at, total, words: FILES_WORDS.copy.copying(name, partWords(at, total)) });
const BRINGING = (at, total) => ({ files: 1, event: "progress", done: at, total, words: FILES_WORDS.down.bringing(partWords(at, total)) });

describe("Copy to… copies the recording, or the main video of the hand-off, into the folder she picks", () => {
  it("copies the original whole, named for the video and never for its file, saying how far it has got", async () => {
    const t = world();
    const one = video(t, 1);
    const r = await untouched(t, () => copy(t, one));
    assert.deepEqual([r.code, r.lines], [0, [COPYING("Talk 1", 0, 300), COPYING("Talk 1", 300, 300), done("Talk 1")]]);
    assert.deepEqual(readdirSync(t.chosen), ["Talk 1, original.mov"], "the copy, and nothing half-made");
    assert.deepEqual(readFileSync(join(t.chosen, "Talk 1, original.mov")), readFileSync(one.mac));
    t.done();
  });

  it("copies the final video of its hand-off, the main video alone, by the video's name", async () => {
    const t = world();
    const one = video(t, 1);
    const r = await untouched(t, () => copy(t, one, { what: "final" }));
    assert.deepEqual(r.lines, [COPYING("Talk 1", 0, 400), COPYING("Talk 1", 400, 400), done("Talk 1")]);
    assert.deepEqual(readdirSync(t.chosen), ["Talk 1.mp4"]);
    assert.deepEqual(readFileSync(join(t.chosen, "Talk 1.mp4")), readFileSync(one.handed));
    t.done();
  });

  it("copies the copy in Original files when this Mac's own is gone, and an archived video's too", async () => {
    for (const [why, more] of Object.entries({
      "the Mac's copy gone": (t, one) => rmSync(one.mac),
      archived: (t, one) => changed(one, { archived: { at: "2026-10-20T12:00:00-05:00" } })
    })) {
      const t = world();
      const one = video(t, 1);
      more(t, one);
      const r = await untouched(t, () => copy(t, one));
      assert.deepEqual([r.last, holds(t.chosen)], [done("Talk 1"), ["Talk 1, original.mov"]], why);
      assert.deepEqual(readFileSync(join(t.chosen, "Talk 1, original.mov")), readFileSync(one.kept), why);
      t.done();
    }
  });

  it("says how far it has got at most every PROGRESS_BYTES, and at its end", async () => {
    assert.equal(PROGRESS_BYTES, 64 * MiB);
    const t = world();
    const one = video(t, 1, { bytes: 20 * MiB + 7 });
    const r = await untouched(t, () => copy(t, one));
    assert.deepEqual(r.lines, [COPYING("Talk 1", 0, 20 * MiB + 7), COPYING("Talk 1", 20 * MiB + 7, 20 * MiB + 7), done("Talk 1")]);
    const u = world();
    const two = video(u, 1, { bytes: 20 * MiB + 7 });
    const each = await copy(u, two, { deps: { progressBytes: 4 * MiB } });
    assert.deepEqual(each.lines.map((l) => l.done), [0, 8 * MiB, 16 * MiB, 20 * MiB + 7, undefined]);
    t.done();
    u.done();
  });

  it("gives a taken name ' 2', and writes over nothing of hers, not even a link to nothing", async () => {
    const t = world();
    const one = video(t, 1);
    writeFileSync(join(t.chosen, "Talk 1, original.mov"), "hers");
    symlinkSync(join(t.dir, "nowhere"), join(t.chosen, "Talk 1, original 2.mov"));
    const r = await untouched(t, () => copy(t, one));
    assert.deepEqual([r.last, holds(t.chosen)], [done("Talk 1"), ["Talk 1, original 2.mov", "Talk 1, original 3.mov", "Talk 1, original.mov"]]);
    // As the approval list writes a numbered name.
    assert.equal(FILES_WORDS.copy.fileName("Talk 1", { original: true, n: 3, ending: ".mov" }), "Talk 1, original 3.mov");
    assert.equal(readFileSync(join(t.chosen, "Talk 1, original.mov"), "utf8"), "hers");
    assert.deepEqual(readFileSync(join(t.chosen, "Talk 1, original 3.mov")), readFileSync(one.mac));
    assert.equal(lstatSync(join(t.chosen, "Talk 1, original 2.mov")).isSymbolicLink(), true);
    assert.equal(existsSync(join(t.dir, "nowhere")), false);
    t.done();
  });

  it("names the copy of a video still called by its file's name for its label, and keeps a name she gave", async () => {
    const stem = `${MARKER} 1`;
    const byLabel = "Video of 14 Oct, 10-01 (Mac Studio)";
    for (const [why, name, over, base] of [
      ["a placeholder", { text: stem, placeholder: true }, {}, byLabel],
      ["the file's name, not marked a placeholder", { text: stem, placeholder: false }, {}, byLabel],
      ["a placeholder, with no label to give", { text: stem, placeholder: true }, { label: undefined }, "video"],
      ["the file's name, which she gave herself", { text: stem, placeholder: false, chosen: true }, {}, stem]
    ]) {
      for (const [what, file] of [["original", `${base}, original.mov`], ["final", `${base}.mp4`]]) {
        const t = world();
        const one = video(t, 1, { over: { name, ...over } });
        const r = await copy(t, one, { what });
        // The line says the video as her row names it; the copy, which leaves Studio, does not carry the file's name.
        assert.deepEqual([r.last, holds(t.chosen)], [done(stem), [file]], `${why}, ${what}`);
        t.done();
      }
    }
  });

  it("names the copy safely for a file, keeping the source's ending as it is written", async () => {
    for (const [title, file] of [
      ["Talk: what / when?", "Talk- what - when-, original.MOV"],
      ["..and then", "and then, original.MOV"],
      ["...", "video, original.MOV"]
    ]) {
      const t = world();
      const one = video(t, 1, { over: { name: { text: title, placeholder: false } } });
      const upper = `${MARKER} 1.MOV`;
      renameSync(one.mac, join(dirname(one.mac), upper));
      changed(one, { video: { ...one.record.video, file: upper } });
      const r = await copy(t, one);
      assert.deepEqual([r.last, holds(t.chosen)], [done(title), [file]], title);
      t.done();
    }
  });
});

describe("Copy to… cuts a name too long for a file's", () => {
  it("to what a disk takes, whole characters only, with room for ' 99' and for the '._' file a stick keeps beside it", async () => {
    for (const [why, title] of [["one byte each", "a".repeat(400)], ["three bytes each", "語".repeat(150)], ["four bytes each, two units each, half of one fitting at the cut", `aa${"🎬".repeat(90)}`]]) {
      const t = world();
      const one = video(t, 1, { over: { name: { text: title, placeholder: false } } });
      const first = await copy(t, one);
      const second = await copy(t, one);
      assert.deepEqual([first.last, second.last], [done(title), done(title)], why);
      const names = holds(t.chosen);
      assert.equal(names.length, 2, why);
      for (const name of names) {
        assert.ok(Buffer.byteLength(name) <= 250 && Buffer.byteLength(name) > 230, `${why}: ${Buffer.byteLength(name)}`);
        const stem = name.replace(/, original(?: 2)?\.mov$/, "");
        assert.ok(stem !== name && title.startsWith(stem), `${why}: ${name}`);
      }
      t.done();
    }
  });
});

describe("Copy to… brings down first a source that is not whole on this Mac, as Download does", () => {
  it("reads it through with Download's progress, then copies it", async () => {
    for (const what of ["original", "final"]) {
      const t = world();
      const one = video(t, 1);
      const path = what === "final" ? one.handed : one.kept;
      if (what === "original") rmSync(one.mac);
      const total = what === "final" ? 400 : 300;
      let whole = false;
      const read = reader({ steps: [total], then: () => (whole = true) });
      const r = await untouched(t, () => copy(t, one, { what, deps: { spawn: read.spawn, isWhole: (p) => p !== path || whole } }));
      assert.deepEqual(r.lines, [BRINGING(0, total), BRINGING(total, total), COPYING("Talk 1", 0, total), COPYING("Talk 1", total, total), done("Talk 1")], what);
      assert.deepEqual([read.started.length, read.started[0].at(-1), read.killed], [1, path, []], what);
      t.done();
    }
  });

  it("says Download's lines when it cannot be brought down, is stopped, or has no room here, and copies nothing", async () => {
    for (const [why, read, deps, expected, onLine] of [
      ["the reader fails", reader({ code: 1 }), {}, line("failed", FILES_WORDS.down.failed("Talk 1"))],
      ["it ends and the file is still not whole", reader({ steps: [300] }), {}, line("failed", FILES_WORDS.down.failed("Talk 1"))],
      ["no room on this Mac for it", reader(), { room: true }, line("room", FILES_WORDS.down.room("Talk 1"))],
      ["she stops it", reader({ hold: true }), { quietMs: 10000 }, line("stopped", FILES_WORDS.down.stopped("Talk 1")), (l, { signals }) => l.event === "progress" && setImmediate(() => signals.emit("SIGTERM"))]
    ]) {
      const t = world();
      const one = video(t, 1);
      rmSync(one.mac);
      const { room, ...more } = deps;
      const statfs = (path) => (room && path === one.kept ? { bavail: 300 + ROOM_SPARE - 1, bsize: 1 } : plenty());
      const r = await untouched(t, () => copy(t, one, { deps: { spawn: read.spawn, isWhole: (p) => p !== one.kept, statfs, ...more }, onLine }));
      assert.deepEqual([r.code, r.last, readdirSync(t.chosen)], [0, expected, []], why);
      if (why === "she stops it") assert.deepEqual(read.killed, ["SIGTERM"], why);
      t.done();
    }
  });

  it("asks again, the file brought down, whether the video may be copied, before it writes anything in the folder", async () => {
    for (const [why, then, name] of [
      ["answered a session", (t, one) => changed(one, SESSION), LABEL],
      ["its newest record cut in half", (t, one) => writeFileSync(recordFile(one.folder, 2), "{"), ""]
    ]) {
      const t = world();
      const one = video(t, 1);
      rmSync(one.mac);
      let whole = false;
      const read = reader({ then: () => { whole = true; then(t, one); } });
      const { result: r, calls } = await watched(() => copy(t, one, { deps: { spawn: read.spawn, isWhole: (p) => p !== one.kept || whole } }), { names: ["mkdirSync"] });
      assert.deepEqual([r.last, calls.filter((c) => basename(c.path).startsWith(".brimm-copying"))], [refused("not-now", name), []], why);
      assert.deepEqual(readdirSync(t.chosen), [], why);
      quiet(t, r);
      t.done();
    }
  });

  it("asks again, the file brought down, where it copies to, the file and the room, and hears a stop that the reader did not", async () => {
    for (const [why, then, expected] of [
      ["another folder is at the path", (t) => (renameSync(t.chosen, join(t.dir, "aside")), mkdirSync(t.chosen)), refused("failed")],
      ["the file is no longer its size", (t, one) => truncateSync(one.kept, 299), refused("missing")],
      ["the room is gone", (t) => (t.full = true), refused("room")],
      ["a Dropbox's mark appears in the folder", (t) => writeFileSync(join(t.chosen, ".dropbox"), "{}"), refused("dropbox")],
      ["she stops it as the reader ends", (t) => t.signals.emit("SIGTERM"), refused("stopped")]
    ]) {
      const t = world();
      const one = video(t, 1);
      rmSync(one.mac);
      let whole = false;
      const read = reader({ then: () => { whole = true; then(t, one); } });
      // A reader that has ended before the signal reached it: a stop kills nothing.
      const spawn = (...args) => Object.assign(read.spawn(...args), { kill: () => true });
      const statfs = (path) => (t.full && path !== one.kept ? { bavail: 1, bsize: 1 } : plenty());
      const { result: r, calls } = await watched(() => copy(t, one, { deps: { spawn, statfs, isWhole: (p) => p !== one.kept || whole }, onLine: (l, { signals }) => (t.signals = signals) }), { names: ["mkdirSync"] });
      assert.deepEqual([r.last, calls.filter((c) => basename(c.path).startsWith(".brimm-copying")), readdirSync(t.chosen).filter((name) => name !== ".dropbox")], [expected, [], []], why);
      quiet(t, r);
      t.done();
    }
  });

  it("asks again where it copies to, the file brought down: a folder gone into Dropbox meanwhile gets nothing", async () => {
    const t = world();
    const one = video(t, 1);
    rmSync(one.mac);
    const dropbox = madeDropbox(t);
    let whole = false;
    const read = reader({ then: () => { whole = true; renameSync(t.chosen, join(dropbox, "chosen")); symlinkSync(join(dropbox, "chosen"), t.chosen); } });
    const { result: r, calls } = await watched(() => copy(t, one, { deps: { spawn: read.spawn, isWhole: (p) => p !== one.kept || whole } }), { names: ["mkdirSync"] });
    assert.deepEqual([r.last, calls.filter((c) => basename(c.path).startsWith(".brimm-copying"))], [refused("dropbox"), []]);
    assert.deepEqual(readdirSync(join(dropbox, "chosen")), []);
    t.done();
  });
});

describe("Copy to… refuses a video, or a file of it, that it may not copy", () => {
  it("never a private video, another Mac's, a plan's part, or one that is not there or cannot be believed", async () => {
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
      for (const what of ["original", "final"]) {
        const t = world();
        const one = video(t, 1, { over });
        more(t, one);
        const r = await untouched(t, () => copy(t, one, { what }));
        assert.deepEqual([r.code, r.lines, readdirSync(t.chosen)], [0, [refused("not-now", name)], []], `${why}, ${what}`);
        t.done();
      }
    }
  });

  it("says the original isn't where Studio left it when it is not the file its record says", async () => {
    for (const [why, more] of Object.entries({
      "neither copy there": (t, one) => (rmSync(one.mac), rmSync(one.kept)),
      "this Mac's copy a byte short": (t, one) => truncateSync(one.mac, 299),
      "a link in the place of this Mac's copy": (t, one) => (renameSync(one.mac, join(t.dir, "elsewhere.mov")), symlinkSync(join(t.dir, "elsewhere.mov"), one.mac)),
      "video/ a link to another folder": (t, one) => (renameSync(dirname(one.mac), join(t.dir, "video")), symlinkSync(join(t.dir, "video"), dirname(one.mac))),
      "the copy in Original files of another size, this Mac's gone": (t, one) => (rmSync(one.mac), truncateSync(one.kept, 301))
    })) {
      const t = world();
      const one = video(t, 1);
      more(t, one);
      const r = await copy(t, one);
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("missing"), []], why);
      quiet(t, r);
      t.done();
    }
  });

  it("copies no final video before the hand-off, of one with Reels alone, or by a name that leaves final/", async () => {
    const main = (over) => (record) => ({ finished: { ...record.finished, parts: { main: { ...record.finished.parts.main, ...over } } } });
    for (const [why, over, more = () => {}] of [
      ["not handed off", () => ({ finished: null })],
      ["Reels alone", (record) => ({ finished: { ...record.finished, parts: { "reel 1": record.finished.parts.main } } })],
      ["no parts", (record) => ({ finished: { ...record.finished, parts: undefined } })],
      ["a way out of final/", main({ file: "final/../x.mp4" }), (t, one) => put(join(one.folder, "x.mp4"), 400, 1)],
      ["final/..", main({ file: "final/.." })],
      ["a folder inside final/", main({ file: "final/in/Talk 1 main.mp4" }), (t, one) => put(join(one.folder, "final/in/Talk 1 main.mp4"), 400, 1)],
      ["not directly in final/, though it leads there", main({ file: "final/in/../Talk 1 main.mp4" })],
      ["not in final/", main({ file: "x.mp4" }), (t, one) => put(join(one.folder, "x.mp4"), 400, 1)],
      ["in another folder, by a name as long as final/", main({ file: "media/Talk 1 main.mp4" })],
      ["no name", main({ file: 5 })],
      ["a byte short", () => ({}), (t, one) => truncateSync(one.handed, 399)],
      ["no size of its own", main({ bytes: undefined })],
      ["a link in its place", () => ({}), (t, one) => (renameSync(one.handed, join(t.dir, "elsewhere.mp4")), symlinkSync(join(t.dir, "elsewhere.mp4"), one.handed))],
      ["final/ a link to another folder", () => ({}), (t, one) => (renameSync(join(one.folder, "final"), join(t.dir, "final")), symlinkSync(join(t.dir, "final"), join(one.folder, "final")))]
    ]) {
      const t = world();
      const one = video(t, 1);
      changed(one, over(one.record));
      more(t, one);
      const r = await copy(t, one, { what: "final" });
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("missing"), []], why);
      quiet(t, r);
      t.done();
    }
  });

  it("ends 1, saying nothing, on a line that is no request of its own", async () => {
    for (const request of [{ what: "thumbnail" }, { what: undefined }, { to: undefined }, { to: 5 }, { what: "constructor" }]) {
      const t = world();
      const one = video(t, 1);
      const r = await untouched(t, () => asApp(t, { id: one.id, what: "original", to: t.chosen, ...request }));
      assert.deepEqual([r.code, r.lines, readdirSync(t.chosen)], [1, [], []], JSON.stringify(request));
      t.done();
    }
  });
});

describe("Copy to… never copies into Dropbox, or one of Studio's own folders, however the folder is reached", () => {
  /** Each folder she might pick: [why, t → the path she picks, the code]. */
  const PICKED = [
    ["a Dropbox", (t) => madeDropbox(t), "dropbox"],
    ["a folder in it", (t) => made(join(madeDropbox(t), "Clips", "out")), "dropbox"],
    ["a link to it", (t) => (symlinkSync(madeDropbox(t), join(t.dir, "link")), join(t.dir, "link")), "dropbox"],
    ["a chain of links to it", (t) => {
      symlinkSync(madeDropbox(t), join(t.dir, "second"));
      symlinkSync(join(t.dir, "second"), join(t.dir, "first"));
      return join(t.dir, "first");
    }, "dropbox"],
    ["~/Dropbox by another name", (t) => (symlinkSync(made(join(t.dir, "Sync")), join(t.home, "Dropbox")), made(join(t.dir, "Sync", "out"))), "dropbox"],
    ["a team's Dropbox in CloudStorage, a link to a folder of another name", (t) => {
      made(join(t.home, "Library", "CloudStorage"));
      symlinkSync(made(join(t.dir, "Team")), join(t.home, "Library", "CloudStorage", "Dropbox-Team"));
      return made(join(t.dir, "Team", "out"));
    }, "dropbox"],
    ...["Dropbox (Old)", "BRIMM Dropbox", "DROPBOX", "Jason’s Dropbox"].flatMap((name) => [
      [`a folder named ${name}`, (t) => made(join(t.dir, name, "out")), "dropbox"],
      [`a link to ${name}`, (t) => (symlinkSync(made(join(t.dir, name)), join(t.dir, "link")), join(t.dir, "link")), "dropbox"]
    ]),
    ["a folder with a Dropbox's mark", (t) => (writeFileSync(join(t.chosen, ".dropbox"), "{}"), t.chosen), "dropbox"],
    ["a folder below one", (t) => (writeFileSync(join(t.chosen, ".dropbox"), "{}"), made(join(t.chosen, "a", "b"))), "dropbox"],
    ["a folder with a Dropbox's cache", (t) => (made(join(t.chosen, ".dropbox.cache")), t.chosen), "dropbox"],
    ["a link to a folder with a mark", (t) => (writeFileSync(join(t.chosen, ".dropbox"), "{}"), symlinkSync(t.chosen, join(t.dir, "link")), join(t.dir, "link")), "dropbox"],
    ["BRIMM Video", (t) => t.root, "studio"],
    ["an episode's folder", (t, one) => one.folder, "studio"],
    ["BRIMM Video Work", (t) => made(workFolder(t.home)), "studio"],
    ["a folder in BRIMM Video Work", (t, one) => made(join(episodeWork(t.home, one.name), "video")), "studio"],
    ["the drop folder", (t) => localDrop(t), "studio"],
    ["a folder in the drop folder", (t) => made(join(localDrop(t), "sub")), "studio"],
    ["a link to the drop folder", (t) => (symlinkSync(localDrop(t), join(t.dir, "link")), join(t.dir, "link")), "studio"]
  ];
  /** A drop folder of this Mac's own, outside BRIMM Video and its work folder, as settings give one. */
  function localDrop(t) {
    const drop = made(join(t.dir, "Drop"));
    writeSettings(t.home, { machine: MAC, root: t.root, checkout: "/checkout", drop: "Drop", dropPath: drop });
    assert.equal(readSettings(t.home).settings.dropPath, drop);
    return drop;
  }

  for (const [why, pick, code] of PICKED) {
    it(`${why}: ${code}`, async () => {
      const t = world();
      const one = video(t, 1);
      const to = pick(t, one);
      const before = snapshotOf(t.dir);
      const r = await copy(t, one, { to });
      assert.deepEqual([r.code, r.lines], [0, [refused(code)]]);
      assert.deepEqual(snapshotOf(t.dir), before, "nothing is written anywhere");
      quiet(t, r);
      t.done();
    });
  }

  it("copies into a folder of the home that holds Dropbox's settings (~/.dropbox), which are no Dropbox", async () => {
    const t = world();
    const one = video(t, 1);
    made(join(t.home, ".dropbox"));
    const to = made(join(t.home, "Clips"));
    const r = await copy(t, one, { to });
    assert.deepEqual([r.last, holds(to)], [done("Talk 1"), ["Talk 1, original.mov"]]);
    quiet(t, r);
    t.done();
  });

  it("copies into a folder whose name only holds the letters of Dropbox inside another word", async () => {
    const t = world();
    const one = video(t, 1);
    const to = made(join(t.dir, "Dropboxes to sort", "MyDropbox"));
    const r = await copy(t, one, { to });
    assert.deepEqual([r.last, holds(to)], [done("Talk 1"), ["Talk 1, original.mov"]]);
    t.done();
  });

  it("refuses, saying it can't tell, a folder it cannot resolve, look at or list", async () => {
    const eperm = () => { throw Object.assign(new Error(`EPERM ${MARKER}`), { code: "EPERM" }); };
    // A stat that fails for `refused` alone; for every other path it is the context's own, undefined for nothing there (edit.js contextFor).
    const statBut = (refused) => (path, opts) => (path === refused ? eperm() : statSync(path, { throwIfNoEntry: false, ...opts }));
    for (const [why, deps] of Object.entries({
      "realpath refused": () => ({ realpath: eperm }),
      "stat of the folder refused": (t) => ({ stat: statBut(t.real) }),
      "stat of a mark above it refused": (t) => ({ stat: statBut(join(dirname(t.real), ".dropbox")) }),
      "stat of BRIMM Video Work refused": (t) => ({ stat: statBut(workFolder(t.home)) }),
      "CloudStorage not listed": (t) => ({ readdir: (path) => (path === join(t.home, "Library", "CloudStorage") ? eperm() : readdirSync(path)) })
    })) {
      const t = world();
      t.real = destinationOf(t.chosen, t.ctx).dir;
      const one = video(t, 1);
      const r = await untouched(t, () => copy(t, one, { deps: deps(t) }));
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("cant-tell"), []], why);
      t.done();
    }
  });

  it("destinationOf gives the real folder with its device and inode, or why not", () => {
    const t = world();
    const s = statSync(t.chosen);
    const got = destinationOf(t.chosen, t.ctx);
    assert.deepEqual(got, { dir: got.dir, id: `${s.dev}:${s.ino}` });
    assert.equal(statSync(got.dir).ino, s.ino);
    writeFileSync(join(t.dir, "a file"), "");
    writeFileSync(join(t.dir, "a program"), "", { mode: 0o755 });
    for (const [why, to, ctx = t.ctx, code] of [
      ["a path that is not whole, though something is there", ".", t.ctx, "cant-tell"],
      ["nothing there", join(t.dir, "nothing"), t.ctx, "cant-tell"],
      ["settings with no root", t.chosen, { ...t.ctx, settings: {} }, "cant-tell"],
      ["a BRIMM Video that is not there", t.chosen, { ...t.ctx, settings: { ...t.ctx.settings, root: join(t.dir, "gone") } }, "cant-tell"],
      ["a file", join(t.dir, "a file"), t.ctx, "drop"],
      ["a file that may be run", join(t.dir, "a program"), t.ctx, "drop"]
    ]) assert.deepEqual(destinationOf(to, ctx), { code }, why);
    // The Dropbox that holds BRIMM Video, on another disk, by its top folder.
    // Its name holds "Dropbox", but not as a word of its own: only that it holds BRIMM Video says it is a Dropbox.
    const top = made(join(t.dir, "Volume", "Library", "CloudStorage", "DropboxTeam"));
    const root = made(join(top, "BRIMM Video"));
    assert.deepEqual(destinationOf(made(join(top, "out")), { ...t.ctx, settings: { ...t.ctx.settings, root } }), { code: "dropbox" });
    assert.deepEqual(destinationOf(root, { ...t.ctx, settings: { ...t.ctx.settings, root } }), { code: "studio" }, "BRIMM Video is named for what it is, though it is in Dropbox");
    t.done();
  });

  it("says it cannot write to a folder that takes no new file", { skip: ROOT }, async () => {
    const shut = world();
    chmodSync(shut.chosen, 0o500);
    try {
      assert.deepEqual(destinationOf(shut.chosen, shut.ctx), { code: "drop" });
    } finally {
      chmodSync(shut.chosen, 0o700);
    }
    shut.done();
    const t = world();
    const one = video(t, 1);
    chmodSync(t.chosen, 0o500);
    try {
      const r = await untouched(t, () => copy(t, one));
      assert.deepEqual(r.last, refused("drop"));
    } finally {
      chmodSync(t.chosen, 0o700);
    }
    t.done();
  });

  it("says there isn't room, before anything, on a disk without the file and ROOM_SPARE, and failed on one that will not say", async () => {
    for (const [why, statfs, expected] of [
      ["a byte too little", () => ({ bavail: 300 + ROOM_SPARE - 1, bsize: 1 }), refused("room")],
      ["a disk that will not say", () => { throw Object.assign(new Error(`EIO ${MARKER}`), { code: "EIO" }); }, refused("failed")]
    ]) {
      const t = world();
      const one = video(t, 1);
      rmSync(one.mac);
      const read = reader();
      const r = await untouched(t, () => copy(t, one, { deps: { spawn: read.spawn, isWhole: (p) => p !== one.kept, statfs } }));
      assert.deepEqual([r.last, read.started, readdirSync(t.chosen)], [expected, [], []], why);
      t.done();
    }
    // Just enough, asked of the folder she picked.
    const t = world();
    const one = video(t, 1);
    const asked = [];
    const r = await copy(t, one, { deps: { statfs: (path) => (asked.push(statSync(path).ino), { bavail: 300 + ROOM_SPARE, bsize: 1 }) } });
    assert.deepEqual([r.last, asked], [done("Talk 1"), [statSync(t.chosen).ino]]);
    t.done();
  });
});

describe("Copy to… stops, or fails, and leaves nothing behind", () => {
  it("when she stops it, at its start, while it copies or once it is whole, whichever way the stop comes", async () => {
    for (const [why, when, stopIt] of [
      ["SIGTERM at its start", 0, ({ signals }) => signals.emit("SIGTERM")],
      ["a cancel line", 0, ({ stdin }) => stdin.write('{"cancel":true}\n')],
      ["the end of stdin, as the app quits", 0, ({ stdin }) => stdin.end()],
      ["SIGTERM part way", 8 * MiB, ({ signals }) => signals.emit("SIGTERM")],
      ["SIGTERM once it is whole", 20 * MiB, ({ signals }) => signals.emit("SIGTERM")],
      // After the last of it is written, while its end is read: only the check once it is copied hears it.
      ["a signal as its end is read", 20 * MiB, ({ signals }) => setImmediate(() => signals.emit("SIGTERM"))]
    ]) {
      const t = world();
      const one = video(t, 1, { bytes: 20 * MiB });
      let once = false;
      const r = await untouched(t, () => copy(t, one, { deps: { progressBytes: 1 }, onLine: (l, world) => l.event === "progress" && l.done === when && !once && (once = true) && stopIt(world) }));
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("stopped"), []], why);
      // Nothing is said after the stop but that it stopped.
      assert.equal(r.lines.at(-2).done, when, why);
      t.done();
    }
  });

  it("when the source is no longer its size by the time it is opened", async () => {
    for (const [why, change] of Object.entries({ longer: (path) => appendFileSync(path, "more"), shorter: (path) => truncateSync(path, 299) })) {
      const t = world();
      const one = video(t, 1);
      const r = await copy(t, one, { deps: { statfs: () => (change(one.mac), plenty()) } });
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("failed"), []], why);
      t.done();
    }
  });

  it("when the file is swapped for another as it is opened, and back before it is read", async () => {
    const t = world();
    const one = video(t, 1);
    put(`${one.mac}.other`, 300, 9);
    let opened = 0;
    // Another file of its size takes its place as copyout.js holds it open, and it is back before it is read. Renames only: writing a file in here
    // would open it through the watched openSync.
    const deny = (name, path) => {
      if (path !== one.mac) return null;
      opened += 1;
      if (opened === 1) {
        renameSync(one.mac, `${one.mac}.aside`);
        renameSync(`${one.mac}.other`, one.mac);
      } else if (opened === 2) {
        renameSync(`${one.mac}.aside`, one.mac);
      }
      return null;
    };
    const { result: r } = await watched(() => copy(t, one), { names: ["openSync"], deny });
    assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("failed"), []]);
    t.done();
  });

  it("when the source cannot be opened", async () => {
    const t = world();
    const one = video(t, 1);
    const deny = (name, path) => (path === one.mac ? Object.assign(new Error(`EACCES ${MARKER}`), { code: "EACCES" }) : null);
    const { result: r } = await watched(() => copy(t, one), { names: ["openSync"], deny });
    assert.deepEqual([r.code, r.last, readdirSync(t.chosen)], [0, refused("failed"), []]);
    quiet(t, r);
    t.done();
  });

  it("when the folder turns out to be in Dropbox, or the path to lead elsewhere, by the time the copy is whole", async () => {
    for (const [why, turn, code] of [
      ["a Dropbox's mark appears in it", (t) => writeFileSync(join(t.chosen, ".dropbox"), "{}"), "dropbox"],
      ["the link she picked leads to another folder", (t) => (rmSync(t.link), symlinkSync(made(join(t.dir, "other")), t.link)), "failed"],
      ["the link she picked leads into Dropbox", (t) => (rmSync(t.link), symlinkSync(madeDropbox(t), t.link)), "dropbox"]
    ]) {
      const t = world();
      const one = video(t, 1);
      t.link = join(t.dir, "link");
      symlinkSync(t.chosen, t.link);
      let once = false;
      const r = await copy(t, one, { to: t.link, onLine: (l) => l.event === "progress" && !once && (once = true) && turn(t) });
      assert.deepEqual([r.last, holds(t.chosen).filter((name) => name !== ".dropbox")], [refused(code), []], why);
      quiet(t, r);
      t.done();
    }
  });

  it("when the source changes while it is copied, longer or only rewritten", async () => {
    for (const [why, change] of Object.entries({
      longer: (path) => appendFileSync(path, "more"),
      "rewritten at the same length": (path) => {
        writeFileSync(path, content(20 * MiB, 9), "latin1");
        utimesSync(path, new Date(), new Date(Date.now() + 5000));
      }
    })) {
      const t = world();
      const one = video(t, 1, { bytes: 20 * MiB });
      let once = false;
      const r = await copy(t, one, { deps: { progressBytes: 1 }, onLine: (l) => l.event === "progress" && l.done === 8 * MiB && !once && (once = true) && change(one.mac) });
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused("failed"), []], why);
      quiet(t, r);
      t.done();
    }
  });

  it("but not when this Mac's copy is taken off meanwhile, the copy still whole", async () => {
    const t = world();
    const one = video(t, 1, { bytes: 20 * MiB });
    const bytes = readFileSync(one.mac);
    let once = false;
    const r = await copy(t, one, { deps: { progressBytes: 1 }, onLine: (l) => l.event === "progress" && l.done === 8 * MiB && !once && (once = true) && rmSync(one.mac) });
    assert.deepEqual([r.last, holds(t.chosen)], [done("Talk 1"), ["Talk 1, original.mov"]]);
    assert.deepEqual(readFileSync(join(t.chosen, "Talk 1, original.mov")), bytes);
    t.done();
  });

  it("when the disk fills, or the folder will not take it", async () => {
    for (const [why, code, said] of [["a full disk", "ENOSPC", "room"], ["a folder that refuses", "EACCES", "drop"]]) {
      const t = world();
      const one = video(t, 1);
      const deny = (name, path) => (basename(path).startsWith(".brimm-copying") ? Object.assign(new Error(`${code} ${MARKER}`), { code }) : null);
      const { result: r } = await watched(() => untouched(t, () => copy(t, one)), { names: ["mkdirSync"], deny });
      assert.deepEqual([r.last, readdirSync(t.chosen)], [refused(said), []], why);
      t.done();
    }
  });

  it("when the video may no longer be copied: asked again once the copy is whole, and named as it is known then", async () => {
    for (const [why, then, expected] of [
      ["answered a session while it was copied", (t, one) => changed(one, SESSION), refused("not-now", LABEL)],
      ["another version of it made a session", (t, one) => video(t, 2, { over: { ...SESSION, versionOf: one.id } }), refused("not-now", LABEL)],
      ["its newest record cut in half", (t, one) => writeFileSync(recordFile(one.folder, 2), "{"), refused("not-now", "")]
    ]) {
      const t = world();
      const one = video(t, 1);
      let once = false;
      const r = await copy(t, one, { onLine: (l) => l.event === "progress" && !once && (once = true) && then(t, one) });
      assert.deepEqual([r.last, readdirSync(t.chosen)], [expected, []], why);
      assert.equal(JSON.stringify(r.last).includes("Talk 1"), false, why);
      quiet(t, r);
      t.done();
    }
  });

  it("but names the copy and says it by the name it has once it is whole", async () => {
    const t = world();
    const one = video(t, 1);
    let once = false;
    const r = await copy(t, one, { onLine: (l) => l.event === "progress" && !once && (once = true) && changed(one, { name: { text: "Talk one", placeholder: false } }) });
    assert.deepEqual([r.last, holds(t.chosen)], [done("Talk one"), ["Talk one, original.mov"]]);
    t.done();
  });

  it("when the folder is swapped for a link into Dropbox while it copies: refused, and the hidden folder gone", { skip: NOT_A_MAC }, async () => {
    const t = world();
    const one = video(t, 1, { bytes: 20 * MiB });
    const dropbox = madeDropbox(t);
    const aside = join(t.dir, "aside");
    let once = false;
    const swap = () => (renameSync(t.chosen, aside), symlinkSync(dropbox, t.chosen));
    const r = await copy(t, one, { onLine: (l) => l.event === "progress" && !once && (once = true) && swap() });
    assert.deepEqual([r.last, readdirSync(dropbox), readdirSync(aside)], [refused("dropbox"), [], []]);
    quiet(t, r);
    t.done();
  });

  it("when the folder goes into Dropbox while it copies, a link to it left in its place", async () => {
    const t = world();
    const one = video(t, 1, { bytes: 20 * MiB });
    const dropbox = madeDropbox(t);
    const moved = join(dropbox, "chosen");
    let once = false;
    const swap = () => (renameSync(t.chosen, moved), symlinkSync(moved, t.chosen));
    const r = await copy(t, one, { onLine: (l) => l.event === "progress" && !once && (once = true) && swap() });
    assert.deepEqual(r.last, refused("dropbox"));
    if (process.platform === "darwin") assert.deepEqual(readdirSync(moved), []);
    else assert.deepEqual(holds(moved).filter((name) => !name.startsWith(".brimm-copying")), []);
    quiet(t, r);
    t.done();
  });

  it("when the folder is swapped for another, not in Dropbox, while it copies", { skip: NOT_A_MAC }, async () => {
    const t = world();
    const one = video(t, 1, { bytes: 20 * MiB });
    const aside = join(t.dir, "aside");
    let once = false;
    const swap = () => (renameSync(t.chosen, aside), mkdirSync(t.chosen));
    const r = await copy(t, one, { onLine: (l) => l.event === "progress" && !once && (once = true) && swap() });
    assert.deepEqual([r.last, readdirSync(t.chosen), readdirSync(aside)], [refused("failed"), [], []]);
    t.done();
  });
});

describe("Copy to… takes each name as it is when it takes it, and removes only what a run of its own left", () => {
  it("a file that takes the name just before the copy does stays, and the copy is ' 2'", async () => {
    const t = world();
    const one = video(t, 1);
    let taken = false;
    const deny = (name) => {
      if (!taken) writeFileSync(join(t.chosen, "Talk 1, original.mov"), "hers");
      taken = true;
      return null;
    };
    const { result: r } = await watched(() => copy(t, one), { names: ["linkSync"], deny });
    assert.deepEqual([r.last, holds(t.chosen), taken], [done("Talk 1"), ["Talk 1, original 2.mov", "Talk 1, original.mov"], true]);
    assert.equal(readFileSync(join(t.chosen, "Talk 1, original.mov"), "utf8"), "hers");
    t.done();
  });

  it("renames the copy in on a disk with no hard links", async () => {
    for (const code of ["EPERM", "ENOTSUP"]) {
      const t = world();
      const one = video(t, 1);
      const deny = () => Object.assign(new Error(`${code}: link`), { code });
      const { result: r } = await watched(() => untouched(t, () => copy(t, one)), { names: ["linkSync"], deny });
      assert.deepEqual([r.last, readdirSync(t.chosen)], [done("Talk 1"), ["Talk 1, original.mov"]], code);
      t.done();
    }
  });

  it("removes a dead run's half-made folder at the next copy into the folder, and leaves hers, a link and a live run's", async () => {
    const t = world();
    const one = video(t, 1);
    put(join(t.chosen, ".brimm-copying-999-1", "video.mov"), 30, 1);
    put(join(t.chosen, ".brimm-copying-999-2", "video.mp4"), 30, 1);
    // Where a disk with no extended attributes (a USB stick) keeps them beside the file: they go with it.
    put(join(t.chosen, ".brimm-copying-999-2", "._video.mp4"), 30, 1);
    put(join(t.chosen, ".brimm-copying-999-3", "video.mov"), 30, 1);
    put(join(t.chosen, ".brimm-copying-999-3", "notes.txt"), 30, 1);
    put(join(t.chosen, ".brimm-copying-999-4", "video.mov"), 30, 1);
    put(join(t.chosen, ".brimm-copying-999-4", "._notes.txt"), 30, 1);
    // A link to a folder of hers that looks like a half-made one. Its folder is outside the chosen one, so the sweep cannot empty it first and
    // leave the link pointing at nothing.
    const hers = join(t.dir, "hers");
    put(join(hers, "video.mov"), 30, 1);
    symlinkSync(hers, join(t.chosen, ".brimm-copying-999-5"));
    put(join(t.chosen, ".brimm-copying-4242-1", "video.mov"), 30, 1);
    // This run's own pid is never taken for a run that has gone: the copy takes the next name.
    put(join(t.chosen, `.brimm-copying-${process.pid}-1`, "video.mov"), 30, 1);
    put(join(t.chosen, ".brimm-adding-999-1", "video.mov"), 30, 1);
    const r = await copy(t, one, { deps: { alive: (pid) => pid === 4242 } });
    assert.deepEqual(r.last, done("Talk 1"));
    assert.deepEqual(holds(t.chosen), [".brimm-adding-999-1", ".brimm-copying-4242-1", ".brimm-copying-999-3", ".brimm-copying-999-4", ".brimm-copying-999-5", `.brimm-copying-${process.pid}-1`, "Talk 1, original.mov"].sort());
    assert.deepEqual(readdirSync(join(t.chosen, ".brimm-copying-999-3")).sort(), ["notes.txt", "video.mov"]);
    assert.deepEqual(readdirSync(join(t.chosen, ".brimm-copying-999-4")).sort(), ["._notes.txt", "video.mov"]);
    assert.equal(lstatSync(join(t.chosen, ".brimm-copying-999-5")).isSymbolicLink(), true);
    assert.deepEqual(readdirSync(hers), ["video.mov"], "her file, through the link");
    t.done();
  });
});

describe("Copy to… onto a USB stick (exFAT, which keeps no hard links and no extended attributes of its own)", { skip: NOT_A_MAC }, () => {
  let image = null;
  let why = "";
  const t0 = {};
  before(() => {
    const t = setup();
    t0.t = t;
    const dmg = join(t.dir, "usb.dmg");
    const at = made(join(t.dir, "usb"));
    const hdiutil = (...args) => spawnSync("/usr/bin/hdiutil", args, { encoding: "utf8", timeout: 60000 });
    const created = hdiutil("create", "-quiet", "-size", "30m", "-fs", "ExFAT", "-volname", "BRIMMTEST", dmg);
    const attached = created.status === 0 && hdiutil("attach", "-quiet", "-nobrowse", "-mountpoint", at, dmg);
    if (attached && attached.status === 0) image = { at, detach: () => hdiutil("detach", "-quiet", "-force", at) };
    else why = `no disk image here: ${(attached || created).stderr}`;
  });
  after(() => {
    image?.detach();
    t0.t.done();
  });
  /** A world whose chosen folder is one of its own on the disk image. */
  const onImage = (name) => {
    const t = setup();
    t.chosen = made(join(image.at, name));
    return t;
  };

  it("copies the file whole, by rename", async (context) => {
    if (!image) return context.skip(why);
    const t = onImage("whole");
    const one = video(t, 1, { bytes: 3 * MiB });
    const r = await untouched(t, () => copy(t, one));
    assert.deepEqual([r.last, holds(t.chosen)], [done("Talk 1"), ["Talk 1, original.mov"]]);
    assert.deepEqual(readFileSync(join(t.chosen, "Talk 1, original.mov")), readFileSync(one.mac));
    t.done();
  });

  it("leaves nothing when she stops it part way, or the stick fills", async (context) => {
    if (!image) return context.skip(why);
    const stopped = onImage("stopped");
    const one = video(stopped, 1, { bytes: 20 * MiB });
    let once = false;
    const r = await untouched(stopped, () => copy(stopped, one, { deps: { progressBytes: 1 }, onLine: (l, { signals }) => l.done === 8 * MiB && !once && (once = true) && signals.emit("SIGTERM") }));
    assert.deepEqual([r.last, readdirSync(stopped.chosen)], [refused("stopped"), []]);
    stopped.done();
    const full = onImage("full");
    const two = video(full, 1, { bytes: 40 * MiB });
    const filled = await untouched(full, () => copy(full, two));
    assert.deepEqual([filled.last, readdirSync(full.chosen)], [refused("room"), []]);
    full.done();
  });

  it("removes what a dead run left there, with the file it keeps its attributes in", async (context) => {
    if (!image) return context.skip(why);
    const t = onImage("left");
    const one = video(t, 1);
    put(join(t.chosen, ".brimm-copying-999-1", "video.mov"), 30, 1);
    const xattr = spawnSync("/usr/bin/xattr", ["-w", "com.apple.metadata:test", "x", join(t.chosen, ".brimm-copying-999-1", "video.mov")]);
    assert.equal(xattr.status, 0, String(xattr.stderr));
    assert.ok(readdirSync(join(t.chosen, ".brimm-copying-999-1")).includes("._video.mov"), "the stick keeps them beside the file");
    const r = await copy(t, one);
    assert.deepEqual([r.last, readdirSync(t.chosen).filter((name) => !name.startsWith("._"))], [done("Talk 1"), ["Talk 1, original.mov"]]);
    t.done();
  });
});

describe("copyout.js as a program", () => {
  it("ends 2 under Claude, saying nothing", () => {
    const t = setup();
    const before = snapshotOf(t.home);
    const r = spawnSync(process.execPath, [join(TOOL, "copyout.js"), "copy"], { env: { HOME: t.home, BRIMM_VIDEO_HOME: t.home, CLAUDECODE: "1", PATH: process.env.PATH }, input: `${JSON.stringify({ id: "e-20261014-c10001", what: "original", to: t.dir })}\n`, encoding: "utf8", timeout: 20000 });
    assert.deepEqual([r.status, r.stdout, r.stderr], [2, "", ""]);
    assert.deepEqual(snapshotOf(t.home), before);
    t.done();
  });
});

// `add.js add` (spec 2026-12-16-library-window-design 5.9, plan L2 Task 6): each video written whole in a hidden folder of its own in the
// drop folder, then renamed in under its own name, with progress in words, and nothing ever written through a link. Each test has a made-up
// home of its own (add-world.js); nothing here touches the real Downloads, Desktop, Dropbox, a drive, a drop folder, ps, ffprobe or the
// Dropbox reader, which are stand-ins.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { ADD_WORDS, addMain, look, partWords } from "../add.js";
import { dropKey } from "../drop-key.js";
import { addAnywayFile, markOf } from "../duplicates.js";
import { ZOOM_HELD } from "../filing.js";
import { sizeText } from "../kinds.js";
import { isMedia } from "../lib.js";
import { realOf } from "../places.js";
import { runsFolder, settingsFile } from "../settings.js";
import { underClaude } from "../under-claude.js";
import { addWorld } from "./add-world.js";
import { episodeAs } from "./episodes.js";
import { watched } from "./watched-fs.js";

const MAC = "Mac Studio";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: "2026-10-20T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: MAC, account: "a", outcome: "read" });
const GB = 1000 ** 3;
const HALF = /^\.brimm-adding-\d+-\d+$/;

/** A Stats like `s`, of `size` bytes: the same methods, device and inode. */
const sized = (s, size) => Object.assign(Object.create(Object.getPrototypeOf(s)), s, { size });

/** The world's stat, giving each file in `sizes` (a Map of real path to bytes) the size it is said to have: a stand-in for a big video. */
const withSizes = (t, sizes) => {
  const stat = t.ctx.deps.stat;
  return (path, opts) => {
    const s = stat(path, opts);
    const real = realOf(path);
    return sizes.has(real) ? sized(s, sizes.get(real)) : s;
  };
};

/** An episode in the world's Episodes whose recording is `bytes` bytes and runs `seconds` seconds. */
const episodeOf = (t, { id, day, bytes, seconds }) =>
  episodeAs(t, {
    id,
    name: `2026-12-${day} Talk ${day} (${MAC})`,
    record: {
      kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: `Talk ${day}`, placeholder: false },
      video: { file: `Talk ${day}.mov`, bytes, seconds, recorded: `2026-12-${day}`, recordedFrom: "video" },
      imported: { on: MAC, at: `2026-12-${day}T10:00:00-05:00` }, label: `Video of ${Number(day)} Dec, 10:00 (${MAC})`
    }
  });

/** The request the window sends for `paths`, from look's own items: each file's index, path, key and bytes, `how` (Copy, which this file
    tests, unless said: Move is add-move.test.js's), and `anyway`. */
function requestFor(t, paths, { how = "copy", anyway = false } = {}) {
  const seen = look(paths, t.ctx);
  return paths.map((path, index) => ({ index, path, key: seen.items[index].key, bytes: seen.items[index].bytes, how, anyway }));
}

/** addMain add run in this process on the world of `t`, given `files` on its one stdin line (or `line`, as given): its code, its events, its
    stdout and what it wrote to stderr. `onEvent(event)` is called as each event is written, before add.js goes on. `env` and `deps` lay
    others on the world's. */
async function addOn(t, files, opts = {}) {
  const { env = {}, deps = {}, line, onEvent = () => {} } = opts;
  const stdin = new PassThrough();
  const out = [];
  const events = [];
  const stdout = {
    write: (chunk) => {
      out.push(String(chunk));
      for (const one of String(chunk).split("\n").filter(Boolean)) {
        const event = JSON.parse(one);
        events.push(event);
        onEvent(event);
      }
      return true;
    }
  };
  const err = [];
  const realErr = process.stderr.write;
  const realError = console.error;
  process.stderr.write = (chunk) => (err.push(String(chunk)), true);
  console.error = (...args) => err.push(args.join(" "));
  try {
    // The app keeps stdin open while it runs, and its end is a stop (add-cancel.test.js): it is ended only once add.js has.
    stdin.write(`${line !== undefined ? line : JSON.stringify({ files })}\n`);
    const code = await addMain(["add"], { home: t.home, env: { ...t.ctx.env, ...env }, stdin, stdout, deps: { ...t.ctx.deps, ...deps } });
    stdin.end();
    return { code, events, out: out.join(""), err: err.join("") };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}

/** What a folder holds, the half-made folders opened: their names, and `<folder>/<name>` for what is in each dot folder. */
function listing(dir) {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const s = lstatSync(join(dir, name));
    if (name.startsWith(".") && s.isDirectory()) for (const inner of readdirSync(join(dir, name)).sort()) found.push(`${name}/${inner}`);
    else found.push(name);
  }
  return found;
}

/** A reader that says it has read each of `counts` bytes, as brimm-read-through does, line by line on its stdout: `readAll` as readThrough is
    called, and the `spawn` it is given. `fail` makes it end as a reader that could not read. `then` runs once it has read. */
function readerSaying(t, counts, { fail = false, then = () => {} } = {}) {
  const started = [];
  const spawn = (program, args) => {
    started.push([program, ...args]);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    setImmediate(() => {
      for (const n of counts) child.stdout.write(`${n}\n`);
      child.stdout.end();
      child.stderr.end();
      setImmediate(() => child.emit("close", fail ? 1 : 0));
    });
    return child;
  };
  const readAll = (path, { spawn: start }) =>
    new Promise((done, failed) => {
      t.read.push(path);
      const child = start("brimm-read-through", [path], { stdio: ["ignore", "pipe", "pipe"] });
      child.stdout.on("data", () => {});
      child.on("close", (code) => {
        if (code !== 0) return failed(new Error("Dropbox sent nothing of it"));
        then();
        done();
      });
    });
  return { spawn, readAll, started };
}

/** The bytes of the file at `path`, its inode and its time. */
const stateOf = (path) => {
  const s = statSync(path);
  return { bytes: readFileSync(path, "utf8"), ino: s.ino, mtimeMs: s.mtimeMs };
};

/** The process table as ps gives it, with a claude above this process: the app's chat. */
const START = "Thu Dec 17 09:00:00 2026";
const claudeAboveTable = () =>
  [`    1     0 ${START} /sbin/launchd`, `  500     1 ${START} /usr/local/bin/claude --print`, `${String(process.pid).padStart(5)}   500 ${START} node add.js add`, ""].join("\n");

describe("add: each video whole in the drop folder", () => {
  it("copies from a drive whole, in its own hidden folder, then renames it in", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", "drive bytes ".repeat(30));
    assert.notEqual(t.ctx.deps.stat(src).dev, t.ctx.deps.stat(t.drop).dev, "the stand-in stat gives the drive a device of its own");
    const before = stateOf(src);
    let during = null;
    const run = await addOn(t, requestFor(t, [src]), {
      onEvent: (event) => {
        if (event.event === "progress" && event.done > 0 && during === null) during = listing(t.drop);
      }
    });
    assert.equal(run.code, 0);
    assert.equal(during.length, 1, "while it is made, the drop folder holds only the half-made file");
    const [folder, file] = during[0].split("/");
    assert.match(folder, HALF);
    assert.equal(file, "video.mov");
    assert.equal(isMedia(folder), false, "the half-made folder is passed over by the import");
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);
    const final = join(t.drop, "Talk.mov");
    assert.equal(readFileSync(final, "utf8"), before.bytes);
    const added = run.events.find((e) => e.event === "added");
    assert.deepEqual(added, { event: "added", index: 0, key: dropKey(lstatSync(final)), words: ADD_WORDS.added });
    assert.deepEqual(stateOf(src), before, "the original is still there, as it was");
    assert.deepEqual(t.clones, [], "a file from another device is copied, not cloned");
    assert.deepEqual(run.events.at(-1), { event: "done", added: 1, failed: 0, stopped: false });
    t.done();
  });

  it("clones a file on the same disk into a fresh name, never onto one", async () => {
    const t = addWorld();
    const src = t.put("downloads", "Talk.mov", 120);
    const files = requestFor(t, [src]);
    const calls = [];
    const clone = (from, to) => {
      calls.push({ from, to, there: existsSync(to), at: realOf(process.cwd()) });
      return t.ctx.deps.clone(from, to);
    };
    const { result: run, calls: opened } = await watched(() => addOn(t, files, { deps: { clone } }), { names: ["openSync", "createReadStream"] });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].there, false, "the clone's name is not there when it is called");
    assert.equal(calls[0].at, realOf(t.drop), "it is made inside the drop folder");
    assert.match(calls[0].to, /^\.brimm-adding-\d+-\d+\/video\.mov$/);
    assert.equal(realOf(calls[0].from), realOf(src));
    assert.deepEqual(opened.filter((call) => realOf(call.path) === realOf(src)), [], "no stream of the original is opened");
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);
    assert.equal(run.events.filter((e) => e.event === "added").length, 1);
    t.done();
  });

  it("gives progress in words, and a first event at once", async () => {
    assert.equal(partWords(Math.round(1.2 * GB), Math.round(4.2 * GB)), "1.2 of 4.2 GB");
    assert.equal(ADD_WORDS.adding(partWords(Math.round(1.2 * GB), Math.round(4.2 * GB))), "Adding · 1.2 of 4.2 GB");
    for (const total of [64, 300 * 1024 ** 2, Math.round(4.2 * GB), 3 * 1024 ** 4]) assert.ok(partWords(total, total).endsWith(` of ${sizeText(total)}`), sizeText(total));

    const t = addWorld();
    const small = t.put("drive", "Small.mov", 64);
    const run = await addOn(t, requestFor(t, [small]));
    const first = run.events[0];
    assert.deepEqual(first, { event: "progress", index: 0, done: 0, total: 64, words: "Adding · 0 of 64 B" });

    // A 4.2 GB video, not whole here, read 1.2 GB of the way: its row says so.
    const big = t.put("downloads", "Big.mov");
    t.ctx.deps.stat = withSizes(t, new Map([[realOf(big), Math.round(4.2 * GB)]]));
    let whole = false;
    t.ctx.deps.isWhole = () => whole;
    const reader = readerSaying(t, [Math.round(1.2 * GB)], { then: () => (whole = true) });
    const bigRun = await addOn(t, requestFor(t, [big]), { deps: { readAll: reader.readAll, spawn: reader.spawn } });
    assert.equal(bigRun.events[0].done, 0);
    assert.ok(bigRun.events.some((e) => e.event === "progress" && e.words === "Adding · 1.2 of 4.2 GB"), JSON.stringify(bigRun.events));
    // Its 4.2 GB is only the stand-in stat's: the file itself is small, so the made copy is not the look's size, and the run ends "changed".
    assert.equal(bigRun.events.find((e) => e.event === "failed")?.code, "changed");
    assert.equal(bigRun.events.some((e) => e.event === "added"), false);
    t.done();
  });

  it("brings an online-only Dropbox file down first, with its own progress, and only copies it", async () => {
    const t = addWorld();
    const src = t.put("dropbox", "Cut.mov", 64);
    let whole = false;
    t.ctx.deps.isWhole = () => whole;
    const files = requestFor(t, [src]);
    assert.deepEqual([look([src], t.ctx).lines[0].how, look([src], t.ctx).lines[0].fixed], ["copy", true], "a Dropbox file is only copied");
    const before = stateOf(src);
    const reader = readerSaying(t, [32, 64], { then: () => (whole = true) });
    const run = await addOn(t, files, { deps: { readAll: reader.readAll, spawn: reader.spawn, progressBytes: 16 } });
    assert.deepEqual(t.read.map(realOf), [realOf(src)]);
    const words = run.events.filter((e) => e.event === "progress").map((e) => e.words);
    assert.ok(words.includes("Bringing it from Dropbox · 32 of 64 B"), JSON.stringify(words));
    assert.ok(words.includes("Bringing it from Dropbox · 64 of 64 B"), JSON.stringify(words));
    assert.equal(run.events.filter((e) => e.event === "added").length, 1);
    assert.deepEqual(listing(t.drop), ["Cut.mov"]);
    assert.deepEqual(stateOf(src), before, "the Dropbox file is only copied");
    t.done();
  });

  it("brings a file elsewhere that is not whole with Adding words", async () => {
    const t = addWorld();
    const src = t.put("desktop", "Other.mov", 64);
    let whole = false;
    t.ctx.deps.isWhole = () => whole;
    const reader = readerSaying(t, [64], { then: () => (whole = true) });
    const run = await addOn(t, requestFor(t, [src]), { deps: { readAll: reader.readAll, spawn: reader.spawn } });
    const words = run.events.filter((e) => e.event === "progress").map((e) => e.words);
    assert.ok(words.length > 0 && words.every((w) => w.startsWith("Adding · ")), JSON.stringify(words));
    assert.equal(run.events.filter((e) => e.event === "added").length, 1);

    // A reader that fails on a file that is not in Dropbox: Studio can't read it, and Dropbox is not blamed.
    const t2 = addWorld();
    const other = t2.put("desktop", "Other.mov", 64);
    t2.ctx.deps.isWhole = () => false;
    const failing = readerSaying(t2, [], { fail: true });
    const failed = await addOn(t2, requestFor(t2, [other]), { deps: { readAll: failing.readAll, spawn: failing.spawn } });
    assert.deepEqual(failed.events.find((e) => e.event === "failed"), { event: "failed", index: 0, code: "read", words: ADD_WORDS.failed.read });
    assert.deepEqual(readdirSync(t2.drop), []);
    t.done();
    t2.done();
  });

  it("says Dropbox didn't bring it when the reader fails", async () => {
    const t = addWorld();
    const src = t.put("dropbox", "Cut.mov", 64);
    t.ctx.deps.isWhole = () => false;
    const failing = readerSaying(t, [], { fail: true });
    const run = await addOn(t, requestFor(t, [src]), { deps: { readAll: failing.readAll, spawn: failing.spawn } });
    assert.deepEqual(run.events.find((e) => e.event === "failed"), { event: "failed", index: 0, code: "dropbox", words: ADD_WORDS.failed.dropbox });

    // A reader that ends well, leaving the file still not whole here, is the same.
    const quiet = readerSaying(t, [64]);
    const again = await addOn(t, requestFor(t, [src]), { deps: { readAll: quiet.readAll, spawn: quiet.spawn } });
    assert.equal(again.events.find((e) => e.event === "failed").code, "dropbox");
    assert.deepEqual(readdirSync(t.drop), []);
    assert.deepEqual(again.events.at(-1), { event: "done", added: 0, failed: 1, stopped: false });
    t.done();
  });

  it("refuses a file that grew since the look, writing nothing", async () => {
    const t = addWorld();
    const src = t.put("downloads", "Screen Recording.mov", 64);
    const files = requestFor(t, [src]);
    appendFileSync(src, "more frames");
    const run = await addOn(t, files);
    assert.deepEqual(run.events, [
      { event: "failed", index: 0, code: "changed", words: "Couldn't add it: it changed while it was being added." },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(readdirSync(t.drop), []);
    t.done();
  });

  it("refuses a file that grows while it is copied, and leaves nothing half-made", async () => {
    const t = addWorld();
    const src = t.put("drive", "Screen Recording.mov", 64);
    const files = requestFor(t, [src]);
    // The copy reads to the file's end: frames written as it starts are copied too, and the size then is not the look's.
    const run = await addOn(t, files, {
      onEvent: (e) => {
        if (e.event === "progress" && e.done === 0) appendFileSync(src, "more frames");
      }
    });
    assert.equal(run.events.find((e) => e.event === "failed").code, "changed");
    assert.deepEqual(readdirSync(t.drop), []);
    t.done();
  });

  it("never overwrites a name in the drop folder", async () => {
    const t = addWorld();
    const waiting = t.put("drop", "Talk.mov", "the first talk");
    const before = stateOf(waiting);
    const src = t.put("drive", "Talk.mov", "the second talk");
    const run = await addOn(t, requestFor(t, [src]));
    assert.equal(run.events.filter((e) => e.event === "added").length, 1);
    assert.deepEqual(listing(t.drop), ["Talk 2.mov", "Talk.mov"]);
    assert.deepEqual(stateOf(waiting), before, "the first is untouched");
    assert.equal(readFileSync(join(t.drop, "Talk 2.mov"), "utf8"), "the second talk");
    // And a third goes to Talk 3.mov.
    const third = t.put("drive", "Again/Talk.mov", "the third talk");
    await addOn(t, requestFor(t, [third]));
    assert.deepEqual(listing(t.drop), ["Talk 2.mov", "Talk 3.mov", "Talk.mov"]);
    t.done();
  });

  // A file Finder moves into the drop folder under the copy's name at the very moment the copy is put in place (Jason, 18 Dec 2026: the hard
  // link allowed). link(2) refuses a taken name, where a rename would write over it.
  for (const how of ["copy", "move"]) {
    it(`keeps a file that takes the name just as the copy is put in place, and gives the copy the next free name (${how} from a drive)`, async () => {
      const t = addWorld();
      const hers = "hers, moved in by Finder";
      const src = t.put("drive", "Talk.mov", "the talk added");
      let planted = 0;
      const { result: run, calls } = await watched(() => addOn(t, requestFor(t, [src], { how })), {
        names: ["renameSync", "linkSync", "unlinkSync"],
        deny: (name, path) => {
          if (name !== "unlinkSync" && !planted && HALF.test(path.split("/")[0]) && /^video\.mov$/.test(path.split("/")[1] || "")) {
            planted += 1;
            writeFileSync(join(t.drop, "Talk.mov"), hers);
          }
          return null;
        }
      });
      assert.equal(planted, 1);
      const added = run.events.filter((e) => e.event === "added");
      assert.equal(added.length, 1, JSON.stringify(run.events));
      assert.deepEqual(listing(t.drop), ["Talk 2.mov", "Talk.mov"], "no half-made folder is left");
      assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), hers, "hers stays as she put it");
      assert.equal(readFileSync(join(t.drop, "Talk 2.mov"), "utf8"), "the talk added");
      assert.equal(added[0].key, dropKey(lstatSync(join(t.drop, "Talk 2.mov"))));
      assert.equal(lstatSync(join(t.drop, "Talk 2.mov")).nlink, 1, "one name for the copy, in the drop folder");
      // The copy is hard-linked in from its half-made folder, both in the drop folder, and its name there then taken away.
      const placing = calls.filter((c) => ["renameSync", "linkSync"].includes(c.name) && HALF.test(c.path.split("/")[0]));
      assert.deepEqual(placing.map((c) => c.name), ["linkSync", "linkSync"], "the taken name refused, the next one given");
      assert.ok(calls.some((c) => c.name === "unlinkSync" && c.path === placing[0].path), "its name in the half-made folder goes");
      assert.equal(existsSync(src), how === "copy", "a Move's original goes to the drive's Trash once the copy is in");
      t.done();
    });
  }

  it("renames the copy in, as before, on a disk that makes no hard link", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", "the talk added");
    const { result: run } = await watched(() => addOn(t, requestFor(t, [src])), {
      names: ["linkSync"],
      deny: (name, path) => Object.assign(new Error(`ENOTSUP: operation not supported, link '${path}'`), { code: "ENOTSUP" })
    });
    assert.deepEqual(run.events.map((e) => e.event).filter((e) => e !== "progress"), ["added", "done"], JSON.stringify(run.events));
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);
    assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), "the talk added");
    t.done();
  });

  it("refuses when there isn't room, before writing", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const files = requestFor(t, [src]);
    t.free = 1024 ** 2;
    const { result: run, calls } = await watched(() => addOn(t, files), { names: ["openSync", "mkdirSync"] });
    assert.deepEqual(run.events, [
      { event: "failed", index: 0, code: "room", words: "Couldn't add it: there isn't room on this Mac." },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(calls.filter((call) => realOf(call.path) === realOf(src)), [], "the original is not opened");
    assert.deepEqual(readdirSync(t.drop), []);

    // A clone takes no room, so a file on the drop folder's own disk is added all the same.
    const near = t.put("downloads", "Near.mov", 64);
    const cloned = await addOn(t, requestFor(t, [near]));
    assert.equal(cloned.events.filter((e) => e.event === "added").length, 1);
    t.done();
  });

  it("refuses an online-only file without room before bringing it down", async () => {
    const t = addWorld();
    const src = t.put("dropbox", "Cut.mov", 64);
    t.ctx.deps.isWhole = () => false;
    const files = requestFor(t, [src]);
    t.free = 0;
    const reader = readerSaying(t, [64]);
    const run = await addOn(t, files, { deps: { readAll: reader.readAll, spawn: reader.spawn } });
    assert.equal(run.events[0].code, "room");
    assert.deepEqual(t.read, [], "no reader is started");
    assert.deepEqual(reader.started, []);
    t.done();
  });

  it("refuses a duplicate without anyway, and with anyway writes the mark before the copy is put in place", async () => {
    const t = addWorld();
    episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 64, seconds: 48 });
    const src = t.put("downloads", "Talk.mov", 64);
    const note = look([src], t.ctx).lines[0].note;
    assert.match(note, /^Already in your library as “.+”$/);
    const refused = await addOn(t, requestFor(t, [src]));
    assert.deepEqual(refused.events[0], { event: "failed", index: 0, code: "refused", words: note });
    assert.deepEqual(readdirSync(t.drop), []);

    const marked = [];
    const { result: run } = await watched(() => addOn(t, requestFor(t, [src], { anyway: true })), {
      names: ["renameSync", "linkSync"],
      deny: (name, path) => {
        // The copy is put in place inside the drop folder, from the half-made folder: the mark is there already.
        if (HALF.test(path.split("/")[0])) marked.push(markOf(t.home, path, { now: t.now() }));
        return null;
      }
    });
    const final = join(t.drop, "Talk.mov");
    const added = run.events.find((e) => e.event === "added");
    assert.equal(added.key, dropKey(lstatSync(final)));
    assert.deepEqual(marked, [added.key], "the mark is written before the copy is put in place");
    assert.equal(markOf(t.home, final, { now: t.now() }), added.key, "the import's world sees the mark");
    t.done();
  });

  it("refuses a Zoom download in a forged request, before writing anything", async () => {
    const t = addWorld();
    const src = t.put("downloads", "GMT20261020-150000_Recording.mp4", 64);
    const s = statSync(src);
    const forged = [{ index: 0, path: src, key: dropKey(s), bytes: s.size, how: "copy", anyway: true }];
    const run = await addOn(t, forged);
    assert.deepEqual(run.events, [
      { event: "failed", index: 0, code: "refused", words: ZOOM_HELD },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(readdirSync(t.drop), []);
    t.done();
  });

  it("refuses a Move the line could not offer", async () => {
    const t = addWorld();
    const src = t.put("dropbox", "Cut.mov", 64);
    const before = stateOf(src);
    const run = await addOn(t, requestFor(t, [src], { how: "move" }));
    assert.deepEqual(run.events[0], { event: "failed", index: 0, code: "refused", words: ADD_WORDS.dropboxNote });
    assert.deepEqual(stateOf(src), before);
    assert.deepEqual(readdirSync(t.drop), []);
    t.done();
  });

  it("writes into a drop folder in Dropbox only through cloneIn, and leaves no work copy", async () => {
    const t = addWorld({ local: false });
    assert.equal(t.ctx.settings.dropPath, undefined);
    assert.ok(realOf(t.drop).startsWith(realOf(t.dropboxFolder)), "the drop folder is in the made-up Dropbox");
    const near = t.put("downloads", "Talk.mov", "a talk");
    const far = t.put("drive", "Raw.mov", "a raw video");
    const files = requestFor(t, [near, far], { anyway: true });
    const support = realOf(dirname(settingsFile(t.home)));
    const { result: run, calls } = await watched(() => addOn(t, files), { names: ["renameSync", "linkSync", "unlinkSync", "rmSync", "rmdirSync", "openSync"] });
    assert.equal(run.events.filter((e) => e.event === "added").length, 2);
    assert.deepEqual(t.clonedIn.map(([, to]) => to), [join(t.drop, "Talk.mov"), join(t.drop, "Raw.mov")]);
    // Nothing in the Dropbox drop folder was renamed, removed or written but by cloneIn: every rename is the marks file's own.
    assert.deepEqual(calls.filter((c) => c.name === "renameSync" && !realOf(c.path).startsWith(support)), []);
    assert.deepEqual(calls.filter((c) => c.name === "linkSync"), [], "nothing is hard-linked into a drop folder in Dropbox");
    assert.deepEqual(calls.filter((c) => ["unlinkSync", "rmSync", "rmdirSync", "openSync"].includes(c.name) && c.path.startsWith("/") && realOf(c.path).startsWith(realOf(t.drop))), []);
    assert.deepEqual(listing(t.drop), ["Raw.mov", "Talk.mov"]);
    assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), "a talk");
    const added = run.events.filter((e) => e.event === "added");
    assert.deepEqual(added.map((e) => e.key), [dropKey(lstatSync(join(t.drop, "Talk.mov"))), dropKey(lstatSync(join(t.drop, "Raw.mov")))]);
    assert.equal(markOf(t.home, join(t.drop, "Raw.mov"), { now: t.now() }), added[1].key, "the mark is keyed by the clone's own inode");
    const runs = runsFolder(t.home);
    assert.deepEqual(existsSync(runs) ? readdirSync(runs).filter((n) => n.startsWith("add-")) : [], [], "no work copy is left");
    t.done();
  });

  // The made file's own inode, size and time are noted beside its key, so that the mark holds once a restart has given the disk another number.
  for (const [what, local, place] of [
    ["a clone on the drop folder's own disk", true, "downloads"],
    ["a copy from another disk", true, "drive"],
    ["a clone into a drop folder in Dropbox", false, "downloads"]
  ]) {
    it(`keeps the mark of a video added by ${what} for it after the Mac restarts`, async () => {
      const t = addWorld({ local });
      const src = t.put(place, "Talk.mov", "a talk");
      const run = await addOn(t, requestFor(t, [src], { anyway: true }));
      const added = run.events.find((e) => e.event === "added");
      const final = join(t.drop, "Talk.mov");
      const s = statSync(final);
      const restarted = { dev: s.dev + 2, ino: s.ino, size: s.size, mtimeMs: s.mtimeMs };
      assert.equal(markOf(t.home, final, { now: t.now(), stat: () => restarted }), added.key);
      t.done();
    });
  }

  it("refuses to write through a link", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const files = requestFor(t, [src]);
    // Between the look and the add, the drop folder is moved away and a link to another folder put at its path.
    const away = `${t.drop} away`;
    const trap = join(t.home, "Trap");
    mkdirSync(trap);
    renameSync(t.drop, away);
    symlinkSync(trap, t.drop);
    const run = await addOn(t, files);
    assert.deepEqual(run.events[0], { event: "failed", index: 0, code: "drop", words: ADD_WORDS.failed.drop });
    assert.deepEqual(readdirSync(trap), [], "nothing is written through the link");
    assert.deepEqual(readdirSync(away), []);
    assert.ok(existsSync(src));
    t.done();
  });

  it("sweeps a dead run's half-made folder and work copy, and nothing else", async () => {
    const t = addWorld();
    const runs = runsFolder(t.home);
    t.put("drop", ".brimm-adding-99999-1/video.mov", 64);
    const elsewhere = t.put("elsewhere", "Kept.mov", 64);
    mkdirSync(join(t.drop, ".brimm-adding-99999-2"));
    symlinkSync(elsewhere, join(t.drop, ".brimm-adding-99999-2", "video.mov"));
    t.put("drop", ".brimm-adding-99999-3/notes.txt", 8);
    t.put("drop", ".brimm-adding-4242-1/video.mov", 64);
    t.put(runs, "add-99999/.brimm-adding-99999-1/video.mov", 64);
    t.put(runs, "add-4242/.brimm-adding-4242-1/video.mov", 64);
    t.put("drop", "Waiting.mov", 64);
    const isRunning = (pid) => pid === process.pid || pid === 4242;
    const run = await addOn(t, [], { deps: { isRunning } });
    assert.deepEqual(run.events, [{ event: "done", added: 0, failed: 0, stopped: false }]);
    assert.deepEqual(listing(t.drop), [".brimm-adding-4242-1/video.mov", ".brimm-adding-99999-2/video.mov", ".brimm-adding-99999-3/notes.txt", "Waiting.mov"]);
    assert.ok(lstatSync(join(t.drop, ".brimm-adding-99999-2", "video.mov")).isSymbolicLink());
    assert.ok(existsSync(elsewhere), "the link's own file is untouched");
    assert.deepEqual(readdirSync(runs).filter((n) => n.startsWith("add-")), ["add-4242"]);
    t.done();
  });

  it("runs one add at a time", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const lock = join(dirname(settingsFile(t.home)), "adding.lock");
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, String(process.pid));
    const run = await addOn(t, requestFor(t, [src]));
    assert.deepEqual([run.code, run.out, run.err], [3, "", ""]);
    assert.deepEqual(readdirSync(t.drop), []);
    assert.equal(readFileSync(lock, "utf8"), String(process.pid), "the other run's lock is left");
    t.done();
  });

  it("gives up its lock when it ends", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    await addOn(t, requestFor(t, [src]));
    assert.equal(existsSync(join(dirname(settingsFile(t.home)), "adding.lock")), false);
    t.done();
  });

  it("never says ZZCLIENTZZ in an event", async () => {
    const t = addWorld();
    t.put("drop", "ZZCLIENTZZ Talk.mov", 64);
    const paths = [
      t.put("drive", "ZZCLIENTZZ files/ZZCLIENTZZ Talk.mov", 64),
      t.put("downloads", "ZZCLIENTZZ/ZZCLIENTZZ Raw.mov", 99),
      t.put("dropbox", "ZZCLIENTZZ/ZZCLIENTZZ Cut.mov", 77),
      t.put("downloads", "ZZCLIENTZZ Grew.mov", 50),
      t.put("downloads", "ZZCLIENTZZ notes.txt", 10)
    ];
    const files = paths.map((path, index) => {
      const s = t.ctx.deps.stat(path);
      return { index, path, key: dropKey(s), bytes: s.size, how: "copy", anyway: false };
    });
    appendFileSync(paths[3], "more");
    const run = await addOn(t, files);
    assert.deepEqual(run.events.map((e) => e.event).filter((e) => e !== "progress"), ["added", "added", "added", "failed", "failed", "done"]);
    assert.ok(!run.out.includes("ZZCLIENTZZ"), run.out);
    assert.ok(!run.err.includes("ZZCLIENTZZ"), run.err);
    assert.ok(!run.out.includes("/"), "no path in any event");
    t.done();
  });

  it("refuses add under Claude", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const files = requestFor(t, [src]);
    const byEnv = await addOn(t, files, { env: { CLAUDECODE: "1" } });
    assert.deepEqual([byEnv.code, byEnv.out, byEnv.err], [2, "", ""]);
    const byChain = await addOn(t, files, { deps: { ps: claudeAboveTable } });
    assert.deepEqual([byChain.code, byChain.out, byChain.err], [2, "", ""]);
    assert.deepEqual(readdirSync(t.drop), []);
    // The check itself, a leaf of its own (under-claude.js, plan L3 Task 0), which add.js and dropbox-word.js both ask.
    assert.equal(underClaude({ CLAUDECODE: "1" }, { ps: () => assert.fail("CLAUDECODE alone answers") }), true);
    assert.equal(underClaude({}, { ps: claudeAboveTable }), true);
    const noClaude = () => [`    1     0 ${START} /sbin/launchd`, `${String(process.pid).padStart(5)}     1 ${START} node add.js add`, ""].join("\n");
    assert.equal(underClaude({}, { ps: noClaude }), false);
    assert.equal(underClaude({}, { ps: () => null }), false, "a process table that cannot be read is no claude");
    assert.equal(underClaude({}, { ps: claudeAboveTable, pid: 1 }), false, "asked of another process, launchd's");
    t.done();
  });

  it("takes a line that is no request as nothing to add", async () => {
    const t = addWorld();
    for (const line of ["hello ZZCLIENTZZ", JSON.stringify({ files: [{ index: 0, path: 7 }] }), JSON.stringify({ paths: [] })]) {
      const run = await addOn(t, [], { line });
      assert.equal(run.code, 0);
      assert.deepEqual(run.events, [{ event: "done", added: 0, failed: 0, stopped: false }], line);
      assert.ok(!run.out.includes("ZZCLIENTZZ") && !run.err.includes("ZZCLIENTZZ"));
    }
    t.done();
  });

  it("fails, adding nothing, when the mark for Add it anyway can't be written", async () => {
    const t = addWorld();
    episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 64, seconds: 48 });
    const src = t.put("downloads", "Talk.mov", 64);
    const files = requestFor(t, [src], { anyway: true });
    const before = stateOf(src);
    // A folder where the marks file goes: the support folder can't take the mark.
    mkdirSync(addAnywayFile(t.home), { recursive: true });
    const run = await addOn(t, files);
    assert.deepEqual(run.events.filter((e) => e.event !== "progress"), [
      { event: "failed", index: 0, code: "drop", words: ADD_WORDS.failed.drop },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(listing(t.drop), [], "nothing enters the drop folder, half-made or whole");
    assert.deepEqual(stateOf(src), before);

    // A drop folder in Dropbox: the mark is known to be writable before anything is cloned in, since nothing is removed from Dropbox.
    const d = addWorld({ local: false });
    const near = d.put("downloads", "Talk.mov", 64);
    const dropFiles = requestFor(d, [near], { anyway: true });
    mkdirSync(addAnywayFile(d.home), { recursive: true });
    const dropRun = await addOn(d, dropFiles);
    assert.deepEqual(dropRun.events.filter((e) => e.event !== "progress"), [
      { event: "failed", index: 0, code: "drop", words: ADD_WORDS.failed.drop },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(d.clonedIn, [], "nothing is cloned into Dropbox");
    assert.deepEqual(listing(d.drop), []);
    const runs = runsFolder(d.home);
    assert.deepEqual(existsSync(runs) ? readdirSync(runs).filter((n) => n.startsWith("add-")) : [], [], "no work copy is left");
    t.done();
    d.done();
  });

  it("says each step's progress afresh: a copy after Dropbox brought the file down", async () => {
    const t = addWorld();
    const MB = 1024 ** 2;
    const src = t.put("dropbox", "Long.mov", 20 * MB);
    // A Dropbox on another volume (Task 4): its file is brought down, then copied by a stream copy, not cloned.
    t.onDevice(t.places.dropbox, t.driveDev + 1);
    let whole = false;
    t.ctx.deps.isWhole = () => whole;
    const files = requestFor(t, [src]);
    const reader = readerSaying(t, [20 * MB], { then: () => (whole = true) });
    const run = await addOn(t, files, { deps: { readAll: reader.readAll, spawn: reader.spawn, progressBytes: MB } });
    const said = run.events.filter((e) => e.event === "progress");
    const brought = said.findIndex((e) => e.words.startsWith("Bringing it from Dropbox · ") && e.done === e.total);
    assert.ok(brought >= 0, JSON.stringify(said));
    assert.ok(said.slice(brought + 1).some((e) => e.words.startsWith("Adding · ") && e.done > 0 && e.done < e.total), JSON.stringify(said.map((e) => e.words)));
    assert.equal(run.events.filter((e) => e.event === "added").length, 1);
    assert.deepEqual(t.clones, []);
    t.done();
  });

  it("fails one file, and goes on to the next, when its disk or the drop folder's room can't be looked at", async () => {
    const t = addWorld();
    const far = t.put("drive", "Far.mov", 64);
    const near = t.put("downloads", "Near.mov", 64);
    const files = requestFor(t, [far, near]);
    const statfs = () => {
      throw Object.assign(new Error("EIO"), { code: "EIO" });
    };
    const run = await addOn(t, files, { deps: { statfs } });
    assert.equal(run.code, 0);
    assert.deepEqual(run.events.filter((e) => e.event !== "progress").map((e) => [e.event, e.index, e.code]), [
      ["failed", 0, "drop"], ["added", 1, undefined], ["done", undefined, undefined]
    ]);
    assert.deepEqual(run.events.at(-1), { event: "done", added: 1, failed: 1, stopped: false });

    // The original removed just as its disk is looked at: it changed.
    const t2 = addWorld();
    const gone = t2.put("downloads", "Gone.mov", 64);
    const goneReal = realOf(gone);
    const kept = t2.put("drive", "Kept.mov", 64);
    const files2 = requestFor(t2, [gone, kept]);
    let asked = 0;
    const isWhole = (path) => {
      if (realOf(path) === goneReal && ++asked === 2) unlinkSync(gone);
      return true;
    };
    const run2 = await addOn(t2, files2, { deps: { isWhole } });
    assert.equal(run2.code, 0);
    assert.deepEqual(run2.events.filter((e) => e.event !== "progress").map((e) => [e.event, e.index, e.code]), [
      ["failed", 0, "changed"], ["added", 1, undefined], ["done", undefined, undefined]
    ]);
    assert.deepEqual(listing(t2.drop), ["Kept.mov"]);
    t.done();
    t2.done();
  });

  it("ends 1, not 3, when adding.lock can't be written at all", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const lock = join(dirname(settingsFile(t.home)), "adding.lock");
    // A folder where the lock goes: no other add holds it, and it can't be taken.
    mkdirSync(lock, { recursive: true });
    const run = await addOn(t, requestFor(t, [src]));
    assert.deepEqual([run.code, run.out, run.err], [1, "", ""]);
    assert.deepEqual(readdirSync(t.drop), []);
    t.done();
  });

  it("ends 1 on a fault of its own, removing what it half made, and fails a clone into Dropbox that cloneIn refuses", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const files = requestFor(t, [src]);
    const now = () => {
      throw new TypeError("a fault of Studio's own");
    };
    const run = await addOn(t, files, { deps: { now } });
    assert.equal(run.code, 1);
    assert.deepEqual(run.events.filter((e) => e.event !== "progress"), [], "no failed line blames the drop folder, and no done");
    assert.deepEqual(listing(t.drop), []);
    assert.equal(existsSync(join(dirname(settingsFile(t.home)), "adding.lock")), false, "its lock is given up");

    // cloneIn says why in words of its own, with no code: that is the drop folder's failure, not a fault.
    const d = addWorld({ local: false });
    const near = d.put("downloads", "Talk.mov", 64);
    const cloneIn = () => {
      throw new Error("Talk.mov could not be put into the folder: it is not there. Nothing was copied.");
    };
    const dropRun = await addOn(d, requestFor(d, [near]), { deps: { cloneIn } });
    assert.equal(dropRun.code, 0);
    assert.deepEqual(dropRun.events.filter((e) => e.event !== "progress"), [
      { event: "failed", index: 0, code: "drop", words: ADD_WORDS.failed.drop },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(listing(d.drop), []);
    const runs = runsFolder(d.home);
    assert.deepEqual(existsSync(runs) ? readdirSync(runs).filter((n) => n.startsWith("add-")) : [], []);
    t.done();
    d.done();
  });

  it("copies a file whose clone fails part way, in a fresh half-made folder, once there is room (F8)", async () => {
    const t = addWorld();
    const src = t.put("downloads", "Talk.mov", "a talk ".repeat(20));
    const before = stateOf(src);
    const files = requestFor(t, [src]);
    const atClone = [];
    const clone = (from, to) => {
      writeFileSync(to, "a ta");
      atClone.push(listing(t.drop));
      throw new Error("cp: the clone stopped part way");
    };
    const during = [];
    const run = await addOn(t, files, {
      deps: { clone },
      onEvent: (e) => {
        if (e.event === "progress" && e.done > 0) during.push(listing(t.drop));
      }
    });
    assert.equal(atClone.length, 1);
    assert.equal(atClone[0].length, 1, "one half-made folder while the clone is made");
    assert.ok(during.length > 0);
    for (const seen of during) {
      assert.equal(seen.length, 1, `one half-made folder at a time: ${JSON.stringify(seen)}`);
      assert.match(seen[0].split("/")[0], HALF);
      assert.notEqual(seen[0].split("/")[0], atClone[0][0].split("/")[0], "the stream copy has a fresh half-made folder");
    }
    assert.equal(run.events.filter((e) => e.event === "added").length, 1);
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);
    assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), before.bytes);
    assert.deepEqual(stateOf(src), before);

    // No room: a clone needs none, so the only room check is the one after the clone failed, and it refuses, leaving nothing.
    const t2 = addWorld();
    const src2 = t2.put("downloads", "Talk.mov", "a talk ".repeat(20));
    const files2 = requestFor(t2, [src2]);
    t2.free = 0;
    const run2 = await addOn(t2, files2, { deps: { clone } });
    assert.deepEqual(run2.events.filter((e) => e.event !== "progress"), [
      { event: "failed", index: 0, code: "room", words: ADD_WORDS.failed.room },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(listing(t2.drop), []);
    assert.ok(existsSync(src2));
    t.done();
    t2.done();
  });
});

// `add.js add` with Move (spec 2026-12-16-library-window-design 5.9, plan L2 Task 7): a file on the drop folder's own disk is moved in by one
// rename, keeping its inode; any other is copied whole first, as Copy does, and only then is its original put in the Trash, never unlinked. A
// file in Dropbox is never moved, renamed, trashed or unlinked. Each test has a made-up home of its own (add-world.js); nothing here touches
// the real Downloads, Desktop, Dropbox, a drive, a drop folder, the Trash, ps or a program, which are stand-ins.
import { describe, it } from "node:test";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs, { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { ADD_WORDS, addMain, look } from "../add.js";
import { dropKey } from "../drop-key.js";
import { addAnywayFile, markOf } from "../duplicates.js";
import { realOf } from "../places.js";
import { dropFolderOf, readSettings, runsFolder, settingsFile, writeSettings } from "../settings.js";
import { addWorld } from "./add-world.js";
import { episodeAs } from "./episodes.js";
import { watched } from "./watched-fs.js";

const MAC = "Mac Studio";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: "2026-10-20T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: MAC, account: "a", outcome: "read" });
const HALF = /^\.brimm-adding-\d+-\d+$/;
/** The fs functions that rename or remove. */
const REMOVERS = ["renameSync", "linkSync", "unlinkSync", "rmSync", "rmdirSync"];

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

/** The request the window sends for `paths`, from look's own items, with `how` (or each line's own) and `anyway`. */
function requestFor(t, paths, { how, anyway = false } = {}) {
  const seen = look(paths, t.ctx);
  const howOf = (i) => seen.lines.find((line) => line.items.includes(i))?.how || "copy";
  return paths.map((path, index) => ({ index, path, key: seen.items[index].key, bytes: seen.items[index].bytes, how: how || howOf(index), anyway }));
}

/** A request the window could not have sent, for `paths` as they are now: each `how` and `anyway` as given, its key and bytes the world's. */
function forged(t, paths, { how = "move", anyway = false } = {}) {
  return paths.map((path, index) => {
    const s = t.ctx.deps.stat(path);
    return { index, path, key: dropKey(s), bytes: s.size, how, anyway };
  });
}

/** addMain add run in this process on the world of `t`, given `files`: its code, its events and its stdout. `deps` lay others on the world's;
    `onEvent(event)` is called as each event is written. */
async function addOn(t, files, { deps = {}, onEvent = () => {} } = {}) {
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
  // The app keeps stdin open while it runs, and its end is a stop (add-cancel.test.js): it is ended only once add.js has.
  stdin.write(`${JSON.stringify({ files })}\n`);
  const code = await addMain(["add"], { home: t.home, env: { ...t.ctx.env }, stdin, stdout, deps: { ...t.ctx.deps, ...deps } });
  stdin.end();
  return { code, events, out: out.join("") };
}

/** What a folder holds, the half-made folders opened. */
function listing(dir) {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const s = lstatSync(join(dir, name));
    if (name.startsWith(".") && s.isDirectory()) for (const inner of readdirSync(join(dir, name)).sort()) found.push(`${name}/${inner}`);
    else found.push(name);
  }
  return found;
}

/** Every file, folder and link under `dir`, each with its inode and (for a file) its bytes: what a folder holds, to the last byte. */
function snapshot(dir) {
  const found = {};
  const walk = (at) => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      const s = lstatSync(path);
      found[path.slice(dir.length)] = s.isFile() ? `${s.ino}:${readFileSync(path, "utf8")}` : s.isSymbolicLink() ? `link ${s.ino}` : `folder ${s.ino}`;
      if (s.isDirectory()) walk(path);
    }
  };
  walk(dir);
  return found;
}

/** The bytes of the file at `path`, and its inode. */
const stateOf = (path) => {
  const s = statSync(path);
  return { bytes: readFileSync(path, "utf8"), ino: s.ino };
};

/** Put another file at `path`, holding `bytes`: made beside it first, so it has an inode of its own (an inode freed by an unlink may be
    given again at once), then renamed over it. */
const swap = (path, bytes) => {
  writeFileSync(`${path}.swap`, bytes);
  renameSync(`${path}.swap`, path);
};

/** The non-progress events of a run. */
const told = (run) => run.events.filter((e) => e.event !== "progress");

/** Every call of a function in `names` given a path, as it was made: watched's calls, each with `abs`, the path made absolute where the call
    was made (so a name given inside a pin, relative to the drop folder, is known for where it is) and its folder's real path (as realOf
    gives a world's folders), the last name not followed. `check(name, abs)` may throw to fail the call. */
async function watchedAbs(run, names, check = () => {}) {
  const seen = [];
  const { result } = await watched(run, {
    names,
    deny: (name, path) => {
      const at = resolve(process.cwd(), path);
      const abs = join(realOf(dirname(at)), basename(at));
      seen.push({ name, path, abs });
      check(name, abs);
      return null;
    }
  });
  return { result, seen };
}

/** Run `run`, writing down where every renameSync goes: gives { result, into }, `into` being each rename's destination, made absolute where
    the call was made and its folder's real path (as watchedAbs makes a source's). watched (watched-fs.js) sees a rename by its source alone,
    so a rename from outside Dropbox into it would pass by it unseen. fs is put back when the run ends, however it ends. */
async function renamesInto(run) {
  const real = fs.renameSync;
  const into = [];
  fs.renameSync = function (...args) {
    if (typeof args[1] === "string") {
      const at = resolve(process.cwd(), args[1]);
      into.push(join(realOf(dirname(at)), basename(at)));
    }
    return real.apply(this, args);
  };
  syncBuiltinESMExports();
  try {
    return { result: await run(), into };
  } finally {
    fs.renameSync = real;
    syncBuiltinESMExports();
  }
}

/** fs's own rename and link, as they were when this file was loaded: a test's own change of the world, made while fs is watched, is not
    seen as add.js's. */
const FS = { renameSync: fs.renameSync, symlinkSync: fs.symlinkSync };

/** Put the folder `dir` into the made-up Dropbox, and a link to it where it was: from now on, a path through `dir` is a path in Dropbox, the
    same file by its device and inode. */
const intoDropbox = (t, dir) => {
  const to = join(t.dropboxFolder, `Moved ${basename(dir)}`);
  FS.renameSync(dir, to);
  FS.symlinkSync(to, dir);
  return to;
};

describe("add: Move", () => {
  it("moves from Downloads with no copy, keeping the inode: linked into the drop folder, then its old name taken away", async () => {
    const t = addWorld();
    const src = t.put("downloads", "Talk.mov", "a talk ".repeat(10));
    const srcReal = realOf(src);
    const before = stateOf(src);
    const files = requestFor(t, [src]);
    assert.equal(files[0].how, "move", "Move is Downloads' own way");
    const seenKey = look([src], t.ctx).items[0].key;
    const support = realOf(dirname(settingsFile(t.home)));
    const { result: run, seen } = await watchedAbs(() => addOn(t, files), ["renameSync", "linkSync", "mkdirSync", "openSync", "unlinkSync"]);
    assert.equal(run.code, 0);
    const steps = seen.filter((c) => ["renameSync", "linkSync", "unlinkSync"].includes(c.name) && !c.abs.startsWith(support));
    assert.deepEqual(steps.map((c) => [c.name, c.abs]), [["linkSync", srcReal], ["unlinkSync", srcReal]], "the original itself, linked in, and only then its old name taken away");
    assert.deepEqual(seen.filter((c) => c.name === "mkdirSync" && HALF.test(c.path.split("/").pop())), [], "no half-made folder is made");
    assert.deepEqual(seen.filter((c) => c.name === "openSync" && c.abs === srcReal), [], "the original is not opened");
    assert.equal(lstatSync(join(t.drop, "Talk.mov")).nlink, 1, "one name for it, in the drop folder");
    assert.deepEqual(t.clones, [], "nothing is cloned");
    assert.deepEqual(t.trashed, [], "nothing goes to the Trash");
    const final = join(t.drop, "Talk.mov");
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);
    assert.deepEqual(stateOf(final), before, "the same file, its bytes and inode kept");
    assert.equal(existsSync(src), false, "it is out of Downloads");
    assert.deepEqual(told(run), [
      { event: "added", index: 0, key: seenKey, words: ADD_WORDS.added },
      { event: "done", added: 1, failed: 0, stopped: false }
    ]);
    assert.deepEqual(run.events[0], { event: "progress", index: 0, done: 0, total: before.bytes.length, words: `Adding · 0 of ${before.bytes.length} bytes` });
    assert.equal(dropKey(lstatSync(final)), seenKey);

    // The Desktop is the same, and a name taken in the drop folder is passed over.
    const other = t.put("desktop", "Talk.mov", "another talk");
    const again = await addOn(t, requestFor(t, [other]));
    assert.equal(told(again)[0].event, "added");
    assert.deepEqual(listing(t.drop), ["Talk 2.mov", "Talk.mov"]);
    assert.equal(readFileSync(join(t.drop, "Talk 2.mov"), "utf8"), "another talk");
    assert.deepEqual(stateOf(final), before, "the first is untouched");
    t.done();
  });

  it("moves a duplicate added anyway with its mark on the file's own inode, written before it is linked in", async () => {
    const t = addWorld();
    episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 64, seconds: 48 });
    const src = t.put("downloads", "Talk.mov", 64);
    const srcReal = realOf(src);
    const key = look([src], t.ctx).items[0].key;
    const refused = await addOn(t, requestFor(t, [src]));
    assert.equal(told(refused)[0].code, "refused");
    assert.ok(existsSync(src), "refused, it stays where it is");

    const marked = [];
    const { result: run } = await watchedAbs(() => addOn(t, requestFor(t, [src], { anyway: true })), ["linkSync"], (name, abs) => {
      if (abs === srcReal) marked.push(markOf(t.home, srcReal, { now: t.now() }));
    });
    assert.deepEqual(marked, [key], "the mark is there before it is linked in");
    const final = join(t.drop, "Talk.mov");
    assert.equal(told(run)[0].key, key);
    assert.equal(markOf(t.home, final, { now: t.now() }), key, "the import's world sees the mark");
    t.done();
  });

  it("moves nothing when the mark can't be written, or the original is swapped just before the rename", async () => {
    const t = addWorld();
    episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 64, seconds: 48 });
    const src = t.put("downloads", "Talk.mov", 64);
    const before = stateOf(src);
    const files = requestFor(t, [src], { anyway: true });
    // A folder where the marks file goes: the mark can't be written, so nothing is moved.
    mkdirSync(addAnywayFile(t.home), { recursive: true });
    const run = await addOn(t, files);
    assert.deepEqual(told(run), [
      { event: "failed", index: 0, code: "drop", words: ADD_WORDS.failed.drop },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(stateOf(src), before, "the original stays in Downloads");
    assert.deepEqual(listing(t.drop), []);
    rmdirSync(addAnywayFile(t.home));

    // The original swapped for another file as the mark is written: the file now there is not the one looked at, and is not moved.
    const support = realOf(dirname(settingsFile(t.home)));
    const { result: swapped } = await watchedAbs(() => addOn(t, requestFor(t, [src], { anyway: true })), ["renameSync"], (name, abs) => {
      if (abs.startsWith(support) && readFileSync(src, "utf8") === before.bytes) swap(src, "y".repeat(64));
    });
    assert.deepEqual(told(swapped)[0], { event: "failed", index: 0, code: "changed", words: ADD_WORDS.failed.changed });
    assert.equal(readFileSync(src, "utf8"), "y".repeat(64), "the file now there stays");
    assert.deepEqual(listing(t.drop), []);
    assert.equal(markOf(t.home, src, { now: t.now() }), null, "and no mark is left for it");
    t.done();
  });

  it("moves from a drive only once its copy is whole, then to the drive's Trash", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", "drive bytes ".repeat(30));
    const srcReal = realOf(src);
    const before = stateOf(src);
    const files = requestFor(t, [src], { how: "move" });
    const line = look([src], t.ctx).lines[0];
    assert.deepEqual([line.place, line.fixed], ["drive", false], "a drive's Move is offered when its Trash can take the original");
    const order = [];
    const trash = (path) => {
      const final = join(t.drop, "Talk.mov");
      order.push({ step: "trash", path, inDrop: listing(t.drop), whole: existsSync(final) && readFileSync(final, "utf8") === before.bytes });
      return t.ctx.deps.trash(path);
    };
    const { result: run } = await watchedAbs(() => addOn(t, files, { deps: { trash } }), ["linkSync"], (name, abs) => {
      if (HALF.test(abs.split("/").at(-2) || "")) order.push({ step: "in" });
    });
    assert.deepEqual(order.map((o) => o.step), ["in", "trash"], "the Trash comes after the copy is in, never before");
    assert.equal(order[1].path, srcReal, "the original, by its real path");
    assert.deepEqual(order[1].inDrop, ["Talk.mov"]);
    assert.equal(order[1].whole, true, "the copy is whole when the original goes");
    assert.deepEqual(t.trashed, [srcReal]);
    assert.equal(existsSync(src), false);
    assert.deepEqual(told(run), [
      { event: "added", index: 0, key: dropKey(lstatSync(join(t.drop, "Talk.mov"))), words: ADD_WORDS.added },
      { event: "done", added: 1, failed: 0, stopped: false }
    ]);
    assert.notEqual(stateOf(join(t.drop, "Talk.mov")).ino, before.ino, "a copy, not the original");

    // The copy's size is checked first: a file that grew as it was copied is not added, and its original is not put in the Trash.
    const t2 = addWorld();
    const growing = t2.put("drive", "Screen Recording.mov", 64);
    const files2 = requestFor(t2, [growing], { how: "move" });
    const grew = await addOn(t2, files2, {
      onEvent: (e) => {
        if (e.event === "progress" && e.done === 0) writeFileSync(growing, "x".repeat(80));
      }
    });
    assert.equal(told(grew)[0].code, "changed");
    assert.deepEqual(t2.trashed, [], "no Trash for a copy that is not whole");
    assert.ok(existsSync(growing));
    assert.deepEqual(listing(t2.drop), []);
    t.done();
    t2.done();
  });

  it("keeps the original when the Trash can't take it, and says so", async () => {
    // A drive: the original stays on it, and the row says so.
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", "drive bytes");
    const before = stateOf(src);
    const asked = [];
    const refuses = (path) => {
      asked.push(path);
      return { trashed: false, code: "ETRASH" };
    };
    const run = await addOn(t, requestFor(t, [src], { how: "move" }), { deps: { trash: refuses } });
    assert.equal(asked.length, 1);
    assert.deepEqual(told(run), [
      { event: "added", index: 0, key: dropKey(lstatSync(join(t.drop, "Talk.mov"))), words: ADD_WORDS.addedKept },
      { event: "done", added: 1, failed: 0, stopped: false }
    ]);
    assert.equal(ADD_WORDS.addedKept, "Added. The original is still on the drive.");
    assert.deepEqual(stateOf(src), before, "never unlinked");
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);

    // A Trash that throws is a Trash that can't take it.
    const throws = () => {
      throw Object.assign(new Error("trash"), { code: "EPERM" });
    };
    const other = t.put("drive", "Raw.mov", "raw bytes");
    const run2 = await addOn(t, requestFor(t, [other], { how: "move" }), { deps: { trash: throws } });
    assert.equal(told(run2)[0].words, ADD_WORDS.addedKept);
    assert.ok(existsSync(other));

    // Downloads, with the drop folder on another disk: copied, and a Trash that can't take it leaves the original, with "Added".
    const d = addWorld({ dropDev: statSync(t.home).dev + 11 });
    const near = d.put("downloads", "Talk.mov", "a talk");
    const files = requestFor(d, [near]);
    assert.equal(files[0].how, "move");
    const run3 = await addOn(d, files, { deps: { trash: refuses } });
    assert.deepEqual(told(run3)[0], { event: "added", index: 0, key: dropKey(lstatSync(join(d.drop, "Talk.mov"))), words: ADD_WORDS.added });
    assert.equal(readFileSync(near, "utf8"), "a talk", "the original is left in Downloads");
    assert.deepEqual(d.trashed, []);
    t.done();
    d.done();
  });

  it("puts in the Trash only the original it copied", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", "drive bytes");
    const files = requestFor(t, [src], { how: "move" });
    // Between the copy and the Trash, another file is put at the original's path.
    const { result: run } = await watchedAbs(() => addOn(t, files), ["linkSync"], (name, abs) => {
      if (HALF.test(abs.split("/").at(-2) || "")) swap(src, "something else");
    });
    assert.deepEqual(t.trashed, [], "the file now there is not the one copied, and is left");
    assert.equal(readFileSync(src, "utf8"), "something else");
    assert.deepEqual(told(run)[0], { event: "added", index: 0, key: dropKey(lstatSync(join(t.drop, "Talk.mov"))), words: ADD_WORDS.addedKept });
    assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), "drive bytes");

    // The original gone between the copy and the Trash (deleted, or its drive ejected): it is not said to be still on the drive.
    const t2 = addWorld();
    const gone = t2.put("drive", "Talk.mov", "drive bytes");
    const { result: run2 } = await watchedAbs(() => addOn(t2, requestFor(t2, [gone], { how: "move" })), ["linkSync"], (name, abs) => {
      if (HALF.test(abs.split("/").at(-2) || "") && existsSync(gone)) unlinkSync(gone);
    });
    assert.deepEqual(t2.trashed, [], "nothing is there to go to the Trash");
    assert.deepEqual(told(run2)[0], { event: "added", index: 0, key: dropKey(lstatSync(join(t2.drop, "Talk.mov"))), words: ADD_WORDS.added });
    assert.equal(readFileSync(join(t2.drop, "Talk.mov"), "utf8"), "drive bytes");
    t.done();
    t2.done();
  });

  it("asks of the file itself, at each step of a Move, whether it is in Dropbox", async () => {
    // Each case puts the source's folder into Dropbox, a link to it left where it was, once look has placed the file elsewhere: so the
    // line's own Dropbox refusal is passed, and only the check of the file itself is left to keep it.
    const noDropbox = (dropbox) => (name, abs) => {
      if (abs.startsWith(dropbox)) throw new Error(`${name} of a Dropbox path`);
    };

    // After the re-look and before anything is made (addOne): refused with the Dropbox note.
    const a = addWorld();
    const aDropbox = realOf(a.dropboxFolder);
    const aSrc = a.put("downloads", "Sub/Talk.mov", "a talk");
    const aFiles = requestFor(a, [aSrc]);
    assert.equal(aFiles[0].how, "move");
    let aMoved = null;
    // ffprobe is the last thing the re-look asks of the file.
    const run = (cmd, args) => {
      const said = a.ctx.deps.run(cmd, args);
      if (!aMoved) aMoved = intoDropbox(a, dirname(aSrc));
      return said;
    };
    const { result: aRun, seen: aSeen } = await watchedAbs(() => addOn(a, aFiles, { deps: { run } }), REMOVERS, noDropbox(aDropbox));
    assert.ok(aMoved, "the folder went into Dropbox during the re-look");
    assert.deepEqual(told(aRun), [
      { event: "failed", index: 0, code: "refused", words: ADD_WORDS.dropboxNote },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(aSeen.filter((c) => c.abs.startsWith(aDropbox)), []);
    assert.equal(readFileSync(join(aMoved, "Talk.mov"), "utf8"), "a talk", "the file in Dropbox stays");
    assert.deepEqual([a.trashed, readdirSync(a.drop)], [[], []]);
    a.done();

    // Inside the pin, just before it is linked in (moveIn): not moved.
    const b = addWorld();
    const bDropbox = realOf(b.dropboxFolder);
    const support = realOf(dirname(settingsFile(b.home)));
    const bSrc = b.put("downloads", "Sub/Talk.mov", "a talk");
    let bMoved = null;
    const { result: bRun, seen: bSeen } = await watchedAbs(() => addOn(b, requestFor(b, [bSrc], { anyway: true })), REMOVERS, (name, abs) => {
      // The mark's own write is the last step before the pin.
      if (!bMoved && abs.startsWith(support)) bMoved = intoDropbox(b, dirname(bSrc));
      noDropbox(bDropbox)(name, abs);
    });
    assert.ok(bMoved, "the folder went into Dropbox as the mark was written");
    assert.deepEqual(told(bRun)[0], { event: "failed", index: 0, code: "changed", words: ADD_WORDS.failed.changed });
    assert.deepEqual(bSeen.filter((c) => c.abs.startsWith(bDropbox)), []);
    assert.equal(readFileSync(join(bMoved, "Talk.mov"), "utf8"), "a talk", "the file in Dropbox stays");
    assert.deepEqual([b.trashed, readdirSync(b.drop)], [[], []]);
    b.done();

    // After the copy is in, just before the Trash (trashOriginal): the original is kept, and the row says so.
    const c = addWorld();
    const cDropbox = realOf(c.dropboxFolder);
    const cSrc = c.put("drive", "Sub/Talk.mov", "drive bytes");
    let cMoved = null;
    const { result: cRun, seen: cSeen } = await watchedAbs(() => addOn(c, requestFor(c, [cSrc], { how: "move" })), REMOVERS, (name, abs) => {
      noDropbox(cDropbox)(name, abs);
      if (!cMoved && name === "linkSync" && HALF.test(abs.split("/").at(-2) || "")) cMoved = intoDropbox(c, dirname(cSrc));
    });
    assert.ok(cMoved, "the folder went into Dropbox as the copy was given its name");
    assert.deepEqual(told(cRun)[0], { event: "added", index: 0, key: dropKey(lstatSync(join(c.drop, "Talk.mov"))), words: ADD_WORDS.addedKept });
    assert.deepEqual(cSeen.filter((one) => one.abs.startsWith(cDropbox)), []);
    assert.deepEqual(c.trashed, [], "nothing in Dropbox goes to the Trash");
    assert.equal(readFileSync(join(cMoved, "Talk.mov"), "utf8"), "drive bytes", "the file in Dropbox stays");
    c.done();
  });

  it("moves from Downloads into a drop folder in Dropbox through cloneIn, then to the Trash", async () => {
    const t = addWorld({ local: false });
    assert.equal(t.ctx.settings.dropPath, undefined);
    const dropbox = realOf(t.dropboxFolder);
    assert.ok(realOf(t.drop).startsWith(dropbox), "the drop folder is in the made-up Dropbox");
    const src = t.put("downloads", "Talk.mov", "a talk");
    const srcReal = realOf(src);
    const files = requestFor(t, [src]);
    assert.equal(files[0].how, "move");
    const final = join(t.drop, "Talk.mov");
    const atTrash = [];
    const trash = (path) => {
      atTrash.push({ cloned: t.clonedIn.length, whole: existsSync(final) && readFileSync(final, "utf8") === "a talk" });
      return t.ctx.deps.trash(path);
    };
    const {
      result: { result: run, seen },
      into
    } = await renamesInto(() =>
      watchedAbs(() => addOn(t, files, { deps: { trash } }), REMOVERS, (name, abs) => {
        if (abs.startsWith(dropbox)) throw new Error(`${name} of a Dropbox path`);
      })
    );
    assert.deepEqual(seen.filter((c) => c.abs.startsWith(dropbox)), [], "nothing in Dropbox is renamed or removed");
    assert.ok(into.length > 0, "the renames were seen");
    assert.deepEqual(into.filter((to) => to.startsWith(dropbox)), [], "no rename into the Dropbox folder");
    assert.deepEqual(t.clonedIn.map(([, to]) => to), [final], "the copy goes in through cloneIn");
    assert.deepEqual(atTrash, [{ cloned: 1, whole: true }], "the Trash comes once, after the clone is in and whole");
    assert.deepEqual(t.trashed, [srcReal]);
    assert.equal(existsSync(src), false);
    assert.deepEqual(told(run), [
      { event: "added", index: 0, key: dropKey(lstatSync(final)), words: ADD_WORDS.added },
      { event: "done", added: 1, failed: 0, stopped: false }
    ]);
    const runs = runsFolder(t.home);
    assert.deepEqual(existsSync(runs) ? readdirSync(runs).filter((n) => n.startsWith("add-")) : [], [], "no work copy is left");
    t.done();
  });

  it("treats a drop folder of this Mac's own that is in Dropbox as one in Dropbox: cloneIn, no half-made folder there, no sweep there", async () => {
    // Settings allow a dropPath inside Dropbox (settings.js says only that it is in a cloud folder): it is written as BRIMM Video's folder is.
    const t = addWorld();
    const dropbox = realOf(t.dropboxFolder);
    const drop = join(t.dropboxFolder, "Shared with editor", "Drop");
    mkdirSync(drop, { recursive: true });
    writeSettings(t.home, { root: t.root, drop: "Drop", dropPath: drop });
    t.ctx.settings = readSettings(t.home).settings;
    assert.equal(realOf(dropFolderOf(t.ctx.settings, t.home)), realOf(drop));
    // A dead run's half-made folder there, as no add of today makes, is left as it is.
    const ended = spawn(process.execPath, ["-e", ""]);
    await new Promise((resolve) => ended.on("close", resolve));
    const dead = join(drop, `.brimm-adding-${ended.pid}-1`);
    mkdirSync(dead);
    writeFileSync(join(dead, "video.mov"), "half");
    const copied = t.put("drive", "Talk.mov", "the drive's talk");
    const moved = t.put("downloads", "Other.mov", "a talk from Downloads");
    const halves = [];
    const {
      result: { result: run, seen },
      into
    } = await renamesInto(() =>
      watchedAbs(() => addOn(t, [...requestFor(t, [copied]), ...requestFor(t, [moved]).map((f) => ({ ...f, index: 1 }))], {
        onEvent: () => halves.push(...readdirSync(drop).filter((n) => HALF.test(n) && n !== basename(dead)))
      }), [...REMOVERS, "mkdirSync", "openSync"], (name, abs) => {
        if (REMOVERS.includes(name) && abs.startsWith(dropbox)) throw new Error(`${name} of a Dropbox path`);
      })
    );
    assert.deepEqual(told(run).map((e) => e.event), ["added", "added", "done"], JSON.stringify(run.events));
    assert.deepEqual(halves, [], "no half-made folder is made in the drop folder");
    assert.deepEqual(seen.filter((c) => REMOVERS.includes(c.name) && c.abs.startsWith(dropbox)), [], "nothing in Dropbox is renamed, linked or removed");
    assert.deepEqual(seen.filter((c) => ["mkdirSync", "openSync"].includes(c.name) && c.abs.startsWith(realOf(drop))), [], "nothing is made or written in the drop folder but through cloneIn");
    assert.deepEqual(into.filter((to) => to.startsWith(dropbox)), [], "no rename into Dropbox");
    assert.deepEqual(t.clonedIn.map(([, to]) => realOf(to)), [realOf(join(drop, "Talk.mov")), realOf(join(drop, "Other.mov"))], "each goes in through cloneIn");
    assert.deepEqual(t.trashed, [realOf(moved)], "the Move's original goes to the Trash once its clone is in");
    assert.deepEqual([readdirSync(dead), readFileSync(join(dead, "video.mov"), "utf8")], [["video.mov"], "half"], "the sweep leaves the drop folder in Dropbox alone");
    t.done();
  });

  it("never removes anything in Dropbox", async () => {
    for (const local of [true, false]) {
      const t = addWorld({ local });
      const dropbox = realOf(t.dropboxFolder);
      const paths = [t.put("dropbox", "Cut.mov", 64), t.put("dropbox", "Deep/Raw.mov", 70), t.put(t.root, "Loose.mov", 80)];
      if (!local) paths.push(t.put("drop", "Waiting.mov", 90));
      // A link in Downloads to a file in Dropbox, as the Mac Studio's Downloads is a link into it.
      const link = join(t.places.downloads, "Linked.mov");
      symlinkSync(paths[0], link);
      paths.push(link);
      const before = snapshot(dropbox);
      for (const anyway of [false, true]) {
        const {
          result: { result: run, seen },
          into
        } = await renamesInto(() =>
          watchedAbs(() => addOn(t, forged(t, paths, { anyway })), REMOVERS, (name, abs) => {
            if (abs.startsWith(dropbox)) throw new Error(`${name} of a Dropbox path`);
          })
        );
        assert.deepEqual(seen.filter((c) => c.abs.startsWith(dropbox)), [], `local ${local}, anyway ${anyway}`);
        assert.deepEqual(into.filter((to) => to.startsWith(dropbox)), [], `no rename into the Dropbox folder: local ${local}, anyway ${anyway}`);
        assert.deepEqual(told(run).map((e) => [e.event, e.code]), [...paths.map(() => ["failed", "refused"]), ["done", undefined]], `local ${local}, anyway ${anyway}`);
      }
      assert.deepEqual(t.trashed, [], "nothing is put in the Trash");
      assert.deepEqual(t.clonedIn, [], "nothing is cloned in");
      assert.deepEqual(snapshot(dropbox), before, "Dropbox holds what it held, to the byte");
      t.done();
    }
  });

  it("moves no link", async () => {
    const t = addWorld();
    const target = t.put("downloads", "Talk.mov", "a talk");
    const before = stateOf(target);
    const link = join(t.places.elsewhere, "Talk.mov");
    symlinkSync(target, link);
    const line = look([link], t.ctx).lines[0];
    assert.deepEqual([line.how, line.fixed], ["copy", true], "a link dropped is only copied");
    const { result: run, seen } = await watchedAbs(() => addOn(t, requestFor(t, [link], { how: "move" })), REMOVERS);
    assert.deepEqual(told(run), [
      { event: "failed", index: 0, code: "refused", words: line.note },
      { event: "done", added: 0, failed: 1, stopped: false }
    ]);
    assert.deepEqual(seen.filter((c) => c.name === "renameSync" || c.name === "unlinkSync"), []);
    assert.ok(lstatSync(link).isSymbolicLink(), "the link stays");
    assert.deepEqual(stateOf(target), before, "and so does its file");
    assert.deepEqual(t.trashed, []);
    assert.deepEqual(readdirSync(t.drop), []);

    // The file looked at, put back as a link to another file before the add: that file is not the one looked at, and nothing moves.
    const src = t.put("downloads", "Raw.mov", "a raw video");
    const files = requestFor(t, [src]);
    assert.equal(files[0].how, "move");
    const elsewhere = t.put("elsewhere", "Other.mov", "a raw video");
    unlinkSync(src);
    symlinkSync(elsewhere, src);
    const swapped = await addOn(t, files);
    assert.equal(told(swapped)[0].event, "failed");
    assert.ok(lstatSync(src).isSymbolicLink());
    assert.equal(readFileSync(elsewhere, "utf8"), "a raw video");
    assert.deepEqual(readdirSync(t.drop), []);
    assert.deepEqual(t.trashed, []);
    t.done();
  });
});

describe("add: a name in the drop folder taken just as it is given", () => {
  /** The file Finder moves into the drop folder under `name` at the moment add.js has picked that name and not yet given it. */
  const HERS = "hers, moved in by Finder";
  for (const [how, from, source] of [["copy", "drive", (abs) => /\/\.brimm-adding-\d+-\d+\/video\.mov$/.test(abs)], ["move", "downloads", null]]) {
    it(`never replaces it: a ${how} from the ${from} takes the next free name`, async () => {
      const t = addWorld();
      const src = t.put(from, "Talk.mov", "the talk added");
      const srcReal = realOf(src);
      const isSource = source || ((abs) => abs === srcReal);
      let planted = false;
      const { result: run } = await watchedAbs(() => addOn(t, requestFor(t, [src])), ["renameSync", "linkSync"], (name, abs) => {
        if (!planted && isSource(abs)) {
          planted = true;
          writeFileSync(join(t.drop, "Talk.mov"), HERS);
        }
      });
      assert.equal(planted, true);
      assert.deepEqual(told(run).map((e) => e.event), ["added", "done"], JSON.stringify(run.events));
      assert.deepEqual(listing(t.drop), ["Talk 2.mov", "Talk.mov"]);
      assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), HERS, "hers stays as she put it");
      assert.equal(readFileSync(join(t.drop, "Talk 2.mov"), "utf8"), "the talk added");
      assert.equal(told(run)[0].key, dropKey(lstatSync(join(t.drop, "Talk 2.mov"))));
      assert.equal(existsSync(src), how === "copy", "a Move's original is out of its folder, a Copy's stays");
      assert.equal(lstatSync(join(t.drop, "Talk 2.mov")).nlink, 1, "one name for the file added");
      assert.deepEqual(readdirSync(t.drop).filter((n) => HALF.test(n)), [], "no half-made folder is left");
      t.done();
    });
  }
  it("renames, as before, on a disk that makes no hard link", async () => {
    for (const [from, how] of [["drive", "copy"], ["downloads", "move"]]) {
      const t = addWorld();
      const src = t.put(from, "Talk.mov", "the talk added");
      const { result: run } = await watched(() => addOn(t, requestFor(t, [src])), {
        names: ["linkSync"],
        deny: (name, path) => Object.assign(new Error(`ENOTSUP: operation not supported on socket, link '${path}'`), { code: "ENOTSUP" })
      });
      assert.deepEqual(told(run).map((e) => e.event), ["added", "done"], `${from}: ${JSON.stringify(run.events)}`);
      assert.deepEqual(listing(t.drop), ["Talk.mov"]);
      assert.equal(readFileSync(join(t.drop, "Talk.mov"), "utf8"), "the talk added");
      assert.equal(existsSync(src), how === "copy");
      t.done();
    }
  });
});

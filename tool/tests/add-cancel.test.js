// Stopping `add.js add` (spec 2026-12-16-library-window-design 5.9, plan L2 Task 8, Review Focus 4): the app quits or crashes mid-copy, so
// stdin closes, or it sends {"cancel":true}, or add.js gets SIGTERM or SIGINT. add.js then stops, removes only its own half-made file and
// folder, leaves the original where it was, begins no other file, and ends 0 with `done` `stopped: true`. Each test has a made-up home of its
// own (add-world.js); in this process the signals are a stand-in, and the one real run of add.js is given the made-up home.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, lstatSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { ADD_WORDS, addMain, look } from "../add.js";
import { chainUp, claudeAbove, processTable, readProcesses } from "../chain.js";
import { realOf } from "../places.js";
import { dropFolderOf, readSettings, settingsFile } from "../settings.js";
import { addWorld } from "./add-world.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const HALF = /^\.brimm-adding-\d+-\d+$/;
/** A video big enough that a stream copy reads it in several pieces (add.js reads 8 MiB at a time), so a stop can come part way. */
const BIG = 25 * 1024 ** 2;
const STOPPED_DONE = { event: "done", added: 0, failed: 0, stopped: true };

/** The request the window sends for `paths`, from look's own items. */
function requestFor(t, paths, { how = "copy", anyway = false } = {}) {
  const seen = look(paths, t.ctx);
  return paths.map((path, index) => ({ index, path, key: seen.items[index].key, bytes: seen.items[index].bytes, how, anyway }));
}

/** addMain add run in this process on the world of `t`, given `files` on its first stdin line, which is left open as the app leaves it: its
    code, its events and its stdout. `onEvent(event, { stdin, signals })` is called as each event is written, before add.js goes on, with
    add.js's stdin and the signals stand-in. With `before(stdin, signals)`, nothing is written to stdin: `before` is called instead. */
async function addOn(t, files, { deps = {}, onEvent = () => {}, before = null, stdout: given = null } = {}) {
  const stdin = new PassThrough();
  const signals = new EventEmitter();
  const out = [];
  const events = [];
  const stdout = given || {
    write: (chunk) => {
      out.push(String(chunk));
      for (const one of String(chunk).split("\n").filter(Boolean)) {
        const event = JSON.parse(one);
        events.push(event);
        onEvent(event, { stdin, signals });
      }
      return true;
    }
  };
  const running = addMain(["add"], { home: t.home, env: { ...t.ctx.env }, stdin, stdout, deps: { ...t.ctx.deps, signals, ...deps } });
  if (before) before(stdin, signals);
  else stdin.write(`${JSON.stringify({ files })}\n`);
  const code = await running;
  if (!stdin.writableEnded) stdin.end();
  return { code, events, out: out.join(""), signals };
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

/** The bytes of the file at `path`, its inode and its time. */
const stateOf = (path) => {
  const s = statSync(path);
  return { bytes: readFileSync(path), ino: s.ino, mtimeMs: s.mtimeMs };
};

/** The adding.lock of the world of `t`. */
const lockOf = (t) => join(dirname(settingsFile(t.home)), "adding.lock");

/** Whether the real path `real` is the folder `dir` or inside it. */
const under = (real, dir) => real === dir || real.startsWith(`${dir}/`);

/** The three checks of a stop (Review Focus 4): the drop folder holds what it held, the original is as it was, and `done` `stopped` is last,
    after the stopped row of the file under way. The lock is given up. */
function stoppedCleanly(t, run, { drop, original, src }) {
  assert.equal(run.code, 0);
  assert.deepEqual(listing(t.drop), drop, "the drop folder holds what it held before");
  assert.deepEqual(stateOf(src), original, "the original is untouched");
  assert.deepEqual(run.events.at(-2), { event: "stopped", index: 0, words: ADD_WORDS.stopped });
  assert.deepEqual(run.events.at(-1), STOPPED_DONE);
  assert.equal(existsSync(lockOf(t)), false, "adding.lock is given up");
}

describe("add: stopping", () => {
  it("removes only its own half-made file when stdin closes", async () => {
    const t = addWorld();
    t.put("drop", "Waiting.mov", 64);
    const src = t.put("drive", "Talk.mov", BIG);
    const drop = listing(t.drop);
    const original = stateOf(src);
    let ended = false;
    let during = null;
    const run = await addOn(t, requestFor(t, [src]), {
      deps: { progressBytes: 1 },
      onEvent: (event, { stdin }) => {
        if (ended || event.event !== "progress" || event.done === 0) return;
        ended = true;
        during = listing(t.drop);
        stdin.end();
      }
    });
    assert.equal(during.length, 2, "it was stopped part way, with its half-made file in the drop folder");
    assert.ok(run.events.every((e) => e.event !== "progress" || e.done < BIG), "the copy did not run to its end");
    stoppedCleanly(t, run, { drop, original, src });
    t.done();
  });

  it("stops on SIGTERM the same way", async () => {
    for (const signal of ["SIGTERM", "SIGINT"]) {
      const t = addWorld();
      const src = t.put("drive", "Talk.mov", BIG);
      const drop = listing(t.drop);
      const original = stateOf(src);
      let sent = false;
      const run = await addOn(t, requestFor(t, [src]), {
        deps: { progressBytes: 1 },
        onEvent: (event, { signals }) => {
          if (sent || event.event !== "progress" || event.done === 0) return;
          sent = true;
          signals.emit(signal);
        }
      });
      assert.ok(sent, signal);
      stoppedCleanly(t, run, { drop, original, src });
      assert.deepEqual([run.signals.listenerCount("SIGTERM"), run.signals.listenerCount("SIGINT")], [0, 0], "its handlers are taken off");
      t.done();
    }
  });

  it("leaves a file already added, and begins no other", async () => {
    const t = addWorld();
    const paths = [t.put("drive", "One.mov", 64), t.put("drive", "Two.mov", 64), t.put("drive", "Three.mov", 64)];
    const originals = paths.map(stateOf);
    let cancelled = false;
    const run = await addOn(t, requestFor(t, paths), {
      onEvent: (event, { stdin }) => {
        if (cancelled || event.event !== "added") return;
        cancelled = true;
        stdin.write(`${JSON.stringify({ cancel: true })}\n`);
      }
    });
    assert.equal(run.code, 0);
    assert.deepEqual(listing(t.drop), ["One.mov"], "the file already added stays");
    assert.deepEqual(paths.map(stateOf), originals);
    assert.deepEqual(run.events.filter((e) => e.index !== undefined && e.index !== 0), [], "the files not begun get no event");
    assert.deepEqual(run.events.at(-1), { event: "done", added: 1, failed: 0, stopped: true });
    t.done();
  });

  it("never removes a half-made file that is no longer its own", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", BIG);
    const original = stateOf(src);
    let swapped = null;
    const run = await addOn(t, requestFor(t, [src]), {
      deps: { progressBytes: 1 },
      onEvent: (event, { signals }) => {
        if (swapped || event.event !== "progress" || event.done === 0) return;
        const half = readdirSync(t.drop).find((name) => HALF.test(name));
        swapped = join(t.drop, half, "video.mov");
        unlinkSync(swapped);
        writeFileSync(swapped, "someone else's file");
        signals.emit("SIGTERM");
      }
    });
    assert.equal(run.code, 0);
    assert.equal(readFileSync(swapped, "utf8"), "someone else's file", "the file put in its place stays");
    assert.deepEqual(stateOf(src), original);
    assert.deepEqual(run.events.at(-2), { event: "stopped", index: 0, words: ADD_WORDS.stopped });
    assert.deepEqual(run.events.at(-1), STOPPED_DONE);
    t.done();
  });

  it("lets a clone finish, then removes it the same way", async () => {
    const t = addWorld();
    const src = t.put("downloads", "Talk.mov", 120);
    const drop = listing(t.drop);
    const original = stateOf(src);
    let signals = null;
    // The stop comes while `cp -c` runs. A real signal or stdin line can only be heard on a later turn of the event loop, never in the
    // middle of the clone's own synchronous call, so it is sent the way the world sends it: queued, and heard once add.js next yields.
    const clone = (from, to) => {
      setImmediate(() => signals.emit("SIGTERM"));
      return t.ctx.deps.clone(from, to);
    };
    const run = await addOn(t, null, {
      deps: { clone },
      before: (stdin, given) => {
        signals = given;
        stdin.write(`${JSON.stringify({ files: requestFor(t, [src]) })}\n`);
      }
    });
    assert.equal(t.clones.length, 1, "the clone ran to its end");
    stoppedCleanly(t, run, { drop, original, src });
    t.done();
  });

  it("stops a Dropbox file being brought down, and adds nothing", async () => {
    const t = addWorld();
    const src = t.put("dropbox", "Cut.mov", 64);
    t.ctx.deps.isWhole = () => false;
    const drop = listing(t.drop);
    const original = stateOf(src);
    const killed = [];
    // A reader that says it has read 32 bytes, then waits, as Dropbox does while it brings a big file down, until it is stopped.
    const spawnReader = () => {
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = (signal) => {
        killed.push(signal);
        setImmediate(() => child.emit("close", null));
        return true;
      };
      setImmediate(() => child.stdout.write("32\n"));
      return child;
    };
    const readAll = (path, { spawn: start }) =>
      new Promise((done, failed) => {
        const child = start("brimm-read-through", [path], { stdio: ["ignore", "pipe", "pipe"] });
        child.on("close", (code) => (code === 0 ? done() : failed(new Error("stopped"))));
      });
    const run = await addOn(t, requestFor(t, [src]), {
      deps: { spawn: spawnReader, readAll, progressBytes: 1 },
      onEvent: (event, { signals }) => {
        if (event.event === "progress" && event.done === 32) signals.emit("SIGTERM");
      }
    });
    assert.deepEqual(killed, ["SIGTERM"], "the reader is stopped");
    stoppedCleanly(t, run, { drop, original, src });
    t.done();
  });

  it("keeps the original of a Move from a drive once its copy is in", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", 64);
    const original = stateOf(src);
    let signals = null;
    // The stop comes just as the whole copy is given over: it is in, so it is added, and the original is not then put in the Trash.
    const now = () => {
      signals.emit("SIGTERM");
      return t.now();
    };
    const run = await addOn(t, null, {
      deps: { now },
      before: (stdin, given) => {
        signals = given;
        stdin.write(`${JSON.stringify({ files: requestFor(t, [src], { how: "move" }) })}\n`);
      }
    });
    assert.equal(run.code, 0);
    assert.deepEqual(listing(t.drop), ["Talk.mov"]);
    assert.deepEqual(stateOf(src), original, "the original stays on the drive");
    assert.deepEqual(t.trashed, []);
    assert.deepEqual(run.events.filter((e) => e.event === "added").map((e) => e.words), [ADD_WORDS.addedKept]);
    assert.deepEqual(run.events.at(-1), { event: "done", added: 1, failed: 0, stopped: true });
    t.done();
  });

  it("ends at once when it is stopped before any request", async () => {
    for (const stop of [(stdin) => stdin.end(), (stdin, signals) => signals.emit("SIGTERM"), (stdin) => stdin.write('{"cancel":true}\n')]) {
      const t = addWorld();
      t.put("drop", "Waiting.mov", 64);
      const drop = listing(t.drop);
      const run = await addOn(t, null, { before: stop });
      assert.equal(run.code, 0);
      assert.deepEqual(run.events, [STOPPED_DONE]);
      assert.deepEqual(listing(t.drop), drop);
      t.done();
    }
  });

  it("goes on to its end when the app has gone and stdout is broken", async () => {
    const t = addWorld();
    const src = t.put("drive", "Talk.mov", BIG);
    const drop = listing(t.drop);
    const original = stateOf(src);
    let ended = false;
    let stdin = null;
    // The app crashed: its end of stdout is gone, so each write after it is an EPIPE, which a pipe gives as an error event.
    const stdout = new EventEmitter();
    stdout.write = (chunk) => {
      if (ended) {
        setImmediate(() => stdout.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" })));
        return false;
      }
      const event = JSON.parse(String(chunk));
      if (event.event === "progress" && event.done > 0) {
        ended = true;
        stdin.end();
      }
      return true;
    };
    const run = await addOn(t, null, {
      stdout,
      deps: { progressBytes: 1 },
      before: (given) => {
        stdin = given;
        stdin.write(`${JSON.stringify({ files: requestFor(t, [src]) })}\n`);
      }
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(run.code, 0);
    assert.deepEqual(listing(t.drop), drop);
    assert.deepEqual(stateOf(src), original);
    assert.equal(existsSync(lockOf(t)), false, "adding.lock is given up");
    t.done();
  });

  it("ends cleanly on a real SIGTERM, in a made-up home", async () => {
    const t = addWorld();
    t.put("drop", "Waiting.mov", 64);
    const drop = listing(t.drop);
    assert.ok(under(realOf(dropFolderOf(readSettings(t.home).settings, t.home)), realOf(dirname(t.home))), "the drop folder is the world's own");
    const env = { ...process.env, HOME: t.home, BRIMM_VIDEO_HOME: t.home };
    delete env.CLAUDECODE;
    /** add.js run for real, sent SIGTERM after `wait` ms (none when null): { code, signal, out, err }. */
    const runFor = (wait) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [join(TOOL, "add.js"), "add"], { cwd: TOOL, env, stdio: ["pipe", "pipe", "pipe"] });
        let [out, err] = ["", ""];
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        const timer = wait === null ? null : setTimeout(() => child.kill("SIGTERM"), wait);
        child.on("close", (code, signal) => {
          clearTimeout(timer);
          child.stdin.destroy();
          resolve({ code, signal, out, err });
        });
      });

    // Only the app runs add.js: under Claude (a claude above this test, as when Claude runs the suite) it refuses, saying nothing (the
    // plan's ruling F1). Elsewhere (CI), SIGTERM is sent after a wait, longer each time it came before add.js could hear it (ruling F2).
    const table = readProcesses();
    if (table !== null && claudeAbove(chainUp(processTable(table), process.pid)) !== null) {
      const ran = await runFor(null);
      assert.deepEqual([ran.code, ran.out, ran.err], [2, "", ""]);
    } else {
      let ran = null;
      for (const wait of [200, 800, 3200]) {
        ran = await runFor(wait);
        if (!(ran.code === null && ran.signal === "SIGTERM")) break;
      }
      assert.equal(ran.signal, null, "it ended by the signal every time: its handler was never set in time");
      assert.equal(ran.code, 0, ran.err);
      assert.equal(ran.out, '{"event":"done","added":0,"failed":0,"stopped":true}\n');
    }
    assert.deepEqual(listing(t.drop), drop);
    t.done();
  });
});

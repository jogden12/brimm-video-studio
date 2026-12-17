// Upkeep's run (Phase 3 Task 7): `node upkeep.js` with no words decides, in one line, what the Swift half does next. The note's rule
// after a swap, the finish of an update the app has yet to finish, the day's Studio Check and the choice to update. Each test has a
// home of its own, and every dep that would reach this Mac (the lock's holder, idle and quiet, the engine, Studio Check, the feed) is
// a recorder with a default. Runs on Linux.
import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHAT_RECENT, UPDATING, markUpdating, updatingFile, updatingWhy } from "../busy.js";
import { processStart } from "../detached.js";
import { updateCheck } from "../health.js";
import { writeLastRun } from "../health-status.js";
import { kindOf } from "../setup/checks.js";
import { reelKitHome } from "../reel-kit.js";
import { QUIET_STEP_MS } from "../reel-kit-install.js";
import { isRunning } from "../run.js";
import { writeSetUp } from "../set-up.js";
import { writeSettings } from "../settings.js";
import { runLockFile, takeRunLock } from "../run-lock.js";
import { REEL_KIT_TRIES, readUpkeep, upkeepNoteFile, writeUpkeep } from "../upkeep-record.js";
import {
  CHORE_END_MS,
  FINISH_STALL_MS,
  REEL_KIT_ASK_MS,
  REEL_KIT_HELD_MS,
  REEL_KIT_RETRY_MS,
  afterReelKit,
  engineEnv,
  engineFinish,
  finishWith,
  letGoOnSignals,
  reelKitAskedFile,
  reelKitChore,
  reelKitDue,
  runDeps,
  upkeepMain
} from "../upkeep.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = Date.parse("2026-12-05T14:00:00.000Z");
const INSTALLED = { mode: "installed", version: "1.0.0", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "", broken: false };
const BUSY = "An import is at work: it holds its lock (process 4242).";
const HOUR = 3600000;

/** A made-up installed Mac. `over` may give `settings` (fields put over the defaults), `setUp` (the build set-up.json is written
    for, or null for none; 5 when not given) and any of the deps. Gives { home, dir, root, deps, calls, log, said, errors, kicks, told,
    cleanup }: `told` the lines `tell` wrote, as upkeep's log has them. Reel Kit's chore answers that Reel Kit is whole unless `over`
    gives its own. */
function world(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-"));
  const home = join(dir, "home");
  const root = join(dir, "BRIMM Video");
  const checkout = join(dir, "Applications", "BRIMM Video Studio.app", "Contents", "Resources", "Studio");
  mkdirSync(root, { recursive: true });
  mkdirSync(checkout, { recursive: true });
  writeSettings(home, { machine: "Studio Test", root, checkout, ...(over.settings ?? {}) });
  const setUp = over.setUp === undefined ? 5 : over.setUp;
  if (setUp !== null) writeSetUp(home, { ...INSTALLED, build: setUp });
  const log = [];
  const calls = { kind: 0, holder: 0, idle: 0, quiet: 0, finish: 0, check: 0, status: 0, look: [], takeLock: 0, releaseLock: 0, reelKit: [] };
  const out = { said: [], errors: [], kicks: 0, told: [] };
  const recorded = (name, answer) => (...args) => {
    log.push(name);
    // The chore is recorded by BRIMM Video's folder alone; the run's onStage, which every call gives, is the back-to-back tests'.
    if (name === "look") calls[name].push(args[0]);
    else if (name === "reelKit") calls[name].push({ root: args[0]?.root });
    else calls[name]++;
    return answer(...args);
  };
  const build = over.build ?? INSTALLED;
  const deps = {
    home,
    checkout,
    build,
    now: () => NOW,
    env: {},
    kick: () => out.kicks++,
    say: (line) => out.said.push(line),
    sayError: (line) => out.errors.push(line),
    kind: recorded("kind", over.kind ?? (() => kindOf({ home, checkout }))),
    holder: recorded("holder", over.holder ?? (() => 0)),
    takeLock: recorded("takeLock", over.takeLock ?? (() => ({ taken: true }))),
    releaseLock: recorded("releaseLock", over.releaseLock ?? (() => {})),
    idle: recorded("idle", over.idle ?? (() => "")),
    quiet: recorded("quiet", over.quiet ?? (() => "")),
    finish: recorded("finish", over.finish ?? (async () => {
      writeSetUp(home, build);
      return { outcome: "updated" };
    })),
    check: recorded("check", over.check ?? (async () => {})),
    status: recorded("status", over.status ?? (() => null)),
    look: recorded("look", over.look ?? (async () => ({ state: "newest", have: "1.0.0" }))),
    reelKit: recorded("reelKit", over.reelKit ?? (async () => ({ state: "fresh", stage: "", done: 11, total: 11 }))),
    tell: (line) => out.told.push(line)
  };
  return { home, dir, root, deps, calls, log, ...out, out, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Runs upkeepMain([], deps) and gives { code, line, said, errors }: `line` the one line it said, parsed. */
async function run(w, over = {}) {
  const before = w.out.said.length;
  const deps = { ...w.deps, ...over };
  const code = await upkeepMain([], deps);
  const said = w.out.said.slice(before);
  assert.equal(said.length, 1, `said exactly one line: ${JSON.stringify(said)}`);
  return { code, line: JSON.parse(said[0]), said };
}

/** Writes upkeep's note holding `text`, its file's time `age` ms before NOW. */
function noteAt(home, text, age) {
  const file = upkeepNoteFile(home);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  utimesSync(file, new Date(NOW - age), new Date(NOW - age));
}

const NOTE_4 = '{"version":1,"build":4}\n';
const NOTE_5 = '{"version":1,"build":5}\n';
const finishCalls = (w) => w.calls.finish;

/** A spawn for finishWith that keeps the child and what its stdout gave, so that a test can wait for a line finishWith has read. */
function keeper() {
  const kept = { child: null, out: "", closed: false };
  let waiters = [];
  const wake = () => {
    const now = waiters;
    waiters = [];
    for (const one of now) one();
  };
  kept.spawn = (...args) => {
    const child = spawn(...args);
    kept.child = child;
    child.stdout.on("data", (chunk) => {
      kept.out += chunk;
      wake();
    });
    child.on("close", () => {
      kept.closed = true;
      wake();
    });
    return child;
  };
  /** Waits until stdout has given `text`. This reader comes before finishWith's on each chunk, so one more turn lets that one read it. */
  kept.saw = async (text) => {
    while (!kept.out.includes(text)) {
      if (kept.closed) throw new Error(`the stand-in ended without saying ${text}: ${kept.out}`);
      await new Promise((one) => waiters.push(one));
    }
    await new Promise((next) => setImmediate(next));
  };
  /** Ends a stand-in that a failed test left running. */
  kept.stop = () => {
    if (kept.child && kept.child.exitCode === null && kept.child.signalCode === null) kept.child.kill("SIGKILL");
  };
  return kept;
}

describe("upkeep's run", () => {
  it("prints exactly one line, and ends at once on a development Mac, a checkout or a lock that is held", async () => {
    let w = world();
    try {
      const r = await run(w, { build: { mode: "dev" } });
      assert.equal(r.code, 0);
      assert.deepEqual(r.line, { next: "none", updates: "proven" });
      assert.equal(r.said[0], JSON.stringify({ next: "none", updates: "proven" }));
      assert.deepEqual(w.log.filter((name) => name !== "kind"), []);
      assert.equal(w.out.kicks, 0);
    } finally {
      w.cleanup();
    }

    w = world({ settings: { mode: "dev" } });
    try {
      assert.deepEqual((await run(w)).line, { next: "none", updates: "proven" });
      assert.deepEqual(w.log, ["kind"]);
    } finally {
      w.cleanup();
    }

    // A checkout: the settings name another checkout than this one, which is not an app's copy.
    w = world({ settings: { checkout: "/elsewhere/brimm-video-studio" } });
    try {
      assert.equal((await run(w)).line.next, "none");
      assert.deepEqual(w.log, ["kind"]);
    } finally {
      w.cleanup();
    }

    w = world({ holder: () => 4242, setUp: 4 });
    try {
      const r = await run(w);
      assert.deepEqual(r.line, { next: "none", updates: "proven" });
      assert.equal(w.calls.finish, 0);
      assert.equal(w.calls.check, 0);
      assert.equal(w.calls.look.length, 0);
      assert.equal(r.said.length, 1);
    } finally {
      w.cleanup();
    }

    w = world({ settings: { updates: "early" } });
    try {
      const r = await run(w);
      assert.equal(r.line.updates, "early");
      assert.deepEqual(w.errors, []);
    } finally {
      w.cleanup();
    }

    // A run that ends at once still says the settings' updates: a checkout's build, or a build file that is broken.
    for (const build of [{ mode: "dev" }, { ...INSTALLED, broken: true }]) {
      w = world({ settings: { updates: "early" } });
      try {
        assert.deepEqual((await run(w, { build })).line, { next: "none", updates: "early" }, JSON.stringify(build));
        assert.deepEqual(w.log, ["kind"], JSON.stringify(build));
      } finally {
        w.cleanup();
      }
    }
  });

  it("the note decides the run after the swap", async () => {
    // The same build, and a note under five minutes old: the marker is written, and the run says again.
    let w = world();
    try {
      noteAt(w.home, NOTE_5, 299999);
      const r = await run(w);
      assert.deepEqual(r.line, { next: "again", updates: "proven" });
      assert.equal(updatingWhy({ home: w.home, now: NOW }), UPDATING);
      assert.deepEqual(w.log, ["kind", "holder"]);
      assert.equal(existsSync(upkeepNoteFile(w.home)), true);
    } finally {
      w.cleanup();
    }

    // The same build and an older note, or a note whose text will not do: the update did not land.
    for (const [text, age] of [[NOTE_5, 300000], ["{", 400000], ['{"version":1,"build":6}\n', 1000]]) {
      w = world();
      try {
        noteAt(w.home, text, age);
        const r = await run(w);
        assert.deepEqual(r.line, { next: "none", updates: "proven" }, text);
        assert.equal(existsSync(upkeepNoteFile(w.home)), false, text);
        assert.equal(existsSync(updatingFile(w.home)), false, text);
        assert.equal(w.out.kicks, 1, text);
        const at = new Date(NOW).toISOString();
        assert.deepEqual(readUpkeep(w.home).outcome, { code: "not-installed", build: 5, at }, text);
        assert.deepEqual(readUpkeep(w.home).looked, { at }, text);
        assert.equal(w.calls.finish + w.calls.check + w.calls.look.length, 0, text);
      } finally {
        w.cleanup();
      }
    }

    // A note of an older build, and the Mac unfinished: this run is the finish, and the note goes once the engine has started.
    w = world({ setUp: 4 });
    try {
      noteAt(w.home, NOTE_4, 30000);
      const r = await run(w);
      assert.equal(r.line.next, "none");
      assert.equal(finishCalls(w), 1);
      assert.equal(existsSync(upkeepNoteFile(w.home)), false);
    } finally {
      w.cleanup();
    }

    // The same, and the Mac busy: nothing is started, and the note stays for the next run.
    w = world({ setUp: 4, idle: () => BUSY });
    try {
      noteAt(w.home, NOTE_4, 30000);
      const r = await run(w);
      assert.equal(r.line.next, "none");
      assert.equal(finishCalls(w), 0);
      assert.equal(existsSync(upkeepNoteFile(w.home)), true);
    } finally {
      w.cleanup();
    }

    // A note of an older build, and the Mac already finished: the note goes, the import is asked to look, and the run goes on.
    w = world({ setUp: 5 });
    try {
      noteAt(w.home, NOTE_4, 30000);
      const r = await run(w);
      assert.equal(r.line.next, "none");
      assert.equal(existsSync(upkeepNoteFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(w.out.kicks, 1);
      assert.equal(finishCalls(w), 0);
      assert.equal(w.calls.check, 1);
      await run(w);
      assert.equal(w.out.kicks, 1);
      assert.equal(existsSync(upkeepNoteFile(w.home)), false);
    } finally {
      w.cleanup();
    }
  });

  it("a live marker without upkeep's own note is an update the window or another copy is taking: no finish, no Studio Check", async () => {
    // A finished Mac whose check is due, and the marker of the window's update written ten seconds ago: the run ends at once.
    let w = world({ look: async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" }) });
    try {
      markUpdating({ home: w.home, now: NOW - 10000 });
      const r = await run(w);
      assert.deepEqual(r.line, { next: "none", updates: "proven" });
      assert.deepEqual(w.log, ["kind", "holder"]);
      assert.equal(updatingWhy({ home: w.home, now: NOW }), UPDATING);
      assert.equal(w.out.kicks, 0);
    } finally {
      w.cleanup();
    }

    // An unfinished Mac: the finish is not started either, and nothing is recorded.
    w = world({ setUp: 4 });
    try {
      markUpdating({ home: w.home, now: NOW - 10000 });
      assert.deepEqual((await run(w)).line, { next: "none", updates: "proven" });
      assert.deepEqual(w.log, ["kind", "holder"]);
      assert.deepEqual(readUpkeep(w.home), { version: 1, finish: null, outcome: null, looked: null, reelKit: null, ready: null });
    } finally {
      w.cleanup();
    }

    // Upkeep's own update: its note of an older build, and the marker the runs that said again kept live. This run is the finish.
    w = world({ setUp: 4 });
    try {
      noteAt(w.home, NOTE_4, 30000);
      markUpdating({ home: w.home, now: NOW - 30000 });
      await run(w);
      assert.equal(w.calls.finish, 1);
      assert.equal(existsSync(upkeepNoteFile(w.home)), false);
    } finally {
      w.cleanup();
    }

    // A marker that has lapsed holds nothing back.
    w = world();
    try {
      markUpdating({ home: w.home, now: NOW - 120000 });
      await run(w);
      assert.equal(w.calls.check, 1);
    } finally {
      w.cleanup();
    }
  });

  it("a hand-over run from a bundle already swapped keeps begin's build, so the next run is the finish", async () => {
    // The bundle on disk is build 6; begin ran from build 5, before the swap.
    const w = world({ setUp: 5, build: { ...INSTALLED, build: 6 } });
    try {
      assert.equal(upkeepMain(["begin"], { ...w.deps, build: INSTALLED }), 0);
      assert.equal(upkeepMain(["handed"], w.deps), 0);
      // The next run comes thirty seconds after the hand-over, from build 6, on a Mac still set up for build 5.
      utimesSync(upkeepNoteFile(w.home), new Date(NOW - 30000), new Date(NOW - 30000));
      const r = await run(w);
      assert.equal(r.line.next, "none");
      assert.equal(w.calls.finish, 1);
      assert.equal(existsSync(upkeepNoteFile(w.home)), false);
      assert.deepEqual(readUpkeep(w.home).outcome, { code: "ok", build: 6, at: new Date(NOW).toISOString() });
    } finally {
      w.cleanup();
    }
  });

  it("a time further in the future than its limit is old: the note, a held finish and the last look", async () => {
    // A note of this build written while the clock was ahead, as the window counts it: fresh up to five minutes either way.
    let w = world();
    try {
      noteAt(w.home, NOTE_5, -299999);
      assert.deepEqual((await run(w)).line, { next: "again", updates: "proven" });
    } finally {
      w.cleanup();
    }
    for (const [text, age] of [[NOTE_5, -300000], [NOTE_5, -86400000], ["{", -400000]]) {
      w = world();
      try {
        noteAt(w.home, text, age);
        const r = await run(w);
        assert.deepEqual(r.line, { next: "none", updates: "proven" }, `${text} ${age}`);
        assert.equal(existsSync(upkeepNoteFile(w.home)), false, `${text} ${age}`);
        assert.equal(existsSync(updatingFile(w.home)), false, `${text} ${age}`);
        assert.equal(w.out.kicks, 1, `${text} ${age}`);
        assert.equal(readUpkeep(w.home).outcome.code, "not-installed", `${text} ${age}`);
      } finally {
        w.cleanup();
      }
    }

    // A finish held at a time the clock has since gone back from: held while that time is less than a day ahead, tried once it is more.
    w = world({ setUp: 4, finish: async () => ({ code: "install" }) });
    try {
      for (let i = 0; i < 3; i++) await run(w);
      await run(w, { now: () => NOW - HOUR });
      assert.equal(w.calls.finish, 3);
      await run(w, { now: () => NOW - 86400001 });
      assert.equal(w.calls.finish, 4);
    } finally {
      w.cleanup();
    }

    // A look whose time is more than three hours ahead is old; one less than three hours ahead is recent.
    w = world({ look: async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" }) });
    try {
      writeUpkeep(w.home, { version: 1, finish: null, outcome: null, looked: { at: new Date(NOW + HOUR).toISOString() } });
      assert.equal((await run(w)).line.next, "none");
      assert.equal(w.calls.look.length, 0);
      writeUpkeep(w.home, { version: 1, finish: null, outcome: null, looked: { at: new Date(NOW + 3 * HOUR + 1).toISOString() } });
      assert.equal((await run(w)).line.next, "update");
      assert.equal(w.calls.look.length, 1);
    } finally {
      w.cleanup();
    }
  });

  it("a finish runs only when the Mac is unfinished and idle, and ends the run", async () => {
    let w = world({ setUp: 4 });
    try {
      const r = await run(w);
      assert.deepEqual(r.line, { next: "none", updates: "proven" });
      assert.equal(w.calls.finish, 1);
      assert.equal(w.calls.check, 0);
      assert.equal(w.calls.look.length, 0);
      assert.equal(readUpkeep(w.home).outcome.code, "ok");
      assert.equal(readUpkeep(w.home).finish, null);
    } finally {
      w.cleanup();
    }

    w = world({ setUp: 4, idle: () => BUSY });
    try {
      assert.equal((await run(w)).line.next, "none");
      assert.equal(w.calls.finish, 0);
    } finally {
      w.cleanup();
    }

    w = world({ setUp: 5 });
    try {
      await run(w);
      assert.equal(w.calls.finish, 0);
    } finally {
      w.cleanup();
    }
  });

  it("a finish that fails is tried three times for one build, then held for a day", async () => {
    let w = world({ setUp: 4, finish: async () => ({ code: "install" }) });
    try {
      for (let i = 0; i < 3; i++) await run(w);
      assert.equal(w.calls.finish, 3);
      assert.deepEqual(readUpkeep(w.home).finish, { build: 5, failures: 3, unrecorded: false, at: new Date(NOW).toISOString() });
      assert.equal(readUpkeep(w.home).outcome.code, "install");
      await run(w, { now: () => NOW + HOUR });
      assert.equal(w.calls.finish, 3);
      await run(w, { now: () => NOW + 86400001 });
      assert.equal(w.calls.finish, 4);
    } finally {
      w.cleanup();
    }

    // Failures count per build: a newer build is tried at once.
    w = world({ setUp: 4, finish: async () => ({ code: "install" }) });
    try {
      for (let i = 0; i < 3; i++) await run(w);
      assert.equal(w.calls.finish, 3);
      await run(w, { build: { ...INSTALLED, build: 6 } });
      assert.equal(w.calls.finish, 4);
      assert.equal(readUpkeep(w.home).finish.failures, 1);
      assert.equal(readUpkeep(w.home).finish.build, 6);
    } finally {
      w.cleanup();
    }

    // An engine that ended busy is not counted.
    w = world({ setUp: 4, finish: async () => ({ code: "busy" }) });
    try {
      for (let i = 0; i < 5; i++) await run(w);
      assert.equal(w.calls.finish, 5);
      assert.equal(readUpkeep(w.home).finish, null);
    } finally {
      w.cleanup();
    }

    // A finish that ends without set-up.json written is held after one try.
    w = world({ setUp: 4, finish: async () => ({ outcome: "updated" }) });
    try {
      await run(w);
      assert.equal(w.calls.finish, 1);
      assert.equal(readUpkeep(w.home).outcome.code, "unfinished");
      assert.deepEqual(readUpkeep(w.home).finish, { build: 5, failures: 1, unrecorded: true, at: new Date(NOW).toISOString() });
      await run(w);
      assert.equal(w.calls.finish, 1);
    } finally {
      w.cleanup();
    }
  });

  it("a finish's failure is not reported once the build is finished, by upkeep's next try or by the window", async () => {
    // The first try fails; the second does what the engine's finish does: set-up.json, the last run ok, then Studio Check, all
    // before the engine ends and upkeep writes its record.
    let tries = 0;
    let seen = null;
    let w = world({
      setUp: 4,
      finish: async () => {
        tries++;
        if (tries === 1) return { code: "download" };
        writeSetUp(w.home, INSTALLED);
        writeLastRun(w.home, "ok");
        seen = updateCheck({ home: w.home, build: INSTALLED });
        return { outcome: "updated" };
      }
    });
    try {
      await run(w);
      assert.equal(readUpkeep(w.home).outcome.code, "download");
      await run(w, { now: () => NOW + 900000 });
      assert.equal(tries, 2);
      assert.equal(seen, "ok");
      assert.equal(updateCheck({ home: w.home, build: INSTALLED }), "ok");
      assert.equal(readUpkeep(w.home).outcome.code, "ok");
    } finally {
      w.cleanup();
    }

    // Three tries fail and the finish is held; then the window's own update finishes the build.
    w = world({ setUp: 4, finish: async () => ({ code: "download" }) });
    try {
      for (let i = 0; i < 3; i++) await run(w);
      assert.equal(w.calls.finish, 3);
      writeSetUp(w.home, INSTALLED);
      writeLastRun(w.home, "ok");
      assert.equal(updateCheck({ home: w.home, build: INSTALLED }), "ok");
      await run(w, { now: () => NOW + 2 * 86400000 });
      assert.equal(w.calls.finish, 3);
      assert.equal(updateCheck({ home: w.home, build: INSTALLED }), "ok");
    } finally {
      w.cleanup();
    }
  });

  it("Studio Check runs when none was written today, the build changed, a check was skipped as busy, or its updates are not the settings', under the lock", async () => {
    // The world's settings have no updates, so they read as proven.
    const today = { written: "2026-12-05T09", app: { version: "1.0.0", build: 5, commit: "0123456" }, updates: "proven", checks: { copy: "ok", pipeline: "ok", update: "ok" } };
    const early = { updates: "early" };
    const cases = [
      { status: null, due: true },
      { status: today, due: false },
      { status: { ...today, written: "2026-12-04T23" }, due: true },
      { status: { ...today, app: { ...today.app, build: 4 } }, due: true },
      { status: { ...today, checks: { ...today.checks, pipeline: "skipped:busy" } }, due: true },
      { status: { ...today, checks: { ...today.checks, pipeline: "skipped:no-root" } }, due: false },
      { status: { ...today, checks: { ...today.checks, pipeline: "skipped:no-folder" } }, due: false },
      { status: { app: today.app, checks: today.checks }, due: true },
      { status: { written: today.written, checks: today.checks }, due: true },
      // A change of this Mac's updates since the day's status: the next run writes one with the new word.
      { settings: early, status: today, due: true },
      { settings: early, status: { ...today, ...early }, due: false },
      { status: { ...today, ...early }, due: true },
      { status: { ...today, updates: undefined }, due: true }
    ];
    for (const { settings, status, due } of cases) {
      const w = world({ status: () => status, ...(settings ? { settings } : {}) });
      try {
        assert.equal((await run(w)).line.next, "none");
        const label = JSON.stringify({ settings, status });
        assert.equal(w.calls.check, due ? 1 : 0, label);
        if (due) {
          const at = w.log.indexOf("check");
          assert.equal(w.log.lastIndexOf("takeLock", at), at - 1, label);
          assert.equal(w.log[at + 1], "releaseLock", label);
        } else {
          assert.equal(w.calls.takeLock, 0, label);
        }
      } finally {
        w.cleanup();
      }
    }

    let w = world({ takeLock: () => ({ taken: false, holder: 4242 }) });
    try {
      await run(w);
      assert.equal(w.calls.takeLock, 1);
      assert.equal(w.calls.check, 0);
      assert.equal(w.calls.releaseLock, 0);
    } finally {
      w.cleanup();
    }

    // A check that throws still lets the lock go.
    w = world({ check: async () => { throw Object.assign(new Error("a message that names /Users/someone"), { code: "EIO" }); } });
    try {
      assert.equal((await run(w)).line.next, "none");
      assert.equal(w.calls.releaseLock, 1);
      assert.deepEqual(w.out.errors, ["EIO"]);
    } finally {
      w.cleanup();
    }

    w = world({ idle: () => BUSY });
    try {
      await run(w);
      assert.equal(w.calls.check, 0);
      assert.equal(w.calls.takeLock, 0);
    } finally {
      w.cleanup();
    }
  });

  it("it chooses an update only when the Mac is quiet and the feed has a newer build on its channel", async () => {
    let w = world({ look: async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" }) });
    try {
      assert.deepEqual((await run(w)).line, { next: "update", updates: "proven" });
      assert.deepEqual(w.calls.look, [{ updates: "proven" }]);
    } finally {
      w.cleanup();
    }

    w = world({ settings: { updates: "early" }, look: async () => ({ state: "newer", version: "1.0.1-beta.1", have: "1.0.0" }) });
    try {
      assert.deepEqual((await run(w)).line, { next: "update", updates: "early" });
      assert.deepEqual(w.calls.look, [{ updates: "early" }]);
    } finally {
      w.cleanup();
    }

    w = world({ quiet: () => CHAT_RECENT, look: async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" }) });
    try {
      assert.equal((await run(w)).line.next, "none");
      assert.equal(w.calls.look.length, 0);
    } finally {
      w.cleanup();
    }

    for (const answer of [{ state: "newest", have: "1.0.0" }, { state: "unknown" }]) {
      w = world({ look: async () => answer });
      try {
        assert.equal((await run(w)).line.next, "none", answer.state);
        assert.equal(w.calls.look.length, 1, answer.state);
      } finally {
        w.cleanup();
      }
    }

    w = world({ look: async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" }) });
    try {
      writeUpkeep(w.home, { version: 1, finish: null, outcome: null, looked: { at: new Date(NOW - 3 * HOUR + 1).toISOString() } });
      assert.equal((await run(w)).line.next, "none");
      assert.equal(w.calls.look.length, 0);
      writeUpkeep(w.home, { version: 1, finish: null, outcome: null, looked: { at: new Date(NOW - 3 * HOUR).toISOString() } });
      assert.equal((await run(w)).line.next, "update");
    } finally {
      w.cleanup();
    }
  });

  it("a look answering newer notes the build it found, for the window; newest clears it, and so does that build installed", async () => {
    const at = (ms) => new Date(ms).toISOString();
    const NEWER_6 = async () => ({ state: "newer", version: "1.0.1", have: "1.0.0", build: 6 });
    // Newer: the note names the build and when, and the run still chooses the update (the Swift half passes it over while the window
    // is open).
    let w = world({ look: NEWER_6 });
    try {
      assert.equal((await run(w)).line.next, "update");
      assert.deepEqual(readUpkeep(w.home).ready, { build: 6, at: at(NOW) });
      // A later look that finds the same build keeps the note's first time.
      assert.equal((await run(w, { now: () => NOW + HOUR })).line.next, "update");
      assert.deepEqual(readUpkeep(w.home).ready, { build: 6, at: at(NOW) });
      // A later look that finds a later build notes that one.
      assert.equal((await run(w, { now: () => NOW + 2 * HOUR, look: async () => ({ state: "newer", version: "1.0.2", have: "1.0.0", build: 7 }) })).line.next, "update");
      assert.deepEqual(readUpkeep(w.home).ready, { build: 7, at: at(NOW + 2 * HOUR) });
      // Unknown (offline) keeps it; newest clears it.
      assert.equal((await run(w, { look: async () => ({ state: "unknown" }) })).line.next, "none");
      assert.deepEqual(readUpkeep(w.home).ready, { build: 7, at: at(NOW + 2 * HOUR) });
      assert.equal((await run(w, { look: async () => ({ state: "newest", have: "1.0.0" }) })).line.next, "none");
      assert.equal(readUpkeep(w.home).ready, null);
      // The rest of the record is kept through both writes.
      assert.equal(readUpkeep(w.home).reelKit.state, "fresh");
    } finally {
      w.cleanup();
    }

    // A newer answer with no whole build notes nothing.
    w = world({ look: async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" }) });
    try {
      assert.equal((await run(w)).line.next, "update");
      assert.equal(readUpkeep(w.home).ready, null);
    } finally {
      w.cleanup();
    }

    // The noted build installed, or a later one, clears the note, on a run that looks at nothing (the last look was a minute ago);
    // an older running build keeps it.
    for (const [running, kept] of [[5, true], [6, false], [7, false]]) {
      const build = { ...INSTALLED, build: running };
      w = world({ build, setUp: running });
      try {
        writeUpkeep(w.home, { ...readUpkeep(w.home), looked: { at: at(NOW - 60000) }, ready: { build: 6, at: at(NOW - HOUR) } });
        assert.equal((await run(w)).line.next, "none", String(running));
        assert.equal(w.calls.look.length, 0, String(running));
        assert.deepEqual(readUpkeep(w.home).ready, kept ? { build: 6, at: at(NOW - HOUR) } : null, String(running));
      } finally {
        w.cleanup();
      }
    }
  });

  it("finishWith keeps the engine's input open, writes nothing to it, and gives the last done or error", async () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-engine-"));
    try {
      const engine = join(dir, "engine.mjs");
      const argvFile = join(dir, "argv.json");
      writeFileSync(engine, [
        'import { writeFileSync } from "node:fs";',
        `writeFileSync(${JSON.stringify(argvFile)}, JSON.stringify(process.argv.slice(2)));`,
        "let ended = false;",
        "let got = '';",
        "process.stdin.on('data', (d) => { got += d; });",
        "process.stdin.on('end', () => { ended = true; });",
        "process.stdin.resume();",
        'process.stdout.write(JSON.stringify({ event: "progress", part: "installer", state: "running" }) + "\\n");',
        "setTimeout(() => {",
        '  const last = ended || got ? { event: "error", code: "engine", message: "x" } : { event: "done", outcome: "updated", summary: "" };',
        '  process.stdout.write(JSON.stringify(last) + "\\n", () => process.exit(0));',
        "}, 200);",
        ""
      ].join("\n"));
      const env = { PATH: process.env.PATH ?? "/usr/bin:/bin" };
      const answer = await finishWith({ node: process.execPath, engine, app: "/A/BRIMM Video Studio.app", tools: "/A/tools", env });
      assert.deepEqual(answer, { outcome: "updated" });
      const argv = JSON.parse(readFileSync(argvFile, "utf8"));
      assert.deepEqual(argv, ["--run", "update", "--app", "/A/BRIMM Video Studio.app", "--tools", "/A/tools", "--protocol", "1", "--from-upkeep"]);

      // The take-over's finish: upkeep is not running, so no --from-upkeep, and the installer reloads both jobs.
      assert.deepEqual(await finishWith({ node: process.execPath, engine, app: "/A/BRIMM Video Studio.app", tools: "/A/tools", env, fromUpkeep: false }), { outcome: "updated" });
      assert.deepEqual(JSON.parse(readFileSync(argvFile, "utf8")), ["--run", "update", "--app", "/A/BRIMM Video Studio.app", "--tools", "/A/tools", "--protocol", "1"]);

      const failing = join(dir, "failing.mjs");
      writeFileSync(failing, [
        'process.stdout.write(JSON.stringify({ event: "done", outcome: "updated" }) + "\\n");',
        'process.stdout.write(JSON.stringify({ event: "error", code: "download", message: "x" }) + "\\n");',
        ""
      ].join("\n"));
      assert.deepEqual(await finishWith({ node: process.execPath, engine: failing, app: "/A", tools: "/T", env }), { code: "download" });

      const silent = join(dir, "silent.mjs");
      writeFileSync(silent, "process.stdout.write('not json\\n');\n");
      assert.deepEqual(await finishWith({ node: process.execPath, engine: silent, app: "/A", tools: "/T", env }), { code: "engine" });

      assert.deepEqual(await finishWith({ node: join(dir, "no node here"), engine: silent, app: "/A", tools: "/T", env }), { code: "engine" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("finishWith hands onEvent each event it reads, in order, and an onEvent that throws changes nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-events-"));
    try {
      const engine = join(dir, "engine.mjs");
      const events = [
        { event: "step", id: "install", n: 1, of: 2, title: "Install", body: [] },
        { event: "progress", part: "model", label: "x", done: 1, total: 2, state: "running" },
        { event: "progress", part: "installer", label: "x", done: 0, total: null, state: "running" },
        { event: "done", outcome: "updated", summary: "" }
      ];
      writeFileSync(engine, [
        "process.stdin.resume();",
        `process.stdout.write(${JSON.stringify(`not json\n${events.map((event) => JSON.stringify(event)).join("\n")}\n`)}, () => process.exit(0));`,
        ""
      ].join("\n"));
      const env = { PATH: process.env.PATH ?? "/usr/bin:/bin" };
      const heard = [];
      const answer = await finishWith({ node: process.execPath, engine, app: "/A/BRIMM Video Studio.app", tools: "/A/tools", env, fromUpkeep: false, onEvent: (event) => heard.push(event) });
      assert.deepEqual(answer, { outcome: "updated" });
      // Only the protocol's events, each once, in the order the engine sent them: a line that is not JSON is none.
      assert.deepEqual(heard, events);
      const failing = () => {
        throw new Error("a listener that fails");
      };
      assert.deepEqual(await finishWith({ node: process.execPath, engine, app: "/A/BRIMM Video Studio.app", tools: "/A/tools", env, onEvent: failing }), { outcome: "updated" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a finish that changes nothing for FINISH_STALL_MS before its installer runs is ended as a cancel and records timeout; once the installer runs it is waited for", async () => {
    assert.equal(FINISH_STALL_MS, 1800000);
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-stall-"));
    const kept = [];
    const keep = () => {
      const k = keeper();
      kept.push(k);
      return k;
    };
    const file = (name) => join(dir, name);
    const line = (event) => `process.stdout.write(${JSON.stringify(`${JSON.stringify(event)}\n`)}`;
    // Stalls before its install step: one event, a second once "more" is there, and on its input's end it writes "ended" and says
    // what the engine says to a cancel.
    writeFileSync(file("before.mjs"), [
      'import { existsSync, writeFileSync } from "node:fs";',
      `process.stdin.on("end", () => { writeFileSync(${JSON.stringify(file("ended-before"))}, ""); ${line({ event: "done", outcome: "cancelled", summary: "" })}, () => process.exit(0)); });`,
      "process.stdin.resume();",
      `${line({ event: "progress", part: "installer", label: "x", done: 0, total: null, state: "waiting" })});`,
      "let told = false;",
      `setInterval(() => { if (!told && existsSync(${JSON.stringify(file("more"))})) { told = true; ${line({ event: "progress", part: "model", label: "x", done: 0, total: null, state: "running" })}); } }, 20);`,
      ""
    ].join("\n"));
    // Says nothing at all.
    writeFileSync(file("silent.mjs"), [
      'import { writeFileSync } from "node:fs";',
      `process.stdin.on("end", () => { writeFileSync(${JSON.stringify(file("ended-silent"))}, ""); process.exit(0); });`,
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      ""
    ].join("\n"));
    // Stalls once its installer runs, until "go" is there; it writes "ended" if its input ends before then.
    writeFileSync(file("after.mjs"), [
      'import { existsSync, writeFileSync } from "node:fs";',
      `process.stdin.on("end", () => writeFileSync(${JSON.stringify(file("ended-after"))}, ""));`,
      "process.stdin.resume();",
      `${line({ event: "step", id: "install", n: 1, of: 2, title: "Install", body: [] })});`,
      `${line({ event: "progress", part: "installer", label: "x", done: 0, total: null, state: "running" })});`,
      `const timer = setInterval(() => { if (existsSync(${JSON.stringify(file("go"))})) { clearInterval(timer); ${line({ event: "done", outcome: "updated", summary: "" })}, () => process.exit(0)); } }, 20);`,
      ""
    ].join("\n"));
    // Begins its install step and a stage's bar, then once "again" is there sends that bar three more times at the same size, as a
    // stalled download does, and a line that is not JSON to say it has; then nothing. On its input's end it writes "ended" and says
    // what the engine says to a cancel.
    const model = line({ event: "progress", part: "model", label: "x", done: 123, total: 1000, state: "running" });
    writeFileSync(file("repeat.mjs"), [
      'import { existsSync, writeFileSync } from "node:fs";',
      `process.stdin.on("end", () => { writeFileSync(${JSON.stringify(file("ended-repeat"))}, ""); ${line({ event: "done", outcome: "cancelled", summary: "" })}, () => process.exit(0)); });`,
      "process.stdin.resume();",
      `${line({ event: "step", id: "install", n: 1, of: 2, title: "Install", body: [] })});`,
      `${model});`,
      "let told = false;",
      `setInterval(() => { if (!told && existsSync(${JSON.stringify(file("again"))})) { told = true; ${model}); ${model}); ${model}); process.stdout.write("sent\\n"); } }, 20);`,
      ""
    ].join("\n"));
    // Says nothing, and when its input ends goes on, as the engine does once its installer may run, and ends updated.
    writeFileSync(file("late.mjs"), [
      `process.stdin.on("end", () => { ${line({ event: "done", outcome: "updated", summary: "" })}, () => process.exit(0)); });`,
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      ""
    ].join("\n"));
    const paths = { node: process.execPath, app: "/A/BRIMM Video Studio.app", tools: "/A/tools", env: { PATH: process.env.PATH ?? "/usr/bin:/bin" } };
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      // Before the installer runs each event that changes something starts the limit again; a whole FINISH_STALL_MS with none ends the
      // engine's input.
      let k = keep();
      let pending = finishWith({ ...paths, engine: file("before.mjs"), spawn: k.spawn });
      await k.saw('"installer"');
      mock.timers.tick(FINISH_STALL_MS - 1000);
      writeFileSync(file("more"), "");
      await k.saw('"model"');
      mock.timers.tick(FINISH_STALL_MS - 1000);
      assert.equal(k.child.stdin.writableEnded, false);
      mock.timers.tick(1000);
      assert.equal(k.child.stdin.writableEnded, true);
      assert.deepEqual(await pending, { code: "timeout" });
      assert.equal(existsSync(file("ended-before")), true);

      // An engine that says nothing at all is ended the same way, FINISH_STALL_MS after it was started.
      k = keep();
      pending = finishWith({ ...paths, engine: file("silent.mjs"), spawn: k.spawn });
      mock.timers.tick(FINISH_STALL_MS - 1);
      assert.equal(k.child.stdin.writableEnded, false);
      mock.timers.tick(1);
      assert.deepEqual(await pending, { code: "timeout" });
      assert.equal(existsSync(file("ended-silent")), true);

      // The install step and its stages are under the limit, and a bar sent again at the same size, as a stalled download's is, does
      // not start it again.
      k = keep();
      pending = finishWith({ ...paths, engine: file("repeat.mjs"), spawn: k.spawn });
      await k.saw('"model"');
      mock.timers.tick(FINISH_STALL_MS - 1000);
      writeFileSync(file("again"), "");
      await k.saw("sent");
      assert.equal(k.child.stdin.writableEnded, false);
      mock.timers.tick(1000);
      assert.equal(k.child.stdin.writableEnded, true);
      assert.deepEqual(await pending, { code: "timeout" });
      assert.equal(existsSync(file("ended-repeat")), true);

      // Once the installer runs there is no limit: the installer is never stopped halfway.
      k = keep();
      pending = finishWith({ ...paths, engine: file("after.mjs"), spawn: k.spawn });
      await k.saw('"running"');
      mock.timers.tick(FINISH_STALL_MS * 4);
      assert.equal(k.child.stdin.writableEnded, false);
      writeFileSync(file("go"), "");
      assert.deepEqual(await pending, { outcome: "updated" });
      assert.equal(existsSync(file("ended-after")), false);

      // An engine whose installer may already run when its input is ended goes on: its own outcome is given, not timeout.
      k = keep();
      pending = finishWith({ ...paths, engine: file("late.mjs"), spawn: k.spawn });
      mock.timers.tick(FINISH_STALL_MS);
      assert.equal(k.child.stdin.writableEnded, true);
      assert.deepEqual(await pending, { outcome: "updated" });

      // The run records the stall as a failed finish of this build, with the code timeout.
      rmSync(file("ended-before"));
      rmSync(file("more"));
      const w = world({ setUp: 4 });
      try {
        k = keep();
        const going = run(w, { finish: () => finishWith({ ...paths, engine: file("before.mjs"), spawn: k.spawn }) });
        await k.saw('"installer"');
        mock.timers.tick(FINISH_STALL_MS);
        assert.equal((await going).line.next, "none");
        const at = new Date(NOW).toISOString();
        assert.deepEqual(readUpkeep(w.home).finish, { build: 5, failures: 1, unrecorded: false, at });
        assert.deepEqual(readUpkeep(w.home).outcome, { code: "timeout", build: 5, at });
        assert.equal(existsSync(file("ended-before")), true);
      } finally {
        w.cleanup();
      }
    } finally {
      mock.timers.reset();
      for (const k of kept) k.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a run with a home of its own never starts the engine, which works only on the real HOME", async () => {
    const started = [];
    const spawn = (...args) => {
      started.push(args);
      throw new Error("not started in a test");
    };
    const paths = { node: "/A/node", engine: "/A/engine.js", app: "/A/BRIMM Video Studio.app", tools: "/A/tools", spawn };
    assert.deepEqual(await engineFinish({ BRIMM_VIDEO_HOME: "/h", HOME: "/Users/her" }, paths), { code: "busy" });
    assert.equal(started.length, 0);
    // Without one, the engine is started once, with the real HOME and no BRIMM_VIDEO_HOME.
    assert.deepEqual(await engineFinish({ HOME: "/Users/her", PATH: "/opt/homebrew/bin" }, paths), { code: "engine" });
    assert.equal(started.length, 1);
    assert.equal(started[0][0], "/A/node");
    assert.equal(started[0][2].env.HOME, "/Users/her");
    assert.equal("BRIMM_VIDEO_HOME" in started[0][2].env, false);

    // The run's own deps, on a made-up installed Mac that is unfinished: nothing is started, the record stays as it was, and the run
    // says none.
    const w = world({ setUp: null });
    try {
      started.length = 0;
      const made = await runDeps({ home: w.home, checkout: w.deps.checkout, build: INSTALLED, now: () => NOW, env: { BRIMM_VIDEO_HOME: w.home, HOME: join(w.dir, "real") }, spawn });
      const r = await run(w, { kind: made.kind, holder: made.holder, finish: made.finish });
      assert.deepEqual(r.line, { next: "none", updates: "proven" });
      assert.equal(started.length, 0);
      assert.deepEqual(readUpkeep(w.home), { version: 1, finish: null, outcome: null, looked: null, reelKit: null, ready: null });
      assert.deepEqual(w.out.errors, []);
    } finally {
      w.cleanup();
    }
  });

  it("a run whose modules cannot be loaded still prints its one line, and says only the error's code", async () => {
    const w = world();
    try {
      const load = async () => {
        throw Object.assign(new Error("Cannot find module /Users/someone/x.js"), { code: "ERR_MODULE_NOT_FOUND" });
      };
      const made = await runDeps({ home: w.home, checkout: w.deps.checkout, build: INSTALLED, now: () => NOW, env: {}, load });
      const r = await run(w, made);
      assert.equal(r.code, 0);
      assert.equal(r.said[0], '{"next":"none","updates":"proven"}');
      assert.deepEqual(w.out.errors, ["ERR_MODULE_NOT_FOUND"]);
    } finally {
      w.cleanup();
    }
  });

  it("engineEnv is built from scratch", () => {
    const base = { HOME: "/Users/her", USER: "her", LOGNAME: "her", TMPDIR: "/var/folders/x/", NODE_OPTIONS: "--require /x.js", BRIMM_VIDEO_HOME: "/h", PATH: "/opt/homebrew/bin" };
    assert.deepEqual(engineEnv(base, "/A/tools"), { HOME: "/Users/her", LANG: "en_US.UTF-8", PATH: "/A/tools:/usr/bin:/bin:/usr/sbin:/sbin", USER: "her", LOGNAME: "her", TMPDIR: "/var/folders/x/" });
    assert.deepEqual(engineEnv({ HOME: "/Users/her" }, "/T"), { HOME: "/Users/her", LANG: "en_US.UTF-8", PATH: "/T:/usr/bin:/bin:/usr/sbin:/sbin" });
  });

  it("ended by SIGTERM, SIGHUP or SIGINT, the program lets go the one-run lock it holds and ends with 143, 129 or 130, saying nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-signal-"));
    const children = [];
    try {
      // The program's own start, in a made-up home: the handlers as upkeep.js's start installs them, then, with "hold", the lock
      // taken as the run takes it around Studio Check. It writes "ready" once it is waiting.
      const script = join(dir, "start.mjs");
      writeFileSync(script, [
        'import { writeFileSync } from "node:fs";',
        `import { takeRunLock } from ${JSON.stringify(pathToFileURL(join(TOOL, "run-lock.js")).href)};`,
        `import { letGoOnSignals } from ${JSON.stringify(pathToFileURL(join(TOOL, "upkeep.js")).href)};`,
        "const home = process.env.BRIMM_VIDEO_HOME;",
        "letGoOnSignals({ home });",
        'const took = process.argv[2] === "hold" ? takeRunLock({ home }) : null;',
        "writeFileSync(process.argv[3], JSON.stringify({ took }));",
        "setInterval(() => {}, 1000);",
        ""
      ].join("\n"));
      /** Starts it in `home`, and waits until it is ready: { child, out, ended }, `ended` a promise of [code, signal]. */
      const start = async (home, word) => {
        const ready = join(home, "ready.json");
        mkdirSync(home, { recursive: true });
        const child = spawn(process.execPath, [script, word, ready], { env: { BRIMM_VIDEO_HOME: home, HOME: home, PATH: "/usr/bin:/bin" }, stdio: ["ignore", "pipe", "pipe"] });
        children.push(child);
        const seen = { out: "", err: "" };
        child.stdout.on("data", (chunk) => (seen.out += chunk));
        child.stderr.on("data", (chunk) => (seen.err += chunk));
        const ended = once(child, "close");
        const until = Date.now() + 10000;
        while (!existsSync(ready)) {
          assert.equal(child.exitCode, null, `the start ended before it was ready: ${seen.err}`);
          assert.ok(Date.now() < until, "the start was not ready in ten seconds");
          await new Promise((next) => setTimeout(next, 20));
        }
        return { child, seen, ended, took: JSON.parse(readFileSync(ready, "utf8")).took };
      };

      for (const [signal, code] of [["SIGTERM", 143], ["SIGHUP", 129], ["SIGINT", 130]]) {
        const home = join(dir, signal);
        const s = await start(home, "hold");
        assert.deepEqual(s.took, { taken: true }, signal);
        assert.equal(readFileSync(runLockFile(home), "utf8"), `${s.child.pid}\n`, signal);
        s.child.kill(signal);
        assert.deepEqual(await s.ended, [code, null], signal);
        assert.equal(existsSync(runLockFile(home)), false, signal);
        assert.equal(s.seen.out, "", signal);
        assert.equal(s.seen.err, "", signal);
      }

      // A lock another run holds (the engine's, during a finish) is left as it was.
      const home = join(dir, "other");
      const other = spawn("/bin/sleep", ["30"], { stdio: "ignore" });
      children.push(other);
      assert.deepEqual(takeRunLock({ home, pid: other.pid }), { taken: true });
      const s = await start(home, "free");
      s.child.kill("SIGTERM");
      assert.deepEqual(await s.ended, [143, null]);
      assert.equal(readFileSync(runLockFile(home), "utf8"), `${other.pid}\n`);
    } finally {
      for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("only the program's own start installs the handlers: a test that calls upkeepMain installs none", async () => {
    const before = { SIGTERM: process.listenerCount("SIGTERM"), SIGHUP: process.listenerCount("SIGHUP"), SIGINT: process.listenerCount("SIGINT") };
    const w = world();
    try {
      await run(w);
      upkeepMain(["begin"], w.deps);
      upkeepMain(["ended", "--code", "none"], w.deps);
    } finally {
      w.cleanup();
    }
    assert.deepEqual({ SIGTERM: process.listenerCount("SIGTERM"), SIGHUP: process.listenerCount("SIGHUP"), SIGINT: process.listenerCount("SIGINT") }, before);
    // The start installs them for the run, the one command that takes the lock, before its deps are loaded, with Reel Kit's chore,
    // which the handlers stop and wait for and the run's deps start.
    const source = readFileSync(join(TOOL, "upkeep.js"), "utf8");
    const startBlock = source.slice(source.indexOf("if (isMain(import.meta.url)) {"));
    assert.match(startBlock, /if \(argv\.length === 0\) \{\n\s+const chore = \{ stop: new AbortController\(\), running: null \};\n\s+letGoOnSignals\(\{ home, chore \}\);\n\s+Object\.assign\(deps, await runDeps\(\{[^\n]*, chore \}\)\);\n/);
  });
});

describe("Reel Kit's quiet chore", () => {
  const NEWER = async () => ({ state: "newer", version: "1.0.1", have: "1.0.0" });
  const at = (ms) => new Date(ms).toISOString();

  it("Reel Kit's chore runs one stage, last, only on a quiet run that takes no update", async () => {
    // A finished Mac whose Studio Check is due, a look that finds nothing newer, and the Mac quiet: the chore is asked once, with BRIMM
    // Video's folder from the settings, after Studio Check and the look, and the run's line says none.
    let w = world();
    try {
      const r = await run(w);
      assert.deepEqual(r.line, { next: "none", updates: "proven" });
      assert.deepEqual(w.calls.reelKit, [{ root: w.root }]);
      assert.equal(w.log.at(-1), "reelKit");
      assert.ok(w.log.indexOf("check") < w.log.indexOf("look") && w.log.indexOf("look") < w.log.indexOf("reelKit"), w.log.join(" "));
      // Quiet is asked once, for the look and the chore both.
      assert.equal(w.calls.quiet, 1);
      assert.deepEqual(w.out.told, ["Reel Kit: - fresh"]);
      assert.deepEqual(w.out.errors, []);
    } finally {
      w.cleanup();
    }

    // A look made in the last three hours: quiet is asked all the same, once, and the chore runs without a look. Its write keeps the
    // rest of the record: the look's time and the last update's outcome, as `ended` wrote them, are as they were.
    w = world({ look: NEWER });
    try {
      const outcome = { code: "needs-person", build: 5, at: at(NOW - HOUR) };
      writeUpkeep(w.home, { version: 1, finish: null, outcome, looked: { at: at(NOW - HOUR) } });
      assert.equal((await run(w)).line.next, "none");
      assert.equal(w.calls.quiet, 1);
      assert.equal(w.calls.look.length, 0);
      assert.deepEqual(w.calls.reelKit, [{ root: w.root }]);
      const after = readUpkeep(w.home);
      assert.equal(after.reelKit?.state, "fresh");
      assert.deepEqual(after.looked, { at: at(NOW - HOUR) });
      assert.deepEqual(after.outcome, outcome);
    } finally {
      w.cleanup();
    }

    // A look that finds a newer build: the run takes the update, and the chore waits for a run that takes none.
    w = world({ look: NEWER });
    try {
      assert.deepEqual((await run(w)).line, { next: "update", updates: "proven" });
      assert.equal(w.calls.reelKit.length, 0);
      assert.deepEqual(w.out.told, []);
      assert.equal(readUpkeep(w.home).reelKit, null);
    } finally {
      w.cleanup();
    }

    // A Mac that is not quiet: neither the look nor the chore, whether the look is due or not.
    for (const looked of [null, { at: at(NOW - HOUR) }]) {
      w = world({ quiet: () => CHAT_RECENT });
      try {
        writeUpkeep(w.home, { version: 1, finish: null, outcome: null, looked });
        assert.equal((await run(w)).line.next, "none");
        assert.equal(w.calls.quiet, 1, JSON.stringify(looked));
        assert.equal(w.calls.look.length, 0, JSON.stringify(looked));
        assert.equal(w.calls.reelKit.length, 0, JSON.stringify(looked));
      } finally {
        w.cleanup();
      }
    }

    // A run that ends earlier never reaches it: a live marker without upkeep's own note, a fresh note, the one-run lock held, or a
    // finish that ran. So the chore is never in a finish, nor beside the one-run lock.
    const earlier = [
      ["a live marker", {}, (home) => markUpdating({ home, now: NOW - 10000 })],
      ["a fresh note", {}, (home) => noteAt(home, NOTE_5, 1000)],
      ["the lock held", { holder: () => 4242 }, () => {}],
      ["a finish", { setUp: 4 }, () => {}]
    ];
    for (const [label, over, make] of earlier) {
      w = world(over);
      try {
        make(w.home);
        await run(w);
        assert.equal(w.calls.reelKit.length, 0, label);
        assert.equal(readUpkeep(w.home).reelKit, null, label);
        assert.deepEqual(w.out.told, [], label);
      } finally {
        w.cleanup();
      }
    }
  });

  it("its outcome is in upkeep's record, and a failed stage waits an hour, then a day after three", async () => {
    assert.equal(REEL_KIT_RETRY_MS, 3600000);
    assert.equal(REEL_KIT_HELD_MS, 86400000);
    assert.equal(REEL_KIT_TRIES, 3);
    let answer = { state: "failed", stage: "models", reason: "failing", done: 6, total: 11, code: null };
    let w = world({ reelKit: async () => answer });
    try {
      await run(w);
      assert.deepEqual(readUpkeep(w.home).reelKit, { stage: "models", state: "failed", reason: "failing", done: 6, total: 11, failures: 1, at: at(NOW), build: 5, wholeAt: null, credit: "" });
      assert.deepEqual(w.out.told, ["Reel Kit: models failed (failing)"]);
      // Within the hour it waits; once the hour is up it is tried again.
      await run(w, { now: () => NOW + HOUR - 1 });
      assert.equal(w.calls.reelKit.length, 1);
      await run(w, { now: () => NOW + HOUR });
      assert.equal(w.calls.reelKit.length, 2);
      assert.equal(readUpkeep(w.home).reelKit.failures, 2);
      await run(w, { now: () => NOW + 2 * HOUR });
      assert.equal(w.calls.reelKit.length, 3);
      assert.deepEqual(readUpkeep(w.home).reelKit, { stage: "models", state: "failed", reason: "failing", done: 6, total: 11, failures: 3, at: at(NOW + 2 * HOUR), build: 5, wholeAt: null, credit: "" });
      // Three in a row: held for a day from the last.
      for (const later of [3 * HOUR + 1, 12 * HOUR, 2 * HOUR + REEL_KIT_HELD_MS - 1]) await run(w, { now: () => NOW + later });
      assert.equal(w.calls.reelKit.length, 3);
      // A day after the last it is tried again, and a stage set up sets the failures back to 0.
      answer = { state: "done", stage: "models", reason: "", done: 7, total: 11, code: null };
      await run(w, { now: () => NOW + 2 * HOUR + REEL_KIT_HELD_MS });
      assert.equal(w.calls.reelKit.length, 4);
      assert.deepEqual(readUpkeep(w.home).reelKit, { stage: "models", state: "done", reason: "", done: 7, total: 11, failures: 0, at: at(NOW + 2 * HOUR + REEL_KIT_HELD_MS), build: 5, wholeAt: null, credit: "" });
      // A stage set up is followed by the next at the next quiet run.
      await run(w, { now: () => NOW + 2 * HOUR + REEL_KIT_HELD_MS + 900000 });
      assert.equal(w.calls.reelKit.length, 5);
      assert.deepEqual(w.out.told.slice(-2), ["Reel Kit: models done", "Reel Kit: models done"]);
    } finally {
      w.cleanup();
    }

    // A download that failed: upkeep's log says curl's code.
    w = world({ reelKit: async () => ({ state: "failed", stage: "models", reason: "failing", done: 6, total: 11, code: 22 }) });
    try {
      await run(w);
      assert.deepEqual(w.out.told, ["Reel Kit: models failed (failing, curl 22)"]);
      assert.equal(readUpkeep(w.home).reelKit.failures, 1);
    } finally {
      w.cleanup();
    }

    // Stale: what came down is not what the pin names, which only a new build's pin moves. It is not fetched again on this build,
    // however long it waits; the next build, once it is finished, is looked at at once.
    w = world({ reelKit: async () => ({ state: "stale", stage: "models", reason: "", done: 6, total: 11, code: null }) });
    try {
      await run(w);
      assert.deepEqual(readUpkeep(w.home).reelKit, { stage: "models", state: "stale", reason: "", done: 6, total: 11, failures: 0, at: at(NOW), build: 5, wholeAt: null, credit: "" });
      assert.deepEqual(w.out.told, ["Reel Kit: models stale"]);
      for (const later of [HOUR, REEL_KIT_HELD_MS + 1, 30 * REEL_KIT_HELD_MS]) await run(w, { now: () => NOW + later });
      assert.equal(w.calls.reelKit.length, 1);
      writeSetUp(w.home, { ...INSTALLED, build: 6 });
      await run(w, { build: { ...INSTALLED, build: 6 }, now: () => NOW + HOUR });
      assert.equal(w.calls.reelKit.length, 2);
      assert.equal(readUpkeep(w.home).reelKit.build, 6);
    } finally {
      w.cleanup();
    }

    // The two rules alone: whether the chore is due by what was last recorded, and the record a chore's answer makes.
    const B5 = { ...INSTALLED };
    assert.equal(reelKitDue(null, B5, NOW), true);
    const fresh = { stage: "", state: "fresh", done: 11, total: 11, failures: 0, at: at(NOW), build: 5 };
    assert.equal(reelKitDue(fresh, B5, NOW + REEL_KIT_HELD_MS - 1), false);
    assert.equal(reelKitDue(fresh, B5, NOW + REEL_KIT_HELD_MS), true);
    assert.equal(reelKitDue(fresh, { ...INSTALLED, build: 6 }, NOW + 1), true);
    // A time the clock has since gone back from by more than the limit is old, as the finish's and the look's are.
    assert.equal(reelKitDue(fresh, B5, NOW - REEL_KIT_HELD_MS - 1), true);
    for (const state of ["done", "skipped", "waiting"]) assert.equal(reelKitDue({ ...fresh, state }, B5, NOW), true, state);
    assert.deepEqual(afterReelKit({ ...fresh, state: "failed", failures: 2 }, { state: "failed", stage: "gsap", reason: "failing", done: 5, total: 11, code: 6 }, B5, NOW), { stage: "gsap", state: "failed", reason: "failing", done: 5, total: 11, failures: 3, at: at(NOW), build: 5, wholeAt: null, credit: "" });
    assert.deepEqual(afterReelKit(null, { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null }, B5, NOW), { stage: "", state: "failed", reason: "failing", done: 0, total: 0, failures: 1, at: at(NOW), build: 5, wholeAt: null, credit: "" });
    assert.deepEqual(afterReelKit({ ...fresh, failures: 2 }, { state: "waiting", stage: "models", reason: "slice", done: 6, total: 11, code: null }, B5, NOW), { stage: "models", state: "waiting", reason: "slice", done: 6, total: 11, failures: 0, at: at(NOW), build: 5, wholeAt: null, credit: "" });
  });

  it("the failed holds, and a wait for room, hold the chore only on the build that recorded them", async () => {
    const B6 = { ...INSTALLED, build: 6 };
    const B7 = { ...INSTALLED, build: 7 };
    const MINUTE = 60000;
    // Three failures in a row five minutes ago on build 6: held on build 6, a day from the last; due at once on build 7, which may
    // carry a new pin or the fix.
    const thrice = { stage: "final", state: "failed", reason: "failing", done: 9, total: 11, failures: 3, at: at(NOW - 5 * MINUTE), build: 6, wholeAt: null };
    assert.equal(reelKitDue(thrice, B6, NOW), false);
    assert.equal(reelKitDue(thrice, B6, NOW + 2 * HOUR), false);
    assert.equal(reelKitDue(thrice, B6, NOW - 5 * MINUTE + REEL_KIT_HELD_MS), true);
    assert.equal(reelKitDue(thrice, B7, NOW), true);
    // One failure: held an hour, on its build only.
    const once = { ...thrice, failures: 1 };
    assert.equal(reelKitDue(once, B6, NOW), false);
    assert.equal(reelKitDue(once, B6, NOW - 5 * MINUTE + REEL_KIT_RETRY_MS), true);
    assert.equal(reelKitDue(once, B7, NOW), true);
    // A wait for room ten minutes old: held an hour on its build, so that the look (which hashes about 340 MB) and the zip's unpacking
    // are not repeated every quiet run; due once the hour is up, or on a new build. A clock gone back by more than the hour makes it old.
    const room = { stage: "bin", state: "waiting", reason: "room", done: 8, total: 11, failures: 0, at: at(NOW - 10 * MINUTE), build: 6, wholeAt: null };
    assert.equal(reelKitDue(room, B6, NOW), false);
    assert.equal(reelKitDue(room, B6, NOW - 10 * MINUTE + REEL_KIT_RETRY_MS - 1), false);
    assert.equal(reelKitDue(room, B6, NOW - 10 * MINUTE + REEL_KIT_RETRY_MS), true);
    assert.equal(reelKitDue(room, B7, NOW), true);
    assert.equal(reelKitDue(room, B6, NOW - 10 * MINUTE - REEL_KIT_RETRY_MS - 1), true);
    // Every other wait is due at once: a part cut by its time, a stop, the zip still coming down.
    for (const reason of ["slice", "stopped", "notYet"]) assert.equal(reelKitDue({ ...room, reason }, B6, NOW), true, reason);

    // In the run: a wait for room, then no look for the hour, then the chore again.
    const w = world({ reelKit: async () => ({ state: "waiting", stage: "bin", reason: "room", done: 8, total: 11, code: null }) });
    try {
      await run(w);
      await run(w, { now: () => NOW + 10 * MINUTE });
      assert.equal(w.calls.reelKit.length, 1);
      await run(w, { now: () => NOW + REEL_KIT_RETRY_MS });
      assert.equal(w.calls.reelKit.length, 2);
    } finally {
      w.cleanup();
    }
  });

  it("counts the failed tries in a row afresh on a new build, so that each build has REEL_KIT_TRIES of its own", async () => {
    const B6 = { ...INSTALLED, build: 6 };
    const B7 = { ...INSTALLED, build: 7 };
    const failed = { state: "failed", stage: "final", reason: "failing", done: 9, total: 11, code: null };
    // Three failures in a row on build 6, an hour apart: held a day there.
    let record = null;
    for (let tries = 0; tries < REEL_KIT_TRIES; tries++) record = afterReelKit(record, failed, B6, NOW + tries * HOUR);
    assert.equal(record.failures, REEL_KIT_TRIES);
    assert.equal(reelKitDue(record, B6, NOW + 3 * HOUR), false);
    // Build 7 is tried at once, and its first failure is the first in a row on it: held an hour, not a day.
    const T = NOW + 3 * HOUR;
    const seventh = afterReelKit(record, failed, B7, T);
    assert.deepEqual(seventh, { stage: "final", state: "failed", reason: "failing", done: 9, total: 11, failures: 1, at: at(T), build: 7, wholeAt: null, credit: "" });
    assert.equal(reelKitDue(seventh, B7, T + HOUR - 1), false);
    assert.equal(reelKitDue(seventh, B7, T + HOUR), true);
    // An answer on a new build that made no try (a wait for room) has none in a row on it either.
    assert.equal(afterReelKit(record, { state: "waiting", stage: "final", reason: "room", done: 9, total: 11, code: null }, B7, T).failures, 0);

    // In the run: three failures on build 6, then build 7, finished, is tried at once, and after its first failure waits an hour.
    const w = world({ build: B6, setUp: 6, reelKit: async () => failed });
    try {
      for (let tries = 0; tries < REEL_KIT_TRIES; tries++) await run(w, { now: () => NOW + tries * HOUR });
      assert.equal(w.calls.reelKit.length, REEL_KIT_TRIES);
      assert.equal(readUpkeep(w.home).reelKit.failures, REEL_KIT_TRIES);
      writeSetUp(w.home, B7);
      await run(w, { build: B7, now: () => T });
      assert.equal(w.calls.reelKit.length, REEL_KIT_TRIES + 1);
      assert.equal(readUpkeep(w.home).reelKit.failures, 1);
      await run(w, { build: B7, now: () => T + HOUR - 1 });
      assert.equal(w.calls.reelKit.length, REEL_KIT_TRIES + 1);
      await run(w, { build: B7, now: () => T + HOUR });
      assert.equal(w.calls.reelKit.length, REEL_KIT_TRIES + 2);
      assert.equal(readUpkeep(w.home).reelKit.failures, 2);
    } finally {
      w.cleanup();
    }
  });

  it("an answer that did not look, on the record's own build, gives the record back as the last look left it, and upkeep's log names the skip", async () => {
    const B6 = { ...INSTALLED, build: 6 };
    const B7 = { ...INSTALLED, build: 7 };
    const MINUTE = 60000;
    const CREDIT = "Reel Kit is part of a made-up course.";
    const answer = (state, reason, stage = "", done = 0, total = 0) => ({ state, stage, reason, done, total, code: null });
    // A wait for room ten minutes ago, as the last look left it.
    const W = NOW - 10 * MINUTE;
    const room = afterReelKit(null, answer("waiting", "room", "bin", 8, 11), B6, W);
    // A run that was busy, one while the app was being updated, and one before Dropbox brought the zip down whole learned nothing: on
    // the record's build, the record is as it was, so the room hold stays anchored at the wait's time, until an hour after it.
    for (const got of [answer("skipped", "busy"), answer("skipped", "updating"), answer("waiting", "notYet")]) {
      const kept = afterReelKit(room, got, B6, NOW);
      assert.deepEqual(kept, room, got.reason);
      assert.equal(reelKitDue(kept, B6, NOW), false, got.reason);
      assert.equal(reelKitDue(kept, B6, W + REEL_KIT_RETRY_MS - 1), false, got.reason);
      assert.equal(reelKitDue(kept, B6, W + REEL_KIT_RETRY_MS), true, got.reason);
    }
    // On another build it is the answer's own stage, state, reason, time and build, with how far it got, when it was whole and the
    // credit line kept from the record, and none in a row.
    const whole = { stage: "", state: "fresh", reason: "", done: 11, total: 11, failures: 0, at: at(W), build: 6, wholeAt: at(W), credit: CREDIT };
    assert.deepEqual(afterReelKit(whole, answer("skipped", "busy"), B7, NOW), { stage: "", state: "skipped", reason: "busy", done: 11, total: 11, failures: 0, at: at(NOW), build: 7, wholeAt: at(W), credit: CREDIT });

    // In the run: a wait for room, then, once its hour is up, a run that was busy. The record is the wait's, and upkeep's log says the
    // busy skip, never the record's reason.
    let got = answer("waiting", "room", "bin", 8, 11);
    const w = world({ build: B6, setUp: 6, reelKit: async () => got });
    try {
      await run(w);
      const before = readUpkeep(w.home).reelKit;
      assert.equal(before.reason, "room");
      got = answer("skipped", "busy");
      await run(w, { now: () => NOW + REEL_KIT_RETRY_MS });
      assert.equal(w.calls.reelKit.length, 2);
      assert.deepEqual(readUpkeep(w.home).reelKit, before);
      assert.deepEqual(w.out.told, ["Reel Kit: bin waiting (room)", "Reel Kit: - skipped (busy)"]);
    } finally {
      w.cleanup();
    }
  });

  it("afterReelKit gives the record back for an answer that did not look on its build, keeps how far it got across those on another, the failures in a row across those that made no try, and when it was whole", () => {
    const B5 = { ...INSTALLED };
    const B6 = { ...INSTALLED, build: 6 };
    /** The chore's answer: its state and reason, and the stage, how far, and a download's code when they are given. */
    const answer = (state, reason, stage = "", done = 0, total = 0, code = null) => ({ state, stage, reason, done, total, code });
    const prev = { stage: "models", state: "failed", reason: "failing", done: 6, total: 11, failures: 2, at: at(NOW - HOUR), build: 5, wholeAt: null, credit: "" };
    // Answers that did not look learned nothing: busy, updating, and a zip Dropbox has not brought down whole. On the record's own build
    // they give it back as it was; on another, they keep how far it got, with their own stage, state, reason, time and build, and none
    // in a row on it.
    for (const got of [answer("skipped", "busy"), answer("skipped", "updating"), answer("waiting", "notYet")]) {
      assert.deepEqual(afterReelKit(prev, got, B5, NOW), prev, got.reason);
      assert.deepEqual(afterReelKit(prev, got, B6, NOW), { stage: "", state: got.state, reason: got.reason, done: 6, total: 11, failures: 0, at: at(NOW), build: 6, wholeAt: null, credit: "" }, got.reason);
    }
    // Each row: the answer, then the record's done, total and failures after it.
    const rows = [
      // No zip (the switch off), and a zip or kit that will not do: their own 0 and 0, so that she hears Reel Kit isn't set up, never
      // that it is being set up. A skip is no try; a refusal is a failure.
      [answer("skipped", "noKit"), 0, 0, 2],
      [answer("failed", "refused"), 0, 0, 3],
      // A stage that failed is one more in a row; a wait for room made no try; a slice or a stop went on, and so did the rest.
      [answer("failed", "failing", "models", 6, 11, 22), 6, 11, 3],
      [answer("waiting", "room", "models", 6, 11), 6, 11, 2],
      [answer("waiting", "slice", "models", 6, 11), 6, 11, 0],
      [answer("waiting", "stopped", "models", 6, 11), 6, 11, 0],
      [answer("done", "", "models", 7, 11), 7, 11, 0],
      [answer("fresh", "", "", 11, 11), 11, 11, 0],
      [answer("stale", "", "models", 6, 11), 6, 11, 0]
    ];
    for (const [got, done, total, failures] of rows) {
      const label = `${got.state} ${got.reason}`;
      const wholeAt = got.state === "fresh" ? at(NOW) : null;
      assert.deepEqual(afterReelKit(prev, got, B5, NOW), { stage: got.stage, state: got.state, reason: got.reason, done, total, failures, at: at(NOW), build: 5, wholeAt, credit: "" }, label);
    }
    // With no record before, an answer that did not look has nothing to keep.
    assert.deepEqual(afterReelKit(null, answer("skipped", "busy"), B5, NOW), { stage: "", state: "skipped", reason: "busy", done: 0, total: 0, failures: 0, at: at(NOW), build: 5, wholeAt: null, credit: "" });
    // A reason that is not one of the chore's, or none (an older stand-in's), is kept as "".
    for (const reason of ["full", undefined]) assert.equal(afterReelKit(prev, answer("done", reason, "kit", 1, 11), B5, NOW).reason, "", String(reason));

    // When it was last found whole: the time of an answer that found it so (fresh, or done with every part here), kept by later answers
    // until one finds a part missing, so that a skip, a wait or a failure with every part here never brings an older install result back.
    const W = at(NOW - 2 * HOUR);
    const whole = { stage: "", state: "fresh", reason: "", done: 11, total: 11, failures: 0, at: W, build: 5, wholeAt: W };
    for (const got of [answer("skipped", "busy"), answer("skipped", "updating"), answer("waiting", "notYet"), answer("skipped", "noKit"), answer("failed", "refused"), answer("failed", "failing", "bin", 11, 11)]) {
      assert.equal(afterReelKit(whole, got, B5, NOW).wholeAt, W, `${got.state} ${got.reason}`);
    }
    for (const got of [answer("fresh", "", "", 11, 11), answer("done", "", "bin", 11, 11), answer("done", "", "cutout", 11, 11)]) {
      assert.equal(afterReelKit(whole, got, B5, NOW).wholeAt, at(NOW), `${got.state} ${got.stage}`);
      assert.equal(afterReelKit(null, got, B5, NOW).wholeAt, at(NOW), `${got.state} ${got.stage}`);
    }
    for (const got of [answer("done", "", "models", 10, 11), answer("waiting", "room", "cutout", 10, 11), answer("failed", "failing", "final", 9, 11), answer("stale", "", "models", 6, 11)]) {
      assert.equal(afterReelKit(whole, got, B5, NOW).wholeAt, null, `${got.state} ${got.reason}`);
    }
  });

  it("afterReelKit keeps how far Reel Kit has got for a failure before the chore looked, on any build, and counts it as a failure; no zip, or one that will not do, still records 0 of 0", () => {
    const B5 = { ...INSTALLED };
    const B6 = { ...INSTALLED, build: 6 };
    // What quietStep answers when it fails before it has looked (QUIET_WHY.failed: a fault before its locks, or in the chore's hook, a
    // stop of what a dead Reel Kit job left that threw among them), as the chore answers a fault of its own: failed, failing, 0 of 0.
    const early = { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" };
    // Five of twelve parts here, and one failure in a row, on build 5.
    const prev = { stage: "mp", state: "failed", reason: "failing", done: 5, total: 12, failures: 1, at: at(NOW - HOUR), build: 5, wholeAt: null, credit: "" };
    // It learned nothing of how far Reel Kit has got: the record's 5 of 12, with the answer's own stage, state, reason and time, and one
    // more failure in a row on the record's build ...
    assert.deepEqual(afterReelKit(prev, early, B5, NOW), { stage: "", state: "failed", reason: "failing", done: 5, total: 12, failures: 2, at: at(NOW), build: 5, wholeAt: null, credit: "" });
    // ... and the first in a row on another.
    assert.deepEqual(afterReelKit(prev, early, B6, NOW), { stage: "", state: "failed", reason: "failing", done: 5, total: 12, failures: 1, at: at(NOW), build: 6, wholeAt: null, credit: "" });
    // A whole Reel Kit's record keeps its 11 of 11, when it was found whole and its credit line, as for any answer that finds no part
    // missing.
    const CREDIT = "Reel Kit is part of a made-up course.";
    const whole = { stage: "", state: "fresh", reason: "", done: 11, total: 11, failures: 0, at: at(NOW - HOUR), build: 5, wholeAt: at(NOW - HOUR), credit: CREDIT };
    assert.deepEqual(afterReelKit(whole, early, B5, NOW), { stage: "", state: "failed", reason: "failing", done: 11, total: 11, failures: 1, at: at(NOW), build: 5, wholeAt: at(NOW - HOUR), credit: CREDIT });
    // A stage that failed once the chore had looked says how far it got itself, even none: the kit, the first stage, at 0 of 11.
    assert.deepEqual(afterReelKit(prev, { ...early, stage: "kit", total: 11 }, B5, NOW), { stage: "kit", state: "failed", reason: "failing", done: 0, total: 11, failures: 2, at: at(NOW), build: 5, wholeAt: null, credit: "" });
    // No zip in BRIMM Video (the switch off), and a zip or a kit that will not do, still record 0 of 0 on either build, so that she hears
    // Reel Kit isn't set up.
    for (const got of [{ ...early, state: "skipped", reason: "noKit" }, { ...early, reason: "refused" }]) {
      for (const build of [B5, B6]) {
        const after = afterReelKit(prev, got, build, NOW);
        assert.deepEqual([after.state, after.reason, after.done, after.total], [got.state, got.reason, 0, 0], `${got.reason} on build ${build.build}`);
      }
    }
    // With no record before, there is nothing to keep.
    assert.deepEqual(afterReelKit(null, early, B5, NOW), { stage: "", state: "failed", reason: "failing", done: 0, total: 0, failures: 1, at: at(NOW), build: 5, wholeAt: null, credit: "" });
  });

  it("a failure before the chore looked holds the chore an hour, and three in a row a day, as a failure after the look does", () => {
    const B5 = { ...INSTALLED };
    const early = { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" };
    const looked = { state: "failed", stage: "models", reason: "failing", done: 6, total: 12, code: 22, credit: "" };
    // Upkeep's record before: five of twelve parts here, none here (no record), or no zip (0 of 0).
    const before = [
      { stage: "mp", state: "done", reason: "", done: 5, total: 12, failures: 0, at: at(NOW - HOUR), build: 5, wholeAt: null, credit: "" },
      null,
      { stage: "", state: "skipped", reason: "noKit", done: 0, total: 0, failures: 0, at: at(NOW - HOUR), build: 5, wholeAt: null, credit: "" }
    ];
    for (const got of [early, looked]) {
      for (const first of before) {
        const name = `${got.stage || "before the look"} after ${first ? `${first.state} ${first.done} of ${first.total}` : "no record"}`;
        // Each failure is the chore's answer on a run it was due on, as upkeep runs it: the record afterReelKit makes, then reelKitDue.
        let record = first;
        let t = NOW;
        for (let tries = 1; tries <= REEL_KIT_TRIES; tries++) {
          assert.equal(reelKitDue(record, B5, t), true, `${name}: due before try ${tries}`);
          record = afterReelKit(record, got, B5, t);
          assert.deepEqual([record.state, record.failures], ["failed", tries], `${name}: try ${tries}`);
          if (tries < REEL_KIT_TRIES) {
            // Under REEL_KIT_TRIES in a row: held an hour from the failure, then due.
            assert.equal(reelKitDue(record, B5, t + 15 * 60000), false, `${name}: a quiet run later, try ${tries}`);
            assert.equal(reelKitDue(record, B5, t + REEL_KIT_RETRY_MS - 1), false, `${name}: try ${tries}`);
            assert.equal(reelKitDue(record, B5, t + REEL_KIT_RETRY_MS), true, `${name}: try ${tries}`);
            t += REEL_KIT_RETRY_MS;
          }
        }
        // At REEL_KIT_TRIES in a row: held a day from the last, on this build, then due; a new build is due at once.
        for (const later of [15 * 60000, REEL_KIT_RETRY_MS, 6 * HOUR, REEL_KIT_HELD_MS - 1]) assert.equal(reelKitDue(record, B5, t + later), false, `${name}: ${later} ms after the third`);
        assert.equal(reelKitDue(record, B5, t + REEL_KIT_HELD_MS), true, `${name}: a day after the third`);
        assert.equal(reelKitDue(record, { ...INSTALLED, build: 6 }, t + 15 * 60000), true, `${name}: a new build`);
      }
    }
  });

  it("afterReelKit keeps Reel Kit's credit line from the stage whose check ended READY, until another one comes", () => {
    const B5 = { ...INSTALLED };
    const CREDIT = "Reel Kit is part of a made-up course.";
    const answer = (state, stage, done, credit) => ({ state, stage, reason: "", done, total: 11, code: null, ...(credit === undefined ? {} : { credit }) });
    // The final stage's answer carries the credit line; the record keeps it.
    const final = afterReelKit(null, answer("done", "final", 10, CREDIT), B5, NOW);
    assert.equal(final.credit, CREDIT);
    // A later answer with none, an older stand-in's with no credit at all, or one that will not do (not one line of text, or longer than
    // 500 characters) keeps it.
    for (const credit of ["", undefined, "a\nline", "x".repeat(501), 7]) assert.equal(afterReelKit(final, answer("done", "cutout", 11, credit), B5, NOW).credit, CREDIT, JSON.stringify(credit));
    // Another line, from a later check, takes its place. With no record before and none in the answer, it is "".
    assert.equal(afterReelKit(final, answer("done", "final", 10, "Reel Kit is part of another course."), B5, NOW).credit, "Reel Kit is part of another course.");
    assert.equal(afterReelKit(null, answer("done", "kit", 1), B5, NOW).credit, "");
  });

  it("upkeep's log names the chore's reason in its fixed words, with a download's curl code beside it", async () => {
    const answer = (state, reason, stage = "", done = 0, total = 0, code = null) => ({ state, stage, reason, done, total, code });
    for (const [got, line] of [
      [answer("waiting", "room", "bin", 8, 11), "Reel Kit: bin waiting (room)"],
      [answer("waiting", "slice", "whisper", 7, 11), "Reel Kit: whisper waiting (slice)"],
      [answer("failed", "failing", "models", 6, 11, 22), "Reel Kit: models failed (failing, curl 22)"],
      [answer("skipped", "busy"), "Reel Kit: - skipped (busy)"],
      [answer("skipped", "noKit"), "Reel Kit: - skipped (noKit)"],
      [answer("waiting", "notYet"), "Reel Kit: - waiting (notYet)"],
      [answer("failed", "refused"), "Reel Kit: - failed (refused)"],
      [answer("done", "", "kit", 1, 11), "Reel Kit: kit done"],
      [answer("fresh", "", "", 11, 11), "Reel Kit: - fresh"]
    ]) {
      const w = world({ reelKit: async () => got });
      try {
        await run(w);
        assert.deepEqual(w.out.told, [line]);
        assert.equal(readUpkeep(w.home).reelKit.reason, got.reason, line);
      } finally {
        w.cleanup();
      }
    }
  });

  it("a whole Reel Kit is not looked at again for a day, unless the build changed", async () => {
    let w = world();
    try {
      await run(w);
      assert.equal(w.calls.reelKit.length, 1);
      await run(w, { now: () => NOW + 23 * HOUR });
      assert.equal(w.calls.reelKit.length, 1);
      await run(w, { now: () => NOW + 25 * HOUR });
      assert.equal(w.calls.reelKit.length, 2);
    } finally {
      w.cleanup();
    }
    w = world();
    try {
      await run(w);
      writeSetUp(w.home, { ...INSTALLED, build: 6 });
      await run(w, { build: { ...INSTALLED, build: 6 }, now: () => NOW + HOUR });
      assert.equal(w.calls.reelKit.length, 2);
    } finally {
      w.cleanup();
    }
  });

  it("the chore takes the kit from kitInHand, always takes its scratch away, and never throws", async () => {
    const signal = new AbortController().signal;
    const DONE = { state: "done", stage: "kit", why: "", reason: "", done: 1, total: 11, code: null, credit: "" };
    const FAILED = { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" };
    /** A stand-in for reel-kit-install.js: kitInHand answers `hand`, quietStep answers as `step` does, and each call is written down. */
    const kit = (hand, step = async () => DONE) => {
      const seen = { hand: [], step: [], taken: [] };
      const module = {
        sharedKitZip: (root) => join(root, ".reel-kit", "reel-kit-9.9.9.zip"),
        kitInHand: (args) => (seen.hand.push(args), hand),
        quietStep: (args) => (seen.step.push(args), step(args)),
        takeAwayScratch: (home, drop) => seen.taken.push([home, drop])
      };
      return { seen, load: async () => module };
    };
    const programs = { node: "/A/node", npm: "/A/npm", curl: "/usr/bin/curl" };
    const chore = (k, more = {}) => reelKitChore({ home: "/h", root: "/R", tools: "/A", signal, load: k.load, programs, ...more });

    // No zip: skipped, its reason noKit (the switch is off), and no stage is asked for.
    let k = kit({ from: "none" });
    assert.deepEqual(await chore(k), { state: "skipped", stage: "", reason: "noKit", done: 0, total: 0, code: null, credit: "" });
    assert.deepEqual(k.seen.hand, [{ home: "/h", root: "/R" }]);
    assert.deepEqual([k.seen.step, k.seen.taken], [[], []]);
    // Still coming down in Dropbox: waiting, its reason notYet, once the chore has asked Dropbox for it (Decided 28), here in a home of
    // this test's own, through a stand-in read, so that nothing is written outside the test's temporary folder. Something at the zip's
    // name that will not do: failed, refused. Any other answer of kitInHand: failed, failing.
    const asked = mkdtempSync(join(tmpdir(), "brimm-upkeep-asked-"));
    try {
      const reads = [];
      k = kit({ from: "not-yet" });
      const more = { home: join(asked, "home"), readThrough: async (path) => reads.push(path), now: () => NOW, log: () => {} };
      assert.deepEqual(await chore(k, more), { state: "waiting", stage: "", reason: "notYet", done: 0, total: 0, code: null, credit: "" });
      assert.equal(k.seen.step.length, 0);
      assert.deepEqual(reads, [join("/R", ".reel-kit", "reel-kit-9.9.9.zip")]);
    } finally {
      rmSync(asked, { recursive: true, force: true });
    }
    k = kit({ from: "refused", why: "That zip couldn't be opened." });
    assert.deepEqual(await chore(k), { ...FAILED, reason: "refused" });
    assert.equal(k.seen.step.length, 0);
    k = kit({ from: "maybe" });
    assert.deepEqual(await chore(k), FAILED);
    assert.equal(k.seen.step.length, 0);

    // The shared zip unpacked, or the kit on this Mac: one stage, with the chore's signal, and the scratch taken away after. quietStep's
    // reason is passed on, and its `why` is not.
    const drop = { ok: true, kit: "/h/BRIMM Video Work/.toolchain/incoming/0a1b/skills/reel-kit", scratch: "/h/BRIMM Video Work/.toolchain/incoming/0a1b" };
    for (const from of ["shared", "here"]) {
      k = kit({ from, drop }, async () => ({ ...DONE, state: "failed", stage: "models", why: "A line.", reason: "failing", done: 6, code: 22 }));
      assert.deepEqual(await chore(k), { state: "failed", stage: "models", reason: "failing", done: 6, total: 11, code: 22, credit: "" }, from);
      assert.equal(k.seen.step.length, 1, from);
      const [args] = k.seen.step;
      assert.equal(args.home, "/h", from);
      assert.equal(args.drop, drop, from);
      assert.equal(args.programs, programs, from);
      assert.equal(args.signal, signal, from);
      // It holds no lock of its own: quietStep takes Reel Kit's install lock and the worker lock itself.
      assert.equal("lockHeld" in args, false, from);
      assert.deepEqual(k.seen.taken, [["/h", drop]], from);
    }
    // The final stage's answer: Reel Kit's credit line, from its check that ended READY, is passed on.
    const CREDIT = "Reel Kit is part of a made-up course.";
    k = kit({ from: "here", drop }, async () => ({ ...DONE, stage: "final", done: 10, credit: CREDIT }));
    assert.deepEqual(await chore(k), { state: "done", stage: "final", reason: "", done: 10, total: 11, code: null, credit: CREDIT });

    // A stage that throws is a failed one, and the scratch is taken away all the same; a module that cannot be loaded, or a look at
    // the kit that throws, is a failed one too.
    k = kit({ from: "shared", drop }, async () => {
      throw new Error("a fault");
    });
    assert.deepEqual(await chore(k), FAILED);
    assert.deepEqual(k.seen.taken, [["/h", drop]]);
    assert.deepEqual(await chore(k, { load: () => Promise.reject(new Error("Cannot find module")) }), FAILED);
    const throwing = {
      kitInHand: () => {
        throw new Error("a fault");
      },
      quietStep: async () => DONE,
      takeAwayScratch: () => {}
    };
    assert.deepEqual(await chore(k, { load: async () => throwing }), FAILED);

    // By default its programs are the app's: its node and npm, its ffmpeg and ffprobe as findPrograms finds them in the app's tools,
    // and macOS's own curl, sh, tar and ditto. quietStep has no curl of its own, so the chore always gives one.
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-tools-"));
    try {
      const tools = join(dir, "BRIMM Video Studio.app", "Contents", "Resources", "node", "bin");
      mkdirSync(tools, { recursive: true });
      for (const name of ["node", "npm", "ffmpeg", "ffprobe"]) writeFileSync(join(tools, name), "");
      k = kit({ from: "shared", drop });
      assert.deepEqual(await reelKitChore({ home: join(dir, "home"), root: "/R", tools, signal, load: k.load }), { state: "done", stage: "kit", reason: "", done: 1, total: 11, code: null, credit: "" });
      assert.deepEqual(k.seen.step[0].programs, {
        node: join(tools, "node"),
        npm: join(tools, "npm"),
        ffmpeg: join(tools, "ffmpeg"),
        ffprobe: join(tools, "ffprobe"),
        curl: "/usr/bin/curl",
        sh: "/bin/sh",
        tar: "/usr/bin/tar",
        unzip: "/usr/bin/ditto"
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("gives quietStep a hook that stops what a dead Reel Kit job left running, then takes away the answers dead runners left, as a chat's install does", async () => {
    const signal = new AbortController().signal;
    const drop = { ok: true, kit: "/h/BRIMM Video Work/.toolchain/incoming/0a1b/skills/reel-kit", scratch: "/h/BRIMM Video Work/.toolchain/incoming/0a1b" };
    const LINE = "A Reel Kit worker left running (process 4242) was stopped before the next one started.";
    const order = [];
    const logged = [];
    let loads = 0;
    // Stand-ins for what the hook calls of Reel Kit's worker: nothing real is stopped or taken away.
    const loadWorker = async () => {
      loads++;
      return {
        stopLeftOver: async (home, options) => {
          order.push(["stop", home, options]);
          options.log(LINE);
        },
        clearAnswers: (rkHome) => order.push(["clear", rkHome]),
        reelKitHome
      };
    };
    // A stand-in for reel-kit-install.js whose quietStep, once it holds its locks, calls the hook, then sets its stage up; or skips.
    const kit = (hand, { skip = false } = {}) => ({
      load: async () => ({
        sharedKitZip: (root) => join(root, ".reel-kit", "reel-kit-9.9.9.zip"),
        kitInHand: () => hand,
        quietStep: async (args) => {
          if (skip) return { state: "skipped", stage: "", why: "", reason: "busy", done: 0, total: 0, code: null, credit: "" };
          order.push(["locks"]);
          await args.afterLocks();
          order.push(["stage"]);
          return { state: "done", stage: "kit", why: "", reason: "", done: 1, total: 11, code: null, credit: "" };
        },
        takeAwayScratch: () => order.push(["scratch"])
      })
    });
    const chore = (k, more = {}) => reelKitChore({ home: "/h", root: "/R", tools: "/A", signal, load: k.load, loadWorker, programs: { curl: "/usr/bin/curl" }, log: (line) => logged.push(line), ...more });

    // No stage asked for, or a stage that skips: Reel Kit's worker is not even loaded, and nothing is stopped. The zip still coming down
    // is asked for in a home of this test's own, through a stand-in read, so that nothing is written outside the test's temporary folder.
    const asked = mkdtempSync(join(tmpdir(), "brimm-upkeep-asked-"));
    try {
      await chore(kit({ from: "none" }));
      await chore(kit({ from: "not-yet" }), { home: join(asked, "home"), readThrough: async () => {}, now: () => NOW, log: () => {} });
      await chore(kit({ from: "refused", why: "That zip couldn't be opened." }));
    } finally {
      rmSync(asked, { recursive: true, force: true });
    }
    await chore(kit({ from: "shared", drop }, { skip: true }));
    assert.equal(loads, 0);
    assert.deepEqual(order, [["scratch"]]);
    order.length = 0;

    assert.deepEqual(await chore(kit({ from: "shared", drop })), { state: "done", stage: "kit", reason: "", done: 1, total: 11, code: null, credit: "" });
    assert.equal(loads, 1);
    // Inside quietStep's locks and before its stage: what was left running stopped first, then the answers taken away.
    assert.deepEqual(order.map(([what]) => what), ["locks", "stop", "clear", "stage", "scratch"]);
    const [, home, options] = order[1];
    assert.equal(home, "/h");
    // What a chat's install (reel-kit-commands.js installNow) passes them: this Mac's own look at a live process and at its start, five
    // seconds' grace, a real wait, and a log, here upkeep's.
    assert.deepEqual(Object.keys(options).sort(), ["alive", "grace", "log", "startOf", "wait"]);
    assert.deepEqual([options.alive, options.startOf, options.grace], [isRunning, processStart, 5000]);
    const before = Date.now();
    await options.wait(40);
    assert.ok(Date.now() - before >= 30);
    assert.deepEqual(logged, [LINE]);
    assert.deepEqual(order[2], ["clear", reelKitHome("/h")]);
  });

  it("a stop that fails makes the hook fail, so that quietStep sets nothing up, and answers that can't be taken away are left to the next job, as a chat's install does", async () => {
    const drop = { ok: true, kit: "/h/BRIMM Video Work/.toolchain/incoming/0a1b/skills/reel-kit", scratch: "/h/BRIMM Video Work/.toolchain/incoming/0a1b" };
    const fault = Object.assign(new Error("a stop that failed"), { code: "EISDIR" });
    const caught = [];
    const cleared = [];
    // quietStep's stand-in calls the hook, as quietStep does once it holds its locks, and when it throws sets nothing up.
    const load = async () => ({
      kitInHand: () => ({ from: "shared", drop }),
      quietStep: async (args) => {
        try {
          await args.afterLocks();
        } catch (e) {
          caught.push(e);
          return { state: "failed", stage: "", why: "A line.", reason: "failing", done: 0, total: 0, code: null, credit: "" };
        }
        return { state: "done", stage: "kit", why: "", reason: "", done: 1, total: 11, code: null, credit: "" };
      },
      takeAwayScratch: () => {}
    });
    const worker = (stopLeftOver, clearAnswers = (rkHome) => cleared.push(rkHome)) => async () => ({ stopLeftOver, clearAnswers, reelKitHome });
    const chore = (loadWorker) => reelKitChore({ home: "/h", root: "/R", tools: "/A", load, loadWorker, programs: { curl: "/usr/bin/curl" }, log: () => {} });
    const FAILED = { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" };

    // A stop that rejects, or throws at once: the hook throws what it threw, and the answers are left as they are.
    assert.deepEqual(await chore(worker(async () => {
      throw fault;
    })), FAILED);
    assert.deepEqual(await chore(worker(() => {
      throw fault;
    })), FAILED);
    assert.deepEqual(caught, [fault, fault]);
    assert.deepEqual(cleared, []);
    // Reel Kit's worker that cannot be loaded: the hook throws, and nothing is stopped.
    caught.length = 0;
    assert.deepEqual(await chore(() => Promise.reject(new Error("Cannot find module"))), FAILED);
    assert.equal(caught.length, 1);
    // Answers that can't be taken away: left to the next job, and the stage goes on.
    caught.length = 0;
    assert.deepEqual(await chore(worker(async () => {}, () => {
      throw fault;
    })), { state: "done", stage: "kit", reason: "", done: 1, total: 11, code: null, credit: "" });
    assert.deepEqual(caught, []);
  });

  // The chore with stand-ins, for what upkeep's log says of a stop that failed: quietStep's stand-in calls the hook, as quietStep does
  // once it holds its locks, and when it throws sets nothing up; Reel Kit's worker's stand-ins stop and take away nothing real.
  const stopHarness = () => {
    const drop = { ok: true, kit: "/h/BRIMM Video Work/.toolchain/incoming/0a1b/skills/reel-kit", scratch: "/h/BRIMM Video Work/.toolchain/incoming/0a1b" };
    const caught = [];
    const logged = [];
    const load = async () => ({
      kitInHand: () => ({ from: "shared", drop }),
      quietStep: async (args) => {
        try {
          await args.afterLocks();
        } catch (e) {
          caught.push(e);
          return { state: "failed", stage: "", why: "A line.", reason: "failing", done: 0, total: 0, code: null, credit: "" };
        }
        return { state: "done", stage: "kit", why: "", reason: "", done: 1, total: 11, code: null, credit: "" };
      },
      takeAwayScratch: () => {}
    });
    return {
      caught,
      logged,
      worker: (stopLeftOver, clearAnswers = () => {}) => async () => ({ stopLeftOver, clearAnswers, reelKitHome }),
      throwing: (e) => async () => {
        throw e;
      },
      chore: (loadWorker, log = (line) => logged.push(line)) => reelKitChore({ home: "/h", root: "/R", tools: "/A", load, loadWorker, programs: { curl: "/usr/bin/curl" }, log }),
      afresh: () => {
        logged.length = 0;
        caught.length = 0;
      },
      FAILED: { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" },
      LINE: (code) => `Reel Kit: could not stop what a dead job left (${code})`
    };
  };

  it("a stop of what a dead Reel Kit job left that fails is said in upkeep's log in one line, by its code alone, never its message, a path or a process number, and thrown on", async () => {
    const { caught, logged, worker, throwing, chore, afresh, FAILED, LINE } = stopHarness();
    // A stop this Mac refused, its message naming a made-up path and process: one line, with its code alone, and the error thrown on,
    // so that the chore's answer is still failed, failing.
    const refused = { code: "EPERM", message: "kill EPERM: /Users/someone/Made Up Folder/render.py (process 4242)" };
    assert.deepEqual(await chore(worker(throwing(refused))), FAILED);
    assert.deepEqual(logged, [LINE("EPERM")]);
    assert.ok(!logged.join("\n").includes("/"));
    assert.ok(!logged.join("\n").includes("4242"));
    assert.deepEqual(caught, [refused]);
    // A stop that throws at once is said the same way.
    afresh();
    const busy = Object.assign(new Error("a stop that failed at /Made/Up/place"), { code: "EBUSY" });
    assert.deepEqual(await chore(worker(() => {
      throw busy;
    })), FAILED);
    assert.deepEqual([logged, caught], [[LINE("EBUSY")], [busy]]);
  });

  it("Reel Kit's worker that can't be loaded is said in upkeep's log in one line, by its code, and thrown on", async () => {
    const { caught, logged, chore, afresh, FAILED, LINE } = stopHarness();
    // By a load that rejects, or throws at once.
    const missing = () => Object.assign(new Error("Cannot find module '/Made/Up/reel-kit-worker.js'"), { code: "ERR_MODULE_NOT_FOUND" });
    const unloadable = [() => Promise.reject(missing()), () => {
      throw missing();
    }];
    for (const loadWorker of unloadable) {
      afresh();
      assert.deepEqual(await chore(loadWorker), FAILED);
      assert.deepEqual(logged, [LINE("ERR_MODULE_NOT_FOUND")]);
      assert.ok(!logged.join("\n").includes("/"));
      assert.deepEqual([caught.length, caught[0].code], [1, "ERR_MODULE_NOT_FOUND"]);
    }
  });

  it("upkeep's log names a failed stop's code only when it is capital letters, digits and underscores, 40 at most, and else says no code", async () => {
    const { caught, logged, worker, throwing, chore, afresh, FAILED, LINE } = stopHarness();
    // A code with any other character, longer than 40, empty, with no capital letter (digits alone could be a process number) or not
    // a string, and a throw with no code at all: "no code", and still the error thrown on.
    const others = ["eperm", "E-PERM", "E/PERM", "E PERM", "EPERM\n", "É", `E${"X".repeat(40)}`, "", "4242", "_123", 4242, ["EPERM"], null].map((code) => ({ code, message: "/Made/Up/path" }));
    for (const thrown of [...others, new Error("/Made/Up/path"), { message: "no code" }, "EPERM", null, undefined, 4242]) {
      afresh();
      assert.deepEqual(await chore(worker(throwing(thrown))), FAILED);
      assert.deepEqual(logged, [LINE("no code")], `${JSON.stringify(thrown?.code ?? thrown)}`);
      assert.deepEqual(caught, [thrown]);
    }
    // Such a code is said as it is.
    for (const code of ["E2BIG", "ERR_INVALID_ARG_TYPE", `E${"X".repeat(39)}`]) {
      afresh();
      assert.deepEqual(await chore(worker(throwing({ code, message: "/Made/Up" }))), FAILED);
      assert.deepEqual(logged, [LINE(code)], code);
    }
  });

  it("a stop that ends well says nothing more in upkeep's log, answers that can't be taken away stay ignored and say nothing, and a log that can't be written changes nothing of what is thrown on", async () => {
    const { caught, logged, worker, throwing, chore, afresh, FAILED } = stopHarness();
    const done = { state: "done", stage: "kit", reason: "", done: 1, total: 11, code: null, credit: "" };
    assert.deepEqual(await chore(worker(async () => {}, () => {
      throw Object.assign(new Error("/Made/Up"), { code: "EACCES" });
    })), done);
    assert.deepEqual([logged, caught], [[], []]);
    afresh();
    const refused = { code: "EPERM", message: "/Made/Up" };
    assert.deepEqual(await chore(worker(throwing(refused)), () => {
      throw new Error("a log that failed");
    }), FAILED);
    assert.deepEqual(caught, [refused]);
  });

  it("the run's own deps start the chore and keep it where the program's ending waits for it", async () => {
    const w = world();
    try {
      // The run's modules are stand-ins: the chore needs none of them.
      const chore = { stop: new AbortController(), running: null };
      const made = await runDeps({ home: w.home, checkout: w.deps.checkout, build: INSTALLED, now: () => NOW, env: {}, load: async () => [{}, {}, {}, {}], chore });
      const started = made.reelKit({ root: w.root });
      assert.equal(chore.running, started);
      // No shared zip in this BRIMM Video: the chore skips, and nothing is set up.
      assert.deepEqual(await started, { state: "skipped", stage: "", reason: "noKit", done: 0, total: 0, code: null, credit: "" });
    } finally {
      w.cleanup();
    }
  });

  it("the run's own deps give Reel Kit's chore the program's stop signal, which the program's ending aborts", async () => {
    const w = world();
    try {
      const chore = { stop: new AbortController(), running: null };
      const asked = [];
      const answer = Promise.resolve({ state: "done", stage: "kit", reason: "", done: 1, total: 11, code: null, credit: "" });
      const runChore = (args) => {
        asked.push(args);
        return answer;
      };
      const made = await runDeps({ home: w.home, checkout: w.deps.checkout, build: INSTALLED, now: () => NOW, env: {}, load: async () => [{}, {}, {}, {}], chore, runChore });
      assert.equal(made.reelKit({ root: w.root }), answer);
      assert.equal(chore.running, answer);
      // The chore is asked once, in this home and BRIMM Video, with the app's own tools and the very signal letGoOnSignals aborts.
      const tools = join(resolve(w.deps.checkout, "..", "..", ".."), "Contents", "Resources", "node", "bin");
      assert.equal(asked.length, 1);
      assert.equal(asked[0].signal, chore.stop.signal);
      assert.deepEqual(Object.keys(asked[0]).sort(), ["goOn", "home", "onStage", "root", "signal", "tools"]);
      assert.deepEqual([asked[0].home, asked[0].root, asked[0].tools], [w.home, w.root, tools]);
      // Back to back: the run's onStage is passed on as given, and its say whether to go on is the run's own (reelKitGoOn), which
      // says no once the program has been told to stop.
      const onStage = () => {};
      made.reelKit({ root: w.root, onStage });
      assert.equal(asked[1].onStage, onStage);
      assert.equal(typeof asked[1].goOn, "function");
      chore.stop.abort();
      assert.equal(asked[1].goOn(), false);
    } finally {
      w.cleanup();
    }
  });

  it("a signal stops Reel Kit's chore and waits for it, ten seconds at most, before it lets the lock go and ends", async () => {
    assert.equal(CHORE_END_MS, 10000);
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-chore-end-"));
    const home = join(dir, "home");
    /** letGoOnSignals with recorders in place of process.on and process.exit: { handlers, exits }. */
    const install = (chore, waitMs = 200) => {
      const handlers = {};
      const exits = [];
      letGoOnSignals({ home, chore, on: (signal, f) => (handlers[signal] = f), exit: (code) => exits.push(code), waitMs });
      return { handlers, exits };
    };
    /** Waits until `test()` holds, five seconds at most. */
    const until = async (test) => {
      const end = Date.now() + 5000;
      while (!test()) {
        assert.ok(Date.now() < end, "waited five seconds");
        await new Promise((next) => setTimeout(next, 5));
      }
    };
    try {
      // The chore stops a moment after it is told to, as quietStep lets its locks go: the one-run lock is let go, and the program
      // ends, only once it has.
      assert.deepEqual(takeRunLock({ home }), { taken: true });
      let settle;
      const chore = { stop: new AbortController(), running: new Promise((done) => (settle = done)) };
      const one = install(chore);
      assert.deepEqual(Object.keys(one.handlers).sort(), ["SIGHUP", "SIGINT", "SIGTERM"]);
      one.handlers.SIGTERM();
      assert.equal(chore.stop.signal.aborted, true);
      await new Promise((next) => setTimeout(next, 50));
      assert.deepEqual(one.exits, []);
      assert.equal(existsSync(runLockFile(home)), true);
      settle({ state: "waiting", stage: "models", done: 6, total: 11, code: null });
      await until(() => one.exits.length > 0);
      assert.deepEqual(one.exits, [143]);
      assert.equal(existsSync(runLockFile(home)), false);

      // A chore that never ends is waited for `waitMs` at most (CHORE_END_MS in the program), and SIGHUP ends with 129.
      assert.deepEqual(takeRunLock({ home }), { taken: true });
      const stuck = { stop: new AbortController(), running: new Promise(() => {}) };
      const two = install(stuck);
      const began = Date.now();
      two.handlers.SIGHUP();
      assert.equal(stuck.stop.signal.aborted, true);
      await new Promise((next) => setTimeout(next, 50));
      assert.deepEqual(two.exits, []);
      await until(() => two.exits.length > 0);
      assert.ok(Date.now() - began >= 150, `${Date.now() - began} ms`);
      assert.deepEqual(two.exits, [129]);
      assert.equal(existsSync(runLockFile(home)), false);

      // A chore that fails is waited for as one that ends.
      assert.deepEqual(takeRunLock({ home }), { taken: true });
      let fail;
      const failing = { stop: new AbortController(), running: new Promise((done, failed) => (fail = failed)) };
      const three = install(failing);
      three.handlers.SIGTERM();
      fail(new Error("a fault"));
      await until(() => three.exits.length > 0);
      assert.deepEqual(three.exits, [143]);
      assert.equal(existsSync(runLockFile(home)), false);

      // No chore, or one that has not started: it ends at once, as before.
      for (const none of [null, { stop: new AbortController(), running: null }]) {
        assert.deepEqual(takeRunLock({ home }), { taken: true });
        const four = install(none);
        four.handlers.SIGTERM();
        assert.deepEqual(four.exits, [143]);
        assert.equal(existsSync(runLockFile(home)), false);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Reel Kit's chore asks Dropbox for the kit's zip, at most once a day (Decided 28)", () => {
  const DAY = 86400000;
  const DONE = { state: "done", stage: "kit", why: "", reason: "", done: 1, total: 11, code: null, credit: "" };
  const NOT_YET = { state: "waiting", stage: "", reason: "notYet", done: 0, total: 0, code: null, credit: "" };
  const WHOLE_LINE = "Reel Kit: asked Dropbox for the kit's zip (whole)";
  const NOT_YET_LINE = "Reel Kit: asked Dropbox for the kit's zip (not yet)";

  /** A made-up Mac with a home of its own, and stand-ins for reel-kit-install.js (kitInHand answers not-yet until `w.whole`, or
      `w.from` when given), for the read-through (`w.read(path, options)`, which resolves by default) and for the note's clock (`w.now`).
      Nothing real is read, spawned or reached. */
  function askWorld() {
    const dir = mkdtempSync(join(tmpdir(), "brimm-upkeep-ask-"));
    const home = join(dir, "home");
    const root = join(dir, "BRIMM Video");
    const zip = join(root, ".reel-kit", "reel-kit-9.9.9.zip");
    const drop = { ok: true, kit: join(dir, "scratch", "skills", "reel-kit"), scratch: join(dir, "scratch") };
    const w = { dir, home, root, zip, drop, whole: false, from: null, now: NOW, steps: [], reads: [], logged: [], order: [], read: async () => {} };
    const module = {
      sharedKitZip: (r) => join(r, ".reel-kit", "reel-kit-9.9.9.zip"),
      kitInHand: () => {
        w.order.push("hand");
        return w.from ?? (w.whole ? { from: "shared", drop } : { from: "not-yet" });
      },
      quietStep: async (args) => {
        w.order.push("step");
        w.steps.push(args);
        return DONE;
      },
      takeAwayScratch: () => {}
    };
    w.chore = (more = {}) =>
      reelKitChore({
        home,
        root,
        tools: "/A",
        signal: new AbortController().signal,
        load: async () => module,
        programs: { curl: "/usr/bin/curl" },
        log: (line) => w.logged.push(line),
        now: () => w.now,
        readThrough: async (path, options) => {
          w.order.push(["read", existsSync(reelKitAskedFile(home)) ? readFileSync(reelKitAskedFile(home), "utf8") : null]);
          w.reads.push({ path, options });
          return w.read(path, options);
        },
        ...more
      });
    w.cleanup = () => rmSync(dir, { recursive: true, force: true });
    return w;
  }

  it("names its note in Studio's support folder, beside the settings and the other notes, and holds the read to a stage's time", () => {
    assert.equal(reelKitAskedFile("/Users/s"), join("/Users/s", "Library", "Application Support", "BRIMM Video", "reel-kit-asked.json"));
    // The read is held to a stage's own time at most (quietStep's QUIET_STEP_MS).
    assert.ok(REEL_KIT_ASK_MS > 0 && REEL_KIT_ASK_MS <= QUIET_STEP_MS, `${REEL_KIT_ASK_MS}`);
    // upkeep.js reaches dropbox.js's readThrough by readThroughOf, which a test can stand in for, not by an import of its own (dropbox.js
    // is loaded anyway, through settings.js, so this keeps no load time down).
    assert.doesNotMatch(readFileSync(join(TOOL, "upkeep.js"), "utf8"), /^import [^\n]* from "\.\/dropbox\.js";$/m);
  });

  it("not whole and never asked: writes the note first, asks once for the zip, and goes on to the stage in the same run once it is whole", async () => {
    const w = askWorld();
    try {
      w.read = async () => {
        w.whole = true;
      };
      assert.deepEqual(await w.chore(), { state: "done", stage: "kit", reason: "", done: 1, total: 11, code: null, credit: "" });
      assert.equal(w.reads.length, 1);
      assert.equal(w.reads[0].path, w.zip);
      // Its default quiet limit: the chore gives only the spawn that ties the reader to it.
      assert.deepEqual(Object.keys(w.reads[0].options), ["spawn"]);
      // The note was there, whole, with this run's time, before the read was asked for.
      assert.deepEqual(w.order, ["hand", ["read", `${JSON.stringify({ at: new Date(NOW).toISOString() })}\n`], "hand", "step"]);
      assert.equal(w.steps.length, 1);
      assert.equal(w.steps[0].drop, w.drop);
      assert.deepEqual(w.logged, [WHOLE_LINE]);
    } finally {
      w.cleanup();
    }
  });

  it("the read resolves but the zip is still not whole: waiting, notYet, and no stage", async () => {
    const w = askWorld();
    try {
      assert.deepEqual(await w.chore(), NOT_YET);
      assert.equal(w.reads.length, 1);
      assert.deepEqual([w.steps, w.logged], [[], [NOT_YET_LINE]]);
    } finally {
      w.cleanup();
    }
  });

  it("a read that rejects answers waiting with notYet, says (not yet) with no path, and keeps the note", async () => {
    const w = askWorld();
    try {
      w.read = async () => {
        throw new Error("Dropbox sent nothing of /Users/someone/BRIMM Video/.reel-kit/reel-kit-9.9.9.zip");
      };
      assert.deepEqual(await w.chore(), NOT_YET);
      assert.deepEqual(w.logged, [NOT_YET_LINE]);
      assert.doesNotMatch(w.logged[0], /\//);
      assert.equal(w.steps.length, 0);
      assert.equal(JSON.parse(readFileSync(reelKitAskedFile(w.home), "utf8")).at, new Date(NOW).toISOString());
    } finally {
      w.cleanup();
    }
  });

  it("asks at most once a day: not again less than a day after, again a day or more after, or once the clock went back by more than a day", async () => {
    const w = askWorld();
    try {
      assert.deepEqual(await w.chore(), NOT_YET);
      assert.equal(w.reads.length, 1);
      for (const later of [0, 1, HOUR, DAY - 1]) {
        w.now = NOW + later;
        assert.deepEqual(await w.chore(), NOT_YET, `${later}`);
        assert.equal(w.reads.length, 1, `${later}`);
      }
      // A clock gone back by a day or less still holds it.
      w.now = NOW - DAY;
      assert.deepEqual(await w.chore(), NOT_YET);
      assert.equal(w.reads.length, 1);
      // A day after: asked again, and the note says the new time.
      w.now = NOW + DAY;
      assert.deepEqual(await w.chore(), NOT_YET);
      assert.equal(w.reads.length, 2);
      assert.equal(JSON.parse(readFileSync(reelKitAskedFile(w.home), "utf8")).at, new Date(NOW + DAY).toISOString());
      // The clock gone back by more than a day from the note: old, so asked again.
      w.now = NOW - 1;
      assert.deepEqual(await w.chore(), NOT_YET);
      assert.equal(w.reads.length, 3);
      assert.deepEqual(w.logged, [NOT_YET_LINE, NOT_YET_LINE, NOT_YET_LINE]);
    } finally {
      w.cleanup();
    }
  });

  it("a note that can't be read is judged by its file's own time", async () => {
    const w = askWorld();
    try {
      const file = reelKitAskedFile(w.home);
      mkdirSync(dirname(file), { recursive: true });
      for (const text of ["", "{not json", JSON.stringify({ at: "not a time" }), JSON.stringify({ when: 1 })]) {
        // Written an hour ago by its file's time: not asked.
        writeFileSync(file, text);
        utimesSync(file, (NOW - HOUR) / 1000, (NOW - HOUR) / 1000);
        const before = w.reads.length;
        assert.deepEqual(await w.chore(), NOT_YET, text);
        assert.equal(w.reads.length, before, text);
        // A day and an hour ago: asked, and the note written whole again.
        writeFileSync(file, text);
        utimesSync(file, (NOW - DAY - HOUR) / 1000, (NOW - DAY - HOUR) / 1000);
        assert.deepEqual(await w.chore(), NOT_YET, text);
        assert.equal(w.reads.length, before + 1, text);
        assert.equal(JSON.parse(readFileSync(file, "utf8")).at, new Date(NOW).toISOString(), text);
      }
    } finally {
      w.cleanup();
    }
  });

  it("ties the reader to the chore's signal, with a limit no longer than a stage's, so that upkeep's ending stops it, and then answers waiting with notYet", async () => {
    const w = askWorld();
    try {
      const stop = new AbortController();
      const spawned = [];
      const spawn = (program, args, options) => {
        spawned.push({ program, args, options });
        return { kill: () => {} };
      };
      w.read = (path, options) =>
        new Promise((done, fail) => {
          options.spawn("/A/brimm-read-through", [path], { stdio: ["ignore", "pipe", "pipe"] });
          stop.signal.addEventListener("abort", () => fail(Object.assign(new Error("The operation was aborted"), { code: "ABORT_ERR" })));
          setTimeout(() => stop.abort(), 5);
        });
      assert.deepEqual(await w.chore({ signal: stop.signal, spawn }), NOT_YET);
      assert.equal(spawned.length, 1);
      const [{ program, args, options }] = spawned;
      assert.deepEqual([program, args], ["/A/brimm-read-through", [w.zip]]);
      assert.equal(options.signal, stop.signal);
      assert.deepEqual(options.stdio, ["ignore", "pipe", "pipe"]);
      assert.equal(options.timeout, REEL_KIT_ASK_MS);
      assert.equal(options.killSignal, "SIGKILL");
      assert.deepEqual([w.steps, w.logged], [[], [NOT_YET_LINE]]);
    } finally {
      w.cleanup();
    }
  });

  it("never asks, and writes no note, with no zip, a refused zip, or the kit already here", async () => {
    const w = askWorld();
    try {
      for (const from of [{ from: "none" }, { from: "refused", why: "That zip couldn't be opened." }, { from: "here", drop: w.drop }]) {
        w.from = from;
        await w.chore();
      }
      assert.deepEqual(w.reads, []);
      assert.equal(existsSync(reelKitAskedFile(w.home)), false);
      assert.deepEqual(w.logged, []);
    } finally {
      w.cleanup();
    }
  });
});

describe("Reel Kit set up back to back: each stage is written as it comes", () => {
  it("each stage the chore hands on is written to upkeep's record and log as it comes", async () => {
    const stage = (name, done) => ({ state: "done", stage: name, reason: "", done, total: 11, code: null, credit: "" });
    const seenMidway = [];
    const w = world({
      reelKit: async ({ onStage }) => {
        onStage(stage("kit", 1));
        seenMidway.push(readUpkeep(w.home).reelKit);
        onStage(stage("python", 2));
        seenMidway.push(readUpkeep(w.home).reelKit);
        return stage("venv", 3);
      }
    });
    try {
      assert.equal((await run(w)).line.next, "none");
      assert.deepEqual(
        seenMidway.map((r) => [r?.stage, r?.state, r?.done, r?.total, r?.build]),
        [
          ["kit", "done", 1, 11, 5],
          ["python", "done", 2, 11, 5]
        ]
      );
      const after = readUpkeep(w.home).reelKit;
      assert.deepEqual([after.stage, after.state, after.done, after.total, after.failures], ["venv", "done", 3, 11, 0]);
      assert.deepEqual(w.out.told, ["Reel Kit: kit done", "Reel Kit: python done", "Reel Kit: venv done"]);
    } finally {
      w.cleanup();
    }
  });
});

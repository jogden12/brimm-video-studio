// Upkeep's run (Phase 3 Task 7): `node upkeep.js` with no words decides, in one line, what the Swift half does next. The note's rule
// after a swap, the finish of an update the app has yet to finish, the day's Studio Check and the choice to update. Each test has a
// home of its own, and every dep that would reach this Mac (the lock's holder, idle and quiet, the engine, Studio Check, the feed) is
// a recorder with a default. Runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CHAT_RECENT, UPDATING, markUpdating, updatingFile, updatingWhy } from "../busy.js";
import { updateCheck } from "../health.js";
import { writeLastRun } from "../health-status.js";
import { kindOf } from "../setup/checks.js";
import { writeSetUp } from "../set-up.js";
import { writeSettings } from "../settings.js";
import { readUpkeep, upkeepNoteFile, writeUpkeep } from "../upkeep-record.js";
import { engineEnv, engineFinish, finishWith, runDeps, upkeepMain } from "../upkeep.js";

const NOW = Date.parse("2026-12-05T14:00:00.000Z");
const INSTALLED = { mode: "installed", version: "1.0.0", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "", broken: false };
const BUSY = "An import is at work: it holds its lock (process 4242).";
const HOUR = 3600000;

/** A made-up installed Mac. `over` may give `settings` (fields put over the defaults), `setUp` (the build set-up.json is written
    for, or null for none; 5 when not given) and any of the deps. Gives { home, dir, deps, calls, log, said, errors, kicks, cleanup }. */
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
  const calls = { kind: 0, holder: 0, idle: 0, quiet: 0, finish: 0, check: 0, status: 0, look: [], takeLock: 0, releaseLock: 0 };
  const out = { said: [], errors: [], kicks: 0 };
  const recorded = (name, answer) => (...args) => {
    log.push(name);
    if (name === "look") calls.look.push(args[0]);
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
    look: recorded("look", over.look ?? (async () => ({ state: "newest", have: "1.0.0" })))
  };
  return { home, dir, deps, calls, log, ...out, out, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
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
      assert.deepEqual(readUpkeep(w.home), { version: 1, finish: null, outcome: null, looked: null });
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

  it("Studio Check runs when none was written today, the build changed, or a check was skipped as busy, under the lock", async () => {
    const today = { written: "2026-12-05T09", app: { version: "1.0.0", build: 5, commit: "0123456" }, checks: { copy: "ok", pipeline: "ok", update: "ok" } };
    const cases = [
      { status: null, due: true },
      { status: today, due: false },
      { status: { ...today, written: "2026-12-04T23" }, due: true },
      { status: { ...today, app: { ...today.app, build: 4 } }, due: true },
      { status: { ...today, checks: { ...today.checks, pipeline: "skipped:busy" } }, due: true },
      { status: { ...today, checks: { ...today.checks, pipeline: "skipped:no-root" } }, due: false },
      { status: { ...today, checks: { ...today.checks, pipeline: "skipped:no-folder" } }, due: false },
      { status: { app: today.app, checks: today.checks }, due: true },
      { status: { written: today.written, checks: today.checks }, due: true }
    ];
    for (const { status, due } of cases) {
      const w = world({ status: () => status });
      try {
        assert.equal((await run(w)).line.next, "none");
        const label = JSON.stringify(status);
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
      assert.deepEqual(readUpkeep(w.home), { version: 1, finish: null, outcome: null, looked: null });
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
});

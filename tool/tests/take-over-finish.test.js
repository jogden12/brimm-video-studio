// take-over.js's swap (design 8, Phase 5): once the Swift half has waited for the other copies to quit, the Mac judged again, the
// build at the target settled, the new copy put in place of the old one and checked before any rename, the older copies in the two
// Applications folders put in the Trash, the updates setting written, and the finish run with the copy now in Applications on a Mac
// set up from the app, or the new copy's window opened on any other, each with its sentence in the result file. Every place is a
// made-up folder: a home with its settings and Studio's install folder, a made-up /Applications holding the old copy, and the
// running copy in a run folder of the install folder, as get-studio.sh leaves it, with the one-run lock in the holder's name and the
// update marker live, as begin leaves them. Every program is a stand-in: plutil reads a JSON Info.plist, codesign and launchctl
// answer as a test says, and /usr/bin/trash renames its copy into the made-up home's Trash. The copy is node's own, the finish and
// the window's opening are recorders, the clock is a number each sleep adds to, and nothing looks at this Mac's own home,
// /Applications or launchd. It runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { UPDATING_HOLD_MS, markUpdating, updatingFile, updatingWhy } from "../busy.js";
import { runLockFile } from "../run-lock.js";
import { setUpFile } from "../set-up.js";
import { readSettings, settingsFile, updatesOf, writeSettings } from "../settings.js";
import { APP_FILE, BUNDLE_ID, TRASH_STAGE, installRoot, resultFile } from "../take-over-copies.js";
import { NEW_NAME, OLD_NAME, oldAside } from "../take-over-swap.js";
import { COPY_CHILD_MS, COPY_TIMED_OUT, MARK_EVERY_MS, SETTLE_MS, TAKE_OVER_EVERY_MS, TAKE_OVER_LIMIT_MS, TAKE_OVER_SAY as SAY, UPKEEP_LABEL, dittoCopy, finishAt, finishOf, holdSignals, takeOverMain } from "../take-over.js";
import { removeNote, upkeepNoteFile, writeNote } from "../upkeep-record.js";

/** The made-up clock's start. */
const NOW = Date.parse("2026-12-02T15:00:00.000Z");

/** When the half hour begin started is up. */
const UNTIL = NOW + TAKE_OVER_LIMIT_MS;

/** The swap's words, as the Swift half gives them once every other copy has quit. */
const SWAP = ["swap", "--holder", "4242", "--quit", "done", "--until", String(UNTIL)];

/** The same, for a Mac whose line asks for early releases. */
const EARLY = [...SWAP, "--updates", "early"];

/** A made-up team's Developer ID requirement, as codesign -d -r- prints it of a copy in Applications. */
const REQUIREMENT = 'anchor apple generic and identifier "com.thebrimm.video-studio" and (certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ and certificate leaf[subject.OU] = TEAMTEST01)';

/** The usage line. */
const USAGE = "Say: node take-over.js may --holder <pid> [--updates early], node take-over.js begin --holder <pid> [--updates early], or node take-over.js swap --holder <pid> --quit done|open --until <ms> [--updates early]";

/** What buildOf gives of the running copy: build 5. */
const BUILD = { mode: "installed", version: "1.0.5", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.com/appcast.xml", channel: "stable", support: "", broken: false };

/** What launchctl print says of upkeep's job while it runs. */
const RUNNING = `gui/501/${UPKEEP_LABEL} = {\n\tactive count = 1\n\tstate = running\n\tpid = 777\n}\n`;

/** What idleWhy says while Reel Kit's chore sets Reel Kit up. */
const CHORE = "Reel Kit is being set up (process 777).";

/** The words of the home's own Applications folder. */
const OWN = "your own Applications folder";

/** The one line the swap prints, at its end. */
const ENDED = ['{"next":"end"}'];

/** An error with `code`, as fs throws one. */
const failing = (code) => Object.assign(new Error(code), { code });

/** A file call's key in a world's fail table: its name, then the last part of each path it is given, joined by arrows, as
    "rename BRIMM Video Studio.app → .BRIMM Video Studio.app.old". */
const keyOf = (name, ...paths) => `${name} ${paths.map((path) => basename(path)).join(" → ")}`;

/** Node's own file calls, in the shape the swap and the mend take them. `exists` looks at a link itself, as lstat does, and `folder`
    says whether a folder is there itself, and not a link to one. */
const NODE_FS = {
  exists: (path) => {
    try {
      lstatSync(path);
      return true;
    } catch {
      return false;
    }
  },
  folder: (path) => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  },
  mkdir: mkdirSync,
  rename: renameSync,
  rm: rmSync,
  rmdir: rmdirSync,
  list: readdirSync
};

/** The text of a copy's Info.plist that names Studio and `build`. */
const plistOf = (build) => JSON.stringify({ CFBundleIdentifier: BUNDLE_ID, CFBundleVersion: String(build) });

/** The build the Info.plist of the copy at `app` says. */
const buildIn = (app) => JSON.parse(readFileSync(join(app, "Contents", "Info.plist"), "utf8")).CFBundleVersion;

/** The update marker's file time, or null when it is not there. */
const markedAt = (w) => (existsSync(updatingFile(w.home)) ? statSync(updatingFile(w.home)).mtimeMs : null);

/**
 * A made-up Mac in a folder of its own, removed by `done`, as begin leaves it for the swap: `home`, whose settings (machine "Studio
 * Test", a made-up BRIMM Video folder) name the old copy's checkout, so that kindOf says installed and the copy in use is the old
 * one; `apps`, the made-up /Applications, holding that old copy, build 4, at `old`; the running copy, build 5, in `runFolder`, the
 * install folder's `5-4242-1`, which each `go` makes when it is not there (the swap removes it after its END, as the real one does);
 * the one-run lock naming the holder, 4242; and the update marker, written at NOW. `made(dir, name, info)` puts a copy at
 * `<dir>/<name>` whose Info.plist is JSON naming `info.id` (Studio's unless said) and `info.build` (4 unless said); `name(app)` has
 * the settings name the copy at `app`.
 * `run` records every call in `calls` and stands in for launchctl print of upkeep's job (113, unless `jobRuns(w)` says it runs),
 * codesign -d -r- (`designated`), codesign --verify (status `verify`; each in `verified`, with what the copy's folder held then and
 * the build at its APP_FILE), plutil (the Info.plist's JSON, or 1 when it is not JSON) and /usr/bin/trash, which renames its copy
 * into the home's Trash under the first of its own name, "<stem> 2.app" and so on that is free there and answers 0, or, with
 * `trashWorks` false, moves nothing and answers 1. `copy` copies a whole folder with node's own cpSync. copy, codesign and
 * /usr/bin/trash are the slow stand-ins: at each call each notes in `ages` how long before the clock the marker was last written,
 * then adds `slow` (0 unless said) to the clock.
 * `log` holds, in order, each run call, sleep, idle answer and copy and, when `record` is set, each of the swap's file calls, through
 * `fs`: node's own, but a call whose key (keyOf) is in `fail` throws an error with that code instead. With `record`, `listed` holds
 * each folder the look for copies listed. `lstat`, when a test sets it, is the take-over's own.
 * `finish` records { given: { app }, lock } in `finished`, the lock being whether run.lock was there at the call, and answers
 * `finishAnswer` (called with the world and what the swap gave the finish, its `onEvent` among it, when it is a function); `open`
 * records { path, lock, marked } in `opened` and answers `openAnswer`. The clock is `t`; each sleep adds to it, calls
 * `onSleep(w, ms)`, and fails a wait that goes on past an hour. `every(ms, f)` stands in for the take-over's timer: it notes a ticker
 * in `tickers`, due `ms` after the clock, and gives the function that stops it; `pass(ms)` moves the clock on by `ms`, calling each
 * live ticker at each time it is due, in order, as the real timer would. `idle(w)` and `alive(pid, w)` are the idle check and the
 * lock's life check; `kicks` counts kick. `go(argv)` runs takeOverMain and gives { code, said, errors, lines, ran, calls }: what it
 * printed, what it said as an error, the result file's lines ([] with none), and the run calls of that go, as [program, ...args] and
 * as { program, args, options }.
 */
function world(over = {}) {
  const root = mkdtempSync(join(tmpdir(), "take-over-finish-"));
  const w = {
    root,
    home: join(root, "home"),
    apps: join(root, "Applications"),
    t: NOW,
    calls: [],
    log: [],
    ages: [],
    verified: [],
    finished: [],
    opened: [],
    listed: [],
    tickers: [],
    kicks: 0,
    build: BUILD,
    designated: `designated => ${REQUIREMENT}`,
    verify: 0,
    slow: 0,
    trashWorks: true,
    finishAnswer: { outcome: "updated" },
    openAnswer: true,
    fail: new Map(),
    record: false,
    lstat: undefined,
    jobRuns: () => false,
    idle: () => "",
    alive: () => true,
    onSleep: () => {},
    ...over
  };
  mkdirSync(join(w.home, "Applications"), { recursive: true });
  mkdirSync(w.apps);
  mkdirSync(join(root, "BRIMM Video"));
  w.made = (dir, name, info = {}) => {
    const app = join(dir, name);
    mkdirSync(join(app, "Contents", "Resources", "Studio"), { recursive: true });
    writeFileSync(join(app, "Contents", "Info.plist"), JSON.stringify({ CFBundleIdentifier: info.id ?? BUNDLE_ID, CFBundleVersion: String(info.build ?? 4) }));
    return app;
  };
  w.studioIn = (app) => join(app, "Contents", "Resources", "Studio");
  w.name = (app) => writeSettings(w.home, { checkout: w.studioIn(app) });
  w.old = w.made(w.apps, APP_FILE, { build: 4 });
  writeSettings(w.home, { machine: "Studio Test", root: join(root, "BRIMM Video"), checkout: w.studioIn(w.old) });
  w.runFolder = join(installRoot(w.home), "5-4242-1");
  w.ownApp = join(w.runFolder, APP_FILE);
  w.checkout = w.studioIn(w.ownApp);
  // As begin leaves the Mac: the one-run lock in the holder's name, and the update marker live.
  mkdirSync(dirname(runLockFile(w.home)), { recursive: true });
  writeFileSync(runLockFile(w.home), "4242\n");
  assert.ok(markUpdating({ home: w.home, now: NOW }));
  const slowly = (what) => {
    w.ages.push({ what, age: w.t - markedAt(w) });
    w.t += w.slow;
  };
  w.run = (program, args, options) => {
    w.calls.push({ program, args, options });
    w.log.push({ kind: "run", line: [program, ...args], at: w.t });
    if (program === "/bin/launchctl" && args[0] === "print") {
      return w.jobRuns(w) ? { status: 0, stdout: RUNNING, stderr: "" } : { status: 113, stdout: "", stderr: `Could not find service "${UPKEEP_LABEL}" in domain for user gui: 501\n` };
    }
    if (program === "/usr/bin/codesign" && args[0] === "-d") {
      slowly("codesign -d");
      if (w.designated === null) return { status: 1, stdout: "", stderr: "code object is not signed at all\n" };
      return { status: 0, stdout: `${w.designated}\n`, stderr: `Executable=${join(args.at(-1), "Contents", "MacOS", "BRIMM Video Studio")}\n` };
    }
    if (program === "/usr/bin/codesign" && args[0] === "--verify") {
      slowly("codesign --verify");
      const app = join(dirname(args.at(-1)), APP_FILE);
      w.verified.push({ args, held: readdirSync(dirname(args.at(-1))).sort(), build: existsSync(app) ? buildIn(app) : null });
      return { status: w.verify };
    }
    if (program === "/usr/bin/plutil") {
      try {
        const text = readFileSync(args.at(-1), "utf8");
        JSON.parse(text);
        return { status: 0, stdout: text, stderr: "" };
      } catch {
        return { status: 1, stdout: "", stderr: "" };
      }
    }
    if (program === "/usr/bin/trash") {
      slowly("trash");
      if (!w.trashWorks) return { status: 1 };
      const trash = join(w.home, ".Trash");
      mkdirSync(trash, { recursive: true });
      const name = basename(args.at(-1));
      let free = name;
      for (let n = 2; existsSync(join(trash, free)); n++) free = `${name.replace(/\.app$/, "")} ${n}.app`;
      renameSync(args.at(-1), join(trash, free));
      return { status: 0 };
    }
    return { status: 1, stdout: "", stderr: "" };
  };
  w.copy = (from, to) => {
    w.log.push({ kind: "copy", from, to, at: w.t });
    slowly("copy");
    cpSync(from, to, { recursive: true });
    return true;
  };
  w.fs = {};
  for (const [name, real] of Object.entries(NODE_FS)) {
    w.fs[name] = (...args) => {
      const paths = args.filter((arg) => typeof arg === "string");
      w.log.push({ kind: "fs", name, paths, at: w.t });
      const code = w.fail.get(keyOf(name, ...paths));
      if (code) throw failing(code);
      return real(...args);
    };
  }
  w.list = (dir) => {
    w.listed.push(dir);
    return readdirSync(dir);
  };
  w.every = (ms, f) => {
    const ticker = { ms, f, due: w.t + ms, live: true };
    w.tickers.push(ticker);
    return () => {
      ticker.live = false;
    };
  };
  w.pass = (ms) => {
    const end = w.t + ms;
    for (;;) {
      const next = w.tickers.filter((ticker) => ticker.live && ticker.due <= end).sort((a, b) => a.due - b.due)[0];
      if (!next) break;
      w.t = next.due;
      next.due += next.ms;
      next.f();
    }
    w.t = end;
  };
  w.go = async (argv) => {
    if (!existsSync(w.ownApp)) w.made(w.runFolder, APP_FILE, { build: 5 });
    const from = w.calls.length;
    const said = [];
    const errors = [];
    const code = await takeOverMain(argv, {
      home: w.home,
      checkout: w.checkout,
      build: w.build,
      applications: w.apps,
      uid: 501,
      now: () => w.t,
      sleep: async (ms) => {
        w.log.push({ kind: "sleep", ms, at: w.t });
        w.t += ms;
        if (w.t > NOW + 2 * TAKE_OVER_LIMIT_MS) throw new Error("The wait went on past an hour.");
        w.onSleep(w, ms);
      },
      run: w.run,
      idle: () => {
        const why = w.idle(w);
        w.log.push({ kind: "idle", why, at: w.t });
        return why;
      },
      alive: (pid) => w.alive(pid, w),
      writable: () => true,
      kick: () => {
        w.kicks += 1;
      },
      copy: (from, to) => w.copy(from, to),
      finish: async (given) => {
        w.finished.push({ given: { app: given.app }, lock: existsSync(runLockFile(w.home)) });
        return typeof w.finishAnswer === "function" ? w.finishAnswer(w, given) : w.finishAnswer;
      },
      every: (ms, f) => w.every(ms, f),
      open: (path) => {
        w.opened.push({ path, lock: existsSync(runLockFile(w.home)), marked: existsSync(updatingFile(w.home)) });
        return w.openAnswer;
      },
      ...(w.record ? { fs: w.fs, list: w.list } : {}),
      ...(w.hold ? { hold: w.hold } : {}),
      ...(w.lstat ? { lstat: w.lstat } : {}),
      say: (line) => said.push(line),
      sayError: (line) => errors.push(line)
    });
    const file = resultFile(w.home);
    const text = existsSync(file) && statSync(file).isFile() ? readFileSync(file, "utf8") : "";
    assert.ok(text === "" || text.endsWith("\n"), `the result file ends with a line feed: ${JSON.stringify(text)}`);
    const calls = w.calls.slice(from);
    return { code, said, errors, lines: text.split("\n").slice(0, -1), ran: calls.map(({ program, args }) => [program, ...args]), calls };
  };
  w.done = () => rmSync(root, { recursive: true, force: true });
  return w;
}

/** Runs `body` with a world of its own (`over` given to world), removed after. */
async function withWorld(over, body) {
  const w = world(over);
  try {
    return await body(w);
  } finally {
    w.done();
  }
}

/** What the made-up home's Trash holds, sorted by name, each { name, build }; nothing when it is not there. */
const inTrash = (w) => {
  const trash = join(w.home, ".Trash");
  return existsSync(trash) ? readdirSync(trash).sort().map((name) => ({ name, build: buildIn(join(trash, name)) })) : [];
};

/** Every path in `dir` and below, from `dir`, sorted, each Info.plist with its text: what a test compares to say a folder is as it was. */
const treeOf = (dir) =>
  readdirSync(dir, { recursive: true })
    .map(String)
    .sort()
    .map((name) => (name.endsWith("Info.plist") ? `${name}: ${readFileSync(join(dir, name), "utf8")}` : name));

/** The result file's lines, [] with none. */
const linesOf = (w) => (existsSync(resultFile(w.home)) ? readFileSync(resultFile(w.home), "utf8").split("\n").slice(0, -1) : []);

/** A hold on the ending signals (holdSignals) for `w`'s runs, with recorders in place of process.on and process.exit: { handlers,
    exits }. The exit stand-in throws once it has noted its code, as process.exit never returns, so that a run it ends goes no
    further. */
function holdOf(w) {
  const handlers = {};
  const exits = [];
  w.hold = holdSignals({
    on: (signal, f) => (handlers[signal] = f),
    exit: (code) => {
      exits.push(code);
      throw new Error(`exit ${code}`);
    }
  });
  return { handlers, exits };
}

/** The launchctl calls among `ran`, as text. */
const launchctl = (ran) => ran.filter(([program]) => program === "/bin/launchctl").map((call) => call.join(" "));

/** Whether every launchctl call among `ran` is the look at upkeep's job, so that no job was booted out or loaded. */
const onlyLooked = (ran) => launchctl(ran).every((line) => line === `/bin/launchctl print gui/501/${UPKEEP_LABEL}`);

/** The /usr/bin/trash calls among `ran`. */
const trashed = (ran) => ran.filter(([program]) => program === "/usr/bin/trash");

/** The ms of each sleep in a world's log, in order. */
const sleeps = (w) => w.log.filter((e) => e.kind === "sleep").map((e) => e.ms);

/** Asserts that the swap left the Mac as begin found it, but for the lock let go and the marker taken away (once, with the import's
    job asked to look): Applications as `before` (unless it is null), nothing in the Trash, no finish, no window, and its own run
    folder gone after END. */
function unchanged(w, before, name) {
  if (before !== null) assert.deepEqual(treeOf(w.apps), before, `${name}: Applications as it was`);
  assert.equal(existsSync(runLockFile(w.home)), false, `${name}: the lock let go`);
  assert.equal(existsSync(updatingFile(w.home)), false, `${name}: the marker taken away`);
  assert.equal(w.kicks, 1, `${name}: the import's job asked to look, once`);
  assert.deepEqual(w.finished, [], `${name}: no finish`);
  assert.deepEqual(w.opened, [], `${name}: no window`);
  assert.deepEqual(inTrash(w), [], `${name}: nothing in the Trash`);
  assert.equal(existsSync(w.runFolder), false, `${name}: its own folder goes after END`);
}

/** A child process for finishWith's spawn, with no process behind it: it prints `events` as the engine's lines, then ends. */
function fakeChild(events) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stdout.on("end", () => {
    child.emit("exit", 0, null);
    child.emit("close", 0, null);
  });
  setImmediate(() => {
    for (const event of events) child.stdout.write(`${JSON.stringify(event)}\n`);
    child.stdout.end();
  });
  return child;
}

describe("take-over.js swap", () => {
  it("swaps, Trashes the other copies, finishes, and says it is installed", async () => {
    await withWorld({}, async (w) => {
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: 3 });
      const { code, said, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
      assert.deepEqual(readdirSync(w.apps), [APP_FILE], "nothing else is left in Applications");
      assert.deepEqual(inTrash(w), [{ name: "BRIMM Video Studio 2.app", build: "3" }, { name: APP_FILE, build: "4" }]);
      // The settle: the target's build read, a sleep of thirty seconds, and read again, before anything was copied.
      const plist = join(w.apps, APP_FILE, "Contents", "Info.plist");
      const read = (e) => e?.kind === "run" && e.line[0] === "/usr/bin/plutil" && e.line.at(-1) === plist;
      const settle = w.log.findIndex((e) => e.kind === "sleep" && e.ms === SETTLE_MS);
      assert.ok(settle > 0 && read(w.log[settle - 1]) && read(w.log[settle + 1]), "read, slept thirty seconds, read");
      assert.equal(w.log[settle + 1].at - w.log[settle - 1].at, SETTLE_MS);
      assert.deepEqual(sleeps(w), [TAKE_OVER_EVERY_MS, SETTLE_MS], "two idle answers five seconds apart, then the settle");
      assert.ok(w.log.findIndex((e) => e.kind === "copy") > settle + 1, "the copy comes after the settle");
      // The copy at its hidden name was checked against the old copy's requirement while the old copy was still in place.
      assert.deepEqual(w.verified, [
        { args: ["--verify", "--deep", "--strict", "-R", `=${REQUIREMENT}`, join(w.apps, NEW_NAME)], held: [APP_FILE, "BRIMM Video Studio 2.app", NEW_NAME].sort(), build: "4" }
      ]);
      assert.deepEqual(w.finished, [{ given: { app: join(w.apps, APP_FILE) }, lock: false }], "the finish is the copy in Applications, run with the lock let go");
      assert.deepEqual(w.opened, []);
      assert.equal(existsSync(updatingFile(w.home)), false, "no marker");
      assert.equal(existsSync(runLockFile(w.home)), false, "no lock");
      assert.equal(w.kicks, 1);
      assert.equal(existsSync(w.runFolder), false, "its own folder goes after END");
      assert.ok(onlyLooked(ran), launchctl(ran).join("\n"));
      assert.equal(trashed(ran).length, 2);
    });
  });

  it("the copy the settings name is the one replaced, or kept until a finish that ends well", async () => {
    // The settings name the copy in the home's own Applications folder: that copy is replaced, and the one in Applications Trashed.
    await withWorld({}, async (w) => {
      writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(3));
      const mine = w.made(join(w.home, "Applications"), APP_FILE, { build: 4 });
      w.name(mine);
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed(OWN), SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.equal(buildIn(mine), "5");
      assert.deepEqual(readdirSync(w.apps), [], "the copy in Applications is in the Trash");
      // The replaced copy went first and kept the app's own name there; the other found it taken.
      assert.deepEqual(inTrash(w), [{ name: "BRIMM Video Studio 2.app", build: "3" }, { name: APP_FILE, build: "4" }]);
      assert.deepEqual(w.finished, [{ given: { app: mine }, lock: false }]);
    });
    // The settings name "BRIMM Video Studio 2.app" beside the copy at the app's own name: the new copy takes that name, and the copy
    // in use, whose program the jobs run until a finish ends well, is Trashed only after a finish that does.
    for (const answer of [{ code: "root" }, { outcome: "updated" }]) {
      await withWorld({}, async (w) => {
        writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(3));
        const named = w.made(w.apps, "BRIMM Video Studio 2.app", { build: 4 });
        w.name(named);
        let there = null;
        w.finishAnswer = () => {
          there = existsSync(named);
          return answer;
        };
        const { code, lines, ran } = await w.go(SWAP);
        assert.equal(code, 0);
        assert.equal(there, true, "the copy in use is there while the finish runs");
        assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
        assert.deepEqual(w.finished, [{ given: { app: join(w.apps, APP_FILE) }, lock: false }]);
        if (answer.code) {
          assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.unfinished("1.0.5", 5, "Applications"), "END unfinished"]);
          assert.equal(buildIn(named), "4", "a finish that failed leaves the copy in use where it is");
          assert.deepEqual(inTrash(w).map(({ build }) => build), ["3"]);
        } else {
          assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.trashed("Applications"), SAY.installed("1.0.5", 5), "END installed"]);
          assert.equal(existsSync(named), false, "Trashed after a finish that ended well");
          assert.deepEqual(inTrash(w).map(({ build }) => build).sort(), ["3", "4"]);
        }
        assert.ok(onlyLooked(ran));
        assert.equal(w.kicks, 1);
      });
    }
    // The settings name a folder in Applications that another app now has (its Info.plist names another identifier): after a finish
    // that ended well it is where it was, since only Studio's copies go to the Trash.
    await withWorld({}, async (w) => {
      const stranger = w.made(w.apps, "BRIMM Video Studio 2.app", { id: "com.example.other", build: 9 });
      w.name(stranger);
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.equal(buildIn(stranger), "9", "the other app is where it was");
      assert.deepEqual(inTrash(w).map(({ build }) => build), ["4"]);
    });
    // The settings name a copy in Downloads, never read (set-up.json says build 4), and none is in Applications: the new copy goes
    // into Applications, and with either finish the copy in Downloads is there, untouched, and nothing names it.
    for (const answer of [{ outcome: "updated" }, { code: "root" }]) {
      await withWorld({ finishAnswer: answer, record: true }, async (w) => {
        rmSync(w.old, { recursive: true });
        const downloads = join(w.home, "Downloads");
        const away = w.made(downloads, APP_FILE, { build: 7 });
        const text = readFileSync(join(away, "Contents", "Info.plist"), "utf8");
        w.name(away);
        writeFileSync(setUpFile(w.home), `${JSON.stringify({ version: 1, build: 4 })}\n`);
        const looked = [];
        w.lstat = (path, options) => {
          looked.push(path);
          return lstatSync(path, options);
        };
        const { code, lines, ran } = await w.go(SWAP);
        assert.equal(code, 0);
        const ending = answer.outcome ? [SAY.installed("1.0.5", 5), "END installed"] : [SAY.unfinished("1.0.5", 5, "Applications"), "END unfinished"];
        assert.deepEqual(lines, [SAY.putting, SAY.finishing, ...ending]);
        assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
        assert.equal(readFileSync(join(away, "Contents", "Info.plist"), "utf8"), text, "the copy in Downloads is there, untouched");
        assert.deepEqual(inTrash(w), []);
        assert.ok(lines.every((line) => !line.includes("Downloads")), lines.join("\n"));
        assert.deepEqual(ran.filter((call) => call.some((word) => word.includes(downloads))), [], "no run call names Downloads");
        assert.ok(w.listed.length > 0 && w.listed.every((dir) => !dir.includes(downloads)), w.listed.join("\n"));
        const fileCalls = w.log.filter((e) => e.kind === "fs");
        assert.ok(fileCalls.some((e) => e.name === "list"), "the mend lists the target's folder");
        assert.ok(fileCalls.every((e) => e.paths.every((path) => !path.includes(downloads))), "no file call, list among them, names Downloads");
        assert.ok(looked.every((path) => !path.includes(downloads)), looked.join("\n"));
      });
    }
  });

  it("--updates early writes the setting on a set-up Mac and says so; a Mac with no settings is told it waits", async () => {
    await withWorld({}, async (w) => {
      assert.equal(updatesOf(readSettings(w.home).settings), "proven");
      const { code, lines } = await w.go(EARLY);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.early, SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.equal(updatesOf(readSettings(w.home).settings), "early");
      assert.equal(readSettings(w.home).settings.checkout, w.studioIn(w.old), "every other setting is kept");
    });
    // A Mac set up from a checkout takes it too, before its window opens.
    await withWorld({}, async (w) => {
      rmSync(w.old, { recursive: true });
      writeSettings(w.home, { checkout: join(w.root, "brimm-video-studio") });
      const { lines } = await w.go(EARLY);
      assert.deepEqual(lines, [SAY.putting, SAY.early, SAY.window("1.0.5", 5, "Applications"), "END window"]);
      assert.equal(updatesOf(readSettings(w.home).settings), "early");
    });
    // A Mac with no settings: nothing is written, and it takes proven releases until it is set up.
    await withWorld({}, async (w) => {
      rmSync(settingsFile(w.home));
      const { lines } = await w.go(EARLY);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.earlyLater, SAY.window("1.0.5", 5, "Applications"), "END window"]);
      assert.equal(existsSync(settingsFile(w.home)), false);
    });
    // Settings that cannot be written stay as they were, and it says so.
    await withWorld({}, async (w) => {
      mkdirSync(`${settingsFile(w.home)}.writing`);
      const before = readFileSync(settingsFile(w.home), "utf8");
      const { lines } = await w.go(EARLY);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.earlyNot, SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.equal(readFileSync(settingsFile(w.home), "utf8"), before);
    });
    // Without the words, the setting is left as it is.
    await withWorld({}, async (w) => {
      const { lines } = await w.go(SWAP);
      assert.ok(!lines.includes(SAY.early) && !lines.includes(SAY.earlyLater));
      assert.equal(readSettings(w.home).settings.updates, undefined);
    });
  });

  it("a refused swap leaves the old copy and its jobs as they were, and says the way through", async () => {
    for (const [code, sentence] of [["EPERM", SAY.refused], ["EACCES", SAY.locked("Applications")]]) {
      await withWorld({ record: true }, async (w) => {
        w.fail.set(keyOf("rename", APP_FILE, OLD_NAME), code);
        const settings = readFileSync(settingsFile(w.home), "utf8");
        const { code: status, said, lines, ran } = await w.go(SWAP);
        assert.equal(status, 0, code);
        assert.deepEqual(said, ENDED);
        assert.deepEqual(lines, [SAY.putting, sentence, "END refused"], code);
        assert.equal(buildIn(w.old), "4", `${code}: the old copy is as it was`);
        assert.deepEqual(readdirSync(w.apps), [APP_FILE], `${code}: nothing of the new copy is left`);
        assert.equal(readFileSync(settingsFile(w.home), "utf8"), settings, `${code}: the settings still name the old copy, whose program the jobs run`);
        assert.equal(existsSync(runLockFile(w.home)), false);
        assert.equal(existsSync(updatingFile(w.home)), false);
        assert.equal(w.kicks, 1);
        assert.deepEqual(w.finished, []);
        assert.deepEqual(w.opened, []);
        assert.deepEqual(inTrash(w), []);
        assert.ok(onlyLooked(ran), launchctl(ran).join("\n"));
      });
    }
  });

  it("a swap whose put-back fails says the old copy is hidden", async () => {
    await withWorld({ record: true }, async (w) => {
      w.fail.set(keyOf("rename", NEW_NAME, APP_FILE), "EACCES");
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EACCES");
      const { code, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.stranded("Applications"), "END failed"]);
      assert.deepEqual(readdirSync(w.apps), [OLD_NAME], "the old copy, hidden, alone");
      assert.equal(buildIn(join(w.apps, OLD_NAME)), "4");
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(w.kicks, 1);
      assert.deepEqual(w.finished, []);
      assert.ok(onlyLooked(ran));
    });
  });

  // The next paste after a strand: the mend tries to put the hidden copy back, and macOS refuses that rename again. The swap does not
  // go on into the empty place, since the same rename to the app's name was just refused, and its sentence says where the old copy
  // is, rather than that it was left as it was.
  it("an old copy left hidden whose put-back is refused again stops the swap, and says where it is", async () => {
    await withWorld({ record: true }, async (w) => {
      renameSync(w.old, join(w.apps, OLD_NAME));
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EPERM");
      const { code, said, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.stuck("Applications"), "END failed"]);
      assert.ok(lines.every((line) => !line.includes("left as it was")), lines.join("\n"));
      assert.deepEqual(readdirSync(w.apps), [OLD_NAME], "the old copy, still hidden, alone");
      assert.equal(buildIn(join(w.apps, OLD_NAME)), "4");
      assert.deepEqual(w.log.filter((e) => e.kind === "copy"), [], "nothing is copied");
      assert.ok(onlyLooked(ran), launchctl(ran).join("\n"));
      unchanged(w, null, "stuck");
    });
  });

  // A hidden copy is not one the look for copies finds, so after a strand in the home's own Applications folder the target can be
  // Applications. Both folders are mended before the target is judged again, so that no hidden copy is left behind for good.
  it("mends both Applications folders before the target is judged again", async () => {
    // A strand in the home's own folder, whose copy the settings name, and a copy set aside there: the hidden copy goes back, and is
    // the one replaced, where it is; the one set aside goes to the Trash.
    await withWorld({ record: true }, async (w) => {
      rmSync(w.old, { recursive: true });
      const own = join(w.home, "Applications");
      w.made(own, OLD_NAME, { build: 4 });
      w.made(own, oldAside(2), { build: 2 });
      w.name(join(own, APP_FILE));
      const { code, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed(OWN), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.deepEqual(readdirSync(own), [APP_FILE], "the hidden copy went back, and was then replaced");
      assert.equal(buildIn(join(own, APP_FILE)), "5");
      assert.deepEqual(readdirSync(w.apps), [], "nothing was put in Applications");
      assert.deepEqual(inTrash(w).map(({ build }) => build).sort(), ["2", "4"]);
      assert.deepEqual(w.finished, [{ given: { app: join(own, APP_FILE) }, lock: false }]);
      assert.ok(onlyLooked(ran));
    });
    // A hidden copy beside a copy in its place, in the home's own folder, while the settings name the copy in Applications: it goes
    // to the Trash, and the swap goes on in Applications.
    await withWorld({ record: true }, async (w) => {
      const own = join(w.home, "Applications");
      w.made(own, OLD_NAME, { build: 3 });
      w.made(own, APP_FILE, { build: 4 });
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.trashed(OWN), SAY.putting, SAY.trashed("Applications"), SAY.trashed(OWN), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.deepEqual(readdirSync(own), []);
      assert.deepEqual(readdirSync(w.apps), [APP_FILE]);
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
      assert.deepEqual(inTrash(w).map(({ build }) => build).sort(), ["3", "4", "4"]);
    });
    // A strand in the home's own folder whose put-back is refused again: the swap stops, and says which folder the copy is hidden in.
    await withWorld({ record: true }, async (w) => {
      rmSync(w.old, { recursive: true });
      const own = join(w.home, "Applications");
      w.made(own, OLD_NAME, { build: 4 });
      w.name(join(own, APP_FILE));
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EPERM");
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.stuck(OWN), "END failed"]);
      assert.deepEqual(readdirSync(own), [OLD_NAME]);
      assert.deepEqual(readdirSync(w.apps), []);
      unchanged(w, null, "stuck in the home's own folder");
    });
  });

  it("a link at a hidden name in either Applications folder is left as it is, and nothing outside them moves", async () => {
    // Links to Downloads, which holds a copy of Studio: the Trash's staging name in the home's own folder leads to the folder, and a
    // hidden name a copy set aside would have, in Applications, to the copy. Neither is followed: the swap goes on as it would.
    for (const record of [true, false]) {
      await withWorld({ record }, async (w) => {
        const downloads = join(w.home, "Downloads");
        const away = w.made(downloads, APP_FILE, { build: 7 });
        const text = readFileSync(join(away, "Contents", "Info.plist"), "utf8");
        const stage = join(w.home, "Applications", TRASH_STAGE);
        const aside = join(w.apps, oldAside(2));
        symlinkSync(downloads, stage);
        symlinkSync(away, aside);
        const { code, lines } = await w.go(SWAP);
        assert.equal(code, 0);
        assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
        assert.deepEqual(readdirSync(downloads), [APP_FILE], "Downloads as it was");
        assert.equal(readFileSync(join(away, "Contents", "Info.plist"), "utf8"), text, "the copy in Downloads as it was");
        assert.ok(lstatSync(stage).isSymbolicLink() && lstatSync(aside).isSymbolicLink(), "both links where they were");
        assert.deepEqual(readdirSync(w.apps).sort(), [oldAside(2), APP_FILE].sort());
        assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
        assert.deepEqual(inTrash(w), [{ name: APP_FILE, build: "4" }], "only the copy swapped out is in the Trash");
      });
    }
  });

  it("a finish that fails keeps the new copy and its jobs loaded, and says to open the app once", async () => {
    await withWorld({ finishAnswer: { code: "root" } }, async (w) => {
      const { code, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.unfinished("1.0.5", 5, "Applications"), "END unfinished"]);
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
      assert.deepEqual(w.finished, [{ given: { app: join(w.apps, APP_FILE) }, lock: false }]);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(w.kicks, 1);
      assert.ok(onlyLooked(ran), "no job is booted out or loaded: the old jobs run the copy now in place");
    });
  });

  // The finish is the take-over's longest part: the copy's deep codesign check and three stages run before the engine's installer, and
  // the import and a chat's commands start once the marker is two minutes old. So the marker is written as the finish starts and every
  // thirty seconds while it runs, until the engine says its installer runs: the engine then takes the marker away itself, and the
  // installer starts the import's job, which a marker written after would hold back.
  it("keeps the marker written through the finish until the engine's installer runs, and never after", async () => {
    await withWorld({}, async (w) => {
      const heard = [];
      let began = null;
      let atInstaller = null;
      let after = null;
      w.finishAnswer = (w, { onEvent }) => {
        began = w.t;
        const send = (event) => {
          heard.push({ event, at: w.t, age: w.t - markedAt(w) });
          onEvent?.(event);
        };
        send({ event: "step", id: "update" });
        // The copy's check and the three stages, each taking a while: well past the marker's two minutes in all.
        for (const part of ["check", "model", "hyperframes", "chrome"]) {
          w.pass(40000);
          send({ event: "progress", part, state: "running" });
          w.pass(7000);
          send({ event: "progress", part, state: "done" });
        }
        send({ event: "progress", part: "installer", state: "running" });
        atInstaller = markedAt(w);
        // The installer: two minutes more, with no write.
        w.pass(120000);
        after = markedAt(w);
        send({ event: "progress", part: "installer", state: "done" });
        send({ event: "done", outcome: "updated", summary: "" });
        return { outcome: "updated" };
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      const installer = heard.findIndex(({ event }) => event.part === "installer" && event.state === "running");
      assert.ok(installer > 0 && heard.length === installer + 3, JSON.stringify(heard));
      const until = heard.slice(0, installer + 1);
      assert.ok(heard[installer].at - began > UPDATING_HOLD_MS, "the installer ran well past the marker's two minutes after the finish began");
      assert.ok(until.every(({ age }) => age >= 0 && age <= MARK_EVERY_MS), `the marker is at most thirty seconds old at each event up to the installer's: ${JSON.stringify(until.map(({ age }) => age))}`);
      assert.equal(after, atInstaller, "the marker is not written once the installer runs");
      assert.equal(existsSync(updatingFile(w.home)), false, "the swap's closing endUpdating takes it away");
      assert.equal(w.kicks, 1, "and asks the import's job to look, once");
      assert.deepEqual(w.tickers.filter((ticker) => ticker.live), [], "no timer is left running");
    });
    // A finish that ends with an error before its installer, and one that throws part way: the timer is stopped in every case, the
    // marker is written no more, and the closing endUpdating takes it away.
    for (const how of ["error", "throws"]) {
      await withWorld({}, async (w) => {
        const ages = [];
        w.finishAnswer = (w, { onEvent }) => {
          for (let n = 0; n < 6; n++) {
            w.pass(25000);
            ages.push(w.t - markedAt(w));
            onEvent?.({ event: "progress", part: "model", state: "running", done: n });
          }
          if (how === "throws") throw new Error("the engine could not be started");
          return { code: "root" };
        };
        const { code, lines } = await w.go(SWAP);
        assert.equal(code, 0, how);
        assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.unfinished("1.0.5", 5, "Applications"), "END unfinished"], how);
        assert.ok(ages.every((age) => age >= 0 && age <= MARK_EVERY_MS), `${how}: ${JSON.stringify(ages)}`);
        assert.equal(w.tickers.length, 1, `${how}: one timer, for the finish`);
        assert.deepEqual(w.tickers.filter((ticker) => ticker.live), [], `${how}: the timer is stopped`);
        assert.equal(existsSync(updatingFile(w.home)), false, how);
        w.pass(120000);
        assert.equal(existsSync(updatingFile(w.home)), false, `${how}: nothing writes the marker after the swap's end`);
        assert.equal(w.kicks, 1, how);
      });
    }
  });

  it("a copy that stayed open, a Mac busy again, or a build that will not settle changes nothing", async () => {
    // A copy that did not quit within the half hour.
    await withWorld({}, async (w) => {
      const before = treeOf(w.apps);
      const { code, said, lines } = await w.go(["swap", "--holder", "4242", "--quit", "open", "--until", String(UNTIL)]);
      assert.equal(code, 0);
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.open, "END open"]);
      assert.deepEqual(w.log.filter((e) => e.kind === "idle"), [], "nothing is waited for");
      unchanged(w, before, "open");
    });
    // A Mac at work again until the half hour is up.
    await withWorld({ idle: () => "x" }, async (w) => {
      const before = treeOf(w.apps);
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.busy, "END busy"]);
      assert.ok(w.t >= UNTIL && w.t < UNTIL + TAKE_OVER_EVERY_MS, "it gives up at the half hour");
      unchanged(w, before, "busy");
    });
    // The target's build read 4, then 6, then 6: an update the window held landed as it quit, and is newer.
    await withWorld({}, async (w) => {
      let landed = false;
      w.onSleep = (w, ms) => {
        if (ms !== SETTLE_MS || landed) return;
        landed = true;
        writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(6));
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.newer(6, 5), "END newer"]);
      assert.deepEqual(sleeps(w), [TAKE_OVER_EVERY_MS, SETTLE_MS, SETTLE_MS], "three reads: 4, 6 and 6");
      assert.deepEqual(readdirSync(w.apps), [APP_FILE], "the copy as the update left it, and nothing else");
      assert.equal(buildIn(w.old), "6");
      unchanged(w, null, "newer");
    });
    // A build that never reads the same twice before the half hour is up. The marker is written at each read, so that it never lapses
    // through the long settle: at the end of each sleep it was written that sleep's length before.
    await withWorld({}, async (w) => {
      let build = 4;
      const ages = [];
      w.onSleep = (w, ms) => {
        if (ms !== SETTLE_MS) return;
        ages.push(w.t - markedAt(w));
        build = build === 4 ? 3 : 4;
        writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(build));
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.busy, "END busy"]);
      assert.ok(w.t >= UNTIL, "it gives up at the half hour");
      assert.ok(ages.length > 50 && ages.every((age) => age >= 0 && age <= SETTLE_MS), JSON.stringify(ages));
      assert.deepEqual(readdirSync(w.apps), [APP_FILE], "the copy as the updates left it, and nothing else");
      unchanged(w, null, "unsettled");
    });
    // The settings and the build, judged again first.
    const cases = [
      { name: "a development Mac", set: (w) => writeSettings(w.home, { mode: "dev" }), lines: [SAY.dev, "END dev"] },
      { name: "settings that cannot be read", set: (w) => writeFileSync(settingsFile(w.home), "{"), lines: [SAY.settings, "END failed"] },
      {
        name: "a build file that cannot be read",
        set: (w) => {
          w.build = { ...BUILD, version: "", broken: true };
        },
        lines: [SAY.broken, "END failed"]
      }
    ];
    for (const c of cases) {
      await withWorld({}, async (w) => {
        c.set(w);
        const before = treeOf(w.apps);
        const { code, lines } = await w.go(SWAP);
        assert.equal(code, 0, c.name);
        assert.deepEqual(lines, c.lines, c.name);
        assert.deepEqual(w.log.filter((e) => e.kind === "idle"), [], `${c.name}: nothing is waited for`);
        unchanged(w, before, c.name);
      });
    }
  });

  it("something that starts during the settle is waited for", async () => {
    await withWorld({ record: true }, async (w) => {
      const answers = ["", "", CHORE];
      let asked = 0;
      w.idle = () => answers[asked++] ?? "";
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      // Two idle answers and the settle; the chore at the look after it; then the wait and the settle again, and one more look.
      assert.deepEqual(w.log.filter((e) => e.kind === "idle").map((e) => e.why), ["", "", CHORE, "", "", ""]);
      assert.deepEqual(sleeps(w), [TAKE_OVER_EVERY_MS, SETTLE_MS, TAKE_OVER_EVERY_MS, SETTLE_MS]);
      const lastLook = w.log.findLastIndex((e) => e.kind === "idle");
      const lastSleep = w.log.findLastIndex((e) => e.kind === "sleep");
      const firstMove = w.log.findIndex((e) => e.kind === "copy" || (e.kind === "fs" && e.name === "rename"));
      assert.ok(firstMove > lastLook && firstMove > lastSleep, "no copy and no rename before the second wait and settle, and the look after it");
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
    });
    // Upkeep's update starts during the settle: its note is written as it begins, its job runs for a minute, and then its note is
    // gone. The swap copies nothing until it has ended.
    await withWorld({}, async (w) => {
      let wrote = null;
      w.onSleep = (w, ms) => {
        if (ms === SETTLE_MS && wrote === null) {
          assert.ok(writeNote(w.home, 4));
          utimesSync(upkeepNoteFile(w.home), new Date(w.t), new Date(w.t));
          wrote = w.t;
        } else if (wrote !== null && w.t >= wrote + 60000) removeNote(w.home);
      };
      w.jobRuns = (w) => wrote !== null && w.t < wrote + 60000;
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      const copied = w.log.find((e) => e.kind === "copy");
      assert.ok(wrote !== null && copied.at >= wrote + 60000, `the copy waits for upkeep's update to end: ${copied.at - wrote} ms after its note`);
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
    });
  });

  it("keeps the marker written through a slow swap, and every Trash goes through run", async () => {
    // Every Trash on the swap's paths: a half swap's old copy and a copy set aside, mended first; the copy swapped out; another copy;
    // and the copy the settings name, after the finish. The target's build reads 3, then 4, then 4. Each copy, codesign and
    // /usr/bin/trash takes 25 seconds of the clock, and the finish a minute: the marker is written as each starts, and every thirty
    // seconds through the finish, so it is never older than the moment at any of them.
    await withWorld({ slow: 25000 }, async (w) => {
      writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(3));
      w.made(w.apps, OLD_NAME, { build: 2 });
      w.made(w.apps, oldAside(2), { build: 1 });
      const named = w.made(w.apps, "BRIMM Video Studio 2.app", { build: 2 });
      w.name(named);
      w.made(join(w.home, "Applications"), "BRIMM Video Studio 3.app", { build: 1 });
      let landed = false;
      w.onSleep = (w, ms) => {
        if (ms !== SETTLE_MS || landed) return;
        landed = true;
        writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(4));
      };
      w.finishAnswer = (w) => {
        for (let n = 0; n < 3; n++) {
          if (n > 0) w.pass(MARK_EVERY_MS);
          w.ages.push({ what: "finish", age: w.t - markedAt(w) });
        }
        return { outcome: "updated" };
      };
      const { code, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [
        SAY.trashed("Applications"),
        SAY.putting,
        SAY.trashed("Applications"),
        SAY.trashed(OWN),
        SAY.finishing,
        SAY.trashed("Applications"),
        SAY.installed("1.0.5", 5),
        "END installed"
      ]);
      assert.deepEqual(sleeps(w), [TAKE_OVER_EVERY_MS, SETTLE_MS, SETTLE_MS], "a settle of three reads");
      const slow = w.ages.map(({ what }) => what);
      assert.deepEqual(slow, ["trash", "trash", "codesign -d", "copy", "codesign --verify", "trash", "trash", "finish", "finish", "finish", "trash"]);
      assert.deepEqual(
        w.ages.map(({ age }) => age),
        slow.map(() => 0),
        `the marker is written as each long step starts: ${JSON.stringify(w.ages)}`
      );
      // Every copy that went to the Trash went through /usr/bin/trash, the world's stand-in, and nothing else reached the Trash.
      assert.equal(trashed(ran).length, 5);
      assert.deepEqual(inTrash(w).map(({ build }) => build).sort(), ["1", "1", "2", "2", "4"]);
      assert.deepEqual(readdirSync(w.apps), [APP_FILE], "no hidden copy, staging folder or other copy is left");
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
      assert.deepEqual(readdirSync(join(w.home, "Applications")), []);
    });
  });

  // The copy blocks node (spawnSync), so the marker is written only as it starts: its limit is what keeps the marker live through it,
  // the whole of a copy that runs to the limit and is ended then (review 2, take-over-1).
  it("the copy's limit ends it while the marker written as it started is still live", () => {
    assert.equal(typeof COPY_CHILD_MS, "number");
    assert.ok(COPY_CHILD_MS < UPDATING_HOLD_MS, `the copy may run ${COPY_CHILD_MS} ms, past the marker's ${UPDATING_HOLD_MS}`);
    // A hundred seconds, as its comment says: twenty seconds under the marker's two minutes leave room for the mark before it, the
    // copy's start and its KILL, where a limit a moment under the two minutes would not (review5 TO-5).
    assert.equal(COPY_CHILD_MS, 100000);
    // The real copy is ditto with that limit, ended by KILL at once, so nothing is added to it.
    const text = readFileSync(new URL("../take-over.js", import.meta.url), "utf8");
    assert.match(text, /run\("\/usr\/bin\/ditto", \[from, to\], \{[^}]*timeout: COPY_CHILD_MS, killSignal: "SIGKILL" \}\)/);
    const start = text.slice(text.indexOf("if (isMain(import.meta.url)) {"));
    assert.match(start, /\n\s+copy: \(from, to\) => dittoCopy\(from, to\),\n/, "the program's own start copies with it");
  });

  // A copy cut off at its limit says so in the job's log, in fixed words with no path, so that a failed swap leaves a trace of why
  // (review5 TO-3).
  it("a copy stopped at its limit writes one line saying so, and any other ending writes none", () => {
    const calls = [];
    const errors = [];
    let answer;
    const run = (program, args, options) => {
      calls.push({ program, args, options });
      return answer;
    };
    const copy = () => dittoCopy("/from/New.app", "/to/.New.app.new", { run, sayError: (line) => errors.push(line) });
    answer = { status: null, signal: "SIGKILL", error: Object.assign(new Error("spawnSync /usr/bin/ditto ETIMEDOUT"), { code: "ETIMEDOUT" }) };
    assert.equal(copy(), false);
    assert.deepEqual(errors, [COPY_TIMED_OUT], "one line, for the copy stopped at its limit");
    assert.deepEqual(calls[0], {
      program: "/usr/bin/ditto",
      args: ["/from/New.app", "/to/.New.app.new"],
      options: { stdio: ["ignore", "ignore", "inherit"], timeout: COPY_CHILD_MS, killSignal: "SIGKILL" }
    });
    assert.doesNotMatch(COPY_TIMED_OUT, /\/|ditto|node/i, "fixed words, with no path or program in them");
    assert.ok(!COPY_TIMED_OUT.includes("\n"), "one line");
    for (const [name, other] of [
      ["ended well", { status: 0 }],
      ["failed", { status: 1 }],
      ["killed otherwise", { status: null, signal: "SIGKILL" }],
      ["never started", { status: null, error: Object.assign(new Error("spawnSync /usr/bin/ditto ENOENT"), { code: "ENOENT" }) }]
    ]) {
      errors.length = 0;
      answer = other;
      assert.equal(copy(), name === "ended well", name);
      assert.deepEqual(errors, [], `${name}: no line`);
    }
  });

  it("a copy that runs to its limit keeps the marker live throughout, and fails safe", async () => {
    await withWorld({}, async (w) => {
      const live = [];
      w.copy = (from, to) => {
        w.log.push({ kind: "copy", from, to, at: w.t });
        cpSync(from, to, { recursive: true });
        // A copy that is still running when its limit is up: each second of the clock until then, the import, edit.js and a chat read
        // the marker as live.
        const began = w.t;
        for (let at = began; at <= began + COPY_CHILD_MS; at += 1000) {
          w.t = at;
          if (updatingWhy({ home: w.home, now: w.t }) === "") live.push(at - began);
        }
        return false;
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(live, [], `the marker lapsed during the copy, ${live[0]} ms after it began`);
      assert.deepEqual(lines, [SAY.putting, SAY.swapFailed, "END failed"]);
      assert.deepEqual(readdirSync(w.apps), [APP_FILE], "the part copy is removed and the old copy is left in place");
      assert.equal(buildIn(join(w.apps, APP_FILE)), "4");
    });
  });

  it("a newer copy in Applications by the swap stops it", async () => {
    await withWorld({}, async (w) => {
      writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(6));
      const before = treeOf(w.apps);
      const { code, said, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.newer(6, 5), "END newer"]);
      assert.deepEqual(sleeps(w), [TAKE_OVER_EVERY_MS, SETTLE_MS], "judged after the settle");
      unchanged(w, before, "newer");
    });
  });

  it("a link put at the target since begin is never read through, and changes nothing", async () => {
    await withWorld({ record: true }, async (w) => {
      // A copy in Downloads, and a link to it where the old copy was.
      const downloads = join(w.home, "Downloads");
      const away = w.made(downloads, APP_FILE, { build: 4 });
      rmSync(w.old, { recursive: true });
      symlinkSync(away, w.old);
      const { code, said, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.notStudio("Applications"), "END failed"]);
      assert.deepEqual(ran.filter((call) => call.some((word) => word.includes(downloads) || word.startsWith(w.old))), [], "nothing is read through the link");
      assert.ok(lstatSync(w.old).isSymbolicLink(), "the link is where it was");
      unchanged(w, null, "link");
    });
  });

  it("a Mac set up from a checkout, or never set up, gets the new copy's window", async () => {
    const cases = [
      { name: "a Mac set up from a checkout", set: (w) => writeSettings(w.home, { checkout: join(w.root, "brimm-video-studio") }), opens: true },
      { name: "a window that could not be opened", set: (w) => writeSettings(w.home, { checkout: join(w.root, "brimm-video-studio") }), opens: false },
      { name: "a Mac never set up", set: (w) => rmSync(settingsFile(w.home)), opens: true }
    ];
    for (const c of cases) {
      await withWorld({ openAnswer: c.opens }, async (w) => {
        rmSync(w.old, { recursive: true });
        c.set(w);
        const { code, said, lines, ran } = await w.go(SWAP);
        assert.equal(code, 0, c.name);
        assert.deepEqual(said, ENDED);
        const window = c.opens ? SAY.window("1.0.5", 5, "Applications") : SAY.windowShut("1.0.5", 5, "Applications");
        assert.deepEqual(lines, [SAY.putting, window, "END window"], c.name);
        assert.deepEqual(w.opened, [{ path: join(w.apps, APP_FILE), lock: false, marked: false }], `${c.name}: opened with the lock let go and the marker taken away`);
        assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
        assert.deepEqual(w.finished, [], c.name);
        assert.equal(w.kicks, 1);
        assert.ok(onlyLooked(ran));
        assert.equal(existsSync(w.runFolder), false);
      });
    }
  });

  it("the take-over never boots a job out or loads one", async () => {
    const paths = [
      { name: "done", set: () => {}, end: "END installed" },
      { name: "refused", set: (w) => w.fail.set(keyOf("rename", APP_FILE, OLD_NAME), "EPERM"), end: "END refused" },
      {
        name: "stranded",
        set: (w) => {
          w.fail.set(keyOf("rename", NEW_NAME, APP_FILE), "EACCES");
          w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EACCES");
        },
        end: "END failed"
      },
      {
        name: "unfinished",
        set: (w) => {
          w.finishAnswer = { code: "root" };
        },
        end: "END unfinished"
      },
      {
        name: "window",
        set: (w) => {
          rmSync(w.old, { recursive: true });
          writeSettings(w.home, { checkout: join(w.root, "brimm-video-studio") });
        },
        end: "END window"
      }
    ];
    for (const path of paths) {
      await withWorld({ record: true }, async (w) => {
        path.set(w);
        const { lines, ran } = await w.go(SWAP);
        assert.equal(lines.at(-1), path.end, path.name);
        const asked = launchctl(ran);
        assert.ok(asked.length > 0, `${path.name}: launchd is asked about upkeep's job`);
        assert.ok(onlyLooked(ran), `${path.name}: only looks, never boots out or loads:\n${asked.join("\n")}`);
      });
    }
  });

  it("the finish is the copy in Applications: its node, its engine, and --app naming it", async () => {
    const app = join(tmpdir(), "take-over-finish-nowhere", "Applications", APP_FILE);
    const resources = join(app, "Contents", "Resources");
    const paths = finishOf(app);
    assert.deepEqual(paths, {
      node: join(resources, "node", "bin", "node"),
      engine: join(resources, "Studio", "tool", "setup", "engine.js"),
      app,
      tools: join(resources, "node", "bin")
    });
    // finishAt, the take-over's own finish, starts that node with that engine, names the copy, and asks for no --from-upkeep: upkeep
    // is not running, so the installer may load its job again. The engine's environment is made from scratch, and each event the
    // engine prints is handed to onEvent, in order. No process is started here.
    const started = [];
    const events = [
      { event: "step", id: "update" },
      { event: "progress", part: "installer", state: "running" },
      { event: "done", outcome: "updated", summary: "" }
    ];
    const spawn = (node, args, options) => {
      started.push({ node, args, env: options.env, stdio: options.stdio });
      return fakeChild(events);
    };
    const heard = [];
    const env = { HOME: "/nowhere", USER: "studio", NODE_OPTIONS: "--require /nowhere/hook.js", BRIMM_VIDEO_HOME: "/nowhere/else" };
    assert.deepEqual(await finishAt(app, { env, spawn, onEvent: (event) => heard.push(event) }), { outcome: "updated" });
    assert.deepEqual(started, [
      {
        node: paths.node,
        args: [paths.engine, "--run", "update", "--app", app, "--tools", paths.tools, "--protocol", "1"],
        env: { HOME: "/nowhere", LANG: "en_US.UTF-8", PATH: `${paths.tools}:/usr/bin:/bin:/usr/sbin:/sbin`, USER: "studio" },
        stdio: ["pipe", "pipe", "inherit"]
      }
    ]);
    assert.deepEqual(heard, events);
  });

  it("never Trashes the copy just put in place, or the copy in use before the finish, whatever letters a folder is named in", async () => {
    // A Mac's usual disk does not tell capitals from small letters. An old copy whose folder is named "brimm video studio.app" is
    // listed so, and yet "BRIMM Video Studio.app" is that very folder: the swap moves it aside and puts the new copy there, and the
    // listed name then leads to the new copy. A disk that tells them apart, as Linux's does, keeps the two names apart: the new copy
    // goes in beside the old one, and the take-over's lstat answers as a Mac's disk would, so that there too the listed name is the
    // new copy's folder.
    const LOWER = "brimm video studio.app";
    const LOWER_2 = "brimm video studio 2.app";
    // What a Mac's usual disk finds for a name in other letters, in a path's last two parts: the made-up Applications folder for
    // "applications", and each copy for its name in small letters.
    const storedAs = (name) => (name === "applications" ? "Applications" : name === LOWER ? APP_FILE : name === LOWER_2 ? "BRIMM Video Studio 2.app" : name);
    const asMac = (path, options) => {
      const dir = dirname(path);
      return lstatSync(join(dirname(dir), storedAs(basename(dir)), storedAs(basename(path))), options);
    };
    // A Mac set up from a checkout, so that no copy is in use, or one whose settings name the old copy in small letters.
    for (const setUp of ["checkout", "lower"]) {
      await withWorld({ lstat: asMac }, async (w) => {
        rmSync(w.old, { recursive: true });
        const lower = w.made(w.apps, LOWER, { build: 4 });
        w.made(w.apps, "BRIMM Video Studio 2.app", { build: 3 });
        if (setUp === "lower") w.name(lower);
        else writeSettings(w.home, { checkout: join(w.root, "brimm-video-studio") });
        const caseless = existsSync(join(w.apps, APP_FILE));
        const { code, lines, ran } = await w.go(SWAP);
        assert.equal(code, 0);
        // On a caseless disk the old copy is the one swapped out, and goes to the Trash; on another it is left where it was.
        const swappedOut = caseless ? [SAY.trashed("Applications")] : [];
        const ending = setUp === "lower" ? [SAY.finishing, SAY.installed("1.0.5", 5), "END installed"] : [SAY.window("1.0.5", 5, "Applications"), "END window"];
        assert.deepEqual(lines, [SAY.putting, ...swappedOut, SAY.trashed("Applications"), ...ending], setUp);
        assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
        assert.equal(buildIn(lower), caseless ? "5" : "4", `${setUp}: what the listed name leads to is not Trashed`);
        assert.ok(trashed(ran).every((call) => !call.some((word) => word.includes(LOWER))), trashed(ran).join("\n"));
        const other = { name: "BRIMM Video Studio 2.app", build: "3" };
        assert.deepEqual(inTrash(w), caseless ? [other, { name: APP_FILE, build: "4" }] : [other], `${setUp}: a truly different copy still is`);
      });
    }
    // The settings name the copy in use in small letters, and Applications lists it in capitals: it is that copy, so it stays until a
    // finish that ends well. This finish fails, and the copy in use is where it was.
    await withWorld({ lstat: asMac, finishAnswer: { code: "root" } }, async (w) => {
      writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(3));
      const inUse = w.made(w.apps, "BRIMM Video Studio 2.app", { build: 4 });
      w.name(join(w.apps, LOWER_2));
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.unfinished("1.0.5", 5, "Applications"), "END unfinished"]);
      assert.equal(buildIn(inUse), "4", "the copy in use is where it was");
      assert.deepEqual(inTrash(w), [{ name: APP_FILE, build: "3" }]);
    });
    // The settings spell the Applications folder itself in small letters: on a Mac's usual disk that is Applications, so the copy in
    // use there is kept too until a finish that ends well. This finish fails, and the copy in use is where it was.
    await withWorld({ lstat: asMac, finishAnswer: { code: "root" } }, async (w) => {
      writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(3));
      const inUse = w.made(w.apps, "BRIMM Video Studio 2.app", { build: 4 });
      w.name(join(w.root, "applications", "BRIMM Video Studio 2.app"));
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing, SAY.unfinished("1.0.5", 5, "Applications"), "END unfinished"]);
      assert.equal(buildIn(inUse), "4", "the copy in use is where it was");
      assert.deepEqual(inTrash(w), [{ name: APP_FILE, build: "3" }]);
    });
  });

  it("a Trash that fails leaves the old copy hidden and the others where they were, and says so", async () => {
    await withWorld({ trashWorks: false }, async (w) => {
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: 3 });
      const { code, lines, ran } = await w.go(SWAP);
      assert.equal(code, 0);
      assert.deepEqual(lines, [SAY.putting, SAY.hidden("Applications"), SAY.left("Applications"), SAY.finishing, SAY.installed("1.0.5", 5), "END installed"]);
      assert.deepEqual(readdirSync(w.apps).sort(), [OLD_NAME, APP_FILE, "BRIMM Video Studio 2.app"].sort(), "no staging folder is left");
      assert.equal(existsSync(join(w.apps, TRASH_STAGE)), false);
      assert.equal(buildIn(join(w.apps, OLD_NAME)), "4");
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
      assert.equal(trashed(ran).length, 2);
      assert.deepEqual(inTrash(w), []);
    });
  });

  it("ends with 1 when its END line cannot be written", async () => {
    await withWorld({}, async (w) => {
      mkdirSync(resultFile(w.home), { recursive: true });
      const { code, said } = await w.go(SWAP);
      assert.equal(code, 1);
      assert.deepEqual(said, ENDED);
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5", "the swap itself went on");
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
    });
  });

  it("any other words for the swap say how it is called and end with 2", async () => {
    await withWorld({}, async (w) => {
      const until = String(UNTIL);
      const words = [
        ["swap"],
        ["swap", "--holder", "4242"],
        ["swap", "--holder", "4242", "--quit", "done"],
        ["swap", "--holder", "4242", "--until", until],
        ["swap", "--holder", "4242", "--until", until, "--quit", "done"],
        ["swap", "--holder", "4242", "--quit", "closed", "--until", until],
        ["swap", "--holder", "4242", "--quit", "done", "--until", "-1"],
        ["swap", "--holder", "4242", "--quit", "done", "--until", "1.5"],
        ["swap", "--holder", "4242", "--quit", "done", "--until", "017"],
        ["swap", "--holder", "4242", "--quit", "done", "--until", "99999999999999999999"],
        ["swap", "--holder", "4242", "--quit", "done", "--until", "soon"],
        ["swap", "--holder", "4242", "--quit", "done", "--until", until, "--updates", "proven"],
        ["swap", "--holder", "4242", "--quit", "done", "--until", until, "now"],
        ["swap", "--holder", "1", "--quit", "done", "--until", until],
        ["may", "--holder", "4242", "--quit", "done", "--until", until],
        ["begin", "--holder", "4242", "--quit", "done", "--until", until]
      ];
      const before = treeOf(w.apps);
      for (const argv of words) {
        const { code, said, errors, ran } = await w.go(argv);
        assert.equal(code, 2, JSON.stringify(argv));
        assert.deepEqual(errors, [USAGE], JSON.stringify(argv));
        assert.deepEqual(said, [], JSON.stringify(argv));
        assert.deepEqual(ran, [], JSON.stringify(argv));
      }
      assert.deepEqual(treeOf(w.apps), before);
      assert.equal(existsSync(resultFile(w.home)), false);
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n", "the lock is begin's, as it was");
      assert.equal(markedAt(w), NOW, "the marker is begin's, as it was");
      assert.equal(w.kicks, 0);
      assert.ok(existsSync(w.ownApp), "nothing is removed");
    });
  });

  it("a signal during the swap's wait ends it at once with 128 and its number, letting go the lock and the marker", async () => {
    await withWorld({ idle: () => "Something is at work." }, async (w) => {
      const s = holdOf(w);
      const before = treeOf(w.apps);
      w.onSleep = () => s.handlers.SIGINT();
      await assert.rejects(w.go(SWAP), { message: "exit 130" });
      assert.deepEqual(s.exits, [130]);
      assert.deepEqual(treeOf(w.apps), before);
      assert.equal(existsSync(runLockFile(w.home)), false, "the lock let go");
      assert.equal(existsSync(updatingFile(w.home)), false, "the marker taken away");
      assert.equal(w.kicks, 1);
      assert.deepEqual(linesOf(w), [], "no END");
      assert.deepEqual([w.finished, w.opened, inTrash(w)], [[], [], []]);
    });
  });

  it("a signal during the swap's last look is heard before the mend, and ends with 143 with Applications as it was", async () => {
    // TERM comes during step 5's look (the third idle()), which, like settled's read and the mark before it, is synchronous: its
    // handler runs only once node turns its loop. The swap hears it before the mend, so nothing in Applications is changed, the lock
    // is let go and the marker taken away (review5 TO-1).
    await withWorld({}, async (w) => {
      const s = holdOf(w);
      const before = treeOf(w.apps);
      let looks = 0;
      w.idle = () => {
        looks += 1;
        if (looks === 3) setImmediate(() => s.handlers.SIGTERM());
        return "";
      };
      const { code, said, lines } = await w.go(SWAP);
      assert.equal(looks, 3, "the swap's last look is the third");
      assert.equal(code, 143);
      assert.deepEqual(s.exits, [], "heard at the safe point before the mend");
      assert.deepEqual(said, [], "the Swift half is told nothing");
      assert.deepEqual(lines, [], "no END");
      assert.deepEqual(treeOf(w.apps), before, "Applications as it was");
      assert.deepEqual(w.log.filter((e) => e.kind === "copy"), [], "no copy was made");
      assert.equal(existsSync(runLockFile(w.home)), false, "the lock let go");
      assert.equal(existsSync(updatingFile(w.home)), false, "the marker taken away");
      assert.equal(w.kicks, 1);
      assert.deepEqual([w.finished, w.opened, inTrash(w)], [[], [], []]);
    });
  });

  it("a signal during the swap leaves the swap whole, then ends with 143 and starts no further step", async () => {
    await withWorld({}, async (w) => {
      const s = holdOf(w);
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: 3 });
      const copy = w.copy;
      // TERM comes while the new copy is being copied in: it is only noted, and the swap goes on to its end.
      w.copy = (from, to) => {
        s.handlers.SIGTERM();
        return copy(from, to);
      };
      const { code, said, lines } = await w.go(SWAP);
      assert.equal(code, 143);
      assert.deepEqual(s.exits, [], "not ended at once");
      assert.deepEqual(said, [], "the Swift half is told nothing");
      assert.deepEqual(lines, [SAY.putting], "no END");
      // The swap whole: the new copy at the app's own name, the old one in the Trash, no hidden name left.
      assert.equal(buildIn(join(w.apps, APP_FILE)), "5");
      assert.deepEqual(inTrash(w), [{ name: APP_FILE, build: "4" }]);
      assert.deepEqual(readdirSync(w.apps).sort(), [APP_FILE, "BRIMM Video Studio 2.app"].sort(), "the other copy is not Trashed");
      assert.deepEqual(w.finished, [], "no finish");
      assert.deepEqual(w.opened, [], "no window");
      assert.equal(existsSync(runLockFile(w.home)), false, "the lock let go");
      assert.equal(existsSync(updatingFile(w.home)), false, "the marker taken away");
      assert.equal(w.kicks, 1);
    });
    // A signal during a swap that puts the old copy back (the check refused): the old copy is in place, the swap's own sentence and
    // its END are written as without a signal, and the run ends with 129.
    await withWorld({ verify: 1 }, async (w) => {
      const s = holdOf(w);
      const before = treeOf(w.apps);
      const copy = w.copy;
      w.copy = (from, to) => {
        s.handlers.SIGHUP();
        return copy(from, to);
      };
      const { code, said, lines } = await w.go(SWAP);
      assert.equal(code, 129);
      assert.deepEqual(s.exits, [], "not ended at once");
      assert.deepEqual(treeOf(w.apps), before, "the old copy is where it was");
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.putting, SAY.swapFailed, "END failed"]);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.deepEqual([w.finished, w.opened], [[], []]);
    });
  });

  it("a signal during a swap that ends stranded or locked says the swap's own sentence and its END, then ends with 128 and its number", async () => {
    // TERM comes while the new copy is being copied in, and the swap ends stranded: the old copy hidden, nothing at the app's name.
    await withWorld({ record: true }, async (w) => {
      const s = holdOf(w);
      w.fail.set(keyOf("rename", NEW_NAME, APP_FILE), "EACCES");
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EACCES");
      const copy = w.copy;
      w.copy = (from, to) => {
        s.handlers.SIGTERM();
        return copy(from, to);
      };
      const { code, said, lines } = await w.go(SWAP);
      assert.equal(code, 143);
      assert.deepEqual(s.exits, [], "not ended at once");
      assert.deepEqual(said, ENDED);
      assert.deepEqual(lines, [SAY.putting, SAY.stranded("Applications"), "END failed"]);
      assert.deepEqual(readdirSync(w.apps), [OLD_NAME], "the old copy, hidden, alone");
      assert.equal(existsSync(runLockFile(w.home)), false, "the lock let go");
      assert.equal(existsSync(updatingFile(w.home)), false, "the marker taken away");
      assert.equal(w.kicks, 1);
      assert.deepEqual([w.finished, w.opened, inTrash(w)], [[], [], []]);
    });
    // INT comes during a swap whose rename aside is refused (EACCES): the locked sentence, END refused, and 130.
    await withWorld({ record: true }, async (w) => {
      const s = holdOf(w);
      w.fail.set(keyOf("rename", APP_FILE, OLD_NAME), "EACCES");
      const copy = w.copy;
      w.copy = (from, to) => {
        s.handlers.SIGINT();
        return copy(from, to);
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 130);
      assert.deepEqual(s.exits, [], "not ended at once");
      assert.deepEqual(lines, [SAY.putting, SAY.locked("Applications"), "END refused"]);
      assert.equal(buildIn(w.old), "4", "the old copy is as it was");
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.deepEqual([w.finished, w.opened], [[], []]);
    });
  });

  it("a signal during the finish lets it end, then ends with 143 and starts no next step", async () => {
    // The settings name "BRIMM Video Studio 2.app" beside the copy at the app's own name, so that a finish that ends well would be
    // followed by that copy's Trash: TERM comes while the finish runs, which is let run to its end.
    await withWorld({}, async (w) => {
      const s = holdOf(w);
      writeFileSync(join(w.old, "Contents", "Info.plist"), plistOf(3));
      const named = w.made(w.apps, "BRIMM Video Studio 2.app", { build: 4 });
      w.name(named);
      let ran = false;
      w.finishAnswer = async () => {
        s.handlers.SIGTERM();
        await new Promise((next) => setTimeout(next, 20));
        ran = true;
        return { outcome: "updated" };
      };
      const { code, said, lines } = await w.go(SWAP);
      assert.equal(code, 143);
      assert.equal(ran, true, "the finish ran to its end");
      assert.deepEqual(s.exits, [], "not ended at once");
      assert.deepEqual(said, []);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.finishing], "no END");
      assert.deepEqual(w.finished, [{ given: { app: join(w.apps, APP_FILE) }, lock: false }]);
      assert.equal(buildIn(named), "4", "the copy in use is not Trashed after the finish");
      assert.deepEqual(inTrash(w).map(({ build }) => build), ["3"]);
      assert.equal(existsSync(updatingFile(w.home)), false, "the marker taken away");
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(w.kicks, 1);
      assert.ok(existsSync(w.runFolder), "its own folder stays, with no END");
    });
    // A signal that came while the other copies went to the Trash, heard before the finish: no finish is started.
    await withWorld({}, async (w) => {
      const s = holdOf(w);
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: 3 });
      const run = w.run;
      w.run = (program, args, options) => {
        if (program === "/usr/bin/trash" && basename(args.at(-1)) === "BRIMM Video Studio 2.app") s.handlers.SIGTERM();
        return run(program, args, options);
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 143);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.trashed("Applications")], "no END");
      assert.deepEqual(w.finished, [], "no finish");
      assert.deepEqual(w.opened, []);
      assert.equal(existsSync(updatingFile(w.home)), false);
    });
    // On a Mac with no settings, a signal heard before the window: no window is opened.
    await withWorld({}, async (w) => {
      const s = holdOf(w);
      rmSync(settingsFile(w.home));
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: 3 });
      const run = w.run;
      w.run = (program, args, options) => {
        if (program === "/usr/bin/trash" && basename(args.at(-1)) === "BRIMM Video Studio 2.app") s.handlers.SIGTERM();
        return run(program, args, options);
      };
      const { code, lines } = await w.go(SWAP);
      assert.equal(code, 143);
      assert.deepEqual(lines, [SAY.putting, SAY.trashed("Applications"), SAY.trashed("Applications")], "no END");
      assert.deepEqual(w.opened, [], "no window");
      assert.deepEqual(w.finished, []);
      assert.equal(existsSync(updatingFile(w.home)), false);
    });
  });
});

// take-over.js's may and begin (design 8, Phase 5): the refusals that end a line before any window is asked to quit, the wait for a
// free Mac and for an update already in other hands, and the one-run lock taken in the name of the take-over's Swift program. Every
// place is a made-up folder: a home with its settings and Studio's install folder, a made-up /Applications holding the old copy, and
// the running copy in a run folder of the install folder, as get-studio.sh leaves it. Every program is a stand-in (plutil reads a
// JSON Info.plist; codesign and launchctl answer as a test says), the clock is a number each sleep adds to, and nothing looks at this
// Mac's own home, /Applications or launchd. It runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { UPDATING, markUpdating, updatingFile, updatingWhy } from "../busy.js";
import { runLockFile } from "../run-lock.js";
import { setUpFile } from "../set-up.js";
import { settingsFile, writeSettings } from "../settings.js";
import { APP_FILE, BUNDLE_ID, installRoot, resultFile } from "../take-over-copies.js";
import {
  ENDING_SIGNALS,
  END_CODES,
  MARK_EVERY_MS,
  SETTLE_MS,
  TAKE_OVER_EVERY_MS,
  TAKE_OVER_LIMIT_MS,
  TAKE_OVER_SAY,
  UPKEEP_LABEL,
  holdSignals,
  takeOverMain,
  upkeepAtWork,
  waitForQuiet
} from "../take-over.js";
import { UPKEEP_NOTE_FRESH_MS, upkeepNoteFile, writeNote } from "../upkeep-record.js";

/** The program itself, as the take-over's job runs it. */
const TAKE_OVER = join(dirname(fileURLToPath(import.meta.url)), "..", "take-over.js");

/** The made-up clock's start. */
const NOW = Date.parse("2026-12-02T15:00:00.000Z");

/** A made-up team's Developer ID requirement, as codesign -d -r- prints it of a copy in Applications. */
const REQUIREMENT = 'anchor apple generic and identifier "com.thebrimm.video-studio" and (certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ and certificate leaf[subject.OU] = TEAMTEST01)';

/** The usage line. */
const USAGE = "Say: node take-over.js may --holder <pid> [--updates early], node take-over.js begin --holder <pid> [--updates early], or node take-over.js swap --holder <pid> --quit done|open --until <ms> [--updates early]";

/** What buildOf gives of the running copy: build 5. */
const BUILD = { mode: "installed", version: "1.0.5", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.com/appcast.xml", channel: "stable", support: "", broken: false };

/** What launchctl print says of upkeep's job while it runs. */
const RUNNING = `gui/501/${UPKEEP_LABEL} = {\n\tactive count = 1\n\tstate = running\n\tpid = 777\n}\n`;

/** The line begin prints when the swap is next. */
const SWAP = `{"next":"swap","until":${NOW + 1800000}}`;

/**
 * A made-up Mac in a folder of its own, removed by `done`: `home`, whose settings (machine "Studio Test", a made-up BRIMM Video
 * folder) name the old copy's checkout, `<apps>/BRIMM Video Studio.app/Contents/Resources/Studio`, so that kindOf says installed and
 * the copy in use is the old one; `apps`, the made-up /Applications, holding that old copy, build 4; and the running copy, build 5,
 * in `runFolder`, the install folder's `5-4242-1`, which each `go` makes when it is not there (a phase that writes END removes it,
 * as the real one does). `made(dir, name, info)` puts a copy at `<dir>/<name>` whose Info.plist is JSON naming `info.id` (Studio's
 * unless said) and `info.build`.
 * `run` records every call in `calls` and stands in for launchctl print of upkeep's job (113, unless `jobRuns(w)` says it runs, when
 * it prints pid 777), codesign -d -r- (`designated` on stdout, or status 1 when it is null), codesign --verify (status `verify`) and
 * plutil (the Info.plist's JSON, or 1 when it is not JSON). The clock is `t`; each sleep adds to it, calls `onSleep(w)`, and fails a
 * wait that goes on past an hour. `idle(w)` and `alive(pid, w)` are the idle check and the lock's life check; `kicks` counts kick.
 * `go(argv)` runs takeOverMain and gives { code, said, errors, lines, ran, calls }: what it printed, what it said as an error, the
 * result file's lines ([] with none), and the run calls of that go, as [program, ...args] and as { program, args, options }.
 */
function world(over = {}) {
  const root = mkdtempSync(join(tmpdir(), "take-over-begin-"));
  const w = {
    root,
    home: join(root, "home"),
    apps: join(root, "Applications"),
    t: NOW,
    calls: [],
    kicks: 0,
    build: BUILD,
    designated: `designated => ${REQUIREMENT}`,
    verify: 0,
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
  w.old = w.made(w.apps, APP_FILE, { build: 4 });
  writeSettings(w.home, { machine: "Studio Test", root: join(root, "BRIMM Video"), checkout: w.studioIn(w.old) });
  w.runFolder = join(installRoot(w.home), "5-4242-1");
  w.ownApp = join(w.runFolder, APP_FILE);
  w.checkout = w.studioIn(w.ownApp);
  w.run = (program, args, options) => {
    w.calls.push({ program, args, options });
    if (program === "/bin/launchctl" && args[0] === "print") {
      return w.jobRuns(w) ? { status: 0, stdout: RUNNING, stderr: "" } : { status: 113, stdout: "", stderr: `Could not find service "${UPKEEP_LABEL}" in domain for user gui: 501\n` };
    }
    if (program === "/usr/bin/codesign" && args[0] === "-d") {
      if (w.designated === null) return { status: 1, stdout: "", stderr: "code object is not signed at all\n" };
      return { status: 0, stdout: `${w.designated}\n`, stderr: `Executable=${join(args.at(-1), "Contents", "MacOS", "BRIMM Video Studio")}\n` };
    }
    if (program === "/usr/bin/codesign" && args[0] === "--verify") return { status: w.verify };
    if (program === "/usr/bin/plutil") {
      try {
        const text = readFileSync(args.at(-1), "utf8");
        JSON.parse(text);
        return { status: 0, stdout: text, stderr: "" };
      } catch {
        return { status: 1, stdout: "", stderr: "" };
      }
    }
    return { status: 1, stdout: "", stderr: "" };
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
        w.t += ms;
        if (w.t > NOW + 2 * TAKE_OVER_LIMIT_MS) throw new Error("The wait went on past an hour.");
        w.onSleep(w);
      },
      run: w.run,
      idle: () => w.idle(w),
      alive: (pid) => w.alive(pid, w),
      writable: () => true,
      kick: () => {
        w.kicks += 1;
      },
      ...(w.hold ? { hold: w.hold } : {}),
      say: (line) => said.push(line),
      sayError: (line) => errors.push(line)
    });
    const file = resultFile(w.home);
    const text = existsSync(file) ? readFileSync(file, "utf8") : "";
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

/** Writes upkeep's note of build 4, its file's time `at`. */
function noteAt(w, at) {
  assert.ok(writeNote(w.home, 4));
  utimesSync(upkeepNoteFile(w.home), new Date(at), new Date(at));
}

/** The update marker's file time, or null when it is not there. */
const markedAt = (w) => (existsSync(updatingFile(w.home)) ? statSync(updatingFile(w.home)).mtimeMs : null);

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

/** The launchctl calls among `ran`. */
const launchctl = (ran) => ran.filter(([program]) => program === "/bin/launchctl");

/** The codesign calls among `calls`, as { args, options }. */
const codesign = (calls) => calls.filter(({ program }) => program === "/usr/bin/codesign").map(({ args, options }) => ({ args, options }));

describe("take-over.js may and begin", () => {
  it("names its times, its end codes and its sentences as the plan gives them", () => {
    assert.equal(TAKE_OVER_LIMIT_MS, 1800000);
    assert.equal(TAKE_OVER_EVERY_MS, 5000);
    assert.equal(MARK_EVERY_MS, 30000);
    assert.equal(SETTLE_MS, 30000);
    assert.deepEqual(END_CODES, ["installed", "window", "newer", "busy", "open", "refused", "dev", "failed", "unfinished"]);
    assert.equal(UPKEEP_LABEL, "com.thebrimm.upkeep");
    const say = TAKE_OVER_SAY;
    const said = {
      waiting: "Waiting for this Mac to be free: something is at work on it.",
      putting: "Putting the new copy in place.",
      finishing: "Finishing the install on this Mac. This can take a few minutes.",
      installed: "BRIMM Video Studio 1.0.5, build 5, is installed and set up. Start a new chat in Claude so it reads this version.",
      window: "BRIMM Video Studio 1.0.5, build 5, is in Applications, and its window is open to set this Mac up.",
      windowShut: "BRIMM Video Studio 1.0.5, build 5, is in Applications. Open it to set this Mac up.",
      unfinished: "BRIMM Video Studio 1.0.5, build 5, is in Applications, but finishing it on this Mac stopped. Open BRIMM Video Studio once, and it finishes.",
      newer: "This Mac has build 6 of BRIMM Video Studio, newer than build 5. Nothing was changed.",
      busy: "Something was at work on this Mac for half an hour, so nothing was changed. Paste the line again later.",
      open: "A copy of BRIMM Video Studio that is open did not quit within half an hour, so nothing was changed. Quit it, then paste the line again.",
      refused: 'macOS did not let the new copy take the place of the old one, so the old one was left as it was. The way through: say "update Studio" in a chat on this Mac, then choose Install Update, then Install and Relaunch.',
      locked: `This Mac's account may not change Applications, so the old copy was left as it was. The way through: say "update Studio" in a chat on this Mac, then choose Install Update, then Install and Relaunch, and give an administrator's name and password if macOS asks.`,
      swapFailed: "The new copy could not be put in place, so the old one was left as it was. Paste the line again.",
      dev: "This Mac runs BRIMM Video Studio from its development copy, and the app does not take it over. Nothing was changed.",
      settings: "This Mac's BRIMM Video settings cannot be read, so nothing was changed.",
      broken: "This copy of BRIMM Video Studio cannot read its own build file, so nothing was changed.",
      notStudio: "Something that is not BRIMM Video Studio is named BRIMM Video Studio.app in Applications, so nothing was changed.",
      unlike: "The new copy of BRIMM Video Studio is not signed the way the one in Applications is, so nothing was changed.",
      trashed: "The older copy in Applications was put in the Trash.",
      left: "An older copy in Applications could not be put in the Trash, and was left where it was.",
      hidden: "The older copy could not be put in the Trash, so it was left hidden in Applications.",
      stranded: "The new copy could not be put in place, and the old one could not be put back, so it is hidden in Applications. Paste the line again, which puts it back.",
      stuck: "The older copy of BRIMM Video Studio is hidden in Applications, and this Mac did not let it be put back, so nothing was changed. Ask Jason.",
      early: "This Mac now takes early releases.",
      earlyNot: "This Mac's updates setting could not be written, so it stays as it was.",
      earlyLater: "This Mac has no settings yet, so it takes proven releases until it is set up."
    };
    const given = {
      ...say,
      installed: say.installed("1.0.5", 5),
      window: say.window("1.0.5", 5, "Applications"),
      windowShut: say.windowShut("1.0.5", 5, "Applications"),
      unfinished: say.unfinished("1.0.5", 5, "Applications"),
      newer: say.newer(6, 5),
      locked: say.locked("Applications"),
      notStudio: say.notStudio("Applications"),
      unlike: say.unlike("Applications"),
      trashed: say.trashed("Applications"),
      left: say.left("Applications"),
      hidden: say.hidden("Applications"),
      stranded: say.stranded("Applications"),
      stuck: say.stuck("Applications")
    };
    assert.deepEqual(given, said);
    for (const [key, sentence] of Object.entries(given)) assert.doesNotMatch(sentence, /\bnode\b|Terminal|engine|Sparkle|\//, key);
    assert.equal(say.trashed("your own Applications folder"), "The older copy in your own Applications folder was put in the Trash.");
  });

  it("counts upkeep at work while its note is fresh, or while its job runs with its note there or another holding the lock", async () => {
    await withWorld({}, async (w) => {
      const ask = (at) => upkeepAtWork({ home: w.home, now: at, uid: 501, run: w.run, holder: 4242, alive: (pid) => w.alive(pid, w) });
      assert.equal(ask(NOW), false, "no note, and upkeep's job not running");
      assert.deepEqual(w.calls, [{ program: "/bin/launchctl", args: ["print", `gui/501/${UPKEEP_LABEL}`], options: { encoding: "utf8", timeout: 10000 } }]);
      noteAt(w, NOW);
      w.calls.length = 0;
      assert.equal(ask(NOW + 299999), true, "a note less than five minutes old");
      assert.deepEqual(w.calls, [], "a fresh note is enough: launchd is not asked");
      assert.equal(ask(NOW - 299999), true, "a note written less than five minutes ahead of the clock");
      assert.equal(ask(NOW + 300000), false, "a note five minutes old, upkeep's job not running");
      assert.equal(ask(NOW - 300000), false, "a note five minutes ahead of the clock, upkeep's job not running");
      w.jobRuns = () => true;
      assert.equal(ask(NOW + 1200000), true, "upkeep's job runs with a note there, of any age: a download outlives the note");
      rmSync(upkeepNoteFile(w.home));
      assert.equal(ask(NOW), false, "upkeep's job with no note and no lock of another's: Reel Kit's chore, or a run that only looks");
      writeFileSync(runLockFile(w.home), "999\n");
      assert.equal(ask(NOW), true, "upkeep's job runs, and another holds the one-run lock: its finish or its Studio Check");
      w.alive = (pid) => pid !== 999;
      assert.equal(ask(NOW), false, "a lock whose holder is gone holds nothing");
      writeFileSync(runLockFile(w.home), "4242\n");
      assert.equal(ask(NOW), false, "the take-over's own lock is not another's");
      w.run = (program, args, options) => (w.calls.push({ program, args, options }), { status: 0, stdout: `gui/501/${UPKEEP_LABEL} = {\n\tstate = not running\n}\n`, stderr: "" });
      writeFileSync(runLockFile(w.home), "999\n");
      w.alive = () => true;
      assert.equal(ask(NOW), false, "a job that is loaded and not running");
    });
  });

  it("may, on a Mac it may take over, says begin and takes nothing", async () => {
    await withWorld({}, async (w) => {
      const leftover = join(installRoot(w.home), "3-1-1");
      mkdirSync(leftover, { recursive: true });
      const { code, said, lines, ran, calls } = await w.go(["may", "--holder", "4242"]);
      assert.equal(code, 0);
      assert.deepEqual(said, ['{"next":"begin"}']);
      assert.deepEqual(lines, []);
      assert.equal(existsSync(resultFile(w.home)), false, "no result file");
      assert.equal(existsSync(updatingFile(w.home)), false, "no marker");
      assert.equal(existsSync(runLockFile(w.home)), false, "no lock");
      assert.ok(existsSync(leftover), "an earlier run's folder is begin's to remove");
      assert.ok(existsSync(w.ownApp), "its own folder stays for begin and the swap");
      assert.deepEqual(launchctl(ran), []);
      const checked = [
        { args: ["-d", "-r-", join(w.apps, APP_FILE)], options: { encoding: "utf8", timeout: 60000, killSignal: "SIGKILL" } },
        { args: ["--verify", "--deep", "--strict", "-R", `=${REQUIREMENT}`, w.ownApp], options: { stdio: "ignore", timeout: 120000, killSignal: "SIGKILL" } }
      ];
      assert.deepEqual(codesign(calls), checked);
      // An older codesign prints a requirement it made up after "# ": it reads the same. --updates early changes nothing in may.
      w.designated = `# designated => ${REQUIREMENT}`;
      const again = await w.go(["may", "--holder", "4242", "--updates", "early"]);
      assert.equal(again.code, 0);
      assert.deepEqual(again.said, ['{"next":"begin"}']);
      assert.deepEqual(codesign(again.calls), checked);
      assert.equal(existsSync(resultFile(w.home)), false);
    });
  });

  it("may refuses before anything is asked to quit, and writes only its sentence", async () => {
    const cases = [
      { name: "a development Mac", set: (w) => writeSettings(w.home, { mode: "dev" }), lines: [TAKE_OVER_SAY.dev, "END dev"] },
      {
        name: "a new copy that does not meet the old one's requirement",
        set: (w) => {
          w.verify = 3;
        },
        lines: [TAKE_OVER_SAY.unlike("Applications"), "END failed"]
      }
    ];
    for (const c of cases) {
      await withWorld({}, async (w) => {
        const leftover = join(installRoot(w.home), "3-1-1");
        mkdirSync(leftover, { recursive: true });
        c.set(w);
        const before = treeOf(w.apps);
        const { code, said, lines, ran } = await w.go(["may", "--holder", "4242"]);
        assert.equal(code, 0, c.name);
        assert.deepEqual(said, ['{"next":"end"}'], c.name);
        assert.deepEqual(lines, c.lines, c.name);
        assert.equal(existsSync(updatingFile(w.home)), false, c.name);
        assert.equal(existsSync(runLockFile(w.home)), false, c.name);
        assert.deepEqual(treeOf(w.apps), before, c.name);
        assert.deepEqual(launchctl(ran), [], c.name);
        assert.equal(existsSync(w.runFolder), false, `${c.name}: its own folder goes after END`);
        assert.ok(existsSync(leftover), `${c.name}: an earlier run's folder is left to begin`);
      });
    }
    // A requirement that names no team, or that cannot be read, carries no grant to keep: it is passed over, and may says begin.
    for (const designated of ['designated => identifier "com.thebrimm.video-studio" and anchor apple generic', null]) {
      await withWorld({ verify: 3 }, async (w) => {
        w.designated = designated;
        const { code, said, lines, calls } = await w.go(["may", "--holder", "4242"]);
        assert.equal(code, 0);
        assert.deepEqual(said, ['{"next":"begin"}'], String(designated));
        assert.deepEqual(lines, []);
        assert.deepEqual(codesign(calls).map(({ args }) => args[0]), ["-d"], "nothing is verified against it");
        assert.ok(existsSync(w.ownApp));
      });
    }
  });

  it("begin, on a free Mac set up from the app: marker, lock in the holder's name, the jobs left alone, and the swap is next", async () => {
    for (const argv of [["begin", "--holder", "4242"], ["begin", "--holder", "4242", "--updates", "early"]]) {
      await withWorld({}, async (w) => {
        const { code, said, ran } = await w.go(argv);
        assert.equal(code, 0);
        assert.deepEqual(said, [SWAP]);
        assert.equal(existsSync(resultFile(w.home)), false, "nothing said");
        assert.equal(updatingWhy({ home: w.home, now: NOW }), UPDATING);
        assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
        const asked = launchctl(ran).map((call) => call.join(" "));
        assert.ok(asked.length > 0, "launchd is asked about upkeep's job");
        assert.ok(asked.every((line) => line === `/bin/launchctl print gui/501/${UPKEEP_LABEL}`), asked.join("\n"));
        assert.equal(w.kicks, 0);
        assert.equal(w.t, NOW + 5000, "two idle answers, five seconds apart");
        assert.ok(existsSync(w.ownApp), "its own folder stays for the swap");
      });
    }
  });

  it("waits while another's marker is live or upkeep's note is fresh, and writes its own only after", async () => {
    // Another's marker, live at first, which its owner takes away once twenty seconds have passed.
    await withWorld({}, async (w) => {
      assert.ok(markUpdating({ home: w.home, now: NOW }));
      const seen = [];
      let ended = false;
      w.onSleep = (w) => {
        seen.push({ t: w.t, at: markedAt(w) });
        if (ended || w.t < NOW + 20000) return;
        ended = true;
        rmSync(updatingFile(w.home));
      };
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(lines[0], TAKE_OVER_SAY.waiting);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.deepEqual(said, [SWAP]);
      assert.ok(seen.filter(({ t }) => t < NOW + 20000).every(({ at }) => at === NOW), "the other's marker is never written over");
      assert.equal(markedAt(w), NOW + 20000, "its own marker is written once the other's has gone");
    });
    // Upkeep's note, written 100 s before: fresh until it is five minutes old.
    await withWorld({}, async (w) => {
      noteAt(w, NOW - 100000);
      const seen = [];
      w.onSleep = (w) => seen.push({ t: w.t, at: markedAt(w) });
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.deepEqual(said, [SWAP]);
      assert.ok(seen.filter(({ t }) => t < NOW + 200000).every(({ at }) => at === null), "no marker while upkeep's note is fresh");
      assert.equal(markedAt(w), NOW + 200000);
    });
    // A note older than five minutes, with upkeep's job not running, holds nothing back.
    await withWorld({}, async (w) => {
      noteAt(w, NOW - 400000);
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.deepEqual(lines, []);
      assert.deepEqual(said, [SWAP]);
      assert.equal(markedAt(w), NOW);
      assert.equal(w.t, NOW + 5000);
    });
    // Another's marker, kept live by its owner past the half hour: nothing changed, and that marker never taken away.
    await withWorld({}, async (w) => {
      assert.ok(markUpdating({ home: w.home, now: NOW }));
      const theirs = readFileSync(updatingFile(w.home), "utf8");
      // Its owner writes it again, as an update under way does. A marker taken away would stay away.
      w.onSleep = (w) => {
        if (existsSync(updatingFile(w.home))) utimesSync(updatingFile(w.home), new Date(w.t), new Date(w.t));
      };
      const { code, said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(code, 0);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting, TAKE_OVER_SAY.busy, "END busy"]);
      assert.deepEqual(said, ['{"next":"end"}']);
      assert.equal(readFileSync(updatingFile(w.home), "utf8"), theirs, "the other's marker is there, as its owner wrote it");
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(w.kicks, 0);
      assert.ok(w.t >= NOW + TAKE_OVER_LIMIT_MS);
      assert.equal(existsSync(w.runFolder), false, "its own folder goes after END");
    });
  });

  it("waits while upkeep's job runs with its note there, and lets the lock go when upkeep's note turns fresh after it took it", async () => {
    // Upkeep's job runs, with a note twenty minutes old there, until twenty seconds have passed.
    await withWorld({ jobRuns: (w) => w.t < NOW + 20000 }, async (w) => {
      noteAt(w, NOW - 1200000);
      const seen = [];
      w.onSleep = (w) => seen.push({ t: w.t, at: markedAt(w) });
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.deepEqual(said, [SWAP]);
      assert.ok(seen.filter(({ t }) => t < NOW + 20000).every(({ at }) => at === null), "no marker while upkeep's job runs with its note");
      assert.equal(markedAt(w), NOW + 20000);
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
    });
    // Upkeep begins an update just as the Mac goes idle: its note is written at the second idle answer, just before the lock is taken,
    // and its job runs for six minutes from then.
    await withWorld({}, async (w) => {
      let blanks = 0;
      let wrote = null;
      w.idle = (w) => {
        blanks += 1;
        if (blanks === 2) {
          noteAt(w, w.t);
          wrote = w.t;
        }
        return "";
      };
      w.jobRuns = (w) => wrote !== null && w.t < wrote + 360000;
      const seen = [];
      w.onSleep = (w) => seen.push({ t: w.t, lock: existsSync(runLockFile(w.home)), at: markedAt(w) });
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(wrote, NOW + 5000);
      const fresh = seen.filter(({ t }) => t > wrote && t - wrote < 300000);
      assert.ok(fresh.length > 0 && fresh.every(({ lock }) => !lock), "the lock is let go while upkeep's note is fresh");
      assert.ok(seen.every(({ t, at }) => at !== null && t - at < 60000), "the marker stays written all through the wait");
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.deepEqual(said, [SWAP]);
      assert.ok(w.t >= wrote + 360000, "it goes once the note is five minutes old and upkeep's job has ended");
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
    });
  });

  // The swap's own wait (first and letGo both false), whose lock has been the holder's since begin: upkeep's note turns fresh just as
  // the count of idle answers reaches two and the lock is found to be the holder's. The lock is kept all through, the count starts
  // again, and the wait ends once upkeep is done.
  it("in the swap's wait, upkeep's note turning fresh as the lock is taken keeps the lock and starts the count again", async () => {
    // `gone`: whether upkeep's note is taken away at the next look, as a run that the marker ends at once leaves it, or stays fresh
    // for its five minutes.
    for (const gone of [false, true]) {
      await withWorld({}, async (w) => {
        writeFileSync(runLockFile(w.home), "4242\n");
        assert.ok(markUpdating({ home: w.home, now: NOW }));
        let answers = 0;
        let wrote = null;
        let waited = 0;
        const looks = [];
        const answer = await waitForQuiet({
          home: w.home,
          holder: 4242,
          until: NOW + TAKE_OVER_LIMIT_MS,
          now: () => w.t,
          sleep: async (ms) => {
            looks.push({ t: w.t, lock: readFileSync(runLockFile(w.home), "utf8"), age: w.t - markedAt(w) });
            if (gone && wrote !== null) rmSync(upkeepNoteFile(w.home), { force: true });
            w.t += ms;
            if (w.t > NOW + TAKE_OVER_LIMIT_MS) throw new Error("The wait went on past the half hour.");
          },
          idle: () => {
            answers += 1;
            // The second idle answer, at which the count reaches two and the lock is taken: upkeep writes its note just then.
            if (answers === 2) {
              noteAt(w, w.t);
              wrote = w.t;
            }
            return "";
          },
          alive: (pid) => w.alive(pid, w),
          uid: 501,
          run: w.run,
          first: false,
          letGo: false,
          onWait: () => {
            waited += 1;
          }
        });
        const name = gone ? "a note taken away at once" : "a note fresh for five minutes";
        assert.equal(answer, "ok", name);
        assert.equal(wrote, NOW + TAKE_OVER_EVERY_MS, name);
        const fresh = looks.filter(({ t }) => t >= wrote && t - wrote < (gone ? TAKE_OVER_EVERY_MS : UPKEEP_NOTE_FRESH_MS));
        assert.ok(fresh.length > (gone ? 0 : 50) && fresh.every(({ lock }) => lock === "4242\n"), `${name}: the lock is kept while upkeep's note is fresh`);
        assert.ok(looks.every(({ lock }) => lock === "4242\n"), `${name}: the lock is never let go`);
        assert.equal(answers, 4, `${name}: two idle answers, then two more once upkeep is done, since the count started again`);
        const done = gone ? wrote + TAKE_OVER_EVERY_MS : wrote + UPKEEP_NOTE_FRESH_MS;
        assert.equal(w.t, done + TAKE_OVER_EVERY_MS, `${name}: ok at the second idle answer once upkeep is done`);
        assert.equal(waited, 1, name);
        assert.ok(looks.every(({ age }) => age >= 0 && age < MARK_EVERY_MS), `${name}: the marker is kept written all through the wait`);
        assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n", name);
      });
    }
  });

  it("Reel Kit's chore, upkeep's job with no note and no lock of another's, does not hold the marker back", async () => {
    const chore = (w) => (w.t < NOW + 20000 ? "Reel Kit is being set up (process 777)." : "");
    await withWorld({ jobRuns: () => true, idle: chore }, async (w) => {
      const seen = [];
      w.onSleep = (w) => seen.push({ t: w.t, why: updatingWhy({ home: w.home, now: w.t }), lock: existsSync(runLockFile(w.home)) });
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(seen.find(({ t }) => t === NOW + 5000)?.why, UPDATING, "the marker is written at the first look");
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.ok(seen.filter(({ t }) => t <= NOW + 20000).every(({ lock }) => !lock), "no lock while the chore is at work");
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
      assert.equal(w.t, NOW + 25000, "after two idle answers");
      assert.deepEqual(said, [SWAP]);
    });
    // With the one-run lock held by a live run as well, upkeep's job counts as at work, and the marker waits.
    await withWorld({ jobRuns: () => true, idle: chore, alive: (pid, w) => pid !== 999 || w.t < NOW + 20000 }, async (w) => {
      writeFileSync(runLockFile(w.home), "999\n");
      const seen = [];
      w.onSleep = (w) => seen.push({ t: w.t, why: updatingWhy({ home: w.home, now: w.t }) });
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.ok(seen.filter(({ t }) => t <= NOW + 20000).every(({ why }) => why === ""), "no marker while it waits");
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.equal(markedAt(w), NOW + 20000);
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
      assert.deepEqual(said, [SWAP]);
    });
  });

  it("asks for two idle answers in a row, keeps the marker written, and gives up after half an hour", async () => {
    await withWorld({}, async (w) => {
      const answers = ["x", "", "x", "", ""];
      let asked = 0;
      w.idle = () => answers[asked++] ?? assert.fail("idle asked once too often");
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(asked, 5);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.deepEqual(said, [SWAP]);
      assert.equal(w.t, NOW + 20000, "it goes after the fifth answer");
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
    });
    await withWorld({ idle: () => "x" }, async (w) => {
      const seen = [];
      w.onSleep = (w) => seen.push({ age: w.t - markedAt(w), why: updatingWhy({ home: w.home, now: w.t }) });
      const { code, said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(code, 0);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting, TAKE_OVER_SAY.busy, "END busy"]);
      assert.deepEqual(said, ['{"next":"end"}']);
      assert.ok(seen.length >= 300, `${seen.length} looks`);
      assert.ok(seen.every(({ age, why }) => age >= 0 && age < 60000 && why === UPDATING), "the marker is written again at least once a minute");
      assert.ok(w.t >= NOW + TAKE_OVER_LIMIT_MS && w.t < NOW + TAKE_OVER_LIMIT_MS + TAKE_OVER_EVERY_MS, "it gives up at the half hour");
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(w.kicks, 1);
      assert.equal(existsSync(w.runFolder), false);
    });
  });

  it("a lock held by a live run is waited for; one whose holder is gone is taken", async () => {
    await withWorld({ alive: (pid, w) => pid !== 999 || w.t < NOW + 20000 }, async (w) => {
      writeFileSync(runLockFile(w.home), "999\n");
      const seen = [];
      w.onSleep = (w) => seen.push({ t: w.t, lock: readFileSync(runLockFile(w.home), "utf8") });
      const { said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.ok(seen.filter(({ t }) => t <= NOW + 20000).every(({ lock }) => lock === "999\n"), "a live run's lock is never taken");
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting]);
      assert.deepEqual(said, [SWAP]);
      assert.equal(w.t, NOW + 20000, "taken at the first look after its holder is gone");
      assert.equal(readFileSync(runLockFile(w.home), "utf8"), "4242\n");
    });
  });

  it("a newer copy put in place while it waited stops it, and lets go what it took", async () => {
    await withWorld({}, async (w) => {
      assert.ok(markUpdating({ home: w.home, now: NOW }));
      let landed = false;
      w.onSleep = (w) => {
        if (landed || w.t < NOW + 20000) return;
        landed = true;
        rmSync(updatingFile(w.home));
        writeFileSync(join(w.old, "Contents", "Info.plist"), JSON.stringify({ CFBundleIdentifier: BUNDLE_ID, CFBundleVersion: "6" }));
      };
      const { code, said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(code, 0);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting, TAKE_OVER_SAY.newer(6, 5), "END newer"]);
      assert.deepEqual(said, ['{"next":"end"}']);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(w.kicks, 1);
      assert.equal(existsSync(w.runFolder), false);
    });
    // A newer build that set the Mac up while it waited, as an update of a copy the settings name outside the two Applications
    // folders leaves it: the same.
    await withWorld({}, async (w) => {
      assert.ok(markUpdating({ home: w.home, now: NOW }));
      let landed = false;
      w.onSleep = (w) => {
        if (landed || w.t < NOW + 20000) return;
        landed = true;
        rmSync(updatingFile(w.home));
        writeFileSync(setUpFile(w.home), `${JSON.stringify({ version: 1, build: 7 })}\n`);
      };
      const { code, said, lines } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(code, 0);
      assert.deepEqual(lines, [TAKE_OVER_SAY.waiting, TAKE_OVER_SAY.newer(7, 5), "END newer"]);
      assert.deepEqual(said, ['{"next":"end"}']);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.equal(w.kicks, 1);
    });
  });

  it("refuses a development Mac, unreadable settings, a broken build, a step down and a stranger at the target, changing nothing", async () => {
    const cases = [
      { name: "a development Mac", set: (w) => writeSettings(w.home, { mode: "dev" }), lines: [TAKE_OVER_SAY.dev, "END dev"] },
      { name: "settings that cannot be read", set: (w) => writeFileSync(settingsFile(w.home), "{"), lines: [TAKE_OVER_SAY.settings, "END failed"] },
      {
        name: "a build file that cannot be read",
        set: (w) => {
          w.build = { ...BUILD, version: "", broken: true };
        },
        lines: [TAKE_OVER_SAY.broken, "END failed"]
      },
      {
        name: "a copy with no build file",
        set: (w) => {
          w.build = { mode: "dev" };
        },
        lines: [TAKE_OVER_SAY.broken, "END failed"]
      },
      { name: "a newer copy beside the old one", set: (w) => w.made(w.apps, "BRIMM Video Studio 2.app", { build: 6 }), lines: [TAKE_OVER_SAY.newer(6, 5), "END newer"] },
      { name: "a newer copy in the home's own Applications", set: (w) => w.made(join(w.home, "Applications"), APP_FILE, { build: 6 }), lines: [TAKE_OVER_SAY.newer(6, 5), "END newer"] },
      {
        name: "a Mac last set up by a newer build, from a copy outside Applications",
        set: (w) => {
          // The settings name a copy in Downloads, build 7, which is never read: the record of the build that set the Mac up stands for it.
          const away = w.made(join(w.home, "Downloads"), APP_FILE, { build: 7 });
          writeSettings(w.home, { checkout: w.studioIn(away) });
          writeFileSync(setUpFile(w.home), `${JSON.stringify({ version: 1, build: 6 })}\n`);
        },
        lines: [TAKE_OVER_SAY.newer(6, 5), "END newer"],
        away: true
      },
      {
        name: "a stranger at the target",
        set: (w) => writeFileSync(join(w.old, "Contents", "Info.plist"), JSON.stringify({ CFBundleIdentifier: "com.other", CFBundleVersion: "4" })),
        lines: [TAKE_OVER_SAY.notStudio("Applications"), "END failed"]
      },
      {
        name: "a link at the target",
        set: (w) => {
          rmSync(w.old, { recursive: true });
          symlinkSync(w.made(join(w.home, "Downloads"), APP_FILE, { build: 4 }), w.old);
        },
        lines: [TAKE_OVER_SAY.notStudio("Applications"), "END failed"],
        away: true
      }
    ];
    for (const c of cases) {
      await withWorld({}, async (w) => {
        c.set(w);
        const before = treeOf(w.apps);
        const { code, said, lines, ran } = await w.go(["begin", "--holder", "4242"]);
        assert.equal(code, 0, c.name);
        assert.deepEqual(said, ['{"next":"end"}'], c.name);
        assert.deepEqual(lines, c.lines, c.name);
        assert.equal(existsSync(updatingFile(w.home)), false, `${c.name}: no marker`);
        assert.equal(existsSync(runLockFile(w.home)), false, `${c.name}: no lock`);
        assert.deepEqual(launchctl(ran), [], c.name);
        assert.deepEqual(treeOf(w.apps), before, `${c.name}: Applications as it was`);
        assert.equal(w.kicks, 0, c.name);
        assert.equal(existsSync(w.runFolder), false, `${c.name}: its own folder goes after END`);
        if (c.away) {
          const downloads = join(w.home, "Downloads");
          assert.deepEqual(ran.filter((call) => call.some((word) => word.includes(downloads))), [], `${c.name}: nothing under Downloads is read`);
        }
      });
    }
  });

  it("removes earlier runs' folders and keeps its own and the rest", async () => {
    await withWorld({}, async (w) => {
      const install = installRoot(w.home);
      for (const name of ["3-1-1", "5-77-2", "9-12-34"]) w.made(join(install, name), APP_FILE, { build: Number(name.split("-")[0]) });
      mkdirSync(join(install, "get-studio.lock"));
      writeFileSync(join(install, "get-studio.lock", "pid"), "77\n");
      writeFileSync(join(install, "com.thebrimm.take-over.plist"), "<plist/>\n");
      writeFileSync(join(install, "take-over.log"), "a line\n");
      // A link named as a run's folder is taken away, and what it leads to is left as it is.
      const elsewhere = join(w.root, "elsewhere");
      mkdirSync(elsewhere);
      writeFileSync(join(elsewhere, "kept"), "kept\n");
      symlinkSync(elsewhere, join(install, "8-1-1"));
      const { said } = await w.go(["begin", "--holder", "4242"]);
      assert.deepEqual(said, [SWAP]);
      assert.deepEqual(readdirSync(install).sort(), ["5-4242-1", "com.thebrimm.take-over.plist", "get-studio.lock", "take-over.log"]);
      assert.equal(readFileSync(join(install, "get-studio.lock", "pid"), "utf8"), "77\n");
      assert.equal(readFileSync(join(install, "com.thebrimm.take-over.plist"), "utf8"), "<plist/>\n");
      assert.equal(readFileSync(join(install, "take-over.log"), "utf8"), "a line\n");
      assert.equal(readFileSync(join(elsewhere, "kept"), "utf8"), "kept\n");
      assert.ok(existsSync(join(w.ownApp, "Contents", "Info.plist")), "its own copy is there for the swap");
    });
  });

  it("any other words say how it is called and end with 2", async () => {
    await withWorld({}, async (w) => {
      const words = [
        [],
        ["may"],
        ["begin"],
        ["begin", "--holder", "x"],
        ["start"],
        ["begin", "--holder", "1"],
        ["begin", "--holder", "0"],
        ["begin", "--holder", "-4242"],
        ["begin", "--holder", "42.5"],
        ["begin", "--holder"],
        ["may", "--holder", "4242", "--updates", "proven"],
        ["may", "--holder", "4242", "--updates"],
        ["begin", "--holder", "4242", "now"],
        ["--holder", "4242", "begin"]
      ];
      for (const argv of words) {
        const { code, said, errors, ran } = await w.go(argv);
        assert.equal(code, 2, JSON.stringify(argv));
        assert.deepEqual(errors, [USAGE], JSON.stringify(argv));
        assert.deepEqual(said, [], JSON.stringify(argv));
        assert.deepEqual(ran, [], JSON.stringify(argv));
      }
      assert.equal(existsSync(resultFile(w.home)), false);
      assert.equal(existsSync(updatingFile(w.home)), false);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.ok(existsSync(w.ownApp), "nothing is removed");
    });
  });

  it("the program refuses a home of its own", () => {
    const home = mkdtempSync(join(tmpdir(), "take-over-home-"));
    try {
      const ran = spawnSync(process.execPath, [TAKE_OVER, "begin", "--holder", "4242"], {
        env: { PATH: process.env.PATH, HOME: home, BRIMM_VIDEO_HOME: home },
        encoding: "utf8",
        timeout: 30000
      });
      assert.equal(ran.status, 2, ran.stderr);
      assert.equal(ran.stderr, "The take-over works only on this Mac's own home, so nothing was changed.\n");
      assert.equal(ran.stdout, "");
      assert.deepEqual(readdirSync(home), [], "nothing is made in the home");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("ends on TERM, HUP and INT, each with 128 and its number, and only the program's own start installs the handlers", async () => {
    assert.deepEqual(ENDING_SIGNALS, [["SIGTERM", 143], ["SIGHUP", 129], ["SIGINT", 130]]);
    const count = () => Object.fromEntries(ENDING_SIGNALS.map(([signal]) => [signal, process.listenerCount(signal)]));
    const before = count();
    await withWorld({}, async (w) => {
      await w.go(["may", "--holder", "4242"]);
      await w.go(["begin", "--holder", "4242"]);
    });
    assert.deepEqual(count(), before, "a test that calls takeOverMain installs none");
    const source = readFileSync(TAKE_OVER, "utf8");
    const start = source.slice(source.indexOf("if (isMain(import.meta.url)) {"));
    assert.match(start, /\n\s+hold: holdSignals\(\),\n/, "the program's own start gives every phase the hold");
    assert.ok(start.indexOf("holdSignals()") > start.indexOf("} else {"), "and only once it has refused a home of its own");
  });

  it("the handlers end at once, letting go first, while a phase lets them, and else only note the signal", async () => {
    const dir = mkdtempSync(join(tmpdir(), "take-over-signal-"));
    const children = [];
    try {
      // The program's own handlers, in a node of their own. With "now", the hold lets go at once (it writes let-go); with "later" it
      // only notes, and the script itself, looking every twenty milliseconds, writes the code it noted and ends with 0.
      const script = join(dir, "start.mjs");
      writeFileSync(script, [
        'import { writeFileSync } from "node:fs";',
        `import { holdSignals } from ${JSON.stringify(pathToFileURL(TAKE_OVER).href)};`,
        "const [how, ready, out] = process.argv.slice(2);",
        "const hold = holdSignals();",
        'if (how === "now") hold.atOnce = () => writeFileSync(out, "let go");',
        "setInterval(() => {",
        "  if (hold.code === null) return;",
        "  writeFileSync(out, `noted ${hold.code}`);",
        "  process.exit(0);",
        "}, 20);",
        'writeFileSync(ready, "");',
        ""
      ].join("\n"));
      for (const how of ["now", "later"]) {
        for (const [signal, code] of ENDING_SIGNALS) {
          const ready = join(dir, `${how}-${signal}.ready`);
          const out = join(dir, `${how}-${signal}.out`);
          const child = spawn(process.execPath, [script, how, ready, out], { env: { PATH: "/usr/bin:/bin" }, stdio: ["ignore", "pipe", "pipe"] });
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
          child.kill(signal);
          const name = `${how} ${signal}`;
          assert.deepEqual(await ended, how === "now" ? [code, null] : [0, null], name);
          assert.equal(readFileSync(out, "utf8"), how === "now" ? "let go" : `noted ${code}`, name);
          assert.equal(seen.out, "", name);
          assert.equal(seen.err, "", name);
        }
      }
    } finally {
      for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a signal during begin's wait ends it at once with 128 and its number, letting go only what it took, and changes nothing", async () => {
    // A busy Mac: its own marker written, the lock not taken. TERM comes at the fourth look: the run ends with 143, its marker is
    // taken away (the import's job asked to look), and it writes no END.
    await withWorld({ idle: () => "Something is at work." }, async (w) => {
      const s = holdOf(w);
      const before = treeOf(w.apps);
      w.onSleep = (w) => {
        if (w.t >= NOW + 3 * TAKE_OVER_EVERY_MS) s.handlers.SIGTERM();
      };
      await assert.rejects(w.go(["begin", "--holder", "4242"]), { message: "exit 143" });
      assert.deepEqual(s.exits, [143]);
      assert.equal(w.t, NOW + 3 * TAKE_OVER_EVERY_MS, "it ended at that look");
      assert.deepEqual(linesOf(w), [TAKE_OVER_SAY.waiting], "no END");
      assert.equal(existsSync(updatingFile(w.home)), false, "its own marker taken away");
      assert.equal(w.kicks, 1);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.deepEqual(treeOf(w.apps), before);
      assert.ok(existsSync(w.ownApp), "nothing is removed");
    });
    // Another's marker live, so its own is never written: HUP ends the wait with 129, and the other's marker is as its owner wrote
    // it, with the import's job not asked to look.
    await withWorld({}, async (w) => {
      assert.ok(markUpdating({ home: w.home, now: NOW }));
      const theirs = readFileSync(updatingFile(w.home), "utf8");
      const s = holdOf(w);
      w.onSleep = () => s.handlers.SIGHUP();
      await assert.rejects(w.go(["begin", "--holder", "4242"]), { message: "exit 129" });
      assert.deepEqual(s.exits, [129]);
      assert.equal(readFileSync(updatingFile(w.home), "utf8"), theirs);
      assert.equal(markedAt(w), NOW, "the other's marker is not written over");
      assert.equal(w.kicks, 0);
      assert.equal(existsSync(runLockFile(w.home)), false);
      assert.deepEqual(linesOf(w), [TAKE_OVER_SAY.waiting], "no END");
    });
    // A begin with no signal: the hold is never used, and the swap is next.
    await withWorld({}, async (w) => {
      const s = holdOf(w);
      const { code, said } = await w.go(["begin", "--holder", "4242"]);
      assert.equal(code, 0);
      assert.deepEqual(said, [SWAP]);
      assert.deepEqual(s.exits, []);
      assert.equal(w.hold.code, null);
    });
  });

  // may is synchronous, so a signal that comes during it is handled only once it has returned: the hold it set must still end the
  // run then, with its code, so that the Swift half starts no later phase (review5 TO-5).
  it("a signal during may ends the run at once with its code, whatever may said", async () => {
    for (const [signal, code] of ENDING_SIGNALS) {
      for (const dev of [false, true]) {
        await withWorld({}, async (w) => {
          if (dev) writeSettings(w.home, { mode: "dev" });
          const s = holdOf(w);
          const { said } = await w.go(["may", "--holder", "4242"]);
          assert.deepEqual(said, [dev ? '{"next":"end"}' : '{"next":"begin"}']);
          assert.throws(() => s.handlers[signal](), { message: `exit ${code}` }, `${signal} after may${dev ? " refused" : ""}`);
          assert.deepEqual(s.exits, [code]);
          assert.equal(existsSync(updatingFile(w.home)), false, "no marker");
          assert.equal(existsSync(runLockFile(w.home)), false, "no lock");
        });
      }
    }
  });

  it("the first signal's code is the one kept, whatever comes after it", async () => {
    // Only noted (no phase lets the handlers end the run): a later signal never changes the code.
    const handlers = {};
    const hold = holdSignals({ on: (signal, f) => (handlers[signal] = f), exit: () => assert.fail("nothing ends the run at once") });
    handlers.SIGTERM();
    handlers.SIGINT();
    handlers.SIGHUP();
    assert.equal(hold.code, 143);
    // Ending the run at once, after one was noted: the code is the first's.
    const exits = [];
    const later = holdSignals({ on: (signal, f) => (handlers[signal] = f), exit: (code) => exits.push(code) });
    handlers.SIGHUP();
    later.atOnce = () => {};
    handlers.SIGINT();
    assert.deepEqual(exits, [129]);
    assert.equal(later.code, 129);
  });
});

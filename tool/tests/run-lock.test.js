// run-lock.js keeps one setup, repair, update, Studio Check or Uninstall at work on a Mac at a time: run.lock, in Studio's support
// folder, names the process that holds it. It runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir, uptime } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RUN_LOCK_BUSY, RUN_LOCK_EVERY_MS, RUN_LOCK_FRESH_MS, RUN_LOCK_LIMIT_MS, RUN_LOCK_WAIT, releaseRunLock, runLockFile, runLockHolder, takeRunLock, waitForRun } from "../run-lock.js";
import { UPDATING } from "../busy.js";
import { settingsFile } from "../settings.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUN_LOCK = join(TOOL, "run-lock.js");
const USAGE = "Say: node run-lock.js run <program> [<argument>...]\n";
const NOW = Date.parse("2026-12-02T10:00:00.000Z");

/** Run `body` with a home of its own, removed after. */
function withHome(body) {
  const home = mkdtempSync(join(tmpdir(), "run-lock-"));
  try {
    return body(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** Writes `text` as the lock, the support folder made first. */
function writeLock(home, text) {
  mkdirSync(dirname(runLockFile(home)), { recursive: true });
  writeFileSync(runLockFile(home), text);
}

/** Sets the lock's file time `ms` before now. */
function setTimeBack(home, ms) {
  setTimeTo(home, Date.now() - ms);
}

/** Sets the lock's file time to `ms`, a time in ms. */
function setTimeTo(home, ms) {
  utimesSync(runLockFile(home), new Date(ms), new Date(ms));
}

/** This Mac's last boot, in ms. */
const bootedAt = () => Date.now() - uptime() * 1000;

/** A live process of this user's that sleeps: the caller kills it. */
const sleeper = () => spawn("/bin/sleep", ["30"], { stdio: "ignore" });

/** Whether process 1 is another user's, as launchd (or init) is to any user but root. */
const OTHER_USER = (() => {
  try {
    process.kill(1, 0);
    return false;
  } catch (e) {
    return e.code === "EPERM";
  }
})();

/** Run `body`, which is async, with a home of its own, removed after. */
async function withHomeAsync(body) {
  const home = mkdtempSync(join(tmpdir(), "run-lock-"));
  try {
    return await body(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** The environment `node run-lock.js` is run with: a home and a temp folder of its own. */
function cliEnv(home) {
  const temp = join(home, "its temp folder");
  mkdirSync(temp, { recursive: true });
  return { BRIMM_VIDEO_HOME: home, HOME: home, PATH: "/usr/bin:/bin", TMPDIR: temp };
}

/** Runs `node run-lock.js` with `words`, with a home and a temp folder of its own. */
function runCli(home, words) {
  return spawnSync(process.execPath, [RUN_LOCK, ...words], { env: cliEnv(home), encoding: "utf8" });
}

/** The same, without holding this process while it waits: { status, stdout, stderr }. `load`, when given, is a module node loads
    first (--import). */
async function runCliAsync(home, words, { load } = {}) {
  const child = spawn(process.execPath, [...(load ? ["--import", load] : []), RUN_LOCK, ...words], { env: cliEnv(home), stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const [status] = await once(child, "close");
  return { status, stdout, stderr };
}

/** Whether process `pid` is running, whoever's it is. */
function holderAliveHere(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** Writes a module for node to load before run-lock.js (--import) that writes a file when run-lock.js first sleeps: once it has noted
    the program that started it and found the lock held, so that its wait has begun. It changes nothing else of what run-lock.js does.
    Gives { load }, the module's URL, and { began }, the file it writes. A test waits for that file rather than for a fixed time, which
    a loaded runner could outlast. */
function beganTeller(home) {
  const began = join(home, "began to wait");
  const file = join(home, "tell.mjs");
  writeFileSync(file, [
    'import { writeFileSync } from "node:fs";',
    "const wait = Atomics.wait;",
    "Atomics.wait = (...args) => {",
    "  Atomics.wait = wait;",
    `  writeFileSync(${JSON.stringify(began)}, "");`,
    "  return wait.apply(Atomics, args);",
    "};",
    ""
  ].join("\n"));
  return { load: pathToFileURL(file).href, began };
}

/** Whether `file` is there within `ms`. */
async function cameWithin(file, ms) {
  const until = Date.now() + ms;
  while (!existsSync(file)) {
    if (Date.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return true;
}

/** Whether process `pid` ends within `ms`. */
async function endsWithin(pid, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (!holderAliveHere(pid)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return !holderAliveHere(pid);
}

/** A fake clock and a sleep that moves it on, noting each sleep. */
function fakeClock() {
  const clock = { t: NOW, slept: [] };
  clock.now = () => clock.t;
  clock.sleep = (ms) => {
    clock.t += ms;
    clock.slept.push(ms);
  };
  return clock;
}

describe("the one-run lock", () => {
  it("names run.lock in Studio's support folder, and says its two sentences", () => {
    withHome((home) => assert.equal(runLockFile(home), join(dirname(settingsFile(home)), "run.lock")));
    assert.equal(RUN_LOCK_EVERY_MS, 5000);
    assert.equal(RUN_LOCK_LIMIT_MS, 1800000);
    assert.equal(RUN_LOCK_WAIT, "Another setup, repair or update of BRIMM Video Studio is under way on this Mac. This one goes on once it has finished.");
    assert.equal(RUN_LOCK_BUSY, "A setup, repair or update of BRIMM Video Studio is under way on this Mac, so nothing was stopped. Try again once it has finished.");
  });

  it("a lock is taken, holds its holder's process number, and only its holder lets it go", () => {
    withHome((home) => {
      assert.deepEqual(takeRunLock({ home, pid: 4242, alive: () => true }), { taken: true });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4242\n");
      assert.deepEqual(takeRunLock({ home, pid: 4343, alive: () => true }), { taken: false, holder: 4242 });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4242\n");
      assert.equal(runLockHolder({ home, pid: 4343, alive: () => true }), 4242);
      // Its own lock is no other holder, and taking it again is taken.
      assert.equal(runLockHolder({ home, pid: 4242, alive: () => true }), 0);
      assert.deepEqual(takeRunLock({ home, pid: 4242, alive: () => true }), { taken: true });
      releaseRunLock({ home, pid: 4343 });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4242\n");
      releaseRunLock({ home, pid: 4242 });
      assert.equal(existsSync(runLockFile(home)), false);
      // No lock: none holds it, and letting it go is no fault.
      assert.equal(runLockHolder({ home, pid: 4343, alive: () => true }), 0);
      releaseRunLock({ home, pid: 4242 });
      assert.deepEqual(readdirSync(dirname(runLockFile(home))), []);
    });
  });

  it("a lock whose holder is gone is taken at once", () => {
    withHome((home) => {
      writeLock(home, "4242\n");
      assert.equal(runLockHolder({ home, pid: 4343, alive: (p) => p !== 4242 }), 0);
      assert.deepEqual(takeRunLock({ home, pid: 4343, alive: (p) => p !== 4242 }), { taken: true });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4343\n");
      // A lock whose text is not a process number, older than RUN_LOCK_FRESH_MS, was left by a run that died.
      writeLock(home, "half");
      setTimeBack(home, RUN_LOCK_FRESH_MS + 1000);
      assert.equal(runLockHolder({ home, pid: 4343, alive: () => true }), 0);
      assert.deepEqual(takeRunLock({ home, pid: 4343, alive: () => true }), { taken: true });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4343\n");
      // No temp or stale file is left beside it.
      assert.deepEqual(readdirSync(dirname(runLockFile(home))), ["run.lock"]);
    });
  });

  it("a lock whose text is not a process number is held while it is fresh, by nobody known", () => {
    assert.equal(RUN_LOCK_FRESH_MS, 10000);
    for (const text of ["", "half", "12ab\n"]) {
      withHome((home) => {
        // A run that has just made the lock may not yet have written its number into it.
        writeLock(home, text);
        assert.deepEqual(takeRunLock({ home, pid: 4343, alive: () => true }), { taken: false, holder: 0 }, JSON.stringify(text));
        assert.equal(runLockHolder({ home, pid: 4343, alive: () => true }), 0);
        assert.equal(readFileSync(runLockFile(home), "utf8"), text);
        // Older than RUN_LOCK_FRESH_MS, it is taken over.
        setTimeBack(home, RUN_LOCK_FRESH_MS + 1000);
        assert.deepEqual(takeRunLock({ home, pid: 4343, alive: () => true }), { taken: true }, JSON.stringify(text));
        assert.equal(readFileSync(runLockFile(home), "utf8"), "4343\n");
        assert.deepEqual(readdirSync(dirname(runLockFile(home))), ["run.lock"]);
      });
    }
  });

  it("a lock naming a live process of this user holds; one naming another user's process, root's among them, does not", { skip: OTHER_USER ? false : "process 1 is this user's own here" }, () => {
    withHome((home) => {
      const child = sleeper();
      try {
        writeLock(home, `${child.pid}\n`);
        assert.equal(runLockHolder({ home, pid: 4343 }), child.pid);
        assert.deepEqual(takeRunLock({ home, pid: 4343 }), { taken: false, holder: child.pid });
        assert.equal(readFileSync(runLockFile(home), "utf8"), `${child.pid}\n`);
      } finally {
        child.kill();
      }
      // Process 1 is launchd's (or init's): no run of this user's can hold it, so its number in the lock was left by a run that died.
      writeLock(home, "1\n");
      assert.equal(runLockHolder({ home, pid: 4343 }), 0);
      assert.deepEqual(takeRunLock({ home, pid: 4343 }), { taken: true });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4343\n");
    });
  });

  it("a lock written before this Mac's last boot was left by a run that died, whoever has its number now", () => {
    withHome((home) => {
      const child = sleeper();
      try {
        // An hour before the boot: taken, though its number is a live process of this user's, and whatever `alive` says.
        writeLock(home, `${child.pid}\n`);
        setTimeTo(home, bootedAt() - 3600000);
        assert.equal(runLockHolder({ home, pid: 4343 }), 0);
        assert.equal(runLockHolder({ home, pid: 4343, alive: () => true }), 0);
        assert.deepEqual(takeRunLock({ home, pid: 4343, alive: () => true }), { taken: true });
        assert.equal(readFileSync(runLockFile(home), "utf8"), "4343\n");
        assert.deepEqual(readdirSync(dirname(runLockFile(home))), ["run.lock"]);
        // Half a minute before the boot is within the clock's margin: it still holds while its holder lives.
        writeLock(home, `${child.pid}\n`);
        setTimeTo(home, bootedAt() - 30000);
        assert.equal(runLockHolder({ home, pid: 4343 }), child.pid);
        assert.deepEqual(takeRunLock({ home, pid: 4343 }), { taken: false, holder: child.pid });
      } finally {
        child.kill();
      }
    });
  });

  it("a lock another run took while this one judged the old one stale is put back, and not taken", () => {
    withHome((home) => {
      writeLock(home, "4242\n");
      // Holder 4242 is asked about between the look at the lock and its rename: just then another run (5151) takes the lock.
      const alive = (p) => {
        if (p === 4242) {
          rmSync(runLockFile(home));
          writeLock(home, "5151\n");
          return false;
        }
        return true;
      };
      assert.deepEqual(takeRunLock({ home, pid: 4343, alive }), { taken: false, holder: 5151 });
      assert.equal(readFileSync(runLockFile(home), "utf8"), "5151\n");
      assert.deepEqual(readdirSync(dirname(runLockFile(home))), ["run.lock"]);
    });
  });

  it("the support folder is made when it is not there", () => {
    withHome((home) => {
      assert.equal(existsSync(dirname(runLockFile(home))), false);
      assert.deepEqual(takeRunLock({ home, pid: 4242, alive: () => true }), { taken: true });
      assert.deepEqual(readdirSync(dirname(runLockFile(home))), ["run.lock"]);
    });
  });

  it("run waits for no lock, runs the program, ends with its status and lets the lock go", () => {
    withHome((home) => {
      const ran = runCli(home, ["run", "/bin/sh", "-c", "exit 3"]);
      assert.equal(ran.status, 3, ran.stderr);
      assert.equal(ran.stderr, "");
      assert.equal(existsSync(runLockFile(home)), false);
    });
    withHome((home) => {
      // The program sees a lock that names the run-lock process, not itself.
      const ran = runCli(home, ["run", "/bin/sh", "-c", `cat '${runLockFile(home)}'; echo $$`]);
      assert.equal(ran.status, 0, ran.stderr);
      const [lock, own] = ran.stdout.trim().split("\n");
      assert.match(lock, /^\d+$/);
      assert.equal(Number(lock), ran.pid);
      assert.notEqual(lock, own);
      assert.equal(existsSync(runLockFile(home)), false);
    });
  });

  it("run waits for a live marker too, and gives up after the limit", () => {
    withHome((home) => {
      // A live holder that never lets go: it gives up after the limit, and the holder's lock is left.
      writeLock(home, "4242\n");
      const clock = fakeClock();
      assert.equal(waitForRun({ home, pid: 5151, alive: () => true, now: clock.now, sleep: clock.sleep, limitMs: 12000, updating: () => "" }), false);
      assert.deepEqual(clock.slept, [5000, 5000, 5000]);
      assert.equal(readFileSync(runLockFile(home), "utf8"), "4242\n");
    });
    withHome((home) => {
      // No lock, and a marker live for ten seconds: it goes on after two sleeps, holding the lock.
      const clock = fakeClock();
      const updating = (at) => (at < NOW + 10000 ? UPDATING : "");
      assert.equal(waitForRun({ home, pid: 5151, alive: () => true, now: clock.now, sleep: clock.sleep, updating }), true);
      assert.deepEqual(clock.slept, [5000, 5000]);
      assert.equal(readFileSync(runLockFile(home), "utf8"), "5151\n");
    });
    withHome((home) => {
      // A marker that stays live: it gives up, and leaves no lock, since it lets it go before each sleep.
      const clock = fakeClock();
      const held = [];
      const sleep = (ms) => {
        held.push(existsSync(runLockFile(home)));
        clock.sleep(ms);
      };
      assert.equal(waitForRun({ home, pid: 5151, alive: () => true, now: clock.now, sleep, limitMs: 12000, updating: () => UPDATING }), false);
      assert.deepEqual(clock.slept, [5000, 5000, 5000]);
      assert.deepEqual(held, [false, false, false]);
      assert.equal(existsSync(runLockFile(home)), false);
    });
    withHome((home) => {
      // The holder lets go during the second sleep.
      writeLock(home, "4242\n");
      const clock = fakeClock();
      let gone = false;
      const sleep = (ms) => {
        clock.sleep(ms);
        if (clock.slept.length === 2) gone = true;
      };
      assert.equal(waitForRun({ home, pid: 5151, alive: (p) => !(p === 4242 && gone), now: clock.now, sleep, updating: () => "" }), true);
      assert.deepEqual(clock.slept, [5000, 5000]);
      assert.equal(readFileSync(runLockFile(home), "utf8"), "5151\n");
    });
  });

  it("run ends with the program's own fault: 127 for one that cannot be started, 128 and the signal for one a signal ended", () => {
    withHome((home) => {
      const ran = runCli(home, ["run", join(home, "no such program")]);
      assert.equal(ran.status, 127, ran.stderr);
      assert.equal(ran.stdout, "");
      assert.equal(existsSync(runLockFile(home)), false);
    });
    withHome((home) => {
      const ran = runCli(home, ["run", "/bin/sh", "-c", "kill -TERM $$"]);
      assert.equal(ran.status, 143, ran.stderr);
      assert.equal(existsSync(runLockFile(home)), false);
    });
  });

  it("run whose lock cannot be taken says so on stderr, ends with 1 and runs nothing", () => {
    withHome((home) => {
      // A file where the support folder would be.
      mkdirSync(dirname(dirname(runLockFile(home))), { recursive: true });
      writeFileSync(dirname(runLockFile(home)), "");
      const ran = runCli(home, ["run", "/bin/sh", "-c", `touch '${join(home, "ran")}'`]);
      assert.equal(ran.status, 1);
      assert.equal(ran.stderr, "The one-run lock of BRIMM Video Studio could not be taken on this Mac.\n");
      assert.equal(ran.stdout, "");
      assert.equal(existsSync(join(home, "ran")), false);
    });
  });

  it("run asks again whether this Mac is at work once it has waited, and a Mac at work is told so and nothing is run", async () => {
    await withHomeAsync(async (home) => {
      const temp = join(home, "its temp folder");
      mkdirSync(temp, { recursive: true });
      // An import holds its lock: a live process (this test's own), written now.
      writeFileSync(join(temp, "brimm-transcribe-0123456789abcdef.lock"), String(process.pid));
      const ran = join(home, "ran");
      // Without a wait nothing is asked: Uninstall asked a moment before.
      assert.equal(runCli(home, ["run", "/bin/sh", "-c", `touch '${ran}'`]).status, 0);
      assert.equal(existsSync(ran), true);
      rmSync(ran);
      // After a wait for a run that held the lock, an import that started meanwhile is said, and install.sh --remove never runs. The
      // run that held it ends only once run-lock.js has begun to wait for it.
      const holder = sleeper();
      let cli;
      try {
        writeLock(home, `${holder.pid}\n`);
        const { load, began } = beganTeller(home);
        const going = runCliAsync(home, ["run", "/bin/sh", "-c", `touch '${ran}'`], { load });
        assert.equal(await cameWithin(began, 30000), true, "run-lock.js never began to wait");
        holder.kill();
        await once(holder, "exit");
        cli = await going;
      } finally {
        holder.kill();
      }
      assert.equal(cli.status, 75, cli.stderr);
      assert.match(cli.stdout, /^An import is at work: it holds its lock \(process \d+\)\.\n$/);
      assert.equal(existsSync(ran), false);
      assert.equal(existsSync(runLockFile(home)), false);
    });
  });

  it("run ends, holding nothing and running nothing, once the program that started it has gone", async () => {
    await withHomeAsync(async (home) => {
      const holder = spawn("/bin/sleep", ["30"], { stdio: "ignore" });
      let orphan = 0;
      try {
        writeLock(home, `${holder.pid}\n`);
        const temp = join(home, "its temp folder");
        mkdirSync(temp, { recursive: true });
        const ran = join(home, "ran");
        // A window that quit: the shell that started run-lock.js ends once run-lock.js has begun to wait (or after thirty seconds at
        // the most), and run-lock.js is left waiting.
        const { load, began } = beganTeller(home);
        const shell = `"$0" --import "$2" "$1" run /bin/sh -c "touch '${ran}'" >/dev/null 2>&1 </dev/null & echo $!; i=0; while [ ! -e "$3" ] && [ $i -lt 300 ]; do sleep 0.1; i=$((i+1)); done`;
        const started = spawnSync("/bin/sh", ["-c", shell, process.execPath, RUN_LOCK, load, began], { env: { BRIMM_VIDEO_HOME: home, HOME: home, PATH: "/usr/bin:/bin", TMPDIR: temp }, encoding: "utf8" });
        orphan = Number(started.stdout.trim());
        assert.ok(orphan > 0, started.stderr);
        assert.equal(existsSync(began), true, "run-lock.js never began to wait");
        const gone = await endsWithin(orphan, RUN_LOCK_EVERY_MS * 2);
        assert.equal(gone, true, "run-lock.js was still waiting");
        assert.equal(existsSync(ran), false);
        assert.equal(readFileSync(runLockFile(home), "utf8"), `${holder.pid}\n`);
      } finally {
        holder.kill();
        if (orphan > 0 && holderAliveHere(orphan)) process.kill(orphan);
      }
    });
  });

  it("run with no program, or another word, says how it is called and ends with 2", () => {
    for (const words of [["run"], ["wait"], []]) {
      withHome((home) => {
        const ran = runCli(home, words);
        assert.equal(ran.status, 2, words.join(" "));
        assert.equal(ran.stderr, USAGE);
        assert.equal(ran.stdout, "");
        assert.deepEqual(readdirSync(home), ["its temp folder"]);
      });
    }
  });

  it("run with a home that is not a whole path is refused, and ends with 2", () => {
    const ran = spawnSync(process.execPath, [RUN_LOCK, "run", "/bin/sh", "-c", "exit 0"], { env: { BRIMM_VIDEO_HOME: "not/whole", PATH: "/usr/bin:/bin" }, encoding: "utf8" });
    assert.equal(ran.status, 2);
    assert.equal(ran.stderr, "BRIMM_VIDEO_HOME must be a whole path: not/whole.\n");
  });
});

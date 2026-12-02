// The one-run lock: one setup, repair, update, Studio Check or Uninstall of BRIMM Video Studio at work on a Mac at a time (design 5,
// "One run at a time"). Two of them at once could each change the launch agents, the settings or the app under the other. The lock is
// run.lock in Studio's support folder, beside settings.json, and its text is the holder's process number and a line feed. It is made
// only when it is not there (an exclusive create, its text in one write), so two runs never both take it. A run that has just made
// it may not yet have written its number, so a lock whose text is not a process number counts as held, by nobody known, for
// RUN_LOCK_FRESH_MS; older, it was left by a run that died. So was a lock whose holder is no live process of this user's, and one
// written before this Mac's last boot, whose number may since have gone to a process started at log-in: a restart or a power cut
// ends a holder without its letting go. Each is taken over at once. No wait for the lock is endless: `waitForRun` gives up after
// RUN_LOCK_LIMIT_MS. `node run-lock.js run <program> …` waits for the lock, and for an update under way (busy.js's marker), then runs
// the program holding it: Uninstall runs install.sh --remove through it, so that it never stops a setup, a repair or an update in
// the middle, which would leave the Mac half-installed. After a wait it asks again whether anything is at work (idleWhy), and ends
// with 75 and that line instead of running the program; it also ends with 75, running nothing, if the program that started it goes.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { constants, uptime } from "node:os";
import { dirname, join } from "node:path";
import { idleWhy, updatingWhy } from "./busy.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { settingsFile } from "./settings.js";

/** How often a wait for the lock looks again: five seconds. */
export const RUN_LOCK_EVERY_MS = 5000;

/** The longest a wait for the lock goes on: thirty minutes. */
export const RUN_LOCK_LIMIT_MS = 1800000;

/** How long a lock whose text is not a process number counts as held, by a run that has just made it and not yet written its
    number into it: ten seconds. Older, it was left by a run that died. */
export const RUN_LOCK_FRESH_MS = 10000;

/** What is said while a run waits for another to finish. */
export const RUN_LOCK_WAIT = "Another setup, repair or update of BRIMM Video Studio is under way on this Mac. This one goes on once it has finished.";

/** What is said when the wait gave up and nothing was done. */
export const RUN_LOCK_BUSY = "A setup, repair or update of BRIMM Video Studio is under way on this Mac, so nothing was stopped. Try again once it has finished.";

/** The command's usage line. */
const USAGE = "Say: node run-lock.js run <program> [<argument>...]";

/** The status `run` ends with when the wait gave up. */
const BUSY_STATUS = 75;

/** The lock: run.lock, in the folder settings.json is in. */
export const runLockFile = (home) => join(dirname(settingsFile(home)), "run.lock");

/** Whether an error says that a file or folder is not there. */
const notThere = (e) => e?.code === "ENOENT" || e?.code === "ENOTDIR";

/** A short random name part, so that two runs never pick one temp name. */
const random = () => randomBytes(6).toString("hex");

/** The process number a lock's text names, or 0 when the text is not a process number and a line feed (or only digits). */
const pidOf = (text) => (/^\d+\n?$/.test(text) && Number(text.trim()) > 0 ? Number(text.trim()) : 0);

/** The lock's text, or null when it is not there. Any other fault reads as "", which names no holder. */
function lockText(file) {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    return notThere(e) ? null : "";
  }
}

/** The lock at `file` as one look saw it: { text, at, ino }, its text, its file's time in ms and its file's number, or null when it
    is not there. A lock that cannot be read has the text "", and a time of 0 when even that cannot be told. */
function lockAt(file) {
  let fd;
  try {
    fd = openSync(file, "r");
  } catch (e) {
    return notThere(e) ? null : { text: "", at: 0, ino: -1 };
  }
  try {
    const { mtimeMs, ino } = fstatSync(fd);
    let text = "";
    try {
      text = readFileSync(fd, "utf8");
    } catch (e) {
      // A lock whose text cannot be read has its time all the same.
    }
    return { text, at: mtimeMs, ino };
  } catch (e) {
    return { text: "", at: 0, ino: -1 };
  } finally {
    closeSync(fd);
  }
}

/** How far before this Mac's last boot a lock's time must be to show that it was left by a run the restart, shutdown or power cut
    ended: a minute, on the safe side, since macOS moves the boot's time when the clock is stepped. */
const BOOT_MARGIN_MS = 60000;

/** This Mac's last boot, in ms: the clock less the time it has been up. */
const bootedAt = () => Date.now() - uptime() * 1000;

/**
 * Whether `pid` can hold the lock: a live process of this user's. Every run that takes the lock (the window's setup, repair or
 * update, upkeep, and Uninstall's run-lock.js) runs as this Mac's user, in that user's home, so a process of another user (kill
 * says EPERM), root's among them, never holds it: a number the lock names that has gone to one of them was left by a run that died.
 * run.js's isRunning, which counts EPERM as alive, stays as it is for the import's own lock.
 */
export function holderAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * What `lock` (lockAt's) says for a run of `pid`: { mine: true } when it names `pid`; { holder } when a live run holds it, `holder`
 * its process number, or 0 for a lock whose text is not a process number yet (a run that has just made it), younger than
 * RUN_LOCK_FRESH_MS; and { stale: true } when it was left by a run that died: its time is before this Mac's last boot, whatever
 * process has its number now and whatever `alive` says; its holder is gone; or its text is not a process number and it is older. A
 * time ahead of the clock counts as young only as far as RUN_LOCK_FRESH_MS.
 */
function judge(lock, pid, alive) {
  if (lock.at < bootedAt() - BOOT_MARGIN_MS) return { stale: true };
  const holder = pidOf(lock.text);
  if (!holder) return Math.abs(Date.now() - lock.at) < RUN_LOCK_FRESH_MS ? { holder: 0 } : { stale: true };
  if (holder === pid) return { mine: true };
  return alive(holder) ? { holder } : { stale: true };
}

/** The process number of a live holder of the lock other than `pid`, else 0, as for a lock whose text is not a process number yet.
    Never throws: a lock that cannot be read holds nothing. */
export function runLockHolder(options = {}) {
  try {
    const { home = studioHome(), pid = process.pid, alive = holderAlive } = options;
    const lock = lockAt(runLockFile(home));
    return lock ? (judge(lock, pid, alive).holder ?? 0) : 0;
  } catch (e) {
    return 0;
  }
}

/**
 * Takes the lock for `pid`: { taken: true }, or { taken: false, holder } while a live run holds it, `holder` 0 when the run is not
 * known yet. A lock that already names `pid` counts as taken. A lock left by a run that died is renamed aside, taken away, and the
 * lock tried once more. The support folder is made when it is not there. It throws only on a file-system error other than the lock
 * being there.
 */
export function takeRunLock(options = {}) {
  const { home = studioHome(), pid = process.pid, alive = holderAlive } = options;
  const file = runLockFile(home);
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, `${pid}\n`, { flag: "wx" });
      return { taken: true };
    } catch (e) {
      if (e?.code !== "EEXIST") throw e;
    }
    if (attempt === 1) break;
    const lock = lockAt(file);
    // The lock went between the create and the look: it is tried once more.
    if (lock === null) continue;
    const seen = judge(lock, pid, alive);
    if (seen.mine) return { taken: true };
    if (!seen.stale) return { taken: false, holder: seen.holder };
    const stale = join(dir, `.run.lock.${pid}.${random()}.stale`);
    try {
      renameSync(file, stale);
    } catch (e) {
      if (notThere(e)) continue;
      throw e;
    }
    // Another run may have taken the lock between the look and the rename. A lock renamed aside that is not the one judged is
    // renamed back when no lock is there, and is otherwise taken away. Without a link, one case stays open, in a moment no longer
    // than these few lines: should a third run take the lock between the rename and the put-back, one of those two runs goes on
    // believing it holds a lock that is no longer its own.
    const moved = lockAt(stale);
    if (moved === null || moved.ino !== lock.ino || moved.text !== lock.text) {
      try {
        if (moved !== null && !existsSync(file)) renameSync(stale, file);
        else rmSync(stale, { force: true });
      } catch (e) {
        rmSync(stale, { force: true });
      }
      break;
    }
    rmSync(stale, { force: true });
  }
  return { taken: false, holder: runLockHolder({ home, pid, alive }) };
}

/** Lets the lock go: it is taken away only when it names `pid`. Never throws. */
export function releaseRunLock(options = {}) {
  try {
    const { home = studioHome(), pid = process.pid } = options;
    const file = runLockFile(home);
    if (pidOf(lockText(file) ?? "") === pid) rmSync(file, { force: true });
  } catch (e) {
    // A lock that cannot be taken away names a process that will be gone, and is taken over then.
  }
}

/**
 * Waits until this process holds the lock and no update is under way: true then, holding the lock. It takes the lock first; while
 * busy.js's marker is live it lets the lock go before each `sleep(everyMs)` and takes it again after, so that the update can take
 * it. False when `limitMs` passed first, holding nothing. `sleep(ms)` is synchronous. It never throws but for takeRunLock's
 * file-system error.
 */
export function waitForRun(options = {}) {
  const {
    home = studioHome(),
    pid = process.pid,
    alive = holderAlive,
    now = Date.now,
    sleep,
    limitMs = RUN_LOCK_LIMIT_MS,
    everyMs = RUN_LOCK_EVERY_MS,
    updating = (t) => updatingWhy({ home, now: t })
  } = options;
  const start = now();
  for (;;) {
    if (takeRunLock({ home, pid, alive }).taken) {
      if (updating(now()) === "") return true;
      releaseRunLock({ home, pid });
    }
    if (now() - start >= limitMs) return false;
    sleep(everyMs);
  }
}

if (isMain(import.meta.url)) {
  const words = process.argv.slice(2);
  if (words[0] !== "run" || words.length < 2) {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  const refusal = homeRefusal();
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    process.exit(2);
  }
  const home = studioHome();
  const cell = new Int32Array(new SharedArrayBuffer(4));
  const parent = process.ppid;
  let waited = false;
  // A wait holds nothing while it sleeps. When the program that started this one has gone (a window that quit while it waited), the
  // wait ends there, running nothing: the Uninstall it was for would otherwise stop the agents later, after a Repair started since.
  const sleep = (ms) => {
    waited = true;
    Atomics.wait(cell, 0, 0, ms);
    if (process.ppid !== parent) process.exit(BUSY_STATUS);
  };
  let ready;
  try {
    ready = waitForRun({ home, sleep });
  } catch (e) {
    process.stderr.write("The one-run lock of BRIMM Video Studio could not be taken on this Mac.\n");
    process.exit(1);
  }
  if (!ready) {
    process.stdout.write(`${RUN_LOCK_BUSY}\n`);
    process.exit(BUSY_STATUS);
  }
  if (waited) {
    // Uninstall asked whether this Mac is at work before the wait, and something may have started since: the end of an update starts
    // the import's job. So it is asked again, and a Mac at work is told so and the program is not run, since Uninstall runs
    // install.sh --remove only when nothing is at work (the Mac app's design, 2026-11-09). A run with a home of its own
    // (BRIMM_VIDEO_HOME, as every test has) does not ask launchd about this Mac's own import job, as busy.js's kick does not.
    const why = idleWhy({ home, ...(process.env.BRIMM_VIDEO_HOME ? { agentPid: null } : {}) });
    if (why !== "") {
      releaseRunLock({ home });
      process.stdout.write(`${why}\n`);
      process.exit(BUSY_STATUS);
    }
  }
  let status = 1;
  try {
    const ran = spawnSync(words[1], words.slice(2), { stdio: "inherit" });
    if (ran.error) status = 127;
    else if (ran.signal) status = 128 + (constants.signals[ran.signal] ?? 0);
    else status = ran.status ?? 1;
  } finally {
    releaseRunLock({ home });
  }
  process.exit(status);
}

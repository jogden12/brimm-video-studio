// The one-run lock: one setup, repair, update, Studio Check or Uninstall of BRIMM Video Studio at work on a Mac at a time (design 5,
// "One run at a time"). Two of them at once could each change the launch agents, the settings or the app under the other. The lock is
// run.lock in Studio's support folder, beside settings.json, and its text is the holder's process number and a line feed. It is
// written to a temp name beside it and linked into place, so a lock is never half-written and two runs never both take it. A lock
// whose holder is gone, or whose text cannot be read, was left by a run that died, and is taken over at once. No wait for it is
// endless: `waitForRun` gives up after RUN_LOCK_LIMIT_MS. `node run-lock.js run <program> …` waits for the lock, and for an update
// under way (busy.js's marker), then runs the program holding it: Uninstall runs install.sh --remove through it, so that it never
// stops a setup, a repair or an update in the middle, which would leave the Mac half-installed.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { constants } from "node:os";
import { dirname, join } from "node:path";
import { updatingWhy } from "./busy.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { isRunning } from "./run.js";
import { settingsFile } from "./settings.js";

/** How often a wait for the lock looks again: five seconds. */
export const RUN_LOCK_EVERY_MS = 5000;

/** The longest a wait for the lock goes on: thirty minutes. */
export const RUN_LOCK_LIMIT_MS = 1800000;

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

/** The process number of a live holder of the lock other than `pid`, else 0. Never throws: a lock that cannot be read holds nothing. */
export function runLockHolder(options = {}) {
  try {
    const { home = studioHome(), pid = process.pid, alive = isRunning } = options;
    const holder = pidOf(lockText(runLockFile(home)) ?? "");
    return holder && holder !== pid && alive(holder) ? holder : 0;
  } catch (e) {
    return 0;
  }
}

/**
 * Takes the lock for `pid`: { taken: true }, or { taken: false, holder } while a live process holds it. A lock that already names
 * `pid` counts as taken. A lock whose holder is gone, or whose text is not a process number, is renamed aside, taken away, and the
 * lock tried once more. The support folder is made when it is not there. It throws only on a file-system error other than the lock
 * being there.
 */
export function takeRunLock(options = {}) {
  const { home = studioHome(), pid = process.pid, alive = isRunning } = options;
  const file = runLockFile(home);
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true });
  const temp = join(dir, `.run.lock.${pid}.${random()}.tmp`);
  try {
    writeFileSync(temp, `${pid}\n`);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        linkSync(temp, file);
        return { taken: true };
      } catch (e) {
        if (e?.code !== "EEXIST") throw e;
      }
      if (attempt === 1) break;
      const text = lockText(file);
      // The lock went between the link and the read: it is tried once more.
      if (text === null) continue;
      const holder = pidOf(text);
      if (holder === pid) return { taken: true };
      if (holder && alive(holder)) return { taken: false, holder };
      const stale = join(dir, `.run.lock.${pid}.${random()}.stale`);
      try {
        renameSync(file, stale);
      } catch (e) {
        if (notThere(e)) continue;
        throw e;
      }
      // Another run may have taken the lock between the read and the rename: a lock that is not the one judged left is put back.
      if (lockText(stale) !== text) {
        try {
          linkSync(stale, file);
        } catch (e) {
          // A lock taken by yet another run in the meantime stays.
        }
        rmSync(stale, { force: true });
        break;
      }
      rmSync(stale, { force: true });
    }
    return { taken: false, holder: runLockHolder({ home, pid, alive }) };
  } finally {
    rmSync(temp, { force: true });
  }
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
    alive = isRunning,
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
  const sleep = (ms) => Atomics.wait(cell, 0, 0, ms);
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

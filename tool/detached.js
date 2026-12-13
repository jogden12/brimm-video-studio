// Long commands run detached. Claude Code stops a command after a few minutes, and an episode's long work (bringing its files
// over, phase 2's finish) can take longer. So such a command is started detached and returns at once, and the run it starts
// works on its own: one run at a time for an episode, holding the episode's lock on this Mac's own disk, with the Mac kept
// awake while it runs. When it ends it leaves a result file, which `status` reads: what it made, what failed, and what to ask
// next. Everything here is on this Mac's own disk, in BRIMM Video Work, and never in Dropbox.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { uptime } from "node:os";
import { studioHome } from "./home.js";
import { dirname, join } from "node:path";
import { episodeWork, settingsFile } from "./settings.js";
import { caffeinate, thisCheckout } from "./filing.js";
import { isRunning } from "./run.js";

/** The lock of an episode on this Mac, which a detached run holds while it works: { pid, command, nonce }. Its file's time is when the
    run took it (runningRun `since`). */
export const lockOf = (home, folder) => join(episodeWork(home, folder), "episode.lock");

/** The result a detached command left for an episode on this Mac. */
export const resultFile = (home, folder, command) => join(episodeWork(home, folder), `${command}.result.json`);

/** The result a detached command left for an episode, or null when it has left none, or it cannot be read. */
export function readResult(home, folder, command) {
  try {
    return JSON.parse(readFileSync(resultFile(home, folder, command), "utf8"));
  } catch (e) {
    return null;
  }
}

/** A lock's holder, { pid, command }, or null when there is no lock or it cannot be read. The lock is the episode's unless another
    is given. */
function holder(home, folder, lock = lockOf(home, folder)) {
  try {
    const held = JSON.parse(readFileSync(lock, "utf8"));
    return held && Number.isInteger(held.pid) && typeof held.command === "string" ? held : null;
  } catch (e) {
    return null;
  }
}

/** When the process `pid` started, as `ps -o lstart=` says it with LC_ALL=C ("Mon Oct 26 09:00:00 2026", as chain.js reads it), or null
    when it is not running or `ps` can't say: with the pid, it names one process, since a pid is used again. Every lock here is judged
    by it (holdsLock); reel-kit-worker.js gives it on, for the records that name a process with its start. */
export function processStart(pid, run = spawnSync) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    const ran = run("/bin/ps", ["-o", "lstart=", "-p", String(pid)], { env: { LC_ALL: "C" }, encoding: "utf8", timeout: 5000 });
    const start = ran.status === 0 ? String(ran.stdout).trim() : "";
    return /^\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4}$/.test(start) ? start : null;
  } catch {
    return null;
  }
}

/** How far a lock's time may be from a holder's boot or start before it says the holder is gone: a minute, on the safe side, as
    run-lock.js has it, since macOS moves the boot's time, and `ps` a start, when the clock is stepped. */
const CLOCK_MARGIN_MS = 60000;

/** Whether the process `pid`, which the lock (or takeover guard) at `file` names, still holds it (seam-1): it is alive by `alive` (EPERM
    counting as alive, as run.js isRunning has it: a sandboxed asker may signal none but its own sandbox's processes); the lock was not
    written more than a minute before this Mac's last boot (run-lock.js's rule: a restart, shutdown or power cut ends every holder,
    and its number may since have gone to a process started at log-in); and the process at that number did not start more than a
    minute after the lock was written (the local page's rule, reel-kit-commands.js holdsLocal: a number is used again). What can't be
    read (the lock's time, the process's start) counts as holding. `startOf` and `bootedAt` are a test's. */
export function holdsLock(file, pid, alive, { startOf = processStart, bootedAt = () => Date.now() - uptime() * 1000 } = {}) {
  if (!alive(pid)) return false;
  let at;
  try {
    at = statSync(file).mtimeMs;
  } catch {
    return true;
  }
  if (at < bootedAt() - CLOCK_MARGIN_MS) return false;
  // No process started more than a minute after a lock less than a minute old: `ps` is asked only of an older lock's holder.
  if (Date.now() - at < CLOCK_MARGIN_MS) return true;
  const began = Date.parse(startOf(pid) ?? "");
  return !(Number.isFinite(began) && began > at + CLOCK_MARGIN_MS);
}

/** The detached run at work on an episode on this Mac, { pid, command, nonce, since }, or null when none is: a lock whose run no longer
    holds it (holdsLock: no longer running, or its number another process's by now) was left by a run that died, and counts as none. It
    is the run that holds the episode's lock, or `lock` when one is given: a run with a lock of its own, as the working copy's
    (workcopy.js), runs beside the episode's. The nonce is the one the run took its lock with, which names that run alone (a process
    number can be used again): "" for a lock written without one. `since` is when the run took the lock, in milliseconds on this Mac's
    clock: the lock file's time, since a lock is written once, as it is taken (takeEpisodeLock); null when that cannot be read. `startOf`
    is a test's. */
export function runningRun(home, folder, alive = isRunning, lock = lockOf(home, folder), startOf = processStart) {
  const held = holder(home, folder, lock);
  if (!held || !holdsLock(lock, held.pid, alive, { startOf })) return null;
  let since = null;
  try {
    since = statSync(lock).mtimeMs;
  } catch {
    // Gone since its holder was read, as when its run ends just then: when it was taken is not known.
  }
  return { pid: held.pid, command: held.command, nonce: typeof held.nonce === "string" ? held.nonce : "", since };
}

/** The command a detached run is at for an episode on this Mac, or "" when none is (runningRun), by the episode's lock or `lock`.
    `startOf` is a test's. */
export function runningCommand(home, folder, alive = isRunning, lock = lockOf(home, folder), startOf = processStart) {
  const run = runningRun(home, folder, alive, lock, startOf);
  return run ? run.command : "";
}

/** Write a file whole on this Mac's own disk: under a name of this run's own, then renamed, which is safe there. */
function writeWhole(file, text) {
  const writing = `${file}.${process.pid}.writing`;
  writeFileSync(writing, text);
  renameSync(writing, file);
}

/** A lock file's text, or null when there is none. */
function textOf(file) {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    return null;
  }
}

/** A lock's holder, read from its text: { pid, command }, or null. */
function heldBy(text) {
  try {
    const held = JSON.parse(text);
    return held && Number.isInteger(held.pid) ? held : null;
  } catch (e) {
    return null;
  }
}

/** Wait a few milliseconds, holding up nothing but this run. */
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** How old a takeover guard may be before it counts as left by a run that died inside it: it is held for a moment only. */
const GUARD_STALE_MS = 10000;

/** Take the episode's lock for this run: { taken: true, text, nonce } with the lock's text and the nonce in it, or { running }
    naming the command of the live run that holds it. Safe for any number of runs at once:
    - the lock is taken by a hard link of a file of this run's own to the lock's name, which fails when the lock is there,
      so one run alone takes a free lock;
    - a lock whose run no longer holds it (holdsLock: not running, or its number another process's by now) is taken away only by
      the run that holds the takeover guard (taken by a hard link too), and only when its text is still, word for word, the dead
      run's: no live run's lock is ever taken away. A guard is judged so too, once it is older than it is ever held.
    `startOf` is a test's. */
export function takeEpisodeLock(lock, command, alive, { startOf = processStart } = {}) {
  const nonce = randomUUID();
  const text = JSON.stringify({ pid: process.pid, command, nonce });
  const mine = `${lock}.${process.pid}.${randomUUID().slice(0, 8)}`;
  const guard = `${lock}.takeover`;
  try {
    writeFileSync(mine, text);
  } catch (e) {
    // The write makes the file before it fails (a full disk, a file size limit): take it away again.
    rmSync(mine, { force: true });
    throw e;
  }
  // Whether a takeover guard stood in the way: when the attempts run out so, another run is taking over the lock.
  let guarded = false;
  try {
    for (let attempt = 0; attempt < 400; attempt++) {
      guarded = false;
      try {
        linkSync(mine, lock);
        return { taken: true, text, nonce };
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
      const seen = textOf(lock);
      if (seen === null) continue;
      const held = heldBy(seen);
      if (held && holdsLock(lock, held.pid, alive, { startOf })) return { running: held.command };
      // The lock is a dead run's. Only the run that holds the guard may take it away, and only if it is still that one.
      try {
        linkSync(mine, guard);
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
        const keeper = heldBy(textOf(guard));
        let age = 0;
        try {
          age = Date.now() - statSync(guard).mtimeMs;
        } catch (gone) {
          continue;
        }
        if (age > GUARD_STALE_MS && !(keeper && holdsLock(guard, keeper.pid, alive, { startOf }))) rmSync(guard, { force: true });
        else pause(5);
        guarded = true;
        continue;
      }
      try {
        if (textOf(lock) === seen) rmSync(lock, { force: true });
        try {
          linkSync(mine, lock);
          return { taken: true, text, nonce };
        } catch (e) {
          if (e.code !== "EEXIST") throw e;
        }
      } finally {
        if (textOf(guard) === text) rmSync(guard, { force: true });
      }
    }
    const held = heldBy(textOf(lock));
    if (guarded && !(held && holdsLock(lock, held.pid, alive, { startOf }))) return { taking: true };
    return { running: held ? held.command : "another run" };
  } finally {
    rmSync(mine, { force: true });
  }
}

/** Let the episode's lock go, when it is still this run's own (its text is the one taken): a lock some other run holds is
    never taken away. */
export function releaseEpisodeLock(lock, text) {
  if (textOf(lock) === text) rmSync(lock, { force: true });
}

/** Run `work` as the detached run of `command` for the episode `folder`: it takes the episode's lock (one left by a run that
    died is taken over), keeps the Mac awake while this process runs (`keepAwake`), awaits `work()`, which resolves
    { ok, made, failed, next }, writes the result file whole, and lets the lock go, whatever happened. Resolves the result, or { running } naming the command whose run holds the lock, when another run is at
    work on the episode: then nothing is done. `alive` and `now` are the Mac's own unless a test gives others. `clean` is what
    each line of the result is written as, which `status` prints into Sallie's chat: for a video not yet answered, or a session,
    the line with nothing of the video's names in it (edit.js), and for any other the line as it is. An error of its own, as a
    folder in BRIMM Video Work that cannot be made or a result that cannot be written, names the episode's folder: it is thrown
    said through `clean` too, so that nothing of it reaches the log or the chat otherwise.
    `work` is given { early, nonce }: a run whose own work is done before it ends (a reading, whose copies have their late check
    still to come) says so by `early(result)`, which writes that result at once, as the final one is written, marked `early` and
    with this run's pid, so that `kind`, waiting, and `status` can say what it made; the final result is written over it when the
    run ends. An early result that cannot be written costs nothing: the final one is still written. `nonce` is the one in the lock
    this run holds, for a run that leaves a note of its own on the disk to be believed only while that lock is its own.
    `tag` is an object the run writes into its result, its early result too, whatever the work did (returned, threw or was refused): the working
    copy's run says which copy it is (`copy`) and which request it answers (`asked`), so that `app --when-ready` is answered by its own request
    alone. A key the work's own result has is never read in its place. */
export async function runDetached({ home, folder, command, lock: own, keepAwake = caffeinate, alive = isRunning, now = Date.now, clean = (text) => text, tag = {} }, work) {
  // The episode's lock, or a lock of the command's own (`lock`), for a run that writes no record and so may run beside the others.
  const lock = own ?? lockOf(home, folder);
  /** The error `e` as `clean` says it: the same error when that changes nothing, as for every episode today. */
  const cleaned = (e) => {
    const message = String(e && e.message ? e.message : e);
    const said = clean(message);
    return said === message ? e : Object.assign(new Error(said), e && e.code ? { code: e.code } : {});
  };
  let took;
  try {
    mkdirSync(episodeWork(home, folder), { recursive: true });
    took = takeEpisodeLock(lock, command, alive);
  } catch (e) {
    throw cleaned(e);
  }
  if (took.taking) return { taking: true };
  if (!took.taken) return { running: took.running };
  const started = now();
  const resultOf = (done) => ({ version: 1, command, started, ended: now(), ok: Boolean(done.ok), ...tag, made: (done.made || []).map(clean), failed: (done.failed || []).map(clean), next: done.next ? clean(done.next) : "" });
  const early = (done) => {
    try {
      writeWhole(resultFile(home, folder, command), JSON.stringify({ ...resultOf(done), early: true, pid: process.pid }, null, 2) + "\n");
    } catch (e) {
      // The final result is written all the same.
    }
  };
  let done;
  try {
    keepAwake(process.pid);
    done = await work({ early, nonce: took.nonce });
  } catch (e) {
    done = { ok: false, made: [], failed: [`The work stopped (${e.code || e.message}).`], next: "" };
  }
  const result = resultOf(done);
  // The footage copies a working copy's run could not make (edit.js workcopy): the run's own result is the video's, and they cost it nothing, but the open of the project reads them (app.js placeFootage).
  if (Array.isArray(done.footageFailed) && done.footageFailed.length) result.footageFailed = done.footageFailed.map(clean);
  let failure = null;
  try {
    writeWhole(resultFile(home, folder, command), JSON.stringify(result, null, 2) + "\n");
  } catch (e) {
    failure = cleaned(e);
  }
  try {
    releaseEpisodeLock(lock, took.text);
  } catch (e) {
    failure = failure || cleaned(e);
  }
  if (failure) throw failure;
  return result;
}

/** Start a program detached from this one, and do not wait for it: it goes on when this process ends, and what it prints goes
    into the tool's log, ~/Library/Logs/brimm-video.log (in Studio's own home, which BRIMM_VIDEO_HOME may name: home.js). It is started with this process's environment (`env`) but CLAUDECODE: a
    detached run prints to no chat, so it is not under Claude Code, and never marks a chat as holding a session's words (design
    2026-10-26, R8). Which run is detached is told by this, never by the word `--now`, which Claude can type. `spawn` is a test's
    stand-in. Gives the run's pid, or undefined when it could not be started. */
export function spawnDetached(cmd, args, { spawn: start = spawn, env = process.env, log = join(studioHome(env), "Library", "Logs", "brimm-video.log") } = {}) {
  let out = "ignore";
  try {
    mkdirSync(join(log, ".."), { recursive: true });
    out = openSync(log, "a");
  } catch (e) {
    // Without the log, what the run prints is let go.
  }
  const { CLAUDECODE, ...outside } = env;
  const child = start(cmd, args, { detached: true, stdio: ["ignore", out, out], env: outside });
  child.on("error", () => {});
  child.unref();
  if (typeof out === "number") closeSync(out);
  return child.pid;
}

/** Start an edit.js command detached, on the episode `folder`, and return at once: the run is
    `node edit.js <command> --now <folder> <args…>`, which runs its work with runDetached. The run is the second half of the
    command that starts it, so it is the same code as the first half: the edit.js of the checkout this code is in (thisCheckout,
    in filing.js), and never the one this Mac's settings name. The settings' checkout is where this Mac's launch agent and her
    folder's commands run from, and when they run it, it is this code. But a Mac that brimm-video set up names brimm-video's
    checkout, whose edit.js has no `workcopy`: it prints its help in the log and does nothing. `ctx.start` is how a program is
    started detached (spawnDetached, unless a test gives another). Gives what that gives: the run's pid, which a queue names it by. */
export function startDetached(ctx, { command, folder, args = [] }) {
  return ctx.start(process.execPath, [join(thisCheckout(), "tool", "edit.js"), command, "--now", folder, ...args]);
}

/** The lock of an `app --when-ready` run (Phase 3, L7) for the episode `folder`: held as long as the run waits for the video for HyperFrames, which the
    episode's own lock is not, so that nothing she says meanwhile is refused for it. */
export const whenReadyLockOf = (home, folder) => join(episodeWork(home, folder), "when-ready.lock");

/** The working copy's own lock for the episode `folder` (workcopy.js), which its run holds for as long as it works, beside the
    episode's. busy.js's idleWhy reads it by this name too. */
export const workCopyLockOf = (home, folder) => join(episodeWork(home, folder), "workcopy.lock");

/** The Mac-wide lock that one Reel Kit job, render or install at a time holds (reel-kit-worker.js macLock, reel-kit-install.js
    workerLockOf), beside settings.json. busy.js's idleWhy reads it by this name too. */
export const reelKitWorkerLockOf = (home) => join(dirname(settingsFile(home)), "reel-kit-worker.lock");

/** The lock Reel Kit's install holds while it sets Reel Kit up (reel-kit-install.js installLockFile): one for the whole Mac, beside
    settings.json. busy.js's idleWhy reads it by this name too. */
export const reelKitInstallLockOf = (home) => join(dirname(settingsFile(home)), "reel-kit-install.lock");

/** Start `app --when-ready <folder>`, the run that opens an episode kept on this Mac in HyperFrames once its video is ready: the same edit.js as
    startDetached starts, and the folder itself, with no `--now`. `asked` is the token of the request for the main video's copy that this run answers (workcopy.js
    requestWorkCopy), given after the folder as `--asked <n>` when there is one. */
export function startWhenReady(ctx, folder, asked) {
  ctx.start(process.execPath, [join(thisCheckout(), "tool", "edit.js"), "app", "--when-ready", folder, ...(asked === undefined ? [] : ["--asked", String(asked)])]);
}

/** The signals that stop a runner from outside, as guard.js's: launchctl's bootout sends SIGTERM, a terminal's Control-C SIGINT, and a
    closed terminal SIGHUP. */
export const STOP_SIGNALS = Object.freeze(["SIGTERM", "SIGINT", "SIGHUP"]);

/** While a detached runner's own child runs (Reel Kit's render, the worker's claude): each of STOP_SIGNALS calls `stop(signal)` in place
    of ending this process, for the first such signal alone, so that the runner stops what it started and lets go of what it holds before
    it ends (endBy). The child runs in a session of its own, which the runner's end never reaches: a runner that died of a plain kill left
    render.py and its npx waiting for hours (LEFT-1a). A runner killed outright can do nothing: the next job stops what it left by the
    Mac's record. `signals` is what the handlers go on (`process`; a test's). { off, seen }: `off()` takes them away, `seen()` gives the
    signal that came, or "". */
export function catchStops(stop, signals = process) {
  let seen = "";
  const handlers = STOP_SIGNALS.map((signal) => {
    const handler = () => {
      if (seen) return;
      seen = signal;
      stop(signal);
    };
    signals.on(signal, handler);
    return [signal, handler];
  });
  return { off: () => handlers.forEach(([signal, handler]) => signals.removeListener(signal, handler)), seen: () => seen };
}

/** End this process by `signal`, as it would have ended had nothing caught it, unless something else here handles that signal (guard.js's
    rule). Nothing for no signal. */
export function endBy(signal, signals = process) {
  if (signal && !signals.listenerCount(signal)) process.kill(process.pid, signal);
}

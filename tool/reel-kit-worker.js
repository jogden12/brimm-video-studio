// The headless worker that does a Reel Kit edit (spec 2026-11-23 Reel Kit in Studio, section 4; plan Task 10, Decisions 4 and 5).
//
// Her chat can only run edit.js, so a Reel Kit edit runs as a detached job: `claude -p` on Studio's pinned model, in the project folder,
// following tool/reel-kit/WORKER.md (Reel Kit's own steps 1 to 8, rewritten around Studio's rules), held to that folder and the pinned
// programs by reel-kit-worker-tools.js. One worker runs at a time on a Mac: a job waits, `queued`, for the Mac-wide lock (`macLock`), and
// a job whose project is not made yet is in the queue record (`queueFile`) until it is, so that a second ask for the same part can be
// refused (`queuedFor`). Its project is made (reel-kit-project.js scaffold) inside the lock, never before.
//
// What it says of itself: studio.json, Studio's own, written whole by Studio and never by the worker (Decision 5). The worker writes
// work/worker-status.json (its step and Reel Kit's NEEDS, word for word), which is read the safe way as the run goes and copied in; a bad
// or oversize one is ignored with a line in the log. `statusOf` reads studio.json: a job whose run is no longer running reads as stopped
// at its step, never as working (Review Focus 4). When her usage runs out (usageLimited, Claude Code's result event) the job ends stopped
// at its step, with `why: "usage"`, and a resume carries on that session (`--resume`) from that step, never from the start.
//
// Studio's own names in a project (a CLAUDE.md, a .claude folder: reel-kit-worker-tools.js OWN_NAMES) are Studio's alone: it keeps the list
// of the ones it wrote out of the worker's reach (`ownFile`, `noteOwnFile`), and before and after every run, once whatever still holds
// the project open is named in the log (and left running), sets aside in its own place (`asideDir`) every one that is not on it (reel-kit-worker-own.js; what
// Task 17's `reelkit app` owes it is said there). Either fails the run, `why: "own"`.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { catchStops, endBy, reelKitWorkerLockOf as macLock, processStart, releaseEpisodeLock, takeEpisodeLock } from "./detached.js";
import { thisCheckout } from "./filing.js";
import { HF_ANSWERS, HF_ASK, binDir, cutoutHome, hfCli, hyperframesPins, kitDir, npxAsks, reelKitBase, reelKitEnv, reelKitHome } from "./reel-kit.js";
import { compositionFingerprint, readCapped, readState, scaffold, writeStateHere } from "./reel-kit-project.js";
import { UNPINNED, pinned, readStateHere, unpinned } from "./reel-kit-state.js";
import { factsOf } from "./settings.js";
import { JOBS, JOB_ENDS, notesOf, startFault, usageLimited, workerPrompt } from "./reel-kit-worker-jobs.js";
import { appsOwn, killGroup, noteOwn, rootOf, stopHolders, sweepOwn, writeWhole } from "./reel-kit-worker-own.js";

/** How a process group is stopped (reel-kit-worker-own.js), named here for the render. */
export { killGroup };
import { WORKER_TOOLS, plainFromYouName, styleWrapperOf, workerArgs, workerSettings } from "./reel-kit-worker-tools.js";
import { answersDirOf, askDirOf, clearAnswers, clearCoremlLeft, serveHyperframes, stopLeft } from "./reel-kit-hf.js";
import { cutoutProfile, cutoutProgramsOf, programsOf, renderProfile, sandboxProgram, userTempOf } from "./reel-kit-profile.js";
import { cutoutReady } from "./reel-kit-install.js";
import { isRunning } from "./run.js";
import { findPrograms } from "./unedited.js";

export { OWN_NAMES, WORKER_MODEL, WORKER_OFFERED, WORKER_TOOLS, workerArgs, workerDecision, workerSettings } from "./reel-kit-worker-tools.js";
export { JOBS, JOB_ENDS, TAKES, startFault, usageLimited, workerPrompt } from "./reel-kit-worker-jobs.js";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);


/** How long a worker may run before it is stopped, at its step: four hours. An edit takes minutes to an hour. */
const WORKER_MS = 4 * 3600 * 1000;
/** The longest one run may hold the Mac's lock while a job or a render waits for it, before the waiting one gives up (waitForMac,
    seam-1): longer than a worker may run (WORKER_MS) or a render (reel-kit-render.js RENDER_MS, three hours), with an hour to spare. */
export const MAC_WAIT_MS = WORKER_MS + 3600 * 1000;
/** The most of work/worker-status.json read: a step and a few NEEDS lines. */
const STATUS_MOST = 64 * 1024;
/** The most NEEDS lines, and the longest, taken from it. */
const NEEDS_MOST = 40;
const NEED_LONGEST = 1000;

// --- Places ---

const appSupport = (home) => join(home, "Library", "Application Support", "BRIMM Video");
/** The Mac-wide lock one worker holds while it works: { pid, command, nonce }, taken as an episode's lock is. It is detached.js's
    reelKitWorkerLockOf, the name busy.js reads it by too, passed on as it is (an export of the import, so that no cycle of
    imports can find it not yet made). */
export { macLock };
/** The queue record: { jobs: [{ id, episode, key, version, mode, job, at, pid, runner }] }, the jobs waiting whose project is not made yet
    (`runner`: { pid, start }, when the run at `pid` started, when `ps` could say it, enqueue). */
export const queueFile = (home) => join(appSupport(home), "reel-kit-queue.json");
/** The worker's settings file for the project `slug`, written by Studio outside the project, out of the worker's Write reach. */
const settingsSlug = (slug) => {
  if (typeof slug !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) throw new Error(`settingsFileOf: ${JSON.stringify(slug)} is not a slug`);
  return slug;
};
export const settingsFileOf = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)}.json`);
/** The name of the worker's status file, in the project's `work` folder. */
const STATUS_NAME = "worker-status.json";
/** The worker's own status file in its project: { step, needs: [{ beat, text }] }. */
export const workerStatusFile = (dir) => join(dir, "work", STATUS_NAME);
/** Her notes for a revise, kept with the job so that a resume sends them again: [{ beat, text, at }]. Beside the worker's settings, out of
    its reach (its sandbox writes only in the project, its temp folder and its folder for Claude Code's temp files), so that what a resume says are her notes are hers. */
export const jobNotesFile = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)}.notes.json`);
/** The list of Studio's own names Studio itself wrote in the project `slug` (reel-kit-worker-own.js), { files: [{ path, dev, ino, size,
    ctimeMs, sha256 }] }, written whole: beside the worker's settings and her notes, out of its reach, so that the worker can add nothing
    to it. Anything under one of those names in the project that is not on it, as noted, is set aside. */
export const ownFile = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)}.own.json`);
/** Note that Studio wrote `rel` (a path inside the project `projectDir`, parted by `/`: `public/CLAUDE.md`, say) under one of its own
    names, as it is now, so that the look over the project leaves it alone while it stays that file: after every write of it, and never
    while a worker runs. It gives the entry noted, and throws for anything but a plain file (reel-kit-worker-own.js noteOwn). */
export const noteOwnFile = (home, slug, projectDir, rel, facts) => noteOwn(ownFile(home, slug), projectDir, rel, facts);
/** Where what the look finds is set aside for the project `slug`, `<slug> set aside/<when>/<its path in the project>`: Studio's own place,
    beside the worker's settings, which its sandbox lets it neither read nor write. A move there is a rename; were it on another disk
    than the project, nothing would be moved (never a copy and a delete). */
export const asideDir = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)} set aside`);
/** Look the project `projectDir` over for Studio's own names and set aside what Studio did not note (reel-kit-worker-own.js sweepOwn, with
    this project's list and set-aside place): { planted, left }. `said` starts each line of `log`. For a run of the worker, and for
    Task 17's `reelkit app`, immediately before it opens the app. `root`, the id (idOf) Studio recorded for `projectDir` before sandboxed
    code had it (null: it had none), is passed on: a folder that is no longer that one is not looked over (sweepOwn). */
export const sweepProject = (home, slug, projectDir, { said, log, opened = false, root } = {}) => sweepOwn({ file: ownFile(home, slug), dir: projectDir, aside: asideDir(home, slug), said, log, ...(opened ? { leave: appsOwn } : {}), ...(root !== undefined ? { root } : {}) });
/** Studio's own mark that it opened the project `slug` in the HyperFrames app (plan Task 17, `reelkit app`): { opened: [ISO times] },
    written whole beside the worker's settings, out of the worker's reach, and only once the app opened it. A project so marked is never
    run by the worker again (runJob), and the look before a later open leaves the app's own public/.claude/ alone (sweepProject's
    `opened`, reel-kit-worker-own.js appsOwn). */
export const openedFile = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)}.opened.json`);
/** The times Studio opened the project `slug` in the app, [] when none or when its mark can't be read. */
export function openedTimes(home, slug) {
  try {
    const mark = JSON.parse(readCapped(openedFile(home, slug), 1 << 20) ?? "null");
    return isObject(mark) && Array.isArray(mark.opened) ? mark.opened.filter((at) => typeof at === "string") : [];
  } catch {
    return [];
  }
}
/** Whether Studio has opened the project `slug` in the app. It fails closed, so that a worker never runs on a project the app may
    have: anything at its mark's place says so, even a mark that can't be read, and so does a mark that can't be looked at (any error but
    "not there") and a slug that is none (its mark's place can't be named). Never throws. */
export function wasOpened(home, slug) {
  try {
    lstatSync(openedFile(home, slug));
    return true;
  } catch (e) {
    return e.code !== "ENOENT";
  }
}
/** Mark that Studio opened the project `slug` in the app at `at` (an ISO time), keeping the times before. */
export const markOpened = (home, slug, at) => writeWhole(openedFile(home, slug), `${JSON.stringify({ opened: [...openedTimes(home, slug), at] }, null, 2)}\n`);
/** Where Studio's sandbox-exec profile for the HyperFrames calls of the project `slug`'s worker is written (reel-kit-hf.js): beside the
    worker's settings, out of the worker's reach. */
export const hfProfileFile = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)}.hf.sb`);
/** Where the profile of a run's cutout is written (reel-kit-profile.js cutoutProfile), beside the run's own: cutout.py's background
    removal runs under it, and only on a Mac whose cutout is set up. */
export const hfCutoutProfileFile = (home, slug) => join(appSupport(home), "reel-kit-worker", `${settingsSlug(slug)}.cutout.sb`);
/** The record of the worker at work on this Mac, { pid, start, dir, at, hf }: its `claude`, whose process group holds everything it started,
    and, beside it (`hf`: `[{ pid, start }]`, never in its place), each HyperFrames call Studio is running for it, a process group of its
    own (reel-kit-hf.js), so that a worker and its calls left running by a runner that died are found and stopped before the next one
    starts. */
export const macWorkerFile = (home) => join(appSupport(home), "reel-kit-worker.json");
/** The run's own temporary folder (TMPDIR), made fresh each run, one of the places its sandbox lets it write. Claude Code's own temp
    files are not kept here: no folder under it is short enough (freshClaudeTmp). */
export const workerTmp = (home, slug) => {
  if (typeof slug !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) throw new Error(`workerTmp: ${JSON.stringify(slug)} is not a slug`);
  return join(reelKitHome(home), "tmp", slug);
};

/** When the process `pid` started (detached.js processStart, which judges every lock by it), given on from here for the records that
    name a process with its start. */
export { processStart };

/** Whether the process `pid` that started at `start` still runs: alive, and the same process (its start, when one was recorded). A start
    that can't be read now counts as the same, as holdsLock counts what it can't read as holding (start-text): the run may be at work. */
const stillRuns = (pid, start, alive, startOf) => {
  if (!Number.isInteger(pid) || !alive(pid)) return false;
  if (typeof start !== "string") return true;
  const now = startOf(pid);
  return typeof now !== "string" || now === start;
};
/** Whether `pid` is, for sure, the process that started at `start`: only then is it ever killed, as a pid is used again. A start that
    can't be read now is never sure. */
const surely = (pid, start, alive, startOf) => typeof start === "string" && Number.isInteger(pid) && alive(pid) && startOf(pid) === start;
/** The start kept for the run a record (studio.json, a queue entry) names by its `pid`: its `runner`, { pid, start }, when that is the
    same number (seam-1: a number is used again), or undefined, and the number alone decides. A start kept for another number, as a
    mark that changed the pid alone would leave, is never this one's. */
const startKept = (record) => (isObject(record?.runner) && record.runner.pid === record.pid && typeof record.runner.start === "string" ? record.runner.start : undefined);

// --- Status ---

/** The most minutes a worker may say its job has left. */
const LEFT_MOST = 600;

/** The worker's status file for `job`, read the safe way: { step, needs, minutesLeft? } or { fault }, the fault said in a few words; null when there is
    none. A step that is not the job's, NEEDS not of their shape, or a file not plain or larger than 64 KB is a fault. It is read in the
    project's own `work` folder, gone into from the project itself (reel-kit-state.js pinned; `root`, when given, the id Studio recorded
    for the project): a `work` that is a link, or no folder of the project's own, is a fault and is never read through, whatever
    file of that name it leads to. */
export function readWorkerStatus(dir, job, { root } = {}) {
  let text;
  try {
    text = pinned(dir, () => {
      try {
        lstatSync(STATUS_NAME);
      } catch {
        return undefined;
      }
      return readCapped(STATUS_NAME, STATUS_MOST);
    }, { into: ["work"], ...(root !== undefined ? { root } : {}) });
  } catch (e) {
    if (e?.code === "ENOENT") return null;
    if (e?.code === UNPINNED) return { fault: "its work folder is a link, or not a folder of the project's own" };
    throw e;
  }
  if (text === undefined) return null;
  if (text === null) return { fault: "it is not a plain file of at most 64 KB" };
  let status;
  try {
    status = JSON.parse(text);
  } catch {
    return { fault: "it is not JSON" };
  }
  if (!isObject(status) || !JOBS[job].includes(status.step)) return { fault: "its step is not one of the job's" };
  const needs = status.needs ?? [];
  const fits = (n) => isObject(n) && typeof n.beat === "string" && /^[A-Za-z0-9_-]{1,16}$/.test(n.beat) && typeof n.text === "string" && n.text.length <= NEED_LONGEST;
  if (!Array.isArray(needs) || needs.length > NEEDS_MOST || !needs.every(fits)) return { fault: "its NEEDS are not a list of { beat, text }" };
  // Its guess of the minutes the job has left, when it says one: a whole number from 1 to 600, or nothing.
  const left = Number.isInteger(status.minutesLeft) && status.minutesLeft >= 1 && status.minutesLeft <= LEFT_MOST ? { minutesLeft: status.minutesLeft } : {};
  return { step: status.step, needs: needs.map((n) => ({ beat: n.beat, text: n.text })), ...left };
}

/** What the project in `dir` says of its edit: { state, step, needs, pid, why, minutesLeft }, or null when it has no studio.json. `minutesLeft`
    is the worker's own guess while it works (a whole number), or null. `state` is studio.json's
    (`queued`, `working`, `stopped`, `storyboard`, `ready`, `failed`, and later ones), but a `queued` job whose run (`pid`, with its start
    when that was kept, startKept: a number is used again, seam-1) is not running, and a `working` one whose run and whose `claude`
    (`worker`, with its start) are neither running, read `stopped` at their step, `why: "died"`: never working for a dead process, and
    working while its `claude` still runs. */
export function statusOf(dir, alive = isRunning, startOf = processStart) {
  const state = readState(dir);
  if (!state) return null;
  const status = {
    state: typeof state.state === "string" ? state.state : "",
    step: typeof state.step === "string" ? state.step : "",
    needs: Array.isArray(state.needs) ? state.needs : [],
    pid: Number.isInteger(state.pid) ? state.pid : null,
    why: typeof state.why === "string" ? state.why : "",
    minutesLeft: Number.isInteger(state.minutesLeft) && state.minutesLeft >= 1 ? state.minutesLeft : null
  };
  const runs = status.pid !== null && stillRuns(status.pid, startKept(state), alive, startOf);
  const worker = status.state === "working" && stillRuns(state.worker, state.workerStart, alive, startOf);
  if ((status.state === "working" || status.state === "queued") && !runs && !worker) return { ...status, state: "stopped", why: "died" };
  return status;
}

/** Her line for a stopped edit, by why it stopped: what is true now and the phrase that carries it on. */
export function stoppedLine(status) {
  if (!status || status.state !== "stopped") return "";
  const at = status.step ? ` at ${status.step}` : "";
  if (status.why === "usage") return `Your Claude usage ran out, so this edit stopped${at}. Once it's back, say "carry on" and it picks up from there.`;
  if (status.why === "waited") return `This edit waited hours for this Mac while another Reel Kit job held it, so it stopped${at}. Say "carry on" and it picks up from there.`;
  return `This edit stopped${at} before it was done. Say "carry on" and it picks up from there.`;
}

// --- The queue ---

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** The queue's jobs, or none when there is no record or it cannot be read. */
function readQueue(home) {
  const text = readCapped(queueFile(home), 1 << 20);
  try {
    const queue = JSON.parse(text ?? "");
    return Array.isArray(queue?.jobs) ? queue.jobs.filter(isObject) : [];
  } catch {
    return [];
  }
}

/** Whether the queue entry `j` is a running run's: its `pid` alive, and the process that queued it (its start, when that was kept,
    startKept: a number is used again, seam-1). */
const queuedBy = (j, alive, startOf) => stillRuns(j.pid, startKept(j), alive, startOf);

/** Change the queue record under its own short lock: `change` is given its jobs, those of runs that are no longer running left out
    (queuedBy), and gives the jobs back. Throws when the lock can't be had in a few seconds. */
function changeQueue(home, change, alive, startOf = processStart) {
  const lock = `${queueFile(home)}.lock`;
  mkdirSync(dirname(lock), { recursive: true });
  let took = null;
  for (let attempt = 0; attempt < 800 && !took?.taken; attempt++) {
    took = takeEpisodeLock(lock, "reelkit queue", alive, { startOf });
    if (!took.taken) pause(5);
  }
  if (!took?.taken) throw new Error("The Reel Kit queue is busy.");
  try {
    const jobs = readQueue(home).filter((j) => queuedBy(j, alive, startOf));
    writeWhole(queueFile(home), `${JSON.stringify({ jobs: change(jobs) }, null, 2)}\n`);
  } finally {
    releaseEpisodeLock(lock, took.text);
  }
}

/** Put `entry` ({ id, episode, key, version, mode, job, at, pid, runner }: `runner`, { pid, start }, that run's start in processStart's
    words, when `ps` could say it) in the queue record, in place of one with its id: so that her chat's `reelkit start` makes its job visible at once, before it
    returns, with the pid of the detached run it started, and that run, given the same id (runJob's `queued`), takes the entry for its
    own. Throws when the queue's lock can't be had. */
export function enqueue(home, entry, alive = isRunning, startOf = processStart) {
  if (!isObject(entry) || typeof entry.id !== "string" || entry.id === "" || !Number.isInteger(entry.pid)) throw new Error("enqueue: an entry has an id and a pid");
  changeQueue(home, (jobs) => [...jobs.filter((j) => j.id !== entry.id), entry], alive, startOf);
}

/** Take the entry `id` out of the queue record: a start her chat could not finish. Throws when the queue's lock can't be had. */
export function dequeue(home, id, alive = isRunning, startOf = processStart) {
  changeQueue(home, (jobs) => jobs.filter((j) => j.id !== id), alive, startOf);
}

/** Every queued job on this Mac whose project is not made yet, oldest first: none whose run is no longer running (queuedBy). */
export const queuedAll = (home, alive = isRunning, startOf = processStart) => readQueue(home).filter((j) => queuedBy(j, alive, startOf));

/** The queued jobs of the episode `episode` whose projects are not made yet, oldest first: none whose run is no longer running (queuedBy). */
export const queuedOf = (home, episode, alive = isRunning, startOf = processStart) => readQueue(home).filter((j) => j.episode === episode && queuedBy(j, alive, startOf));

/** The queued job for the part `key` of the episode `episode` whose project is not made yet, { episode, key, version, mode, job, at, pid,
    runner }, or null: one whose run is no longer running is none (queuedBy). A job whose project is there says so in its studio.json
    instead (statusOf). */
export function queuedFor(home, episode, key, alive = isRunning, startOf = processStart) {
  return readQueue(home).find((j) => j.episode === episode && j.key === key && queuedBy(j, alive, startOf)) ?? null;
}

/** Wait for the Mac's lock `lock` for `command` (detached.js takeEpisodeLock, a dead run's taken over): { taken, text, nonce } once this
    run holds it, or null once one run has held it `most` ms on end while this one waited (seam-1: a run that holds it longer than any
    job or render may is hung, or not the run it was). The time is counted by the waits, `every` ms each, and starts again with each
    new holder (the lock's text another), so that a job queued behind others waits for them all. */
export async function waitForMac(lock, command, { alive, startOf = processStart, wait, every, most = MAC_WAIT_MS }) {
  let holder = null;
  let waited = 0;
  for (;;) {
    const took = takeEpisodeLock(lock, command, alive, { startOf });
    if (took.taken) return took;
    const now = readCapped(lock, 4096);
    if (now !== holder) {
      holder = now;
      waited = 0;
    }
    if (waited >= most) return null;
    await wait(every);
    waited += every;
  }
}

// --- The job ---

/** The environment the worker runs in: Reel Kit's own (reel-kit.js reelKitEnv: offline, REEL_KIT_HOME, its tools/bin first), with the
    user's name from `base` (reel-kit.js reelKitBase: claude finds its sign-in by USER, RK7-11), the run's temporary folder (`tmp`), Claude Code's own temp folder (`claudeTmp`: the run's short one,
    freshClaudeTmp, which RK21's harness makes too; without one, the run's temp folder) and zsh for its commands,
    and the two folders its npx asks Studio for HyperFrames through (reel-kit.js HF_ASK, HF_ANSWERS; reel-kit-hf.js). Nothing else of
    the chat it was started from: only the Mac user's name (USER, LOGNAME). */
export function workerEnv({ home, node, base, tmp, slug, claudeTmp }) {
  const named = Object.fromEntries(["USER", "LOGNAME"].filter((k) => typeof base[k] === "string" && base[k] !== "").map((k) => [k, base[k]]));
  return {
    ...reelKitEnv({ home, node, base }), ...named, SHELL: "/bin/zsh", TMPDIR: tmp, CLAUDE_CODE_TMPDIR: claudeTmp ?? tmp,
    [HF_ASK]: askDirOf(tmp), [HF_ANSWERS]: answersDirOf(reelKitHome(home), slug),
    // Every command of the worker and its helpers has ten minutes, never Claude Code's two (RK7-1, E1). Claude Code 2.1.334 moves a
    // command still running then to the background, where it runs on (WORKER.md says what to do): never CLAUDE_CODE_DISABLE_BACKGROUND_TASKS,
    // which would also take run_in_background out of the Agent tool's input, so the guard would refuse every helper agent.
    BASH_DEFAULT_TIMEOUT_MS: String(WORKER_COMMAND_MS),
    // Depth on the CPU (RK7-5): inside the worker's sandbox CoreML can't save its compiled model, so the room (plate_finish.py) and the
    // depth effects died. Reel Kit's depth.py reads it when it first makes its session; helpers and the scripts they run inherit it.
    REEL_KIT_DEPTH_CPU: "1"
  };
}

/** How long each command of the worker's and its helpers' may run before Claude Code moves it to the background: ten minutes, the most
    Claude Code gives a command (BASH_MAX_TIMEOUT_MS, which Studio leaves as it is). */
export const WORKER_COMMAND_MS = 600000;

/** A terminal's escape sequences: a CSI one (colours, a cursor's moves, a clear screen) and an OSC one (a window's title, a link). */
const ESCAPES = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g;
/** `text`, which a run printed, for one line of Studio's log (RENDER-2, RK7-6): its escape sequences taken out, and every run of control
    characters (a line break, a carriage return, an escape), invisible format characters (a direction override among them) and spaces
    made one space, so that nothing in it can start a line of its own, rewrite the one before it, or change how one reads. */
export const logLine = (text) => String(text ?? "").replace(ESCAPES, "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
/** What a run printed, for a file of Studio's own (RENDER-2, RK7-6): its escape sequences taken out, a carriage return or a line or
    paragraph separator made a line break, and every other control or invisible format character but the tab taken out, so that the file
    shows what was printed, line by line, and nothing in it acts on the terminal it is read in. */
export const plainOutput = (text) => String(text ?? "").replace(ESCAPES, "").replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/(?![\n\t])[\p{Cc}\p{Cf}]/gu, "");

/** The most bytes Claude Code (2.1.334) lets its own temp folder have, `<CLAUDE_CODE_TMPDIR>/claude-<uid>`: with a longer one it gives
    every command, as its TMPDIR and as a place the command may write whole, /tmp/claude-<uid>, the folder every Claude Code process of
    this Mac user shares (RK7-7). */
export const CLAUDE_TMP_MOST = 44;

/** Claude Code's own temp folder for the worker's commands, as Claude Code names it in the short folder freshClaudeTmp makes for
    `tmp` and `uid` (the six characters mkdtemp adds written as X): what CLAUDE_TMP_MOST holds. */
export const claudeTmpOf = ({ tmp, uid }) => join(tmp, `claude-${uid}`, "rXXXXXX", `claude-${uid}`);

/** Make the run's own folder for Claude Code's temp files (the worker's CLAUDE_CODE_TMPDIR), fresh, unguessable and this user's alone
    (mkdtemp: 0700), and give its path: in Claude Code's shared temp folder for this user, `<tmp>/claude-<uid>` (this Mac's facts,
    settings.js factsOf; made 0700 when it is not there, as Claude Code makes it), which her chat's commands are already kept from
    reading (places.js gatedPlaces), and short enough (`most` bytes, claudeTmpOf) that Claude Code keeps its own temp folder for the
    worker's commands in it. Throws, making nothing, when that would be longer, or when the shared folder is not a folder of this user's
    that only this user may write (a link put there, say): the caller fails its job by name. The worker's sandbox may write the folder
    made (reel-kit-worker-tools.js workerSandbox) and never the shared one around it. */
export function freshClaudeTmp({ tmp, uid }, most = CLAUDE_TMP_MOST) {
  const theirs = claudeTmpOf({ tmp, uid });
  if (Buffer.byteLength(theirs) > most) throw new Error(`${theirs} would be longer than the ${most} bytes Claude Code keeps its temp folder at`);
  const shared = join(tmp, `claude-${uid}`);
  try {
    mkdirSync(shared, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  const there = lstatSync(shared);
  if (!there.isDirectory() || there.uid !== process.getuid() || (there.mode & 0o022) !== 0) throw new Error(`${shared} is not a folder of this user's alone`);
  return mkdtempSync(join(shared, "r"));
}

/** Make the run's temporary folder fresh: what an earlier run left there taken away (a link in its place taken away as a link). Throws
    when what is there can't be taken away, or the folder can't be made: a run is never started in a temp folder that holds an earlier
    run's files (the caller fails its job by name). The folder itself is made only where nothing is (RENDER-1): a process an earlier
    run left, still allowed by that run's sandbox to write this path, could put a link here between the delete and the make, and a
    make that took what is there would then give the new run's write root, and its TMPDIR, at wherever the link leads. Such a link
    makes this throw EEXIST, and is left where it is. */
export function freshTmp(tmp) {
  let there = null;
  try {
    there = lstatSync(tmp);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (there !== null) rmSync(tmp, { recursive: there.isDirectory(), force: true });
  mkdirSync(dirname(tmp), { recursive: true });
  mkdirSync(tmp);
}

/** The most of the Mac's worker record read: the worker's claude and what Studio ran for it, a few hundred entries at the very most
    (RECORD_HF_MOST), far under this. */
const RECORD_MOST = 1 << 20;
/** The most HyperFrames calls and groups under them kept in the record: more than a run notes (reel-kit-hf.js: HF_AT_ONCE calls, each
    with the groups noted under it), so that the record is always one the next job can read. */
const RECORD_HF_MOST = 1000;

/** Stop a worker an earlier runner left running (macWorkerFile), and the HyperFrames calls it was served, before this one starts: it is
    the Mac's one worker. Each is stopped only when it is surely the process the record names (its pid and when it started), with
    whatever runs under it, all of them together and within one `grace` (reel-kit-hf.js stopLeft, which checks each number again
    before it kills). Its own project's studio.json
    then reads stopped at its step (statusOf). A render (reel-kit-render.js) records its own process group there too, and stops one
    left running before it starts. A record that was read is taken away; one that can't be read (not a plain file of its size, not
    JSON) is left where it is and said in the log: nothing it names was stopped, and the next worker's own record takes its place.
    Then what CoreML left in this Mac's per-user temp folder (`userTemp`, reel-kit-profile.js userTempOf by default; a test's) for a
    cutout among them, by each number the record names that no process has now (reel-kit-hf.js clearCoremlLeft; the review of #94). */
export async function stopLeftOver(home, { alive, startOf, grace, wait, log, run = spawnSync, userTemp = userTempOf }) {
  const file = macWorkerFile(home);
  if (!isThere(file)) return;
  let left = null;
  try {
    left = JSON.parse(readCapped(file, RECORD_MOST) ?? "null");
  } catch {
    left = null;
  }
  if (!isObject(left)) {
    log("The record a runner left of its Reel Kit worker on this Mac could not be read, so nothing it names was stopped, and it is left as it is.");
    return;
  }
  // The worker, and the HyperFrames calls Studio was running for it (the record's `hf`), each with whatever it started under it (its
  // browser): all asked to stop together, and one `grace` waited for the lot (reel-kit-hf.js stopLeft), as this is inside the Mac's lock.
  const entries = [];
  if (surely(left.pid, left.start, alive, startOf)) {
    log(`A Reel Kit worker left running (process ${left.pid}) was stopped before the next one started.`);
    entries.push({ pid: left.pid, start: left.start });
  }
  for (const call of Array.isArray(left.hf) ? left.hf.filter(isObject) : []) {
    if (!surely(call.pid, call.start, alive, startOf) || entries.some((one) => one.pid === call.pid)) continue;
    log(`A HyperFrames call left running for a Reel Kit worker (process ${call.pid}) was stopped before the next one started.`);
    entries.push({ pid: call.pid, start: call.start });
  }
  await stopLeft(entries, { grace, alive, wait, run });
  // A cutout killed with its runner, or during its compile, left CoreML's files: cleared by its number once no process has it, so that
  // a number another process has taken since is left alone.
  const named = [left.pid, ...(Array.isArray(left.hf) ? left.hf.filter(isObject).map((call) => call.pid) : [])];
  const gone = [...new Set(named.filter((pid) => Number.isInteger(pid) && pid > 0 && !alive(pid)))];
  const dir = userTemp();
  if (typeof dir === "string") clearCoremlLeft(dir, { pids: gone });
  rmSync(file, { force: true });
}

/** Whether something is at `name` in the folder the process is in, a link or a dangling one among them. */
const takenHere = (name) => {
  try {
    lstatSync(name);
    return true;
  } catch {
    return false;
  }
};
/** `name`, or when something is there already the first free `<stem>-<n><ext>` from 2: a rename never lands on another file. */
function freeHere(name) {
  if (!takenHere(name)) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 2; ; n++) if (!takenHere(`${stem}-${n}${ext}`)) return `${stem}-${n}${ext}`;
}

/** Give each file and folder in the project's from-you/, and in the folders there, a name the worker's commands can carry
    (reel-kit-worker-tools.js plainFromYouName, RK7-4) before the worker starts: macOS puts a narrow no-break space in every
    screenshot's own name, which Claude Code refuses in any command, and the guard refuses ! $ ` " \ in a quoted path. Never over a name
    that is there (freeHere). Each folder is gone into from the project itself (pinned, `root` the id Studio recorded; each step a
    folder of its own, never a link), so nothing is renamed through a link, and nothing outside the project is touched. How many were
    renamed: her names are never logged. */
function plainFromYou(dir, root) {
  let renamed = 0;
  const walk = (into) => {
    const folders = [];
    try {
      pinned(dir, () => {
        for (const entry of readdirSync(".", { withFileTypes: true })) {
          let name = entry.name;
          const plain = plainFromYouName(name);
          if (plain !== name) {
            try {
              const free = freeHere(plain);
              renameSync(name, free);
              name = free;
              renamed++;
            } catch {
              // left as it is: the worker can still copy its folder whole
            }
          }
          if (entry.isDirectory()) folders.push(name);
        }
      }, { root, into });
    } catch (e) {
      if (unpinned(e)) return;
      throw e;
    }
    for (const name of folders) walk([...into, name]);
  };
  walk(["from-you"]);
  return renamed;
}

/** Take the worker's status file away before a run, so that a step from an earlier job is never read as this one's: in the project's
    own `work` folder, gone into from the project itself (pinned; `root`, the id Studio recorded for the project). false when that
    `work` is a link or no folder of the project's own, and nothing was taken away (nothing is read through it either:
    readWorkerStatus). */
function clearStatus(dir, root) {
  try {
    pinned(dir, () => {
      try {
        if (!lstatSync(STATUS_NAME).isDirectory()) rmSync(STATUS_NAME, { force: true });
      } catch {
        // none there
      }
    }, { root, into: ["work"] });
    return true;
  } catch (e) {
    if (e?.code === "ENOENT") return true;
    if (e?.code === UNPINNED) return false;
    throw e;
  }
}

/** Her notes kept with a revise, or her ask with a style job (jobNotesFile), as the prompt takes them; none when there are none or they can't be read whole. */
function keptNotes(home, slug) {
  try {
    return notesOf(JSON.parse(readCapped(jobNotesFile(home, slug), 1 << 20) ?? "[]"));
  } catch {
    return [];
  }
}

/** Whether anything at all is at `path`, a link that leads nowhere too. */
const isThere = (path) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

/** Whether a project's studio.json names its slug, which names its settings, notes and temp folder: no two projects share them. */
const hasSlug = (state) => isObject(state) && typeof state.slug === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(state.slug);

/** Run the worker for `job` in the project `dir`, once it holds the Mac, and resolve how it ended.
    The project is a write root of the worker's sandbox, so the worker could move it away and put a link (or another folder) at its path,
    and could do so between any look at the path and what follows the look. What it is (rootOf: device and inode) is recorded first,
    before the first look. Two things then hold, and they are not the same:
    - `ours` is a look, and only that: it says whether the folder at the path is still the one recorded, so that the job can stop
      early (`failed`, `why: "unsafe"`, one line of the log; while the worker runs, the status copy notices and stops it). It makes
      nothing that follows it safe, as the path can change right after it.
    - What Studio writes, takes away or reads and trusts in the project goes through the folder itself, pinned (reel-kit-state.js
      pinned, with the recorded `root`: `inProject`): every write of its studio.json (`mark`, `fail`), each read of it, the status
      file taken away before the run and copied while it runs (in the project's own `work`, stepped into), the fingerprint, and each
      move of the look over it (sweepOwn). Nothing of those lands in, or comes from, another folder, whatever is done to the path
      meanwhile; a pin that can't be taken ends the job as `ours` does.
    What it does not hold: a folder the worker made itself and put at the path before the root was recorded (a worker a dead runner
    left) is taken for the project, which gives sandboxed code nothing it did not already write; and the walk of the look reads by
    path (it gives the look up when a folder under it is not where it was). */
async function work(ctx, spec, deps) {
  // The run's own folder for Claude Code's temp files (workIn makes it) goes when the run ends, however it ends.
  const made = { claudeTmp: null, root: null };
  try {
    return await workIn(ctx, spec, deps, made);
  } finally {
    if (made.claudeTmp !== null) dropClaudeTmp(made, deps.log);
  }
}

/** Take away the run's folder for Claude Code's temp files (`claudeTmp`), whole, while it is the folder Studio made (`root`, rootOf): a
    link or another folder put at its path is left as it is, and said. */
function dropClaudeTmp({ claudeTmp, root }, log) {
  if (root === null || rootOf(claudeTmp) !== root) {
    log(`Claude Code's temp folder of a Reel Kit worker, ${claudeTmp}, is no longer the folder Studio made for it, so it was left as it is.`);
    return;
  }
  try {
    rmSync(claudeTmp, { recursive: true, force: true });
  } catch (e) {
    log(`Claude Code's temp folder of a Reel Kit worker, ${claudeTmp}, could not be taken away (${e.code || e.message}).`);
  }
}

/** work's own steps. `made` is where it notes the folder it makes for Claude Code's temp files, for work to take away. */
async function workIn(ctx, { dir, job, notes, from, resume }, deps, made) {
  const { claude, log, every, limit, grace, wait } = deps;
  const home = ctx.home;
  const steps = JOBS[job];
  const root = rootOf(dir);
  let replaced = false;
  const ours = () => {
    if (!replaced && root !== null && rootOf(dir) === root) return true;
    if (!replaced) log(`Reel Kit's project at ${dir} is no longer the folder Studio made (it was replaced, by a link or another folder), so nothing more was looked at or written through it.`);
    replaced = true;
    return false;
  };
  const unsafeEnd = () => ({ state: "failed", why: "unsafe", step: from });
  /** Run `fn` in the project itself (pinned: the folder recorded, whatever its path now leads to) and give what it gives; `otherwise`
      when the folder at the path is no longer that one, which is said once, as `ours` says it, and nothing is run. What `fn` throws
      is thrown on. */
  const inProject = (fn, otherwise) => {
    if (replaced || root === null) {
      ours();
      return otherwise;
    }
    let threw = null;
    let gave;
    try {
      gave = pinned(dir, () => {
        try {
          return fn();
        } catch (e) {
          threw = { e };
          return undefined;
        }
      }, { root });
    } catch (e) {
      if (!unpinned(e)) throw e;
      if (!replaced) log(`Reel Kit's project at ${dir} is no longer the folder Studio made (it was replaced, by a link or another folder), so nothing more was looked at or written through it.`);
      replaced = true;
      return otherwise;
    }
    if (threw) throw threw.e;
    return gave;
  };
  const stateNow = () => inProject(readStateHere, null);
  const before = stateNow() ?? {};
  const mark = (fields) => void inProject(() => writeStateHere({ ...(readStateHere() ?? {}), ...fields }));
  const tools = { project: dir, kit: kitDir(home), rkHome: reelKitHome(home), bin: binDir(home) };
  if (!ours()) return unsafeEnd();
  if (!hasSlug(before)) return { state: "failed", why: "no slug", step: from };
  const slug = before.slug;
  const fail = (why) => {
    if (!ours()) return unsafeEnd();
    mark({ state: "failed", job, step: from, pid: process.pid, runner: deps.runner, why });
    return { state: "failed", why, step: from };
  };
  if (!claude) return fail("no claude");
  if (!isObject(ctx.settings) || typeof ctx.settings.root !== "string") return fail("no settings");
  // HyperFrames is Studio's to run (RK21, option 1): a Mac whose npx would start it itself, inside the worker's sandbox where its Chrome
  // can't run, was set up before that. Nothing is started there.
  if (!npxAsks(home)) {
    log(`Reel Kit on this Mac was set up before Studio ran HyperFrames for it, so nothing was started for ${slug}: Jason sets Reel Kit up again first.`);
    return fail("npx");
  }

  // Studio's own names in the project that Studio did not write (ownFile is its list) are set aside, out of the project, before the run
  // and after it. What is found before it (left by a run whose runner died, say) refuses this run: nothing is started.
  // Before each look, whatever still holds the project or the temp folder open is named in the log, and left running: it may be hers.
  const look = async (said) => {
    await stopHolders({ dirs: [dir, workerTmp(home, slug), ...(made.claudeTmp !== null ? [made.claudeTmp] : [])], said, run: deps.run, startOf: (pid) => deps.startOf(pid, deps.run), log });
    return sweepProject(home, slug, dir, { said, log, root });
  };
  // A write Claude Code left half done (a worker that died with its runner, in the middle of a write) is set aside and said by the
  // look itself, and the job goes on: it is no one's planting. Anything else found, or anything that could not be set aside, starts nothing.
  const found = await look(`Before the Reel Kit worker for ${slug} started`);
  if (found.planted.length && !(found.left.length === 0 && found.planted.every((rel) => found.torn.includes(rel)))) return fail("own");
  // What she put in from-you/ gets names the worker's commands can carry (RK7-4).
  const plained = replaced || root === null ? 0 : plainFromYou(dir, root);
  if (plained) log(`${plained} ${plained === 1 ? "name" : "names"} in from-you/ of ${slug} ${plained === 1 ? "was" : "were"} made plain, so that the worker's commands can name them.`);

  // Her notes (a style job's: her ask) go with the job, so that a resume sends them again.
  const given = resume ? (job === "revise" || job === "style" ? keptNotes(home, slug) : []) : notesOf(notes);
  if (!resume) writeWhole(jobNotesFile(home, slug), `${JSON.stringify(given, null, 2)}\n`);
  const tmp = workerTmp(home, slug);
  try {
    freshTmp(tmp);
  } catch (e) {
    log(`The temp folder of Reel Kit's worker for ${slug} could not be made fresh (${e.code || e.message}), so no worker was started: Jason takes away what an earlier run left there.`);
    return fail("tmp");
  }
  const facts = deps.facts ?? factsOf(home, ctx.settings, {});
  // Claude Code's own temp files go in a short folder of the run's own (freshClaudeTmp, RK7-7), never in the folder every Claude Code
  // process of this user shares, which Claude Code would otherwise give each of the worker's commands as a place it may write whole.
  let claudeTmp;
  try {
    claudeTmp = (deps.claudeTmp ?? freshClaudeTmp)(facts);
    made.claudeTmp = claudeTmp;
    made.root = rootOf(claudeTmp);
  } catch (e) {
    log(`Claude Code's temp folder for Reel Kit's worker for ${slug} could not be made (${e.message}), so no worker was started.`);
    return fail("tmp");
  }
  // A style job runs Reel Kit's style.py through Studio's offline wrapper: put there whole from this checkout, where the worker can read
  // it and never write it (styleWrapperOf).
  if (job === "style") {
    const wrapper = styleWrapperOf(reelKitHome(home));
    mkdirSync(dirname(wrapper), { recursive: true });
    writeWhole(wrapper, readFileSync(join(ctx.checkout ?? thisCheckout(), "tool", "reel-kit", "style-offline.py"), "utf8"));
  }
  const settingsFile = settingsFileOf(home, slug);
  writeWhole(settingsFile, `${JSON.stringify(workerSettings({ checkout: ctx.checkout ?? thisCheckout(), node: ctx.node ?? process.execPath, ...tools, facts, tmp, claudeTmp }), null, 2)}\n`);
  // Every HyperFrames call of this run is Studio's to run, outside the worker's sandbox and inside Studio's own profile (reel-kit-hf.js):
  // the render's profile, for this project and this temp folder, written out of the worker's reach.
  const node = ctx.node ?? process.execPath;
  const hfProfile = hfProfileFile(home, slug);
  writeWhole(hfProfile, renderProfile({ checkout: ctx.checkout ?? thisCheckout(), ...tools, facts, tmp, programs: programsOf(home, node) }));
  const lists = WORKER_TOOLS({ ...tools, tmp, claudeTmp });
  const carryOn = resume && typeof before.session === "string" ? before.session : null;
  let session = carryOn ?? randomUUID();
  const args = workerArgs({ settingsFile, ...lists, ...(carryOn ? { resume: carryOn } : { session }) });
  // The edit's choice of takes, recorded when it was started, goes with every job of it: a carry on and her notes keep it.
  const takes = before.takes === "keep" || before.takes === "cut" ? before.takes : undefined;
  const prompt = workerPrompt({ job, ...tools, title: typeof before.title === "string" ? before.title : null, notes: given, from, resumed: Boolean(resume), takes });

  /** What the Mac's worker record says of this run's claude, once it runs. */
  let record = null;
  // Studio serves the worker's HyperFrames requests from before it starts until it has ended (stopped in the `finally` below). When that
  // can't be set up (its answers' folder can't be made), no worker is started: without it every HyperFrames call would wait unanswered.
  // The Mac user's name from this run's own environment (her chat's, which the detached half inherits less CLAUDECODE: detached.js
  // spawnDetached), else the Mac's: claude finds its sign-in by it (RK7-11).
  const base = reelKitBase({ home, env: ctx.deps?.env || process.env });
  const env = workerEnv({ home, node, base, tmp, slug, claudeTmp });
  // The cutout (cutout.py's background removal) runs only on a Mac whose cutout is set up as the pin has it, under a profile of its own
  // written beside the run's, and with the cutout's home as HOME, where HyperFrames finds its model and onnxruntime-node. Otherwise
  // Studio refuses that one call in a line that says so.
  let cutout = null;
  if ((deps.cutoutReady ?? cutoutReady)(home)) {
    const file = hfCutoutProfileFile(home, slug);
    // With this Mac's per-user temp folder, where onnxruntime's CoreML writes its compiled model, so that the cutout runs on the Neural
    // Engine (reel-kit-profile.js coremlNeeds); without it, on the CPU as before.
    const userTemp = (deps.userTemp ?? userTempOf)();
    writeWhole(file, cutoutProfile({ checkout: ctx.checkout ?? thisCheckout(), ...tools, facts, tmp, cutout: cutoutHome(home), programs: cutoutProgramsOf(home, node), userTemp }));
    cutout = { profile: file, userTemp, env: { ...reelKitEnv({ home, node, base: { ...base, HOME: cutoutHome(home) } }), ...hyperframesPins(home), TMPDIR: tmp } };
  }
  let hf;
  try {
    hf = serveHyperframes({
      ask: askDirOf(tmp), answers: answersDirOf(reelKitHome(home), slug), profile: hfProfile, node, cli: hfCli(home), tools, name: slug, cutout,
      env: { ...reelKitEnv({ home, node, base }), ...hyperframesPins(home), TMPDIR: tmp }, sandboxExec: deps.sandboxExec,
      every: Math.min(every, 200), limit, grace, wait, startOf: (pid) => deps.startOf(pid, deps.run), alive: deps.alive, log,
      // Each call it runs is kept beside the worker's claude in the Mac's one record, never in its place.
      running: (list) => {
        if (record !== null) writeWhole(macWorkerFile(home), `${JSON.stringify({ ...record, hf: list.slice(0, RECORD_HF_MOST) })}\n`);
      }
    });
  } catch (e) {
    log(`Studio could not be set up to run HyperFrames for Reel Kit's worker for ${slug}, so no worker was started: ${e.code || e.message}.`);
    return fail("hf");
  }

  if (!ours()) {
    await hf.stop();
    return unsafeEnd();
  }
  if (!clearStatus(dir, root)) log(`Reel Kit's work folder in ${slug} is a link, or not a folder of the project's own, so the status file in it was not taken away, and none is read through it.`);
  try {
    // `resumedAt`: the step a carry on began at, so that her chat counts the time left from there (review of #91, finding 4).
    mark({ state: "working", job, step: from, pid: process.pid, runner: deps.runner, why: "", session, needs: resume && Array.isArray(before.needs) ? before.needs : [], resumedAt: resume ? from : undefined });
  } catch (e) {
    await hf.stop();
    throw e;
  }

  // Its own process group, so that everything it starts (Python, ffmpeg) is stopped with it. HyperFrames and its browser are Studio's
  // own children, each a group of its own, stopped by `hf.stop()`.
  // It is started from inside the project itself (pinned, the folder recorded) and given no folder by name, so that it starts in
  // that folder whatever its path leads to at that moment: a start by the path would follow a link put there, and the worker's
  // claude, which is not sandboxed itself, would be at work in the folder the link names.
  let child;
  try {
    child = inProject(() => spawn(claude, args, { env, stdio: ["pipe", "pipe", "pipe"], detached: true }), null);
  } catch (e) {
    await hf.stop();
    throw e;
  }
  if (child === null) {
    await hf.stop();
    return unsafeEnd();
  }
  let exited = false;
  const closed = new Promise((done) => {
    child.on("error", () => done({ code: 127, signal: "" }));
    child.on("exit", () => (exited = true));
    child.on("close", (c, s) => done({ code: c, signal: s }));
  });
  let init = null;
  let unsafe = false;
  let usage = false;
  let result = null;
  let timedOut = false;
  let stderr = "";
  let poll = null;
  let clock = null;
  let code;
  let signal;
  let planted = [];
  let halfDone = false;
  let through = false;
  let stops = null;
  // From here on, whatever throws, its process group is stopped, and the project looked over, before the Mac's lock is let go.
  try {
    const workerStart = child.pid ? processStart(child.pid) : null;
    if (child.pid) {
      record = { pid: child.pid, start: workerStart, dir, at: new Date().toISOString() };
      writeWhole(macWorkerFile(home), `${JSON.stringify(record)}\n`);
      mark({ worker: child.pid, workerStart: workerStart ?? undefined });
      deps.started?.(child.pid);
    }
    child.stdin.on("error", () => {});
    child.stdin.end(prompt);
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));

    let fault = "";
    const stopAll = () => (child.pid ? killGroup(child.pid, { grace, gone: () => exited, wait }) : Promise.resolve());
    // Stopped from outside (SIGTERM, SIGINT or SIGHUP: detached.js catchStops), its claude, in a session of its own that the runner's
    // end never reaches, is stopped as at its time limit, the job ends stopped at its step as when it is killed, and runJob ends the
    // runner by that signal once the Mac is let go of (LEFT-1a). At the SIGTERM claude exits 143 and its own shutdown kills the command
    // it was running (an ffmpeg ended 137 on the real worker, Claude Code 2.1.335, RK20), so what that command had half made is lost.
    stops = catchStops((signal) => {
      if (deps.stopped) deps.stopped.by = signal;
      log(`Reel Kit's worker for ${slug} was stopped: Studio's run of it was sent ${signal}.`);
      void stopAll();
    }, deps.signals ?? process);
    const copy = () => {
      if (unsafe) return;
      // A project swapped for a link while it runs: the worker is stopped, and nothing is read or written through it.
      if (!ours()) return void stop("its project folder was replaced while it ran");
      try {
        const status = readWorkerStatus(dir, job, { root });
        if (status === null) return;
        if (status.fault) {
          if (status.fault !== fault) log(`Reel Kit's worker-status.json in ${slug} was ignored: ${status.fault}.`);
          fault = status.fault;
          return;
        }
        fault = "";
        const now = stateNow() ?? {};
        if (now.step !== status.step || JSON.stringify(now.needs ?? []) !== JSON.stringify(status.needs) || now.minutesLeft !== status.minutesLeft) mark({ step: status.step, needs: status.needs, minutesLeft: status.minutesLeft });
      } catch (e) {
        log(`Reel Kit's worker status for ${slug} could not be copied: ${e.code || e.message}.`);
      }
    };
    const stop = (why) => {
      log(`Reel Kit's worker for ${slug} was stopped: ${why}.`);
      unsafe = true;
      void stopAll();
    };
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      try {
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          return;
        }
        if (!isObject(event) || unsafe) return;
        if (init === null) {
          if (event.type !== "system" || event.subtype !== "init") return void stop("it did something before it said how it started");
          init = event;
          const why = startFault(event);
          if (why) return void stop(`it did not start as it was told (${why})`);
          // The Claude Code it ran on, kept, and a line when it is not the one the last run said: its flags and events were checked on one.
          const version = typeof event.claude_code_version === "string" && /^[0-9A-Za-z.+-]{1,40}$/.test(event.claude_code_version) ? event.claude_code_version : null;
          const last = stateNow()?.claudeCode;
          if (version !== null && version !== last) {
            if (typeof last === "string") log(`Reel Kit's worker for ${slug} ran on Claude Code ${version}; the last run was on ${last}.`);
            mark({ claudeCode: version });
          }
          if (typeof event.session_id === "string" && event.session_id !== session) {
            session = event.session_id;
            mark({ session });
          }
          return;
        }
        if (usageLimited(event)) usage = true;
        if (event.type === "result") result = event;
        copy();
      } catch (e) {
        log(`Reel Kit's worker stream for ${slug} could not be read: ${e.code || e.message}.`);
      }
    });
    poll = setInterval(copy, every);
    clock = setTimeout(() => {
      timedOut = true;
      void stopAll();
    }, limit);
    ({ code, signal } = await closed);
    copy();
    through = true;
  } finally {
    clearInterval(poll);
    clearTimeout(clock);
    // Anything it left running in its group goes with it.
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // nothing left
      }
      // Its `claude` is gone before the project is looked over (it is, but when something threw).
      for (let waited = 0; waited < grace && !exited; waited += 25) await wait(25);
    }
    // What Studio ran of HyperFrames for it goes too, before the project is looked over.
    await hf.stop();
    // Studio's own names left anywhere in the project (a folder moved in, a link): each is set aside and named in the log, and the run
    // fails, also when something threw (the throw goes on its way after).
    const looked = await look(`After the Reel Kit worker for ${slug} ended`);
    planted = looked.planted;
    // A worker stopped in the middle of a write leaves it in Claude Code's own staging folder: set aside and said, and not counted
    // against a run that was stopped (her usage, its time limit, a signal). After a run that ended by itself it is a find like any other.
    halfDone = planted.length > 0 && looked.left.length === 0 && planted.every((rel) => looked.torn.includes(rel));
    if (planted.length && !through && !halfDone) {
      try {
        mark({ state: "failed", why: "own", worker: undefined, workerStart: undefined });
      } catch (e) {
        log(`Reel Kit's worker for ${slug} left Studio's own names in its project, and its studio.json could not say so: ${e.code || e.message}.`);
      }
    }
    // Last: a second signal while all this ran was taken for the first.
    stops?.off();
  }

  const at = stateNow() ?? {};
  const reached = at.step === steps.at(-1);
  const finished = result !== null && result.is_error === false && code === 0;
  // Stopped from outside: its claude ended by a signal, or caught the stop and exited 143 as Claude Code does (LEFT-1a-143), or this run
  // was sent the stop itself. At a logout or a shutdown the system sends claude its SIGTERM too, which may end it before the runner's
  // own listener has run.
  const killed = Boolean(signal || code === 143 || stops?.seen() || deps.stopped?.by);
  let end;
  if (unsafe || !ours()) end = { state: "failed", why: "unsafe" };
  else if (planted.length && !(halfDone && (timedOut || usage || killed))) end = { state: "failed", why: "own" };
  else if (usage && !(finished && reached)) end = { state: "stopped", why: "usage" };
  else if (timedOut) end = { state: "stopped", why: "time" };
  else if (finished) end = reached ? { state: JOB_ENDS[job], why: "" } : { state: "stopped", why: "unfinished" };
  else if (killed) end = { state: "stopped", why: "killed" };
  else end = { state: "failed", why: "error" };
  // An edit built to render records what it is (Task 14, Decision 6): its render refuses it once it was changed in HyperFrames. One that
  // can't be fingerprinted (a link in it) is not ready: it fails, as a render of what a link leads to is never made. An earlier render's
  // outcome is of an edit no longer there.
  let recorded = {};
  if (end.state === "ready") {
    try {
      // Read in the project itself, by its own names: never what a link at its path leads to.
      recorded = { fingerprint: inProject(() => compositionFingerprint(".")), lastRender: undefined };
    } catch (e) {
      log(`Reel Kit's ${slug} could not be fingerprinted, so it is not ready to render: ${e.code || e.message}.`);
      end = { state: "failed", why: "fingerprint" };
    }
    if (replaced) {
      recorded = {};
      end = { state: "failed", why: "unsafe" };
    }
  }
  // What Claude Code printed last and what the worker said last are theirs, never a line of Studio's: each is made one plain line.
  if (end.state === "failed" && !unsafe && end.why !== "fingerprint") log(`Reel Kit's worker for ${slug} ended ${code ?? signal}: ${logLine(stderr.trim().split("\n").at(-1))}`);
  // What it said last, for Jason, however the job ended (WORKER.md: a refused command it needed is said there, and so is the last line
  // of work/cutout.log when an edit was made without the cutout, cutout-serve-1).
  if (typeof result?.result === "string") {
    const said = logLine(result.result).slice(0, 300);
    log(end.state === JOB_ENDS[job] ? `Reel Kit's worker for ${slug} ended at ${logLine(at.step ?? from)}: ${said}` : `Reel Kit's worker for ${slug} stopped at ${logLine(at.step ?? from)} (${end.why}): ${said}`);
  }
  // The job ended as it ended whether or not its studio.json can say so: a write that fails here is said, and the end is given.
  try {
    mark({ ...end, ...recorded, worker: undefined, workerStart: undefined, minutesLeft: undefined });
  } catch (e) {
    log(`Reel Kit's worker for ${slug} ended ${end.state}${end.why ? ` (${end.why})` : ""}, and its studio.json could not say so: ${e.code || e.message}.`);
  }
  try {
    const left = JSON.parse(readCapped(macWorkerFile(home), 64 * 1024) ?? "null");
    if (isObject(left) && left.pid === child.pid) rmSync(macWorkerFile(home), { force: true });
  } catch {
    // the record is another's, or none
  }
  return { ...end, step: typeof at.step === "string" ? at.step : from };
}

/** Run one job of the Reel Kit worker, start to end; it resolves { state, why, step, dir }, and `made` when it made the project. `spec`:
    - `job`, one of JOBS; `dir`, the project, when it is made; or, for an edit whose project is not made yet, `make` (what scaffold takes:
      { found, record, key, mode, title, version }) with `episode`, `key`, `version` and `mode` for the queue record, and `queued`, the id
      of the entry her chat wrote for this run (enqueue), which it takes for its own;
    - `notes`, her notes for a revise ({ beat, text, at }), kept with the job (jobNotesFile, beside its settings, out of its reach); `from`, the step to start from (the
      job's first by default); `resume`, to carry on a stopped job: its job (studio.json's, and a `job` given must be the same, or nothing
      is done: `why: "job"`), from the step studio.json says, in its own session, with a revise's notes again.
    In this order: the job is marked queued (its studio.json, or the queue record), before anything waits, with this run's pid and its
    start (`runner`, startKept: a number is used again, seam-1); it waits for the Mac-wide lock while another job holds it
    (waitForMac), and gives up once one run has held it `waitMost` ms on end: then nothing is run, a made project is marked stopped at the
    step it would have started from, `why: "waited"`, so that "carry on" runs it, and a new edit's queue entry is taken away, the job
    ending failed, `why: "waited"`; inside the lock, a worker an earlier runner left running is stopped (macWorkerFile), then, for `make`, its
    project is made (scaffold: her pack synced, the folder, the copy, new.py) and its queue record taken away; then the worker runs, in its
    own process group, which is stopped whole (SIGTERM, then SIGKILL after `grace`) when it runs out of time or does not start as told, and
    the lock is let go whatever happened. Before the worker is started, and after it has ended (also when something threw), every
    process that still holds the project or the run's temp folder open is named in the log and left running (reel-kit-worker-own.js
    stopHolders: it kills nothing, as a holder may be hers) and the project
    is looked over for Studio's own names (sweepOwn): each that Studio did not note (`noteOwnFile`), or that is no longer the file
    noted, is moved to `asideDir`'s `<slug> set aside/<when>/`, out of the worker's reach, never deleted, and the run is
    `failed`, `why: "own"`; found before the worker starts, nothing is started. A project whose run is running is left as it is: { state, why: "running" }, but one marked queued by this very run (by its pid); one whose run died
    but whose `claude` still runs is queued, and that `claude` stopped once this job holds the Mac.
    `deps`: `claude` (the program; findPrograms' by default), `scaffold` and `scaffoldDeps`, `inLock` (a made project's last look, inside
    the lock: "" or why the job is not run), `alive`, `startOf` (processStart), `wait` (ms
    to a promise), `every` (how often, in ms, the lock and the status file are looked at), `waitMost` (MAC_WAIT_MS), `limit`, `grace`, `facts` (settings.js factsOf of
    ctx.settings by default), `log`, `run` (spawnSync: `lsof` and `ps`, for what holds the project open), `started`, called with the `claude` pid once it runs (a test's, to throw there), `cutoutReady` (reel-kit-install.js cutoutReady by default: whether this Mac's cutout is set up; a test's), `userTemp` (reel-kit-profile.js userTempOf by default: this Mac's per-user temp folder, for the cutout's CoreML; a test's), `claudeTmp` (freshClaudeTmp by default: makes the run's folder for Claude Code's temp files, given this Mac's facts; a test's, in its made-up home), `signals` (process: where SIGTERM, SIGINT and SIGHUP are caught while its worker runs, LEFT-1a) and `endBy` (detached.js endBy: how this run ends by such a signal once all is let go of; a test's). `sandboxExec`, the program Studio runs the worker's HyperFrames calls through: always given (her chat's detached half gives macOS's own, reel-kit-commands.js jobDeps), and a job with none is a throw before anything is marked (reel-kit-profile.js sandboxProgram). `ctx`: `home`, `settings` (this Mac's: BRIMM Video's place for the sandbox), `checkout`, `node`, `deps` (its `env`, else process.env: the run's own environment, where the Mac user's name comes from, reel-kit.js reelKitBase; RK7-11). */
export async function runJob(ctx, spec, deps = {}) {
  const stopped = { by: "" };
  try {
    return await runOnce(ctx, spec, deps, stopped);
  } finally {
    // Stopped from outside while its worker ran (LEFT-1a): its claude and its HyperFrames calls are stopped by now, its project marked
    // and the Mac's lock let go of, and this run ends by that signal, as it would have.
    if (stopped.by) (deps.endBy ?? endBy)(stopped.by, deps.signals ?? process);
  }
}

/** runJob's run itself: `stopped` is handed to the worker's run, which keeps there a signal that stopped it. */
async function runOnce(ctx, spec, deps, stopped) {
  const {
    claude = findPrograms().claude, scaffold: make = scaffold, scaffoldDeps = {}, inLock, alive = isRunning, startOf = processStart,
    wait = (ms) => new Promise((r) => setTimeout(r, ms)), every = 2000, limit = WORKER_MS, grace = 5000, facts, log = () => {}, run = spawnSync,
    waitMost = MAC_WAIT_MS
  } = deps;
  const home = ctx.home;
  sandboxProgram(deps.sandboxExec, "runJob");
  /** This run's own start, kept with its pid in each mark and its queue entry (`runner`, startKept, seam-1): undefined, and so no
      start kept (and an earlier run's taken away), when `ps` can't say it. */
  const mine = startOf(process.pid);
  const runner = typeof mine === "string" ? { pid: process.pid, start: mine } : undefined;
  let dir = spec.dir ?? null;
  if (dir === null && !isObject(spec.make)) throw new Error("runJob: a job is given its project, or what makes it");
  const before = dir !== null ? readState(dir) : null;
  let job = spec.job;
  if (spec.resume && dir !== null && before !== null && Object.hasOwn(JOBS, before.job ?? "")) {
    if (job !== undefined && job !== before.job) {
      const status = statusOf(dir, alive, startOf);
      return { state: status.state, why: "job", step: status.step, dir };
    }
    job = before.job;
  }
  if (!Object.hasOwn(JOBS, job ?? "")) throw new Error(`runJob: ${JSON.stringify(job)} is not a job`);
  const at = new Date().toISOString();

  let from = spec.from ?? JOBS[job][0];
  let entry = null;
  /** A project whose path is a link, or not a folder (a worker before may have swapped it), is never read or written through: said, and
      nothing is run. */
  const unsafe = (step) => {
    log(`Reel Kit's project at ${dir} is no longer the folder Studio made (it is a link, or not a folder), so its ${job} was not run and nothing was written through it.`);
    return { state: "failed", why: "unsafe", step, dir };
  };
  /** Mark the project in its own folder (pinned: read and written by its own names, in one go): false when it can't be gone into. */
  const markHere = (fields) => {
    try {
      pinned(dir, () => writeStateHere({ ...(readStateHere() ?? {}), ...fields }));
      return true;
    } catch (e) {
      if (!unpinned(e)) throw e;
      return false;
    }
  };
  if (dir !== null) {
    if (rootOf(dir) === null && isThere(dir)) return unsafe("");
    const status = statusOf(dir, alive, startOf);
    if (status === null) return { state: "failed", why: "no project", step: "", dir };
    if (!hasSlug(before)) return { state: "failed", why: "no slug", step: status.step, dir };
    // A project Studio opened in the HyperFrames app is the app's from then on (plan Task 17): nothing of the worker's runs in it again,
    // and nothing of it is marked. Further Reel Kit changes are a new version.
    if (wasOpened(home, before.slug)) return { state: status.state, why: "opened", step: status.step, dir };
    // A project marked queued by this very run (her chat's first half marks it with the pid of the run it starts) is this job's own. A
    // run is judged by its start too, when that was kept: a number is used again (seam-1).
    const runs = status.pid !== null && status.pid !== process.pid && stillRuns(status.pid, startKept(before), alive, startOf);
    if ((status.state === "working" || status.state === "queued") && runs) return { state: status.state, why: "running", step: status.step, dir };
    if (spec.resume) from = JOBS[job].includes(status.step) ? status.step : JOBS[job][0];
    if (!JOBS[job].includes(from)) throw new Error(`runJob: ${JSON.stringify(from)} is not a step of ${job}`);
    if (!markHere({ state: "queued", job, step: from, pid: process.pid, runner, why: "", queuedAt: at })) return unsafe(status.step);
  } else {
    // The entry her chat's first half wrote for this run (`queued`, its id) is taken for its own: one entry per job.
    entry = { id: typeof spec.queued === "string" && spec.queued !== "" ? spec.queued : randomUUID(), episode: spec.episode, key: spec.key, version: spec.version ?? null, mode: spec.mode, job, at, pid: process.pid, runner };
    changeQueue(home, (jobs) => [...jobs.filter((j) => j.id !== entry.id), entry], alive, startOf);
  }

  const lock = macLock(home);
  mkdirSync(dirname(lock), { recursive: true });
  const took = await waitForMac(lock, `reelkit ${job}`, { alive, startOf, wait, every, most: waitMost });
  if (took === null) {
    // One run held the Mac longer than any job may (seam-1): nothing is run. A made project reads as stopped at the step it would have
    // started from, so that "carry on" runs it; a new edit's entry is taken out of the queue, and her chat's start says it didn't start.
    const holder = readCapped(lock, 4096) ?? "";
    log(`Reel Kit's ${job} of ${dir !== null ? (before.slug ?? dir) : `${spec.key} of ${spec.episode}`} waited ${Math.round(waitMost / 3600000)} hours for this Mac, held the whole time by ${holder.slice(0, 300)}, and was not run: Jason looks at what holds the Mac's Reel Kit lock (${lock}).`);
    if (dir !== null) {
      if (!markHere({ state: "stopped", job, step: from, pid: process.pid, runner, why: "waited", queuedAt: undefined })) return unsafe(from);
      return { state: "stopped", why: "waited", step: from, dir };
    }
    try {
      changeQueue(home, (jobs) => jobs.filter((j) => j.id !== entry.id), alive, startOf);
    } catch {
      // Its entry goes with this run, which ends now.
    }
    return { state: "failed", why: "waited", step: "", dir: null };
  }
  try {
    await stopLeftOver(home, { alive, startOf, grace, wait, log });
    // This run holds the Mac now, so no server is at work for another project: what dead runners left in Studio's place for
    // HyperFrames answers is taken away here, and nowhere else (a server takes away only its own project's).
    try {
      clearAnswers(reelKitHome(home));
    } catch (e) {
      log(`The answers an earlier Reel Kit worker left could not be taken away: ${e.code || e.message}.`);
    }
    // A made project's job is judged again here, after however long it waited (`inLock`: "" to go on, or why not): nothing is run then,
    // and the edit reads as stopped at the step it would have started from, so that "carry on" runs it once it may.
    if (dir !== null && typeof inLock === "function") {
      const why = await inLock();
      if (why) {
        log(`Reel Kit's ${job} of ${before.slug} was not run: ${why}`);
        // In the lock, a worker an earlier runner left has been stopped, but what got away from its group may still run: the mark is
        // made in the folder itself.
        if (!markHere({ state: "stopped", job, step: from, pid: process.pid, runner, why: "refused", queuedAt: undefined })) return unsafe(from);
        return { state: "stopped", why: "refused", step: from, dir };
      }
    }
    let made = null;
    if (dir === null) {
      // The new project is marked queued by this run before its queue entry goes, so that it never reads as no job at all between the two
      // (a `reelkit wait` looking then would end early: review of #91, finding 2).
      let marked = true;
      try {
        made = await make(ctx, spec.make, scaffoldDeps);
        if (isObject(made) && typeof made.dir === "string") {
          dir = made.dir;
          marked = markHere({ state: "queued", job, step: from, pid: process.pid, runner, why: "", queuedAt: at });
        }
      } finally {
        changeQueue(home, (jobs) => jobs.filter((j) => j.id !== entry.id), alive, startOf);
      }
      if (!isObject(made) || typeof made.dir !== "string") return { state: "failed", why: made?.why ?? "not made", step: "", dir: null };
      if (!marked) return unsafe(from);
    }
    const ended = await work(ctx, { dir, job, notes: spec.notes ?? [], from, resume: spec.resume }, { claude, log, every, limit, grace, wait, alive, startOf, facts, run, started: deps.started, sandboxExec: deps.sandboxExec, cutoutReady: deps.cutoutReady, userTemp: deps.userTemp, claudeTmp: deps.claudeTmp, runner, signals: deps.signals, stopped });
    return { ...ended, dir, ...(made ? { made } : {}) };
  } finally {
    releaseEpisodeLock(lock, took.text);
  }
}

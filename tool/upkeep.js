// Upkeep: the second background job (design 5 and 6). The launch agent com.thebrimm.upkeep starts the app's own program with --upkeep
// every fifteen minutes while the Mac is awake. That program is in two halves. This file is the first, and makes every decision: it
// finishes an update the app has yet to finish on this Mac, runs the day's Studio Check, says when a newer build should be taken
// while the Mac is quiet, and, last, on a quiet run that takes no update, sets up one stage of the pinned Reel Kit by itself, from the
// shared zip in BRIMM Video (Reel Kit's quiet chore, reelKitChore). The Swift half does only the updater's step, and only when this
// file's line says so. While an update is under way the Swift half calls this file to keep the update marker (busy.js's), upkeep's
// note of the build that began it, and the update's outcome in upkeep's record (upkeep-record.js): `begin` when the update begins,
// `handed` at the hand-over, just before the bundle is swapped, and `ended --code <code>` when the updater's cycle ended with nothing
// installed. The Swift half writes no file itself.
//
//   node upkeep.js                    the run: one line, {"next":"none"|"update"|"again","updates":"early"|"proven"}; always 0. Reel
//                                     Kit's chore says what it came to on a line of its own on stderr, which is upkeep's log
//   node upkeep.js begin              the marker and the note of this build; 0, or 1 when either could not be written
//   node upkeep.js handed             the note written again with begin's build, its time the hand-over's; 0, or 1 when it could not be
//                                     written
//   node upkeep.js ended --code <c>   the marker and the note taken away, the import asked to look, the outcome recorded; 0
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildOf, isInstalled } from "./build.js";
import { AGENT_LABEL, KICK_TIMEOUT_MS, endUpdating, idleWhy, markUpdating, quietWhy, updatingWhy } from "./busy.js";
import { processStart } from "./detached.js";
import { homeRefusal, programHome, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { releaseRunLock, runLockHolder, takeRunLock } from "./run-lock.js";
import { isRunning } from "./run.js";
import { unfinished } from "./set-up.js";
import { settingsFile, updatesOf } from "./settings.js";
import {
  ENDED_CODES,
  FINISH_HELD_MS,
  FINISH_TRIES,
  RECORDED,
  REEL_KIT_REASONS,
  REEL_KIT_TRIES,
  UPKEEP_LOOK_MS,
  UPKEEP_NOTE_FRESH_MS,
  isCreditLine,
  readNote,
  readUpkeep,
  removeNote,
  writeNote,
  writeUpkeep
} from "./upkeep-record.js";

/** The command's usage line. */
const USAGE = "Say: node upkeep.js, or node upkeep.js begin, or node upkeep.js handed, or node upkeep.js ended --code <code>";

/** This file's own checkout: the folder that holds tool/. */
const OWN_CHECKOUT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The record command `argv` asks for, as { word, code }, or null when it is no such command. */
function commandOf(argv) {
  if (argv.length === 1 && (argv[0] === "begin" || argv[0] === "handed")) return { word: argv[0] };
  if (argv.length === 3 && argv[0] === "ended" && argv[1] === "--code" && ENDED_CODES.includes(argv[2])) return { word: "ended", code: argv[2] };
  return null;
}

/** The environment the engine is started with, made from scratch as the app's own childEnvironment (Core.swift) makes it: HOME,
    LANG, and a PATH of the app's tools and the system's folders, with USER, LOGNAME and TMPDIR from `base` when it has them. Nothing
    else of `base` (NODE_OPTIONS among it) reaches the engine. */
export function engineEnv(base, tools) {
  const made = { HOME: base.HOME, LANG: "en_US.UTF-8", PATH: `${tools}:/usr/bin:/bin:/usr/sbin:/sbin` };
  for (const name of ["USER", "LOGNAME", "TMPDIR"]) {
    if (base[name] !== undefined) made[name] = base[name];
  }
  return made;
}

/** How long a finish may send no event that changes something before the engine's installer runs: thirty minutes. Its input is then
    ended, as a cancel. */
export const FINISH_STALL_MS = 1800000;

/**
 * Runs the engine's update with no window: `node engine --run update --app <app> --tools <tools> --protocol 1 --from-upkeep`, or,
 * with `fromUpkeep` false (the take-over's finish, which upkeep does not run), the same without --from-upkeep, so that the installer
 * reloads upkeep's job as well as the import's. Its stdin is a pipe that nothing is written to, since the engine reads stdin closing
 * as a cancel. It is ended once the engine has
 * exited, or sooner in one case: until the engine's installer itself is about to run (its progress event { part: "installer", state:
 * "running" }, which the engine sends once its installer may run), a finish that has sent no event that changes something (a new
 * step, a part's state, or a bar's done) for FINISH_STALL_MS has its input ended, which the engine takes as a cancel, and it gives
 * { code: "timeout" }. So the stages' downloads before the installer are under the limit, and a stage that sends its bar again at the
 * same size, as a stalled download does, does not keep it alive. Once the installer runs there is no limit: the installer is never
 * stopped halfway, as the window's own rule is. Its stdout's lines (split at a line feed only) are read as the protocol's events, and
 * its stderr goes where upkeep's does. Gives { outcome } of the last `done` event or { code } of the last `error` event, whichever
 * came last, and { code: "engine" } when neither came or the engine could not be started; after the limit ran out, { code: "timeout" }
 * unless the engine went on regardless (its installer could already run) and ended with an error or an outcome other than cancelled.
 * `onEvent`, when given, hears each of those events as it is read, before the finish acts on it (the take-over's finish stops
 * writing its marker at the installer's), and a throw from it changes nothing. Never rejects.
 */
export function finishWith({ node, engine, app, tools, env, spawn: start = spawn, fromUpkeep = true, onEvent = null }) {
  return new Promise((done) => {
    let answer = null;
    let rest = "";
    let settled = false;
    let child;
    // The stall's limit: it starts again with each event that changes something, until the engine's installer runs or the engine has
    // exited. `stalled` says that it ran out and the engine's input was ended. `step` is the last step's id, and `bars` each part's
    // last state and done, as text.
    let limited = true;
    let stalled = false;
    let timer = null;
    let step = null;
    const bars = new Map();
    /** Whether `event` changes something: a new step, or a part's state or its bar's done. */
    const changes = (event) => {
      if (event.event === "step") {
        const fresh = event.id !== step;
        step = event.id;
        return fresh;
      }
      if (event.event !== "progress") return false;
      const shown = JSON.stringify([event.state, event.done]);
      const fresh = bars.get(event.part) !== shown;
      bars.set(event.part, shown);
      return fresh;
    };
    const endInput = () => {
      try {
        child.stdin.end();
      } catch (e) {
        // An input that is already gone needs no end.
      }
    };
    const unwatch = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const watch = () => {
      unwatch();
      if (!limited || stalled) return;
      timer = setTimeout(() => {
        timer = null;
        stalled = true;
        endInput();
      }, FINISH_STALL_MS);
    };
    const settle = () => {
      if (settled) return;
      settled = true;
      unwatch();
      // An engine whose installer could already run when its input was ended goes on, and its own outcome is the finish's.
      const cancelled = answer === null || answer.outcome === "cancelled";
      done(stalled && cancelled ? { code: "timeout" } : (answer ?? { code: "engine" }));
    };
    const take = (line) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch (e) {
        // A line that is not JSON is no event.
        return;
      }
      if (event === null || typeof event !== "object" || typeof event.event !== "string") return;
      if (typeof onEvent === "function") {
        try {
          onEvent(event);
        } catch (e) {
          // A listener's fault is not the finish's.
        }
      }
      if (event.event === "progress" && event.part === "installer" && event.state === "running") limited = false;
      if (event.event === "done" && typeof event.outcome === "string") answer = { outcome: event.outcome };
      else if (event.event === "error" && typeof event.code === "string") answer = { code: event.code };
      if (changes(event) || !limited) watch();
    };
    try {
      const args = [engine, "--run", "update", "--app", app, "--tools", tools, "--protocol", "1", ...(fromUpkeep ? ["--from-upkeep"] : [])];
      child = start(node, args, { env, stdio: ["pipe", "pipe", "inherit"] });
    } catch (e) {
      settle();
      return;
    }
    child.on("error", settle);
    child.stdin.on("error", () => {});
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      rest += chunk;
      const lines = rest.split("\n");
      rest = lines.pop();
      for (const line of lines) take(line);
    });
    child.on("exit", () => {
      limited = false;
      unwatch();
      endInput();
    });
    child.on("close", () => {
      if (rest) take(rest);
      settle();
    });
    watch();
  });
}

/** The engine's finish for a run in `env`: finishWith, in engineEnv(env, tools). A run that names a home of its own (BRIMM_VIDEO_HOME,
    which only a test or a by-hand run sets) starts nothing and gives { code: "busy" }, so that the record stays as it was and the run
    ends with "none", as the kick is held back for it: the engine works only on the real HOME, so its update would be of this Mac and
    not of the home the run decided on. Nor is the engine ever handed BRIMM_VIDEO_HOME, since its installer would then write launch
    agents from a made-up home. */
export function engineFinish(env, { node, engine, app, tools, spawn: start }) {
  if (env.BRIMM_VIDEO_HOME !== undefined) return Promise.resolve({ code: "busy" });
  return finishWith({ node, engine, app, tools, env: engineEnv(env, tools), spawn: start });
}

/** The modules only the run loads, so that begin, handed and ended stay quick: setup's checks, Studio Check, the feed's check and the
    status's names. */
const loadRun = () => Promise.all([import("./setup/checks.js"), import("./health.js"), import("./update-check.js"), import("./health-status.js")]);

/** How long a failed stage of Reel Kit's quiet set-up waits before the chore tries again: an hour. */
export const REEL_KIT_RETRY_MS = 3600000;

/** How long the chore waits after REEL_KIT_TRIES failed tries in a row (upkeep-record.js), and after it found Reel Kit whole on this
    build: a day. */
export const REEL_KIT_HELD_MS = 86400000;

/** How long Reel Kit's chore goes on setting stages up back to back in one upkeep run: an hour, after which no stage begins (release 3,
    Jason's "back to back"). A stage takes QUIET_STEP_MS (twenty minutes) at most, so a run ends within about eighty minutes: the Mac
    app runs upkeep.js with no time limit, launchd starts no second run while one works, and the update look (UPKEEP_LOOK_MS, three
    hours) is made before the chore in the same run, so a long run only puts the next look, finish and Studio Check off, by less than
    the look's own three hours. */
export const REEL_KIT_RUN_MS = 3600000;

/** Whether the chore's answer `got` leaves Reel Kit more to set up at once: a stage done with parts still missing, or a download still
    coming down at the end of its stage's time (a slice: the models' and the transcription model's, the slowest part, go on from their
    parts). Any other answer ends the chore's run: a failure, a stale file, a wait for room, a stop, a skip, or Reel Kit whole. Pure. */
export function goesOn(got) {
  if (got?.state === "done") return Number.isInteger(got.total) && got.total > 0 && Number.isInteger(got.done) && got.done < got.total;
  return got?.state === "waiting" && got.reason === "slice";
}

/** The run's say, between two of Reel Kit's stages, whether the chore goes on: a function that is true only while upkeep has not been
    told to stop (`signal`), less than `limitMs` (REEL_KIT_RUN_MS) has passed since `started` on the clock `now()` gives (a clock that
    has gone back counts as past it), the Mac is quiet (`quiet()`, quietWhy's "": no chat, page, shown storyboard or work), no update is
    under way or waiting (`updating()`, updatingWhy's "": the take-over and the window's update write the marker while they wait for an
    idle Mac), no setup, repair, Uninstall or Studio Check holds the one-run lock (`holder()`, runLockHolder's 0: the chore never holds
    it, so each of those takes it at once and is seen here), and the Mac is on mains (`power()`, onMains). Each is asked in that
    order, and none after the first no. Every waiter so finds the Mac idle within one stage, QUIET_STEP_MS at most, inside each of
    their half hours, as with one stage a run. One that throws says no. */
export function reelKitGoOn({ signal, started, now, quiet, updating, holder, power, limitMs = REEL_KIT_RUN_MS }) {
  return () => {
    try {
      if (signal?.aborted) return false;
      const spent = now() - started;
      if (!(spent >= 0 && spent < limitMs)) return false;
      return quiet() === "" && updating() === "" && holder() === 0 && power() === true;
    } catch {
      return false;
    }
  };
}

/** Whether this Mac draws from AC power, as `/usr/bin/pmset -g ps` says on its first line ("Now drawing from 'AC Power'"). A Mac on
    battery, or one whose answer can't be had in five seconds or read, is not: the chore sets a further stage up only on mains, so that
    caffeinate, which holds idle sleep off until upkeep's run ends, keeps no laptop on battery awake for an hour. `run` is spawnSync
    unless a test gives another. Never throws. */
export function onMains({ run = spawnSync } = {}) {
  try {
    const ran = run("/usr/bin/pmset", ["-g", "ps"], { encoding: "utf8", timeout: 5000 });
    if (ran?.status !== 0 || typeof ran.stdout !== "string") return false;
    return ran.stdout.split("\n")[0].includes("'AC Power'");
  } catch {
    return false;
  }
}

/** The reasons of an answer that did not look, so that it learned nothing of Reel Kit: Reel Kit in use, the app being updated, or the
    shared zip not yet down whole. afterReelKit gives the record back as it was for them on the record's own build, and keeps its done
    and total on another. */
const NOT_LOOKED = ["busy", "updating", "notYet"];

/** Whether the chore's answer `got`, whose reason is `reason`, is a failure from before it looked at Reel Kit: "failed" with "failing"
    and a total of 0. quietStep answers so only before it has looked (QUIET_WHY.failed for a fault before it has its locks and its
    context, the chore's hook among them, where a stop of what a dead Reel Kit job left that throws counts, and INSTALL_WHY.notPutBack
    for one in putting right what a killed install left), and the chore so for a fault of its own. Like an answer that did not look, it
    learned nothing of how far Reel Kit has got, so afterReelKit keeps the record's done and total for it, on any build; unlike one, it
    is a failure. */
const failedUnlooked = (got, reason) => got?.state === "failed" && reason === "failing" && got.total === 0;

/** The reasons of an answer that made no try: those that did not look, a wait for room, and no zip at all. afterReelKit keeps the
    record's failures in a row on its build for them. */
const NO_TRY = [...NOT_LOOKED, "room", "noKit"];

/** The reason the chore's answer `got` carries, as upkeep's record and log keep it: one of REEL_KIT_REASONS, else "". */
const reasonOf = (got) => (REEL_KIT_REASONS.includes(got?.reason) ? got.reason : "");

/** The note of the chore's last ask of Dropbox for the kit's zip: reel-kit-asked.json, in the folder settings.json is in. Its whole
    text is one time, as busy.js's notes are. */
export const reelKitAskedFile = (home) => join(dirname(settingsFile(home)), "reel-kit-asked.json");

/** The longest the chore's ask of Dropbox may take: a stage's own time (reel-kit-install.js QUIET_STEP_MS, twenty minutes), not
    imported, since upkeep.js loads reel-kit-install.js only for the chore; a test holds the two together. */
export const REEL_KIT_ASK_MS = 1200000;

/** When the chore last asked Dropbox for the kit's zip, in ms, by its note: null when there is none; its file's own time when it is
    there and can't be read, is not JSON or holds no time that parses (as busy.js judges its notes); NaN when not even that can be
    read, which counts as asked just now. */
function askedAt(home) {
  const file = reelKitAskedFile(home);
  const fileTime = () => {
    try {
      return statSync(file).mtimeMs;
    } catch {
      return NaN;
    }
  };
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return e?.code === "ENOENT" || e?.code === "ENOTDIR" ? null : fileTime();
  }
  let at = NaN;
  try {
    const held = JSON.parse(text)?.at;
    at = typeof held === "string" ? Date.parse(held) : NaN;
  } catch {
    at = NaN;
  }
  return Number.isNaN(at) ? fileTime() : at;
}

/** Whether the chore may ask Dropbox for the kit's zip at `now` (ms): there is no note, or its time is REEL_KIT_HELD_MS (a day) or
    more before `now`, or more than that after it, as `within` counts the other day-long holds: a clock gone back by more than a day
    makes the note old. */
function askDue(home, now) {
  const at = askedAt(home);
  if (at === null) return true;
  if (Number.isNaN(at)) return false;
  return !(now - at < REEL_KIT_HELD_MS && at - now <= REEL_KIT_HELD_MS);
}

/** Writes the chore's note with the one time `now` (ms), whole: to a temp file beside it, then renamed into place, as busy.js writes
    its notes. The support folder is made when it is not there. False when it could not be written. Never throws. */
function writeAsked(home, now) {
  const file = reelKitAskedFile(home);
  let temp = "";
  try {
    mkdirSync(dirname(file), { recursive: true });
    temp = join(dirname(file), `.${basename(file)}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);
    writeFileSync(temp, `${JSON.stringify({ at: new Date(now).toISOString() })}\n`);
    renameSync(temp, file);
    return true;
  } catch {
    try {
      if (temp) rmSync(temp, { force: true });
    } catch {
      // A temp file that cannot be taken away is left.
    }
    return false;
  }
}

/** Studio's own read-through (dropbox.js readThrough), the chore's `readThrough` unless a test gives another. dropbox.js is already
    loaded through settings.js, which imports it, so the import() keeps no load time down: the indirection is there for tests. */
const readThroughOf = async (path, options) => (await import("./dropbox.js")).readThrough(path, options);

/** A spawn for the read-through that ties its reader to the chore's `signal`, so that upkeep's ending stops it as it stops a stage
    (CI-3), and gives it REEL_KIT_ASK_MS at most, each by SIGKILL. `start` is node's spawn unless a test gives another. */
const tiedSpawn = (start, signal) => (program, args, options) => start(program, args, { ...options, signal, timeout: REEL_KIT_ASK_MS, killSignal: "SIGKILL" });

/** The chore's ask of Dropbox for the shared zip that kitInHand found not down whole (Decided 28): at most once a day (askDue), with
    the note written first, so that a run killed mid-read does not ask again that day, and not at all when it can't be written or the
    chore is told to stop. It reads the zip through with Studio's own reader (dropbox.js readThrough, its default quiet limit), which
    has Dropbox bring it down and writes nothing, then asks kitInHand again. Gives kitInHand's new answer, or null when it did not ask,
    or the read rejected or was stopped, which learned nothing. Says each ask in one line of upkeep's log, fixed words, never a path
    or the reader's own message: "(whole)" when the zip then came down whole (shared or here), else "(not yet)". Never throws. */
async function askForZip({ kit, home, root, signal, now, readThrough, spawn: start, log }) {
  try {
    if (signal?.aborted || !askDue(home, now())) return null;
    if (!writeAsked(home, now())) return null;
  } catch {
    return null;
  }
  let again = null;
  try {
    await readThrough(kit.sharedKitZip(root), { spawn: tiedSpawn(start, signal) });
    again = kit.kitInHand({ home, root });
  } catch {
    again = null;
  }
  const whole = again?.from === "shared" || again?.from === "here";
  try {
    log(`Reel Kit: asked Dropbox for the kit's zip (${whole ? "whole" : "not yet"})`);
  } catch {
    // A log that can't be written changes nothing of the answer.
  }
  return again;
}

/** The longest the program's ending waits for Reel Kit's chore to stop, once SIGTERM, SIGHUP or SIGINT came: ten seconds, well
    inside the twenty launchd waits before it kills. */
export const CHORE_END_MS = 10000;

/** The programs a stage of Reel Kit runs, the app's own: its node and npm in its tools (`tools`, the app's node folder), its ffmpeg
    and ffprobe as findPrograms finds them there (unedited.js, loaded only now), and macOS's own curl, sh, tar and ditto (as `unzip`).
    quietStep has no curl of its own, so the chore always gives one. */
async function appPrograms(home, tools) {
  const { findPrograms } = await import("./unedited.js");
  const found = findPrograms({ bin: tools, env: { HOME: programHome(home), PATH: "" } });
  return { node: join(tools, "node"), npm: join(tools, "npm"), ffmpeg: found.ffmpeg, ffprobe: found.ffprobe, curl: "/usr/bin/curl", sh: "/bin/sh", tar: "/usr/bin/tar", unzip: "/usr/bin/ditto" };
}

/** What the chore's hook calls of Reel Kit's worker, loaded only when the hook runs, as reel-kit-install.js is loaded only for the
    chore, so that begin, handed and ended stay quick: reel-kit-worker.js's stopLeftOver, and the clearAnswers (reel-kit-hf.js) and
    reelKitHome (reel-kit.js) a chat's install calls beside it, both of which reel-kit-worker.js loads itself. reel-kit-worker.js is
    never imported into reel-kit-install.js, which it imports. */
async function loadReelKitWorker() {
  const [{ stopLeftOver }, { clearAnswers }, { reelKitHome }] = await Promise.all([import("./reel-kit-worker.js"), import("./reel-kit-hf.js"), import("./reel-kit.js")]);
  return { stopLeftOver, clearAnswers, reelKitHome };
}

/** The code upkeep's log names for a stop of what a dead Reel Kit job left that failed, or a worker that could not be loaded (`e`, what
    was thrown): its `code` when that is a string of capital letters, digits and underscores, 40 at most, with a capital letter among
    them (EPERM, ERR_MODULE_NOT_FOUND), else "no code". Never its message, a path or a process number, which digits alone could be. */
const stopCodeOf = (e) => (typeof e?.code === "string" && /^[A-Z0-9_]{1,40}$/.test(e.code) && /[A-Z]/.test(e.code) ? e.code : "no code");

/**
 * Reel Kit's quiet chore: the stages of the pinned Reel Kit set up with nobody there (reel-kit-install.js quietStep), back to back,
 * from the kit in hand (kitInHand: the kit already on this Mac at the pin, or the shared zip in BRIMM Video, `root`, unpacked into a
 * folder of this Mac's own). The zip being there is the switch: Jason's yes to put it there is his yes to set that Reel Kit up on every laptop, by
 * itself, and without it nothing is set up, whatever is on the Mac. Gives { state, stage, reason, done, total, code, credit } and never
 * throws: no zip is "skipped" with the reason "noKit" (stage "", done and total 0, code null, credit ""), a zip Dropbox has not brought
 * down whole "waiting" with "notYet", something there that will not do "failed" with "refused", and otherwise quietStep's own answer,
 * its reason and Reel Kit's credit line (from a final stage whose check ended READY, else "") with it, and without its `why` (upkeep's
 * record and log keep the stage, the state and the reason, a fixed word, and her chat says how far it has got). The folder a zip was
 * unpacked into is taken away after the stage, whatever it came to, since quietStep never takes it. A module that cannot be loaded,
 * any other answer of kitInHand, or any throw, is "failed" with "failing".
 * A zip Dropbox has not brought down whole is asked for, at most once a day (Jason's "Ask Dropbox daily", Decided 28: askForZip):
 * the chore's note (reelKitAskedFile) is written first, then Studio's own read-through (dropbox.js readThrough, `readThrough`) reads
 * the zip to its end, which has Dropbox bring it down and writes nothing, its reader tied to `signal` and to a stage's time at most
 * (REEL_KIT_ASK_MS), so that upkeep's ending stops it as it stops a stage; kitInHand is then asked again, and a zip now down whole
 * is set up from in the same run, as one whole to begin with. Anything else, a read that rejects or is stopped among it, is still
 * "waiting" with "notYet", which leaves upkeep's record as it was. Each ask is one line of upkeep's log, "Reel Kit: asked Dropbox
 * for the kit's zip (whole)" or "(not yet)". It is never asked with no zip, a refused one, or the kit already here at the pin. The
 * reader is the one program from the bundle the chore starts before quietStep's locks (brimm-read-through, beside node).
 * It holds no lock of its own, and never upkeep's one-run lock: that lock is Studio Check's and a finish's, and a stage may take
 * twenty minutes. quietStep takes Reel Kit's install lock and the Mac's worker lock for its stage, and lets both go before it
 * answers: those are what keep a chat's install, a Reel Kit edit and the update window's install off it, and launchd starts no
 * second upkeep run while this one works. It writes no marker and no note.
 * Once quietStep holds both of its locks, and before it changes anything, its hook (`afterLocks`) stops what a dead Reel Kit job left
 * running (render.py, its npx, a `claude`: reel-kit-worker.js stopLeftOver) and takes away the HyperFrames answers dead runners left
 * (clearAnswers), as a chat's install does since the Reel Kit fix pull request (#83), with what that install passes them, so that no
 * stage swaps tools/bin or the kit under them; what stopLeftOver says goes to upkeep's log. A stop that fails, or a worker that
 * cannot be loaded, is said in one line of upkeep's log, "Reel Kit: could not stop what a dead job left (EPERM)", by the error's code
 * alone or "no code" (stopCodeOf), never its message, a path or a process number, and thrown on, and quietStep then sets nothing up
 * and answers "failed" with "failing", as a chat's install sets nothing up when its stop fails; answers that can't be taken away are
 * left to the next job, as that install leaves them, and say nothing.
 * Back to back (release 3, Jason's pick): after an answer that leaves more to set up at once (goesOn: a stage done with parts still
 * missing, or a download still coming down at its stage's end), the chore asks the run's `goOn()`, and while it says yes hands the
 * answer to the run's `onStage(got)`, which writes it to upkeep's record and log as the last answer is written, then sets the next
 * stage up from the same kit in hand, so that the zip is unpacked once a run. Any other answer, a `goOn()` that says no or throws, or
 * an `onStage` that throws, ends the chore with that answer, which the run writes. Without `goOn` (none given) it sets one stage up,
 * as before. Each stage takes and lets go Reel Kit's locks itself, as one stage did: held across stages they would keep her chats'
 * edits and installs off for the whole run, and idleWhy would say Reel Kit is being set up throughout, so that the run-lock's and the
 * update marker's waiters, which the run's goOn heeds between stages, would wait on it instead. The first stage keeps the Mac awake
 * with quietStep's own caffeinate, which holds until upkeep's run ends; a later one is given a `keepAwake` that starts none.
 * `load` gives reel-kit-install.js and `loadWorker` what the hook calls of Reel Kit's worker (loadReelKitWorker), each loaded only
 * for the chore, the worker only once the hook runs, so that begin, handed and ended stay quick; `signal` stops the stage;
 * `programs` are the app's (appPrograms) unless given; `log` writes a line to upkeep's log, stderr; and `readThrough` (dropbox.js's,
 * readThroughOf: dropbox.js is already loaded through settings.js), `spawn` (node's) and `now` (the note's clock, Date.now) are for
 * tests to give others.
 */
export async function reelKitChore({
  home,
  root,
  tools,
  signal,
  load = () => import("./reel-kit-install.js"),
  loadWorker = loadReelKitWorker,
  programs,
  log = (line) => process.stderr.write(`${line}\n`),
  readThrough = readThroughOf,
  spawn: start = spawn,
  now = Date.now,
  goOn = () => false,
  onStage = () => {}
}) {
  const nothing = (state, reason) => ({ state, stage: "", reason, done: 0, total: 0, code: null, credit: "" });
  // quietStep's hook, with what a chat's install (reel-kit-commands.js installNow) passes stopLeftOver and clearAnswers. A stop that
  // throws, and a worker that can't be loaded, is said in one line of upkeep's log by its code alone (stopCodeOf), then thrown on:
  // quietStep then fails with nothing of Reel Kit touched.
  const afterLocks = async () => {
    let worker;
    try {
      worker = await loadWorker();
      await worker.stopLeftOver(home, { alive: isRunning, startOf: processStart, grace: 5000, wait: (ms) => new Promise((done) => setTimeout(done, ms)), log });
    } catch (e) {
      try {
        log(`Reel Kit: could not stop what a dead job left (${stopCodeOf(e)})`);
      } catch {
        // A log that can't be written changes nothing of what is thrown on.
      }
      throw e;
    }
    try {
      worker.clearAnswers(worker.reelKitHome(home));
    } catch {
      // The next job takes them away.
    }
  };
  try {
    const kit = await load();
    let hand = kit.kitInHand({ home, root });
    if (hand?.from === "none") return nothing("skipped", "noKit");
    if (hand?.from === "not-yet") {
      // Dropbox is asked for the zip, at most once a day; the zip is used only once it is down whole.
      const again = await askForZip({ kit, home, root, signal, now, readThrough, spawn: start, log });
      if (again?.from !== "shared" && again?.from !== "here") return nothing("waiting", "notYet");
      hand = again;
    }
    if (hand?.from === "refused") return nothing("failed", "refused");
    if (hand?.from !== "here" && hand?.from !== "shared") return nothing("failed", "failing");
    try {
      const given = programs ?? (await appPrograms(home, tools));
      // Back to back: the first stage keeps the Mac awake with quietStep's own caffeinate, which holds until upkeep's run ends, so a
      // later one starts none of its own.
      for (let first = true; ; first = false) {
        const step = await kit.quietStep({ home, drop: hand.drop, programs: given, signal, afterLocks, ...(first ? {} : { keepAwake: () => {} }) });
        const got = { state: step.state, stage: step.stage, reason: step.reason ?? "", done: step.done, total: step.total, code: step.code, credit: typeof step.credit === "string" ? step.credit : "" };
        if (!goesOn(got)) return got;
        // The run's say, then its record of this stage: a go-on or a record that throws ends the chore with this answer, which the run
        // then writes as its last.
        try {
          if (goOn() !== true) return got;
          onStage(got);
        } catch {
          return got;
        }
      }
    } finally {
      kit.takeAwayScratch(home, hand.drop);
    }
  } catch {
    return nothing("failed", "failing");
  }
}

/**
 * The run's deps beyond the command line's, as upkeepMain takes them, for the copy whose checkout is `checkout`: its app is three
 * folders up, its tools in the app's node folder, and its engine in its own tool/setup. `load` gives the run's modules (loadRun's);
 * one that cannot be loaded is a throw in the run, which still prints its one line, since kind is asked first and throws it. `spawn`
 * starts the engine (node's own when it is not given). `chore` is the program's own { stop, running } for Reel Kit's chore: `reelKit`
 * starts the chore (`runChore`, reelKitChore when it is not given) with its stop's signal and keeps it in `running`, so that the
 * program's ending stops it and waits for it (letGoOnSignals). `tell` writes a line to stderr, upkeep's log.
 */
export async function runDeps({ home, checkout, build, now, env, load = loadRun, spawn: start, chore = { stop: new AbortController(), running: null }, runChore = reelKitChore }) {
  const app = resolve(checkout, "..", "..", "..");
  const tools = join(app, "Contents", "Resources", "node", "bin");
  const node = process.execPath;
  const engine = join(checkout, "tool", "setup", "engine.js");
  let loaded = null;
  let loadFault = null;
  try {
    loaded = await load();
  } catch (e) {
    loadFault = e;
  }
  const [{ kindOf }, { studioCheck }, { checkForUpdate }, { localStatusFile }] = loaded ?? [{}, {}, {}, {}];
  return {
    kind: () => {
      if (loadFault) throw loadFault;
      return kindOf({ home, checkout });
    },
    holder: () => runLockHolder({ home }),
    takeLock: () => takeRunLock({ home }),
    releaseLock: () => releaseRunLock({ home }),
    idle: () => idleWhy({ home }),
    quiet: () => quietWhy({ home, now: now() }),
    finish: () => engineFinish(env, { node, engine, app, tools, spawn: start }),
    check: () => studioCheck({ home, app, tools, build, now: now() }),
    status: () => {
      try {
        const status = JSON.parse(readFileSync(localStatusFile(home), "utf8"));
        return status !== null && typeof status === "object" && !Array.isArray(status) ? status : null;
      } catch (e) {
        return null;
      }
    },
    look: ({ updates }) => checkForUpdate({ build, home, now: now(), updates, maxAgeMs: UPKEEP_LOOK_MS }),
    // Back to back: the chore goes on from stage to stage while the run's say (reelKitGoOn) is yes, from the chore's start, and hands
    // each stage it goes on from to the run's onStage.
    reelKit: ({ root, onStage }) => {
      const signal = chore.stop.signal;
      const goOn = reelKitGoOn({
        signal,
        started: now(),
        now,
        quiet: () => quietWhy({ home, now: now() }),
        updating: () => updatingWhy({ home, now: now() }),
        holder: () => runLockHolder({ home }),
        power: () => onMains()
      });
      return (chore.running = runChore({ home, root, tools, signal, onStage, goOn }));
    },
    tell: (line) => process.stderr.write(`${line}\n`)
  };
}

/** The time `at` (an ISO time) gives, as ms. */
const msOf = (at) => Date.parse(at);

/** Whether `at` (an ISO time) is less than `limit` before `now`, and not more than `limit` after it, as busy.js's updatingWhy counts
    the marker's time: a time the clock has since gone back from by more than the limit is old, not recent until it catches up. */
const within = (at, limit, now) => now - msOf(at) < limit && msOf(at) - now <= limit;

/** The record after a finish of `build` ended with `result` ({ outcome } or { code }); `stillUnfinished` is whether this Mac's
    set-up.json is still not of this build. An engine that ended busy changes nothing. Pure. */
export function afterFinish(record, build, result, stillUnfinished, now) {
  if (result?.code === "busy") return record;
  const at = new Date(now).toISOString();
  const prev = record?.finish && record.finish.build === build.build ? record.finish.failures : 0;
  if (result?.outcome === "updated" && !stillUnfinished) return { ...record, finish: null, outcome: { code: "ok", build: build.build, at } };
  if (result?.outcome === "updated") return { ...record, finish: { build: build.build, failures: prev + 1, unrecorded: true, at }, outcome: { code: "unfinished", build: build.build, at } };
  const code = typeof result?.code === "string" ? result.code : "engine";
  return { ...record, finish: { build: build.build, failures: prev + 1, unrecorded: false, at }, outcome: { code, build: build.build, at } };
}

/** Whether a finish of `build` is held: it failed FINISH_TRIES times for this build, or ended without set-up.json written, less than
    FINISH_HELD_MS ago (within). Pure. */
export function heldBack(record, build, now) {
  const finish = record?.finish;
  return Boolean(finish) && finish.build === build.build && (finish.failures >= FINISH_TRIES || finish.unrecorded) && within(finish.at, FINISH_HELD_MS, now);
}

/** Whether Studio Check is due, given the local status (or null) and this Mac's settings: none was written today (UTC), it was of
    another build, its updates are not what the settings say (updatesOf), so that a change of them is in the status by the next run,
    or one of its checks was skipped because the Mac was busy. Any other skip waits for the next day or the next build. A status whose
    fields will not do counts as none, so that the check writes a whole one. Pure. */
export function checkDue(status, build, now, settings) {
  if (!status || typeof status.written !== "string") return true;
  if (status.written.slice(0, 10) !== new Date(now).toISOString().slice(0, 10)) return true;
  if (status.app?.build !== build.build) return true;
  if (status.updates !== updatesOf(settings)) return true;
  const checks = status.checks !== null && typeof status.checks === "object" ? status.checks : {};
  return Object.values(checks).some((value) => value === "skipped:busy");
}

/** Whether Reel Kit's quiet chore is due, by what it last came to (`reelKit`, upkeep's record's, or null) and this app's `build`:
    always on another build than the record's, which may carry a new pin or a fix; on the record's build, unless it found Reel Kit
    whole less than REEL_KIT_HELD_MS ago (a whole Reel Kit's look hashes about 340 MB), found a stage stale (a file the host no longer
    serves as pinned: only a new build's pin moves it, so it is not downloaded again and again), waited for more free room less than
    REEL_KIT_RETRY_MS ago (so that the look and the zip's unpacking are not repeated every quiet run), or a try failed less than
    REEL_KIT_RETRY_MS ago, or REEL_KIT_TRIES times in a row less than REEL_KIT_HELD_MS ago. Each time counts as `within` counts it: one
    the clock has since gone back from by more than its limit is old. Pure. */
export function reelKitDue(reelKit, build, now) {
  if (!reelKit || reelKit.build !== build?.build) return true;
  if (reelKit.state === "fresh" && within(reelKit.at, REEL_KIT_HELD_MS, now)) return false;
  if (reelKit.state === "stale") return false;
  if (reelKit.state === "waiting" && reelKit.reason === "room" && within(reelKit.at, REEL_KIT_RETRY_MS, now)) return false;
  if (reelKit.state === "failed" && within(reelKit.at, REEL_KIT_RETRY_MS, now)) return false;
  return !(reelKit.state === "failed" && reelKit.failures >= REEL_KIT_TRIES && within(reelKit.at, REEL_KIT_HELD_MS, now));
}

/** Upkeep's record of Reel Kit once the chore answered `got` on `build` at `now`, the record before being `reelKit` (or null). An
    answer that did not look (NOT_LOOKED) learned nothing, so on the record's own build it gives the record back as it was: a wait for
    room is still said as one, its hour's hold stays anchored at the wait's time (reelKitDue), and an install result is compared with
    the last look's time (reel-kit-commands.js quietLine). Any other answer, and one that did not look with no record or one of another
    build, makes the answer's stage, state and reason (a reason not of REEL_KIT_REASONS is ""); how far it has got, the record's for an
    answer that did not look, and on any build for a failure from before the chore looked (failedUnlooked: "failed" with "failing" and
    a total of 0), which learned nothing of Reel Kit either, so that `reelkit status` still says how far the quiet set-up has got, and
    after REEL_KIT_TRIES of them on this build that it couldn't be set up by itself, never that Reel Kit isn't set up: with how many
    parts are done, or, where the record had none (no record before, or one after no zip), at 0 of 0, with no parts
    (reel-kit-commands.js quietLine); else the answer's own, so that no zip says 0 of 0 and she hears Reel Kit isn't set up, as she
    does for one that will not do until it has failed REEL_KIT_TRIES times in a row; its failed tries in a row on this build, one more
    for a failure, the record's for an answer that made no try (NO_TRY: a skip, or a wait for room, is no try), else 0, counted from 0
    when the record is of another build, as afterFinish counts a finish's, so that each build has REEL_KIT_TRIES of its own; when, and
    on which build; `wholeAt`, the time of the last answer that found Reel Kit whole (fresh, or done with every part here), kept by
    later answers until one finds a part missing (done below total), so that a skip, a wait or a failure with every part here never
    brings an older install result back (reel-kit-commands.js wholeSince); and `credit`, Reel Kit's credit line from the answer of a
    final stage whose check ended READY, kept by later answers with none (or one the record will not keep: upkeep-record.js
    isCreditLine) until another comes, so that `reelkit status` says it once (it marks that it said it in a file of Reel Kit's own:
    only upkeep writes this record). Pure. */
export function afterReelKit(reelKit, got, build, now) {
  const reason = reasonOf(got);
  const same = Boolean(reelKit) && reelKit.build === build.build;
  if (same && NOT_LOOKED.includes(reason)) return reelKit;
  const at = new Date(now).toISOString();
  const kept = (NOT_LOOKED.includes(reason) || failedUnlooked(got, reason)) && reelKit;
  const done = kept ? reelKit.done : got.done;
  const total = kept ? reelKit.total : got.total;
  const before = same ? reelKit.failures : 0;
  const failures = got.state === "failed" ? before + 1 : NO_TRY.includes(reason) ? before : 0;
  const whole = (got.state === "fresh" || got.state === "done") && got.total > 0 && got.done === got.total;
  const missing = got.total > 0 && got.done < got.total;
  const wholeAt = whole ? at : missing ? null : (reelKit?.wholeAt ?? null);
  const credit = got.credit !== "" && isCreditLine(got.credit) ? got.credit : (reelKit?.credit ?? "");
  return { stage: got.stage, state: got.state, reason, done, total, failures, at, build: build.build, wholeAt, credit };
}

/** Upkeep's log line of the chore's answer `got`: its own stage ("-" for none) and state, then, in brackets, its own reason (reasonOf)
    and a failed download's curl code, when it has either: "Reel Kit: bin waiting (room)", "Reel Kit: models failed (failing, curl 22)",
    "Reel Kit: - skipped (busy)". Never the record's, which an answer that did not look leaves as the last look made it. Fixed words,
    never a path. */
const reelKitLine = (got) => {
  const more = [reasonOf(got), typeof got.code === "number" ? `curl ${got.code}` : ""].filter(Boolean);
  return `Reel Kit: ${got.stage || "-"} ${got.state}${more.length ? ` (${more.join(", ")})` : ""}`;
};

/** Upkeep's note of a waiting build (upkeep-record.js `ready`; library window design 5.6), after a look answered `answer`: a newer
    answer with a whole build notes that build and the time, unless the same build is noted already, whose first time is kept; the
    newest clears it; any other answer (unknown, offline) leaves it. The note is written whether or not the window is open: the Swift
    half passes the update over while it is, and the window offers "Restart to update" from the note. */
function noteReady(home, answer, now) {
  const record = readUpkeep(home);
  if (answer?.state === "newest") {
    if (record.ready) writeUpkeep(home, { ...record, ready: null });
    return;
  }
  if (answer?.state !== "newer" || !Number.isSafeInteger(answer.build) || answer.build <= 0 || record.ready?.build === answer.build) return;
  writeUpkeep(home, { ...record, ready: { build: answer.build, at: new Date(now).toISOString() } });
}

/** Clears upkeep's note of a waiting build once that build, or a later one, is `build`, the one this Mac runs. */
function clearInstalledReady(home, build) {
  const record = readUpkeep(home);
  if (record.ready && record.ready.build <= build.build) writeUpkeep(home, { ...record, ready: null });
}

/** The run, without its line: the `next` it ends with, by design sections 5 and 6. `found` keeps what the run learned of the
    settings, for the line. */
async function decide(deps, found) {
  const { home, build, now, kick } = deps;
  // The settings are asked first, so that the line says their updates even on a run that ends at once.
  const kind = deps.kind();
  found.settings = kind?.settings;
  if (!isInstalled(build) || build.broken) return "none";
  if (kind?.kind !== "installed") return "none";
  if (deps.holder() !== 0) return "none";
  clearInstalledReady(home, build);

  // The note: an update upkeep began, whose bundle may have been swapped since. It is fresh while its time is less than
  // UPKEEP_NOTE_FRESH_MS from now either way, as the window counts it (Upkeep.swift's windowWaits): one written while the clock was
  // further ahead than that is old, or it would keep the Mac marked as updating until the clock caught up.
  let fromNote = false;
  const note = readNote(home, now());
  if (note) {
    const same = note.build === null || note.build === build.build;
    if (same && -UPKEEP_NOTE_FRESH_MS < note.age && note.age < UPKEEP_NOTE_FRESH_MS) {
      markUpdating({ home, now: now() });
      return "again";
    }
    if (same || note.build > build.build) {
      removeNote(home);
      endUpdating({ home, kick });
      const at = new Date(now()).toISOString();
      writeUpkeep(home, { ...readUpkeep(home), outcome: { code: "not-installed", build: build.build, at }, looked: { at } });
      return "none";
    }
    if (unfinished(home, build)) {
      fromNote = true;
    } else {
      removeNote(home);
      endUpdating({ home, kick });
    }
  }

  // A live marker without upkeep's own note: the window, or another copy, is taking an update, and its install could land in the
  // middle of the finish or of Studio Check. Neither starts, and the run ends. The marker is read by busy.js's own reader.
  if (!fromNote && updatingWhy({ home, now: now() }) !== "") return "none";

  // The finish of an update the app has yet to finish on this Mac.
  if (unfinished(home, build)) {
    const record = readUpkeep(home);
    if (heldBack(record, build, now())) {
      // A held finish is passed over: the run goes on to the check.
      if (fromNote) removeNote(home);
    } else {
      if (deps.idle() !== "") return "none";
      const started = deps.finish();
      if (fromNote) removeNote(home);
      const result = await started;
      writeUpkeep(home, afterFinish(readUpkeep(home), build, result, unfinished(home, build), now()));
      return "none";
    }
  }

  // The day's Studio Check, under the one-run lock.
  if (deps.idle() === "" && checkDue(deps.status(), build, now(), found.settings)) {
    if (deps.takeLock()?.taken) {
      try {
        await deps.check();
      } finally {
        deps.releaseLock();
      }
    }
  }

  // The choice to update, then Reel Kit's quiet chore: each wants the Mac quiet, asked once for both. The chore comes last, and only
  // on a quiet run that takes no update. A stage can take twenty minutes and download hundreds of megabytes with the app's own
  // programs: on a run that took the update, it would hold the update back by as long, and run those programs while the update swaps
  // the bundle that holds them; and the finish and Studio Check, which a run that reaches here has done or passed over, are never held
  // back by it. A run that ended earlier (not installed, the lock held, a fresh note, a live marker without upkeep's note, a finish)
  // never comes here, so the chore is never in a finish nor beside the one-run lock. A marker that goes up after this run looked is
  // quietStep's own look, once it holds Reel Kit's locks, so no stage is set up under it either.
  const record = readUpkeep(home);
  const lookDue = !(record.looked && within(record.looked.at, UPKEEP_LOOK_MS, now()));
  const choreDue = reelKitDue(record.reelKit, build, now());
  if (!lookDue && !choreDue) return "none";
  if (deps.quiet() !== "") return "none";
  if (lookDue) {
    const answer = await deps.look({ updates: updatesOf(found.settings) });
    noteReady(home, answer, now());
    if (answer?.state === "newer") return "update";
  }
  if (!choreDue) return "none";
  // Each answer of the chore is written as it comes: a stage it goes on from, back to back, through onStage, and its last here. The
  // chore sets stages up for REEL_KIT_RUN_MS at most, and one more stage, QUIET_STEP_MS, may end after it.
  const recordReelKit = (got) => {
    const after = readUpkeep(home);
    writeUpkeep(home, { ...after, reelKit: afterReelKit(after.reelKit, got, build, now()) });
    // Upkeep's log says what this answer came to and why, and a download's curl code when one failed (CI-5).
    deps.tell(reelKitLine(got));
  };
  recordReelKit(await deps.reelKit({ root: found.settings?.root, onStage: recordReelKit }));
  return "none";
}

/** The signals that end upkeep's run from outside (launchd's at a log-out, a restart or a boot-out, a hang-up, and a Control-C on a
    run by hand), each with the code the program then ends with: 128 and the signal's number. launchd sends them to the job's own program, the app's Swift
    program, and not to this node: a child of Foundation's Process sits in a process group of its own. The Swift program passes them
    on to node (runToEnd's passingOn, in the app's Uninstall.swift, as the agent passes its own), and then ends with node's code. */
const ENDING_SIGNALS = [["SIGTERM", 143], ["SIGHUP", 129], ["SIGINT", 130]];

/** For the program's own start only, never for a test that calls upkeepMain: when SIGTERM, SIGHUP or SIGINT ends it (`on`, process.on unless
    given), Reel Kit's chore is told to stop (`chore.stop`) and waited for (`chore.running`), `waitMs` at most (CHORE_END_MS); then
    the one-run lock is let go if this process holds it (around Studio Check; releaseRunLock takes away only a lock that names this
    process, so the engine's own lock during a finish is left), and it ends (`exit`, process.exit unless given) with 143, 129 or 130.
    It waits for the chore because a stage killed half way would leave its curl running, its `.new` behind, and Reel Kit's install
    lock and the worker lock naming a dead process, whose number, once used again, would read as live; told to stop, quietStep puts
    back what its stage swapped in, takes away what it was building and lets both locks go before it answers. Ten seconds is well
    inside launchd's own twenty before it kills. With no chore, or one not started, it ends at once. It prints nothing: the run never
    says a second line. */
export function letGoOnSignals({ home, chore = null, on = (signal, f) => process.on(signal, f), exit = (code) => process.exit(code), waitMs = CHORE_END_MS }) {
  for (const [signal, code] of ENDING_SIGNALS) {
    on(signal, () => {
      const end = () => {
        releaseRunLock({ home });
        exit(code);
      };
      chore?.stop?.abort();
      if (!chore?.running) return end();
      let timer = null;
      const waited = new Promise((done) => {
        timer = setTimeout(done, waitMs);
      });
      Promise.race([Promise.resolve(chore.running).catch(() => {}), waited]).then(() => {
        clearTimeout(timer);
        end();
      });
    });
  }
}

/** The run: prints one line, {"next":…,"updates":…}, and ends with 0. Any throw ends it with "none", and only its error's code is
    written to stderr, never its message. */
async function upkeepRun(deps) {
  const found = { settings: undefined };
  let next = "none";
  try {
    next = await decide(deps, found);
  } catch (e) {
    next = "none";
    const say = deps.sayError ?? ((line) => process.stderr.write(`${line}\n`));
    say(typeof e?.code === "string" && e.code ? e.code : "error");
  }
  deps.say(JSON.stringify({ next, updates: updatesOf(found.settings) }));
  return 0;
}

/**
 * Upkeep's command line: the exit code, or, for the run (no words), a promise of it. `deps` are `home`, Studio's home; `build`, what
 * buildOf gives for the app; `now`, a function that gives the time in ms; `env`, the environment; `kick`, which asks the import's
 * background job to look; and `say` and `sayError`, which print a line to standard output and standard error. The run also takes
 * `checkout`, and `kind`, `holder`, `takeLock`, `releaseLock`, `idle`, `quiet`, `finish`, `check`, `status`, `look`, `reelKit` and
 * `tell`: what this Mac's settings make it, the one-run lock's holder, the lock taken and let go, idleWhy's and quietWhy's lines, the
 * engine's finish, Studio Check, the local status (or null), checkForUpdate's answer, Reel Kit's quiet chore (reelKitChore's answer,
 * given BRIMM Video's folder), and a line written to upkeep's log.
 */
export function upkeepMain(argv, deps) {
  if (argv.length === 0) return upkeepRun(deps);
  const { home, build, now, kick, sayError } = deps;
  const command = commandOf(argv);
  if (!command || !isInstalled(build) || build.broken) {
    sayError(USAGE);
    return 2;
  }
  if (command.word === "begin") {
    if (markUpdating({ home, now: now() }) && writeNote(home, build.build)) return 0;
    endUpdating({ home });
    removeNote(home);
    return 1;
  }
  // The hand-over keeps the build begin wrote and renews only the note's time: after an early install the bundle on disk, which this
  // command runs from, is already the new build. A note that cannot be read is written with the bundle's build.
  if (command.word === "handed") return writeNote(home, readNote(home, now())?.build ?? build.build) ? 0 : 1;
  removeNote(home);
  endUpdating({ home, kick });
  if (RECORDED.includes(command.code)) {
    const at = new Date(now()).toISOString();
    const record = readUpkeep(home);
    // A record that cannot be written leaves the last outcome as it was: the status says what it said before.
    writeUpkeep(home, { ...record, outcome: { code: command.code === "none" ? "ok" : command.code, build: build.build, at }, looked: { at } });
  }
  return 0;
}

if (isMain(import.meta.url)) {
  const refusal = homeRefusal();
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    process.exit(2);
  }
  // The import's background job is asked to look only by a run that names no other home: the app never sets BRIMM_VIDEO_HOME, and
  // every test and by-hand run with a home of its own does, so none of them asks this Mac's own job to look (nor starts the engine's
  // finish: engineFinish). It may hold this command KICK_TIMEOUT_MS at most, and how it ends is not minded. The kick is busy.js's own
  // (its isMain block), which busy.js does not export: the two are kept the same by hand.
  const kick = process.env.BRIMM_VIDEO_HOME ? undefined : () => spawnSync("/bin/launchctl", ["kickstart", `gui/${process.getuid()}/${AGENT_LABEL}`], { stdio: "ignore", timeout: KICK_TIMEOUT_MS });
  const argv = process.argv.slice(2);
  const home = studioHome();
  const checkout = OWN_CHECKOUT;
  const build = buildOf(checkout);
  const now = Date.now;
  const deps = {
    home,
    checkout,
    build,
    now,
    env: process.env,
    kick,
    say: (line) => process.stdout.write(`${line}\n`),
    sayError: (line) => process.stderr.write(`${line}\n`)
  };
  // Only the run loads Studio Check, the feed's check and setup's checks: begin, handed and ended stay quick. Only the run takes the
  // one-run lock, so only the run lets it go when SIGTERM, SIGHUP or SIGINT ends it; and only the run starts Reel Kit's chore, which the
  // handlers stop and wait for.
  if (argv.length === 0) {
    const chore = { stop: new AbortController(), running: null };
    letGoOnSignals({ home, chore });
    Object.assign(deps, await runDeps({ home, checkout, build, now, env: process.env, chore }));
  }
  process.exitCode = await upkeepMain(argv, deps);
}

// The take-over (design 8, as Jason's rulings of 2 December shape it): one line pasted into Terminal puts the newest BRIMM Video
// Studio in Applications in place of any older copy, with nobody clicking, or says in one sentence why not and leaves the Mac as it
// was. get-studio.sh downloads and checks the new copy into a run folder of its own in Studio's install folder, and starts it with
// --take-over as a one-shot launchd job. The new copy does the replacing, since macOS lets an app replace another app signed by the
// same team, while Terminal would need a person's leave. Its Swift half (TakeOverMain.swift) runs this file's three phases in turn,
// may, begin and swap, and between them it only asks the app's other running copies to quit, as a person's Quit does. may comes
// first and only reads, so a line it refuses (a development Mac, settings it cannot judge, a step down, something else at the
// target, or a copy signed otherwise) ends before any window is asked to close. Every other decision, and all the file work, is here.
// begin waits for a free Mac, writes the update marker (busy.js's) and takes the one-run lock (run-lock.js). The lock is taken in
// the name of the Swift program (--holder), which runs every phase, and not of this node, which ends with each: so it is held across
// begin and swap, and no setup, repair, update or Studio Check starts between them. Nothing boots a job out: the marker and the lock
// keep the import and upkeep from starting, as in release 1's silent update, and the finish's installer reloads both. So a take-over
// that stops at any point leaves the Mac with both its launch agents loaded.
// An update already in other hands is waited for, before the marker is written and again once the lock is held. Upkeep's note
// (upkeep-record.js) is fresh for five minutes after it is written, while its update is about to swap the bundle. Its download
// outlives the note, so upkeep's job running while its note is there, of any age, counts as at work too; and so does its job
// running while another holds the one-run lock, which is its finish (whose engine holds the lock) or its Studio Check. Upkeep's job
// with neither is Reel Kit's chore, or a run that only looks, and is not waited for here: the marker ends upkeep's next run at once,
// and the chore's own line shows in idleWhy, which the wait for an idle Mac asks, until it ends.
// The swap comes once the other copies have quit. It waits for a free Mac again, with the lock kept, and lets the target's build
// settle: an update the window held lands as it quits, so the build is read every thirty seconds until two reads agree, and the
// step down is judged after. Then the new copy is copied in beside the old one under a hidden name, checked against the old one's
// signing requirement, and renamed into its place (take-over-swap.js), and every other copy in the two Applications folders goes to
// the Trash. On a Mac's usual disk a copy listed in other letters is the very folder the new copy is now in, so a copy is compared
// with it by device and inode, never by name, before it goes. On a Mac set up from the app the finish follows, run with the copy
// now in Applications, and its installer reloads both jobs; the marker is kept written while the finish runs, until the engine says
// its installer runs. The copy the settings name keeps its place until that finish ends well, since the jobs run its program until
// then. Any other Mac gets the new copy's window, to set it up.
// The install folder's copies are removed only here, by BRIMM's own code, and never by get-studio.sh once it has handed over (Jason's
// ruling of 15:45): get-studio.sh runs as Terminal's child, and since macOS 13 Gatekeeper checks a notarized app at its first start
// and then guards its bundle from other teams' code. So every phase that writes its END removes its own run folder as its last act,
// since nothing after it needs that copy, and begin removes every earlier run's.
// The Swift half passes on the signals launchd sends at a log-out or a restart, and a hang-up or a Control-C (holdSignals). In may,
// and in begin's and the swap's waits, where nothing has been changed, a signal ends the run at once, letting go only what it took;
// one that came during the swap's last synchronous steps before its mend is heard just before the mend, with nothing changed yet.
// From the swap's mend on it is only noted, and heard at the next safe point: the swap's two renames are synchronous, so they end
// whole or put back, and the finish's engine is let run to its end; then the run lets the lock and the marker go and ends, starting
// no further step. A run a signal ends writes no END, but a swap that ended refused, stranded or failed, which says its own sentence
// and END first: get-studio.sh says from the two Applications folders how far it got.
// What the person reads goes to the result file, take-over.txt: one sentence a line, and END <code> last, which get-studio.sh prints
// as it comes. stdout carries only the one line the Swift half reads, and the usage line goes to stderr.
import { spawnSync } from "node:child_process";
import { accessSync, appendFileSync, constants, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildOf, isInstalled } from "./build.js";
import { AGENT_LABEL, KICK_TIMEOUT_MS, endUpdating, idleWhy, markUpdating, pidFromPrint, updatingWhy } from "./busy.js";
import { studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { holderAlive, releaseRunLock, runLockHolder, takeRunLock } from "./run-lock.js";
import { writeSettings } from "./settings.js";
import { kindOf } from "./setup/checks.js";
import { BUNDLE_ID, RUN_FOLDER, findCopies, infoOf, installRoot, ownRunFolder, placesOf, resultFile, stepDown, targetOf, trashCopy } from "./take-over-copies.js";
import { mendSwap, swapIn } from "./take-over-swap.js";
import { engineEnv, finishWith } from "./upkeep.js";
import { UPKEEP_NOTE_FRESH_MS, readNote } from "./upkeep-record.js";

/** The longest the take-over waits, for a free Mac and for the app's other copies to quit, in all, from the start of begin: half an
    hour. */
export const TAKE_OVER_LIMIT_MS = 1800000;

/** How often the take-over looks again while it waits: five seconds. */
export const TAKE_OVER_EVERY_MS = 5000;

/** How often the take-over writes the update marker again while it waits: thirty seconds, well inside the two minutes it is live
    for after it was last written (busy.js's UPDATING_HOLD_MS). */
export const MARK_EVERY_MS = 30000;

/** How far apart the swap's two looks at the target's build are, after the other copies have quit: thirty seconds. */
export const SETTLE_MS = 30000;

/** How long the copy of the new copy into an Applications folder may take before it is stopped: a hundred seconds. A copy cut short
    is removed, and the old copy stays in place. The copy blocks node (spawnSync, in swapIn's synchronous call), so the update marker
    is written only as it starts; this limit, below the two minutes the marker is live for (busy.js's UPDATING_HOLD_MS), with KILL at
    once, is what keeps the marker live through the whole copy. Release 1's bundle copied in half a second on the Mac Studio. */
export const COPY_CHILD_MS = 100000;

/** The one line the copy writes to stderr, the job's log, when it ran to COPY_CHILD_MS and was stopped: fixed words, with no path,
    so that a swap that failed so leaves a trace of why. */
export const COPY_TIMED_OUT = "The copy of the new copy into Applications ran past its limit and was stopped.";

/** The swap's copy of the new copy at `from` to `to`, with Apple's own ditto, which keeps a bundle whole: its links, its extended
    attributes and its signature. Its stdout is not this program's, which carries only the line for the Swift half; its stderr goes
    to the job's log. It may run COPY_CHILD_MS, and is then ended by KILL at once, and COPY_TIMED_OUT written through `sayError`
    (stderr unless given). `run` is spawnSync unless given. True once ditto ended well. */
export function dittoCopy(from, to, { run = spawnSync, sayError = (line) => process.stderr.write(`${line}\n`) } = {}) {
  const ran = run("/usr/bin/ditto", [from, to], { stdio: ["ignore", "ignore", "inherit"], timeout: COPY_CHILD_MS, killSignal: "SIGKILL" });
  if (ran?.error?.code === "ETIMEDOUT") sayError(COPY_TIMED_OUT);
  return ran?.status === 0;
}

/** The codes the result file's last line ends with, END <code>. get-studio.sh ends with 0 for installed, window and newer, and with
    1 for the rest. */
export const END_CODES = Object.freeze(["installed", "window", "newer", "busy", "open", "refused", "dev", "failed", "unfinished"]);

/** Upkeep's launch agent (install.sh's UPKEEP_LABEL). */
export const UPKEEP_LABEL = "com.thebrimm.upkeep";

/** What the person reads, a sentence a line of the result file. Each names a place by its words (`Applications`, `your own
    Applications folder`), never by a path. */
export const TAKE_OVER_SAY = Object.freeze({
  waiting: "Waiting for this Mac to be free: something is at work on it.",
  putting: "Putting the new copy in place.",
  finishing: "Finishing the install on this Mac. This can take a few minutes.",
  installed: (version, build) => `BRIMM Video Studio ${version}, build ${build}, is installed and set up. Start a new chat in Claude so it reads this version.`,
  window: (version, build, place) => `BRIMM Video Studio ${version}, build ${build}, is in ${place}, and its window is open to set this Mac up.`,
  windowShut: (version, build, place) => `BRIMM Video Studio ${version}, build ${build}, is in ${place}. Open it to set this Mac up.`,
  unfinished: (version, build, place) =>
    `BRIMM Video Studio ${version}, build ${build}, is in ${place}, but finishing it on this Mac stopped. Open BRIMM Video Studio once, and it finishes.`,
  newer: (have, offered) => `This Mac has build ${have} of BRIMM Video Studio, newer than build ${offered}. Nothing was changed.`,
  busy: "Something was at work on this Mac for half an hour, so nothing was changed. Paste the line again later.",
  open: "A copy of BRIMM Video Studio that is open did not quit within half an hour, so nothing was changed. Quit it, then paste the line again.",
  refused: `macOS did not let the new copy take the place of the old one, so the old one was left as it was. The way through: say "update Studio" in a chat on this Mac, then choose Install Update, then Install and Relaunch.`,
  locked: (place) =>
    `This Mac's account may not change ${place}, so the old copy was left as it was. The way through: say "update Studio" in a chat on this Mac, then choose Install Update, then Install and Relaunch, and give an administrator's name and password if macOS asks.`,
  swapFailed: "The new copy could not be put in place, so the old one was left as it was. Paste the line again.",
  dev: "This Mac runs BRIMM Video Studio from its development copy, and the app does not take it over. Nothing was changed.",
  settings: "This Mac's BRIMM Video settings cannot be read, so nothing was changed.",
  broken: "This copy of BRIMM Video Studio cannot read its own build file, so nothing was changed.",
  notStudio: (place) => `Something that is not BRIMM Video Studio is named BRIMM Video Studio.app in ${place}, so nothing was changed.`,
  unlike: (place) => `The new copy of BRIMM Video Studio is not signed the way the one in ${place} is, so nothing was changed.`,
  trashed: (place) => `The older copy in ${place} was put in the Trash.`,
  left: (place) => `An older copy in ${place} could not be put in the Trash, and was left where it was.`,
  hidden: (place) => `The older copy could not be put in the Trash, so it was left hidden in ${place}.`,
  stranded: (place) => `The new copy could not be put in place, and the old one could not be put back, so it is hidden in ${place}. Paste the line again, which puts it back.`,
  stuck: (place) => `The older copy of BRIMM Video Studio is hidden in ${place}, and this Mac did not let it be put back, so nothing was changed. Ask Jason.`,
  early: "This Mac now takes early releases.",
  earlyNot: "This Mac's updates setting could not be written, so it stays as it was.",
  earlyLater: "This Mac has no settings yet, so it takes proven releases until it is set up."
});

/** The signals that end the take-over from outside, each with the code the program then ends with: 128 and the signal's number.
    launchd sends TERM to the job's own program, the app's Swift program, at a log-out, a restart or a boot-out, and not to this node:
    a child of Foundation's Process sits in a process group of its own. The Swift program passes TERM, HUP and INT on to node
    (runToEnd's passingOn, in the app's Uninstall.swift), and then ends with node's code, starting no later phase. */
export const ENDING_SIGNALS = Object.freeze([
  ["SIGTERM", 143],
  ["SIGHUP", 129],
  ["SIGINT", 130]
]);

/**
 * For the program's own start only, never for a test that calls takeOverMain without one: a handler for each of ENDING_SIGNALS,
 * installed by `on` (process.on unless given), and the hold they share, { code, atOnce }, which every phase is given. `code` is null
 * until a signal comes, then the code of the first. While a phase has set `atOnce` to a function, a signal ends the run at once:
 * `atOnce` lets go what the run holds, and the program ends (`exit`, process.exit unless given) with the code. may sets it, and begin
 * and the swap for their waits, where nothing has been changed yet. While it is null, from the swap's mend on, the signal is only
 * noted, and the swap ends with the code at its next safe point (signalHeard): just before the mend, for one that came during the
 * swap's last synchronous steps (settled's last read and step 5's look), with nothing changed; once swapIn has returned, whole, put
 * back or stranded, since it is synchronous and a handler runs only after it; before the finish or the window; and once the
 * finish's engine has run to its end. launchd's own limit, after which it kills, stays the backstop. A run a signal ends writes no END, so
 * get-studio.sh says from the two Applications folders how far it got; but a swap that ended refused, stranded or failed says its own
 * sentence and writes its END first, as without a signal, and only then ends with the code. A signal that comes after the last safe
 * point (once the finish's engine has ended and its code was looked at, or once the window's step has begun) is noted and never
 * heard: the run ends as it would have, with its END and 0. It prints nothing.
 */
export function holdSignals({ on = (signal, f) => process.on(signal, f), exit = (code) => process.exit(code) } = {}) {
  const hold = { code: null, atOnce: null };
  for (const [signal, code] of ENDING_SIGNALS) {
    on(signal, () => {
      hold.code ??= code;
      const letGo = hold.atOnce;
      if (typeof letGo !== "function") return;
      hold.atOnce = null;
      try {
        letGo();
      } catch {
        // What could not be let go lapses by itself: the marker after two minutes, and the lock with the Swift program.
      }
      exit(hold.code);
    });
  }
  return hold;
}

/** The command's usage line. */
const USAGE =
  "Say: node take-over.js may --holder <pid> [--updates early], node take-over.js begin --holder <pid> [--updates early], or node take-over.js swap --holder <pid> --quit done|open --until <ms> [--updates early]";

/** What the program says, ending with 2 and doing nothing, when it is run with a home of its own (BRIMM_VIDEO_HOME), as a test or a
    by-hand run would be: the take-over moves the Mac's real copies, so it works only on the Mac's own home. */
const OWN_HOME_ONLY = "The take-over works only on this Mac's own home, so nothing was changed.";

/** This file's own checkout: the folder that holds tool/. In the take-over it is the new copy's Studio folder, in its run folder. */
const OWN_CHECKOUT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Adds `line` to the result file `file` as one line, in one write, making the install folder first when it is not there, and gives
    whether it was written. Never throws: a line that cannot be written is not said. */
export function sayTo(file, line) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${line}\n`);
    return true;
  } catch {
    // Not said: get-studio.sh tells the person what it could not hear.
    return false;
  }
}

/** Adds the result file's last line, END <code>, as sayTo does, and gives whether it was written. Never throws. */
export function endTo(file, code) {
  return sayTo(file, `END ${code}`);
}

/** The starts of the stdout line of `codesign -d -r-` that holds a copy's designated requirement: an older codesign prints one it
    made up, for a copy that names none, after "# ". */
const DESIGNATED = ["designated => ", "# designated => "];

/** The designated requirement of the copy at `app` as codesign prints it, comments and all (codesign compiles them, the one that
    says a certificate field exists among them): the rest of the first stdout line that starts with one of DESIGNATED. Null when
    codesign ends with another status than 0, prints no such line, or prints nothing after it. Never throws. */
export function designatedOf(app, { run = spawnSync } = {}) {
  try {
    const shown = run("/usr/bin/codesign", ["-d", "-r-", app], { encoding: "utf8", timeout: 60000, killSignal: "SIGKILL" });
    if (shown?.status !== 0) return null;
    for (const line of String(shown.stdout ?? "").split("\n")) {
      const start = DESIGNATED.find((head) => line.startsWith(head));
      if (start !== undefined) return line.slice(start.length) || null;
    }
    return null;
  } catch {
    return null;
  }
}

/** Whether the copy at `app` verifies, deep and strict, and, when `requirement` is given, meets it. codesign takes a requirement
    with no leading "=" for a file's path, so the requirement's text is given after one. Never throws: anything else is false. */
export function satisfies(app, requirement, { run = spawnSync } = {}) {
  try {
    const args = ["--verify", "--deep", "--strict", ...(requirement ? ["-R", `=${requirement}`] : []), app];
    return run("/usr/bin/codesign", args, { stdio: "ignore", timeout: 120000, killSignal: "SIGKILL" })?.status === 0;
  } catch {
    return false;
  }
}

/** Whether upkeep is at work on an update, at the time `now` (ms): its note is fresh (written less than UPKEEP_NOTE_FRESH_MS
    before `now`, or less than that ahead of it); or its job runs (launchctl prints a process number for it in `uid`'s domain) and
    either its note is there, of any age, since a download outlives the note, or a live run other than `holder` holds the one-run
    lock, which is upkeep's finish, whose engine holds it, or its Studio Check. Upkeep's job with neither is Reel Kit's chore or a run
    that only looks: the take-over's marker ends upkeep's next run at once, and the chore shows in idleWhy until it ends. Only
    upkeep writes the note. A look that fails counts as a job not running, as busy.js's launchdPid has it. Never throws. */
export function upkeepAtWork({ home, now, uid, run, holder, alive }) {
  try {
    const note = readNote(home, now);
    if (note && -UPKEEP_NOTE_FRESH_MS < note.age && note.age < UPKEEP_NOTE_FRESH_MS) return true;
    const printed = run("/bin/launchctl", ["print", `gui/${uid}/${UPKEEP_LABEL}`], { encoding: "utf8", timeout: 10000 });
    if (printed?.status !== 0 || !pidFromPrint(printed.stdout)) return false;
    return note !== null || runLockHolder({ home, pid: holder, alive }) !== 0;
  } catch {
    return false;
  }
}

/** Whether an update in other hands is under way at the time `now` (ms): another's update marker is live, or cannot be looked at
    (busy.js's updatingWhy), or upkeep is at work on one (upkeepAtWork). Never throws. */
export function othersUpdate({ home, now, uid, run, holder, alive }) {
  return updatingWhy({ home, now }) !== "" || upkeepAtWork({ home, now, uid, run, holder, alive });
}

/** Whether the one-run lock is taken for `holder`, or was already its own: false while another holds it, and when it cannot be
    taken at all, which a wait meets as a Mac that is not free. */
function lockTaken({ home, holder, alive }) {
  try {
    return takeRunLock({ home, pid: holder, alive }).taken === true;
  } catch {
    return false;
  }
}

/**
 * Waits for a free Mac, and gives "ok" once it is one with the one-run lock held for `holder`, "others" when another's update was
 * still under way at `until` (ms, on the clock `now()` gives), and "busy" when the Mac was still not free then.
 * With `first`, it waits first while othersUpdate says an update in other hands is under way, and writes its own marker only after:
 * its own is never written meanwhile, so another's is never taken away. Then, a look every TAKE_OVER_EVERY_MS: the marker is
 * written again once MARK_EVERY_MS has passed on the clock, forward or back, since it was last written here; upkeep at work is an
 * answer that is not idle, else the answer is `idle()`'s. After two "" answers in a row the lock is taken, and upkeep asked once
 * more: not at work, "ok"; at work, the count starts again, and with `letGo` (begin's) the lock is let go first, so that upkeep's own
 * run can take it and end. Without it (the swap's, whose lock is held since begin) the lock is kept. A lock another holds is waited
 * for, the count kept, and taken at the next "" answer once it is free. `onWait()` is called once, at the first answer that is not
 * "", or the first look at which the Mac is not free. `onMark()` is called as its own marker is first written, with `first`, so that
 * begin knows from then on that the marker is its own to take away. `sleep(ms)` gives a promise. It never throws but for what `idle`,
 * `onWait`, `onMark` or `sleep` throw.
 */
export async function waitForQuiet({ home, holder, until, now, sleep, idle, alive, uid, run, first = false, letGo = false, onWait = () => {}, onMark = () => {} }) {
  let told = false;
  const waiting = () => {
    if (told) return;
    told = true;
    onWait();
  };
  const asked = { home, uid, run, holder, alive };
  if (first) {
    while (othersUpdate({ ...asked, now: now() })) {
      waiting();
      if (now() >= until) return "others";
      await sleep(TAKE_OVER_EVERY_MS);
    }
    onMark();
    markUpdating({ home, now: now() });
  }
  let marked = now();
  let blanks = 0;
  for (;;) {
    if (Math.abs(now() - marked) >= MARK_EVERY_MS) {
      markUpdating({ home, now: now() });
      marked = now();
    }
    if (upkeepAtWork({ ...asked, now: now() }) || idle() !== "") {
      blanks = 0;
      waiting();
    } else if (++blanks >= 2) {
      if (!lockTaken({ home, holder, alive })) waiting();
      else if (!upkeepAtWork({ ...asked, now: now() })) return "ok";
      else {
        if (letGo) releaseRunLock({ home, pid: holder });
        blanks = 0;
        waiting();
      }
    }
    if (now() >= until) return "busy";
    await sleep(TAKE_OVER_EVERY_MS);
  }
}

/** What is at `path`: "none"; "folder", a folder itself and not a link to one; or "other", a file, a link, or what cannot be looked
    at. A link is never followed: it could lead out of the two Applications folders. */
function whatIsAt(path) {
  try {
    return lstatSync(path).isDirectory() ? "folder" : "other";
  } catch (e) {
    return e?.code === "ENOENT" || e?.code === "ENOTDIR" ? "none" : "other";
  }
}

/** The bundle identifier `readInfo` gives of the copy at `path`, or undefined when it gives none or throws. */
function idOf(readInfo, path) {
  try {
    return readInfo(path)?.id;
  } catch {
    return undefined;
  }
}

/** Refusals 1 and 2 (see refusals), as { say, code }, or null: settings that cannot be read (`kind` is kindOf's), a development
    Mac, and a running copy (`build`, buildOf's) that is not installed or cannot read its own build file. */
function settingsOrBuild(kind, build) {
  if (kind?.kind === "unusable") return { say: TAKE_OVER_SAY.settings, code: "failed" };
  if (kind?.kind === "dev") return { say: TAKE_OVER_SAY.dev, code: "dev" };
  if (!isInstalled(build) || build.broken) return { say: TAKE_OVER_SAY.broken, code: "failed" };
  return null;
}

/** The copy in use on a Mac set up from the app (`kind`, kindOf's, installed): the app that holds the checkout the settings name,
    whose program the launch agents start. Null for any other kind. It is a path only: nothing there is looked at. */
function inUseOf(kind) {
  const named = kind?.kind === "installed" ? kind.settings?.checkout : null;
  return typeof named === "string" ? resolve(named, "..", "..", "..") : null;
}

/** The build that putting the running copy (`build`, buildOf's) in place would step down from, or 0 when there is none: the newest
    of `copies` (findCopies') and of the build that last set the Mac up (`kind.setUpBy`, kindOf's, for kind installed), which stands
    for a copy the settings name outside the two Applications folders, never read. Refusal 3 and begin's look once it has waited. */
const newerOf = ({ copies, kind, build }) => stepDown([...copies, { build: kind?.setUpBy ?? null }], build.build);

/**
 * Why the take-over may not go on, as { say, code }, the sentence for the result file and its END code; or null when it may. In
 * order: 1. settings that cannot be read (`kind` is kindOf's), or a development Mac. 2. A running copy (`build`, buildOf's) that is
 * not installed, or whose build file cannot be read. 3. A step down: a copy among `copies` (findCopies') newer than this build, or a
 * newer build that last set the Mac up (`kind.setUpBy`, for kind installed), which stands for a copy the settings name outside the
 * two Applications folders, never read. 4. Something at the target (targetOf's; the copy in use, for kind installed, is the one the
 * settings name) that is not Studio's: a folder whose Info.plist (`readInfo`) names another identifier, or anything that is not a
 * folder, a link among them, which is never read through. 5. With `continuity`, may's alone: Studio's copy at the target has a
 * Developer ID requirement (it names subject.OU) that the running copy (`checkout`'s app) does not meet. macOS keys the privacy
 * grants to that requirement. A copy whose requirement cannot be read, or names no team, has no grant to keep and is passed over.
 * It reads only, and changes nothing.
 */
export function refusals({ home, checkout, build, kind, copies, applications, writable, readInfo, run, continuity = false }) {
  const first = settingsOrBuild(kind, build);
  if (first) return first;
  const have = newerOf({ copies, kind, build });
  if (have) return { say: TAKE_OVER_SAY.newer(have, build.build), code: "newer" };
  const target = targetOf({ home, applications, copies, writable, inUse: inUseOf(kind) });
  const there = whatIsAt(target.path);
  if (there === "other" || (there === "folder" && idOf(readInfo, target.path) !== BUNDLE_ID)) return { say: TAKE_OVER_SAY.notStudio(target.words), code: "failed" };
  if (continuity && there === "folder") {
    const requirement = designatedOf(target.path, { run });
    if (requirement?.includes("subject.OU") && !satisfies(resolve(checkout, "..", "..", ".."), requirement, { run })) {
      return { say: TAKE_OVER_SAY.unlike(target.words), code: "failed" };
    }
  }
  return null;
}

/** The three phases, in the order the Swift half runs them. */
const PHASES = ["may", "begin", "swap"];

/** The phase and its words, { phase, holder, quit, until, early }, from the command's words: `may`, `begin` or `swap`, then
    `--holder <pid>`, a whole number above 1; for the swap only, then `--quit done` or `--quit open`, how the wait for the other
    copies ended, and `--until <ms>`, when the half hour that began in begin is up, a whole number of milliseconds written plainly
    (null for may and begin); and last nothing more or exactly `--updates early`, which the line for an early Mac carries to every
    phase and only the swap acts on. Null for anything else. */
function wordsOf(argv) {
  if (!Array.isArray(argv)) return null;
  const [phase, flag, pid, ...rest] = argv;
  if (!PHASES.includes(phase) || flag !== "--holder" || typeof pid !== "string" || !/^[1-9]\d*$/.test(pid)) return null;
  const holder = Number(pid);
  if (!Number.isSafeInteger(holder) || holder < 2) return null;
  let quit = null;
  let until = null;
  let last = rest;
  if (phase === "swap") {
    const [quitFlag, how, untilFlag, ms, ...after] = rest;
    if (quitFlag !== "--quit" || (how !== "done" && how !== "open") || untilFlag !== "--until") return null;
    if (typeof ms !== "string" || !/^(0|[1-9]\d*)$/.test(ms) || !Number.isSafeInteger(Number(ms))) return null;
    quit = how;
    until = Number(ms);
    last = after;
  }
  if (last.length === 0) return { phase, holder, quit, until, early: false };
  return last.length === 2 && last[0] === "--updates" && last[1] === "early" ? { phase, holder, quit, until, early: true } : null;
}

/** The real path of `path`, or null when it does not resolve. */
function realOf(path) {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** Removes every run folder of the install folder, whatever its build, but the one the running copy is in (`checkout`'s, by its
    path or its real path): an earlier run's copy, left by a closed window, a job that died or a bootstrap that failed. Only a name
    RUN_FOLDER matches is touched, so get-studio.sh's lock, the job's file, the result file and the log stay. A link of such a name
    is removed itself, never what it leads to. Never throws: one that cannot be removed is tried again by the next begin. */
function removeEarlierRuns({ home, checkout }) {
  const root = installRoot(home);
  const mine = resolve(checkout, "..", "..", "..", "..");
  const realMine = realOf(mine);
  let names;
  try {
    names = readdirSync(root);
  } catch {
    return;
  }
  for (const name of names) {
    if (typeof name !== "string" || !RUN_FOLDER.test(name)) continue;
    const folder = join(root, name);
    if (resolve(folder) === mine || (realMine !== null && realOf(folder) === realMine)) continue;
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      // Left for the next begin.
    }
  }
}

/** Removes the running copy's own run folder, when it is one (ownRunFolder). Never throws: one that cannot be removed is left to the
    next begin. */
function removeOwnFolder({ home, checkout }) {
  try {
    const own = ownRunFolder(checkout, home);
    if (own) rmSync(own, { recursive: true, force: true });
  } catch {
    // Left for the next begin.
  }
}

/** A phase's end: `sentence` and END `code` in the result file, the Swift half told that the take-over has ended, and, as the last
    act, the running copy's own run folder removed, since nothing after it needs that copy. Gives whether END was written. */
function closing(p, sentence, code) {
  sayTo(p.file, sentence);
  const written = endTo(p.file, code);
  p.say(JSON.stringify({ next: "end" }));
  removeOwnFolder(p);
  return written;
}

/** may's or begin's end (closing). Gives 0, the phase's status, whether or not END was written. */
function ended(p, sentence, code) {
  closing(p, sentence, code);
  return 0;
}

/** The swap's end (closing). Gives its status: 0 when END was written, else 1, which the Swift half ends with in turn. */
const swapEnded = (p, sentence, code) => (closing(p, sentence, code) ? 0 : 1);

/** What the finish starts, for the copy at `app`: that copy's own node, its engine, `app`, and the folder of its tools, as finishWith
    takes them. */
export function finishOf(app) {
  const tools = join(app, "Contents", "Resources", "node", "bin");
  return { node: join(tools, "node"), engine: join(app, "Contents", "Resources", "Studio", "tool", "setup", "engine.js"), app, tools };
}

/** The take-over's finish, with the copy at `app` (finishOf): finishWith run in the engine's own environment, made from `env`
    (engineEnv), with no --from-upkeep, since upkeep is not running, so that the installer reloads both jobs. `onEvent` hears each
    event the engine prints, and `spawn` is a test's stand-in, node's own unless given. A promise of finishWith's answer. */
export function finishAt(app, { env, spawn, onEvent } = {}) {
  const paths = finishOf(app);
  return finishWith({ ...paths, env: engineEnv(env, paths.tools), spawn, fromUpkeep: false, onEvent });
}

/** Studio's copies in the two Applications folders now, the running copy left out. `list` is a test's look at a folder, else node's
    own. */
const copiesOf = (p) => findCopies({ home: p.home, applications: p.applications, me: p.ownApp, run: p.run, list: p.list, readInfo: p.readInfo });

/** The refusals as the Mac is now: its settings read and its copies found afresh. */
const refusedNow = (p, continuity) =>
  refusals({ home: p.home, checkout: p.checkout, build: p.build, kind: kindOf({ home: p.home, checkout: p.checkout }), copies: copiesOf(p), applications: p.applications, writable: p.writable, readInfo: p.readInfo, run: p.run, continuity });

/** may: every refusal, the signature's among them, before the Swift half asks any copy to quit. It reads only: no marker, no lock,
    and nothing removed but its own run folder after a refusal's END. So a signal ends it at once, with nothing to let go. */
function may(p) {
  p.hold.atOnce = () => {};
  const refused = refusedNow(p, true);
  if (refused) return ended(p, refused.say, refused.code);
  p.say(JSON.stringify({ next: "begin" }));
  return 0;
}

/** begin: the refusals again (the signature's was may's), every earlier run's folder removed, the wait for a free Mac, which writes
    the marker and takes the lock in the holder's name, and the step down judged again, for a build that landed while it waited.
    Then the swap is next, until the half hour that began here is up. A signal ends it at once, as the Mac was before it: the lock is
    let go when it is the holder's, and the marker taken away once it is begin's own, never while another's update is waited for. */
async function begin(p) {
  const { home, holder, kick } = p;
  let marked = false;
  p.hold.atOnce = () => {
    releaseRunLock({ home, pid: holder });
    if (marked) endUpdating({ home, kick });
  };
  const refused = refusedNow(p, false);
  if (refused) return ended(p, refused.say, refused.code);
  removeEarlierRuns(p);
  const until = p.now() + TAKE_OVER_LIMIT_MS;
  const quiet = await waitForQuiet({
    home,
    holder,
    until,
    now: p.now,
    sleep: p.sleep,
    idle: p.idle,
    alive: p.alive,
    uid: p.uid,
    run: p.run,
    first: true,
    letGo: true,
    onWait: () => sayTo(p.file, TAKE_OVER_SAY.waiting),
    onMark: () => {
      marked = true;
    }
  });
  // Another's update outlasted the half hour: its marker was never written over, so nothing is taken away.
  if (quiet === "others") return ended(p, TAKE_OVER_SAY.busy, "busy");
  if (quiet !== "ok") {
    releaseRunLock({ home, pid: holder });
    endUpdating({ home, kick });
    return ended(p, TAKE_OVER_SAY.busy, "busy");
  }
  const have = newerOf({ copies: copiesOf(p), kind: kindOf({ home, checkout: p.checkout }), build: p.build });
  if (have) {
    releaseRunLock({ home, pid: holder });
    endUpdating({ home, kick });
    return ended(p, TAKE_OVER_SAY.newer(have, p.build.build), "newer");
  }
  p.say(JSON.stringify({ next: "swap", until }));
  return 0;
}

/** Whether `a` and `b` are the same folder, as `lstat` (a test's, else node's) sees them: true when their device and inode are the
    same, false when both are there and they differ, and null when either cannot be looked at. A Mac's usual disk does not tell
    capitals from small letters, so two paths spelt otherwise can be one folder, and only the disk can say. A link is looked at
    itself, never followed. */
function oneFolder(a, b, lstat) {
  try {
    const one = lstat(a, { bigint: true });
    const other = lstat(b, { bigint: true });
    return one.dev === other.dev && one.ino === other.ino;
  } catch {
    return null;
  }
}

/** The words of the Applications folder that holds `path` itself, or undefined when neither does. A Mac's usual disk does not tell
    capitals from small letters, so the settings can name an Applications folder in other letters: a folder whose path is one of the
    two in any letters is asked of the disk (`lstat`), by device and inode (oneFolder), and counts only when it is that very folder.
    So only a folder named as an Applications folder is ever looked at, and on a disk that tells letters apart another folder so
    named is not one of the two. */
function placeOf(p, path, lstat) {
  const dir = resolve(dirname(path));
  for (const place of placesOf({ home: p.home, applications: p.applications })) {
    const own = resolve(place.dir);
    if (dir === own || (dir.toLowerCase() === own.toLowerCase() && oneFolder(dir, own, lstat) === true)) return place.words;
  }
  return undefined;
}

/** The Mac as it is now: kindOf's kind, Studio's copies in the two Applications folders, the copy in use (inUseOf) and the target,
    by begin's rule (targetOf). */
function macNow(p) {
  const kind = kindOf({ home: p.home, checkout: p.checkout });
  const copies = copiesOf(p);
  const inUse = inUseOf(kind);
  return { kind, copies, inUse, target: targetOf({ home: p.home, applications: p.applications, copies, writable: p.writable, inUse }) };
}

/** The build of the copy at `path`, as its Info.plist gives it: 0 when nothing is there, when it is not a folder (a link is never
    read through), or when its build cannot be read. */
function buildAt(p, path) {
  if (whatIsAt(path) !== "folder") return 0;
  try {
    return p.readInfo(path)?.build ?? 0;
  } catch {
    return 0;
  }
}

/** The target found again, by begin's rule, once its build has settled: read at once and again every SETTLE_MS, the marker written
    at each read, until two reads in a row agree. An update the window held lands as the window quits, and a copy part written reads
    otherwise from one look to the next. Null when `until` came first. */
async function settled(p) {
  const { target } = macNow(p);
  const read = () => {
    const build = buildAt(p, target.path);
    markUpdating({ home: p.home, now: p.now() });
    return build;
  };
  let last = read();
  for (;;) {
    if (p.now() >= p.until) return null;
    await p.sleep(SETTLE_MS);
    const build = read();
    if (build === last) return target;
    last = build;
  }
}

/** The sentence for a copy sent to the Trash from `place`, given trashCopy's answer: trashed, or left, when it is where it was or,
    once even its rename back was refused, in TRASH_STAGE, which the next run's mendSwap sets aside. */
const trashedOr = (out, place) => (out?.trashed === true ? TAKE_OVER_SAY.trashed(place) : TAKE_OVER_SAY.left(place));

/** Whether `event`, one the engine printed, says its installer runs: { event: "progress", part: "installer", state: "running" }. The
    engine sends it just before it takes the marker away itself and runs its installer. */
const installerRuns = (event) => event?.event === "progress" && event.part === "installer" && event.state === "running";

/** The finish of the copy at `app` (`p.finish`), with the update marker kept written while it runs: by `mark` as it starts, and
    every MARK_EVERY_MS (`p.every`) until the engine says its installer runs (installerRuns), and in every case once the finish has
    ended. Before its installer the engine checks the copy and runs its stages, which can take minutes, and the import, edit.js's
    commands and a chat's Reel Kit install start once the marker is two minutes old. After that event the engine takes the marker
    away itself, and its installer starts the import's job, which a marker written then would hold back until the swap's closing
    endUpdating asks the job to look again; idleWhy never reads the marker, so such a write never makes the installer wait. Gives
    finishWith's answer, or null when the finish throws. */
async function finishMarked(p, app, mark) {
  mark();
  let stop = p.every(MARK_EVERY_MS, mark);
  const stopMarking = () => {
    if (stop === null) return;
    const ending = stop;
    stop = null;
    ending();
  };
  try {
    return await p.finish({
      app,
      onEvent: (event) => {
        if (installerRuns(event)) stopMarking();
      }
    });
  } catch {
    return null;
  } finally {
    stopMarking();
  }
}

/** Calls `f` every `ms` milliseconds, on node's own timer, until the function it gives is called: the swap's `every`, unless a test
    gives its own. */
function repeatEvery(ms, f) {
  const timer = setInterval(f, ms);
  return () => clearInterval(timer);
}

/** A promise of whether a signal has come (the hold's code is set), once node has turned its loop: a handler runs only between the
    synchronous steps, so one that came during a step is heard here. The swap's safe points ask it. */
const signalHeard = (p) => new Promise((done) => setImmediate(() => done(p.hold.code !== null)));

/** Whether the setting for early releases could be written: true once it is, false when the settings cannot be written. */
function earlyWritten(home) {
  try {
    writeSettings(home, { updates: "early" });
    return true;
  } catch {
    return false;
  }
}

/**
 * swap, once the Swift half's wait for the app's other copies ended (`quit`): "done" when they quit, "open" when one was still open
 * at `until`, the end of the half hour that began in begin. Every ending lets the lock go and takes the marker away, as begin's do,
 * and asks the import's job to look; the finish and the window let the lock go before them, since the finish's engine takes the lock
 * itself. In order:
 * 1. The settings and the build, judged again (refusals 1 and 2).
 * 2. A copy that stayed open: nothing is changed.
 * 3. The wait for a free Mac (waitForQuiet), with the lock kept: it has been the holder's since begin.
 * 4. The target found again, and its build settled (settled).
 * 5. The marker written, and the Mac asked once more whether it is free: anything at work sends the swap back to 3, within the half
 *    hour. Then what a stopped run left in each of the two Applications folders is mended (mendSwap): a hidden old copy whose
 *    put-back is refused again stops the swap, as does a rename the mend could not make. Then the Mac is judged again (refusals 3
 *    and 4: a step down, or something else at the target, which a copy put back can change), and the new copy put in place
 *    (swapIn), checked against the old copy's requirement when that names a team. The marker is written before each long step:
 *    each copy, check and Trash.
 * 6. Every other copy in the two Applications folders goes to the Trash, but the copy in use, and a copy that is the folder the new
 *    copy is now in, however a listing spelt it.
 * 7. --updates early: the setting written on a Mac with settings, and a Mac with none told it waits.
 * 8. On a Mac set up from the app, the finish, run with the copy now in Applications, whose installer reloads both jobs. The marker
 *    is written as it starts and every MARK_EVERY_MS while it runs, until the engine says its installer runs (finishMarked). The
 *    copy in use, when it was elsewhere in the two Applications folders, goes to the Trash only once the finish ends well, since the
 *    jobs run its program until then. A copy the settings name anywhere else is never looked at, moved or named.
 * 9. On any other Mac, the new copy's window, to set the Mac up.
 * Nothing boots a job out or loads one. It gives 0 once its END was written, and 1 otherwise.
 * A signal (holdSignals) during 1 to 4's waits ends it at once, letting the lock go and taking the marker away. One that came during
 * a synchronous step before the mend (settled's last read, 5's mark and look) is heard just before the mend, with nothing changed: it
 * lets the lock go and takes the marker away, and the swap ends with 128 and the signal's number, writing no END. From the mend on it
 * is only noted: once swapIn has returned, whole, put back or stranded, before the finish or the window, and
 * once the finish has run to its end, a signal heard lets the lock go and takes the marker away, and the swap ends with 128 and the
 * signal's number, writing no END and starting no further step. A swapIn that ended refused, stranded or failed is the exception: its
 * sentence and its END are written first, as without a signal, and then the swap ends with 128 and the signal's number.
 */
async function swap(p) {
  const { home, holder, kick, run } = p;
  const lstat = p.lstat ?? lstatSync;
  const say = (line) => sayTo(p.file, line);
  const mark = () => markUpdating({ home, now: p.now() });
  const stop = (sentence, code) => {
    releaseRunLock({ home, pid: holder });
    endUpdating({ home, kick });
    return swapEnded(p, sentence, code);
  };
  // Each long step writes the marker first, so that it does not lapse in the middle of the swap: each such step has a limit of its
  // own, the copy COPY_CHILD_MS and a Trash TRASH_CHILD_MS, both under the two minutes the marker is live for. The check's limit
  // (satisfies') is the two minutes themselves, so a check that runs to its limit ends as the marker lapses.
  const marked =
    (f) =>
    (...args) => {
      mark();
      return f(...args);
    };
  const trash = marked((path, options) => trashCopy(path, { ...options, run }));
  const letGo = () => {
    releaseRunLock({ home, pid: holder });
    endUpdating({ home, kick });
  };
  const signalled = () => {
    letGo();
    return p.hold.code;
  };
  p.hold.atOnce = letGo;

  const first = settingsOrBuild(kindOf({ home, checkout: p.checkout }), p.build);
  if (first) return stop(first.say, first.code);
  if (p.quit === "open") return stop(TAKE_OVER_SAY.open, "open");

  let target;
  for (;;) {
    const quiet = await waitForQuiet({ home, holder, until: p.until, now: p.now, sleep: p.sleep, idle: p.idle, alive: p.alive, uid: p.uid, run, first: false, letGo: false });
    if (quiet !== "ok") return stop(TAKE_OVER_SAY.busy, "busy");
    target = await settled(p);
    if (target === null) return stop(TAKE_OVER_SAY.busy, "busy");
    mark();
    if (p.idle() === "" && !upkeepAtWork({ home, now: p.now(), uid: p.uid, run, holder, alive: p.alive })) break;
  }
  // From here a signal is only noted, and heard at the safe points below. The first is here, before the mend: settled's last read,
  // the mark and the look above are synchronous, so a signal that came during them is heard only now, and nothing has been changed.
  p.hold.atOnce = null;
  if (await signalHeard(p)) return signalled();

  // What a stopped run left is mended in both Applications folders, not only the target's: a hidden copy is not one the look for
  // copies finds, so after a strand in one folder the target can be the other.
  let stuckIn = null;
  let mendFailed = false;
  for (const place of placesOf({ home, applications: p.applications })) {
    const mended = mendSwap({ dir: place.dir, home, fs: p.fs, trash });
    if (mended === "trashed") say(TAKE_OVER_SAY.trashed(place.words));
    else if (mended === "stranded") stuckIn ??= place.words;
    else if (mended === "failed") mendFailed = true;
  }
  // A hidden old copy whose put-back was refused again: the swap stops, since the same rename to the app's name was just refused.
  if (stuckIn !== null) return stop(TAKE_OVER_SAY.stuck(stuckIn), "failed");
  if (mendFailed) return stop(TAKE_OVER_SAY.swapFailed, "failed");
  const mac = macNow(p);
  const refused = refusals({ home, checkout: p.checkout, build: p.build, kind: mac.kind, copies: mac.copies, applications: p.applications, writable: p.writable, readInfo: p.readInfo, run });
  if (refused) return stop(refused.say, refused.code);
  const { kind, copies, inUse } = mac;
  target = mac.target;

  say(TAKE_OVER_SAY.putting);
  mark();
  const shown = whatIsAt(target.path) === "folder" ? designatedOf(target.path, { run }) : null;
  const designated = shown?.includes("subject.OU") ? shown : null;
  const swapped = swapIn({
    from: p.ownApp,
    dir: target.dir,
    home,
    copy: marked(p.copy),
    verify: marked((app) => satisfies(app, designated, { run })),
    trash,
    fs: p.fs
  });
  // swapIn is synchronous, so a signal that came during it is heard only now, with the swap whole, put back or stranded. A swap that
  // did not end done says its own sentence and writes its END first, as without a signal, so that the person hears where the old copy
  // is; then a signal heard ends the run with its code.
  const heard = await signalHeard(p);
  const notDone =
    swapped.state === "refused"
      ? [swapped.code === "EACCES" ? TAKE_OVER_SAY.locked(target.words) : TAKE_OVER_SAY.refused, "refused"]
      : swapped.state === "stranded"
        ? [TAKE_OVER_SAY.stranded(target.words), "failed"]
        : swapped.state !== "done"
          ? [TAKE_OVER_SAY.swapFailed, "failed"]
          : null;
  if (notDone !== null) {
    const status = stop(...notDone);
    return heard ? p.hold.code : status;
  }
  if (heard) return signalled();
  if (swapped.old === "trashed") say(TAKE_OVER_SAY.trashed(target.words));
  else if (swapped.old === "left") say(TAKE_OVER_SAY.hidden(target.words));

  // Every other copy goes to the Trash, but the copy now in place and the copy in use, when it is in one of the two Applications
  // folders (it is kept until the finish has ended well). Both are told by device and inode, never by name, so that neither goes
  // however a listing spelt it, and a copy that cannot be looked at, or is gone, stays.
  const named = inUse !== null && placeOf(p, inUse, lstat) !== undefined ? inUse : null;
  for (const copy of copies) {
    if (oneFolder(copy.path, target.path, lstat) !== false) continue;
    if (named !== null && oneFolder(copy.path, named, lstat) === true) continue;
    say(trashedOr(trash(copy.path, { home }), copy.place));
  }

  if (p.early) {
    if (kind.kind === "installed" || kind.kind === "takeover") say(earlyWritten(home) ? TAKE_OVER_SAY.early : TAKE_OVER_SAY.earlyNot);
    else if (kind.kind === "fresh") say(TAKE_OVER_SAY.earlyLater);
  }

  const { version, build } = p.build;
  if (await signalHeard(p)) return signalled();
  if (kind.kind === "installed") {
    releaseRunLock({ home, pid: holder });
    say(TAKE_OVER_SAY.finishing);
    const got = await finishMarked(p, target.path, mark);
    // The finish's engine was let run to its end. A signal that came meanwhile starts no next step.
    if (p.hold.code !== null) return signalled();
    const updated = got?.outcome === "updated";
    // The copy in use, once the finish has ended well: when it is not the copy now in place, and is still a folder of Studio's.
    if (updated && named !== null && oneFolder(named, target.path, lstat) === false && whatIsAt(named) === "folder" && idOf(p.readInfo, named) === BUNDLE_ID) {
      say(trashedOr(trash(named, { home }), placeOf(p, named, lstat)));
    }
    endUpdating({ home, kick });
    return updated ? swapEnded(p, TAKE_OVER_SAY.installed(version, build), "installed") : swapEnded(p, TAKE_OVER_SAY.unfinished(version, build, target.words), "unfinished");
  }
  releaseRunLock({ home, pid: holder });
  endUpdating({ home, kick });
  let opened = false;
  try {
    opened = p.open(target.path) === true;
  } catch {
    opened = false;
  }
  return swapEnded(p, opened ? TAKE_OVER_SAY.window(version, build, target.words) : TAKE_OVER_SAY.windowShut(version, build, target.words), "window");
}

/**
 * The take-over's command, `argv` its words, as a promise of its status: 0 for may or begin, whatever it came to, and for a swap
 * whose END was written; 1 for a swap whose END could not be written; and 2, with the usage line through `sayError` and nothing
 * done, for any other words. Each phase prints one line through `say`, the only line on stdout, for the Swift half:
 * {"next":"begin"}, {"next":"end"} or {"next":"swap","until":<ms>}. `deps`: `home`; `checkout`, the running copy's Studio folder;
 * `build`, buildOf's for it; `applications`, the system's Applications folder; `uid`; `now()`; `sleep(ms)`, a promise; `run`,
 * which answers plutil, codesign, launchctl and /usr/bin/trash as spawnSync does; `readInfo`, plutil through `run` unless given;
 * `idle()`, idleWhy's line; `alive(pid)`, the one-run lock's life check; `writable(dir)`; `kick()`, which asks the import's job to
 * look; for the swap, `copy(from, to)`, true once the whole copy is at `to`, `finish({ app, onEvent })`, a promise of finishWith's
 * answer, `onEvent` hearing each event the engine prints, and `open(path)`, true once the copy at `path` was opened; and `say` and
 * `sayError`. A test may give `fs`, the swap's file calls (take-over-swap.js's), `lstat`, `list`, the look at an Applications
 * folder, and `every(ms, f)`, which calls `f` every `ms` until the function it gives is called: node's own unless given. `hold` is
 * holdSignals' answer, which the program's own start gives; without it no signal is ever heard. A phase a signal ends at once does not
 * settle, and one that hears it later gives 128 and the signal's number.
 */
export async function takeOverMain(argv, deps) {
  const words = wordsOf(argv);
  if (!words) {
    deps.sayError(USAGE);
    return 2;
  }
  const p = {
    ...deps,
    holder: words.holder,
    quit: words.quit,
    until: words.until,
    early: words.early,
    readInfo: deps.readInfo ?? ((app) => infoOf(app, { run: deps.run })),
    every: deps.every ?? repeatEvery,
    hold: deps.hold ?? { code: null, atOnce: null },
    file: resultFile(deps.home),
    ownApp: resolve(deps.checkout, "..", "..", "..")
  };
  if (words.phase === "may") return may(p);
  if (words.phase === "begin") return begin(p);
  return swap(p);
}

if (isMain(import.meta.url)) {
  if (process.env.BRIMM_VIDEO_HOME !== undefined) {
    process.stderr.write(`${OWN_HOME_ONLY}\n`);
    process.exitCode = 2;
  } else {
    const home = studioHome();
    const uid = process.getuid();
    process.exitCode = await takeOverMain(process.argv.slice(2), {
      hold: holdSignals(),
      home,
      checkout: OWN_CHECKOUT,
      build: buildOf(OWN_CHECKOUT),
      applications: "/Applications",
      uid,
      now: Date.now,
      sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
      run: spawnSync,
      idle: () => idleWhy({ home }),
      alive: holderAlive,
      writable: (dir) => {
        try {
          accessSync(dir, constants.W_OK);
          return true;
        } catch {
          return false;
        }
      },
      // busy.js's kickstart of the import's job (its isMain block), which busy.js does not export, as upkeep.js makes it: it may hold
      // this command KICK_TIMEOUT_MS at most, and how it ends is not minded.
      kick: () => spawnSync("/bin/launchctl", ["kickstart", `gui/${uid}/${AGENT_LABEL}`], { stdio: "ignore", timeout: KICK_TIMEOUT_MS }),
      // Apple's own copy (dittoCopy), which says in the job's log when it ran past its limit.
      copy: (from, to) => dittoCopy(from, to),
      // The finish, with the copy now in Applications: its own node and engine, and no --from-upkeep, since upkeep is not running, so
      // that the installer reloads both jobs.
      finish: ({ app, onEvent }) => finishAt(app, { env: process.env, onEvent }),
      open: (path) => spawnSync("/usr/bin/open", [path], { stdio: "ignore", timeout: 30000 }).status === 0,
      say: (line) => process.stdout.write(`${line}\n`),
      sayError: (line) => process.stderr.write(`${line}\n`)
    });
  }
}

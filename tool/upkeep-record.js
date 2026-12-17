// Upkeep's record and its note, in Studio's support folder beside settings.json (design 5 and 6). The record, upkeep.json, keeps what
// upkeep's last finish and last update came to: how many times a finish of one build failed, the code an update ended with, and when
// upkeep's updater last ended with nothing installed (looked); what Reel Kit's quiet chore last came to (reelKit), which
// `reelkit status` reads; and the newer build upkeep's last look found (ready), which the library window offers to restart for while it
// is open (library window design 5.6). It holds no highest build: highest-build.json does that. The note, upkeep-note.json, says which build
// began an update that is under way. It is written when the update begins and once more at the hand-over, and its file's time is the
// time of that write; the Swift half also sets that time, with nothing written, when the updater says it is installing now. A fresh
// note means the bundle is about to be swapped, so the window stays shut and upkeep waits. Both files are written to a temp name
// beside them and renamed into place, as writeSetUp does. This file imports only node's own modules and settings.js, so that
// health.js can import it without a cycle.
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { devMarked, settingsFile } from "./settings.js";

/** The record: upkeep.json, in the folder settings.json is in. */
export const upkeepFile = (home) => join(dirname(settingsFile(home)), "upkeep.json");

/** The note of an update under way: upkeep-note.json, beside the record. */
export const upkeepNoteFile = (home) => join(dirname(settingsFile(home)), "upkeep-note.json");

/** How long the note is fresh after it was written: five minutes. */
export const UPKEEP_NOTE_FRESH_MS = 300000;

/** The longest age of upkeep's own ask of the feed: three hours. */
export const UPKEEP_LOOK_MS = 10800000;

/** How many times a finish of one build may fail before it is held. */
export const FINISH_TRIES = 3;

/** How long a held finish waits before it is tried again, if the build has not changed: a day. */
export const FINISH_HELD_MS = 86400000;

/** The codes `ended --code` takes: how the Swift half's update ended. */
export const ENDED_CODES = ["none", "needs-person", "download", "timeout", "busy", "window"];

/** The codes of ENDED_CODES whose outcome is recorded; `busy` and `window` record nothing. */
export const RECORDED = ["none", "needs-person", "download", "timeout"];

/** The states Reel Kit's quiet set-up answers (reel-kit-install.js quietStep), which its record keeps. Named here, since this file
    imports only node's own modules and settings.js. */
const REEL_KIT_STATES = ["fresh", "done", "skipped", "waiting", "failed", "stale"];

/** The reasons the chore's answer carries (upkeep.js reelKitChore, reel-kit-install.js quietStep), each a fixed word, which its record
    keeps and upkeep's log names: "room" (it waits for more free room), "slice" (a part was cut by its time and goes on), "stopped"
    (stopped from outside), "busy" and "updating" (skipped: Reel Kit in use, or the app being updated), "noKit" (no zip in BRIMM Video:
    the switch is off), "notYet" (Dropbox has not brought the zip down whole), "refused" (a zip, or a kit, that will not do), "failing"
    (a part failed), and "" for an answer that needs none (fresh, done, stale). */
export const REEL_KIT_REASONS = ["", "room", "slice", "stopped", "busy", "updating", "noKit", "notYet", "refused", "failing"];

/** How many of Reel Kit's failed tries in a row on one build hold its chore for a day (upkeep.js reelKitDue), and after which
    `reelkit status` says it couldn't be set up by itself. Here, so that reel-kit-commands.js reads it without loading upkeep.js. */
export const REEL_KIT_TRIES = 3;

/** The record when there is none, or it will not do. */
const empty = () => ({ version: 1, finish: null, outcome: null, looked: null, reelKit: null, ready: null });

/** Whether `value` is an object that is not an array. */
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Whether `value` is a whole build number above 0. */
const isBuild = (value) => Number.isSafeInteger(value) && value > 0;

/** Whether `value` is a time as toISOString writes it. */
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value)) && new Date(Date.parse(value)).toISOString() === value;

/** The record's finish as it was written, or null when it will not do. */
function finishOf(finish) {
  if (!isObject(finish)) return null;
  const { build, failures, unrecorded, at } = finish;
  return isBuild(build) && Number.isSafeInteger(failures) && failures >= 0 && typeof unrecorded === "boolean" && isTime(at) ? { build, failures, unrecorded, at } : null;
}

/** The record's outcome as it was written, or null when it will not do. */
function outcomeOf(outcome) {
  if (!isObject(outcome)) return null;
  const { code, build, at } = outcome;
  return typeof code === "string" && /^[a-z][a-z-]{0,39}$/.test(code) && isBuild(build) && isTime(at) ? { code, build, at } : null;
}

/** The record's looked as it was written, or null when it will not do. */
const lookedOf = (looked) => (isObject(looked) && isTime(looked.at) ? { at: looked.at } : null);

/** Whether `value` is a whole number, 0 or above. */
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

/** Whether `value` is a credit line Reel Kit's record keeps: text of one line, 500 characters at most, with no control character. */
export const isCreditLine = (value) => typeof value === "string" && value.length <= 500 && !/[\u0000-\u001f\u007f]/.test(value);

/** What Reel Kit's quiet chore last came to (upkeep.js afterReelKit), as it was written, or null when it will not do: `stage` the id
    of the stage it was at ("" for none), `state` one of quietStep's, `reason` one of REEL_KIT_REASONS, `done` of `total` stages here,
    `failures` the failed tries in a row on that build, `at` when, `build` the build that ran it, `wholeAt` when it last found Reel
    Kit whole (null for not since a part went missing), and `credit` Reel Kit's credit line from the last of its own checks that ended
    READY ("" for none yet), which `reelkit status` says once. One written before the record kept a reason, wholeAt or a credit line
    reads as "", null and "". */
function reelKitOf(reelKit) {
  if (!isObject(reelKit)) return null;
  const { stage, state, reason = "", done, total, failures, at, build, wholeAt = null, credit = "" } = reelKit;
  const fits = typeof stage === "string" && /^[a-z]{0,20}$/.test(stage) && REEL_KIT_STATES.includes(state) && REEL_KIT_REASONS.includes(reason) && isCount(done) && isCount(total) && done <= total && isCount(failures) && isTime(at) && isBuild(build) && (wholeAt === null || isTime(wholeAt)) && isCreditLine(credit);
  return fits ? { stage, state, reason, done, total, failures, at, build, wholeAt, credit } : null;
}

/** The record's note of a waiting build (upkeep.js notes it when a look answers newer, and clears it), as it was written, or null when
    it will not do: `build` the newer build the look found, and `at` when it was first noted. */
const readyOf = (ready) => (isObject(ready) && isBuild(ready.build) && isTime(ready.at) ? { build: ready.build, at: ready.at } : null);

/** The record: { version: 1, finish, outcome, looked, reelKit, ready }, the empty one (each of the five null) when there is none, it
    cannot be read, or it is not an object of version 1. A field that will not do, or is not there, reads as null. Never throws. */
export function readUpkeep(home) {
  try {
    const record = JSON.parse(readFileSync(upkeepFile(home), "utf8"));
    if (!isObject(record) || record.version !== 1) return empty();
    return { version: 1, finish: finishOf(record.finish), outcome: outcomeOf(record.outcome), looked: lookedOf(record.looked), reelKit: reelKitOf(record.reelKit), ready: readyOf(record.ready) };
  } catch (e) {
    return empty();
  }
}

/** Writes `text` to `file`: to a temp file beside it, then renamed into place. The support folder is made when it is not there. False
    when it could not be written. Never throws. */
function writeWhole(file, text) {
  let temp = "";
  try {
    mkdirSync(dirname(file), { recursive: true });
    temp = join(dirname(file), `.${basename(file)}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);
    writeFileSync(temp, text);
    renameSync(temp, file);
    return true;
  } catch (e) {
    try {
      if (temp) rmSync(temp, { force: true });
    } catch (e2) {
      // A temp file that cannot be taken away is left.
    }
    return false;
  }
}

/** Writes the record, on one line ended by a line feed. It stays version 1: a write that spreads what readUpkeep gave keeps each field
    it does not change, Reel Kit's and the waiting build's among them. False when it could not be written. Never throws. */
export function writeUpkeep(home, record) {
  try {
    const { finish = null, outcome = null, looked = null, reelKit = null, ready = null } = record ?? {};
    return writeWhole(upkeepFile(home), `${JSON.stringify({ version: 1, finish, outcome, looked, reelKit, ready })}\n`);
  } catch (e) {
    return false;
  }
}

/** Writes the note of an update that `build` (a build number) began: its whole text is {"version":1,"build":<n>} and a line feed, and
    its file's time is now. False when it could not be written. Never throws. */
export function writeNote(home, build) {
  try {
    return writeWhole(upkeepNoteFile(home), `${JSON.stringify({ version: 1, build })}\n`);
  } catch (e) {
    return false;
  }
}

/** The note: null when there is none (or it cannot be looked at, or is not a file), else { build, age }, `build` the number it holds
    or null when its text will not do, and `age` how long before `now` its file was last written. A folder at the note's name, which
    only damage leaves and removeNote cannot take away, is no note. Never throws. */
export function readNote(home, now) {
  try {
    const file = upkeepNoteFile(home);
    const stat = statSync(file);
    if (!stat.isFile()) return null;
    const at = stat.mtimeMs;
    let build = null;
    try {
      const note = JSON.parse(readFileSync(file, "utf8"));
      if (isObject(note) && note.version === 1 && isBuild(note.build)) build = note.build;
    } catch (e) {
      // A note whose text will not do still has its time.
    }
    return { build, age: now - at };
  } catch (e) {
    return null;
  }
}

/** Takes the note away. Never throws: a note that is not there is no fault. */
export function removeNote(home) {
  try {
    rmSync(upkeepNoteFile(home), { force: true });
  } catch (e) {
    // A note that cannot be taken away grows old, and an old note keeps nothing shut.
  }
}

/** The code the `update` check fails with for upkeep's last update of `build` (what buildOf gives): the outcome's code when the outcome
    is of this build and is not "ok", else "". An older build's outcome is passed over, and so is one a finish wrote: the record's
    finish is of the same build and has the same time, since afterFinish writes both from one time. The update check reaches this only
    once the Mac is finished and its last run ended well, so a finish's own failure has by then been made good, by upkeep's next try,
    the window or a Repair; while the finish is still to be done, the check says unfinished first. What the updater recorded after it
    (`ended`, or not-installed) has a time of its own, and is said. */
export function updateFault(record, build) {
  const outcome = record?.outcome;
  if (!outcome || outcome.build !== build?.build || outcome.code === "ok") return "";
  const finish = record.finish;
  if (finish && finish.build === outcome.build && finish.at === outcome.at) return "";
  return outcome.code;
}

/** Whether a restart would update this Mac (the library window's "Restart to update", design 5.6): upkeep's record notes a waiting build
    newer than `build`, the one this Mac runs (what buildOf gives). Never on a Mac whose `settings` mark it dev, nor on one that runs
    from a git checkout (the Mac Studio) or cannot read its build file, which upkeep never updates. Never throws. */
export function updateReady(home, build, settings) {
  if (devMarked(settings) || build?.mode !== "installed" || build.broken || !isBuild(build.build)) return false;
  const ready = readUpkeep(home).ready;
  return ready !== null && ready.build > build.build;
}

// A Reel Kit project in an episode (spec 2026-11-23 Reel Kit in Studio; plan Task 9, Decisions 2, 3, 9 and 11).
//
// A Reel Kit edit is of one part of an episode, its main video or one of its Reels, in one of Reel Kit's three modes, which she picks
// and Studio never guesses. Its project is a folder of the episode's own in BRIMM Video Work, beside its HyperFrames projects, named as
// they are (project.js projectName) with ` Reel Kit v<n>` after it: never in Dropbox, never in a drop folder. Reel Kit wants every
// project at REEL_KIT_HOME/projects/<slug>, so that is a symbolic link to the folder (Decision 2), and Reel Kit's new.py makes its
// folders through it. Its source is a copy of 4K of the part, made by the working copy's own code (workcopy.js makeWorkCopy) and
// moved into the project as source/clip.mp4 (Decision 3), so nothing in the working copy folder can take it from an edit: a Reel's is
// cut to its own times, so Reel Kit's KEEP works inside them.
//
// What is here:
//   - MODES, modeOf: Reel Kit's three modes, and the words she may say for each;
//   - startWhy: why an edit of a part may not start, in her words, or "": a video not answered, a session (any, Decision 9), a part of a
//     planned video, no mode, the main video of a wide recording, a part with a HyperFrames project, a part whose edit is queued or at
//     work. A part with an earlier edit gets the next version in a folder of its own (Decision 11);
//   - modeLeans: which mode the kind of video leans to, said and never chosen;
//   - entryOf: the record's entry for an edit, in the shape of a HyperFrames project's (app.js, app-reel.js), with `maker: "reel-kit"`.
//     Reel Kit's own progress is in the project's studio.json, never in the record;
//   - projectFolderOf, slugOf, linkProject, versionFor: the project's places and names;
//   - stateFile, readState, writeState (and readStateHere, writeStateHere, inside a pin): studio.json, Studio's own, written whole and
//     read the safe way, in the project's folder itself (reel-kit-state.js pinned);
//   - scaffold: the project made, as a step of the queued job;
//   - compositionFingerprint: what the edit is as Reel Kit built it (Decision 6), recorded when finalize ends ready and after each
//     render, so that a render refuses an edit changed in HyperFrames since (reel-kit-render.js renderWhy; plan Task 14);
//   - projectDirOf: where a project's exports are recorded, public/ for a Reel Kit edit (Decision 7);
//   - changedInApp: whether the composition is no longer what finalize recorded, so that `reelkit revise` refuses it (plan Task 17);
//   - REEL_KIT_LINE, reelKitNotes, appWhy: an edit opened in the HyperFrames app (plan Task 17, `reelkit app`): the notes for the app's
//     agent in its public/, and why an episode's edit may not be opened there (any record the gate holds, any session).
//
// What she reads holds no path, no flag and no name of a command.
import { deletedRecordingWhy } from "./deleted-note.js";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { KEPT, copyOf, fromOf, plainName, projectDirOf } from "./app.js";
import { isPart, isPlannedRecord, kindOf, localStamp, shownName } from "./episode.js";
import { mayGoIn } from "./footage.js";
import { HELD, NOT_FOR_SESSION, gateFor, gated } from "./gate.js";
import { UPRIGHT_RULE, projectName, sharedRules } from "./project.js";
import { isSessionRecord } from "./library.js";
import { kitDir, reelKitEnv, reelKitHome, venvPython } from "./reel-kit.js";
import { compositionFingerprint, pinned, readCapped, readState, readStateHere, stateFile } from "./reel-kit-state.js";
import { reelKitReady, runCaptured } from "./reel-kit-install.js";
import { syncPack } from "./reel-kit-style.js";
import { episodeWork } from "./settings.js";
import { findPrograms } from "./unedited.js";
import { recordingAt, recordingStat } from "./where.js";
import { processStart, queuedOf, statusOf } from "./reel-kit-worker.js";
import { spellableName, unspellable } from "./reel-kit-worker-tools.js";
import { isRunning } from "./run.js";
import { makeWorkCopy } from "./workcopy.js";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// --- The mode ---

/** Reel Kit's three modes, as its new.py takes them. */
export const MODES = Object.freeze(["hifi", "lofi", "showcase"]);
/** The words she may say for each mode: Reel Kit's own synonyms. */
const MODE_WORDS = Object.freeze({
  hifi: ["hifi", "hi-fi", "high", "produced"],
  lofi: ["lofi", "lo-fi", "low", "selfie"],
  showcase: ["showcase", "show-off", "show off", "flex"]
});

/** The mode a word she said names, in any case and with any spaces around it: "hifi", "lofi" or "showcase", or null for any other. */
export function modeOf(word) {
  if (typeof word !== "string") return null;
  const said = word.trim().toLowerCase().replace(/\s+/g, " ");
  return MODES.find((mode) => MODE_WORDS[mode].includes(said)) ?? null;
}

/** What is asked when no mode was given: Reel Kit's rule is that the creator picks it, never a guess. */
export const MODE_ASK = "Hi-fi, lo-fi or showcase?";
/** Reel Kit makes an upright video: a wide recording's main video is not one. */
export const WIDE_MAIN = "Reel Kit makes upright videos only: choose a Reel of it.";
/** A finished video's main video is edited already: `finish` takes its Reels alone, never an edit of it. */
export const FINISHED_MAIN = "It is a finished video, so its main video isn't edited again: a Reel Kit edit can be made of one of its Reels.";

/** Whether the import saw the recording upright (answer.seen, kinds.js seenLine): true for "upright", false for "wide", and null when the
    record does not say. */
export function seenUpright(record) {
  const seen = isObject(record.answer) && typeof record.answer.seen === "string" ? record.answer.seen : "";
  return seen.startsWith("upright") ? true : seen.startsWith("wide") ? false : null;
}

/** Which mode the kind of video leans to, said to her and never chosen for her: "lofi" for a clip from a phone (a short video the import
    saw upright, or one that came from an iPhone), "hifi" for a raw sit-down take, and "" for any other. */
export function modeLeans(record) {
  if (!isObject(record)) return "";
  const kind = kindOf(record);
  const phone = isObject(record.answer) && record.answer.came === "phone";
  if (kind === "short video" && (phone || seenUpright(record) === true)) return "lofi";
  return kind === "raw" ? "hifi" : "";
}

// --- The part ---

/** The part a record's key names, as project.js projectName takes it: "main", or { reel: n } for "reel <n>"; null for any other. */
function partOf(key) {
  if (key === "main") return "main";
  const reel = /^reel ([1-9]\d*)$/.exec(String(key));
  return reel ? { reel: Number(reel[1]) } : null;
}
/** A part as a sentence starts with it. */
const saidOf = (part) => (part === "main" ? "The main video" : `Reel ${part.reel}`);
const noSuchReel = (n, numbers) => `There is no Reel ${n}. The Reels are ${numbers.join(", ") || "none"}.`;
/** The Reel the record lists by its number, or undefined. */
const reelOf = (record, n) => (Array.isArray(record.reels) ? record.reels : []).find((r) => isObject(r) && r.n === n);

/** Who made a project in the record's list: Reel Kit's say so. */
export const MAKER = "reel-kit";
const isReelKit = (p) => isObject(p) && p.maker === MAKER;
const projectsOf = (record) => (isObject(record.app) && Array.isArray(record.app.projects) ? record.app.projects : []);

/** The record's entry for a Reel Kit edit, in the shape of a HyperFrames project's (app.js and app-reel.js madeEntry), so that exports.js
    and `finish` take it as they take theirs: never opened, not handed over, state "made", and `maker` "reel-kit" with its mode and
    version. `from` (what the recording was, app.js fromOf) and `workingCopy` (what the copy of 4K is, app.js copyOf) go in after it when
    given, as the record's check of a project needs them (episode.js isAppProject). */
export function entryOf({ key, name, mode, version, at, machine, fromSuggestion = null, from, workingCopy }) {
  return {
    key, name, maker: MAKER, mode, version, madeAt: at, on: machine, opened: [], handover: false, state: "made", fromSuggestion,
    ...(from ? { from } : {}), ...(workingCopy ? { workingCopy } : {})
  };
}

/** The version the next Reel Kit edit of the part `key` is: one after the newest the record lists, and after any of `onDisk` (the
    versions whose folders are on this Mac, as a run that was stopped before the record was written leaves one). 1 for the first. */
export function versionFor(record, key, onDisk = []) {
  const listed = projectsOf(record).filter((p) => isReelKit(p) && p.key === key).map((p) => p.version);
  const all = [...listed, ...onDisk].filter((v) => Number.isInteger(v) && v >= 1);
  return all.length ? Math.max(...all) + 1 : 1;
}

// --- Places and names ---

/** The folder of a project of the episode in `folder` on this Mac: `name` in the episode's own folder in BRIMM Video Work. Throws for a
    folder or a name that is not one folder's name, so that no path leaves it. */
export function projectFolderOf(home, folder, name) {
  if (!plainName(folder)) throw new Error(`An episode's folder is one folder's name, and ${JSON.stringify(folder)} is not one.`);
  if (!plainName(name)) throw new Error(`A project's folder is one folder's name, and ${JSON.stringify(name)} is not one.`);
  return join(episodeWork(home, folder), name);
}

/** What a slug looks like: the episode id's last six, the part, the version. */
const SLUG = /^[0-9a-z]{6}-(?:main|reel-[1-9]\d*)-v[1-9]\d*$/;

/** The slug of a Reel Kit edit, its name in REEL_KIT_HOME/projects (Decision 2): `<episode id's last 6>-<main|reel-n>-v<n>`, as
    "3fa9c1-reel-2-v1". Throws for a key, an id or a version that cannot make one. */
export function slugOf(record, key, version) {
  const part = partOf(key);
  if (!part) throw new Error(`slugOf: ${JSON.stringify(key)} is not "main" or "reel <n>"`);
  if (!Number.isInteger(version) || version < 1) throw new Error(`slugOf: ${JSON.stringify(version)} is not a version from 1`);
  const slug = `${String(record?.id ?? "").slice(-6)}-${part === "main" ? "main" : `reel-${part.reel}`}-v${version}`;
  if (!SLUG.test(slug)) throw new Error(`slugOf: the episode's id ${JSON.stringify(record?.id)} makes no slug`);
  return slug;
}

/** What she reads when Reel Kit's place for an edit holds something Studio did not put there. */
const PLACE_TAKEN = "Reel Kit's place for this edit on this Mac holds something else, so nothing was changed: ask Jason.";

/** Make REEL_KIT_HOME/projects/<slug> a symbolic link to the project folder `dir` (Decision 2): "" when it is made, or is that link
    already; the one line she reads when anything else is there (a folder, a file, a link to elsewhere), which is left as it is, or when
    `projects` itself is not a folder of its own (a file, or a link, dangling or not). Throws for a slug slugOf could not make, or a `dir` that is not a whole path. */
export function linkProject(home, slug, dir) {
  if (typeof slug !== "string" || !SLUG.test(slug)) throw new Error(`linkProject: ${JSON.stringify(slug)} is not a slug`);
  if (typeof dir !== "string" || !isAbsolute(dir)) throw new Error("linkProject: the project's folder must be a whole path");
  const projects = join(reelKitHome(home), "projects");
  let kind;
  try {
    kind = lstatSync(projects);
  } catch (e) {
    if (e.code !== "ENOENT") return PLACE_TAKEN;
    try {
      mkdirSync(projects, { recursive: true });
      kind = lstatSync(projects);
    } catch {
      return PLACE_TAKEN;
    }
  }
  if (kind.isSymbolicLink() || !kind.isDirectory()) return PLACE_TAKEN;
  const at = join(projects, slug);
  let there;
  try {
    there = lstatSync(at);
  } catch (e) {
    if (e.code !== "ENOENT") return PLACE_TAKEN;
    symlinkSync(dir, at);
    return "";
  }
  return there.isSymbolicLink() && readlinkSync(at) === dir ? "" : PLACE_TAKEN;
}

// --- studio.json ---

/** Write the studio.json of the project the process is pinned in (reel-kit-state.js pinned) whole: into a file of its own beside it,
    then renamed over it, so that it is never read half written. Both by the folder's own names, never by a path. Throws when it
    cannot be written, and leaves no file of its own behind. */
export function writeStateHere(state) {
  if (!isObject(state)) throw new Error("writeState: the state is an object");
  // A name no one can know beforehand: a worker that planted folders under the names a write would use (they were once made of the
  // runner's pid and the time) could otherwise make every write throw, the last mark of its own job among them.
  const temporary = `.studio.json.${randomUUID()}`;
  try {
    writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx" });
    renameSync(temporary, "studio.json");
  } catch (e) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      // What is at that name is not this write's (a folder, say): the write's own error is the one to say.
    }
    throw e;
  }
}

/** Write the project `dir`'s studio.json whole, in the folder itself (reel-kit-state.js pinned): never through a link at `dir`, and
    never anywhere else when its path is pointed elsewhere while it is written. Throws the pin's error (UNPINNED, ENOENT) for a
    folder it does not go into. */
export function writeState(dir, state) {
  if (!isObject(state)) throw new Error("writeState: the state is an object");
  pinned(dir, () => writeStateHere(state));
}

/** The folder of the project the record's `entry` names, where its exports are recorded (app.js projectDirOf, Decision 7). */
export { projectDirOf };
/** studio.json and the composition's fingerprint, kept in reel-kit-state.js so that exports.js reads them with no import cycle. */
export { compositionFingerprint, pinned, readCapped, readState, readStateHere, stateFile };

/** How the composition in the project `dir` stands against the one recorded in its studio.json `state` (`fingerprint`, when finalize
    ended ready): "changed" when it is no longer that one (changed in HyperFrames since), "odd" when no fingerprint can be made of it
    (a link, or anything neither a file nor a folder), and "" when it is still that one. Only an edit finalize left `ready`, or
    `rendered` since, is judged: the fingerprint is that one's, and a revise started from it changes the composition itself on the way
    to its next storyboard, keeping the old fingerprint until its next finalize. An edit with no fingerprint recorded (not built yet)
    gives "" too. `reelkit revise` refuses "changed" and "odd" in the render's own lines (reel-kit-render.js RENDER_SAY.changed and
    RENDER_SAY.odd), as renderWhy refuses its render (plan Task 17). */
export function changedInApp(dir, state) {
  if (!isObject(state) || (state.state !== "ready" && state.state !== "rendered")) return "";
  if (typeof state.fingerprint !== "string" || !/^sha256-[0-9a-f]{64}$/.test(state.fingerprint)) return "";
  try {
    return compositionFingerprint(dir) === state.fingerprint ? "" : "changed";
  } catch {
    return "odd";
  }
}

// --- In the HyperFrames app (plan Task 17) ---

/** The line a Reel Kit edit's notes for the app's agent add to BRIMM's rules (spec section 7), word for word. */
export const REEL_KIT_LINE = "This project was made by Reel Kit: leave its timeline and its fx/ and cards/ folders as they are unless Sallie asks.";
/** Each mode as the notes name it. */
const MODE_NAMED = Object.freeze({ hifi: "hi-fi", lofi: "lo-fi", showcase: "showcase" });

/** The notes for the HyperFrames app's agent in a Reel Kit edit's public/, the text of both its CLAUDE.md and its AGENTS.md: BRIMM's rules
    as Studio's own projects have them (project.js sharedRules, word for word, but what names a file only Studio's own projects hold),
    with REEL_KIT_LINE among them and the rule for an upright 1080 by 1920 frame (project.js UPRIGHT_RULE, spec 2026-12-14 caption placement:
    Reel Kit's canvas is 1080 by 1920, and without it the app's agent would follow HyperFrames' own portrait captions), then what the project is: the edit of its part (`key`), in its `mode`, its `version`, and its `name`,
    which HyperFrames names an export after. The brand rule names the typefaces of the design built into Studio, never the design file's:
    the edit's look is Sallie's own Reel Kit style (project.js sharedRules says why). */
export function reelKitNotes({ key, name, mode, version }) {
  const part = partOf(key);
  if (!part) throw new Error(`reelKitNotes: ${JSON.stringify(key)} is not "main" or "reel <n>"`);
  return `${[
    sharedRules([`- **Reel Kit.** ${REEL_KIT_LINE}`, UPRIGHT_RULE]),
    "",
    "# This project",
    "",
    `- **What it is:** a Reel Kit edit of ${part === "main" ? "the main video" : `Reel ${part.reel}`} of an episode of The BRIMM, in Reel Kit's ${MODE_NAMED[mode] ?? "own"} mode${Number.isInteger(version) ? `, version ${version}` : ""}.`,
    `- **Its name:** ${name}. HyperFrames names an export after it.`
  ].join("\n")}\n`;
}

/** Why an edit of the episode with `record` may not be opened in the HyperFrames app, in her words, or "" (plan Task 17, Decision 9), as
    startWhy refuses a start: a part of a planned video, a video held as a session (`held`, which must be given, true or false), any
    record the gate holds (gate.js gated) and a planned video, in the gate's words, and any session, cleared or not, by its kind or its mark
    (library.js isSessionRecord: a cleared one is written of the kind the video really is). A session never
    reaches the app: the app transcribes every video it opens in the cloud. What the edit itself is (built, on this Mac) is the
    command's to say. */
export function appWhy({ record, held }) {
  if (typeof held !== "boolean") throw new Error("appWhy: `held` must be said, true or false, so that a video held as a session is never let through by its absence");
  if (!isObject(record)) return "That video can't be read: ask Jason.";
  if (isPart(record)) return PART_FOOTAGE;
  if (held) return HELD;
  if (gated(record) || isPlannedRecord(record)) return gateFor(APP_GATE_COMMAND, record) || NOT_FOR_SESSION;
  if (isSessionRecord(record)) return NOT_FOR_SESSION;
  return "";
}

// --- Whether an edit may start ---

/** The gate's words for a record it holds: a command named in none of its lists is refused for every record it gates (gate.js gateFor). */
const GATE_COMMAND = "reelkit start";
const APP_GATE_COMMAND = "reelkit app";
const PART_FOOTAGE = "This is footage for a planned video: Reel Kit edits the video it goes into, not its footage.";
const CLIENT_WAITS = "This footage shows a client, and waits for their agreement: it goes into no edit until then.";
const busy = (part) => `${saidOf(part)} has a Reel Kit edit waiting or being made already.`;
const inHyperFrames = (part) => `${saidOf(part)} has a HyperFrames project already, so it is edited there.`;

/** Whether the project of a Reel Kit entry is queued or at work, as the worker's statusOf reads its studio.json: a job whose run (or whose
    `claude`) is no longer running reads stopped there, never busy, so a queued job that died blocks nothing (`alive` and `startOf`, given
    a pid). An entry whose folder cannot be named (no episode folder given, or a name that is not one folder's) counts as at work, as a
    gate errs toward refusing. */
function atWork(home, folder, entry, alive, startOf) {
  let dir;
  try {
    dir = projectFolderOf(home, folder, entry.name);
  } catch {
    return true;
  }
  const status = statusOf(dir, alive, startOf);
  return status !== null && (status.state === "queued" || status.state === "working");
}

/** Why a Reel Kit edit of the part `key` ("main" or "reel <n>") of the episode with `record` may not start, in her words, or "" when it
    may. In this order:
    - a part of a planned video (footage.js): one that shows a client, until her plan (`planned`) holds their agreement (mayGoIn), and any
      part, since Reel Kit edits the video it goes into;
    - a video held as a session (`held`, which must be given, true or false: one of its other versions is a session not cleared), in the
      gate's words (HELD);
    - any record the gate holds (gate.js gated: not answered, left alone, a session not cleared) and a planned video, in the gate's words;
    - any session, cleared or not (Decision 9): session clips are not built yet;
    - a Reel the record does not list;
    - no mode, or one that is not Reel Kit's (MODE_ASK): she picks it;
    - the main video of a finished video (FINISHED_MAIN: finish takes its Reels alone), and of a recording the import did not see upright (WIDE_MAIN): Reel Kit makes upright videos only, and a Reel of a wide
      one is cropped upright;
    - a title Reel Kit's new.py can't take (titleWhy): a Reel's is its title in the record, the main video's is `title`, as scaffold is
      given it, so that it is refused before anything is queued;
    - a part with a HyperFrames project in use (not KEPT for an earlier kind);
    - a part with a Reel Kit edit queued or at work: one in the queue record whose project is not made yet (the worker's queuedFor, by the
      record's id and the key), or one whose studio.json says so (statusOf, in the episode's folder `folder` under `home`); `alive` says
      whether a pid runs (isRunning by default) and `startOf` when it started (the worker's processStart by default). A job whose run
      died is none, and so is the queue entry `queued` names (its id), the queued job's own, when it asks again inside the Mac's lock. An
      earlier edit that waits for her or is done is no refusal: the next is a new version (versionFor). */
export function startWhy({ record, key, mode, title, home, folder, held, planned = null, alive = isRunning, startOf = processStart, queued = null }) {
  if (typeof held !== "boolean") throw new Error("startWhy: `held` must be said, true or false, so that a video held as a session is never let through by its absence");
  if (!isObject(record)) return "That video can't be read: ask Jason.";
  if (isPart(record)) return mayGoIn({ record }, planned) ? PART_FOOTAGE : CLIENT_WAITS;
  if (held) return HELD;
  if (gated(record) || isPlannedRecord(record)) return gateFor(GATE_COMMAND, record) || NOT_FOR_SESSION;
  if (isSessionRecord(record)) return NOT_FOR_SESSION;
  const part = partOf(key);
  if (!part) throw new Error(`startWhy: ${JSON.stringify(key)} is not "main" or "reel <n>"`);
  if (part !== "main" && !reelOf(record, part.reel)) return noSuchReel(part.reel, (Array.isArray(record.reels) ? record.reels : []).map((r) => r.n));
  if (!MODES.includes(mode)) return MODE_ASK;
  if (part === "main" && kindOf(record) === "finished") return FINISHED_MAIN;
  if (part === "main" && seenUpright(record) !== true) return WIDE_MAIN;
  if (typeof folder === "string" && unspellable(folder)) return FOLDER_UNSPELLABLE;
  const titled = titleFor(part, part === "main" ? title : reelOf(record, part.reel).title);
  if (titled) return titled;
  const projects = projectsOf(record).filter((p) => isObject(p) && p.key === key);
  if (projects.some((p) => !isReelKit(p) && p.state !== KEPT)) return inHyperFrames(part);
  const runs = typeof alive === "function" ? alive : isRunning;
  if (typeof home === "string" && queuedOf(home, record.id, runs, startOf).some((j) => j.key === key && j.id !== queued)) return busy(part);
  if (projects.some((p) => isReelKit(p) && atWork(home, folder, p, runs, startOf))) return busy(part);
  return "";
}

// --- The project made ---

const NOT_SET_UP = "Reel Kit isn't set up on this Mac yet: ask Jason.";
const NEW_FAILED = "Reel Kit could not start this edit: ask Jason.";
const SOURCE_TAKEN = "The project's place for its video holds something else, so nothing was changed: ask Jason.";
const BAD_TITLE = "The Reel's title can't hold a double quote, a backslash or a new line for Reel Kit: say it again without them.";
const NO_TITLE = "The Reel needs a title for Reel Kit.";
/** The main video's title is the video's name, which she gives with "call it". */
const BAD_NAME = 'This video\'s name can\'t hold a double quote, a backslash or a new line for Reel Kit. Say "call it", then the name without them, and ask for the edit again.';
/** An episode's folder is named from its dropped file, or a planned video's from her plan's title, then the Mac's name (names.js
    episodeFolderName, whose fileSafe keeps each of these, of the unusual spaces the zero-width one, and machineFault lets a Mac's name hold any of them), and never renamed; every
    project is made in it. A "<" or ">" never reaches a folder's name (fileSafe dashes it, machineFault refuses it), so a range such as
    <1-5>, which unspellable also counts, is left out of the words. */
const FOLDER_UNSPELLABLE = 'Reel Kit can\'t work in this video\'s folder: its name holds a "!", a "$", a backtick, a square bracket, an unusual space or an "=", from the dropped file\'s name, the plan\'s title or the Mac\'s name, and a video\'s folder is never renamed. Ask Jason.';

/** Why a title cannot go to Reel Kit as it is, or "": Reel Kit's new.py writes it into edit.py between double quotes, word for word, so a
    title with a double quote, a backslash or a control character in it would make edit.py one it cannot read. */
export function titleWhy(title) {
  if (typeof title !== "string" || title.trim() === "") return NO_TITLE;
  return /["\\\p{Cc}]/u.test(title) ? BAD_TITLE : "";
}

/** titleWhy for the part `part`: the main video's title is the video's name, so her line asks for the name. */
const titleFor = (part, title) => {
  const why = titleWhy(title);
  return part === "main" && why === BAD_TITLE ? BAD_NAME : why;
};

/** The versions of the part's edits whose folders are in the episode's work folder: `<base> Reel Kit v<n>`. */
function versionsOnDisk(work, base) {
  let names = [];
  try {
    names = readdirSync(work);
  } catch {
    return [];
  }
  const prefix = `${base} Reel Kit v`;
  return names.filter((n) => n.startsWith(prefix) && /^[1-9]\d*$/.test(n.slice(prefix.length))).map((n) => Number(n.slice(prefix.length)));
}

const SOURCE_NOT_IN = "The video for Reel Kit could not be put into its project: ask Jason.";

/** What is at the project's source/clip.mp4: "file" (the copy, moved in by an earlier run), "none", or "other" (a link, a folder, anything
    else), which is never written over. */
function sourceAt(dir) {
  try {
    return lstatSync(join(dir, "source", "clip.mp4")).isFile() ? "file" : "other";
  } catch (e) {
    return e.code === "ENOENT" ? "none" : "other";
  }
}

/** Move the copy of 4K that makeWorkCopy made (`paths`: its video and its facts, in the episode's working copy folder) into the project in
    `dir`, as source/clip.mp4 and source/clip.json, by renaming (the two folders are on one disk, both in the episode's work folder), as
    a HyperFrames project takes its working copy in (app.js moveIn). So the source is the project's own: a later copy of 1080 of the
    main video, which replaces the copies of other keys in the working copy folder, and `free`, which takes that folder away, never take
    it from an edit. The facts go first and the video last; a video that can't be moved puts the facts back. "" or the line she reads. */
function moveSource(dir, paths) {
  const source = join(dir, "source");
  const facts = join(source, "clip.json");
  try {
    mkdirSync(source, { recursive: true });
    renameSync(paths.facts, facts);
  } catch {
    return SOURCE_NOT_IN;
  }
  try {
    renameSync(paths.video, join(source, "clip.mp4"));
    return "";
  } catch {
    try {
      renameSync(facts, paths.facts);
    } catch {
      // The copy is made again by the next run: its facts alone are no copy.
    }
    return SOURCE_NOT_IN;
  }
}

/** A JSON file of the copy's facts, read as makeWorkCopy wrote it, or null. */
function factsAt(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Make the Reel Kit project of the part `key` of the episode `found` ({ name, folder }) with `record`, in `mode`, titled `title`:
    { dir, slug, name, version, from, workingCopy }, what the record's entry needs (entryOf), or { why }, the one line she reads, when
    nothing more was made. It is a step of the queued job, run under the Mac-wide worker lock Task 10 makes, never the first half of a chat
    command: syncPack takes no lock of its own, and only one worker may copy her pack into REEL_KIT_HOME/style at a time. In this order:
    - the mode and the title are checked (titleWhy), and a Reel the record does not list is refused;
    - the version is `version` when the job was given one, else the next (versionFor, counting the folders on this Mac too), and the
      folder `<project.js projectName> Reel Kit v<n>` ("Pricing talk Reel Kit v1", "Pricing talk Reel 2 Reel Kit v1") in the episode's work folder; an earlier version's folder is left as it is;
    - Reel Kit's kit and Python must be on this Mac;
    - her pack is copied in (reel-kit-style.js syncPack), so that new.py copies it into the project; a pack that can't be used stops it;
    - REEL_KIT_HOME/projects/<slug> is made a link to the folder (linkProject), before the folder is made;
    - the copy of 4K is made (workcopy.js makeWorkCopy, `fourK`, and a Reel's own times from the record: Decision 3), in BRIMM Video Work,
      and moved into the project as source/clip.mp4, with its facts as source/clip.json (moveSource): the project's own, which nothing
      in the working copy folder can take away. A copy an earlier run of the same edit moved in is kept;
    - Reel Kit's new.py is run (`PY <kit>/pipeline/new.py <slug> "<clip>" "<title>" --mode <mode>`, the title word for word) in Reel
      Kit's own environment (reel-kit.js reelKitEnv);
    - studio.json is written whole with what the edit is, keeping what the job wrote there before (its state).
    `deps`: `syncPack`, `makeWorkCopy` and `copy` (its deps: `tools` from findPrograms by default), `run` (runCaptured: a program and its
    arguments, with `{ env }`, to `{ code, out }`), `node` (Studio's, for reelKitEnv), `base` (HOME and LANG), `log`. */
export async function scaffold(ctx, { found, record, key, mode, title, version: given }, deps = {}) {
  const {
    syncPack: sync = syncPack, makeWorkCopy: makeCopy = makeWorkCopy, copy = {}, run = runCaptured, node = process.execPath,
    base = { HOME: ctx.home, LANG: process.env.LANG }, log = () => {}
  } = deps;
  const home = ctx.home;
  if (!MODES.includes(mode)) return { why: MODE_ASK };
  const part = partOf(key);
  if (!part) throw new Error(`scaffold: ${JSON.stringify(key)} is not "main" or "reel <n>"`);
  const titled = titleFor(part, title);
  if (titled) return { why: titled };
  const reel = part === "main" ? null : reelOf(record, part.reel);
  if (part !== "main" && !reel) return { why: noSuchReel(part.reel, (record.reels ?? []).map((r) => r.n)) };
  // A recording she deleted from Dropbox is not copied again, from Original files or anywhere (plan L4c).
  const deleted = deletedRecordingWhy(home, found, record, shownName(record));
  if (deleted) return { why: deleted };

  // The folder's name is one every command of the worker's can spell (RK7-4); the title new.py is given stays word for word.
  const baseName = projectName({ name: spellableName(record.name?.text ?? ""), part, id: record.id });
  const version = Number.isInteger(given) && given >= 1 ? given : versionFor(record, key, versionsOnDisk(episodeWork(home, found.name), baseName));
  const name = `${baseName} Reel Kit v${version}`;
  const dir = projectFolderOf(home, found.name, name);
  const slug = slugOf(record, key, version);
  const newPy = join(kitDir(home), "pipeline", "new.py");
  const python = venvPython(home);
  // Set up as the pin says, with no install running or left half way (reel-kit-install.js reelKitReady).
  if (!reelKitReady(home, { alive: ctx.alive ?? isRunning })) return { why: NOT_SET_UP };

  const packed = sync({ settings: ctx.settings, home, log, ...(ctx.build ? { build: ctx.build } : {}) });
  if (packed) return { why: packed };
  // Reel Kit's place for the edit is claimed before its folder is made, so that a place that holds something else makes nothing.
  const linked = linkProject(home, slug, dir);
  if (linked) return { why: linked };

  const rawStat = recordingStat(ctx, { folder: found.folder, record });
  const there = sourceAt(dir);
  if (there === "other") return { why: SOURCE_TAKEN };
  if (there === "none") {
    // The copy of an earlier run of this very edit, moved in already, is kept; otherwise it is made and moved in.
    const video = recordingAt(ctx, { folder: found.folder, record });
    const stretch = reel ? { n: reel.n, start: reel.from, end: reel.to } : null;
    const made = await makeCopy({
      home, folder: found.name, video, name: `${shownName(record)}${reel ? `, Reel ${reel.n}` : ""}, for Reel Kit`, fourK: true, reel: stretch,
      ...(rawStat ? { rawStat } : {})
    }, { log, ...copy, tools: copy.tools ?? findPrograms() });
    if (!made.ok) return { why: made.words };
    mkdirSync(dir, { recursive: true });
    const moved = moveSource(dir, made.paths);
    if (moved) return { why: moved };
  }

  const clip = join(dir, "source", "clip.mp4");
  const env = reelKitEnv({ home, node, base });
  const ran = await run(python, [newPy, slug, clip, title, "--mode", mode], { env });
  if (ran.code !== 0) {
    log(`Reel Kit's new.py ended ${ran.code} for ${slug}: ${String(ran.out ?? "").trim().split("\n").at(-1) ?? ""}`);
    return { why: NEW_FAILED };
  }

  const raw = rawStat ?? { size: 0, mtimeMs: 0 };
  writeState(dir, { ...(readState(dir) ?? {}), slug, key, mode, version, title, name, madeAt: localStamp(new Date(ctx.now ? ctx.now() : Date.now())) });
  return { dir, slug, name, version, from: fromOf(record, raw), workingCopy: copyOf(factsAt(join(dir, "source", "clip.json"))) };
}

// The `reelkit` command of edit.js (spec 2026-11-23 Reel Kit in Studio; plan Task 6 and the tasks after it). edit.js has only its entry in
// COMMANDS and its lines in HELP; its body is here, and this file never imports edit.js. Today it has:
//
//   reelkit install "<download>" [--yes]   a Reel Kit download she dragged into her chat. Without --yes it says, step by step, what setting it
//                                          up would do (reel-kit-install.js installPlan), then that nothing is installed until Jason says yes,
//                                          and writes nothing. With --yes (Jason's yes, in chat) it starts the install detached and returns.
//   reelkit status                         how that install is going: at work and at which step, done with what it did, or why it stopped;
//                                          or how far upkeep's quiet chore, which sets Reel Kit up by itself, has got (upkeep's record).
//   reelkit --now install "<download>"     the detached half (in no help): it holds a lock of its own for the whole Mac, so two installs never
//                                          run at once, reads the download again, plans it again and runs it (runInstall), and leaves its
//                                          result for `reelkit status`. Only Studio starts it: under Claude Code it is refused.
//
// And her edits (plan Task 11), each naming an episode, so each goes through the gate (gate.js namesNoEpisode: only `install`, `status`
// alone and `style` name none) and is refused for every record it holds and every session, cleared or not:
//
//   reelkit start "<episode>" main|reel <n> [reel <n> …] --mode <mode> [--yes]
//                                          an edit of each part, after startWhy for every one (the mode is always asked when missing, and
//                                          nothing starts). Without --yes it starts nothing: it says how long each part's first edit takes
//                                          in each mode (reel-kit-estimate.js), the mode asked for first, for her chat to ask before anything
//                                          is queued (Jason, 4 Dec 2026). With it: one detached job per part, each put in the queue record (the worker's enqueue)
//                                          before this returns, with the pid of the run it started, so that a second ask is refused while
//                                          the first waits. The project is made inside the queued job (scaffold, under the Mac's worker
//                                          lock), and the record's entry (entryOf) is written there, once it is made.
//   reelkit wait "<episode>"               her chat's wait, in the background, for the edits queued or at work to end: then each one's
//                                          line, as status says it. At most three hours.
//   reelkit status "<episode>"             each edit's state, its step and the time its first edit takes and has left (Studio's own
//                                          estimate; the worker's guess for its other jobs), and Reel Kit's NEEDS in its
//                                          own words, with the edit's from-you/ folder opened in Finder for them once the edit waits for
//                                          her (while it is being made the folder is named, not made or opened). It opens once for each
//                                          need it hasn't opened for (fromYouFile, out of the worker's reach); after that it is only named.
//   reelkit folder "<episode>" <slug>      the edit's from-you/ folder opened in Finder, when she asks for it.
//   reelkit note "<episode>" <slug> <beat> "<text>"
//                                          her note on a beat (p<digits>) or on all of it, as she said it, at most 4,000 characters, added to
//                                          Reel Kit's own <project>/storyboard/notes.json as { beat, text, at }, written whole.
//   reelkit go "<episode>" <slug>          her approval of the storyboard: the note { beat: "all", text: "go" }, `approved` in studio.json,
//                                          and `finalize` started. Nothing else starts finalize.
//   reelkit revise "<episode>" <slug>      `revise` started with her notes since the last version.
//   reelkit resume "<episode>" <slug>      a stopped job started again from its step.
//   reelkit storyboard "<episode>" <slug> [local]
//                                          (plan Task 12) the edit's newest storyboard staged in her folder (storyboard-opening.js stagePage), and
//                                          for her chat the exact publish to make, to the URL recorded for it once it has one; with `local`,
//                                          Reel Kit's own page (KIT/storyboard/serve.py) on 127.0.0.1:8765, one at a time, opened in her browser.
//                                          The URL the first publish gives is recorded by the hook after it (studio/published.sh), from the
//                                          tool's own result, never from her chat's words.
//   reelkit style show|change "<what she asked>"|yes|back ["<copy>"]|diff|carry [yes]|resume
//                                          (plan Task 13) her style pack, shown, changed by the worker's style job on a working copy, kept on
//                                          her yes, gone back to, compared and carried onto a new starting style: reel-kit-style-chat.js, with
//                                          its detached half `reelkit --now style change|resume <stamp>`. It names no episode (gate.js).
//   reelkit render "<episode>" <slug>      the render of an edit finalize left ready (plan Task 14): reel-kit-render.js renderWhy first (one
//                                          changed in HyperFrames since is hers to export from the app), then detached, marked `rendering`
//                                          with the pid of the run it started before her chat is answered.
//   reelkit app "<episode>" <slug>         (plan Task 17, with Task 18's version line) an edit finalize left ready, or rendered, opened in the
//                                          HyperFrames app on its public/ (app.js openOnly), after the look over the project for Studio's own
//                                          names (the worker's sweepProject: a find opens nothing), with BRIMM's notes for the app's agent
//                                          written there (reel-kit-project.js reelKitNotes) and noted as Studio's (noteOwnFile). Once it
//                                          opened: Studio's mark that it did (the worker's markOpened), the record's entry `opened`, and the
//                                          app's version in studio.json, with one line when it changed since the last one seen (app-version.js).
//                                          From then on the worker never runs it again: further Reel Kit changes are a new version, by `start`;
//                                          `revise` is refused for it, and for any edit changed since finalize, in the render's own line.
//   reelkit --now <folder> start|revise|finalize|resume|render …
//                                          the detached half of each (in no help), which runs the worker's runJob, or the render's
//                                          renderReelKit under the same Mac-wide worker lock. Refused under Claude Code.
//
// Which Mac is which (plan Decision 10): an installed Mac takes only the Reel Kit Studio pins (PIN.fingerprint). A dev Mac (the Mac Studio)
// takes any well-formed download; one of another version than PIN.version is installed beside the one in use, from a pin made from its
// download (newPinOf), which is written to `<work folder>/.toolchain/reel-kit-<version>.pin.json` for Jason's pull request. The version in
// use stays PIN.version until that pin is merged.
//
// Everything she reads is in her words: never a path or a command for her to type. A test gives stand-ins through ctx.deps.reelKit: `pin`
// (the pin of the version in use), `unzip` (readDrop's), `programs`, `fetch`, `run` and `keepAwake`; and for a render, `render` (in place
// of renderReelKit) or renderReelKit's own `sandboxExec`.
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { KEPT, NOT_SET_UP as APP_NOT_SET_UP, byReelKit, openOnly } from "./app.js";
import { picked } from "./app-reel.js";
import { appVersionLine, noteAppVersion, readAppVersion } from "./app-version.js";
import { localStamp } from "./episode.js";
import { PIN as HF_PIN, cliPath } from "./hyperframes.js";
import { kitDir, npxAsks, reelKitHome } from "./reel-kit.js";
import { studioFolder } from "./studio.js";
import { FOR_CLAUDE, pageOf, publishLine, stagePage } from "./storyboard-opening.js";
import { styleCommand, styleNow } from "./reel-kit-style-chat.js";
import { MODES, appWhy, changedInApp, entryOf, modeLeans, modeOf as modeNamed, projectFolderOf, readCapped, readState, reelKitNotes, scaffold, slugOf, startWhy, writeState } from "./reel-kit-project.js";
import { SANDBOX_EXEC } from "./reel-kit-profile.js";
import { PAGE_URL, pageStart } from "./reel-kit-page.js";
import { clearAnswers, processesNow, stopCall } from "./reel-kit-hf.js";
import { pinned, unpinned } from "./reel-kit-state.js";
import { localPageFile, localPageNow, macStarted, noteShown } from "./busy.js";
import { PAGE_WORDS, askStaged, inAppChat, shownBeside } from "./chat-page.js";
import { CUTOUT_LEFT_OUT } from "./reel-kit-worker-tools.js";
import { MODEL, aboutMinutes, editMinutes, lengthSaid, leftSaid, progressOf, renderMinutes, secondsOf, timeSaid, timed } from "./reel-kit-estimate.js";
import { JOBS, dequeue, enqueue, macLock, markOpened, noteOwnFile, processStart, queuedAll, queuedOf, runJob, statusOf, stopLeftOver, stoppedLine, sweepProject, wasOpened } from "./reel-kit-worker.js";
import { RENDER_SAY, flaggedRender, flaggedSeconds, renderReelKit, renderWhy, renderedChanged, renderingBy } from "./reel-kit-render.js";
import { momentsSaid } from "./reel-kit-frames.js";
import { ownFacts, writeWhole as writeFileWhole } from "./reel-kit-worker-own.js";
import { appOf, episodeWork, exportsWords, factsOf } from "./settings.js";
import { PIN, pinFrom } from "./reel-kit.js";
import { readDrop } from "./reel-kit-drop.js";
import { INSTALL_WHY, QUIET_COMMAND, installLockFile, installPlan, reelKitReady, runInstall, sharedKitZip, takeAwayScratch } from "./reel-kit-install.js";
import { isInstalled } from "./build.js";
import { workFolder } from "./settings.js";
import { releaseEpisodeLock, runningRun, startDetached, takeEpisodeLock } from "./detached.js";
import { caffeinate, thisCheckout } from "./filing.js";
import { banner, findPrograms } from "./unedited.js";
import { REEL_KIT_TRIES, readUpkeep } from "./upkeep-record.js";

/** A version as it is said after "Reel Kit": with its space, or nothing when it isn't known. */
const v = (version) => (version ? ` ${version}` : "");

/** What `reelkit install` and `reelkit status` say, in her words. */
export const INSTALL_SAY = Object.freeze({
  notYet: "Nothing is installed until Jason says yes.",
  notWhole: "I can't tell where that download is on this Mac. Drag it into this chat again.",
  started: (version) => `Started: Reel Kit${v(version)} is being set up on this Mac. Say "how is the Reel Kit setup going?" to follow it.`,
  already: `Reel Kit is being set up on this Mac already. Say "how is the Reel Kit setup going?" to follow it.`,
  atWork: (version, step) => `Reel Kit${v(version)} is being set up on this Mac${step ? `: ${step}, now` : ""}.`,
  starting: (version) => `Reel Kit${v(version)} is starting to be set up on this Mac.`,
  died: (version) => `Setting up Reel Kit${v(version)} stopped before it was done. Drag the download into this chat again.`,
  done: (version) => `Reel Kit${v(version)} is set up on this Mac.`,
  again: (version) => `Reel Kit${v(version)} needs setting up again on this Mac. Drag the download into this chat again.`,
  failed: (version) => `Reel Kit${v(version)} wasn't set up.`,
  leftOver: "A few of the old Reel Kit's files couldn't be tidied away: the next setup does it.",
  none: "Reel Kit hasn't been set up from a download on this Mac.",
  // The kit zip is in BRIMM Video, the switch for upkeep's quiet chore, which sets it up by itself (release 3): no download is asked for.
  byItself: (version) => `Reel Kit${v(version)} sets itself up on this Mac while it's quiet, so nothing is needed from you.`,
  busy: `Reel Kit is working on an edit on this Mac, so nothing was set up. Once it's done (say "how are the Reel Kit edits going?" to follow it), drag the download into this chat again.`,
  beside: (version, inUse) => `Reel Kit ${version} is installed beside ${inUse}. It is used once its pin is merged and its checks pass.`,
  quiet: (version, done, total) => `Reel Kit${v(version)} is being set up on this Mac by itself, a part at a time while the Mac is quiet: ${done} of ${total} parts are done.`,
  // A wait for room before the first part has set nothing up, so it is not said to be set up part way.
  room: (version, done, total) =>
    done === 0
      ? `Reel Kit${v(version)} needs more free room on this Mac before it can be set up: ask Jason.`
      : `Reel Kit${v(version)} is set up part way on this Mac (${done} of ${total} parts) and needs more free room on it to go on: ask Jason.`,
  // Failures from before the chore's first look know of no parts, so none is said.
  stuck: (version, done, total) =>
    total === 0
      ? `Reel Kit${v(version)} couldn't be set up by itself on this Mac: ask Jason.`
      : `Reel Kit${v(version)} couldn't be set up by itself on this Mac (${done} of ${total} parts are done): ask Jason.`,
  stale: (version) => `Reel Kit${v(version)} waits on this Mac for a newer BRIMM Video Studio: one of the files it needs is no longer the one this version names. Ask Jason.`,
  // Said after `done` while Reel Kit is ready and only its cutout is stale, which this build's chore no longer tries: its edits run.
  cutoutStale: "Only Reel Kit's cutout waits for a newer BRIMM Video Studio, so Reel Kit works without it for now.",
  // Said after `done` in the same way while Reel Kit is ready and another part is stale, as when the chore finds a model wrong on a Mac
  // that reelKitReady calls ready: its edits run with Reel Kit as it is.
  partStale: "One part of Reel Kit waits for a newer BRIMM Video Studio, and Reel Kit works as it is for now.",
});

/** How long a start may wait for its detached half to take the lock before `status` says it stopped. */
const STARTING_MS = 60000;
/** The command the install's lock and result name. */
const INSTALL = "reelkit install";

/** The lock an install holds while it runs (reel-kit-install.js). */
export { installLockFile };
/** The result an install leaves, which `reelkit status` reads. */
export const installResultFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "reel-kit-install.result.json");
/** Reel Kit's own mark, beside the install result, of the credit line `reelkit status` last said from upkeep's record (which only
    upkeep writes): { "version": 1, "said": "<the line>" }. */
export const creditMarkFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "reel-kit-credit.json");
/** Where a dev Mac writes the pin of a version it installed beside the one in use, for Jason's pull request. */
export const newPinFile = (home, version) => join(workFolder(home), ".toolchain", `reel-kit-${version}.pin.json`);

/** The pin of a download of another version than the one in use (`pin`), as a dev Mac installs it beside it: the download's version,
    fingerprint and licence name, the files Studio relies on (readDrop checked them), and every other key the pin in use's. Its HyperFrames
    is the pin in use's: npm's integrity for another version is not known here, so a download that renders with another HyperFrames is
    refused by installPlan in one line, and its pin is made by hand. So is one with another GSAP. Throws when what it makes is no pin. */
export function newPinOf(drop, pin = PIN) {
  const made = { ...JSON.parse(JSON.stringify(pin)), version: drop.version, fingerprint: drop.fingerprint, required: [...pin.required], license: basename(drop.license || pin.license) };
  return JSON.parse(JSON.stringify(pinFrom(JSON.stringify(made))));
}

/** Write a file whole: under a name of this run's own, on the disk itself, then renamed. The file is flushed to the disk before the
    rename: a Mac that loses its power just after a rename that came first could otherwise be left with the file's new name and none
    of its words, and a record that can't be read (the local page's, say) holds things up until it is taken away. */
function writeWhole(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const writing = `${file}.${process.pid}.writing`;
  const fd = openSync(writing, "w");
  try {
    writeFileSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(writing, file);
}

/** The install's result, or null when there is none or it can't be read. */
function readInstallResult(home) {
  try {
    const result = JSON.parse(readFileSync(installResultFile(home), "utf8"));
    return result && typeof result === "object" && !Array.isArray(result) ? result : null;
  } catch {
    return null;
  }
}

const writeInstallResult = (home, result) => writeWhole(installResultFile(home), JSON.stringify(result, null, 2) + "\n");

/** The live run that holds the install's lock, or null. */
const installRunning = (ctx) => runningRun(ctx.home, "", ctx.alive, installLockFile(ctx.home));
/** Whether this Mac's Reel Kit is ready but for `run`, the live run that holds the install's lock (installRunning's): reelKitReady,
    which counts any live holder of that lock as not ready, asked with that one run set aside. */
const readyBesides = (ctx, run) => reelKitReady(ctx.home, { alive: (pid) => pid !== run.pid && ctx.alive(pid) });

/** What upkeep's quiet chore last came to on this Mac (upkeep-record.js: { stage, state, reason, done, total, failures, at, … }), or
    null. */
const quietOf = (ctx) => readUpkeep(ctx.home).reelKit;
/** Whether upkeep's quiet chore is under way: some of Reel Kit's parts set up and some not, and not stale, which waits for a newer
    build and so is not being set up. */
const underWay = (quiet) => Boolean(quiet) && quiet.state !== "stale" && quiet.total > 0 && quiet.done < quiet.total;
/** When an install's result was written, in milliseconds: when it ended, or, for one with no end (starting, or at work when it died
    on the way), when it started; NaN when it says neither. */
const resultAt = (result) => (Number.isFinite(result?.ended) ? result.ended : Number.isFinite(result?.started) ? result.started : NaN);
/** Whether an install's `result` was written after the chore's record `quiet`, or has no time, so that which came first can't be told:
    a chat install that ended since is then said in its own words, until the chore writes again. */
const resultSince = (quiet, result) => Boolean(result) && !(Date.parse(quiet.at) > resultAt(result));
/** What she hears of upkeep's quiet chore while it is under way, and her edit's line beside it: { say, edit }, or null when it is not
    under way, or when an install's `result` was written after the chore's record (or has no time, so that which came first can't be
    told): a chat install that ended since is said in its own words, until the chore writes again. While Reel Kit is not ready
    (`ready`), a chore that waits for more free room, and one whose tries failed REEL_KIT_TRIES times or more in a row, can't go on by
    itself: each says how far it got (a wait for room before the first part, that Reel Kit needs more free room before it can be set
    up) and to ask Jason, and an edit is told Reel Kit isn't set up. So too, before the first part, a record of this Mac's `build`
    that failed REEL_KIT_TRIES times or more in a row with a total of 0 (failures before the chore looked, with no record before, or
    after no zip): it says it couldn't be set up by itself, with no parts, and to ask Jason, while reelKitDue holds the chore for a
    day. Any other is being set up, a part at a time, and so is a ready Reel Kit whose cutout is still to come after its own check. */
function quietLine(quiet, result, ready, build) {
  const stuckBefore = !ready && Boolean(quiet) && quiet.build === build && quiet.state === "failed" && quiet.total === 0 && quiet.failures >= REEL_KIT_TRIES;
  if (!stuckBefore && !underWay(quiet)) return null;
  if (resultSince(quiet, result)) return null;
  if (stuckBefore) return { say: INSTALL_SAY.stuck(PIN.version, 0, 0), edit: EDIT_SAY.notSetUp };
  if (!ready && quiet.state === "waiting" && quiet.reason === "room") return { say: INSTALL_SAY.room(PIN.version, quiet.done, quiet.total), edit: EDIT_SAY.notSetUp };
  if (!ready && quiet.failures >= REEL_KIT_TRIES) return { say: INSTALL_SAY.stuck(PIN.version, quiet.done, quiet.total), edit: EDIT_SAY.notSetUp };
  return { say: INSTALL_SAY.quiet(PIN.version, quiet.done, quiet.total), edit: EDIT_SAY.settingUp };
}
/** Whether upkeep's quiet chore last found Reel Kit whole (its record's wholeAt: fresh, or a stage done with every part of its total
    here, kept by later answers until one finds a part missing) after the install's result was written: the chore's word is then the
    newer, so a chat install that failed, died on the way, or ended without its cutout (CI-6) before the chore set Reel Kit up is not
    said as if it were still so, nor after a later run that did not look, or waited or failed with every part here. A result written
    after it is said, and so is one with no time, since which came first can't be told. */
const wholeSince = (quiet, result) => typeof quiet?.wholeAt === "string" && Date.parse(quiet.wholeAt) > resultAt(result);

/** Whether BRIMM Video (`ctx.root`) holds the shared zip of the pinned Reel Kit, which upkeep's quiet chore sets up by itself while the
    Mac is quiet: a file at sharedKitZip's name. A root that is not a whole path, or a look that fails, is no. */
function kitZipHere(ctx) {
  try {
    return typeof ctx.root === "string" && isAbsolute(ctx.root) && statSync(sharedKitZip(ctx.root)).isFile();
  } catch {
    return false;
  }
}

/** What a test gives in place of this Mac's own. */
const kitOf = (ctx) => ctx.deps?.reelKit ?? {};
/** Which kind of Mac this is, for installPlan. */
const modeOf = (ctx) => (isInstalled(ctx.build) ? "installed" : "dev");

/** The programs an install runs, by absolute path: Studio's node (the one running this), npm beside it, ffmpeg and ffprobe as Studio
    finds them (unedited.js findPrograms), and macOS's own curl, sh, tar and ditto. */
function programsOf(ctx) {
  const given = kitOf(ctx).programs;
  if (given) return given;
  const found = findPrograms();
  return { node: process.execPath, npm: join(dirname(process.execPath), "npm"), ffmpeg: found.ffmpeg, ffprobe: found.ffprobe, curl: "/usr/bin/curl", sh: "/bin/sh", tar: "/usr/bin/tar", unzip: "/usr/bin/ditto" };
}

/** The download at `path` and its plan: { drop, plan }. A download that can't be read is a plan refused in its own words. */
function planFor(ctx, path) {
  const kit = kitOf(ctx);
  const pin = kit.pin ?? PIN;
  const mode = modeOf(ctx);
  let drop;
  try {
    drop = readDrop(path, { home: ctx.home, ...(kit.unzip ? { unzip: kit.unzip } : {}) });
  } catch {
    drop = { ok: false, why: "That download couldn't be read. Drag it into this chat again." };
  }
  let next;
  if (mode === "dev" && drop.ok && drop.version !== pin.version) {
    try {
      next = newPinOf(drop, pin);
    } catch {
      next = undefined;
    }
  }
  return { drop, plan: installPlan({ home: ctx.home, drop, pin, next, mode }), pin };
}

/** `reelkit install "<download>" [--yes]`: what setting the download up would do, or, with --yes, its install started detached. */
export async function installCommand(ctx, words, help) {
  const yes = words.includes("--yes");
  const paths = words.filter((word) => word !== "--yes");
  if (paths.length !== 1 || paths[0] === "" || paths[0].startsWith("--") || words.filter((word) => word === "--yes").length > 1) {
    ctx.say(help);
    return 2;
  }
  const [path] = paths;
  if (!isAbsolute(path)) {
    ctx.say(INSTALL_SAY.notWhole);
    return 1;
  }
  const { drop, plan } = planFor(ctx, path);
  // readDrop leaves what a zip was unpacked into for its caller: the detached half reads the download again.
  takeAwayScratch(ctx.home, drop);
  if (plan.refused) {
    ctx.say(plan.refused);
    return 1;
  }
  if (!yes) {
    for (const step of plan.steps) ctx.say(step.words);
    ctx.say(INSTALL_SAY.notYet);
    return 0;
  }
  if (installRunning(ctx)) {
    ctx.say(INSTALL_SAY.already);
    return 1;
  }
  // An install changes what a job runs on: never while one holds the Mac.
  if (runningRun(ctx.home, "", ctx.alive, macLock(ctx.home))) {
    ctx.say(INSTALL_SAY.busy);
    return 1;
  }
  writeInstallResult(ctx.home, { version: 1, command: INSTALL, state: "starting", kit: drop.version, started: ctx.now() });
  startDetached(ctx, { command: "reelkit", folder: "install", args: [path] });
  ctx.say(INSTALL_SAY.started(drop.version));
  return 0;
}

/** `reelkit --now install "<download>"`, the detached half `reelkit install … --yes` starts: under the install's lock it reads and plans the
    download again, runs the install, and on a dev Mac writes the pin of a version installed beside the one in use. Its result is left for
    `reelkit status`; what it says goes into the log. Resolves 0 when it is installed, 1 when it is not. */
export async function installNow(ctx, words, help) {
  const env = ctx.deps?.env || process.env;
  if (env.CLAUDECODE === "1" || words.length !== 1 || !isAbsolute(words[0])) {
    ctx.say(help);
    return 2;
  }
  const [path] = words;
  const lock = installLockFile(ctx.home);
  mkdirSync(dirname(lock), { recursive: true });
  const took = takeEpisodeLock(lock, INSTALL, ctx.alive);
  if (!took.taken) {
    ctx.say(INSTALL_SAY.already);
    return 1;
  }
  const kit = kitOf(ctx);
  const started = ctx.now();
  let mac = null;
  try {
    (kit.keepAwake ?? ctx.deps?.keepAwake ?? caffeinate)(process.pid);
    const { drop, plan, pin } = planFor(ctx, path);
    const version = drop.version ?? "";
    const base = { version: 1, command: INSTALL, kit: version, started, pid: process.pid };
    if (plan.refused) {
      takeAwayScratch(ctx.home, drop);
      writeInstallResult(ctx.home, { ...base, state: "failed", ended: ctx.now(), lines: [plan.refused], credit: "", leftOver: [] });
      ctx.say(plan.refused);
      return 1;
    }
    // The Mac's worker lock, which every job and render holds: no job runs while the install changes what it runs on, and none is
    // waited for (nothing is set up while one holds it).
    mkdirSync(dirname(macLock(ctx.home)), { recursive: true });
    const held = takeEpisodeLock(macLock(ctx.home), INSTALL, ctx.alive);
    if (!held.taken) {
      takeAwayScratch(ctx.home, drop);
      writeInstallResult(ctx.home, { ...base, state: "failed", ended: ctx.now(), lines: [INSTALL_SAY.busy], credit: "", leftOver: [] });
      ctx.say(INSTALL_SAY.busy);
      return 1;
    }
    mac = held.text;
    // A job or a render whose runner died may still be at work on what this changes: stopped first, by the Mac's record, as the next job
    // stops it, and the answers dead runners left taken away (LEFT-1a).
    await stopLeftOver(ctx.home, { alive: ctx.alive, startOf: processStart, grace: 5000, wait: (ms) => new Promise((r) => setTimeout(r, ms)), log: (line) => ctx.say(line) });
    try {
      clearAnswers(reelKitHome(ctx.home));
    } catch {
      // The next job takes them away.
    }
    writeInstallResult(ctx.home, { ...base, state: "at work", step: "" });
    const progress = ({ words: step, state }) => {
      if (state !== "running") return;
      try {
        writeInstallResult(ctx.home, { ...base, state: "at work", step });
      } catch {
        // The step is said from the lock alone, then.
      }
    };
    let done;
    try {
      done = await runInstall({ home: ctx.home, drop, plan, programs: programsOf(ctx), ...(kit.fetch ? { fetch: kit.fetch } : {}), ...(kit.run ? { run: kit.run } : {}), progress });
    } catch (e) {
      done = { ok: false, lines: [`Setting up Reel Kit stopped (${e?.code || "an error"}).`], credit: "", leftOver: [] };
    }
    const lines = [...done.lines];
    if (done.ok && plan.beside) {
      writeWhole(newPinFile(ctx.home, version), JSON.stringify(plan.pin, null, 2) + "\n");
      lines.push(INSTALL_SAY.beside(version, pin.version));
    }
    writeInstallResult(ctx.home, { ...base, state: done.ok ? "done" : "failed", ended: ctx.now(), lines, credit: done.credit || "", creditShown: false, leftOver: done.leftOver ?? [] });
    for (const line of lines) ctx.say(line);
    return done.ok ? 0 : 1;
  } finally {
    if (mac !== null) releaseEpisodeLock(macLock(ctx.home), mac);
    releaseEpisodeLock(lock, took.text);
  }
}

/** Reel Kit's credit line, from an install whose check ended READY, said the first time only: the result notes that it was said. The
    line said now, or "". */
function sayCredit(ctx, result) {
  if (typeof result.credit !== "string" || result.credit === "" || result.creditShown) return "";
  ctx.say(result.credit);
  try {
    writeInstallResult(ctx.home, { ...result, creditShown: true });
  } catch {
    // Said again next time, then.
  }
  return result.credit;
}

/** The credit line Reel Kit's own mark says was said (creditMarkFile), or "". */
function creditSaid(home) {
  try {
    const mark = JSON.parse(readFileSync(creditMarkFile(home), "utf8"));
    return mark?.version === 1 && typeof mark.said === "string" ? mark.said : "";
  } catch {
    return "";
  }
}

/** Reel Kit's credit line from upkeep's record (`quiet`: the chore's, from a final stage whose check ended READY), said once, after
    Reel Kit is said to be set up from that record: Reel Kit's own mark (creditMarkFile) notes the line once it is said, and upkeep's
    record is left as only upkeep writes it. A line the mark holds is not said again; nor is one said just now (`said`, a chat install's
    own), or one its result shows was said already, which is only marked. */
function sayQuietCredit(ctx, quiet, result, said) {
  const credit = quiet?.credit;
  if (typeof credit !== "string" || credit === "" || creditSaid(ctx.home) === credit) return;
  if (credit !== said && !(result?.credit === credit && result.creditShown === true)) ctx.say(credit);
  try {
    writeWhole(creditMarkFile(ctx.home), `${JSON.stringify({ version: 1, said: credit })}\n`);
  } catch {
    // Said again next time, then.
  }
}

/** `reelkit status`: the install's state. At work (and at which step), starting, done with its lines (and Reel Kit's credit line, the
    first time it is said), failed with why, or none. While upkeep's quiet chore holds the install's lock for one of its stages
    (QUIET_COMMAND), how far the chore has got from its record when it is under way; else, with Reel Kit ready but for the chore's own
    run (readyBesides: its daily look at a whole Reel Kit), that the version the pin names is set up; else that it is being set up:
    never the version or step of an install result on disk, which is a chat install's. Before the install's result, what upkeep's
    quiet chore came to, since it writes no install result: waiting for a newer build (stale, while no install result is newer than
    it; with Reel Kit ready and only its cutout stale, set up, that only the cutout waits for a newer build, and the chore's credit
    line once; with Reel Kit ready and another part stale, set up, that one part waits for a newer build, and the credit line once;
    a newer done result's line that its cutout is set up later, by itself, is said as that wait), under way (quietLine:
    how many parts of how many are done, or, while Reel Kit is not ready, that it needs more free room or couldn't be set up by
    itself), or, with Reel
    Kit ready and no install result, set up; so too with Reel Kit ready and an install result older than the chore's last finding it
    whole (wholeSince), with the credit line of a done one if it was not said yet, and then the chore's own (sayQuietCredit), once.
    With none of these and no install result: while Reel Kit is not ready and BRIMM Video holds the kit zip (kitZipHere), that it sets
    itself up while the Mac is quiet and nothing is needed from her (release 3), else that it hasn't been set up from a download.
    Writes nothing but that a credit line was said: in the install's result, or in Reel Kit's own mark (creditMarkFile). */
export async function statusCommand(ctx) {
  const result = readInstallResult(ctx.home);
  const version = typeof result?.kit === "string" ? result.kit : "";
  const quiet = quietOf(ctx);
  const running = installRunning(ctx);
  if (running?.command === QUIET_COMMAND) {
    if (underWay(quiet)) ctx.say(INSTALL_SAY.quiet(PIN.version, quiet.done, quiet.total));
    else ctx.say(readyBesides(ctx, running) ? INSTALL_SAY.done(PIN.version) : INSTALL_SAY.atWork(PIN.version, ""));
    return 0;
  }
  if (running) {
    ctx.say(INSTALL_SAY.atWork(version, result?.state === "at work" && typeof result.step === "string" ? result.step : ""));
    return 0;
  }
  const ready = reelKitReady(ctx.home, { alive: ctx.alive });
  // A stale record holds the chore for the rest of the build (upkeep.js reelKitDue), so nothing writes over it. An install result
  // written since is said in its own words, below; a ready Reel Kit whose cutout, or another part, is stale is set up, with what
  // waits for a newer build and the record's credit once. Only a record of this Mac's build is stale here, as quietLine's stuck
  // record is: a new build tries again, so until its next quiet run status says what it said before these lines.
  const staleHere = quiet?.state === "stale" && quiet.build === ctx.build?.build;
  if (staleHere && !resultSince(quiet, result)) {
    if (ready) {
      ctx.say(INSTALL_SAY.done(PIN.version));
      ctx.say(quiet.stage === "cutout" ? INSTALL_SAY.cutoutStale : INSTALL_SAY.partStale);
      const said = result?.state === "done" ? sayCredit(ctx, result) : "";
      sayQuietCredit(ctx, quiet, result, said);
    } else ctx.say(INSTALL_SAY.stale(PIN.version));
    return 0;
  }
  const line = quietLine(quiet, result, ready, ctx.build?.build);
  if (line) {
    ctx.say(line.say);
    return 0;
  }
  if ((!result || wholeSince(quiet, result)) && ready) {
    ctx.say(INSTALL_SAY.done(PIN.version));
    const said = result?.state === "done" ? sayCredit(ctx, result) : "";
    sayQuietCredit(ctx, quiet, result, said);
    return 0;
  }
  if (!result) {
    ctx.say(!ready && kitZipHere(ctx) ? INSTALL_SAY.byItself(PIN.version) : INSTALL_SAY.none);
    return 0;
  }
  const lines = Array.isArray(result.lines) ? result.lines.filter((line) => typeof line === "string") : [];
  if (result.state === "starting") {
    ctx.say(Number.isFinite(result.started) && ctx.now() - result.started < STARTING_MS ? INSTALL_SAY.starting(version) : INSTALL_SAY.died(version));
    return 0;
  }
  // A Reel Kit set up before RK21's option 1 has an npx that doesn't ask Studio, and no start runs on it (reelKitReady): said so here
  // too, for the version in use. One installed beside it is not judged by this Mac's npx.
  if (result.state === "done" && version === (kitOf(ctx).pin ?? PIN).version && !npxAsks(ctx.home)) {
    ctx.say(INSTALL_SAY.again(version));
    return 0;
  }
  if (result.state === "done") {
    ctx.say(INSTALL_SAY.done(version));
    // Under a stale record of this build its chore no longer runs, so a cutout left for later waits for a newer build.
    for (const line of lines) ctx.say(line === INSTALL_WHY.withoutCutout && staleHere ? INSTALL_SAY.cutoutStale : line);
    if (Array.isArray(result.leftOver) && result.leftOver.length) ctx.say(INSTALL_SAY.leftOver);
    sayCredit(ctx, result);
    return 0;
  }
  if (result.state === "failed") {
    ctx.say(INSTALL_SAY.failed(version));
    for (const line of lines) ctx.say(line);
    return 0;
  }
  // At work with no live run holding the lock: it died on the way.
  ctx.say(INSTALL_SAY.died(version));
  return 0;
}

// --- Her edits (plan Task 11) ---

/** A part as a sentence starts with it, by its key. */
const partSaid = (key) => (key === "main" ? "The main video" : `Reel ${key.slice(5)}`);
/** Each mode as she says it. */
const MODE_SAID = Object.freeze({ hifi: "hi-fi", lofi: "lo-fi", showcase: "showcase" });
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** A list as a sentence says it: "a, b and c". */
const listed = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
/** How an edit is named in what she reads: its part, its mode and its version. */
const editSaid = (key, mode, version) => `${partSaid(key)} (${MODE_SAID[mode] ?? "Reel Kit"}${Number.isInteger(version) ? `, version ${version}` : ""})`;
/** A part as it is named inside a sentence, by its key. */
const partLower = (key) => (key === "main" ? "the main video" : `Reel ${key.slice(5)}`);
/** What a banner about an edit that ended badly asks her to say. */
const SEE_WHY = `Say "how are the Reel Kit edits going?" to see why.`;
/** What a banner that an edit is ready asks her to say, and where. */
const SHOW_IT = `say "show me the storyboard" in your BRIMM Video chat to see it.`;
const RENDER_IT = `say "render it" in your BRIMM Video chat to render it.`;
const HAND_IT = `say "hand it off" in your BRIMM Video chat when you're ready.`;
/** How long `reelkit wait` waits at most, and how often it looks. */
const WAIT_MOST_MS = 3 * 60 * 60 * 1000;
const WAIT_LOOK_MS = 15000;
/** The phrase she says to follow her edits. */
const FOLLOW = `Say "how are the Reel Kit edits going?" to follow them.`;

/** What her edit words say, in her words: never a path, a flag or the name of a command. */
/** What went wrong in a render again of a rendered edit, by its lastRender's `why` (renderAgainFailed). */
const AGAIN_FAILED = Object.freeze({
  qa: "didn't pass Reel Kit's own checks",
  stopped: "was stopped before it finished (the Mac restarted or logged out, or its run was stopped)",
  waited: "waited hours for this Mac while another Reel Kit job held it",
  odd: "didn't come out as Reel Kit makes one",
  planted: "found something in its project that isn't Reel Kit's",
  record: "finished, but its record couldn't be written",
  error: "didn't finish",
});

/** The render again of a rendered edit (studio.json `state`) that failed after the render it kept: its lastRender has a `why` (or
    failed QA) and is later than the newest of `renders`. The key for renderAgainFailed, or "" when its last try is the render kept. */
function failedAgain(state) {
  const last = state?.lastRender;
  if (last === null || typeof last !== "object") return "";
  const why = last.qa === "failed" ? "qa" : typeof last.why === "string" ? last.why : "";
  if (why === "") return "";
  const kept = Array.isArray(state.renders) ? state.renders.at(-1) : null;
  const at = Date.parse(last.at);
  const keptAt = Date.parse(kept?.at);
  if (Number.isFinite(at) && Number.isFinite(keptAt) && at <= keptAt) return "";
  return why;
}

export const EDIT_SAY = Object.freeze({
  notSetUp: "Reel Kit isn't set up on this Mac yet: ask Jason.",
  renderedNew: (key) => `It is rendered: further Reel Kit changes go into a new edit of the same part. Say "make a Reel Kit edit of ${key === "main" ? "the main video" : `Reel ${key.slice(5)}`}".`,
  settingUp: `Reel Kit is being set up on this Mac, so nothing of it runs until that is done. Say "how is the Reel Kit setup going?" to follow it.`,
  queued: (key, mode) => `${partSaid(key)} is in the queue for a ${MODE_SAID[mode]} Reel Kit edit.`,
  takesKept: "Every take stays in, as you filmed it; only the pauses are trimmed.",
  takesCut: "Retakes and mistakes are cut: only the last clean take of each line stays.",
  steps: `This Mac makes one Reel Kit edit at a time. Each goes through ${listed(JOBS.edit)}, then waits for you at its storyboard.`,
  leans: (lean, mode) => (lean === mode ? `${capital(MODE_SAID[lean])} suits this kind of video.` : `This kind of video leans to ${MODE_SAID[lean]}; this is ${MODE_SAID[mode]}, as you said.`),
  follow: FOLLOW,
  none: "This video has no Reel Kit edits yet.",
  waiting: "waiting for its turn.",
  waitingFor: (time) => `waiting for its turn. Once it starts, it will take ${time}.`,
  macBusy: "This Mac is busy with another Reel Kit job just now, so this one starts once that's done.",
  oneAtATime: "This Mac makes one Reel Kit edit at a time, and you can carry on while it works.",
  noLength: (key) => `How long ${partLower(key)} is can't be read, so how long its edit takes can't be said.`,
  beingMade: (step) => `being made, at ${step || "its start"}.`,
  working: (step, left) => `being made, at ${step || "its start"}${left ? `: about ${left} minute${left === 1 ? "" : "s"} left, by Reel Kit's own guess` : ""}.`,
  storyboard: `its storyboard is made: say "show me the storyboard" to see it.`,
  pageGo: `its storyboard is made, and you said go on its page: say "go" to have it built.`,
  ready: "it is built and ready to render.",
  failed: "it couldn't be made: ask Jason.",
  unread: "what it is at can't be read: ask Jason.",
  notHere: "its project isn't on this Mac.",
  didNotStart: (why) => `its Reel Kit edit didn't start. ${why}`,
  noStart: "its Reel Kit edit didn't start: say it again, or ask Jason.",
  waited: "It waited hours for this Mac while another Reel Kit job held it: say it again.",
  dropIt: "Drop it in the folder that just opened.",
  openedBefore: "Drop it in its folder, which opened for you before: say \"open the folder for it\" to open it again.",
  busyFolder: "It is being made right now, so the folder for it wasn't opened: once it waits for you, say \"how are the Reel Kit edits going?\" again and that folder opens.",
  pageStillUp: "Your storyboard is still open on this Mac and couldn't be closed, so nothing was started: ask Jason.",
  pageBusy: "Your storyboard is being opened or closed on this Mac just now: say that again in a moment.",
  pageNoLock: "This Mac couldn't keep track of your storyboard's page just now, so nothing was started: ask Jason.",
  noFolder: "The folder for it couldn't be opened: ask Jason.",
  noSuchEdit: "This video has no such Reel Kit edit.",
  beat: "A note goes on one beat of the storyboard, or on all of it.",
  empty: "That note is empty: say it again.",
  tooLong: "A note can be at most 4,000 characters: say it in two.",
  notesUnread: "Its notes can't be read, so nothing was added: ask Jason.",
  noted: (beat) => (beat === "all" ? "Noted, for the whole video." : `Noted, on beat ${beat}.`),
  afterNote: `When your notes are all in, say "make the changes", or "go" when it's right.`,
  busy: "It is being made right now: say it again once it waits for you.",
  noStoryboard: "It has no storyboard waiting for you.",
  noNotes: "It has no new notes to make changes from: say what to change first.",
  notStopped: "It hasn't stopped, so there is nothing to carry on.",
  approved: (said) => `Approved: ${said} is being built, which takes a few minutes. Then you'll be asked whether to render it.`,
  revising: (said, n) => `${said} is in the queue for its changes, from ${n} note${n === 1 ? "" : "s"}. ${FOLLOW}`,
  resuming: (said) => `${said} is in the queue to carry on. ${FOLLOW}`,
  notWritten: "The record of this edit couldn't be written: ask Jason.",
  noRun: (key) => `${partSaid(key)} couldn't be started on this Mac: say it again, or ask Jason.`,
  noQueue: (key) => `${partSaid(key)} couldn't be put in the queue on this Mac, so it wasn't started: say it again, or ask Jason.`,
  goNote: `Only your go approves it: say "go" when it's right.`,
  rendering: (said) => `${said} is in the queue to render on this Mac. Say "how are the Reel Kit edits going?" to follow it.`,
  renderBusy: `It is in the queue to render already. Say "how are the Reel Kit edits going?" to follow it.`,
  renderNoRun: "Its render couldn't be started on this Mac: say it again, or ask Jason.",
  jobNoRun: "It couldn't be started on this Mac: say it again, or ask Jason.",
  oddNoChange: "Its project isn't as Reel Kit left it, so no changes were made: ask Jason.",
  renderingNow: "it is being rendered.",
  renderWaiting: "it is waiting for its turn to render: this Mac makes one Reel Kit job at a time.",
  renderingLeft: (left) => `it is being rendered: ${left} left.`,
  renderingLate: "it is being rendered. It's taking longer than usual: there's no need to do anything.",
  renderTakes: (time) => `Rendering takes ${time} for a video this long.`,
  rendered: "it is rendered.",
  renderFailed: "it is built, but its last render didn't pass Reel Kit's own checks, so nothing was kept as an export: ask Jason.",
  renderBroke: "it is built, but its last render didn't finish, so nothing was kept as an export: ask Jason.",
  renderStopped: "it is built, but its last render was stopped before it finished (the Mac restarted or logged out, or its run was stopped), so nothing was kept as an export: say \"render\" again.",
  renderWaited: "it is built, but its last render waited hours for this Mac while another Reel Kit job held it, so it didn't render: say \"render\" again.",
  renderUnrecorded: "it is built, and its last render finished, but its record couldn't be written, so nothing was kept as an export: ask Jason.",
  renderOdd: "it is built, but its last render didn't come out as Reel Kit makes one, so nothing was kept as an export: ask Jason.",
  renderPlanted: "it is built, but something that isn't Reel Kit's was found in its project, so it wasn't rendered: ask Jason.",
  /** A rendered edit whose render again then failed (`why`: qa, stopped, waited, odd, planted, record, or anything else): what went wrong,
      that the earlier render is still the one kept, its flagged moments (`seconds`) when it has any, and what to do. */
  renderAgainFailed: (why, seconds = []) => {
    const what = AGAIN_FAILED[why] ?? AGAIN_FAILED.error;
    const moments = momentsSaid(seconds);
    return `it is rendered, but rendering it again ${what}, so nothing new was kept: the earlier render is still the one there${moments ? `, and it may have a flash of the wrong picture at ${moments}` : ""}. ${why === "stopped" || why === "waited" ? 'Say "render" again.' : "Ask Jason."}`;
  },
  renderFrames: (seconds) => `it is rendered, but there may be a flash of the wrong picture at ${momentsSaid(seconds)}: watch it there, and if you see a flash, ask to render it again.`,
  appNotBuilt: `It isn't built yet, so it can't open in HyperFrames: say "go" when its storyboard is right.`,
  appNoCommandLine: "HyperFrames' command line isn't on this Mac yet: ask Jason.",
  appOdd: "Its project isn't as Reel Kit left it, so it wasn't opened in HyperFrames: ask Jason.",
  appFound: "Something in its project wasn't Reel Kit's or Studio's, so it was set aside and nothing was opened: ask Jason.",
  appNotes: "Its notes for HyperFrames couldn't be written, so it wasn't opened: ask Jason.",
  appRendering: `It is being rendered right now, so it wasn't opened in HyperFrames: say it again once it is rendered. Say "how are the Reel Kit edits going?" to follow it.`,
  endedEdit: (key, title) => `Reel Kit couldn't finish its edit of ${partLower(key)} of "${title}". ${SEE_WHY}`,
  endedRender: (key, title) => `Reel Kit couldn't render ${partLower(key)} of "${title}". ${SEE_WHY}`,
  endedSomewhere: "A Reel Kit edit on this Mac couldn't be finished: ask Jason.",
  readyEdit: (key, mode, title) => `Your ${MODE_SAID[mode] ?? "Reel Kit"} edit of ${partLower(key)} of "${title}" is ready: ${SHOW_IT}`,
  readySomewhere: `A Reel Kit edit on this Mac is ready: ${SHOW_IT}`,
  builtEdit: (key, mode, title) => `Your ${MODE_SAID[mode] ?? "Reel Kit"} edit of ${partLower(key)} of "${title}" is built: ${RENDER_IT}`,
  builtSomewhere: `A Reel Kit edit on this Mac is built: ${RENDER_IT}`,
  renderedEdit: (key, mode, title) => `Your ${MODE_SAID[mode] ?? "Reel Kit"} edit of ${partLower(key)} of "${title}" is rendered: ${HAND_IT}`,
  renderedSomewhere: `A Reel Kit edit on this Mac is rendered: ${HAND_IT}`,
  renderedFramesEdit: (key, mode, title, seconds) => `Your ${MODE_SAID[mode] ?? "Reel Kit"} edit of ${partLower(key)} of "${title}" is rendered, but there may be a flash of the wrong picture at ${momentsSaid(seconds)}: watch it there before you hand it off.`,
  stillMade: `It's still being made after ${WAIT_MOST_MS / 3600000} hours. Say "how are the Reel Kit edits going?" to see where it is.`,
  nothingMade: "No Reel Kit edit of this video is being made just now.",
  stillRendering: `It's still being rendered after ${WAIT_MOST_MS / 3600000} hours. Ask how it's going later: say "how are the Reel Kit edits going?".`,
  openedNoChange: (name) => `${name} was opened in HyperFrames, so Reel Kit won't change it: further Reel Kit changes go into a new edit of the same part, and this one stays as it is.`
});

/** The most of a note she may say: Reel Kit's own storyboard page (serve.py) takes no more. */
export const NOTE_MOST = 4000;
/** The most of storyboard/notes.json read. */
const NOTES_FILE_MOST = 4 << 20;
/** A beat her note goes on: one beat of the storyboard (p and its number), or all of it. */
const BEAT = /^(?:p\d{1,4}|all)$/;

/** Reel Kit's own notes file in a project: [{ beat, text, at }]. */
export const notesFile = (dir) => join(dir, "storyboard", "notes.json");

/** The notes file's own name in a project's storyboard folder. */
const NOTES_NAME = "notes.json";

/** Her notes in the storyboard folder the process is pinned in (reel-kit-state.js pinned): readNotes's answer. */
function readNotesHere() {
  try {
    lstatSync(NOTES_NAME);
  } catch (e) {
    return e.code === "ENOENT" ? [] : null;
  }
  const text = readCapped(NOTES_NAME, NOTES_FILE_MOST);
  if (text === null) return null;
  try {
    const notes = JSON.parse(text);
    return Array.isArray(notes) ? notes : null;
  } catch {
    return null;
  }
}

/** Her notes in the project `dir`: the list in its notes file ([] when there is none), or null when what is there can't be read whole as
    a list (not a plain file of its size, not JSON, not a list). Notes are data: each is kept as it is. Read in the project's own
    storyboard folder, gone into from the project itself (pinned): a link at the project's path or in that folder's place is never
    read through (null). */
export function readNotes(dir) {
  try {
    return pinned(dir, readNotesHere, { into: ["storyboard"] });
  } catch (e) {
    if (e?.code === "ENOENT") return [];
    if (unpinned(e)) return null;
    throw e;
  }
}

/** Add `note` to the project's notes file, whole (a file of its own beside it, then renamed over it), in the project's own storyboard
    folder, gone into from the project itself (pinned; made there when it is not there): never through a link at the project's path
    or in that folder's place. "" or the line she reads. */
function addNote(dir, note) {
  try {
    pinned(dir, () => {
      try {
        mkdirSync("storyboard");
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
    });
    return pinned(dir, () => {
      const notes = readNotesHere();
      if (notes === null) return EDIT_SAY.notesUnread;
      writeFileWhole(NOTES_NAME, `${JSON.stringify([...notes, note], null, 2)}\n`);
      return "";
    }, { into: ["storyboard"] });
  } catch {
    return EDIT_SAY.notesUnread;
  }
}

/** Whether a note is one of hers on the storyboard, as the worker is given it: { beat, text, at }, each a string, and not her go. */
const isChange = (n) => n !== null && typeof n === "object" && typeof n.beat === "string" && typeof n.text === "string" && (n.at === undefined || typeof n.at === "string") && !(n.beat === "all" && n.text === "go");

/** Whether her notes since the storyboard's last version hold her go: the note Reel Kit's local page writes for "Looks good: render it", the
    same `reelkit go` writes. It approves nothing by itself: only `reelkit go` starts the build. */
function wentAhead(dir) {
  const notes = readNotes(dir);
  if (notes === null) return false;
  const used = readState(dir)?.notesUsed;
  return notes.slice(Number.isInteger(used) && used >= 0 ? used : 0).some((n) => n !== null && typeof n === "object" && n.beat === "all" && n.text === "go");
}

/** The record's Reel Kit edits, each { entry, key, mode, version, slug, dir }: its entry, its slug (slugOf, from the record) and its folder on
    this Mac (null when its name can't make one). Kept for an earlier kind, an edit is none. */
function editsOf(ctx, found, record) {
  const projects = Array.isArray(record.app?.projects) ? record.app.projects : [];
  return projects.filter((p) => byReelKit(p) && p.state !== KEPT).map((entry) => {
    let slug = "";
    let dir = null;
    try {
      slug = slugOf(record, entry.key, entry.version);
    } catch {
      slug = "";
    }
    try {
      dir = projectFolderOf(ctx.home, found.name, entry.name);
    } catch {
      dir = null;
    }
    return { entry, key: entry.key, mode: entry.mode, version: entry.version, slug, dir };
  });
}

// --- How long an edit takes (reel-kit-estimate.js; Jason, 4 Dec 2026) ---

/** Whose length is said: her video, or the Reel by its number. */
const lengthOf = (key, seconds) => `${key === "main" ? "Your video" : partSaid(key)} is ${lengthSaid(seconds)} long`;
/** The words after a time from a mode not yet timed. */
const roughOf = (mode) => (timed(mode) ? "" : ` (a rough guess until a ${MODE_SAID[mode]} edit has been timed)`);
/** The modes not yet timed, as one sentence, or "". */
function roughModes() {
  const untimed = Object.keys(MODEL).filter((m) => !timed(m)).map((m) => MODE_SAID[m]);
  if (!untimed.length) return "";
  return untimed.length === 1 ? ` ${capital(untimed[0])} is a rough guess until one has been timed.` : ` ${capital(listed(untimed))} are rough guesses until an edit of each has been timed.`;
}

/** What a start without a yes says of the part `key` of `seconds`: its length, then the first edit's time in `mode`, then in the others. */
export function startEstimate(key, mode, seconds) {
  const minutes = (m) => editMinutes(m, seconds);
  // The others' minutes go without the word, as her own mode's carries it; an hour or more is said in full (review of #91, finding 3).
  const short = (m) => (aboutMinutes(minutes(m)) < 60 && aboutMinutes(minutes(mode)) < 60 ? `about ${aboutMinutes(minutes(m))}` : timeSaid(minutes(m)));
  const others = Object.keys(MODEL).filter((m) => m !== mode).map((m) => `${MODE_SAID[m]} ${short(m)}`);
  return `${lengthOf(key, seconds)}. A ${MODE_SAID[mode]} edit will take ${timeSaid(minutes(mode))}; ${listed(others)}.${roughModes()}`;
}

/** What `status` says of a first edit being made, the part `key` of `seconds` in `mode`: its time, and what is left (`progress`, from
    progressOf) or that it is taking longer than usual; only its time when `progress` is null. */
export function workingEstimate(key, mode, seconds, progress) {
  const time = timeSaid(progress ? progress.total : editMinutes(mode, seconds));
  if (progress?.late) return `${lengthOf(key, seconds)}, so the first edit usually takes ${time}${roughOf(mode)}. It's taking longer than usual: there's no need to do anything.`;
  return `${lengthOf(key, seconds)}, so the first edit will take ${time}${roughOf(mode)}${progress ? `: ${leftSaid(progress.left)} left` : ""}.`;
}

/** The minutes since the edit's worker began, by studio.json's `workerStart` (as ps says a start), or null: never the project's
    `madeAt`, which a carry on, or the moments before the worker starts, would count as late (review of #91, finding 4). */
function elapsedOf(ctx, state) {
  const at = typeof state?.workerStart === "string" ? Date.parse(state.workerStart) : NaN;
  return Number.isFinite(at) ? Math.max(0, (ctx.now() - at) / 60000) : null;
}

/** Whether the cutout counts for an edit at `step` in the project `dir`: until the cut step is over, and after it only when its matte is
    there (looked at, never followed). */
function cutoutCounts(dir, step) {
  if (JOBS.edit.indexOf(step) <= JOBS.edit.indexOf("cut")) return true;
  return ["assets", "public"].some((place) => {
    try {
      lstatSync(join(dir, place, "subject.webm"));
      return true;
    } catch {
      return false;
    }
  });
}

/** `status`'s line for an edit at work: the step, then, for a first edit whose length can be read, Studio's estimate; for its other jobs
    the worker's own guess, as before. */
function workingLines(ctx, record, edit, status, state) {
  const seconds = secondsOf(record, edit.key);
  if (state?.job !== "edit" || seconds === null || !Object.hasOwn(MODEL, edit.mode)) return [EDIT_SAY.working(status.step, status.minutesLeft)];
  const elapsed = elapsedOf(ctx, state);
  const from = typeof state.resumedAt === "string" ? state.resumedAt : undefined;
  const progress = elapsed === null ? null : progressOf({ mode: edit.mode, seconds, cutout: cutoutCounts(edit.dir, status.step), step: status.step, elapsed, from });
  return [EDIT_SAY.beingMade(status.step), workingEstimate(edit.key, edit.mode, seconds, progress)];
}

/** `status`'s word for an edit waiting for its turn: with its time, when its length can be read. */
function waitingWord(record, key, mode) {
  const seconds = secondsOf(record, key);
  return seconds === null || !Object.hasOwn(MODEL, mode) ? EDIT_SAY.waiting : EDIT_SAY.waitingFor(timeSaid(editMinutes(mode, seconds)));
}

/** Where an edit is: the worker's statusOf of its folder, or null. */
const statusFor = (ctx, dir) => (dir === null ? null : statusOf(dir, ctx.alive, kitOf(ctx).startOf ?? processStart));
/** Whether an edit is queued or at work. */
const isBusy = (status) => status !== null && (status.state === "queued" || status.state === "working");

/** What a start whose project was never made leaves for `status`: <episode work>/reel-kit-<part>.start.json, { key, why, at }. */
const startResultFile = (home, folder, key) => join(episodeWork(home, folder), `reel-kit-${key.replace(" ", "-")}.start.json`);
function startResults(home, folder, record) {
  const keys = ["main", ...(Array.isArray(record.reels) ? record.reels : []).filter((r) => Number.isInteger(r?.n)).map((r) => `reel ${r.n}`)];
  return keys.map((key) => {
    try {
      const result = JSON.parse(readCapped(startResultFile(home, folder, key), 64 * 1024) ?? "null");
      return result && result.key === key && typeof result.why === "string" ? result : null;
    } catch {
      return null;
    }
  }).filter(Boolean);
}
const clearStart = (home, folder, key) => rmSync(startResultFile(home, folder, key), { force: true });

/** The words a start names its parts by: "main", or "reel" and a number, as keys ("main", "reel 2"), each once; null for any other word. */
function keysOf(words) {
  const keys = [];
  for (let i = 0; i < words.length; i++) {
    let key;
    if (words[i] === "main") key = "main";
    else if (words[i] === "reel" && /^[1-9]\d*$/.test(words[i + 1] ?? "")) key = `reel ${words[++i]}`;
    else return null;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

/** The words of `start` after its episode: its parts and its mode word (`--mode <word>`, which may be left out: it is asked). */
function startWords(all) {
  const yes = all.includes("--yes");
  const cutRetakes = all.includes("--cut-retakes");
  const words = all.filter((w) => w !== "--yes" && w !== "--cut-retakes");
  const at = words.indexOf("--mode");
  const mode = at < 0 ? undefined : words[at + 1];
  if (at >= 0 && (mode === undefined || words.indexOf("--mode", at + 1) >= 0)) return null;
  const keys = keysOf(at < 0 ? words : [...words.slice(0, at), ...words.slice(at + 2)]);
  return keys && keys.length ? { keys, mode, yes, cutRetakes } : null;
}

/** "" when this Mac's Reel Kit may run a job (reel-kit-install.js reelKitReady), else her line: being set up (an install runs, or
    upkeep's quiet chore is under way, which is true between its parts too), or not set up, which is also the line while the chore
    can't go on by itself (quietLine: it waits for more free room, or its tries failed REEL_KIT_TRIES times in a row), and once a chat
    install's result is newer than the chore's record, as `reelkit status` then says that result's words. */
function notReady(ctx) {
  if (reelKitReady(ctx.home, { alive: ctx.alive })) return "";
  if (installRunning(ctx)) return EDIT_SAY.settingUp;
  return quietLine(quietOf(ctx), readInstallResult(ctx.home), false, ctx.build?.build)?.edit ?? EDIT_SAY.notSetUp;
}

/** Start the detached half `reelkit --now <folder> <args…>`: the pid of the run it started, or undefined. */
/** The detached start's word for her ask to cut retakes and mistakes (`--cut-retakes`). */
const CUT_RETAKES = "cut-retakes";

const startJob = (ctx, found, args) => startDetached(ctx, { command: "reelkit", folder: found.name, args });

/** Mark the project `dir` queued for `job` by the run `pid` her chat just started, with its start (`runner`: a number is used again,
    seam-1; none when `ps` can't say it, and an earlier run's taken away), before her chat is answered, so that a second ask is refused
    while it waits: the run takes the mark for its own (runJob). A pid that is not one marks nothing. */
function markQueued(ctx, dir, job, pid, step) {
  if (!Number.isInteger(pid)) return;
  try {
    const state = readState(dir) ?? {};
    const start = (kitOf(ctx).startOf ?? processStart)(pid);
    writeState(dir, { ...state, state: "queued", job, step: step ?? state.step, pid, runner: typeof start === "string" ? { pid, start } : undefined, why: "", queuedAt: new Date(ctx.now()).toISOString() });
  } catch {
    // The run marks it itself as it starts.
  }
}

/** `reelkit start "<episode>" main|reel <n> [reel <n> …] --mode <mode>`. */
async function startCommand(ctx, words, h) {
  const asked = words.length > 1 && !words[0].startsWith("--") ? startWords(words.slice(1)) : null;
  if (!asked) {
    ctx.say(h.help);
    return 2;
  }
  const got = h.episodeFor(ctx, [words[0]], { newerEnds: 1 });
  if (!got.found) return got.code;
  const { found, record } = got;
  const deleted = h.deletedWhy(ctx, found, record);
  if (deleted) {
    ctx.say(deleted);
    return 1;
  }
  const mode = modeNamed(asked.mode);
  const title = typeof record.name?.text === "string" ? record.name.text : "";
  const whys = asked.keys.map((key) => startWhy({ record, key, mode, title, home: ctx.home, folder: found.name, held: Boolean(found.held), alive: ctx.alive, startOf: kitOf(ctx).startOf ?? processStart }));
  const refused = [...new Set(whys.filter(Boolean))];
  if (refused.length) {
    for (const why of refused) ctx.say(why);
    return 1;
  }
  const unready = notReady(ctx);
  if (unready) {
    ctx.say(unready);
    return 1;
  }
  // Without her yes nothing is queued: each part's time in each mode, for her chat to ask before it starts (Jason, 4 Dec 2026).
  if (!asked.yes) {
    for (const key of asked.keys) {
      const seconds = secondsOf(record, key);
      ctx.say(seconds === null ? EDIT_SAY.noLength(key) : startEstimate(key, mode, seconds));
    }
    const startOfRun = kitOf(ctx).startOf ?? processStart;
    if (runningRun(ctx.home, "", ctx.alive, macLock(ctx.home), startOfRun) || queuedAll(ctx.home, ctx.alive, startOfRun).length) ctx.say(EDIT_SAY.macBusy);
    ctx.say(EDIT_SAY.oneAtATime);
    return 0;
  }
  // Each part is put in the queue before its run is started (under this run's pid, then the run's own, each with its start: a number is
  // used again, seam-1), so that a queue that can't be changed starts nothing, and a run that could not be started is taken out of it again.
  const startOf = kitOf(ctx).startOf ?? processStart;
  const runnerOf = (pid) => {
    const start = startOf(pid);
    return typeof start === "string" ? { pid, start } : undefined;
  };
  let started = 0;
  for (const key of asked.keys) {
    clearStart(ctx.home, found.name, key);
    const id = randomUUID();
    const entry = { id, episode: record.id, key, version: null, mode, job: "edit", at: new Date(ctx.now()).toISOString(), pid: process.pid, runner: runnerOf(process.pid) };
    try {
      enqueue(ctx.home, entry, ctx.alive, startOf);
    } catch {
      ctx.say(EDIT_SAY.noQueue(key));
      continue;
    }
    const pid = startJob(ctx, found, ["start", key, mode, id, ...(asked.cutRetakes ? [CUT_RETAKES] : [])]);
    if (!Number.isInteger(pid)) {
      try {
        dequeue(ctx.home, id, ctx.alive, startOf);
      } catch {
        // Its entry goes with this run, which is not running for long.
      }
      ctx.say(EDIT_SAY.noRun(key));
      continue;
    }
    try {
      enqueue(ctx.home, { ...entry, pid, runner: runnerOf(pid) }, ctx.alive, startOf);
    } catch {
      // The run takes the entry for its own as it starts (runJob, by its id); until then this run's pid holds it.
    }
    started++;
    ctx.say(EDIT_SAY.queued(key, mode));
  }
  if (!started) return 1;
  ctx.say(asked.cutRetakes ? EDIT_SAY.takesCut : EDIT_SAY.takesKept);
  const lean = modeLeans(record);
  if (lean) ctx.say(EDIT_SAY.leans(lean, mode));
  ctx.say(EDIT_SAY.steps);
  ctx.say(EDIT_SAY.follow);
  return 0;
}

/** Open an edit's from-you/ folder in Finder for Reel Kit's NEEDS, made first when it is not there, and give her line for it. While the
    edit's worker may be at work (`status` queued or working, by statusOf, which counts its runner and its claude), nothing is made or
    opened: the worker can write the project and its from-you/, so a folder made or opened by the project's path could be one it put a
    link at. Her line says it opens once the edit waits for her, and names no path (none of her lines does). Otherwise it is made in the project gone into from the folder itself
    (reel-kit-state.js pinned), only a folder of the project's own, never through a link at the project's path or at from-you, and Finder
    is opened on it by the folder the process is in. */
function openFromYou(ctx, dir, status) {
  if (isBusy(status)) return EDIT_SAY.busyFolder;
  try {
    pinned(dir, () => {
      try {
        mkdirSync("from-you");
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
      if (!lstatSync("from-you").isDirectory()) throw new Error("from-you is not a folder of the project's own");
      ctx.openApp("Finder", join(process.cwd(), "from-you"));
    });
    return EDIT_SAY.dropIt;
  } catch {
    return EDIT_SAY.noFolder;
  }
}

/** Which needs each edit's from-you/ folder was opened for, in Application Support, out of the worker's reach: { opened: { <slug>:
    [sha256 of a need's text] } }. So `status` opens it once for a need, never on every ask (RK7, 4 December). */
export const fromYouFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "reel-kit-from-you.json");
const needKey = (text) => createHash("sha256").update(String(text)).digest("hex");
/** The record, { opened: {} } when there is none or it can't be read. */
function readFromYou(home) {
  try {
    const got = JSON.parse(readFileSync(fromYouFile(home), "utf8"));
    return got !== null && typeof got === "object" && got.opened !== null && typeof got.opened === "object" && !Array.isArray(got.opened) ? got : { opened: {} };
  } catch {
    return { opened: {} };
  }
}
/** Whether every one of `texts` is one the folder of the edit `slug` was opened for. */
const folderOpenedFor = (home, slug, texts) => {
  const had = readFromYou(home).opened[slug];
  return Array.isArray(had) && texts.every((text) => had.includes(needKey(text)));
};
/** Record that the folder of the edit `slug` was opened for `texts`, written whole; nothing it does can fail `status`. */
function markFolderOpened(home, slug, texts) {
  try {
    const record = readFromYou(home);
    const had = Array.isArray(record.opened[slug]) ? record.opened[slug] : [];
    record.opened[slug] = [...new Set([...had, ...texts.map(needKey)])].slice(-200);
    const file = fromYouFile(home);
    mkdirSync(dirname(file), { recursive: true });
    const writing = `${file}.${process.pid}.writing`;
    writeFileSync(writing, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
    renameSync(writing, file);
  } catch {
    // Opened again at the next ask.
  }
}

/** What is at the project's from-you/, looked at from the project itself (reel-kit-state.js pinned), with no link followed: "folder" (a
    folder of its own), "none", or "other" (a link, a file, or a project that can't be gone into). */
function fromYouThere(dir) {
  try {
    return pinned(dir, () => {
      try {
        return lstatSync("from-you").isDirectory() ? "folder" : "other";
      } catch (e) {
        return e.code === "ENOENT" ? "none" : "other";
      }
    });
  } catch {
    return "other";
  }
}

/** Whether the edit whose studio.json says `state` is marked rendering by a run that still runs (her chat's mark, or the render's own), by
    its pid and, when recorded, its start (reel-kit-render.js renderingBy). */
const renderingNow = (ctx, state) => renderingBy(state, (pid) => Boolean(ctx.alive?.(pid)), kitOf(ctx).startOf ?? processStart);

/** `status`'s line for an edit marked rendering (Jason, 4 Dec 2026): waiting for its turn until its render's run holds the Mac's lock,
    then what is left of the render's time (counted from when the lock was taken), or that it is taking longer than usual. */
function renderLine(ctx, record, edit, state) {
  const lock = macLock(ctx.home);
  const run = runningRun(ctx.home, "", ctx.alive, lock, kitOf(ctx).startOf ?? processStart);
  if (!run || run.pid !== state?.rendering?.pid) return EDIT_SAY.renderWaiting;
  const seconds = secondsOf(record, edit.key);
  let began;
  try {
    began = statSync(lock).mtimeMs;
  } catch {
    return EDIT_SAY.renderingNow;
  }
  if (seconds === null) return EDIT_SAY.renderingNow;
  const elapsed = Math.max(0, (ctx.now() - began) / 60000);
  const total = renderMinutes(seconds);
  return elapsed > total ? EDIT_SAY.renderingLate : EDIT_SAY.renderingLeft(leftSaid(total - elapsed));
}

/** An edit's line in `status`, by where it is: its state, and for a ready one, why a render would refuse it (renderWhy) or its last
    render's outcome (studio.json `state`, in the project `dir`). */
function stateLine(status, state = null, dir = null) {
  if (status === null) return EDIT_SAY.notHere;
  if (status.state === "queued") return EDIT_SAY.waiting;
  if (status.state === "working") return EDIT_SAY.working(status.step, status.minutesLeft);
  if (status.state === "stopped") return stoppedLine(status);
  if (status.state === "storyboard") return status.pageGo ? EDIT_SAY.pageGo : EDIT_SAY.storyboard;
  if (status.state === "ready") {
    const refused = dir === null ? "" : renderWhy(dir, state);
    if (refused) return refused;
    const last = state?.lastRender;
    if (last?.qa === "failed") return EDIT_SAY.renderFailed;
    if (last?.why === "record") return EDIT_SAY.renderUnrecorded;
    if (last?.why === "odd") return EDIT_SAY.renderOdd;
    if (last?.why === "planted") return EDIT_SAY.renderPlanted;
    if (last?.why === "waited") return EDIT_SAY.renderWaited;
    if (last?.why === "stopped") return EDIT_SAY.renderStopped;
    if (last && typeof last.why === "string" && last.why !== "") return EDIT_SAY.renderBroke;
    return EDIT_SAY.ready;
  }
  if (status.state === "rendered") {
    const changed = dir === null ? "" : renderedChanged(dir, state);
    if (changed) return changed;
    // A render again that failed is said as one, never as a new render (review of 0b74e0f6): the kept render's moments with it.
    const failed = failedAgain(state);
    if (failed) return EDIT_SAY.renderAgainFailed(failed, flaggedSeconds(state));
    return flaggedRender(state) ? EDIT_SAY.renderFrames(flaggedSeconds(state)) : EDIT_SAY.rendered;
  }
  if (status.state === "failed") return EDIT_SAY.failed;
  return EDIT_SAY.unread;
}

/** `reelkit status "<episode>"`: each of its edits, those waiting whose project is not made yet first, then each made one, with Reel
    Kit's NEEDS word for word and its from-you/ folder opened for them. Writes nothing but that folder. */
async function editStatus(ctx, words, h) {
  const got = h.episodeFor(ctx, words, { newerEnds: 1 });
  if (!got.found) return got.code;
  const { found, record } = got;
  const waiting = queuedOf(ctx.home, record.id, ctx.alive, kitOf(ctx).startOf ?? processStart);
  const edits = editsOf(ctx, found, record);
  const unstarted = startResults(ctx.home, found.name, record).filter((r) => !waiting.some((j) => j.key === r.key));
  if (!waiting.length && !edits.length && !unstarted.length) {
    ctx.say(EDIT_SAY.none);
    return 0;
  }
  for (const job of waiting) ctx.say(`${editSaid(job.key, job.mode)}: ${waitingWord(record, job.key, job.mode)}`);
  for (const result of unstarted) ctx.say(`${partSaid(result.key)}: ${EDIT_SAY.didNotStart(result.why)}`);
  for (const edit of edits) {
    const status = statusFor(ctx, edit.dir);
    const state = edit.dir === null ? null : readState(edit.dir);
    const shown = status && status.state === "storyboard" ? { ...status, pageGo: wentAhead(edit.dir) } : status;
    const rendering = renderingNow(ctx, state);
    const lines = rendering ? [renderLine(ctx, record, edit, state)]
      : status?.state === "working" ? workingLines(ctx, record, edit, status, state)
      : status?.state === "queued" ? [waitingWord(record, edit.key, edit.mode)]
      : [stateLine(shown, state, edit.dir)];
    ctx.say(`${editSaid(edit.key, edit.mode, edit.version)}: ${lines[0]}`);
    for (const line of lines.slice(1)) ctx.say(line);
    // For her chat alone: the edit's id, which every other edit word names it by (her skill's <edit>).
    if (edit.slug !== "") ctx.say(`${FOR_CLAUDE}${edit.slug}`);
    const needs = (status?.needs ?? []).filter((n) => n && typeof n.text === "string" && typeof n.beat === "string");
    if (!needs.length) continue;
    for (const need of needs) ctx.say(`  ${need.beat}: ${need.text}`);
    // The worker's line for an edit made without the cutout asks her for nothing to send (cutout-serve-1): no folder for it alone.
    const wanted = needs.filter((need) => !Object.values(CUTOUT_LEFT_OUT).includes(need.text)).map((need) => need.text);
    if (!wanted.length) continue;
    // Opened once for each need, then only named (RK7): opened again for a need it hasn't been opened for, or when she asks. Only once
    // the edit waits for her: while it is queued or made (a revise keeps its needs), openFromYou says so and opens nothing. A folder
    // named as opened is still the project's own folder, never a link (else it says it couldn't be opened); one taken away is made again.
    if (!isBusy(status) && edit.slug !== "" && folderOpenedFor(ctx.home, edit.slug, wanted)) {
      const there = fromYouThere(edit.dir);
      if (there === "folder") {
        ctx.say(EDIT_SAY.openedBefore);
        continue;
      }
      if (there === "other") {
        ctx.say(EDIT_SAY.noFolder);
        continue;
      }
    }
    const said = openFromYou(ctx, edit.dir, status);
    if (said === EDIT_SAY.dropIt && edit.slug !== "") markFolderOpened(ctx.home, edit.slug, wanted);
    ctx.say(said);
  }
  return 0;
}

/** The episode and the edit `<episode> <slug>` name: { found, record, edit, status }, or { code }, having said why. */
function editFor(ctx, words, h) {
  const got = h.episodeFor(ctx, [words[0]], { newerEnds: 1 });
  if (!got.found) return { code: got.code };
  const edit = editsOf(ctx, got.found, got.record).find((e) => e.slug !== "" && e.slug === words[1]);
  if (!edit) {
    ctx.say(EDIT_SAY.noSuchEdit);
    return { code: 1 };
  }
  return { found: got.found, record: got.record, edit, status: statusFor(ctx, edit.dir) };
}

/** `reelkit folder "<episode>" <slug>`: the edit's from-you/ folder opened in Finder, when she asks for it, as `status` opens it. */
async function folderCommand(ctx, words, h) {
  if (words.length !== 2) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  if (got.status === null) return refuse(ctx, EDIT_SAY.notHere);
  const said = openFromYou(ctx, got.edit.dir, got.status);
  ctx.say(said);
  return said === EDIT_SAY.dropIt ? 0 : 1;
}

/** `reelkit note "<episode>" <slug> <beat> "<text>"`: her note, as she said it, added to Reel Kit's notes file. */
async function noteCommand(ctx, words, h) {
  if (words.length !== 4) {
    ctx.say(h.help);
    return 2;
  }
  const [, , beat, text] = words;
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  if (got.status === null) return refuse(ctx, EDIT_SAY.notHere);
  if (!BEAT.test(beat)) return refuse(ctx, EDIT_SAY.beat);
  if (text.trim() === "") return refuse(ctx, EDIT_SAY.empty);
  if (text.length > NOTE_MOST) return refuse(ctx, EDIT_SAY.tooLong);
  // Only her go approves an edit (goCommand): a note that says only go is not one.
  if (beat === "all" && text.trim().toLowerCase() === "go") return refuse(ctx, EDIT_SAY.goNote);
  const why = addNote(got.edit.dir, { beat, text, at: new Date(ctx.now()).toISOString() });
  if (why) return refuse(ctx, why);
  ctx.say(EDIT_SAY.noted(beat));
  ctx.say(EDIT_SAY.afterNote);
  return 0;
}

const refuse = (ctx, why) => {
  ctx.say(why);
  return 1;
};

/** What an edit that is not waiting for her says when she asks of it what only a waiting one does. */
const notWaiting = (status) => (status === null ? EDIT_SAY.notHere : isBusy(status) ? EDIT_SAY.busy : status.state === "stopped" ? stoppedLine(status) : status.state === "failed" ? EDIT_SAY.failed : EDIT_SAY.noStoryboard);

/** `reelkit go "<episode>" <slug>`: her approval of the storyboard waiting for her, and `finalize` started. The only way finalize starts. */
async function goCommand(ctx, words, h) {
  if (words.length !== 2) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  const { found, edit } = got;
  // One at a time with the local page (underLocalLock), and the edit read as it is once this run holds that: a go or a page's
  // start given at the same moment has done its part by then, or does nothing.
  return underLocalLock(ctx, async () => {
    const status = statusFor(ctx, edit.dir);
    if (status?.state !== "storyboard") return refuse(ctx, notWaiting(status));
    // The local page, if it serves this edit, has done its work, and no job is started beside it: the worker writes the very
    // folder the page serves. It is closed before anything of her go is written, so that a page still up leaves the edit as it was.
    if (!(await closeLocal(ctx, kitOf(ctx).startOf ?? processStart, edit.dir))) return refuse(ctx, EDIT_SAY.pageStillUp);
    const at = new Date(ctx.now()).toISOString();
    const why = addNote(edit.dir, { beat: "all", text: "go", at });
    if (why) return refuse(ctx, why);
    try {
      writeState(edit.dir, { ...(readState(edit.dir) ?? {}), approved: { at } });
    } catch {
      return refuse(ctx, EDIT_SAY.notesUnread);
    }
    const pid = startJob(ctx, found, ["finalize", edit.slug]);
    if (!Number.isInteger(pid)) return refuse(ctx, EDIT_SAY.jobNoRun);
    markQueued(ctx, edit.dir, "finalize", pid, JOBS.finalize[0]);
    ctx.say(EDIT_SAY.approved(editSaid(edit.key, edit.mode, edit.version)));
    return 0;
  });
}

/** `reelkit revise "<episode>" <slug>`: `revise` started with her notes since the last version. */
async function reviseCommand(ctx, words, h) {
  if (words.length !== 2) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  const { found, edit } = got;
  // One at a time with the local page and her go (underLocalLock), the edit read as it is once this run holds that.
  return underLocalLock(ctx, async () => {
    const status = statusFor(ctx, edit.dir);
    // Its render is building from this very edit: a revise now would be taken for the render's, or the render's for it.
    if (renderingNow(ctx, readState(edit.dir))) return refuse(ctx, EDIT_SAY.renderBusy);
    // A rendered edit is never changed by Reel Kit: further changes are a new edit of the same part (a new version, `start`).
    if (status?.state === "rendered") return refuse(ctx, EDIT_SAY.renderedNew(edit.key));
    if (status?.state !== "storyboard" && status?.state !== "ready") return refuse(ctx, notWaiting(status));
    const kept = keptInApp(ctx, edit);
    if (kept) return refuse(ctx, kept);
    const notes = readNotes(edit.dir);
    if (notes === null) return refuse(ctx, EDIT_SAY.notesUnread);
    const used = readState(edit.dir)?.notesUsed;
    const since = notes.slice(Number.isInteger(used) && used >= 0 ? used : 0).filter(isChange);
    if (!since.length) return refuse(ctx, EDIT_SAY.noNotes);
    // The storyboard is being made again: a local page of this one would show the old, and no job is started beside it (the
    // worker writes the very folder the page serves).
    if (!(await closeLocal(ctx, kitOf(ctx).startOf ?? processStart, edit.dir))) return refuse(ctx, EDIT_SAY.pageStillUp);
    const pid = startJob(ctx, found, ["revise", edit.slug]);
    if (!Number.isInteger(pid)) return refuse(ctx, EDIT_SAY.jobNoRun);
    markQueued(ctx, edit.dir, "revise", pid, JOBS.revise[0]);
    ctx.say(EDIT_SAY.revising(editSaid(edit.key, edit.mode, edit.version), since.length));
    return 0;
  });
}

/** Why Reel Kit may no longer change the edit (plan Task 17), in her words, or "": changed since finalize (in the app, or by anything else),
    in the render's own line (RENDER_SAY.changed), or holding what no fingerprint is made of (a link), said as no changes made
    (EDIT_SAY.oddNoChange); or opened in the HyperFrames app by Studio (the worker's wasOpened), which is the app's from then on, changed or
    not. Either way further Reel Kit changes are a new version of the part (`start`). */
function keptInApp(ctx, edit) {
  const state = readState(edit.dir);
  const name = typeof state?.name === "string" && state.name.trim() !== "" ? state.name : "This edit";
  const change = changedInApp(edit.dir, state);
  // In the words of a change she asked for: nothing was rendered, nor changed.
  if (change === "odd") return EDIT_SAY.oddNoChange;
  if (change === "changed") return RENDER_SAY.changed(name);
  return edit.slug !== "" && wasOpened(ctx.home, edit.slug) ? EDIT_SAY.openedNoChange(name) : "";
}

/** `reelkit resume "<episode>" <slug>`: a stopped job started again from its step. */
async function resumeCommand(ctx, words, h) {
  if (words.length !== 2) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  const { found, edit, status } = got;
  if (status === null) return refuse(ctx, EDIT_SAY.notHere);
  if (status.state !== "stopped") return refuse(ctx, isBusy(status) ? EDIT_SAY.busy : EDIT_SAY.notStopped);
  const pid = startJob(ctx, found, ["resume", edit.slug]);
  if (!Number.isInteger(pid)) return refuse(ctx, EDIT_SAY.jobNoRun);
  markQueued(ctx, edit.dir, readState(edit.dir)?.job, pid);
  ctx.say(EDIT_SAY.resuming(editSaid(edit.key, edit.mode, edit.version)));
  return 0;
}

// --- Her storyboard in the side panel (plan Task 12) ---

/** What `reelkit storyboard` says: her lines in her words, and the lines for her chat marked FOR_CLAUDE. */
export const STORYBOARD_SAY = Object.freeze({
  first: (said) => `The storyboard of ${said} is ready for the side panel. Leave a note on any beat there, or say "go" when it's right.`,
  again: (said) => `The storyboard of ${said} goes to its same page in the side panel. Leave a note on any beat there, or say "go" when it's right.`,
  notStaged: "The storyboard couldn't be made ready to show: ask Jason.",
  unread: "The list of storyboards on this Mac couldn't be read: ask Jason.",
  local: "Your storyboard is open on this Mac.",
  localHow: `Leave a note on any beat there, and press "Looks good: render it" when it's right.`,
  localFailed: "Your storyboard couldn't be opened on this Mac: ask Jason.",
});
/** How a line for her chat, not for her, starts: storyboard-opening.js's, given on from here. Its publishLine, the line for her chat that
    says the exact publish of a staged page, is the one `prompts page` prints too. */
export { FOR_CLAUDE };

/** The page's title: the edit's own title, as studio.json keeps it, with ": storyboard" after it. */
const pageTitle = (state) => (typeof state?.title === "string" && state.title.trim() && state.title.length <= 120 ? `${state.title.trim()}: storyboard` : "Reel Kit storyboard");

/** `reelkit storyboard "<episode>" <slug> [local]`: the edit's newest storyboard staged in her folder (storyboard-opening.js stagePage), and,
    for her chat, the exact publish to make (publishInput), or in her chat in the app the page shown beside the chat (chat-page.js); or, with
    `local`, Reel Kit's own local page started. Only for a storyboard that
    waits for her (or an edit built and ready): never while it is being made. */
async function storyboardCommand(ctx, words, h) {
  const local = words.length === 3 && words[2] === "local";
  if (words.length !== 2 && !local) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  const { record, edit, status } = got;
  // The local page reads the edit's state itself, once it holds the Mac's lock for the page.
  if (local) return localPage(ctx, edit);
  if (status?.state !== "storyboard" && status?.state !== "ready") return refuse(ctx, notWaiting(status));
  // The title is read first: reading it goes into the project too, and a pin is never taken inside another.
  const title = pageTitle(readState(edit.dir));
  // Staged from the project as Studio goes into it (pinned), as a change's style board is (reel-kit-style-chat.js show): the project is
  // in the worker's write root, so something an edit left could move it away and put another folder, or a link to one, at its path.
  // Inside, the folder the process is in is taken twice: what it is (its device and inode) and where it is now (its real path).
  // stagePage reads the storyboard by that path, and first looks at what the path leads to: when that is no longer this very folder,
  // nothing is staged. A project whose path is a link, or no folder, is not gone into, and nothing is staged either.
  try {
    pinned(edit.dir, () => {
      const here = statSync(".");
      stagePage(ctx.home, studioFolder(ctx.home), { from: join(realpathSync.native("."), "storyboard"), holder: `${here.dev}:${here.ino}`, slug: edit.slug, kind: "storyboard", episode: record.id, title });
    });
  } catch {
    return refuse(ctx, STORYBOARD_SAY.notStaged);
  }
  const page = pageOf(ctx.home, edit.slug);
  if (!page) return refuse(ctx, STORYBOARD_SAY.unread);
  // Shown: the Mac is not quiet for the hour after (seam-7), as Studio can't see the side panel. A note that can't be written leaves
  // the chat's ten minutes alone to hold it.
  noteShown({ home: ctx.home, now: ctx.now() });
  // In her chat in the app the storyboard is shown beside the chat (chat-page.js): nothing is published.
  const env = ctx.deps.env || process.env;
  if (inAppChat(env)) {
    const asked = askStaged(ctx.home, page.id, { env, now: ctx.now() });
    if (asked === null) return refuse(ctx, STORYBOARD_SAY.unread);
    if (!(await shownBeside(ctx.home, asked, { env, limit: ctx.deps.pageLimit }))) return refuse(ctx, PAGE_WORDS.pageFault);
    ctx.say(PAGE_WORDS.boardOpen.replace("<edit>", editSaid(edit.key, edit.mode, edit.version)));
    return 0;
  }
  ctx.say(publishLine(page));
  ctx.say((page.url ? STORYBOARD_SAY.again : STORYBOARD_SAY.first)(editSaid(edit.key, edit.mode, edit.version)));
  return 0;
}

/** The local page's port, address and record: one at a time on this Mac. */
const LOCAL_URL = PAGE_URL;
// The record is busy.js's to name and read: the quiet check reads it too (seam-7).
const localFile = localPageFile;
const localLog = (home) => join(home, "Library", "Application Support", "BRIMM Video", "storyboard-local.log");
/** The sandbox-exec profile the local page runs in (reel-kit-profile.js pageProfile), written whole before each start, in Studio's own
    place, out of any worker's reach. */
const localProfile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "storyboard-local.sb");

/** Start Reel Kit's own local page (KIT/storyboard/serve.py) for the edit, detached, in Reel Kit's environment, on 127.0.0.1:8765 alone
    (serve.py serves no other address), the one running before it stopped first; open it in her browser once it says it is up. Her notes on
    it land in Reel Kit's notes file, as `reelkit note` writes them. Used wherever a publish isn't possible.
    It runs under Studio's own sandbox, never bare (reel-kit-page.js pageStart, which the RK21 harness starts the page through too):
    what it serves is the worker's making, Python's http.server follows links, and her browser has the network. The profile reads the
    storyboard folder by its real path and writes its notes file alone, so a link out of the folder is refused whenever it is made;
    and before the start the folder is looked over, and refused when anything in it is a link, a file with a second name, or no file
    or folder at all. And serve.py runs behind Studio's guard (tool/reel-kit/serve-guard.py): a request for any address but the
    page's own, and a note that is not JSON from the page itself, never reach it; without the guard in this checkout nothing starts. */
async function localPage(ctx, edit) {
  // One at a time on this Mac (underLocalLock): a page is closed, started and recorded, and her go or a revise closes its edit's
  // page and starts its job, with no other of those in between. The edit is read as it is once this run holds that: after a go
  // given at the same moment its job is queued, and no page is started beside a job.
  return underLocalLock(ctx, async () => {
    const status = statusFor(ctx, edit.dir);
    if (status?.state !== "storyboard" && status?.state !== "ready") return refuse(ctx, notWaiting(status));
    const kit = kitOf(ctx);
    const unready = notReady(ctx);
    if (unready) return refuse(ctx, unready);
    // The sandbox program is macOS's own on a Mac, a test's stand-in in a test (a test never gets macOS's own).
    const start = pageStart({
      home: ctx.home, dir: edit.dir, checkout: ctx.checkout ?? thisCheckout(), facts: kit.facts ?? factsOf(ctx.home, ctx.settings, {}),
      sandboxExec: kit.sandboxExec ?? SANDBOX_EXEC, profileFile: localProfile(ctx.home), base: { HOME: ctx.home, LANG: process.env.LANG }
    });
    if (start.why) return refuse(ctx, start.why === "kit" ? EDIT_SAY.notSetUp : STORYBOARD_SAY.localFailed);
    const startOf = kit.startOf ?? processStart;
    // One local page at a time: the one before it is closed first. While that one can't be told, or won't go, no new page is
    // started: a new page's record would take the place of the old one's, and the page still up would be one no record names, never
    // stopped again, with her go's job started beside it. Its record stays as it is.
    if (!(await closeLocal(ctx, startOf))) return refuse(ctx, STORYBOARD_SAY.localFailed);
    let pid;
    let out;
    try {
      mkdirSync(dirname(localLog(ctx.home)), { recursive: true });
      out = openSync(localLog(ctx.home), "w", 0o600);
      const child = spawn(start.program, start.args, { detached: true, stdio: ["ignore", out, out], env: start.env, cwd: "/" });
      child.on("error", () => {});
      child.unref();
      pid = child.pid;
    } catch {
      pid = undefined;
    } finally {
      if (out !== undefined) closeSync(out);
    }
    if (!Number.isInteger(pid)) return refuse(ctx, STORYBOARD_SAY.localFailed);
    // The page's record: its pid and when it started, by which alone it is known again and stopped (at her go, at a revise, at the
    // next page). A page with no such record could never be stopped, and a job would be started beside it: so when its start can't
    // be read, or the record can't be written, it is ended here and now, while its number is surely still its own (this run started
    // it a moment ago and has not yet seen it end), and nothing is opened.
    const began = startOf(pid);
    let kept = typeof began === "string";
    if (kept) {
      try {
        writeWhole(localFile(ctx.home), `${JSON.stringify({ pid, start: began, dir: edit.dir, at: new Date(ctx.now()).toISOString() })}\n`);
      } catch {
        kept = false;
      }
    }
    if (!kept) {
      for (const target of [-pid, pid]) {
        try {
          process.kill(target, "SIGKILL");
        } catch {
          // Gone already.
        }
      }
      return refuse(ctx, STORYBOARD_SAY.localFailed);
    }
    const up = `Storyboard: ${LOCAL_URL}`;
    const until = Date.now() + (kit.serveWaitMs ?? 5000);
    while (Date.now() < until) {
      let text = "";
      try {
        text = readCapped(localLog(ctx.home), 1 << 20) ?? "";
      } catch {
        text = "";
      }
      if (text.split("\n").some((line) => line.startsWith(up))) {
        // Shown: the hour after holds the Mac from being quiet too, beside the page itself while it is up (seam-7).
        noteShown({ home: ctx.home, now: ctx.now() });
        (kit.open ?? ((url) => spawnSync("/usr/bin/open", [url], { encoding: "utf8", timeout: 10000 })))(LOCAL_URL);
        ctx.say(STORYBOARD_SAY.local);
        ctx.say(STORYBOARD_SAY.localHow);
        return 0;
      }
      if (!ctx.alive(pid)) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await closeLocal(ctx, startOf);
    return refuse(ctx, STORYBOARD_SAY.localFailed);
  });
}

/** The Mac's one lock for its local page, beside the page's record. */
const localLock = (home) => join(home, "Library", "Application Support", "BRIMM Video", "storyboard-local.lock");

/** A test's way in (as reel-kit-state.js pinHooks): `beforeLock`, awaited by a run that is about to take the local page's lock,
    so that a test can let another command run whole in that moment. Null outside a test. */
export const localHooks = { beforeLock: null };

/** Run `fn` while this run holds the Mac's lock for the local page, and give what it gives; or, while another run holds it, say so
    in her words (EDIT_SAY.pageBusy) and give 1, having run nothing. When the lock can't be made at all (its folder or its file can't
    be written: no other run is in the way, and saying it again won't help), say that in a line of its own that sends her to Jason
    (EDIT_SAY.pageNoLock), and give 1, having run nothing. Three things take it, so that no two of them are ever under
    way at once: a local page's start (the page before it closed, the new one started and recorded), her go, and a revise (each
    closes its edit's page, then starts its job and marks it queued). Without it, two starts at one moment left a page that no
    record names, and a go beside a start left a page serving the folder its job writes. A lock a run that died left is taken
    over (detached.js takeEpisodeLock), also when its number is another process's by now (detached.js holdsLock: a number is used
    again, and a run that died holding the lock would otherwise hold it for as long as whatever got its number lives, and her go, the
    one way an edit is built, would be told to wait for ever). */
async function underLocalLock(ctx, fn) {
  if (localHooks.beforeLock) await localHooks.beforeLock();
  const lock = localLock(ctx.home);
  let held;
  try {
    mkdirSync(dirname(lock), { recursive: true });
    held = takeEpisodeLock(lock, "reelkit storyboard local", ctx.alive, { startOf: kitOf(ctx).startOf ?? processStart });
  } catch {
    return refuse(ctx, EDIT_SAY.pageNoLock);
  }
  if (!held?.taken) return refuse(ctx, EDIT_SAY.pageBusy);
  try {
    return await fn();
  } finally {
    releaseEpisodeLock(lock, held.text);
  }
}

/** When this Mac last started, from what `sysctl -n kern.boottime` prints: busy.js's, which reads the page's record too. */
export { bootTimeOf } from "./busy.js";

/** What this Mac's record says of its local page, against the processes now: busy.js localPageNow, by which the quiet check reads it
    too (seam-7), with this run's `alive`, `startOf` and the kit's `bootedAt` (a test's) or the system's own. With `dir`, of the page
    that serves that edit. { state: "none" }, { state: "it", pid, start } or { state: "unknown" }, as localPageNow says. */
function localNow(ctx, startOf, dir) {
  return localPageNow({ home: ctx.home, alive: ctx.alive, startOf, bootedAt: kitOf(ctx).bootedAt ?? macStarted, dir });
}

/** Close the local page this Mac started last, when it is surely that process still (localNow): nothing else is ever signalled. With
    `dir`, only when it serves that edit. It was started in a group of its own, and the group is stopped with it, so that nothing
    the page's program started is left: asked first (SIGTERM), then, when it has not gone in `pageGraceMs`, killed, only while it is
    surely still the page's (reel-kit-hf.js stopCall, as a HyperFrames call another runner left is stopped). Then it waits until
    nothing is left in that group, for `pageGoneMs` at most by the clock (a test's `pageClock`, or the Mac's own): not by the number
    of looks, as each look asks `ps`, which can take seconds on a loaded Mac while her go, a revise or a new page waits for the lock.
    Resolves whether no such page is up any more: false when something of it is still there after all that, and when it can't be
    told whether one is up (localNow's unknown). */
async function closeLocal(ctx, startOf, dir) {
  const now = localNow(ctx, startOf, dir);
  if (now.state !== "it") return now.state === "none";
  const kit = kitOf(ctx);
  const wait = kit.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const kill = kit.pageKill ?? ((target, signal) => process.kill(target, signal));
  // `ps` as stopping asks it (a test's stand-in: `pagePs`, a name of its own, so that a stand-in for another command's runs is
  // never taken for it).
  const ps = kit.pagePs ?? spawnSync;
  // The record's start goes with it: a number that is another process's by stopCall's own first look is not the page, and nothing
  // of it is signalled.
  await stopCall(now.pid, { grace: kit.pageGraceMs ?? 3000, gone: () => !ctx.alive(now.pid), wait, run: ps, start: now.start, child: false, kill });
  const clock = kit.pageClock ?? Date.now;
  const until = clock() + (kit.pageGoneMs ?? 2000);
  for (;;) {
    const rows = processesNow(ps);
    if (rows !== null) {
      // Its number is another process's now: the page went, and the number was given again.
      const leader = rows.find((row) => row.pid === now.pid);
      if (leader !== undefined && leader.start !== now.start) return true;
      if (!rows.some((row) => row.group === now.pid)) return true;
    }
    if (clock() >= until) return false;
    await wait(50);
  }
}

/** `reelkit render "<episode>" <slug>`: the render of an edit finalize left ready, started detached, after renderWhy (an edit changed in
    HyperFrames since is refused in her words: hers to export from the app). Marked `rendering` with the pid of the run it started, before
    her chat is answered, so that a second ask waits; the run takes the mark for its own. */
async function renderCommand(ctx, words, h) {
  if (words.length !== 2) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  const { found, edit, status } = got;
  if (status === null) return refuse(ctx, EDIT_SAY.notHere);
  const state = readState(edit.dir);
  if (renderingNow(ctx, state)) return refuse(ctx, EDIT_SAY.renderBusy);
  if (isBusy(status)) return refuse(ctx, EDIT_SAY.busy);
  if (status.state === "stopped") return refuse(ctx, stoppedLine(status));
  if (status.state === "failed") return refuse(ctx, EDIT_SAY.failed);
  const why = renderWhy(edit.dir, state);
  if (why) return refuse(ctx, why);
  const pid = startJob(ctx, found, ["render", edit.slug]);
  if (!Number.isInteger(pid)) return refuse(ctx, EDIT_SAY.renderNoRun);
  try {
    const start = (kitOf(ctx).startOf ?? processStart)(pid);
    writeState(edit.dir, { ...(readState(edit.dir) ?? {}), rendering: { pid, ...(typeof start === "string" ? { start } : {}), at: new Date(ctx.now()).toISOString() } });
  } catch {
    // The run marks it itself as it starts.
  }
  ctx.say(EDIT_SAY.rendering(editSaid(edit.key, edit.mode, edit.version)));
  const seconds = secondsOf(got.record, edit.key);
  if (seconds !== null) ctx.say(EDIT_SAY.renderTakes(leftSaid(renderMinutes(seconds))));
  return 0;
}

/** The detached half's `render <slug>`: renderReelKit (or a test's `render`), which waits for the Mac's worker lock and asks renderWhy again
    inside it. */
async function renderNow(ctx, { found, record }, [slug, ...more], h) {
  const edit = more.length ? null : editsOf(ctx, found, record).find((e) => e.slug !== "" && e.slug === slug);
  if (!edit || edit.dir === null) {
    ctx.say(h.help);
    return 2;
  }
  const kit = kitOf(ctx);
  const render = kit.render ?? renderReelKit;
  const given = Object.fromEntries(["run", "startOf", "wait", "every", "waitMost", "limit", "grace", "facts"].filter((k) => kit[k] !== undefined).map((k) => [k, kit[k]]));
  // The sandbox program is always handed on: macOS's own on a Mac, a test's stand-in in a test (renderReelKit takes none by default).
  const ended = await render(ctx, { dir: edit.dir, entry: edit.entry }, { alive: ctx.alive, log: (line) => ctx.say(line), sandboxExec: kit.sandboxExec ?? SANDBOX_EXEC, ...given });
  // A render kept with moments Studio's look flagged says them, at its end and in its banner (Jason, 4 Dec 2026).
  const flagged = ended.ok && Array.isArray(ended.frames) && ended.frames.length ? ended.frames : null;
  const why = flagged ? RENDER_SAY.frames(flagged) : ended.why;
  ctx.say(`Reel Kit's render of ${slug} ${ended.ok ? "is done" : "made nothing to keep"}.${why ? ` ${why}` : ""}`);
  if (renderEndedBadly(ended)) tellEnded(ctx, h, found.name, edit.key, EDIT_SAY.endedRender);
  if (ended.ok) tellEnded(ctx, h, found.name, edit.key, (k, title) => (flagged ? EDIT_SAY.renderedFramesEdit(k, edit.mode, title, flagged) : EDIT_SAY.renderedEdit(k, edit.mode, title)), EDIT_SAY.renderedSomewhere);
  return ended.ok ? 0 : 1;
}

// --- Her edit in the HyperFrames app (plan Task 17, and Task 18's version line) ---

/** Where the look before an open says what it found, beside the worker's own records: the lines hold paths, so they are never hers. */
const appLogFile = (home, slug) => join(home, "Library", "Application Support", "BRIMM Video", "reel-kit-worker", `${slug}.app.log`);
/** The notes for the app's agent, in the edit's public/. */
const NOTES = Object.freeze(["public/CLAUDE.md", "public/AGENTS.md"]);

/** Whether `public/` is a folder of the project's own, reached by no link: the app is asked for it, and the notes are written in it. */
function ownPublic(dir) {
  try {
    const at = join(dir, "public");
    return lstatSync(at).isDirectory() && realpathSync.native(at) === join(realpathSync.native(dir), "public");
  } catch {
    return false;
  }
}

/** The app's version as this Mac's copies say it (app-version.js readAppVersion, plutil given five seconds each), once per open, and
    the line she reads about it: { seen, line }. `was` is the version this very project was last opened with (its studio.json `app`),
    "" at its first open: the line says the app was updated since this project was last opened only when `was` and the version now are
    both known and differ, so it is never said at a project's first open, nor of another project's open. The Mac's own record of the
    last version seen (noteAppVersion) is kept as well, once per open, and its answer is not the line's. A version that can't be read or
    noted says nothing and stops nothing. */
function appVersionNow(ctx, was) {
  let seen = { version: "", build: "", copies: [] };
  try {
    seen = readAppVersion({ home: ctx.home, ...(kitOf(ctx).plutil ? { run: kitOf(ctx).plutil } : {}) });
  } catch {
    return { seen, line: "" };
  }
  try {
    noteAppVersion(ctx.home, seen);
  } catch {
    // The Mac's record waits for the next open; the project's own is what the line is said from.
  }
  const changed = typeof was === "string" && was !== "" && seen.version !== "" && was !== seen.version;
  return { seen, line: changed ? appVersionLine({ was, now: seen.version, copies: seen.copies }) : "" };
}

/** `reelkit app "<episode>" <slug>`: the edit opened in the HyperFrames app, on its public/, Reel Kit's HyperFrames project. In this order:
    - the episode through the gate (edit.js), then appWhy again: never a session, cleared or not, nor any record the gate holds (Decision
      9: the app transcribes every video it opens, in the cloud);
    - only an edit finalize left ready (after her go), or rendered; one queued, at work, stopped, failed or at its storyboard is refused in
      its own line; changed since in the app, it opens all the same: it is hers to go on with there; while a render of it runs
      (renderingBy), nothing is opened, in one line (EDIT_SAY.appRendering);
    - a Mac set up for the app (settings.js appOf) with the pinned command line (hyperframes.js cliPath), and a public/ of the project's own;
    - the look over the project for Studio's own names (the worker's sweepProject), immediately before the app is asked: each Studio did
      not note is set aside, its lines in `<slug>.app.log`, and the app is not asked (EDIT_SAY.appFound). The app's own public/.claude/
      is let be once Studio has opened the project (`opened`, the worker's wasOpened), and never before;
    - public/CLAUDE.md and public/AGENTS.md written whole (reelKitNotes), each noted as Studio's (noteOwnFile): in a project Studio has
      opened, also over the app's agent's own changes to them, which the look lets be (reel-kit-worker-own.js appsOwn);
    - the app asked by the pinned command line's `open` (app.js openOnly), which says what came of it, and the buttons line;
    - once it opened: Studio's mark (markOpened, out of the project), where to export when this Mac picked a folder, the app's version
      read and noted once (appVersionNow) with its line when it differs from the one this project was last opened with, the version in studio.json (`app`: { version, build, opened }),
      and the record's entry with the time it opened and its state `opened` (from `made`, never back). Resolves 0 when the app opened and
      the record was written, 1 otherwise. */
async function appCommand(ctx, words, h) {
  if (words.length !== 2) {
    ctx.say(h.help);
    return 2;
  }
  const got = editFor(ctx, words, h);
  if (got.code !== undefined) return got.code;
  const { found, record, edit, status } = got;
  const why = appWhy({ record, held: Boolean(found.held) });
  if (why) return refuse(ctx, why);
  if (status === null) return refuse(ctx, EDIT_SAY.notHere);
  if (isBusy(status)) return refuse(ctx, EDIT_SAY.busy);
  if (status.state === "stopped") return refuse(ctx, stoppedLine(status));
  if (status.state === "failed") return refuse(ctx, EDIT_SAY.failed);
  if (status.state !== "ready" && status.state !== "rendered") return refuse(ctx, EDIT_SAY.appNotBuilt);
  // Its render reads the project while it runs, and brings its file in at the end: the app waits until it is done.
  if (renderingNow(ctx, readState(edit.dir))) return refuse(ctx, EDIT_SAY.appRendering);
  if (!appOf(ctx.settings)) return refuse(ctx, APP_NOT_SET_UP);
  const given = ctx.deps?.app ?? {};
  const cli = given.cli ?? cliPath(ctx.home);
  if (!existsSync(cli)) return refuse(ctx, EDIT_SAY.appNoCommandLine);
  if (edit.slug === "" || !ownPublic(edit.dir)) return refuse(ctx, EDIT_SAY.appOdd);

  const lines = [];
  const look = sweepProject(ctx.home, edit.slug, edit.dir, { said: `Before ${edit.slug} was opened in HyperFrames`, log: (line) => lines.push(line), opened: wasOpened(ctx.home, edit.slug) });
  if (lines.length) {
    try {
      mkdirSync(dirname(appLogFile(ctx.home, edit.slug)), { recursive: true });
      appendFileSync(appLogFile(ctx.home, edit.slug), lines.map((line) => `${new Date(ctx.now()).toISOString()} ${line}\n`).join(""));
    } catch {
      // What was set aside is in its place for Jason all the same.
    }
  }
  if (look.planted.length) return refuse(ctx, EDIT_SAY.appFound);

  const state = readState(edit.dir) ?? {};
  try {
    // No design file is read for the notes: the edit's look is her own Reel Kit style, so the brand rule names the design built into
    // Studio (project.js sharedRules says why).
    const notes = reelKitNotes({ key: edit.key, name: edit.entry.name, mode: edit.mode, version: edit.version });
    for (const rel of NOTES) {
      // Written in the project's own folder for it, gone into from the project itself (pinned): never where a link leads.
      const folders = rel.split("/");
      const name = folders.pop();
      // What the file is, for Studio's note of it, is taken there too, by its own name: the note is of the file just written.
      const facts = pinned(edit.dir, () => {
        writeFileWhole(name, notes);
        return ownFacts(name);
      }, { into: folders });
      noteOwnFile(ctx.home, edit.slug, edit.dir, rel, facts);
    }
  } catch {
    return refuse(ctx, EDIT_SAY.appNotes);
  }

  const env = ctx.deps?.env || process.env;
  const read = openOnly(ctx, { record, dir: join(edit.dir, "public") }, { cli, env, ...(given.spawn ? { spawn: given.spawn } : {}), ...(given.node ? { node: given.node } : {}), ...(given.chat ? { chat: given.chat } : {}) });
  if (!read.opened) return 1;
  const now = new Date(ctx.now());
  try {
    markOpened(ctx.home, edit.slug, now.toISOString());
  } catch {
    // The record says it opened. Without the mark a later worker run on it fails closed at its first look, which sets aside the app's
    // public/.claude/ as not Studio's, and the next open is refused until that is done.
  }
  const into = exportsWords(ctx.settings, ctx.home);
  if (into) ctx.say(`Export it on This Mac, into ${into}.`);
  const { seen, line } = appVersionNow(ctx, typeof state.app?.version === "string" ? state.app.version : "");
  if (line) ctx.say(line);
  try {
    const was = readState(edit.dir) ?? state;
    const opened = Array.isArray(was.app?.opened) ? was.app.opened : [];
    writeState(edit.dir, { ...was, app: { version: seen.version, build: seen.build, opened: [...opened, now.toISOString()] } });
  } catch {
    // The version is said and kept as the last one seen; the project's record of it waits for the next open.
  }
  // The record is read again: a job's entry may have been written meanwhile.
  const fresh = h.episodeFor({ ...ctx, say: () => {} }, [found.name], { newerEnds: 1 });
  if (!fresh.found) return refuse(ctx, EDIT_SAY.notWritten);
  const projects = Array.isArray(fresh.record.app?.projects) ? fresh.record.app.projects : [];
  const at = localStamp(now);
  const updated = projects.map((p) => (p === null || typeof p !== "object" || !byReelKit(p) || p.key !== edit.key || p.version !== edit.version ? p : {
    ...p, opened: [...(Array.isArray(p.opened) ? p.opened : []), at], handover: Boolean(p.handover) || read.handedOver, state: p.state === "made" ? "opened" : p.state
  }));
  return (await h.save(ctx, { ...fresh.found, record: fresh.record }, { ...fresh.record, app: { ...fresh.record.app, projects: updated } }, "")) === 0 ? 0 : 1;
}

/** What runJob is given, from a test's stand-ins (ctx.deps.reelKit) where it gives them, and the run's log. */
function jobDeps(ctx, more = {}) {
  const kit = kitOf(ctx);
  const given = Object.fromEntries(["claude", "startOf", "wait", "every", "waitMost", "limit", "grace", "facts", "run", "scaffoldDeps", "claudeTmp"].filter((k) => kit[k] !== undefined).map((k) => [k, kit[k]]));
  // The sandbox program is always handed on: macOS's own on a Mac, a test's stand-in in a test (runJob takes none by default).
  return { alive: ctx.alive, log: (line) => ctx.say(line), sandboxExec: kit.sandboxExec ?? SANDBOX_EXEC, ...given, ...more };
}

/** The line her `status` says for a start that never made its project: the run's own words when it said a sentence, else to ask Jason. */
const startWhyOf = (why) => (typeof why === "string" && /[.?!]$/.test(why) ? why : "Ask Jason.");

/** The detached half's `start <key> <mode> <queue id>`: the queued job of a new edit, its project made inside the Mac's worker lock and its
    entry written into the record there (entryOf, with what the record checks a project by: `from` and `workingCopy`). */
async function startNow(ctx, { found, record }, [key, mode, id, ...more], h) {
  const cutRetakes = more.length === 1 && more[0] === CUT_RETAKES;
  if (cutRetakes) more = [];
  if (more.length || !/^(?:main|reel [1-9]\d*)$/.test(String(key)) || !MODES.includes(mode) || typeof id !== "string" || id === "") {
    ctx.say(h.help);
    return 2;
  }
  const reel = key === "main" ? null : (Array.isArray(record.reels) ? record.reels : []).find((r) => r?.n === Number(key.slice(5)));
  const title = key === "main" ? record.name?.text : reel?.title;
  const make = kitOf(ctx).scaffold ?? scaffold;
  const made = async (c, spec, deps) => {
    // Inside the Mac's lock, after however long the job waited: the episode is found again through the gate, and the start judged again
    // on the record as it is now (its own queue entry left out), so that a video corrected to a session, held as one, or given a
    // HyperFrames project of the part while it waited is never copied or made. scaffold is given that record.
    const heard = [];
    const again = h.episodeFor({ ...ctx, say: (line) => heard.push(line) }, [found.name], { newerEnds: 1 });
    if (!again.found) {
      for (const line of heard) ctx.say(line);
      return { why: heard.at(-1) ?? EDIT_SAY.notWritten };
    }
    const reelNow = key === "main" ? null : (Array.isArray(again.record.reels) ? again.record.reels : []).find((r) => r?.n === Number(key.slice(5)));
    const why = startWhy({
      record: again.record, key, mode, title: key === "main" ? again.record.name?.text : reelNow?.title, home: ctx.home, folder: again.found.name,
      held: Boolean(again.found.held), alive: ctx.alive, startOf: kitOf(ctx).startOf ?? processStart, queued: id
    });
    if (why) return { why };
    const done = await make(c, { ...spec, found: again.found, record: again.record, ...(key === "main" ? { title: again.record.name?.text } : { title: reelNow?.title }) }, deps);
    if (!done || typeof done.dir !== "string") return done;
    // Her choice of takes is recorded on the edit, so that every later job of it (a carry on, her notes, her go) keeps it.
    try {
      writeState(done.dir, { ...(readState(done.dir) ?? {}), takes: cutRetakes ? "cut" : "keep" });
    } catch {
      return { why: EDIT_SAY.notWritten };
    }
    // The record is read again: another job's entry may have been written while this one waited.
    const fresh = h.episodeFor(ctx, [found.name], { newerEnds: 1 });
    if (!fresh.found) return { why: EDIT_SAY.notWritten };
    const now = fresh.record;
    const entry = entryOf({ key, name: done.name, mode, version: done.version, at: localStamp(new Date(ctx.now())), machine: ctx.machine, fromSuggestion: reel ? reel.n : null, from: done.from, workingCopy: done.workingCopy });
    const app = { toolchain: now.app?.toolchain ?? HF_PIN.version, ...now.app, projects: [...(Array.isArray(now.app?.projects) ? now.app.projects : []), entry] };
    // The Reel is marked picked in the same save, as opening one in the app marks it (app-reel.js picked), so that a reading again or a
    // kind corrected never replaces or removes the Reel this edit's `reel n` names.
    const next = reel ? picked(reel.n)({ ...now, app }) : { ...now, app };
    if ((await h.save(ctx, { ...fresh.found, record: now }, next, "")) !== 0) return { why: EDIT_SAY.notWritten };
    clearStart(ctx.home, found.name, key);
    return done;
  };
  const ended = await runJob(ctx, { job: "edit", episode: record.id, key, version: null, mode, queued: id, make: { found, record, key, mode, title } }, jobDeps(ctx, { scaffold: made }));
  if (ended.dir === null) {
    try {
      writeFileWhole(startResultFile(ctx.home, found.name, key), `${JSON.stringify({ key, why: ended.why === "waited" ? EDIT_SAY.waited : startWhyOf(ended.why), at: new Date(ctx.now()).toISOString() })}\n`);
    } catch {
      // Said in the log alone, then.
    }
  }
  ctx.say(`Reel Kit's edit of ${key} ended ${ended.state}${ended.why ? ` (${ended.why})` : ""}.`);
  if (editEndedBadly(ended)) tellEnded(ctx, h, found.name, key, EDIT_SAY.endedEdit);
  if (ended.state === "storyboard") tellEnded(ctx, h, found.name, key, (k, title) => EDIT_SAY.readyEdit(k, mode, title), EDIT_SAY.readySomewhere);
  return ended.state === "storyboard" ? 0 : 1;
}

/** The detached half's `revise|finalize|resume <slug>`: the job of an edit whose project is made. finalize runs only after her go (her
    approval in studio.json, which `go` writes); a resume of a finalize too. revise takes her notes since the last version. */
async function editNow(ctx, { found, record }, job, [slug, ...more], h) {
  const edit = more.length ? null : editsOf(ctx, found, record).find((e) => e.slug !== "" && e.slug === slug);
  if (!edit || edit.dir === null) {
    ctx.say(h.help);
    return 2;
  }
  // An edit changed since finalize, or opened in the app, is never changed by Reel Kit again: nothing is written or run. A finalize (or
  // its resume) runs only after her go. Both are judged now and again inside the Mac's lock, after however long the job waited, with the
  // episode found again through the gate (a video corrected to a session, or held, while it waited is never worked on).
  const why = () => {
    const kept = keptInApp(ctx, edit);
    if (kept) return kept;
    const state = readState(edit.dir) ?? {};
    if (job === "revise" && state.state === "rendered") return EDIT_SAY.renderedNew(edit.key);
    const approved = state.approved !== null && typeof state.approved === "object";
    return (job === "finalize" || (job === "resume" && state.job === "finalize")) && !approved ? "she has not said go." : "";
  };
  const first = why();
  if (first) {
    ctx.say(`Reel Kit's ${job} of ${slug} was not run: ${first}`);
    return 1;
  }
  const spec = job === "revise" ? { dir: edit.dir, job: "revise", notes: [] } : job === "resume" ? { dir: edit.dir, resume: true } : { dir: edit.dir, job };
  const inLock = () => {
    // An install may have changed Reel Kit while the job waited (it holds the Mac's lock while it runs, so not now).
    const unready = notReady(ctx);
    if (unready) return unready;
    const heard = [];
    const again = h.episodeFor({ ...ctx, say: (line) => heard.push(line) }, [found.name], { newerEnds: 1 });
    if (!again.found) return heard.at(-1) ?? EDIT_SAY.notWritten;
    if (!editsOf(ctx, again.found, again.record).some((e) => e.slug === slug && e.dir === edit.dir)) return EDIT_SAY.noSuchEdit;
    const now = why();
    if (now || job !== "revise") return now;
    const state = readState(edit.dir) ?? {};
    const notes = readNotes(edit.dir) ?? [];
    const used = Number.isInteger(state.notesUsed) && state.notesUsed >= 0 ? state.notesUsed : 0;
    spec.notes = notes.slice(used).filter(isChange).map((n) => ({ beat: n.beat, text: n.text, ...(n.at === undefined ? {} : { at: n.at }) }));
    // Her go was for the storyboard these notes change: the next one waits for hers again.
    try {
      writeState(edit.dir, { ...state, notesUsed: notes.length, approved: undefined });
    } catch (e) {
      if (!unpinned(e)) throw e;
      return "its project folder is no longer the folder Studio made";
    }
    return "";
  };
  const ended = await runJob(ctx, spec, jobDeps(ctx, { inLock }));
  ctx.say(`Reel Kit's ${job} of ${slug} ended ${ended.state}${ended.why ? ` (${ended.why})` : ""}.`);
  if (editEndedBadly(ended)) tellEnded(ctx, h, found.name, edit.key, EDIT_SAY.endedEdit);
  if (ended.state === "storyboard") tellEnded(ctx, h, found.name, edit.key, (k, title) => EDIT_SAY.readyEdit(k, edit.mode, title), EDIT_SAY.readySomewhere);
  if (ended.state === "ready") tellEnded(ctx, h, found.name, edit.key, (k, title) => EDIT_SAY.builtEdit(k, edit.mode, title), EDIT_SAY.builtSomewhere);
  return ["storyboard", "ready"].includes(ended.state) ? 0 : 1;
}

/** The ends of an edit's job where this run never took the job, so nothing of it ended badly: another run has it (`running`), it is the
    HyperFrames app's (`opened`), or a resume found another job (`job`). */
const NOT_ITS_END = Object.freeze(["running", "opened", "job"]);
/** Whether an edit job's end (runJob's) is one she is told of: failed or stopped, other than NOT_ITS_END. A run stopped by a signal never
    gets here (runJob ends the process by that signal first). */
const editEndedBadly = (ended) => (ended.state === "failed" || ended.state === "stopped") && !NOT_ITS_END.includes(ended.why);
/** Whether a render's end is one she is told of: it kept nothing, other than for another render of it at work. */
const renderEndedBadly = (ended) => !ended.ok && ended.why !== RENDER_SAY.busy;

/** Tell her, in one banner on this Mac (ctx.deps.notify, else unedited.js banner, which a failure to show changes nothing of), that the
    detached half's job of `key` ended badly: `line(key, title)`, the video named by its own name as the record holds it now, found again
    through the gate; when the gate refuses it by now, or it has no name, the banner names no video. Nothing leaves the Mac, and a
    session never gets a Reel Kit edit. A storyboard made is told the same way (Jason, 4 Dec 2026), `unnamed` its line naming no video. */
function tellEnded(ctx, h, folder, key, line, unnamed = EDIT_SAY.endedSomewhere) {
  try {
    const again = h.episodeFor({ ...ctx, say: () => {} }, [folder], { newerEnds: 1 });
    const title = again.found && typeof again.record?.name?.text === "string" ? again.record.name.text.trim() : "";
    (ctx.deps?.notify || banner)(title ? line(key, title) : unnamed);
  } catch {
    // A banner is a courtesy: `reelkit status` and the guide say it all the same.
  }
}

/** The parts of the episode with a Reel Kit edit queued or at work: those in the queue record whose project is not made yet, and those whose
    newest edit's status is busy. */
function busyParts(ctx, found, record) {
  return [...busyFloors(ctx, found, record).keys()];
}

/** The parts with an edit queued or at work now, each with the lowest version that edit can be: a part in the queue with no project yet
    is a version after its newest (or the version its entry names), one at work is its newest. A wait tells only of an edit at least that
    new, never the part's earlier one (review of #91, finding 2). */
function busyFloors(ctx, found, record) {
  const versionOf = (edit) => (edit && Number.isInteger(edit.version) ? edit.version : 0);
  const newest = new Map(newestEdits(ctx, found, record).map((edit) => [edit.key, edit]));
  const floors = new Map();
  for (const j of queuedOf(ctx.home, record.id, ctx.alive, kitOf(ctx).startOf ?? processStart)) {
    floors.set(j.key, Number.isInteger(j.version) ? j.version : versionOf(newest.get(j.key)) + 1);
  }
  for (const edit of newest.values()) {
    // A render, from her "render it" to its end, is waited for too (Jason, 4 Dec 2026).
    const busy = isBusy(statusFor(ctx, edit.dir)) || (edit.dir !== null && renderingNow(ctx, readState(edit.dir)));
    if (busy) floors.set(edit.key, Math.min(floors.get(edit.key) ?? Infinity, versionOf(edit)));
  }
  return floors;
}

/** Each part's newest edit (by its version). */
function newestEdits(ctx, found, record) {
  const newest = new Map();
  for (const edit of editsOf(ctx, found, record)) {
    const had = newest.get(edit.key);
    if (!had || (Number.isInteger(edit.version) ? edit.version : 0) > (Number.isInteger(had.version) ? had.version : 0)) newest.set(edit.key, edit);
  }
  return [...newest.values()];
}

/** `reelkit wait "<episode>"`: run by her chat in the background after her yes starts an edit (Jason, 4 Dec 2026), so that her chat is told
    when it ends. The parts with an edit queued or at work now are looked at again every WAIT_LOOK_MS, the episode found again through the
    gate each time, until none of them is; then each one's line, as `status` says it (with its id for her chat), or, for one whose start
    made no project, why. After WAIT_MOST_MS it says it is still being made. With nothing being made, it says so at once. Writes nothing. */
async function waitCommand(ctx, words, h) {
  if (words.length > 1 && EDIT_ID.test(words.at(-1))) return waitForEdit(ctx, words, h);
  const got = h.episodeFor(ctx, words, { newerEnds: 1 });
  if (!got.found) return got.code;
  const floors = busyFloors(ctx, got.found, got.record);
  const watched = [...floors.keys()];
  if (!watched.length) {
    ctx.say(EDIT_SAY.nothingMade);
    return 0;
  }
  const sleep = ctx.deps?.wait || ((ms) => new Promise((done) => setTimeout(done, ms)));
  const start = ctx.now();
  let now = got;
  for (;;) {
    if (ctx.now() - start >= WAIT_MOST_MS) {
      const rendering = newestEdits(ctx, now.found, now.record).some((e) => watched.includes(e.key) && e.dir !== null && renderingNow(ctx, readState(e.dir)));
      ctx.say(rendering ? EDIT_SAY.stillRendering : EDIT_SAY.stillMade);
      return 0;
    }
    await sleep(WAIT_LOOK_MS);
    const heard = [];
    now = h.episodeFor({ ...ctx, say: (line) => heard.push(line) }, [got.found.name], { newerEnds: 1 });
    if (!now.found) {
      for (const line of heard) ctx.say(line);
      return now.code;
    }
    const busy = busyParts(ctx, now.found, now.record);
    if (!watched.some((key) => busy.includes(key))) break;
  }
  const { found, record } = now;
  const edits = newestEdits(ctx, found, record);
  const unstarted = startResults(ctx.home, found.name, record);
  for (const key of watched) {
    const result = unstarted.find((r) => r.key === key);
    const edit = edits.find((e) => e.key === key);
    if (result) {
      ctx.say(`${partSaid(key)}: ${EDIT_SAY.didNotStart(result.why)}`);
      continue;
    }
    if (!edit || (Number.isInteger(edit.version) ? edit.version : 0) < floors.get(key)) {
      ctx.say(`${partSaid(key)}: ${EDIT_SAY.noStart}`);
      continue;
    }
    const state = edit.dir === null ? null : readState(edit.dir);
    ctx.say(`${editSaid(edit.key, edit.mode, edit.version)}: ${stateLine(statusFor(ctx, edit.dir), state, edit.dir)}`);
    if (edit.slug !== "") ctx.say(`${FOR_CLAUDE}${edit.slug}`);
  }
  return 0;
}

/** An edit's id, as its `For Claude` line gives it (the project's slug): one plain word. */
const EDIT_ID = /^[0-9a-z]+-(?:main|reel-[1-9][0-9]*)-v[1-9][0-9]*$/;

/** `reelkit wait "<episode>" <edit>`: as `wait`, but for the one edit her chat acted on (her go, her render, her notes), whichever
    version it is: an older one beside a newer is followed too (review of #93, finding 1). It waits while that edit is queued, at work or
    marked rendering, then says its line, as `status` does. */
async function waitForEdit(ctx, words, h) {
  const [slug] = words.slice(-1);
  const episode = words.slice(0, -1);
  const find = (c) => {
    const got = h.episodeFor(c, episode, { newerEnds: 1 });
    if (!got.found) return { got };
    return { got, edit: editsOf(ctx, got.found, got.record).find((e) => e.slug === slug) ?? null };
  };
  const busy = (edit) => edit.dir !== null && (isBusy(statusFor(ctx, edit.dir)) || renderingNow(ctx, readState(edit.dir)));
  const first = find(ctx);
  if (!first.got.found) return first.got.code;
  if (!first.edit) return refuse(ctx, EDIT_SAY.noSuchEdit);
  if (!busy(first.edit)) {
    ctx.say(EDIT_SAY.nothingMade);
    return 0;
  }
  const sleep = ctx.deps?.wait || ((ms) => new Promise((done) => setTimeout(done, ms)));
  const start = ctx.now();
  let edit = first.edit;
  for (;;) {
    if (ctx.now() - start >= WAIT_MOST_MS) {
      ctx.say(edit.dir !== null && renderingNow(ctx, readState(edit.dir)) ? EDIT_SAY.stillRendering : EDIT_SAY.stillMade);
      return 0;
    }
    await sleep(WAIT_LOOK_MS);
    const heard = [];
    const again = find({ ...ctx, say: (line) => heard.push(line) });
    if (!again.got.found) {
      for (const line of heard) ctx.say(line);
      return again.got.code;
    }
    if (!again.edit) return refuse(ctx, EDIT_SAY.noSuchEdit);
    edit = again.edit;
    if (!busy(edit)) break;
  }
  ctx.say(`${editSaid(edit.key, edit.mode, edit.version)}: ${stateLine(statusFor(ctx, edit.dir), edit.dir === null ? null : readState(edit.dir), edit.dir)}`);
  ctx.say(`${FOR_CLAUDE}${edit.slug}`);
  return 0;
}

/** The jobs the detached half runs. */
const NOW_JOBS = Object.freeze(["start", "revise", "finalize", "resume", "render"]);

/** `reelkit --now <folder> <job> …`, the detached half of start, go, revise and resume: in no help, and refused under Claude Code. The
    episode is found by its folder, through the gate, as every detached run's is. */
async function jobNow(ctx, words, h) {
  const env = ctx.deps?.env || process.env;
  const [folder, job, ...rest] = words;
  if (env.CLAUDECODE === "1" || typeof folder !== "string" || folder === "" || !NOW_JOBS.includes(job)) {
    ctx.say(h.help);
    return 2;
  }
  const got = h.episodeFor(ctx, [folder], { newerEnds: 1 });
  if (!got.found) return got.code;
  if (job === "render") return renderNow(ctx, got, rest, h);
  return job === "start" ? startNow(ctx, got, rest, h) : editNow(ctx, got, job, rest, h);
}

/** `reelkit <words…>`: the subcommand its first word names. `help` is edit.js's HELP, said for words it doesn't know. `episodeFor` and
    `save` are edit.js's own (it gives them; this file never imports it): how a command finds the episode it names, through the gate, and
    how a record is written. */
export async function reelkitCommand(ctx, rest = [], { help = "", episodeFor, save, deletedWhy } = {}) {
  const [word, ...more] = rest;
  const h = { help, episodeFor, save, deletedWhy };
  // Her style names no episode: what reel-kit-style-chat.js needs of this file is given to it.
  const style = { help, publishLine, notReady: () => notReady(ctx), jobDeps: () => jobDeps(ctx) };
  if (word === "style") return styleCommand(ctx, more, style);
  if (word === "--now" && more[0] === "style") return styleNow(ctx, more.slice(1), style);
  if (word === "install") return installCommand(ctx, more, help);
  if (word === "status" && more.length === 0) return statusCommand(ctx);
  if (word === "--now" && more[0] === "install") return installNow(ctx, more.slice(1), help);
  const episodeWords = { start: startCommand, status: editStatus, folder: folderCommand, note: noteCommand, go: goCommand, revise: reviseCommand, resume: resumeCommand, render: renderCommand, storyboard: storyboardCommand, app: appCommand, wait: waitCommand };
  if (typeof episodeFor === "function" && typeof save === "function") {
    if (word === "--now") return jobNow(ctx, more, h);
    if (Object.hasOwn(episodeWords, word) && more.length && !more[0].startsWith("--")) return episodeWords[word](ctx, more, h);
  }
  ctx.say(help);
  return 2;
}

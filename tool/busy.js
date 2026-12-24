// What is at work on this Mac, in a line: the import's background job, an import's lock, an episode's command, a video being
// made ready or copied for HyperFrames, or a Reel Kit job or its setting up. The installer asks it (`node busy.js idle-why --launchd -`) before a real run touches the Mac, so that a repair
// or an update never lands in the middle of a run (design 5, "Updating safely"). The gates in the app ask `node busy.js idle-why`
// with no other word, and that form also counts a run that holds the one-run lock (runLockWhy). It also keeps the marker of an update under way,
// `updating.json` in Studio's support folder, beside settings.json. The app writes it again every thirty seconds while it updates
// Studio, and it is live for two minutes after it was last written, by the file's own time and never by its text: while it is live
// no new work starts. idleWhy never looks at it: the marker stops work from starting, and idleWhy says whether work is still going.
// A reply under way in her chat in the app is at work too (chatReplyWhy): the plain command and quietWhy ask it, and idleWhy does not.
// It keeps the note of a chat's last command too, `chat-used.json` beside the marker, which edit.js writes at the start of every
// command a chat runs. quietWhy says whether the Mac is quiet, which upkeep asks before it takes an update: nothing is at work
// (idleWhy), no Reel Kit storyboard page of Studio's is up on this Mac and none was shown in the last hour (seam-7: an update would
// end a page while she reads it), and no chat has used Studio in the last ten minutes. A page's record or a note that cannot be read
// is not quiet, with two limits: neither holds once this Mac has started since it was written (localPageNow, noteWhy), and a note
// holds only for its own window from its file's time. A page's record or a note whose file's time can't be read either holds with
// no limit: the record on any stat error but its not being there (ENOENT), a note on any but ENOENT or ENOTDIR.
// A line names a command at most, and never an episode's folder: its name can carry a client's name.
import { spawnSync } from "node:child_process";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { readChatRun, sameProcess } from "./chat-run.js";
import { processStart, runningRun, lockOf, reelKitInstallLockOf, reelKitWorkerLockOf, whenReadyLockOf, workCopyLockOf } from "./detached.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
// run-lock.js imports busy.js too. Each module uses the other's names only inside its functions, never as it loads, so either may
// be loaded first.
import { runLockHolder } from "./run-lock.js";
import { isRunning } from "./run.js";
import { runsFolder, settingsFile, workFolder } from "./settings.js";

/** The import's launch agent. */
export const AGENT_LABEL = "com.thebrimm.unedited";

/** What is said when the check itself fails: that it could not be told counts as busy. The same words as install.sh's. */
export const CANNOT_TELL = "Whether anything is at work on this Mac could not be told.";

/** What is said while Claude is answering in her chat in the app. */
export const CHAT_ANSWERING = "Claude is answering in Studio's chat.";

/** What is said while an update is under way. */
export const UPDATING = "BRIMM Video Studio is being updated on this Mac. Try again once it has finished.";

/** What is said when the marker could not be looked at. */
export const UPDATING_UNTOLD = "Whether BRIMM Video Studio is being updated on this Mac could not be told. Open BRIMM Video Studio and choose Repair.";

/** How long the marker is live after it was last written: two minutes. */
export const UPDATING_HOLD_MS = 120000;

/** The command's usage line. */
const USAGE = "Say: node busy.js idle-why [--launchd -], or node busy.js updating begin, or node busy.js updating end [--look]";

/** The marker of an update under way: updating.json, in the folder settings.json is in. */
export const updatingFile = (home) => join(dirname(settingsFile(home)), "updating.json");

/** The note that a run was refused for the marker: updating-waited.json, beside the marker. While it is there something waited in the
    drop folder that nothing has yet asked the background job to look at. */
export const updatingWaitedFile = (home) => join(dirname(settingsFile(home)), "updating-waited.json");

/** How long an ask to the background job to look may hold its caller: launchctl answers at once, and one that hangs is left. */
export const KICK_TIMEOUT_MS = 5000;

/** Whether an error says that a file or folder is not there. */
const notThere = (e) => e?.code === "ENOENT" || e?.code === "ENOTDIR";

/** Writes the marker with its time set to `now`: to a temp file beside it, then renamed into place. The support folder is made when
    it is not there. False when the marker could not be written. Never throws. */
export function markUpdating(options = {}) {
  let temp = "";
  try {
    const { home = studioHome(), now = Date.now() } = options;
    const file = updatingFile(home);
    mkdirSync(dirname(file), { recursive: true });
    temp = join(dirname(file), `.updating.json.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);
    writeFileSync(temp, `${JSON.stringify({ version: 1, at: new Date(now).toISOString() })}\n`);
    utimesSync(temp, new Date(now), new Date(now));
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

/** Writes the note that a run was refused for the marker (updatingWaitedFile): to a temp file beside it, then renamed into place. The
    support folder is made when it is not there. `behind` reads it once the marker has lapsed by itself, and asks the background job
    to look. False when the note could not be written. Never throws. */
export function noteWaited(options = {}) {
  let temp = "";
  try {
    const { home = studioHome(), now = Date.now() } = options;
    const file = updatingWaitedFile(home);
    mkdirSync(dirname(file), { recursive: true });
    temp = join(dirname(file), `.updating-waited.json.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);
    writeFileSync(temp, `${JSON.stringify({ version: 1, at: new Date(now).toISOString() })}\n`);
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

/** UPDATING while the marker is live: it is there, and its modified time is less than UPDATING_HOLD_MS before `now` and not more
    than UPDATING_HOLD_MS after it. UPDATING_UNTOLD when it could not be looked at, else "". Its text is never read. Never throws. */
export function updatingWhy(options = {}) {
  try {
    const { home = studioHome(), now = Date.now() } = options;
    let at;
    try {
      at = statSync(updatingFile(home)).mtimeMs;
    } catch (e) {
      if (notThere(e)) return "";
      throw e;
    }
    return now - at < UPDATING_HOLD_MS && at - now <= UPDATING_HOLD_MS ? UPDATING : "";
  } catch (e) {
    return UPDATING_UNTOLD;
  }
}

/** Takes the marker away, and the note that a run waited for it (every caller either asks the job to look or runs the installer,
    which starts the job), then calls `kick`, when one is given, to ask the background job to take in what waited. Never throws: a
    marker or a note that is not there is no fault, and neither is a kick that throws. */
export function endUpdating(options = {}) {
  const { kick } = options;
  try {
    const { home = studioHome() } = options;
    rmSync(updatingFile(home), { force: true });
  } catch (e) {
    // A marker that cannot be taken away lapses by itself.
  }
  try {
    const { home = studioHome() } = options;
    rmSync(updatingWaitedFile(home), { force: true });
  } catch (e) {
    // A note that cannot be taken away makes behind ask the job to look once more, which is harmless.
  }
  try {
    if (kick) kick();
  } catch (e) {
    // The job looks again of its own accord.
  }
}

/** How long a chat's last command keeps the Mac from being quiet: ten minutes. */
export const CHAT_QUIET_MS = 600000;

/** What is said while a chat has used Studio within CHAT_QUIET_MS. */
export const CHAT_RECENT = "A chat used BRIMM Video Studio in the last ten minutes.";

/** What is said when the note of a chat's last command could not be read: that it could not be told counts as not quiet. */
export const CHAT_UNTOLD = "Whether a chat is using BRIMM Video Studio could not be told.";

/** The note of a chat's last command: chat-used.json, in the folder settings.json is in. Its whole text is one time. */
export const chatNoteFile = (home) => join(dirname(settingsFile(home)), "chat-used.json");

/** Writes a note (the chat's, or a storyboard's showing) holding the one time `now` (a number of ms) at `file`: to a temp file beside it,
    then renamed into place. The support folder is made when it is not there. False when the note could not be written. Never throws. */
function writeNote(file, now) {
  let temp = "";
  try {
    mkdirSync(dirname(file), { recursive: true });
    temp = join(dirname(file), `.${basename(file)}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);
    writeFileSync(temp, `${JSON.stringify({ at: new Date(now).toISOString() })}\n`);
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

/** Writes the note of a chat's last command with the time `now` (a number of ms), as writeNote does. False when the note could not
    be written. Never throws. */
export function noteChat(options = {}) {
  try {
    const { home = studioHome(), now = Date.now() } = options;
    return writeNote(chatNoteFile(home), now);
  } catch (e) {
    return false;
  }
}

/** How long a storyboard shown by `reelkit storyboard` keeps the Mac from being quiet: an hour from its last showing (seam-7, the
    coordinating session's call on Jason's behalf, 2026-12-02, his to change). Studio can't see the side-panel page, and a long read
    with comments can pass half an hour; an update that waits an hour costs nothing. */
export const SHOWN_QUIET_MS = 3600000;

/** What is said while a storyboard was shown within SHOWN_QUIET_MS. */
export const SHOWN_RECENT = "A Reel Kit storyboard was shown on this Mac in the last hour.";

/** What is said when the note of the last showing could not be read: that counts as not quiet. */
export const SHOWN_UNTOLD = "Whether a Reel Kit storyboard was shown on this Mac in the last hour could not be told.";

/** The note of the last showing of a storyboard, beside the chat's: storyboard-shown.json. Its whole text is one time. */
export const shownNoteFile = (home) => join(dirname(settingsFile(home)), "storyboard-shown.json");

/** Writes the note of a storyboard's showing (`reelkit storyboard`, in the side panel or on the local page) with the time `now`, as
    writeNote does: each showing starts the hour again. False when the note could not be written. Never throws. */
export function noteShown(options = {}) {
  try {
    const { home = studioHome(), now = Date.now() } = options;
    return writeNote(shownNoteFile(home), now);
  } catch (e) {
    return false;
  }
}

/** What the note at `file` says against `now`: `recent` while its time is less than `ms` before `now` and not more than `ms` after it
    (a clock put back holds nothing), "" when it is older or not there. A note that is there and cannot be read, is not JSON, or holds
    no time that parses is judged by its file's own time instead (shown-note-stuck): `untold` while that is within `ms` of `now` in the
    same way, or when the file's time can't be read either; "" when it is older, or when the file was written before this Mac last
    started (`bootedAt`, as localPageNow judges a record it can't read; when that can't be read, the time alone is the rule). A Mac
    that loses its power just after a note is written may be left with an empty one, and without this it would never be quiet again
    until the next note. */
function noteWhy(file, now, ms, recent, untold, bootedAt) {
  const within = (at) => now - at < ms && at - now <= ms;
  const byFileTime = () => {
    let written;
    try {
      written = statSync(file).mtimeMs;
    } catch (e) {
      return notThere(e) ? "" : untold;
    }
    let started = null;
    try {
      started = bootedAt();
    } catch {
      started = null;
    }
    if (Number.isFinite(started) && written < started) return "";
    return within(written) ? untold : "";
  };
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return notThere(e) ? "" : byFileTime();
  }
  let held;
  try {
    held = JSON.parse(text)?.at;
  } catch (e) {
    return byFileTime();
  }
  const at = typeof held === "string" ? Date.parse(held) : NaN;
  if (Number.isNaN(at)) return byFileTime();
  return within(at) ? recent : "";
}

/** The record of the local storyboard page Studio started last on this Mac (reel-kit-commands.js writes it as it starts one, and
    closes the page by it): { pid, start, dir, at }, in Studio's support folder. */
export const localPageFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json");

/** What is said while a Reel Kit storyboard page of Studio's is up on this Mac (seam-7). */
export const PAGE_OPEN = "A Reel Kit storyboard page is open on this Mac.";

/** What is said when whether one is up could not be told: that counts as not quiet. */
export const PAGE_UNTOLD = "Whether a Reel Kit storyboard page is open on this Mac could not be told.";

/** When this Mac last started, in milliseconds, from what `sysctl -n kern.boottime` prints (`{ sec = 1764650000, usec = 0 } Tue Dec
    2 …`); null for anything else. */
export function bootTimeOf(text) {
  const found = /^\{ sec = (\d+), usec = (\d+) \}/.exec(typeof text === "string" ? text : "");
  return found ? Number(found[1]) * 1000 + Math.floor(Number(found[2]) / 1000) : null;
}

/** When this Mac last started (bootTimeOf), or null when it can't be read. */
export function macStarted() {
  try {
    const ran = spawnSync("/usr/sbin/sysctl", ["-n", "kern.boottime"], { encoding: "utf8", timeout: 5000, env: { LC_ALL: "C" } });
    return ran.status === 0 ? bootTimeOf(ran.stdout) : null;
  } catch {
    return null;
  }
}

/** The text of the plain file at `path`, read without following a link at it, or null when it is not one, is larger than 64 KB, or
    can't be read whole (as reel-kit-state.js readCapped reads a record). */
function readSmall(path) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.size > 64 * 1024) return null;
    const buffer = Buffer.alloc(opened.size);
    let got = 0;
    while (got < buffer.length) {
      const read = readSync(fd, buffer, got, buffer.length - got, got);
      if (read === 0) break;
      got += read;
    }
    return got === buffer.length ? buffer.toString("utf8") : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** What this Mac's record of its local storyboard page says of it, against the processes now: the one reading of it, by which
    reel-kit-commands.js closes the page (at her go, a revise, the next page) and quietWhy holds an update while it is up. With `dir`,
    of the page that serves that edit. `alive`, `startOf` and `bootedAt` are a test's, or the system's own. Never throws.
    - { state: "none" }: no page is up. There is no record, or it names another edit's page, or its process has gone, or that number
      is surely another process now (another start). Or the record can't be read, or holds no start, and was written before this
      Mac last started (`bootedAt`, a test's, or the system's own: macStarted): no page started before then can be up now. That is
      the record a Mac that lost its power just after writing it may be left with, and without this it would hold up her go, every
      revise and every new page until someone took it away by hand. Only the record's own time is trusted for this, and only for a
      record that can be told no other way: a record that can be read is judged by its process, as below.
    - { state: "it", pid, start }: the page is up, and surely that process still (its pid and its start).
    - { state: "unknown" }: a page may be up, and it can't be told: the record is there and can't be read, or it holds no start,
      and was written since this Mac last started, or when that was can't be read; or the start of its process can't be read now. */
export function localPageNow(options = {}) {
  const { home = studioHome(), alive = isRunning, startOf = processStart, bootedAt = macStarted, dir } = options;
  const file = localPageFile(home);
  let at;
  try {
    at = lstatSync(file);
  } catch (e) {
    return { state: e.code === "ENOENT" ? "none" : "unknown" };
  }
  // Whether the record was written before this Mac last started (false when that can't be read): then it names nothing that is up.
  const beforeStart = () => {
    let started = null;
    try {
      started = bootedAt();
    } catch {
      started = null;
    }
    return Number.isFinite(started) && at.mtimeMs < started;
  };
  let left;
  try {
    left = JSON.parse(readSmall(file) ?? "null");
  } catch {
    left = null;
  }
  if (!left || typeof left !== "object" || !Number.isInteger(left.pid) || left.pid <= 1) return { state: beforeStart() ? "none" : "unknown" };
  if (dir !== undefined && left.dir !== dir) return { state: "none" };
  if (!alive(left.pid)) return { state: "none" };
  if (typeof left.start !== "string") return { state: beforeStart() ? "none" : "unknown" };
  const now = startOf(left.pid);
  if (typeof now !== "string") return { state: "unknown" };
  return now === left.start ? { state: "it", pid: left.pid, start: left.start } : { state: "none" };
}

/** Why the Mac is not quiet, in one line, or "" when it is: idleWhy's line when something is at work; else chatReplyWhy's while her
    chat in the app is answering; else PAGE_OPEN while a Reel Kit
    storyboard page of Studio's is up (localPageNow), PAGE_UNTOLD when that can't be told; else SHOWN_RECENT for an hour from the last
    showing of a storyboard (noteShown); else CHAT_RECENT when a chat's note is less than CHAT_QUIET_MS before `now` and not more
    than CHAT_QUIET_MS after it. A note that is there and cannot be read, is not JSON, or holds no time that parses says SHOWN_UNTOLD
    or CHAT_UNTOLD for as long by its file's own time, since this Mac last started (noteWhy). No note is quiet. `options` are
    idleWhy's (its `alive` asked of the page's process too), `now`, and a test's `startOf` for the page and `bootedAt` for the page
    and the notes. Never throws. */
export function quietWhy(options = {}) {
  try {
    const idle = idleWhy(options);
    if (idle) return idle;
    const { home = studioHome(), now = Date.now() } = options;
    const replying = chatReplyWhy({ home, alive: options.alive, startOf: options.startOf });
    if (replying) return replying;
    // Her local page runs until her go, a revise or the next page closes it, however long since the chat's last command (seam-7).
    let page;
    try {
      page = localPageNow({ home, alive: options.alive ?? isRunning, startOf: options.startOf ?? processStart, bootedAt: options.bootedAt ?? macStarted }).state;
    } catch (e) {
      page = "unknown";
    }
    if (page === "it") return PAGE_OPEN;
    if (page !== "none") return PAGE_UNTOLD;
    // A storyboard shown in the last hour, in the side panel Studio can't see or on the local page; the chat's ten minutes still
    // hold on top of it, so whichever ends later wins.
    const bootedAt = options.bootedAt ?? macStarted;
    const shown = noteWhy(shownNoteFile(home), now, SHOWN_QUIET_MS, SHOWN_RECENT, SHOWN_UNTOLD, bootedAt);
    if (shown) return shown;
    return noteWhy(chatNoteFile(home), now, CHAT_QUIET_MS, CHAT_RECENT, CHAT_UNTOLD, bootedAt);
  } catch (e) {
    // idleWhy never throws (a work check that fails says CANNOT_TELL), so what fails here is the note's part: the home, or the note
    // itself. Anything that fails counts as not quiet, and is said as the note that could not be read.
    return CHAT_UNTOLD;
  }
}

/** What the command idle-why says, with no other word, while a live process holds the one-run lock (run-lock.js). */
export const RUN_LOCK_HELD = "A setup, repair, update or Studio Check of BRIMM Video Studio is at work on this Mac.";

/** RUN_LOCK_HELD while a live process other than this one holds the one-run lock (run-lock.js's runLockHolder), else "": a lock
    whose holder has ended, or that cannot be read, holds nothing. `options` are runLockHolder's (home, pid, alive). Never throws.
    Only the command idle-why with no other word asks it, for the gates in the app (the window's update, upkeep's updater, Uninstall
    and the move to Applications). idleWhy never asks it, nor does idle-why --launchd -: the engine and the pipeline check call
    idleWhy, and install.sh asks idle-why --launchd -, from inside a run that holds the lock itself. */
export function runLockWhy(options = {}) {
  return runLockHolder(options) !== 0 ? RUN_LOCK_HELD : "";
}

/** CHAT_ANSWERING while her chat's record (chat-run.js) says a reply is under way and the host that wrote it is that process still,
    CANNOT_TELL when the record is there and can't be read, else "". A chat that only stands open holds nothing back, since quitting
    the app ends it. Only the command idle-why with no other word and quietWhy ask it: install.sh asks idle-why --launchd - from
    inside a run, and a reply touches nothing that run guards. `alive` and `startOf` are a test's. Never throws. */
export function chatReplyWhy(options = {}) {
  try {
    const { home = studioHome(), alive = isRunning, startOf = processStart } = options;
    const run = readChatRun(home);
    if (run === null) return "";
    if (run === "unread") return CANNOT_TELL;
    return run.answering && alive(run.host.pid) && sameProcess(run.host, { startOf }) ? CHAT_ANSWERING : "";
  } catch (e) {
    return CANNOT_TELL;
  }
}

/** How old an import's lock may be and still count: run.js's STALE_LOCK_MS (half a day), which run.js does not export. */
export const RUNS_LOCK_STALE_MS = 43200000;

/** The process number on the first line of what `launchctl print` said that is `pid = N` with N above 0, or null. A line like
    `parent pid = N` is not one. */
export function pidFromPrint(printed) {
  for (const line of String(printed).split("\n")) {
    const found = /^\s*pid = (\d+)\s*$/.exec(line);
    if (found) {
      const pid = Number(found[1]);
      return pid > 0 ? pid : null;
    }
  }
  return null;
}

/** The process number launchd gives the import's background job, or null when the job is not loaded or is not running. */
export function launchdPid(options = {}) {
  try {
    const { run = spawnSync, uid = process.getuid() } = options;
    const ran = run("/bin/launchctl", ["print", `gui/${uid}/${AGENT_LABEL}`], { encoding: "utf8" });
    return ran && ran.status === 0 ? pidFromPrint(ran.stdout) : null;
  } catch (e) {
    return null;
  }
}

/** The names in a folder, in order, that are folders; none when it is not there. It throws when the folder is there and cannot be
    listed, so that idleWhy says it could not be told: a safety check fails toward busy. */
function foldersIn(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch (e) {
    if (notThere(e)) return [];
    throw e;
  }
}

/** The process of an import's lock that is held now, or 0: a lock of a live process, written within half a day (run.js's rule).
    An import for episodes keeps its lock in the runs folder, and an import of any other folder keeps it in the temp folder
    (run.js lockFile, unedited.js): both are looked in. A folder that is not there holds nothing; one that is there and cannot be
    listed throws, so that idleWhy says it could not be told. */
function importLockPid(home, temp, alive, now) {
  for (const dir of [runsFolder(home), temp]) {
    let names = [];
    try {
      // Only run.js's name. brimm-video's and brimm-operations' imports write it too, and so count (the careful side). Only this user's own temp folder is read.
      names = readdirSync(dir).filter((n) => /^brimm-transcribe-[0-9a-f]{16}\.lock$/.test(n)).sort();
    } catch (e) {
      if (notThere(e)) continue;
      throw e;
    }
    for (const name of names) {
      try {
        const file = join(dir, name);
        const text = readFileSync(file, "utf8").trim();
        if (!/^\d+$/.test(text)) continue;
        const pid = Number(text);
        if (pid > 0 && alive(pid) && now - statSync(file).mtimeMs < RUNS_LOCK_STALE_MS) return pid;
      } catch (e) {
        // a lock that cannot be read holds nothing
      }
    }
  }
  return 0;
}

/** Why the Mac is not idle, in one line, or "" when nothing is at work; CANNOT_TELL when it fails. Never throws. `temp` is the
    temp folder an import of a folder that is not for episodes keeps its lock in: node's own, unless a test gives another. A lock
    counts only while its run lives, as runningRun says (detached.js). */
export function idleWhy(options = {}) {
  try {
    const { agentPid = launchdPid(), alive = isRunning, now = Date.now() } = options;
    if (Number.isInteger(agentPid) && agentPid > 0) return `The import is at work: its background job, ${AGENT_LABEL}, is running (process ${agentPid}).`;
    const { home = studioHome(), temp = tmpdir() } = options;
    const lockPid = importLockPid(home, temp, alive, now);
    if (lockPid) return `An import is at work: it holds its lock (process ${lockPid}).`;
    const folders = foldersIn(workFolder(home));
    for (const name of folders) {
      const run = runningRun(home, name, alive, lockOf(home, name));
      if (!run) continue;
      return /^[a-z][a-z-]{0,39}$/.test(run.command)
        ? `A command is at work on an episode: ${run.command} (process ${run.pid}).`
        : `A command is at work on an episode (process ${run.pid}).`;
    }
    for (const name of folders) {
      const run = runningRun(home, name, alive, whenReadyLockOf(home, name));
      if (run) return `A video is being made ready for HyperFrames (process ${run.pid}).`;
    }
    // The runs that hold no episode's lock: a working copy being made, and Reel Kit. Their locks are named by detached.js, as their
    // own modules take them, so busy.js, which install.sh and the app run, loads neither the work copy's world nor Reel Kit's.
    for (const name of folders) {
      const run = runningRun(home, name, alive, workCopyLockOf(home, name));
      if (run) return `A video is being copied for HyperFrames (process ${run.pid}).`;
    }
    // An install holds the worker lock too, once it has begun, so its own lock is asked first. Neither line names the lock's command.
    const installing = runningRun(home, "", alive, reelKitInstallLockOf(home));
    if (installing) return `Reel Kit is being set up (process ${installing.pid}).`;
    const job = runningRun(home, "", alive, reelKitWorkerLockOf(home));
    if (job) return `A Reel Kit edit is at work (process ${job.pid}).`;
    return "";
  } catch (e) {
    return CANNOT_TELL;
  }
}

if (isMain(import.meta.url)) {
  const words = process.argv.slice(2);
  const fromStdin = words[0] === "idle-why" && words.length === 3 && words[1] === "--launchd" && words[2] === "-";
  const idleAsked = words[0] === "idle-why" && (words.length === 1 || fromStdin);
  const beginAsked = words.length === 2 && words[0] === "updating" && words[1] === "begin";
  const look = words.length === 3 && words[0] === "updating" && words[1] === "end" && words[2] === "--look";
  const endAsked = look || (words.length === 2 && words[0] === "updating" && words[1] === "end");
  if (!idleAsked && !beginAsked && !endAsked) {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  const refusal = homeRefusal();
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    process.exit(2);
  }
  if (beginAsked) {
    if (markUpdating({ now: Date.now() })) process.exit(0);
    process.stdout.write("The update could not be marked on this Mac.\n");
    process.exit(1);
  }
  if (endAsked) {
    // With --look the background job is asked to take in what waited while the update was under way. How that ends is not minded,
    // and it may hold this command KICK_TIMEOUT_MS at most. Only a run that names no other home asks: the app never sets
    // BRIMM_VIDEO_HOME, and every test and by-hand run with a home of its own does, so none of them asks this Mac's own job to look.
    const kick = look && !process.env.BRIMM_VIDEO_HOME ? () => spawnSync("/bin/launchctl", ["kickstart", `gui/${process.getuid()}/${AGENT_LABEL}`], { stdio: "ignore", timeout: KICK_TIMEOUT_MS }) : undefined;
    endUpdating({ kick });
    process.exit(0);
  }
  let agentPid;
  if (fromStdin) {
    let printed;
    try {
      printed = readFileSync(0, "utf8");
    } catch (e) {
      process.stderr.write("Standard input could not be read.\n");
      process.exit(2);
    }
    agentPid = pidFromPrint(printed);
  } else {
    // With no other word, as the gates in the app ask it, a run that holds the one-run lock is at work too. It is asked first: it is
    // the truer line while a Studio Check's pipeline also holds an import's lock.
    const held = runLockWhy();
    if (held) {
      process.stdout.write(`${held}\n`);
      process.exit(1);
    }
    const replying = chatReplyWhy();
    if (replying) {
      process.stdout.write(`${replying}\n`);
      process.exit(1);
    }
    agentPid = launchdPid();
  }
  const why = idleWhy({ agentPid });
  if (why) {
    process.stdout.write(`${why}\n`);
    process.exit(1);
  }
  process.exit(0);
}

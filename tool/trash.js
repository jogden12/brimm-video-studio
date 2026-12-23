// Move to Trash… (spec 2026-12-16-library-window-design 5.11; plan 2026-12-22-library-window-l4b, Tasks 10 and 11): what this Mac holds of a video,
// moved into a folder of its own in the Trash. Only the app runs it, as it runs add.js (app-only.js appMain), and her chat cannot.
//   node trash.js look   reads {"id":"…"} and answers one line: what would go, what stays, and each file's key
//   node trash.js take   reads {"id":"…","keys":[…]}, the keys look gave, and ends with one done line
// What it may take is named here, file by file (itemsOf); nothing else is looked for. It moves a file by renaming it, first into a folder of the
// video's own work folder and from there the whole folder into the Trash: it copies nothing, asks nothing of the Mac's file manager and takes no file
// off the disk (the only thing it removes is a folder of its own, once that is empty). The recording goes only while its original stands in Dropbox,
// uploaded by Dropbox's own word (onlyCopy). The record is not written. Every line said is one of app-only.js FILES_WORDS: never a path, a file's
// name or an error's own words.
import { lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { dropboxTop } from "./add.js";
import { FILES_WORDS, appMain, mayUse, pendingState, videoOf } from "./app-only.js";
import { byReelKit, plainName } from "./app.js";
import { dropboxHelpers, originalOf } from "./cloud.js";
import { deletedOnPurpose } from "./deleted-note.js";
import { lockOf, releaseEpisodeLock, runningRun, takeEpisodeLock, whenReadyLockOf } from "./detached.js";
import { olderStays } from "./dropdelete.js";
import { dropKey } from "./drop-key.js";
import { atWorkOn, takeAnswerLock } from "./edit.js";
import { askAgent, lateCheckLockOf, logTo } from "./filing.js";
import { hyperFramesRunning } from "./free.js";
import { isMain } from "./is-main.js";
import { sizeText } from "./kinds.js";
import { fileSafe } from "./names.js";
import { KEEPING_COMMAND, nameIn, originalUploaded } from "./originals.js";
import { pinned } from "./reel-kit-state.js";
import { episodeWork } from "./settings.js";
import { TRASH_STAGING, noteTrashed, takenByName } from "./trash-note.js";
import { ORIGINALS_FOLDER, filePlace, keptOnAMac } from "./where.js";

/** The folder in the video's own work folder that holds what is on its way to the Trash (trash-note.js). Its name has no process number: whoever holds the
    episode's lock owns it, so one found under that lock was left by a run that died. */
const STAGING = TRASH_STAGING;
/** The folders of the work folder a file may be taken from. */
const SUBFOLDERS = Object.freeze(["working copy", "video", "renders"]);
/** What Claude's working files of a video end in, besides reels.json. */
const WORKING = Object.freeze([".srt", ".words.json", ".transcript.txt", ".cut-plan.json", ".cut-plan.txt", ".edit-notes.txt", ".reel-suggestions.txt"]);
/** The roles of what is taken, in the order the list says them. */
const ROLES = Object.freeze(["copy", "recording", "rough", "words"]);
/** The command the answer lock names. */
const COMMAND = "trash";

const W = FILES_WORDS.trash;
const coded = (e) => e !== null && typeof e === "object" && typeof e.code === "string";
const quietly = (fn) => {
  try {
    fn();
  } catch (e) {
    if (!coded(e)) throw e;
  }
};
const idOf = (s) => `${s.dev}:${s.ino}`;
const projectsOf = (record) => (Array.isArray(record.app?.projects) ? record.app.projects : []);

/** The line for `code` about the video `name`: Move to Trash's own, or one any verb says. A video with no name to give, one whose record cannot be
    believed, takes "not-now"'s, which has words for that. */
function refusal(code, name) {
  if (!name) return { code: "not-now", words: FILES_WORDS["not-now"](name) };
  const line = code === "stopped" ? FILES_WORDS.copy.stopped : (W[code] ?? FILES_WORDS[code]);
  return { code, words: typeof line === "function" ? line(name) : line };
}
const done = (code, name) => ({ ok: false, ...refusal(code, name) });

/** What the script asks of the Mac, or what a test gives in its place (`deps`): whether HyperFrames is open (true, false or null), whether Dropbox
    has a file uploaded, how a file or folder is renamed, and the Trash. */
const doorsOf = (ctx, deps) => ({
  running: deps.running || (() => hyperFramesRunning()),
  uploaded: dropboxHelpers(deps).uploaded,
  rename: deps.rename || renameSync,
  trash: deps.trashDir || join(ctx.home, ".Trash")
});

/** The video's own work folder, { at, id } (id its device and inode); null when there is none; { code: "partial" } when it is not a folder of its
    own: a link, no folder, or one that resolves into Dropbox. */
function workOf(ctx, found) {
  const at = episodeWork(ctx.home, found.name);
  const s = ctx.lstat(at);
  if (!s) return null;
  if (!s.isDirectory()) return { code: "partial" };
  const real = realpathSync.native(at);
  const dropbox = [ctx.root, dropboxTop(ctx)].filter(Boolean).map((dir) => realpathSync.native(dir));
  return dropbox.some((dir) => real === dir || real.startsWith(`${dir}/`)) ? { code: "partial" } : { at, id: idOf(s) };
}

/** What may be taken of the video `video` (videoOf's answer): { work, items, captions }, or { code: "partial" } when a folder it would be taken from
    is not one of the work folder's own: a link, no folder, or the folder of one of the video's projects. Each item is a regular file, not a link,
    { role, rel, dev, ino, bytes, key }, `rel` its path in the work folder and `key` what names it to the window and names nothing else. Claude's
    working files are taken only from an archived video: `captions` says that one not archived has some here. A project's folder, and any file not
    named here, is never looked for. */
function itemsOf(ctx, video) {
  const { found, record } = video;
  const work = workOf(ctx, found);
  if (!work) return { work, items: [], captions: false };
  if (work.code) return work;
  try {
    const folders = new Map();
    for (const sub of SUBFOLDERS) {
      const s = ctx.lstat(join(work.at, sub));
      if (s && !s.isDirectory()) return { code: "partial" };
      if (s) folders.set(sub, idOf(s));
    }
    // A project whose folder is one of those, under whatever spelling: what is in it is never taken (free is for those).
    for (const project of projectsOf(record)) {
      const s = plainName(project?.name) ? ctx.stat(join(work.at, project.name)) : undefined;
      if (s && [...folders.values()].includes(idOf(s))) return { code: "partial" };
    }
    const items = [];
    const add = (role, sub, name) => {
      if (!folders.has(sub)) return;
      const s = ctx.lstat(join(work.at, sub, name));
      if (s?.isFile()) items.push({ role, rel: `${sub}/${name}`, dev: s.dev, ino: s.ino, bytes: s.size, key: dropKey({ dev: s.dev, ino: s.ino }) });
    };
    const namesIn = (sub) => (folders.has(sub) ? readdirSync(join(work.at, sub)) : []);
    for (const name of namesIn("working copy")) if (takenByName("working copy", name)) add("copy", "working copy", name);
    const recording = record.video?.file;
    if (plainName(recording)) add("recording", "video", recording);
    for (const name of namesIn("renders")) if (takenByName("renders", name)) add("rough", "renders", name);
    const working = Object.keys(record.files || {}).filter((name) => plainName(name) && filePlace(record, name) === "local" && (name === "reels.json" || WORKING.some((end) => name.endsWith(end))));
    for (const name of working) add("words", "video", name);
    const captions = !record.archived && items.some((item) => item.role === "words");
    return { work, items: record.archived ? items : items.filter((item) => item.role !== "words"), captions };
  } catch (e) {
    if (!coded(e)) throw e;
    return { code: "partial" };
  }
}

/** "only-copy" when the recording of `video` may be the only copy there is, or null. `recording` is the path of this Mac's copy that would be taken,
    or null when none would be: then the original must still be in Dropbox at its size, or the copy for HyperFrames may be the last of it. With one,
    Studio must also have it noted as uploaded and owe no check of it, Dropbox must say now that it has the original, and this Mac's copy must still
    be the file the record was written of. A video made from a plan lists no original, and is always refused. */
function onlyCopy(ctx, video, { recording, uploaded }) {
  const only = "only-copy";
  const { record } = video;
  const was = originalOf(ctx, video);
  if (was.code) return only;
  if (recording === null) return null;
  if (!originalUploaded(ctx.home, record) || pendingState(ctx.home, "original", record.id) !== "none") return only;
  if (uploaded(was.path) !== true) return only;
  // The original once more, since what Dropbox said was of the one looked at before it was asked.
  const now = originalOf(ctx, video);
  if (now.code || now.dev !== was.dev || now.ino !== was.ino) return only;
  try {
    const s = ctx.lstat(recording);
    const { bytes, mtimeMs } = record.local.original;
    return s?.isFile() && s.size === bytes && s.mtimeMs === mtimeMs ? null : only;
  } catch (e) {
    return only;
  }
}

/** Whether a run is at work on the video on this Mac: atWorkOn's, or one waiting to make its copy or to look at its files again. */
const atWork = (ctx, found, record) => atWorkOn(ctx, found, record) || [whenReadyLockOf, lateCheckLockOf].some((lockOfRun) => runningRun(ctx.home, found.name, ctx.alive, lockOfRun(ctx.home, found.name)));

/** Whether the Trash may take anything of `video` now: { code } with why not, or { code: null, work, items, captions }, what it would take. Asked for
    a video kept on this Mac that is archived, or handed off with no check of that hand-off still owed. */
function judge(ctx, video, doors) {
  if (mayUse(ctx, video, { gated: true })) return { code: "not-now" };
  const { found, record } = video;
  const handedOff = Number.isInteger(record.finished?.revision) && pendingState(ctx.home, "final", record.id) === "none";
  if (!record.archived && !handedOff) return { code: "not-now" };
  const open = doors.running();
  if (open !== false) return { code: open === true ? "open" : "cant-tell" };
  if (atWork(ctx, found, record)) return { code: "at-work" };
  const list = itemsOf(ctx, video);
  if (list.code) return list;
  const recording = list.items.find((item) => item.role === "recording");
  // A recording she deleted from Dropbox has no other copy to keep: she has said it goes, and the sheet says when it is the last one.
  if (!deletedOnPurpose(ctx.home, record) && onlyCopy(ctx, video, { recording: recording ? join(list.work.at, recording.rel) : null, uploaded: doors.uploaded })) return { code: "only-copy" };
  return list.items.length ? { code: null, ...list } : { code: "nothing" };
}

/** `fn` run while this run holds the video's answer lock and its episode's lock, which are let go after; "at-work" when another holds either. */
function locked(ctx, found, fn) {
  const answer = takeAnswerLock(ctx, found.name, COMMAND);
  if (!answer) return "at-work";
  try {
    const lock = lockOf(ctx.home, found.name);
    const took = takeEpisodeLock(lock, KEEPING_COMMAND, ctx.alive);
    if (!took.taken) return "at-work";
    try {
      return fn();
    } finally {
      releaseEpisodeLock(lock, took.text);
    }
  } finally {
    releaseEpisodeLock(answer.file, answer.text);
  }
}

/** With the process in the work folder: put back what is in STAGING, each file only where nothing is now, and remove its folders once they are empty.
    Gives whether none of it is left there. */
function putBack(rename) {
  const at = (path) => lstatSync(path, { throwIfNoEntry: false });
  if (!at(STAGING)) return true;
  // A link there is not Studio's folder: nothing is moved out of what it leads to.
  if (!at(STAGING).isDirectory()) return false;
  for (const sub of readdirSync(STAGING)) {
    if (!SUBFOLDERS.includes(sub) || !at(join(STAGING, sub)).isDirectory()) continue;
    for (const name of readdirSync(join(STAGING, sub))) {
      quietly(() => {
        if (!at(sub)) mkdirSync(sub);
        if (at(sub).isDirectory() && !at(join(sub, name))) rename(join(STAGING, sub, name), join(sub, name));
      });
    }
    quietly(() => rmdirSync(join(STAGING, sub)));
  }
  quietly(() => rmdirSync(STAGING));
  return !at(STAGING);
}

/** What a run that died left on its way to the Trash is put back before anything else, for a video kept on this Mac, archived or not: null when there
    was nothing or all of it is back, "at-work" when another run holds the video, "partial" when some of it could not go back. It takes no lock and
    writes nothing when there is nothing to put back. */
function putBackLeftover(ctx, video, { rename }) {
  const { found, record } = video;
  if (!found || !record || !keptOnAMac(record) || record.local.on !== ctx.machine) return null;
  const work = workOf(ctx, found);
  if (!work || work.code || !ctx.lstat(join(work.at, STAGING))) return null;
  return locked(ctx, found, () => (pinned(work.at, () => putBack(rename), { root: work.id }) ? null : "partial"));
}

/** What stays of `video`, in one line, each sentence only when it is true of what is there. Its projects are not said of a gated video. */
/** Whether the sheet may not say its original is in Dropbox: she deleted the recording from there, and Original files is not seen to hold it,
    whether nothing is there or it can't be looked at. */
function originalUnsaid(ctx, { found, record }) {
  if (!deletedOnPurpose(ctx.home, record)) return false;
  try {
    lstatSync(join(found.folder, ORIGINALS_FOLDER, record.video.file));
    return false;
  } catch (e) {
    return true;
  }
}

function staysOf(ctx, video, { captions }) {
  const { found, record } = video;
  const main = record.finished?.parts?.main?.file;
  const handedOff = Number.isInteger(record.finished?.revision);
  const final = handedOff && typeof main === "string" && ctx.stat(join(found.folder, main))?.isFile();
  const stays = !handedOff ? "stays" : final ? "stays-final" : "stays-handoff";
  const lines = [W[originalUnsaid(ctx, video) ? `${stays}-gone` : stays]];
  if (video.gated === false) {
    if (projectsOf(record).some((project) => !byReelKit(project))) lines.push(W.projects);
    if (projectsOf(record).some(byReelKit)) lines.push(W["reel-kit"]);
  }
  if (captions) lines.push(W.captions);
  return lines.join(" ");
}

const bytesOf = (items) => items.reduce((n, item) => n + item.bytes, 0);

/** Whether taking `items` takes the last copy there is of a recording she deleted from Dropbox: it is taken, nothing is in Original files under its name, and
    history/ holds none of it set aside. */
function lastCopy(ctx, video, items) {
  const { found, record } = video;
  if (!deletedOnPurpose(ctx.home, record) || !items.some((item) => item.role === "recording")) return false;
  try {
    lstatSync(join(found.folder, ORIGINALS_FOLDER, record.video.file));
    return false;
  } catch (e) {
    return e.code === "ENOENT" && !olderStays(video);
  }
}

/** `node trash.js look`: what of the video `request.id` would go to the Trash, what stays and each file's key, or why nothing may. It changes nothing
    but to put back what a run that died left (putBackLeftover). */
async function look({ ctx, request, deps }) {
  const doors = doorsOf(ctx, deps);
  const first = videoOf(ctx, request.id);
  const left = putBackLeftover(ctx, first, doors);
  if (left) return { error: refusal(left, first.name) };
  const video = videoOf(ctx, request.id);
  const seen = judge(ctx, video, doors);
  if (seen.code) return { error: refusal(seen.code, video.name) };
  const roles = ROLES.filter((role) => seen.items.some((item) => item.role === role));
  return {
    title: W.title(video.name),
    list: [W.these, ...roles.map((role) => W[role === "recording" && originalUnsaid(ctx, video) ? "recording-gone" : role](sizeText(bytesOf(seen.items.filter((item) => item.role === role)))))],
    stays: staysOf(ctx, video, seen),
    warning: [video.record.archived && W.warning, lastCopy(ctx, video, seen.items) && W["last-copy"]].filter(Boolean).join(" ") || null,
    button: W.button,
    keys: seen.items.map((item) => item.key)
  };
}
look.one = true;

/** With the process in the work folder: each item renamed into a new STAGING folder under its own path, after one more look: still a regular file,
    not a link, the one its key names, in a folder of the work folder's own. false at the first that is not, or that will not move. */
function stage(items, rename) {
  try {
    mkdirSync(STAGING);
    for (const item of items) {
      const [sub] = item.rel.split("/");
      const folder = lstatSync(sub, { throwIfNoEntry: false });
      const s = lstatSync(item.rel, { throwIfNoEntry: false });
      if (!folder?.isDirectory() || !s?.isFile() || s.dev !== item.dev || s.ino !== item.ino) return false;
      mkdirSync(join(STAGING, sub), { recursive: true });
      rename(item.rel, join(STAGING, item.rel));
    }
    return true;
  } catch (e) {
    if (!coded(e)) throw e;
    return false;
  }
}

/** The most bytes of a video's name the folder in the Trash takes: a name on this disk is 255 at most, and the words and number after it need the rest. */
const NAME_BYTES = 200;
/** `text` cut to at most `bytes` bytes, no character cut in two. */
function cutToBytes(text, bytes) {
  let kept = "";
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    if (Buffer.byteLength(kept + segment) > bytes) break;
    kept += segment;
  }
  return kept.trimEnd();
}

/** With the process in the work folder: STAGING renamed into the Trash as a folder of the video's name, with the next number while the one of that
    name holds something. false when the Trash will not have it: it is then where it was. */
function toTrash(trash, name, rename) {
  for (let n = 1; n <= 99; n += 1) {
    try {
      rename(STAGING, join(trash, W.folder(cutToBytes(fileSafe(name), NAME_BYTES), n)));
      return true;
    } catch (e) {
      if (!coded(e)) throw e;
      if (!["ENOTEMPTY", "EEXIST", "ENOTDIR"].includes(e.code)) return false;
    }
  }
  return false;
}

/** Move what `keys` name of `video`, whose locks this run holds and which judge has passed: staged, asked once more whether it may go, then into the
    Trash. Gives the script's last answer. */
async function move(ctx, video, keys, { id, stop, doors }) {
  const { found } = video;
  const list = itemsOf(ctx, video);
  if (list.code) return done(list.code, video.name);
  const now = list.items.map((item) => item.key).sort();
  if (now.length !== keys.length || [...keys].sort().some((key, i) => key !== now[i])) return done("changed", video.name);
  // A stop that came meanwhile is heard once this yields. None is heeded from here on.
  await new Promise((resolve) => setImmediate(resolve));
  if (stop.stopping) return done("stopped", video.name);

  const { work, items } = list;
  const inWork = (fn) => pinned(work.at, fn, { root: work.id });
  /** Put every file back, and answer `code`, or "partial" when one could not go back. */
  const undo = (code, name) => done(inWork(() => putBack(doors.rename)) ? code : "partial", name);
  if (!inWork(() => stage(items, doors.rename))) return undo("changed", video.name);
  // Asked again of the files where they now are: the whole of the only-copy rule, and whether the video may still be used.
  const held = videoOf(ctx, id);
  if (mayUse(ctx, held, { gated: true }) || held.found.name !== found.name) return undo("not-now", held.name);
  const recording = items.find((item) => item.role === "recording");
  const why = !deletedOnPurpose(ctx.home, held.record) && onlyCopy(ctx, held, { recording: recording ? join(work.at, STAGING, recording.rel) : null, uploaded: doors.uploaded });
  if (why) return undo(why, held.name);
  const last = lastCopy(ctx, held, items);
  if (!inWork(() => toTrash(doors.trash, held.name, doors.rename))) return undo("refused", held.name);
  // The record still lists this Mac's copy, which is nowhere now: the launch agent unlists it at its next run, and nothing runs it by the clock.
  if (last) askAgent(ctx, nameIn(held.record));

  // The rough cut has no row of its own, so it is not noted.
  try {
    noteTrashed(ctx.home, id, items.map((item) => item.role), new Date(ctx.now()).toISOString());
  } catch (e) {
    logTo(ctx.home)(`${nameIn(held.record)}: what was moved to the Trash could not be noted (${e.code || "an error"}).`);
  }
  return { ok: true, code: "done", words: W.done(held.name, sizeText(bytesOf(items))) };
}

/** `node trash.js take`: move what `request.keys` name, as look gave them, to the Trash. The answer lock is taken first, so that Archive and Unarchive
    cannot come between, then everything look asks is asked again, then the episode's lock is taken, and both are held to the end, so that no reading,
    upload, release or hand-off starts and an update waits. Null, which ends the script with 1, for a line that is no request of its own. */
async function take({ ctx, request, stop, deps }) {
  const { id, keys } = request;
  if (!Array.isArray(keys) || !keys.every((key) => typeof key === "string")) return null;
  const doors = doorsOf(ctx, deps);
  const first = videoOf(ctx, id);
  const left = putBackLeftover(ctx, first, doors);
  if (left) return done(left, first.name);
  const asked = videoOf(ctx, id);
  if (mayUse(ctx, asked, { gated: true })) return done("not-now", asked.name);
  const answer = takeAnswerLock(ctx, asked.found.name, COMMAND);
  if (!answer) return done("at-work", asked.name);
  try {
    const video = videoOf(ctx, id);
    // A video found in another folder now is not the one whose lock is held.
    if (!video.found || video.found.name !== asked.found.name) return done("not-now", video.name);
    const seen = judge(ctx, video, doors);
    if (seen.code) return done(seen.code, video.name);
    const lock = lockOf(ctx.home, video.found.name);
    const took = takeEpisodeLock(lock, KEEPING_COMMAND, ctx.alive);
    if (!took.taken) return done("at-work", video.name);
    try {
      return await move(ctx, video, keys, { id, stop, doors });
    } finally {
      releaseEpisodeLock(lock, took.text);
    }
  } finally {
    releaseEpisodeLock(answer.file, answer.text);
  }
}

/** The verbs, by their names (app-only.js appMain). */
const VERBS = Object.freeze({ look, take });

/** `node trash.js <verb>`, run by app-only.js appMain, whose `options` are a test's stand-ins. Resolves to the exit code. */
export const trashMain = (argv, options = {}) => appMain(argv, { ...options, verbs: VERBS });

if (isMain(import.meta.url)) {
  trashMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
    process.stdin.destroy();
  });
}

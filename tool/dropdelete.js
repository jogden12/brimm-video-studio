// Delete from Dropbox… (spec 2026-12-16-library-window-design 5.11; plan 2026-12-23-library-window-l4c, Tasks 3 and 4): the recording of a video
// deleted from its own Original files in Dropbox, with the video's poster. Only the app runs it, and it refuses more than app-only.js appMain does
// (refusesHere): no chat, no Terminal.
//   node dropdelete.js look   reads {"id":"…"} and answers one line: the dialog's sentences and the keys of what it saw
// The one file is <episode>/Original files/<record.video.file>, built from the video's record alone: never a path the window sends, a search, or the
// Mac's copy. Nothing in Original files is ever opened or read, only looked at (lstat), listed and unlinked, so that an online-only file is not brought
// down. Every line said is one of app-only.js FILES_WORDS: never a path, a file's name or an error's own words.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { FILES_WORDS, appMain, mayUse, pendingState, videoOf } from "./app-only.js";
import { plainName } from "./app.js";
import { argsOf } from "./chain.js";
import { dropboxHelpers } from "./cloud.js";
import { isOriginalDeleted } from "./deleted-note.js";
import { episodeIndex } from "./duplicates.js";
import { atWorkOn, shownFolder } from "./edit.js";
import { conflictedOf, heldElsewhere, isFromPlan } from "./episode.js";
import { isMain } from "./is-main.js";
import { sizeText } from "./kinds.js";
import { isMedia } from "./lib.js";
import { lockFor } from "./loosened.js";
import { listsOriginal } from "./originals.js";
import { posterPath } from "./posters.js";
import { shownByIdFolder } from "./reveal.js";
import { episodeFilesFolder, episodeWork, readSettings, workFolder } from "./settings.js";
import { TRASH_STAGING } from "./trash-note.js";
import { ORIGINALS_FOLDER } from "./where.js";

const W = FILES_WORDS.dropdelete;
/** The app's own program, as argsOf reads a process's executable: with at most flags of one dash after it, as macOS may give one. */
const APP_PROGRAM = /\/BRIMM Video Studio\.app\/Contents\/MacOS\/BRIMM Video Studio(?: -[^-].*)?$/;

/** The line for `code` about the video `name`: Delete's own, or one any verb says. A video with no name to give takes "not-now"'s. */
function refusal(code, name) {
  if (!name) return { code: "not-now", words: FILES_WORDS["not-now"](name) };
  const line = W[code] ?? FILES_WORDS[code];
  return { code, words: typeof line === "function" ? line(name) : line };
}

/** Whether this script refuses here, though appMain lets it run: no process between this one and launchd is the app's program (a direct child of launchd,
    or a command in a Terminal), or BRIMM_VIDEO_HOME makes up a home whose settings name a root outside the system's temp folder, under which the locks,
    the note and the Mac's copy would be looked for in the wrong place. */
export function refusesHere({ chain, env, home }) {
  if (!chain.slice(1).some((one) => APP_PROGRAM.test(argsOf(one.args).exe))) return true;
  if (env.BRIMM_VIDEO_HOME === undefined) return false;
  try {
    return !realpathSync.native(readSettings(home).settings.root).startsWith(`${realpathSync.native(tmpdir())}/`);
  } catch (e) {
    return true;
  }
}

/** What is at `path`, never through a link: its stat; null when nothing is there, for certain; undefined when it cannot be told. */
function seen(ctx, path) {
  try {
    return ctx.lstat(path) ?? null;
  } catch (e) {
    return e.code === "ENOENT" ? null : undefined;
  }
}

/** The names in the folder `dir`, at any depth with `deep`: [] when nothing is there. Throws when it cannot be listed. */
function namesIn(dir, { deep = false } = {}) {
  try {
    return readdirSync(dir, { recursive: deep }).map(String);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

/** Whether the folder `dir` is the folder `name` of this video's own: a folder, not a link, whose real path is under `real`, the real path of the
    folder that holds it, at `parts`. */
function ownFolder(ctx, dir, real, ...parts) {
  try {
    return Boolean(ctx.lstat(dir)?.isDirectory()) && realpathSync.native(dir) === join(realpathSync.native(real), ...parts);
  } catch (e) {
    return false;
  }
}

/** The recording of the video `video` (videoOf's answer) in its own Original files: { name, bytes, dev, ino, whole, gone, folder }, `folder` the id
    of Original files itself; `gone`, with the record's size, when nothing is there for certain; { code: "missing" } when what is there is not the file
    the record was written of. Its record lists the copy, or is marked deleted and the file is back. */
function recordingOf(ctx, { found, record }) {
  const missing = { code: "missing" };
  const name = record.video?.file;
  const original = record.local?.original;
  if (!plainName(name) || original?.file !== name || !(listsOriginal(record) || isOriginalDeleted(record))) return missing;
  const dir = join(found.folder, ORIGINALS_FOLDER);
  const gone = (folder) => ({ name, bytes: original.bytes, gone: true, folder });
  const top = seen(ctx, dir);
  if (top === null) return gone(null);
  if (!top || !ownFolder(ctx, dir, ctx.episodes, found.name, ORIGINALS_FOLDER)) return missing;
  const folder = `${top.dev}:${top.ino}`;
  const path = join(dir, name);
  const s = seen(ctx, path);
  if (s === null) return gone(folder);
  if (!s || !s.isFile() || s.size !== original.bytes) return missing;
  return { name, bytes: s.size, dev: s.dev, ino: s.ino, whole: ctx.isWhole(path), gone: false, folder };
}

/** The video's poster, { dev, ino }, when it is a plain file in the episode's own poster/; else null. */
function posterOf(ctx, { found, record }) {
  const path = posterPath(found.folder, record);
  if (!ownFolder(ctx, dirname(path), ctx.episodes, found.name, basename(dirname(path)))) return null;
  const s = seen(ctx, path);
  return s?.isFile() ? { dev: s.dev, ino: s.ino } : null;
}

/** Whether `name`, an entry of history/, is the recording `file` set aside: with Dropbox's bracketed words taken out, it ends with the file's name,
    whatever its case (as resolve names what it sets aside). */
const setAside = (name, file) => conflictedOf(basename(name)).toLowerCase().endsWith(file.toLowerCase());

/** Whether this Mac's own copy of the recording, at `mine` (a stat `s`), is the file the record was written of, whole, in the video's own folder of
    this Mac's own work folder. */
function copyHere(ctx, { found, record }, mine, s) {
  const { bytes, mtimeMs } = record.local.original;
  if (!s.isFile() || s.size !== bytes || s.mtimeMs !== mtimeMs) return false;
  const work = join(realpathSync.native(ctx.home), "BRIMM Video Work");
  if (ctx.root) {
    const root = realpathSync.native(ctx.root);
    if (work === root || work.startsWith(`${root}/`)) return false;
  }
  return realpathSync.native(dirname(mine)) === join(work, found.name, "video") && ctx.isWhole(mine);
}

/** Whether, with this Mac's copy gone, there is no other copy that Studio knows of or could have made: nothing else in Original files, no other media in
    history/, no copy Play or Show in Finder made, nothing on its way to the Trash, no other work folder with the file, and no other video of the library
    that is this recording. Throws when one of these cannot be told. */
function noneElsewhere(ctx, video) {
  const { found, record } = video;
  const file = record.video.file;
  if (namesIn(join(found.folder, ORIGINALS_FOLDER)).some((name) => name !== file && name !== ".DS_Store")) return false;
  if (namesIn(join(found.folder, "history"), { deep: true }).some((name) => isMedia(basename(name)) && !setAside(name, file))) return false;
  // The copies Play or Show in Finder made, by the folder's name, or on an open-lock Mac by the video's id.
  const shown = [shownFolder(ctx.home, found.name), ...(lockFor(ctx.settings, ctx.deps) === "open" ? [shownByIdFolder(ctx.home, record.id)] : [])];
  const ending = extname(file).toLowerCase();
  if (shown.some((dir) => namesIn(dir).some((name) => extname(name).toLowerCase() === ending))) return false;
  if (seen(ctx, join(episodeWork(ctx.home, found.name), TRASH_STAGING)) !== null) return false;
  for (const name of namesIn(workFolder(ctx.home))) {
    if (name === found.name) continue;
    try {
      lstatSync(join(episodeFilesFolder(ctx.home, name), file));
      return false;
    } catch (e) {
      // ENOTDIR: a plain file in the work folder holds nothing.
      if (e.code !== "ENOENT" && e.code !== "ENOTDIR") return false;
    }
  }
  // As the import asks it of a video dropped again; one deleted from Dropbox that lists neither file holds no copy.
  const deletedOne = (one) => {
    const r = one.inForce;
    return Boolean(r) && isOriginalDeleted(r) && !listsOriginal(r) && r.files?.[r.video?.file] === undefined;
  };
  const except = (one) => one.name === found.name || deletedOne(one);
  return episodeIndex({ root: ctx.root, whole: () => true, except })(record.video.bytes, record.video.seconds) === null;
}

/** Whether another copy of the recording is left: "here", on this Mac; "none"; or "cant-tell". An older version set aside in history/ is judged apart. */
function copyOf(ctx, video) {
  const { found, record } = video;
  const mine = join(episodeFilesFolder(ctx.home, found.name), record.video.file);
  try {
    const s = seen(ctx, mine);
    if (s === undefined) return "cant-tell";
    if (s !== null) return copyHere(ctx, video, mine, s) ? "here" : "cant-tell";
    return noneElsewhere(ctx, video) ? "none" : "cant-tell";
  } catch (e) {
    return "cant-tell";
  }
}

/** Whether a private video has other files in Dropbox: anything in history/, or a media file in final/. Told as so where it cannot be listed. */
function otherFiles({ found }) {
  try {
    return namesIn(join(found.folder, "history")).length > 0 || namesIn(join(found.folder, "final")).some(isMedia);
  } catch (e) {
    return true;
  }
}

/** Whether history/ holds the recording set aside. One that cannot be listed says nothing: copyOf then cannot tell. */
function olderStays({ found, record }) {
  try {
    return namesIn(join(found.folder, "history"), { deep: true }).some((name) => setAside(name, record.video.file));
  } catch (e) {
    return false;
  }
}

/** What Delete would take of the video `video` (videoOf's answer), and what would be left: { recording, poster, copy, history, rest, toPost }, or
    { code } with why there is nothing of it to delete. */
export function itemsOf(ctx, video) {
  const { record } = video;
  if (isFromPlan(record) || !(listsOriginal(record) || isOriginalDeleted(record))) return { code: "nothing" };
  const recording = recordingOf(ctx, video);
  // A marked record whose file is gone is deleted already.
  if (recording.gone && isOriginalDeleted(record)) return { code: "not-now" };
  if (recording.code) return recording;
  const copy = copyOf(ctx, video);
  return {
    recording,
    poster: posterOf(ctx, video),
    copy,
    history: olderStays(video),
    rest: video.gated !== false && otherFiles(video),
    toPost: record.finished?.parts?.main?.import === true && copy !== "here"
  };
}

/** Whether the video may be deleted from now: { code } with why not, or { code: null, items }. It writes nothing and takes no lock. */
function judge(ctx, video, { uploaded }) {
  if (mayUse(ctx, video, { gated: true })) return { code: "not-now" };
  const { found, record } = video;
  if (heldElsewhere(record, ctx.machine) || atWorkOn(ctx, found, record)) return { code: "at-work" };
  if (pendingState(ctx.home, "original", record.id) !== "none") return { code: "uploading" };
  const items = itemsOf(ctx, video);
  if (items.code) return items;
  if (!items.recording.gone && uploaded(join(found.folder, ORIGINALS_FOLDER, items.recording.name)) !== true) return { code: "not-uploaded" };
  return { code: null, items };
}

/** The dialog's sentences for `items`: { list, stays, warning }. */
function sentences({ recording, copy, history, rest, toPost }) {
  const size = sizeText(recording.bytes);
  // "No other copy is left." is never said beside an older copy in the history: that sentence stands in its place.
  const left = copy === "here" ? W.here : copy === "none" ? (history ? null : W.none) : W["cant-tell"];
  const warning = [toPost && W["to-post"], !recording.gone && W.last].filter(Boolean).join(" ");
  return {
    list: [recording.gone ? W.gone(size) : W.first(size)],
    stays: [left, history && W.history, rest && W.rest].filter(Boolean).join(" "),
    warning: warning || null
  };
}

/** A key of what `parts` say: it names nothing. */
const keyOf = (...parts) => createHash("sha256").update(parts.join(":")).digest("hex").slice(0, 12);

/** The keys of what was seen and of the sentences she read: take is given them back, and deletes only while they are the same. */
function keysOf({ recording, poster }, { list, stays, warning }) {
  const { folder, dev, ino, bytes, whole, gone } = recording;
  return [
    gone ? keyOf(folder, "gone") : keyOf(folder, dev, ino, bytes, whole ? "whole" : "online"),
    ...(poster ? [keyOf(poster.dev, poster.ino)] : []),
    keyOf(...list, stays, warning ?? "")
  ];
}

/** `node dropdelete.js look`: the dialog for the video `request.id`, or why nothing of it may be deleted. It changes nothing. */
async function look({ ctx, request, deps }) {
  const video = videoOf(ctx, request.id);
  const judged = judge(ctx, video, dropboxHelpers(deps));
  if (judged.code) return { error: refusal(judged.code, video.name) };
  const said = sentences(judged.items);
  return { title: W.title(video.name), ...said, button: W.button, keys: keysOf(judged.items, said) };
}
look.one = true;

/** The verbs, by their names (app-only.js appMain). */
const VERBS = Object.freeze({ look });

/** `node dropdelete.js <verb>`, run by app-only.js appMain, whose `options` are a test's stand-ins. Resolves to the exit code. */
export const dropdeleteMain = (argv, options = {}) => appMain(argv, { ...options, verbs: VERBS, refuses: refusesHere });

if (isMain(import.meta.url)) {
  dropdeleteMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
    process.stdin.destroy();
  });
}

// A video's original brought down from Dropbox for the library window, and kept in the cloud only again (spec 2026-12-16-library-window-design 5.11;
// plan 2026-12-22-library-window-l4b, Tasks 3 and 4). Only the app runs it, as it runs add.js (app-only.js appMain), and her chat cannot.
//   node cloud.js down      reads one line, {"id":"…"}, says how far it has got, a line at a time, and ends with one done line
//   node cloud.js online    reads one line, {"id":"…"}, and ends with one done line
// The one file either touches is the recording in the video's own Original files, found from its record (originalOf) and never from anything the
// window sends. Download writes and deletes nothing: it reads the file through (dropbox.js readThrough), and Dropbox brings its data down, so one that
// fails or is stopped leaves the file in the cloud as it was. Keep in the cloud only frees this Mac's room by Dropbox's own helper (dropbox.js
// makeOnlineOnly), which is macOS's own eviction and not a delete, so the file stays in Dropbox: only once Dropbox says it has it uploaded, only when
// Studio has nothing left to do with this Mac's own copy of the recording, and writing nothing but the episode's lock (in the episode's work folder on
// this Mac), which it holds meanwhile.
// Every line said is one of app-only.js FILES_WORDS: never a path, a file's name or a helper's own words.
import { spawn } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { PROGRESS_BYTES, ROOM_SPARE, partWords } from "./add.js";
import { FILES_WORDS, appMain, mayUse, pendingState, videoOf } from "./app-only.js";
import { plainName } from "./app.js";
import { lockOf, releaseEpisodeLock, takeEpisodeLock } from "./detached.js";
import { deletedOnPurpose } from "./deleted-note.js";
import { makeOnlineOnly, readThrough, uploadedOf } from "./dropbox.js";
import { atWorkOn } from "./edit.js";
import { isMain } from "./is-main.js";
import { KEEPING_COMMAND, listsOriginal } from "./originals.js";
import { episodeFilesFolder, episodeWork } from "./settings.js";
import { findPrograms } from "./unedited.js";
import { ORIGINALS_FOLDER } from "./where.js";

/** The one file either verb touches: the video's recording in its episode's Original files, { path, bytes, dev, ino }, or { code: "missing" }.
    `video` is videoOf's answer. Its record lists the copy (originals.js listsOriginal) and keeps what it was there (local.original, of the same
    file), and the path is the episode's folder, Original files and the record's file name, a plain one: nothing the window sends is a part of it.
    The file is a regular one and not a link, in the episode's own Original files (not a link to another folder), of local.original's size. */
export function originalOf(ctx, video) {
  const missing = { code: "missing" };
  const { found, record } = video;
  // A recording she deleted is no original, whatever a record that came back lists (plan L4c): nothing downloads it, or copies it.
  if (!listsOriginal(record) || deletedOnPurpose(ctx.home, record)) return missing;
  const file = record.video.file;
  const original = record.local?.original;
  if (!plainName(file) || original?.file !== file) return missing;
  const path = join(found.folder, ORIGINALS_FOLDER, file);
  try {
    const s = ctx.lstat(path);
    if (!s || !s.isFile() || s.size !== original.bytes) return missing;
    if (realpathSync.native(dirname(path)) !== join(realpathSync.native(found.folder), ORIGINALS_FOLDER)) return missing;
    return { path, bytes: s.size, dev: s.dev, ino: s.ino };
  } catch (e) {
    return missing;
  }
}

/** The codes a verb ends well with; any other is a refusal or a failure. */
const WELL = new Set(["done", "here", "cloud"]);
/** The answer of the verb `verb` with the code `code` for the video named `name` (videoOf's; "" for one whose record cannot be believed): the
    verb's own line in FILES_WORDS, or the line any verb says ("at-work", "missing", "not-now"). */
const answerOf = (verb, code, name) => ({ ok: WELL.has(code), code, words: (FILES_WORDS[verb][code] ?? FILES_WORDS[code])(name) });

/** Bring down from Dropbox the file at `path`, `bytes` long, that is not whole on this Mac: down, and Copy to… (copyout.js) before it copies such a
    file. It asks first for room on the file's disk, what it takes and ROOM_SPARE, then says how far it has got at 0 bytes, at the end, and in between
    at most every PROGRESS_BYTES, and a stop sends the reader SIGTERM. It gives "room", "failed" (the disk would not say), "stopped" (a stop before a
    reader started), "read" (the reader read it to the end) or "unread" (it did not). Nothing is written or deleted: Dropbox brings the data down as
    the file is read, so one that fails or is stopped leaves the file in the cloud as it was. */
export async function bringDown(ctx, { path, bytes }, { tell, stop, deps }) {
  // Room, before a reader starts: what the file takes and ROOM_SPARE, on its own disk.
  try {
    const s = ctx.statfs(path);
    if (!(s.bavail * s.bsize >= bytes + ROOM_SPARE)) return "room";
  } catch (e) {
    return "failed";
  }

  const every = deps.progressBytes || PROGRESS_BYTES;
  let told = -1;
  /** Say that the reader has read `n` bytes of the file; nothing once a stop has come. */
  const progress = (n) => {
    const at = Math.max(0, Math.min(n, bytes));
    if (stop.stopping || at === told || (told >= 0 && at < bytes && at - told < every)) return;
    told = at;
    tell({ done: at, total: bytes, words: FILES_WORDS.down.bringing(partWords(at, bytes)) });
  };
  progress(0);
  if (stop.stopping) return "stopped";

  // The reader has no progress of its own to give (dropbox.js readThrough), so its stdout is read on the way, as add.js addOne reads it.
  let reader = null;
  const tapped = (program, args, options) => {
    const child = (reader = (deps.spawn || spawn)(program, args, options));
    let held = "";
    child.stdout?.on("data", (chunk) => {
      const lines = (held + chunk).split("\n");
      held = lines.pop();
      for (const one of lines) if (/^\s*\d+\s*$/.test(one)) progress(Number(one));
    });
    return child;
  };
  const off = stop.on(() => {
    try {
      reader?.kill("SIGTERM");
    } catch (e) {
      // A reader that cannot be signalled has ended already.
    }
  });
  try {
    await readThrough(path, { spawn: tapped, quietMs: deps.quietMs, bin: deps.bin, xcodeTools: deps.xcodeTools });
    return "read";
  } catch (e) {
    // What the reader says may name the file: none of it is said.
    return "unread";
  } finally {
    off();
  }
}

/** `node cloud.js down`: bring the original of the video `request.id` down from Dropbox. Answers { ok, code, words }: "done", or "here" when it is on
    this Mac already, else "not-now" (app-only.js mayUse: a private video, another Mac's, …), "missing" (originalOf), "room", "failed" or "stopped"
    (bringDown). */
async function down({ ctx, request, tell, stop, deps }) {
  const answer = (code, name) => answerOf("down", code, name);
  const video = videoOf(ctx, request.id);
  if (mayUse(ctx, video)) return answer("not-now", video.name);
  const original = originalOf(ctx, video);
  if (original.code) return answer(original.code, video.name);
  const { path } = original;
  if (ctx.isWhole(path)) return answer("here", video.name);
  const brought = await bringDown(ctx, original, { tell, stop, deps });
  if (brought !== "read" && brought !== "unread") return answer(brought, video.name);

  // The video is looked at again for its name, since the read may have taken long: one answered a session meanwhile is said by its label.
  const { name } = videoOf(ctx, request.id);
  if (!name) return answer("not-now", "");
  if (stop.stopping) return answer("stopped", name);
  return brought === "read" && !originalOf(ctx, video).code && ctx.isWhole(path) ? answer("done", name) : answer("failed", name);
}

/** Dropbox's two helpers, as originals.js asks them, unless a test gives others (`deps.uploaded`, `deps.onlineOnly`): brimm-uploaded and
    brimm-online-only beside node, or their .swift files where Xcode's command line tools are (unedited.js findPrograms). */
export function dropboxHelpers(deps) {
  let found = null;
  const tools = () => (found ??= deps.tools || findPrograms());
  return {
    uploaded: deps.uploaded || ((path) => {
      const { swift, bin } = tools();
      return uploadedOf(path, { swift, bin });
    }),
    onlineOnly: deps.onlineOnly || ((path, said) => {
      const { swift, bin } = tools();
      return makeOnlineOnly(path, { swift, bin, said });
    })
  };
}

/** Whether anything is at the name of this Mac's own copy of the recording, in the episode's video/ folder, or that cannot be told. */
function macCopyThere(ctx, { found, record }) {
  try {
    return ctx.lstat(join(episodeFilesFolder(ctx.home, found.name), record.video.file)) !== undefined;
  } catch (e) {
    return true;
  }
}

/** The code Keep in the cloud only ends with for the original `was` (originalOf's) of `video`, which Studio has nothing left to do with: "not-uploaded"
    when Dropbox does not say it has it, else "done" when Dropbox has freed this Mac's room of it, and "failed" when it has not. */
function freeOriginal(ctx, video, was, { uploaded, onlineOnly }) {
  if (uploaded(was.path) !== true) return "not-uploaded";
  // The file once more, its size among it (originalOf), since what Dropbox said was of the one looked at before it was asked.
  const now = originalOf(ctx, video);
  if (now.code || now.dev !== was.dev || now.ino !== was.ino) return "failed";
  // Dropbox's words of why not may name the file: none of them is taken.
  return onlineOnly(was.path, () => {}) === true ? "done" : "failed";
}

/** `node cloud.js online`: keep the original of the video `request.id` in the cloud only, freeing this Mac's room. Answers { ok, code, words }: "done",
    or "cloud" when it is in the cloud only already, else "not-now" (app-only.js mayUse), "at-work" (edit.js atWorkOn, or the episode's lock is taken),
    "missing" (originalOf), "not-done" (a check of the original is still owed, or this Mac's own copy of the recording is still there), "not-uploaded"
    or "failed". No only copy of a recording can be lost by it: the file stays in Dropbox, uploaded by Dropbox's own word just before; what frees it
    is macOS's own eviction, not a delete; and nothing is freed while Studio still means to compare or take off this Mac's copy. The episode's lock is
    held from before the record is read again to the last of it, so that no check of the original takes the Mac's copy off meanwhile. */
async function online({ ctx, request, deps }) {
  const answer = (code, name) => answerOf("online", code, name);
  const video = videoOf(ctx, request.id);
  if (mayUse(ctx, video)) return answer("not-now", video.name);
  const { found, record } = video;
  if (atWorkOn(ctx, found, record)) return answer("at-work", video.name);
  // The lock makes no folder of its own.
  mkdirSync(episodeWork(ctx.home, found.name), { recursive: true });
  const lock = lockOf(ctx.home, found.name);
  const took = takeEpisodeLock(lock, KEEPING_COMMAND, ctx.alive);
  if (!took.taken) return answer("at-work", video.name);
  try {
    const held = videoOf(ctx, request.id);
    // A video found in another folder now is not the one whose lock is held.
    if (mayUse(ctx, held) || held.found.name !== found.name) return answer("not-now", held.name);
    const original = originalOf(ctx, held);
    if (original.code) return answer(original.code, held.name);
    if (!ctx.isWhole(original.path)) return answer("cloud", held.name);
    if (pendingState(ctx.home, "original", held.record.id) !== "none" || macCopyThere(ctx, held)) return answer("not-done", held.name);
    const code = freeOriginal(ctx, held, original, dropboxHelpers(deps));
    // The video is looked at again for its name, since Dropbox may have been long: one answered a session meanwhile is said by its label.
    const { name } = videoOf(ctx, request.id);
    return name ? answer(code, name) : answer("not-now", "");
  } finally {
    releaseEpisodeLock(lock, took.text);
  }
}

/** The verbs, by their names (app-only.js appMain). */
const VERBS = Object.freeze({ down, online });

/** `node cloud.js <verb>`, run by app-only.js appMain, whose `options` are a test's stand-ins. Resolves to the exit code. */
export const cloudMain = (argv, options = {}) => appMain(argv, { ...options, verbs: VERBS });

if (isMain(import.meta.url)) {
  cloudMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
    process.stdin.destroy();
  });
}

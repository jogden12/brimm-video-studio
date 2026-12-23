// A video's original brought down from Dropbox for the library window (spec 2026-12-16-library-window-design 5.11; plan
// 2026-12-22-library-window-l4b, Task 3). Only the app runs it, as it runs add.js (app-only.js appMain), and her chat cannot.
//   node cloud.js down    reads one line, {"id":"…"}, says how far it has got, a line at a time, and ends with one done line
// The one file it touches is the recording in the video's own Original files, found from its record (originalOf) and never from anything the window
// sends. Download writes and deletes nothing: it reads the file through (dropbox.js readThrough), and Dropbox brings its data down, so one that fails
// or is stopped leaves the file in the cloud as it was. Every line said is one of app-only.js FILES_WORDS: never a path or a file's name.
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { PROGRESS_BYTES, ROOM_SPARE, partWords } from "./add.js";
import { FILES_WORDS, appMain, mayUse, videoOf } from "./app-only.js";
import { plainName } from "./app.js";
import { readThrough } from "./dropbox.js";
import { isMain } from "./is-main.js";
import { listsOriginal } from "./originals.js";
import { ORIGINALS_FOLDER } from "./where.js";

/** The one file either verb touches: the video's recording in its episode's Original files, { path, bytes, dev, ino }, or { code: "missing" }.
    `video` is videoOf's answer. Its record lists the copy (originals.js listsOriginal) and keeps what it was there (local.original, of the same
    file), and the path is the episode's folder, Original files and the record's file name, a plain one: nothing the window sends is a part of it.
    The file is a regular one and not a link, in the episode's own Original files (not a link to another folder), of local.original's size. */
export function originalOf(ctx, video) {
  const missing = { code: "missing" };
  const { found, record } = video;
  if (!listsOriginal(record)) return missing;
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
const WELL = new Set(["done", "here"]);
/** The answer of the verb `verb` with the code `code` for the video named `name` (videoOf's; "" for one whose record cannot be believed): the
    verb's own line in FILES_WORDS, or the line any verb says ("missing", "not-now"). */
const answerOf = (verb, code, name) => ({ ok: WELL.has(code), code, words: (FILES_WORDS[verb][code] ?? FILES_WORDS[code])(name) });

/** `node cloud.js down`: bring the original of the video `request.id` down from Dropbox. Answers { ok, code, words }: "done", or "here" when it is on
    this Mac already, else "not-now" (app-only.js mayUse: a private video, another Mac's, …), "missing" (originalOf), "room", "failed" or "stopped".
    A stop sends the reader SIGTERM. It says how far it has got at 0 bytes, at the end, and in between at most every PROGRESS_BYTES. */
async function down({ ctx, request, tell, stop, deps }) {
  const answer = (code, name) => answerOf("down", code, name);
  const video = videoOf(ctx, request.id);
  if (mayUse(ctx, video)) return answer("not-now", video.name);
  const original = originalOf(ctx, video);
  if (original.code) return answer(original.code, video.name);
  const { path, bytes } = original;
  if (ctx.isWhole(path)) return answer("here", video.name);
  // Room, before a reader starts: what the file takes and ROOM_SPARE, on its own disk.
  try {
    const s = ctx.statfs(path);
    if (!(s.bavail * s.bsize >= bytes + ROOM_SPARE)) return answer("room", video.name);
  } catch (e) {
    return answer("failed", video.name);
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
  if (stop.stopping) return answer("stopped", video.name);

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
  let read = true;
  try {
    await readThrough(path, { spawn: tapped, quietMs: deps.quietMs, bin: deps.bin, xcodeTools: deps.xcodeTools });
  } catch (e) {
    // What the reader says may name the file: none of it is said.
    read = false;
  } finally {
    off();
  }

  // The video is looked at again for its name, since the read may have taken long: one answered a session meanwhile is said by its label.
  const { name } = videoOf(ctx, request.id);
  if (!name) return answer("not-now", "");
  if (stop.stopping) return answer("stopped", name);
  return read && !originalOf(ctx, video).code && ctx.isWhole(path) ? answer("done", name) : answer("failed", name);
}

/** The verbs, by their names (app-only.js appMain). */
const VERBS = Object.freeze({ down });

/** `node cloud.js <verb>`, run by app-only.js appMain, whose `options` are a test's stand-ins. Resolves to the exit code. */
export const cloudMain = (argv, options = {}) => appMain(argv, { ...options, verbs: VERBS });

if (isMain(import.meta.url)) {
  cloudMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
    process.stdin.destroy();
  });
}

// Copy to… (spec 2026-12-16-library-window-design 5.11; plan 2026-12-22-library-window-l4b, Task 5): a plain copy of a video's original recording,
// or of the main video of its hand-off, into a folder she picks. Only the app runs it, as it runs add.js (app-only.js appMain), and her chat cannot.
//   node copyout.js copy    reads one line, {"id":"…","what":"original"|"final","to":"/the/folder"}, says how far it has got, a line at a time,
//                           and ends with one done line
// It never copies a private video (app-only.js mayUse, asked again once a file is brought down and once the copy is whole), and never into Dropbox or
// one of Studio's own folders, however the folder is reached (destinationOf), or where that cannot be told. The copy is written whole in a hidden
// folder of its own in the chosen folder (copy-file.js), then given the video's name, never its file's (its label while its name is still the file's),
// and never over a file that is there. Nothing of the video changes, and nothing is removed but a hidden folder of a copy's own.
// Every line said is one of app-only.js FILES_WORDS: never a path, a file's name or an error's own words.
import { accessSync, closeSync, constants, fstatSync, fsync, openSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { PROGRESS_BYTES, ROOM_SPARE, dropboxTop, partWords } from "./add.js";
import { FILES_WORDS, appMain, mayUse, videoOf } from "./app-only.js";
import { plainName } from "./app.js";
import { bringDown, originalOf } from "./cloud.js";
import { NOT_OURS, NO_FOLLOW, checkHalf, checkMade, coded, fault, giveName, idOf, makeHalf, quietly, removeHalf, streamCopy } from "./copy-file.js";
import { namedByFile } from "./episode.js";
import { isMain } from "./is-main.js";
import { fileSafe } from "./names.js";
import { pinned, unpinned } from "./reel-kit-state.js";
import { cloudFolder, dropFolderOf, episodeWork, workFolder } from "./settings.js";
import { ORIGINALS_FOLDER, recordingAt } from "./where.js";

/** A half-made folder of a copy, `.brimm-copying-<pid>-<n>` (copy-file.js makeHalf): hidden in Finder. */
const PREFIX = ".brimm-copying-";
const LEFT = /^\.brimm-copying-(\d+)-\d+$/;
/** A folder's name, composed and in lower case, that holds "dropbox" as a word of its own: "BRIMM Dropbox", "Dropbox (Old)". */
const DROPBOX_WORD = /(?<![\p{L}\p{N}])dropbox(?![\p{L}\p{N}])/u;
const fold = (name) => name.normalize("NFC").toLowerCase();
const sync = promisify(fsync);
/** The most a copy's file name takes, in bytes: a disk takes 255, and a stick keeps a "._" file beside it, two more. */
const NAME_BYTES = 250;

// --- Where the copy may go ---

/** The folder `to`, a whole path, as a copy goes into it: { dir, id }, its real path (every link followed) with its device and inode, or
    { code } why not: "studio" (BRIMM Video, BRIMM Video Work, this Mac's drop folder, or a folder in one of them), "dropbox", "drop" (not a folder
    that can be written) or "cant-tell" (it, or a Dropbox, could not be found or looked at, or this Mac's settings name no BRIMM Video).
    A folder is in Dropbox when settings.js cloudFolder says so; when it is the top folder of the Dropbox that holds BRIMM Video (add.js dropboxTop)
    or in it; or when it, or a folder above it, has "dropbox" in its name as a word of its own, holds a Dropbox's own marks (a file .dropbox or a
    folder .dropbox.cache; the home's folder .dropbox is only its settings), or is by device and inode ~/Dropbox, that top folder or a Dropbox in
    ~/Library/CloudStorage. `deps.realpath`, `deps.stat`, `deps.readdir` and `deps.access` are a test's stand-ins. */
export function destinationOf(to, ctx, deps = {}) {
  const stat = deps.stat || statSync;
  const no = (code) => ({ code });
  const root = ctx.settings?.root;
  if (typeof to !== "string" || !isAbsolute(to) || typeof root !== "string" || !root) return no("cant-tell");
  /** What is at `path`, links followed, or null when nothing is. */
  const lookAt = (path) => {
    try {
      return stat(path) ?? null;
    } catch (e) {
      if (e?.code === "ENOENT" || e?.code === "ENOTDIR") return null;
      throw e;
    }
  };
  try {
    const dir = (deps.realpath || realpathSync.native)(to);
    const own = lookAt(dir);
    if (!own) return no("cant-tell");
    if (!own.isDirectory()) return no("drop");
    // The folder and each folder above it, up to "/".
    const chain = [{ at: dir, s: own }];
    for (let at = dirname(dir); at !== chain.at(-1).at; at = dirname(at)) {
      const s = lookAt(at);
      if (!s) return no("cant-tell");
      chain.push({ at, s });
    }
    const ids = new Set(chain.map(({ s }) => idOf(s)));
    /** Whether the folder at `path` is the chosen folder or one above it. */
    const holds = (path) => {
      const s = lookAt(path);
      return s !== null && ids.has(idOf(s));
    };
    // Without BRIMM Video there, neither its Dropbox nor what is in it can be told.
    if (!lookAt(root)) return no("cant-tell");
    if ([dropFolderOf(ctx.settings, ctx.home), workFolder(ctx.home), root].some(holds)) return no("studio");

    const top = dropboxTop(ctx);
    const storage = join(ctx.home, "Library", "CloudStorage");
    let kept = [];
    try {
      kept = (deps.readdir || readdirSync)(storage).filter((name) => fold(name).startsWith("dropbox")).map((name) => join(storage, name));
    } catch (e) {
      if (e?.code !== "ENOENT") throw e;
    }
    const marked = ({ at }) => DROPBOX_WORD.test(fold(basename(at))) || lookAt(join(at, ".dropbox"))?.isFile() === true || lookAt(join(at, ".dropbox.cache"))?.isDirectory() === true;
    // The folders of Dropbox are told by device and inode, the chosen folder's or one above it, so no other way of writing a path gets past.
    const inDropbox =
      cloudFolder(dir, ctx.home) === "Dropbox" ||
      [join(ctx.home, "Dropbox"), ...(top === null ? [] : [top]), ...kept].some(holds) ||
      chain.some(marked);
    if (inDropbox) return no("dropbox");

    try {
      (deps.access || accessSync)(dir, constants.W_OK | constants.X_OK);
    } catch (e) {
      if (!coded(e)) throw e;
      return no("drop");
    }
    return { dir, id: idOf(own) };
  } catch (e) {
    if (!coded(e)) throw e;
    return no("cant-tell");
  }
}

// --- What is copied ---

/** The file `file`, `bytes` long, in the folder `sub` of the folder `dir`: a regular file and no link, reached through no link below `dir`.
    { path, bytes, dev, ino }, or null. */
function fileIn(ctx, dir, sub, file, bytes) {
  if (!plainName(file) || !Number.isInteger(bytes)) return null;
  const path = join(dir, sub, file);
  try {
    const s = ctx.lstat(path);
    if (!s || !s.isFile() || s.size !== bytes) return null;
    if (realpathSync.native(dirname(path)) !== join(realpathSync.native(dir), sub)) return null;
    return { path, bytes, dev: s.dev, ino: s.ino };
  } catch (e) {
    return null;
  }
}

/** The file each "what" copies of `video` (videoOf's answer), { path, bytes, dev, ino }, or null when it is not where Studio left it. */
const SOURCES = Object.freeze({
  /** The recording where this Mac has it (where.js recordingAt): its own copy in the work folder's video/, else the one in Original files, looked
      at as Download looks at it (cloud.js originalOf). */
  original(ctx, video) {
    const { found, record } = video;
    const file = record.video?.file;
    if (!plainName(file)) return null;
    if (recordingAt(ctx, { folder: found.folder, record }) !== join(found.folder, ORIGINALS_FOLDER, file)) {
      return fileIn(ctx, episodeWork(ctx.home, found.name), "video", file, record.video.bytes);
    }
    const kept = originalOf(ctx, video);
    return kept.code ? null : kept;
  },
  /** The main video of its hand-off, a file straight in the episode's final/: only once it is handed off. */
  final(ctx, video) {
    const finished = video.record.finished;
    const main = finished?.parts?.main;
    if (!Number.isInteger(finished?.revision) || typeof main?.file !== "string" || !main.file.startsWith("final/")) return null;
    return fileIn(ctx, video.found.folder, "final", main.file.slice("final/".length), main.bytes);
  }
});

// --- copy ---

/** The copy's file name before any number (FILES_WORDS.copy.fileName), from `text`, the video's name or its label, made safe for one ("video" when
    there is neither). It never begins with a dot,
    which would hide it in Finder, and it is cut, whole characters only, to where the name with " 99" in it is NAME_BYTES or less. */
function copyName(text, parts) {
  let chars = [...(fileSafe(text).replace(/^[.\s]+/, "") || "video")];
  const long = () => Buffer.byteLength(FILES_WORDS.copy.fileName(chars.join(""), { ...parts, n: 99 })) > NAME_BYTES;
  while (chars.length > 1 && long()) chars = chars.slice(0, -1);
  return FILES_WORDS.copy.fileName(chars.join("").trimEnd(), parts);
}

/** The answer with the code `code` for the video named `name` (videoOf's; "" for one whose record cannot be believed): its line in `lines`, which
    are copy's own, or Download's while a file is brought down, or the line any verb says ("missing", "not-now"). */
function answerOf(code, name, lines = FILES_WORDS.copy) {
  const line = lines[code] ?? FILES_WORDS[code];
  return { ok: code === "done", code, words: typeof line === "function" ? line(name) : line };
}

/** "room" when the disk of `path` lacks `bytes` and ROOM_SPARE more, "failed" when it will not say, else null. */
function roomAt(ctx, path, bytes) {
  try {
    const s = ctx.statfs(path);
    return s.bavail * s.bsize >= bytes + ROOM_SPARE ? null : "room";
  } catch (e) {
    return "failed";
  }
}

/** Remove what copies into the folder `dest` left half-made whose run is gone (copy-file.js removeHalf: anything else stays). */
function sweep(ctx, dest) {
  quietly(() =>
    pinned(dest.dir, () => {
      for (const name of readdirSync(".")) {
        const pid = Number(LEFT.exec(name)?.[1]);
        if (pid && pid !== process.pid && !ctx.alive(pid)) quietly(() => removeHalf(name));
      }
    }, { root: dest.id })
  );
}

/** `node copyout.js copy`: copy the `request.what` ("original" or "final") of the video `request.id` into the folder `request.to`. Answers
    { ok, code, words }: "done", or why not: "not-now" (app-only.js mayUse: a private video, another Mac's, …), "missing" (the file is not where
    Studio left it), "dropbox", "cant-tell", "studio" or "drop" (destinationOf), "room", "failed" or "stopped"; while a file is brought down from
    Dropbox first, Download's lines for "room", "failed" and "stopped". It says how far it has got at 0 bytes, at the end, and in between at most
    every PROGRESS_BYTES. Null, which ends the script with 1, for a line that is no request of its own. */
async function copy({ ctx, request, tell, stop, deps }) {
  const { id, what, to } = request;
  if (!Object.hasOwn(SOURCES, what) || typeof to !== "string") return null;
  let video = videoOf(ctx, id);
  if (mayUse(ctx, video)) return answerOf("not-now", video.name);
  let source = SOURCES[what](ctx, video);
  if (!source) return answerOf("missing", video.name);
  const dest = destinationOf(to, ctx, deps);
  if (dest.code) return answerOf(dest.code, video.name);
  sweep(ctx, dest);
  // Room, before anything is brought down or made.
  const short = roomAt(ctx, dest.dir, source.bytes);
  if (short) return answerOf(short, video.name);

  // A file Dropbox keeps in the cloud is brought down first, as Download brings it.
  if (!ctx.isWhole(source.path)) {
    const brought = await bringDown(ctx, source, { tell, stop, deps });
    // The read may have taken long: the video, the file, the folder and its room are asked again before anything is written there.
    video = videoOf(ctx, id);
    if (mayUse(ctx, video)) return answerOf("not-now", video.name);
    if (brought !== "read" || !ctx.isWhole(source.path)) {
      return answerOf(stop.stopping ? "stopped" : brought === "room" ? "room" : "failed", video.name, FILES_WORDS.down);
    }
    source = SOURCES[what](ctx, video);
    if (!source) return answerOf("missing", video.name);
    const again = destinationOf(to, ctx, deps);
    if (again.code || again.id !== dest.id) return answerOf(again.code ?? "failed", video.name);
    const now = roomAt(ctx, dest.dir, source.bytes);
    if (now) return answerOf(now, video.name);
  }
  if (stop.stopping) return answerOf("stopped", video.name);

  const every = deps.progressBytes || PROGRESS_BYTES;
  let told = -1;
  /** Say that `n` bytes are copied; nothing once a stop has come. */
  const progress = (n, force = false) => {
    const at = Math.max(0, Math.min(n, source.bytes));
    if (stop.stopping || at === told || (!force && told >= 0 && at < source.bytes && at - told < every)) return;
    told = at;
    tell({ done: at, total: source.bytes, words: FILES_WORDS.copy.copying(video.name, partWords(at, source.bytes)) });
  };
  const into = (fn) => pinned(dest.dir, fn, { root: dest.id });
  let half = null;
  /** Remove the hidden folder, where the chosen folder is now: one moved away meanwhile is reached by its device and inode (macOS). */
  const cleanUp = () => {
    if (!half) return;
    const own = half;
    half = null;
    const remove = () => {
      checkHalf(own);
      removeHalf(own.name);
    };
    try {
      into(remove);
    } catch (e) {
      if (!coded(e)) throw e;
      quietly(() => pinned(`/.vol/${dest.id.replace(":", "/")}`, remove, { root: dest.id }));
    }
  };

  // The file, held open while it is copied: whether it changed meanwhile is asked of it, whatever takes its name, as this Mac's copy taken off does.
  let src;
  try {
    src = openSync(source.path, constants.O_RDONLY | NO_FOLLOW);
  } catch (e) {
    if (!coded(e)) throw e;
    return answerOf("failed", video.name);
  }
  try {
    const before = fstatSync(src);
    if (before.dev !== source.dev || before.ino !== source.ino) return answerOf("failed", video.name);
    let n = 0;
    into(() => {
      half = makeHalf(() => (n += 1), PREFIX);
    });
    const temp = `${half.name}/video${extname(source.path)}`;
    let made = null;
    progress(0);
    const ended = await streamCopy({
      real: source.path, own: source, into, half, to: temp, readCode: "failed", stopping: () => stop.stopping,
      made: (s) => (made = idOf(s)), tell: progress
    });
    if (ended !== "copied") return answerOf(ended === "changed" ? "failed" : ended, video.name);

    // The copy, opened again with no link followed: still the one made, of the source's size, and written through to its disk.
    let fd;
    into(() => {
      checkHalf(half);
      fd = openSync(temp, constants.O_RDONLY | NO_FOLLOW);
    });
    let size;
    try {
      const s = fstatSync(fd);
      if (idOf(s) !== made) throw fault(NOT_OURS);
      size = s.size;
      await sync(fd);
    } finally {
      closeSync(fd);
    }
    const after = fstatSync(src);
    if (size !== source.bytes || after.size !== before.size || after.mtimeMs !== before.mtimeMs) return answerOf("failed", video.name);
    // A stop that came meanwhile is heard only once this yields.
    await new Promise((resolve) => setImmediate(resolve));
    if (stop.stopping) return answerOf("stopped", video.name);

    // A copy may take many minutes: the video is asked once more, and the copy is named as it is known now.
    video = videoOf(ctx, id);
    if (mayUse(ctx, video)) return answerOf("not-now", video.name);
    // The copy leaves Studio, so it never carries the file's name: a video still called by it (namedByFile) takes its label.
    const called = namedByFile(video.record) ? video.record.label : video.name;
    const name = copyName(called, { original: what === "original", ending: extname(source.path) });
    let why = null;
    into(() => {
      // Where it goes, asked once more just before the copy gets its name there.
      const again = destinationOf(to, ctx, deps);
      if (again.code || again.id !== dest.id) {
        why = again.code ?? "failed";
        return;
      }
      checkHalf(half);
      checkMade(temp, made);
      giveName(temp, name);
      // Its name in the hidden folder, if it still has one, and the folder go; one left is the next copy's to remove.
      quietly(() => removeHalf(half.name));
      half = null;
    });
    return answerOf(why ?? "done", video.name);
  } catch (e) {
    if (!coded(e)) throw e;
    // A pin that would not go in: the folder is not the one picked any more, and what is there now says why.
    if (unpinned(e)) {
      const now = destinationOf(to, ctx, deps).code;
      return answerOf(now === "dropbox" || now === "studio" ? now : "failed", video.name);
    }
    return answerOf(e.code === "ENOSPC" ? "room" : "drop", video.name);
  } finally {
    closeSync(src);
    cleanUp();
  }
}

/** The verbs, by their names (app-only.js appMain). */
const VERBS = Object.freeze({ copy });

/** `node copyout.js copy`, run by app-only.js appMain, whose `options` are a test's stand-ins. Resolves to the exit code. */
export const copyoutMain = (argv, options = {}) => appMain(argv, { ...options, verbs: VERBS });

if (isMain(import.meta.url)) {
  copyoutMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
    process.stdin.destroy();
  });
}

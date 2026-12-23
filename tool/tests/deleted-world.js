// What the tests of Delete from Dropbox… share (plan L4c): a video kept on this Mac with its recording in Original files, and the same video as
// `dropdelete.js take` leaves it. Built on episodes.js' setup(): every folder is under the system's temp folder, and nothing here touches Dropbox, the
// real home or a program.
import fs, { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, dirname, join, resolve, sep } from "node:path";
import { noteDeleted } from "../deleted-note.js";
import { localStamp, readEpisode } from "../episode.js";
import { noteUploaded, writeDeleted } from "../originals.js";
import { posterPath } from "../posters.js";
import { episodeFilesFolder } from "../settings.js";
import { episodeAs, reread } from "./episodes.js";

/** The recording's name of the videos made here: their own, in no other test world. */
export const FILE = "Talk about pricing.mov";
/** The moment the delete is marked with: the test clock's start (episodes.js setup). */
export const STAMP = localStamp(new Date(Date.parse("2026-10-20T15:00:00-05:00")));
/** What the recording and the Mac's copy of it hold. */
const RECORDING = "the recording, as it was made";
const ID = "e-20261014-dddd01";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: "2026-10-14T08:00:00-05:00", private: "no" };

/** A video kept on this Mac (`machine`) in the made-up root of `t`: its record at layout 6 with `local: { on, original }`, its recording in Original
    files and in this Mac's folder, its poster a plain file, noted uploaded, no pending. `over` is laid over the record; `id`, `name` and `file` are its
    own. `name` is the episode folder's and `title` the video's own name. Gives { id, name, folder, file, record, macCopy, original, poster }. */
export function kept(t, { id = ID, name = "2026-10-14 Talk (Mac Studio)", file = FILE, machine = "Mac Studio", text = RECORDING, title = "Pricing talk", ...over } = {}) {
  const bytes = Buffer.byteLength(text);
  const at = new Date("2026-10-14T08:30:00-05:00").getTime();
  const made = episodeAs(t, {
    id, name, record: {
      version: 6, kind: "raw", answer: ANSWERED, name: { text: title, placeholder: false }, label: "Video of 14 Oct, 09:00 (Mac Studio)",
      video: { file, bytes, seconds: 42, recorded: "2026-10-14", recordedFrom: "video" }, local: { on: machine, original: { file, bytes, mtimeMs: at } },
      files: { [file]: bytes, [`Original files/${file}`]: bytes }, ...over
    }
  });
  if (!made.record) throw new Error("the made-up record cannot be read");
  const macCopy = join(episodeFilesFolder(t.home, name), file);
  const original = join(made.folder, "Original files", file);
  const poster = posterPath(made.folder, made.record);
  for (const path of [macCopy, original, poster]) mkdirSync(dirname(path), { recursive: true });
  writeFileSync(macCopy, text);
  writeFileSync(original, text);
  writeFileSync(poster, "a picture");
  // The Mac's copy is as the record says it was: its size and its time.
  utimesSync(macCopy, new Date(at), new Date(at));
  noteUploaded(t.home, id, bytes, t.now());
  return { ...made, id, file, macCopy, original, poster };
}

/** The video `video` ({ id, name, folder, file }) of any world as `take` leaves it, but for the note that keeps the Mac's copy (originals.json `kept`,
    so that no test of what puts a recording back passes by that): the note, the record written (writeDeleted), the recording unlinked, its poster taken.
    With `macCopy: false` this Mac's own copy is gone before the delete. Gives the record written. */
export function deleted(t, video, { macCopy = true, at = STAMP } = {}) {
  const machine = readEpisode(video.folder).record.local.on;
  if (!macCopy) rmSync(join(episodeFilesFolder(t.home, video.name), video.file), { force: true });
  const read = readEpisode(video.folder);
  noteDeleted(t.home, video.id, { at, rev: read.record.rev + 1 });
  const wrote = writeDeleted({ home: t.home, machine, now: () => t.now(), deps: t.ctx.deps }, { folder: video.folder, name: video.name, read, at });
  rmSync(join(video.folder, "Original files", video.file), { force: true });
  const poster = posterPath(video.folder, wrote);
  if (existsSync(poster)) rmSync(poster);
  return reread(video);
}

/** `record` as writeDeleted leaves it: marked, and without its listing in Original files. */
export function marked(record, at = STAMP) {
  const files = { ...(record.files || {}) };
  if (record.video) delete files[`Original files/${record.video.file}`];
  return { ...record, files, originalDeleted: { at } };
}

/** Every line the runs logged: the world's own (originals.test.js world), and this Mac's log file. */
export function logOf(t) {
  const file = join(t.home, "Library", "Logs", "brimm-video.log");
  return [...(t.logs || []), ...(existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [])];
}

/** Run `walk` with fs's rmSync, unlinkSync and rmdirSync watched: each call, by every module (their named imports are fs's own, kept in step by
    syncBuiltinESMExports), is written down as { fn, path, real, caller }, `real` the path by its folder's real one, taken before the call, since a name
    may be removed from inside a pinned folder, and `caller` the stack's frame of the code that made it. fs is put back however the walk ends. */
export async function removalsDuring(walk) {
  const real = { rmSync: fs.rmSync, unlinkSync: fs.unlinkSync, rmdirSync: fs.rmdirSync };
  const calls = [];
  const realOf = (path) => {
    try {
      return join(realpathSync.native(dirname(path)), basename(path));
    } catch (e) {
      return path;
    }
  };
  for (const fn of Object.keys(real)) {
    fs[fn] = function (...args) {
      const caller = String(new Error().stack).split("\n")[2].trim();
      const path = resolve(String(args[0]));
      calls.push({ fn, path, real: realOf(path), caller: decodeURIComponent(caller) });
      return real[fn].apply(this, args);
    };
  }
  syncBuiltinESMExports();
  try {
    await walk();
  } finally {
    Object.assign(fs, real);
    syncBuiltinESMExports();
  }
  return calls;
}

/** Each removal under BRIMM Video's folder while `walk` runs, as a path from it. */
export async function removedIn(t, walk) {
  const root = `${realpathSync.native(t.root)}${sep}`;
  return (await removalsDuring(walk)).filter((one) => one.real.startsWith(root)).map((one) => one.real.slice(root.length));
}

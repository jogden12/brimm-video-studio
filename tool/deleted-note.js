// The two places that hold that she deleted a video's recording from Dropbox (plan L4c, Task 1): the mark in its record, `originalDeleted: { at }`, and
// this Mac's own note, which Dropbox cannot take back. The note holds no name. This imports nothing of Studio's but settings.js and where.js, so that
// originals.js, posters.js, cloud.js, reading.js, edit.js and dropdelete.js can all ask it.
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { episodeFilesFolder, settingsFile } from "./settings.js";
import { ORIGINALS_FOLDER } from "./where.js";

/** This Mac's note, beside originals.json: { version: 1, videos: { [id]: { at, rev, back? } } }. `rev` is the record the mark is written at (an entry
    made by hand has none); `back` is when settleDeleted said the recording is in Dropbox again. */
export const deletedNote = (home) => join(dirname(settingsFile(home)), "deleted.json");

const isMap = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const none = () => ({ version: 1, videos: {} });

/** The note: an empty one when there is none; null when one is there and cannot be read, or is of another shape. */
function noteAt(home) {
  let text;
  try {
    text = readFileSync(deletedNote(home), "utf8");
  } catch (e) {
    return e.code === "ENOENT" ? none() : null;
  }
  try {
    const note = JSON.parse(text);
    if (isMap(note) && isMap(note.videos)) return { version: 1, videos: note.videos };
  } catch (e) {
    // Half written, or not JSON.
  }
  return null;
}

/** The note as it is; one that is not there or cannot be read counts as naming nothing. Never throws. */
export const readDeletedNote = (home) => noteAt(home) ?? none();

/** Write the note whole: under a temporary name of this process's own, then renamed into place. Throws when it cannot. */
function write(home, note) {
  const file = deletedNote(home);
  const writing = `${file}.${process.pid}.writing`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(writing, JSON.stringify(note, null, 2) + "\n");
    renameSync(writing, file);
  } catch (e) {
    rmSync(writing, { force: true });
    throw e;
  }
}

/** Note the recording of `id` as deleted. Throws when it cannot, and over a note that cannot be read: what that one names would be lost. */
export function noteDeleted(home, id, { at, rev, back }) {
  const note = noteAt(home);
  if (!note) throw Object.assign(new Error("This Mac's note of deleted recordings cannot be read."), { code: "NOTE" });
  note.videos[id] = { at, rev, ...(back ? { back } : {}) };
  write(home, note);
}

/** Take `id` out of the note: true when the note no longer names it, false when it could not be written, or cannot be read. Never throws. */
export function forgetDeleted(home, id) {
  const note = noteAt(home);
  if (!note) return false;
  if (!Object.hasOwn(note.videos, id)) return true;
  delete note.videos[id];
  try {
    write(home, note);
    return true;
  } catch (e) {
    return false;
  }
}

/** What is said once when a recording she deleted is in Original files again: the run's notice, and library.js WORDS.recordingBack. Here, and not in
    library.js, so that originals.js needs no import of it. */
export const recordingBackWords = (name) => `The recording of ${name} was to be deleted from Dropbox, but a file is there. Delete it again in the library window, or ask Jason.`;

/** Whether a record holds the mark. */
export const isOriginalDeleted = (record) => Boolean(record) && isMap(record.originalDeleted) && typeof record.originalDeleted.at === "string";

/** Whether she deleted the recording of `record` from Dropbox: by the record's mark, or by this Mac's note (read when not given), which holds when
    Dropbox took the mark back. `home` is never left out: only a row of another Mac's video asks the record alone (isOriginalDeleted). */
export function deletedOnPurpose(home, record, note) {
  if (!home) throw new Error("deletedOnPurpose asks this Mac's note, so it needs the home.");
  if (!record) return false;
  return isOriginalDeleted(record) || Object.hasOwn((note ?? readDeletedNote(home)).videos, record.id);
}

/** What is said instead of reading, copying or showing a recording she deleted, when no copy is on this Mac: library.js WORDS.recordingDeleted. */
export const recordingDeletedWords = (name) => `The recording of ${name} was deleted from Dropbox, and no copy is on this Mac, so that can't be done.`;

const isFile = (path) => {
  try {
    return lstatSync(path).isFile();
  } catch (e) {
    return false;
  }
};

/** Whether the recording of the video `record` of the episode `found` ({ name, folder }) cannot be had here because she deleted it from Dropbox: null when
    she did not, or this Mac has its own copy; else "there" when a file is in Original files under its name (it never left, or it is back), or "gone".
    Never recordingAt, which would use a file that is back there. */
export function recordingDeletedState(home, found, record) {
  const file = record?.video?.file;
  if (typeof file !== "string" || !file || !deletedOnPurpose(home, record)) return null;
  if (isFile(join(episodeFilesFolder(home, found.name), file))) return null;
  return isFile(join(found.folder, ORIGINALS_FOLDER, file)) ? "there" : "gone";
}

/** The line a command that would read, copy or show that recording says instead, naming the video `name`; or "" when nothing keeps it from it. It is
    asked before anything is looked at or written. */
export function deletedRecordingWhy(home, found, record, name) {
  const state = recordingDeletedState(home, found, record);
  if (state === null) return "";
  return state === "there" ? recordingBackWords(name) : recordingDeletedWords(name);
}

// The two places that hold that she deleted a video's recording from Dropbox (plan L4c, Task 1): the mark in its record, `originalDeleted: { at }`, and
// this Mac's own note, which Dropbox cannot take back. The note holds no name. This imports nothing of Studio's but settings.js, so that originals.js,
// posters.js, edit.js and dropdelete.js can all ask it.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { settingsFile } from "./settings.js";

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

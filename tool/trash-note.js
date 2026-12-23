// What Move to Trash… (trash.js) has taken off this Mac (spec 2026-12-16-library-window-design 5.11; plan 2026-12-22-library-window-l4b, Task 9):
// trashed.json, beside originals.json: { version: 1, videos: { "<id>": { recording?: <ISO time>, copy?: <ISO time>, words?: <ISO time> } } }. It holds
// ids, roles and times, never a name. The library reads it, so that a file she moved to the Trash reads "In the Trash" and not "Missing". It says
// nothing of where a file is now: the row asks the disk, and a file that is back shows its real place.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { settingsFile } from "./settings.js";

/** The roles of a video's FILES rows that a move to the Trash can take (library.js ROLES' ids). */
const TRASHED_ROLES = Object.freeze(["recording", "copy", "words"]);

/** Where the note is kept. */
export const trashNoteFile = (home) => join(dirname(settingsFile(home)), "trashed.json");

const isMap = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);

/** The folder in a video's work folder that holds what is on its way to the Trash (trash.js), and which the library looks for, to offer the button that
    puts it back (edit.js mayTrash). */
export const TRASH_STAGING = ".brimm-trash";

/** The copies for HyperFrames, by the names workcopy.js gives them: the working copy (and a voice's, .m4a), a Reel's and a footage's. */
const COPY = /^(?:\d+-\d+(?:-4k)?\.(?:mp4|json|m4a)|reel-[1-9]\d*-\d+-\d+-\d+-\d+(?:-4k)?\.(?:mp4|json|faces\.json|cues\.json)|footage-[1-9]\d*-\d+-\d+\.(?:mp4|json))$/;
/** What a rough cut's name ends in (reading.js), whatever the video was called when it was read. */
const ROUGH = " – version 0.mp4";

/** Whether a file called `name` in the work folder's subfolder `sub` is one the Trash takes for its name alone: a copy for HyperFrames in
    `working copy/`, or a rough cut in `renders/`. trash.js takes such a file, and edit.js mayTrash offers the button for one. */
export const takenByName = (sub, name) => (sub === "working copy" ? COPY.test(name) : sub === "renders" && name.endsWith(ROUGH));

/** The note as it is, holding only what it can hold; one that is not there or cannot be read counts as empty. It never throws. */
export function readTrashNote(home) {
  const videos = {};
  try {
    const note = JSON.parse(readFileSync(trashNoteFile(home), "utf8"));
    for (const [id, noted] of Object.entries(isMap(note) && isMap(note.videos) ? note.videos : {})) {
      const roles = isMap(noted) ? TRASHED_ROLES.filter((role) => typeof noted[role] === "string" && noted[role] !== "") : [];
      if (roles.length) videos[id] = Object.fromEntries(roles.map((role) => [role, noted[role]]));
    }
  } catch (e) {
    // Not there, or half written: nothing is noted.
  }
  return { version: 1, videos };
}

/** Note that `roles` of the video `id` went to the Trash at `at` (an ISO time), keeping what was noted before. The note is written whole, through a
    name of this process's own, then renamed (as originals.js writes its). A write that fails leaves it as it was, and throws. */
export function noteTrashed(home, id, roles, at) {
  const taken = TRASHED_ROLES.filter((role) => roles.includes(role));
  if (!taken.length) return;
  const note = readTrashNote(home);
  note.videos[id] = { ...note.videos[id], ...Object.fromEntries(taken.map((role) => [role, at])) };
  const file = trashNoteFile(home);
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

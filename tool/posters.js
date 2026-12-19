// A video's poster (spec 2026-12-16-library-window-design 5.10; plan L3, Task 11): a small picture of it in its episode's folder in Dropbox, so that every
// Mac's library can show it without the video. This is the pure part: where a poster is kept, the ffmpeg arguments that take its one frame, and the one rule
// that says whether a poster may be made and shown. It writes nothing and runs nothing.
//   posterRel(record), posterPath(folder, record)   poster/<id>.jpg, named by the video's id and never by a file's name (which may be a client's)
//   posterArgs(video, out, seconds)                  the one frame, scaled to 288 wide, with none of the video's metadata
//   posterAllowed({ folder, record, links })         whether a poster may be made and shown: the library's own hold rule, and a little wider
//   arrivingFolders(root, { whole })                 the folders of Episodes with a record file not yet whole on this Mac, as linksOf's `skip`
// It imports the leaves duplicates.js and library-gate.js, never library.js: library.js → app.js → unedited.js → filing.js → posters.js would be a cycle that
// runs library.js's top level early. finish.js and filing.js are in that cycle with it, so a name taken from them is used only inside a function.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { isPart } from "./episode.js";
import { recordFilesIn, sessionHoldOf } from "./duplicates.js";
import { isLibraryGated } from "./library-gate.js";
import { matchedSession } from "./finish.js";
import { episodesFolder } from "./settings.js";
import { POSTER_FOLDER, keptOnAMac } from "./where.js";

/** The poster's path from its episode's folder: named by its video's id, never by a file's name, which may be a client's. */
export const posterRel = (record) => `${POSTER_FOLDER}/${record.id}.jpg`;

/** The poster's path in the episode's folder `folder` in Dropbox. */
export const posterPath = (folder, record) => join(folder, posterRel(record));

/** The arguments for ffmpeg to take the one frame of `video` that is the poster, into `out`: a third of the way in and at most 5 seconds in (the first
    frame when the length is not known), 288 pixels wide, no sound and none of the video's metadata (a client's place may be in it). */
export function posterArgs(video, out, seconds) {
  const length = typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const at = Math.round(Math.min(5, length / 3) * 10) / 10;
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", String(at), "-i", video, "-frames:v", "1", "-an", "-map_metadata", "-1", "-vf", "scale=288:-2", "-q:v", "5", out];
}

/** Whether `record`, the video of the episode in `folder`, may have a poster, made and shown. `links` are finish.js linksOf of Episodes, with the folders
    arriving set aside (arrivingFolders) as its `skip`. It asks the library's own rule (library-gate.js isLibraryGated, with the hold sessionHoldOf gives it,
    as edit.js episodeAt gives the library's row), so that the poster and the row cannot disagree; `unsure` (a folder arriving) fails closed. And it is wider
    than the row: a video whose import found a session's words in it (finish.js matchedSession) gets none, though the window shows its title. Only a
    video kept on a Mac, with a file and a picture, has one: a plan has no video, and a recording of sound alone has no frame. */
export function posterAllowed({ folder, record, links }) {
  if (record === null || typeof record !== "object" || !record.video || !record.video.file) return false;
  if (!keptOnAMac(record)) return false;
  if (record.answer && record.answer.came === "sound") return false;
  const hold = sessionHoldOf({ records: [record], newer: null, folder, linked: () => links });
  if (isLibraryGated(record, { held: hold.held || hold.unsure, part: isPart(record) })) return false;
  return !matchedSession(links, record, { folder });
}

/** The names of the folders in Episodes of `root` with a record file (duplicates.js recordFilesIn) that `whole` says is not whole on this Mac: what a
    pass over Episodes sets aside, and reads nothing of (finish.js linksOf `skip`), since reading it would bring it down (edit.js arrivingIn). */
export function arrivingFolders(root, { whole }) {
  const episodes = episodesFolder(root);
  let names;
  try {
    names = readdirSync(episodes).filter((name) => !name.startsWith("."));
  } catch (e) {
    return new Set();
  }
  return new Set(names.filter((name) => !recordFilesIn(join(episodes, name)).every((file) => whole(file))));
}

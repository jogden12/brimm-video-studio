// What a video in the drop folder and the episodes in Episodes share (spec 2026-12-16-library-window-design, 5.9; plan L2 Task 0): the
// rules the import (filing.js), the library (edit.js) and add.js each ask, kept in one place so that each question has one answer.
//   episodeFolders(root, { skip })   one walk over Episodes, each folder read as filing.js holdingEpisode has always read it
//   sessionHoldOf({ … })            the one rule that holds an answered video as a session, or is unsure of it (edit.js episodeAt)
//   recordFilesIn(folder)           the record files of an episode folder that a read may read
// This file is a leaf: it imports only episode.js, dropbox.js, settings.js, gate.js and drop-key.js, and never library.js, filing.js,
// edit.js, finish.js or unedited.js, so that filing.js may import it with no cycle. What it needs of finish.js (linksOf) is given by its caller.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { RECORD_DIR, conflictedOf, kindOf, readEpisode, recordCopies } from "./episode.js";
import { gated } from "./gate.js";
import { episodesFolder } from "./settings.js";

/** Whether a record, or a conflicted copy of one, is shaped as a record: an object with an id and a version. What is not (`{}`, a file by the
    name of a record) says nothing of the video and is not asked (edit.js recordShaped, filing.js holdingEpisode). */
const recordShaped = (r) => r !== null && typeof r === "object" && typeof r.id === "string" && Number.isInteger(r.version);

/** One walk over Episodes in the root `root`: its folders' names, sorted, a name that starts with a dot passed over. A name in `skip` (the
    library's pass, edit.js arrivingIn: a folder with a record Dropbox has not brought whole to this Mac) is given as { name, skipped: true },
    and nothing of it is read. Every other is read as filing.js holdingEpisode has always read one, when the walk reaches it:
    { name, folder, read, past, inForce, records }, where `read` is readEpisode's, `past` the read past the copies of a conflicted folder
    (null for one that is not), `inForce` the record in force (the whole one, else the one past the copies, else null) and `records` that
    one and each conflicted copy of a record, those shaped as a record. Episodes is listed when this is called: readdirSync's error is
    thrown then, and each caller says what it means (holdingEpisode: ENOENT, no episodes; anything else, what holds a video cannot be told). */
export function episodeFolders(root, { skip = new Set() } = {}) {
  const episodes = episodesFolder(root);
  const names = readdirSync(episodes).filter((n) => !n.startsWith(".")).sort();
  return (function* walk() {
    for (const name of names) {
      if (skip.has(name)) {
        yield { name, skipped: true };
        continue;
      }
      const folder = join(episodes, name);
      const read = readEpisode(folder);
      const past = read.code === "CONFLICTED" ? readEpisode(folder, { pastCopies: true }) : null;
      const inForce = read.record || (past && past.record) || null;
      const records = [inForce, ...(past ? recordCopies(folder) : [])].filter(recordShaped);
      yield { name, folder, read, past, inForce, records };
    }
  })();
}

/** Whether the episode in `folder`, known by `records` (its record in force and its conflicted copies), is held as a session, and whether it
    is unsure, as edit.js episodeAt has always said: { held, unsure }, each worked out the first time it is read. `newer` is the record a newer
    brimm-video wrote, when one did, else null; `linked` gives finish.js linksOf's answer for Episodes (the caller's, read once for every
    episode it looks at, so that this file never imports finish.js).
    - `held`: the video is answered, the gate does not hold it, no newer brimm-video wrote it, and one of its other versions (linksOf
      sessionsBeside), in its record or a conflicted copy of it, is a session not cleared.
    - `unsure`: it is not held, it is such an answered video, and a folder is set aside (linksOf `skipped`): it may be a version of what that
      folder holds, a session, and cannot be told, so the library fails closed on it. */
export function sessionHoldOf({ records, newer, folder, linked }) {
  let held;
  let unsure;
  const shaped = () => records.filter(recordShaped);
  // An answered video that the gate does not hold, and that no newer brimm-video wrote: the only one `held` or `unsure` can be.
  const answered = () => !newer && !shaped().some(gated) && shaped().some((r) => kindOf(r) !== null);
  return {
    get held() {
      if (held === undefined) held = answered() && shaped().some((r) => kindOf(r) !== null && linked().sessionsBeside(r, folder).length > 0);
      return held;
    },
    get unsure() {
      // While a folder is set aside (`links.skipped`), any answered video may be a version of what it holds: unsure, fail closed.
      if (unsure === undefined) unsure = !this.held && answered() && Boolean(linked().skipped);
      return unsure;
    }
  };
}

/** The paths of the record files in the episode folder `folder` that readEpisode or episodeAt may read: its numbered record files and the
    conflicted copies Dropbox kept of them, all in its record folder, which is listed; no file is read. None for a folder with no record
    folder, or one that cannot be listed. */
export function recordFilesIn(folder) {
  let names;
  try {
    names = readdirSync(join(folder, RECORD_DIR));
  } catch (e) {
    return [];
  }
  return names.filter((n) => /^record\/\d{4}\.json$/.test(conflictedOf(`${RECORD_DIR}/${n}`))).map((n) => join(folder, RECORD_DIR, n));
}

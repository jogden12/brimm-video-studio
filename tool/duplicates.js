// What a video in the drop folder and the episodes in Episodes share (spec 2026-12-16-library-window-design, 5.9; plan L2 Task 0): the
// rules the import (filing.js), the library (edit.js) and add.js each ask, kept in one place so that each question has one answer.
//   episodeFolders(root, { skip })   one walk over Episodes, each folder read as filing.js holdingEpisode has always read it
//   sessionHoldOf({ … })            the one rule that holds an answered video as a session, or is unsure of it (edit.js episodeAt)
//   recordFilesIn(folder)           the record files of an episode folder that a read may read
//   matchingEpisode({ … })          the episode that already holds a video of this size and length, wherever it came from
//   episodeIndex({ root, whole })   the same, for many videos, from one walk over Episodes
//   writeMark, markOf, spendMark    the one-day mark "Add it anyway" leaves on a file, so the import takes it once all the same
//   knownMacsOf({ machine, root }, records)   the Macs Studio knows, by which library.js nameOf says the Mac in a folder's name
// This file is a leaf: it imports only episode.js, dropbox.js, settings.js, gate.js and drop-key.js, and never library.js, filing.js,
// edit.js, finish.js or unedited.js, so that filing.js may import it with no cycle. What it needs of finish.js (linksOf) is given by its caller.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dropKey } from "./drop-key.js";
import { isWhole } from "./dropbox.js";
import { RECORD_DIR, conflictedOf, kindOf, readEpisode, recordCopies } from "./episode.js";
import { gated } from "./gate.js";
import { episodesFolder, settingsFile, statusFileName, studioStatusFolder } from "./settings.js";

/** Whether a record, or a conflicted copy of one, is shaped as a record: an object with an id and a version. What is not (`{}`, a file by the
    name of a record) says nothing of the video and is not asked (edit.js recordShaped, filing.js holdingEpisode). */
const recordShaped = (r) => r !== null && typeof r === "object" && typeof r.id === "string" && Number.isInteger(r.version);

/** One walk over Episodes in the root `root`: its folders' names, sorted, a name that starts with a dot passed over. A name in `skip` (the
    library's pass, edit.js arrivingIn: a folder with a record Dropbox has not brought whole to this Mac) is given as { name, skipped: true },
    and nothing of it is read. Every other is read as filing.js holdingEpisode has always read one, when the walk reaches it:
    { name, folder, read, past, inForce, records }, where `read` is readEpisode's, `past` the read past the copies of a conflicted folder
    (null for one that is not), `inForce` the record in force (the whole one, else the one past the copies, else null) and `records` that
    one and each conflicted copy of a record, those shaped as a record. Episodes is listed when this is called: readdirSync's error is
    thrown then, and each caller says what it means (holdingEpisode: ENOENT, no episodes; anything else, what holds a video cannot be told).
    `names`, when given, is Episodes as the caller listed it, so that it is not listed twice (episodeIndex). */
export function episodeFolders(root, { skip = new Set(), names: listed = null } = {}) {
  const episodes = episodesFolder(root);
  const names = (listed || readdirSync(episodes)).filter((n) => !n.startsWith(".")).sort();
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

/** How far apart, in seconds, two lengths of one video may be (spec 5.9): ffprobe reads a copy's length as it read the first. */
export const SAME_SECONDS = 0.1;

/** The episode in Episodes in the root `root` that already holds a video of `bytes` bytes that runs `seconds` seconds (spec 5.9), by its
    size and length and never by its name, so that a renamed copy, or one that went out and came back, is found:
    { name, folder, record, twins, records, newer, skip }, else { unknown: true } when none does but one cannot be told, else null.
    - A record, or a conflicted copy of one, matches when its `video.bytes` is `bytes`, and `seconds` is null (not known: an online-only
      file is not read to learn it) or its `video.seconds` is within SAME_SECONDS of it. A plan (`video: null`) never matches.
    - A folder with a record file (recordFilesIn) that `whole` says is not whole on this Mac is not read at all, since reading it would
      bring it down (edit.js arrivingIn). When nothing else matches, it may hold the video, and the answer is { unknown: true }.
    - `record` is the first gated copy, else the record in force, as holdingEpisode gives it, so that a video held as a session is named so.
    - `twins` are the names of the other folders whose record in force has the same id (a conflicted copy of the folder, or a copy made by
      hand), as library.js rowKey takes them. `records` are the folder's records as episodeFolders read them, `newer` the record a newer
      brimm-video wrote (else null), and `skip` the folders set aside: what sessionHoldOf and finish.js linksOf need to name it as the
      library does.
    `read` are the records in force of every folder read but one a newer brimm-video wrote: what knownMacsOf is given, as the library gives it
    its pass's, to name a newer record by its folder's day and its Mac.
    Episodes not there holds nothing (null); Episodes that cannot be listed may hold it ({ unknown: true }). */
export const matchingEpisode = ({ root, bytes, seconds, whole = isWhole }) => episodeIndex({ root, whole })(bytes, seconds);

/** matchingEpisode for many videos at once, as the sheet asks it of every file dropped: Episodes in the root `root` listed once, the folders
    `whole` says are not whole set aside from that one listing, and each other folder read once; gives `(bytes, seconds) => answer`, each answer
    matchingEpisode's. A folder read that `except` says is left out (dropdelete.js asks whether another video is this recording). */
export function episodeIndex({ root, whole = isWhole, except = () => false }) {
  const episodes = episodesFolder(root);
  let walk;
  let skip;
  try {
    const names = readdirSync(episodes).filter((n) => !n.startsWith("."));
    skip = new Set(names.filter((name) => !recordFilesIn(join(episodes, name)).every((file) => whole(file))));
    walk = episodeFolders(root, { skip, names });
  } catch (e) {
    const answer = e.code === "ENOENT" ? null : { unknown: true };
    return () => answer;
  }
  const read = [...walk].filter((one) => !one.skipped && !except(one));
  return (bytes, seconds) => matchIn(read, skip, bytes, seconds);
}

/** The answer of matchingEpisode for a video of `bytes` bytes that runs `seconds` seconds, from the folders `read` (episodeFolders', none set
    aside) and the names set aside (`skip`). */
function matchIn(read, skip, bytes, seconds) {
  const known = seconds !== null && seconds !== undefined;
  const same = (r) => r.video !== null && typeof r.video === "object" && r.video.bytes === bytes && (!known || Math.abs(r.video.seconds - seconds) <= SAME_SECONDS);
  const found = read.find((one) => one.records.some(same)) || null;
  if (!found) return skip.size > 0 ? { unknown: true } : null;
  const { name, folder, records, inForce } = found;
  const record = records.find(gated) || inForce || records.find(same);
  const id = (inForce || record).id;
  const twins = typeof id === "string" ? read.filter((one) => one !== found && one.inForce && one.inForce.id === id).map((one) => one.name) : [];
  const newer = found.read.newer ? found.read.record : found.past && found.past.newer ? found.past.record : null;
  const isNewer = (one) => Boolean(one.read.newer || (one.past && one.past.newer));
  return { name, folder, record, twins, records, newer, skip, read: read.filter((one) => one.inForce && !isNewer(one)).map((one) => one.inForce) };
}

/** The status file names (settings.js statusFileName) of the Macs Studio knows, by which library.js nameOf says the Mac in a folder's brackets
    (`knownMacs`): this Mac's (`machine`), the Mac each of `records` is kept or was imported on, and each Mac with a status file in BRIMM
    Video's .studio-status (health.js), in the root `root`. edit.js's library and add.js's sheet both ask it, so that both name a folder alike. */
export function knownMacsOf({ machine, root }, records) {
  const known = new Set([statusFileName(machine)]);
  for (const r of records) {
    for (const part of [r.local, r.imported]) if (part !== null && typeof part === "object" && typeof part.on === "string" && part.on !== "") known.add(statusFileName(part.on));
  }
  try {
    for (const name of readdirSync(studioStatusFolder(root))) if (!name.startsWith(".") && name.endsWith(".json")) known.add(name);
  } catch {
    // No Mac has a status file yet.
  }
  return known;
}

/** How long the mark "Add it anyway" leaves on a file holds (spec 5.9): a day, long enough for the import to reach it. */
export const MARK_MS = 86400000;

/** The marks file, on this Mac's own disk beside Studio's settings: { version: 1, marks: [{ key, at, file }] }, each `key` a file's dropKey
    (its device and inode), `at` when it was marked, in milliseconds, and `file` what was noted of it (noteOf): numbers alone, so no name or
    path is ever written. A mark an older Studio wrote has no `file`. */
export const addAnywayFile = (home) => join(dirname(settingsFile(home)), "add-anyway.json");

/** Whether a mark made at `at` still holds at `now`: for a day from when it was made, and not at all when it is dated after now, as a clock
    set back would leave one, so that no mark outlives its day. */
const holds = (at, now) => now >= at && now - at < MARK_MS;

/** What a mark notes of its file, by which it is known once a restart of the Mac has given its disk another device number: its inode, its
    size and, to the whole second (all that Dropbox's server keeps of a time), when it was last written. Not its change time, which the rename
    a Move makes, the name a copy is given and a new attribute each change. Two disks can hold one inode number: the size and the time are
    what tell a file on a second disk from the marked one. */
const noteOf = ({ ino, size, mtimeMs }) => ({ ino, size, written: Math.floor(mtimeMs / 1000) });
/** Whether two notes are of one file. */
const sameNote = (a, b) => a.ino === b.ino && a.size === b.size && a.written === b.written;
/** Whether the mark `m` is on the file of dropKey `key` and note `note`. A mark that noted its file holds only for a file of that size, and
    then by either of two things: its key, the device and inode, which says which file it is while the disk keeps its number, whatever time
    the file has since been given; or the inode and the second of writing, which say it once a restart has given the disk another. A mark
    that noted nothing, as an older Studio wrote, holds by its key alone. */
const isOn = (m, key, note) => (m.file ? m.file.size === note.size && (m.key === key || sameNote(m.file, note)) : m.key === key);

/** The marks in the marks file: none when it is not there or cannot be read. */
function readMarks(home) {
  try {
    const held = JSON.parse(readFileSync(addAnywayFile(home), "utf8"));
    if (!held || held.version !== 1 || !Array.isArray(held.marks)) return [];
    return held.marks.filter((m) => m !== null && typeof m === "object" && typeof m.key === "string" && Number.isFinite(m.at));
  } catch (e) {
    return [];
  }
}

/** Write `marks` whole, under a name of this process's own and then renamed, as filing.js noteSeen writes its note: true when written. A
    file that cannot be written leaves the old one, and no half-written one; nothing here throws. Called only with the marks lock held. */
function writeMarks(home, marks) {
  const file = addAnywayFile(home);
  const writing = `${file}.${process.pid}.writing`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(writing, JSON.stringify({ version: 1, marks }, null, 2) + "\n");
    renameSync(writing, file);
    return true;
  } catch (e) {
    try {
      rmSync(writing, { force: true });
    } catch (left) {
      // What is in the way (a folder, a file that cannot be removed) stays, and the mark is not written.
    }
    return false;
  }
}

/** The lock add.js and the import each hold while they read, change and write the marks file, so that one never writes over the other's
    change: `add-anyway.lock` beside it, made exclusively and holding the pid of the process that holds it. */
const marksLock = (home) => join(dirname(addAnywayFile(home)), "add-anyway.lock");
/** How long a write or a spend waits for the lock, and how long it sleeps between tries. */
const LOCK_MS = 2000;
const LOCK_STEP_MS = 5;
/** A lock that names no process, as one whose maker stopped between making it and writing its pid, is taken over once it is this old. */
const EMPTY_LOCK_MS = 10000;
/** Sleep `ms`, holding the thread: the marks are read and written synchronously. */
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Whether the process `pid` is running (run.js isRunning, which this leaf does not import). */
const running = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

/** Run `change` with the marks lock held, and give what it gives; false when the lock cannot be taken within `lockMs` (another process holds
    it) or cannot be made at all. A lock whose process is no longer running, or this process's own left by an earlier one of its pid, is taken
    over, as run.js takeLock takes one over. The lock is taken away after, only when it is still this process's. Nothing here throws. */
function withMarks(home, change, { lockMs = LOCK_MS } = {}) {
  const lock = marksLock(home);
  try {
    mkdirSync(dirname(lock), { recursive: true });
  } catch (e) {
    return false;
  }
  const until = Date.now() + lockMs;
  for (;;) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") return false;
    }
    let pid = 0;
    let age = 0;
    try {
      pid = Number(readFileSync(lock, "utf8")) || 0;
      age = Date.now() - statSync(lock).mtimeMs;
    } catch (e) {
      // Gone between the try and the read, or there but not readable (a folder in its place, or no leave to read it): wait and try again,
      // and give up at the deadline as for a lock another holds, so that this never loops for ever.
      if (Date.now() >= until) return false;
      pause(LOCK_STEP_MS);
      continue;
    }
    if (pid ? pid === process.pid || !running(pid) : age > EMPTY_LOCK_MS) {
      try {
        rmSync(lock, { force: true });
      } catch (e) {
        return false;
      }
      continue;
    }
    if (Date.now() >= until) return false;
    pause(LOCK_STEP_MS);
  }
  try {
    return change();
  } finally {
    try {
      if (readFileSync(lock, "utf8") === String(process.pid)) rmSync(lock, { force: true });
    } catch (e) {
      // A lock that cannot be read or taken away now is taken over by the next once this process has ended.
    }
  }
}

/** Mark the file whose dropKey is `key` to be imported once though Episodes holds a copy of it ("Add it anyway"), at `now`. `file`, the
    file's stat, is noted beside the key (noteOf), so that the mark holds after a restart too; without it the mark holds by its key alone.
    Marks older than a day, and any dated after now, are dropped, and a key or a file marked again is held once, from now. True when the mark
    is written; false when it is not (the marks file, or its lock, cannot be had). Never throws. */
export function writeMark(home, key, { file = null, now = Date.now(), lockMs = LOCK_MS } = {}) {
  return withMarks(home, () => {
    const note = file && noteOf(file);
    const marks = readMarks(home).filter((m) => m.key !== key && !(note && m.file && sameNote(m.file, note)) && holds(m.at, now));
    return writeMarks(home, [...marks, { key, at: now, ...(note && { file: note }) }]);
  }, { lockMs });
}

/** The key of the mark on the file at `path` (isOn), as `stat` gives it, made less than a day before `now` and not after it, else null. After
    a restart the key given is the one the mark was written with, not the one the file gives now (dropKey): it is the one spendMark takes. A
    file that cannot be looked at has no mark. */
export function markOf(home, path, { now = Date.now(), stat = statSync } = {}) {
  let key;
  let note;
  try {
    const s = stat(path);
    key = dropKey(s);
    note = noteOf(s);
  } catch (e) {
    return null;
  }
  return readMarks(home).find((m) => holds(m.at, now) && isOn(m, key, note))?.key ?? null;
}

/** Spend the mark `key`, once the import has taken its file: the next copy of it is held again. True when no mark of `key` is left; false
    when it could not be taken away (it then lapses in a day). Never throws. */
export function spendMark(home, key, { lockMs = LOCK_MS } = {}) {
  return withMarks(home, () => {
    const marks = readMarks(home);
    return marks.some((m) => m.key === key) ? writeMarks(home, marks.filter((m) => m.key !== key)) : true;
  }, { lockMs });
}

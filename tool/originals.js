// The recordings moved into Original files (Phase 3, the local working folder; L6, design D6; L3 of the library window), in two stages. The upload: a
// recording kept on a Mac is copied into its own episode's Original files/ in Dropbox, behind her, by the launch agent, and the Mac keeps its copy. The
// release, at the hand-off of the video (for a part, of its plan's video): every recording she dropped for it (a plan's parts, a part that shows a client
// included) is copied there if it is not yet, and the Mac's copy is deleted only once the copy in Dropbox is whole, the record in force lists it, and Dropbox
// says it is uploaded. Only the release deletes; an upload that finds the hand-off made carries on as the release. A pending written before L3 has no
// stage and is a release. What is uploaded is noted in this Mac's originals.json, for the library and L4. A session's recording goes as any other does, and
// only its recording: its transcript, its words and every other file made from it stay where they are. Nothing in Original files is removed because a video
// is a session. A recording she deleted from Dropbox (plan L4c) is copied, listed again and taken off by nothing here, and settleDeleted marks it again at
// a run's start. Every notice and log line here names a video by its label (nameIn), never by its name or its file's, which may be a client's; so Dropbox's
// own lines, which name the file and its folder, are not logged from here. The upload, the move and the check are filing.js' pendings of the kind
// `original`, made by `checkOriginal` under the episode's late-check lock. Nothing goes up into Dropbox (the clone, the put-back) unless BRIMM Video's
// folder is there and Jason's Dropbox word is current (dropbox-word.js); until then the recording waits on this Mac, with one notice (access.js
// postOriginalsWaitIfDue). Taking the Mac's copy off needs no word: it uploads nothing. Nothing here makes BRIMM Video's folder or Episodes.
// This module and filing.js, finish.js and footage.js import each other: every name is used only inside a function, but `checkOriginal`, a function
// declaration (bound before any module of the cycle runs), which filing.js' CHECKS names at its top level.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { postOriginalsWaitIfDue } from "./access.js";
import { cloneIn, isWhole, makeOnlineOnly, replaceIn, sameBytes, textWriter, uploadedOf } from "./dropbox.js";
import { readWordSync, wordCurrent } from "./dropbox-word.js";
import { acceptRev, isFromPlan, isPart, lastWritten, localStamp, readEpisode, recordNumbers, undone, writeEpisode } from "./episode.js";
import { FOLDER_GONE, LOCK_AGAIN_MS, WAIT_LOOK_FOR_MS, WAIT_LOOK_MS, askAgent, commitOf, thisCheckout, dueAt, fileId, judgeEntry, logTo, putOwnRecordBack, ruleOpts, readEveryPending, readPendingAt, recordHolds, releaseLateCheckLock, removePending, sameFile, settleReading, takeLateCheckLock, writePending } from "./filing.js";
import { linksOf, matchedSession } from "./finish.js";
import { partsOf } from "./footage.js";
import { heldName, withShortId } from "./gate.js";
import { deletedOnPurpose, isOriginalDeleted, noteDeleted, readDeletedNote, recordingBackWords } from "./deleted-note.js";
import { isRunning } from "./run.js";
import { isSessionRecord } from "./library-gate.js";
import { releaseEpisodeLock, takeEpisodeLock, lockOf, runningRun } from "./detached.js";
import { episodeFilesFolder, episodeWork, episodesFolder, rootGone, runsFolder, settingsFile, workFolder } from "./settings.js";
import { workCopyLockOf } from "./workcopy.js";
import { posterBeforeRelease } from "./posters.js";
import { ORIGINALS_FOLDER, keptOnAMac } from "./where.js";

/** The name the move's and the check's lock holds for the episode's own lock, what `status` and a stopped command say it is. */
export const ORIGINALS_COMMAND = "originals";
/** How soon the check looks again at a copy Dropbox has not uploaded yet: every ten minutes, for an hour (WAIT_LOOK_FOR_MS), then once at each run's start. */
export const UPLOAD_LOOK_MS = 10 * 60 * 1000;

/** What a command of hers that meets the move's lock says; the rest of the sentence is how to ask again. */
export const ORIGINALS_RUNNING = "Its recording is being copied into Dropbox.";
/** What Keep in the cloud only (cloud.js online) holds the episode's lock as. It is no word a person says: what her chat reads of the video meanwhile
    is atWorkWords. */
export const KEEPING_COMMAND = "Keep in the cloud only";
/** The line of a video Studio is still at work on: the library window's (app-only.js FILES_WORDS), and her chat's while the lock is held as
    KEEPING_COMMAND. */
export const atWorkWords = (name) => `Studio is still at work on ${name}. Try again when that is done.`;
/** The notice, posted once, and the guide's line, when the copy in Original files could not be kept whole in Dropbox. */
export const ORIGINALS_PROBLEM = (name) => `The recording of ${name} stays on this Mac: Dropbox didn't keep its copy whole. Ask Jason.`;

/** Whether a record lists its recording in Original files/ at a whole number of bytes. */
export const listsOriginal = (record) => Boolean(record) && typeof record.video === "object" && record.video !== null && Number.isInteger((record.files || {})[`${ORIGINALS_FOLDER}/${record.video.file}`]);

/** Whether a record's recording has moved into Original files/: it is kept on a Mac and holds `local.original`, or lists the copy. */
export const moved = (record) => keptOnAMac(record) && ((typeof record.local.original === "object" && record.local.original !== null) || listsOriginal(record));

/** Whether nothing is at `path`, for certain: a look that fails any other way is no. */
/** Before a record of the video of `p` ({ id, root }) in `folder` is written (move()'s step 7): a stopped writer's mark is settled, and a held finish's lost
    record is put back, its number never taken. Gives { read }, the episode read again, or { later } while nothing may be written yet: "mark" when a mark
    cannot be settled, "record" when the record cannot be believed or a lost one is still owed. */
function afterEarlierWrites(p, { home, machine, folder = p.folder, read, whole, opts, log }) {
  const same = (q) => q.id === p.id && q.machine === machine && resolve(String(q.root)) === resolve(String(p.root));
  for (const q of readEveryPending(home).filter((x) => same(x) && x.reading)) {
    if (settleReading(q, { home, log }).later) return { later: "mark" };
  }
  let now = read;
  const finals = () => readEveryPending(home).filter((x) => same(x) && x.kind === "final" && x.rev > now.record.rev && (x.copied === true || recordHolds(x, { isWhole: whole }) === true));
  for (const q of finals()) putOwnRecordBack(q, { isWhole: whole, opts });
  now = readEpisode(folder);
  if (!recordReadable(folder, now) || finals().length) return { later: "record" };
  return { read: now };
}

const nothingAt = (path) => {
  try {
    lstatSync(path);
    return false;
  } catch (e) {
    return e.code === "ENOENT";
  }
};

/** Write `next` as the record after `rev` of the episode in `folder`, as move() writes its own (below): through a work folder of this process's own,
    taken away after. Throws writeEpisode's own codes. */
function writeMarked({ home, machine, now, deps = {} }, folder, next, rev) {
  const work = join(runsFolder(home), `originals-${process.pid}-${now()}`);
  try {
    return writeEpisode(folder, next, { expectRev: rev, writeText: textWriter({ work, ...ruleOpts(deps) }), writer: { commit: deps.commit || commitOf(thisCheckout()), on: machine }, home });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The record after she deleted its recording from Dropbox (plan L4c): marked `originalDeleted: { at }`, and no longer listing the copy in Original
    files, nor the recording itself once this Mac's copy is gone for certain (fileProblems excuses that one only while the original is listed, and a
    listed copy that is there has its size checked). `video` and `local.original` stay, so that it still counts as moved and no upload is owed again. */
export function writeDeleted(ctx, { folder, name, read, at }) {
  const { record } = read;
  const files = { ...record.files };
  delete files[`${ORIGINALS_FOLDER}/${record.video.file}`];
  if (nothingAt(join(episodeFilesFolder(ctx.home, name), record.video.file))) delete files[record.video.file];
  return writeMarked(ctx, folder, { ...record, files, originalDeleted: { at } }, record.rev);
}

/** Take that back, for a delete that did not happen: the record in force with the listings and the mark `was`, the record before writeDeleted, had. */
export function writeUndeleted(ctx, { folder, read, was }) {
  const next = { ...read.record, files: { ...was.files } };
  if (was.originalDeleted === undefined) delete next.originalDeleted;
  else next.originalDeleted = was.originalDeleted;
  return writeMarked(ctx, folder, next, read.record.rev);
}

/** At a run's start, mark again each video whose recording this Mac's note says she deleted (deleted-note.js; plan L4c), when its record is kept on this
    Mac and has no mark (Dropbox took it back, an older `resolve` kept the other side, a delete stopped half way, or the id was noted by hand), or still
    lists this Mac's copy which is gone. A record Dropbox took a change away from is written only when what it took is the mark's own record; otherwise it
    waits for her next command, and the note alone holds. It deletes nothing, and never throws. A marked record's copy on this Mac is noted kept
    (noteKept); a file that is in Original files again is said once, by the label. `deps` as the run has them (`clone`, `commit`, `isWhole`). Gives
    { settled }, the ids whose record it wrote. */
export function settleDeleted({ episode: { root, machine, home }, clock = Date.now, log = () => {}, notify = () => {}, alive = isRunning, deps = {} }) {
  const settled = [];
  const HELD = Symbol("held");
  const failed = (who, e) => log(`${who}: its deleted recording could not be settled (${(e && e.code) || "an error"}). The launch agent tries again at its next run.`);
  try {
    const noted = readDeletedNote(home).videos;
    if (!Object.keys(noted).length) return { settled };
    // Whatever is in this Mac's work folder, and only a folder that alone holds the id (as app-only.js videoOf has it).
    const found = new Map();
    for (const name of readdirSync(episodesFolder(root))) {
      if (name.startsWith(".")) continue;
      try {
        const id = readEpisode(join(episodesFolder(root), name)).record?.id;
        if (id !== undefined && Object.hasOwn(noted, id)) found.set(id, [...(found.get(id) || []), name]);
      } catch (e) {
        // One that cannot be read holds no id that can be told.
      }
    }
    for (const [id, names] of found) {
      if (names.length !== 1) continue;
      try {
        if (settleOne(id, names[0], noted[id] || {})) settled.push(id);
      } catch (e) {
        failed(`a video (${id.slice(-6)})`, e);
      }
    }
  } catch (e) {
    failed("a video", e);
  }
  return { settled };

  /** Whether the record of `id` was written. `entry` is the note's. */
  function settleOne(id, name, entry) {
    const folder = join(episodesFolder(root), name);
    let read = readEpisode(folder);
    const usable = (r) => recordReadable(folder, r) && r.record.id === id && keptOnAMac(r.record) && r.record.local.on === machine && Boolean(r.record.video) && typeof r.record.video.file === "string" && r.record.video.file !== "";
    if (!usable(read)) return false;
    const who = nameIn(read.record);
    const file = read.record.video.file;
    const mine = join(episodeFilesFolder(home, name), file);
    /** Why the record is to be written: it has no mark, or it still lists this Mac's copy, gone for certain. */
    const toWrite = (record) => {
      if (!isOriginalDeleted(record)) return true;
      if ((record.files || {})[file] === undefined) return false;
      try {
        lstatSync(mine);
      } catch (e) {
        if (e.code === "ENOENT") return true;
        log(`${who}: this Mac's copy of its recording could not be looked at (${e.code || "an error"}), so it stays listed.`);
      }
      return false;
    };
    let wrote = null;
    if (toWrite(read.record)) {
      wrote = underLocks(name, () => write(id, name, folder, read, who, (again) => usable(again) && toWrite(again.record)));
      // A lock held is a Delete or another writer at work: nothing of this video is written or said until the next run.
      if (wrote === HELD) return false;
    }
    const record = wrote || readEpisode(folder).record;
    let next = wrote ? { at: record.originalDeleted.at, rev: wrote.rev, back: entry.back } : null;
    if (isOriginalDeleted(record)) {
      try {
        const kept = readOriginalsNote(home).kept[id];
        if (lstatSync(mine).isFile() && !stillKept(kept, mine, clock())) noteKept(home, id, mine);
      } catch (e) {
        if (e.code !== "ENOENT") log(`${who}: its copy on this Mac could not be noted as kept (${e.code || "an error"}).`);
      }
    }
    const look = () => {
      try {
        return lstatSync(join(folder, ORIGINALS_FOLDER, file)).isFile();
      } catch (e) {
        return e.code === "ENOENT" ? false : null;
      }
    };
    const base = next || { at: entry.at, rev: entry.rev, back: entry.back };
    const there = look();
    if (there === true && !entry.back) {
      // Said under the locks, and asked again there: a Delete holds them while its note is written and the file is still there. One held: the next run.
      const said = underLocks(name, () => {
        if (look() !== true || !Object.hasOwn(readDeletedNote(home).videos, id)) return false;
        log(`${who}: a file is in Original files again, though its recording was deleted from Dropbox.`);
        notify(recordingBackWords(who));
        noteDeleted(home, id, { ...base, back: localStamp(new Date(clock())) });
        return true;
      });
      if (said === true) return Boolean(wrote);
    } else if (there === false && entry.back) next = { ...base, back: undefined };
    if (next) noteDeleted(home, id, next);
    return Boolean(wrote);
  }

  /** What `fn` gives, under the episode's lock and the late check's; HELD when either is another's. */
  function underLocks(name, fn) {
    mkdirSync(episodeWork(home, name), { recursive: true });
    const took = takeEpisodeLock(lockOf(home, name), ORIGINALS_COMMAND, alive);
    if (!took.taken) return HELD;
    let late = null;
    try {
      late = takeLateCheckLock(home, name, ORIGINALS_COMMAND, alive);
      return late ? fn() : HELD;
    } finally {
      if (late) releaseLateCheckLock(late);
      releaseEpisodeLock(lockOf(home, name), took.text);
    }
  }

  /** The marked record written over the one read, under those locks: the record written, or null when it was not. */
  function write(id, name, folder, read, who, wanted) {
    // Asked again now that the locks are held: a Delete that failed has taken its note back, and marks nothing.
    const entry = readDeletedNote(home).videos[id];
    if (entry === undefined) return null;
    const whole = deps.isWhole || isWhole;
    const after = afterEarlierWrites({ id, root, folder }, { home, machine, read, whole, opts: ruleOpts({ ...deps, log }), log });
    if (after.later) return null;
    const { record } = after.read;
    if (!wanted(after.read)) return null;
    // A change Dropbox took back waits for her command, unless what it took is the mark's own record and no other.
    if (undone(record, home) && !(lastWritten(home, id) === entry.rev && record.rev === entry.rev - 1)) {
      log(`${who}: Dropbox undid a change to it, so it is marked as deleted again only after her next command, which says what was undone.`);
      return null;
    }
    const at = isOriginalDeleted(record) ? record.originalDeleted.at : typeof entry.at === "string" ? entry.at : localStamp(new Date(clock()));
    const wrote = writeDeleted({ home, machine, now: clock, deps: { ...deps, log } }, { folder, name, read: after.read, at });
    log(`${who}: its recording was marked as deleted from Dropbox again.`);
    return wrote;
  }
}

/** How every notice and log line here names the video of `record`: by its label with its short id (gate.js heldName, withShortId), or as "a video (<short id>)" for
    want of a label. Never by its name or its file's: a session's own chosen name may be a client's. */
export const nameIn = (record) => withShortId(heldName(record), record);

/** Whether `read`, readEpisode's answer for the episode in `folder`, is the record in force and can be believed: it read, no newer brimm-video wrote it, and no record file
    is numbered above the one read (readEpisode passes over a newest record that is half-written or not yet here, and gives the older one). The one rule that says a record
    can be believed, for the move and its checks (checkOriginal) and for the posters (posters.js), which delete and make nothing on a record that cannot. */
export const recordReadable = (folder, read) => Boolean(read.record) && !read.newer && (recordNumbers(folder)[0] || 0) <= read.record.rev;

/** The recordings of a video, as { name, folder, record }: for a video made from a plan, each of its parts (partsOf); for any other, itself. Of those, each kept on this
    Mac (`ctx.machine`) with a recording named. A session's are among them as any other's, and so is one moved already: whether one is owed now is its caller's to say.
    `ctx` is { root, machine }. */
export function originalsOf(ctx, { folder, record }) {
  const all = isFromPlan(record) ? partsOf(ctx.root, record.id) : [{ name: basename(folder), folder, record }];
  return all.filter((one) => keptOnAMac(one.record) && one.record.local.on === ctx.machine && one.record.video && typeof one.record.video.file === "string");
}

const pendingFile = (id) => `original/${id}.json`;

/** The stage of an `original` pending: "upload" (at import; it never deletes the Mac's copy) or "release" (at the hand-off; it deletes it once uploaded). A pending
    written before L3 has no stage, and is a release, as it was. */
export const stageOf = (p) => (p.stage === "upload" ? "upload" : "release");

/** Whether the Mac's copy of a recording is to be released: for a part, the video made of its plan is handed off (an integer `finished.revision`); for any other
    record, it is itself. Never while that video, or the recording itself, is archived (releaseHeld). Not finish.js handedOff, which asks whether a hand-off was ever
    begun. */
export function releaseDue(root, record) {
  if (releaseHeld(root, record)) return false;
  const finished = (r) => Boolean(r) && Number.isInteger(r.finished && r.finished.revision);
  if (isPart(record)) {
    const video = linksOf(root).find(record.partOf.id);
    return Boolean(video) && finished(video.record);
  }
  return finished(record);
}

/** Whether a release waits because its video is archived (a part's, or the video made of its plan): archiving deletes nothing (L4a), so the Mac's copy stays, and the
    release is owed again by a run's start (oweMissing) once the video is unarchived. */
export function releaseHeld(root, record) {
  if (record.archived) return true;
  const video = isPart(record) ? linksOf(root).find(record.partOf.id) : null;
  return Boolean(video && video.record && video.record.archived);
}

/** This Mac's note of the originals uploaded, beside its settings: { version: 1, from: number | null, uploaded: { [id]: { bytes, at } }, kept: { [id]: { ino, size, mtimeMs, at? } } }.
    `kept` holds each recording whose release a check put away on purpose with the Mac's copy kept, as that copy was then (filing.js fileId): the run's start
    does not owe its release again while the Mac's copy is still that file. One kept because it changed after the move has no `at`, and is kept for good; one
    kept because it could not be taken off (a folder she locked) has `at`, when, and is owed again KEPT_RETRY_MS after it. A note written before `at` has none. */
export const originalsNote = (home) => join(dirname(settingsFile(home)), "originals.json");

/** The note as it is; one that is not there or cannot be read counts as { from: null, uploaded: {}, kept: {} }. */
export function readOriginalsNote(home) {
  try {
    const note = JSON.parse(readFileSync(originalsNote(home), "utf8"));
    const isMap = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
    if (isMap(note)) return { version: 1, from: Number.isFinite(note.from) ? note.from : null, uploaded: isMap(note.uploaded) ? note.uploaded : {}, kept: isMap(note.kept) ? note.kept : {} };
  } catch (e) {
    // Not there, or half written: nothing is noted.
  }
  return { version: 1, from: null, uploaded: {}, kept: {} };
}

/** Write the note whole: through a temporary name of this process's own (as detached.js writeWhole has it), so two writers never share or clobber it, then
    renamed. A write that fails leaves the note as it was, and throws. */
function writeOriginalsNote(home, note) {
  const file = originalsNote(home);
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

/** Note that the copy in Original files of the recording of `id`, at `bytes`, is whole and uploaded. A write that fails leaves the note as it was, and throws. */
export function noteUploaded(home, id, bytes, now) {
  const note = readOriginalsNote(home);
  note.uploaded[id] = { bytes, at: now };
  writeOriginalsNote(home, note);
}

/** How long the release of a Mac copy that could not be taken off is not owed again by a run's start: a day from when its check kept it. */
export const KEPT_RETRY_MS = 24 * 60 * 60 * 1000;

/** Note that a check put the release of the recording of `id` away on purpose and kept the Mac's copy at `path`, as that copy is now: with `at`, when, for a copy
    that could not be taken off, owed again KEPT_RETRY_MS after it; without, for one that changed, kept for good. Nothing is noted when it is not there. A write
    that fails leaves the note as it was, and throws. */
export function noteKept(home, id, path, at) {
  const now = fileId(path);
  if (!now) return;
  const note = readOriginalsNote(home);
  note.kept[id] = Number.isFinite(at) ? { ...now, at } : now;
  writeOriginalsNote(home, note);
}

/** Whether the run's start leaves the release of a recording alone as kept: the note's `kept` mark for it is there, the Mac's copy at `path` is still the file it
    kept, and it was kept for good (no `at`, as every mark written before `at` was), or less than KEPT_RETRY_MS ago. */
const stillKept = (mark, path, now) => Boolean(mark) && sameFile(path, mark) && !(Number.isFinite(mark.at) && now - mark.at >= KEPT_RETRY_MS);

/** Whether this Mac has noted the recording of `record` uploaded at the bytes its record holds (`local.original.bytes`). */
export function originalUploaded(home, record) {
  const original = record && record.local && record.local.original;
  const entry = readOriginalsNote(home).uploaded[record && record.id];
  return Boolean(original && entry) && Number.isInteger(entry.bytes) && entry.bytes === original.bytes;
}

/** Whether the recording of `id` is being uploaded: its pending is there, at the upload stage. */
export function originalUploading(home, id) {
  const p = readPendingAt(home, pendingFile(id));
  return p !== null && stageOf(p) === "upload";
}

/** The pending that owes the recording of `one`, for the video `of` ({ id, name }) whose hand-off owed it. */
const owedPending = (ctx, one, of) => ({ version: 1, kind: "original", id: one.record.id, name: one.name, folder: one.folder, root: ctx.root, machine: ctx.machine, of, file: one.record.video.file, owed: true, entries: [], work: null, lastCopy: ctx.now() });

/** The pending of the release of `one`, moved already (it holds `local.original`): written as the move leaves it, waiting for its check (algorithm O). */
const releasePending = (ctx, one, of) => {
  const original = one.record.local.original;
  const from = join(episodeFilesFolder(ctx.home, one.name), one.record.video.file);
  const to = join(one.folder, ORIGINALS_FOLDER, one.record.video.file);
  return { ...owedPending(ctx, one, of), stage: "release", owed: false, rev: one.record.rev, entries: [{ from, to, bytes: original.bytes }], macCopy: { size: original.bytes, mtimeMs: original.mtimeMs }, lastCopy: ctx.now() };
};

/** The release pending `one` is owed for the video `of`: moved already, as the move leaves it (owed: false); not moved (a video imported before L3, or one whose
    record lists its copy without `local.original`), owed, for the move first (owed: true). */
const releaseOf = (ctx, one, of) => {
  const original = one.record.local.original;
  return moved(one.record) && typeof original === "object" && original !== null && Number.isInteger(original.bytes) ? releasePending(ctx, one, of) : { ...owedPending(ctx, one, of), stage: "release" };
};

/** Whether the Mac's copy of the recording of `one` is still in its video/ folder. */
const onThisMac = (home, one) => existsSync(join(episodeFilesFolder(home, one.name), one.record.video.file));

/** At a video's hand-off, owe the release of each of its recordings (originalsOf) whose Mac copy is still there and that has no pending: a pending of the release
    stage, due at once. One moved already (by its upload) is written as the move leaves it, waiting for its check; one not moved (a video imported before L3) is owed,
    and moved first. A recording with a pending is left alone: an upload under way carries on as the release itself. With `ask`, the launch agent is asked to run when
    anything was written, or when an upload left alone is past its hour of looks (its `lookUntil` gone by), which no run looks at again until the agent next starts.
    A write that throws is logged by the label and the next is written. Synchronous. `ctx` is { home, root, machine, now, agentRunning, kickstart }.
    Gives { owed }, the ids written. */
export function releaseOriginals(ctx, { folder, record }, { ask = true } = {}) {
  const owed = [];
  let waiting = false;
  for (const one of originalsOf(ctx, { folder, record })) {
    try {
      if (!onThisMac(ctx.home, one) || deletedOnPurpose(ctx.home, one.record)) continue;
      const p = readPendingAt(ctx.home, pendingFile(one.record.id));
      if (p !== null) {
        if (stageOf(p) === "upload" && Number.isFinite(p.lookUntil) && p.lookUntil <= ctx.now()) waiting = true;
        continue;
      }
      writePending(ctx.home, releaseOf(ctx, one, { id: record.id, name: basename(folder) }));
      owed.push(one.record.id);
    } catch (e) {
      logTo(ctx.home)(`${nameIn(one.record)}: its recording could not be noted to go into Original files (${e.code || "an error"}). The launch agent notes it at its next run.`);
    }
  }
  if (ask && (owed.length || waiting)) askAgent(ctx, nameIn(record));
  return { owed };
}

/** At the import of a video kept on this Mac (`ctx.machine`) with a recording named, owe its recording at the upload stage: a pending written as owed, due at once,
    for the video itself, named by its label (nameIn). Never for a video filed into a plan (the join's, a HeyGen voice): its caller files only what was dropped.
    A pending already there changes nothing. It asks no agent: the import is the agent. A write that throws is logged by the label; it never throws.
    `ctx` is { home, root, machine, now }. Gives { owed }. */
export function oweAtImport(ctx, { folder, name, record }) {
  try {
    if (!(keptOnAMac(record) && record.local.on === ctx.machine && record.video && typeof record.video.file === "string" && record.video.file)) return { owed: false };
    if (readPendingAt(ctx.home, pendingFile(record.id)) !== null) return { owed: false };
    writePending(ctx.home, { ...owedPending(ctx, { name, folder, record }, { id: record.id, name }), stage: "upload", label: nameIn(record) });
    return { owed: true };
  } catch (e) {
    logTo(ctx.home)(`${record && record.id ? nameIn(record) : "a video"}: its recording could not be noted to go into Original files (${e.code || "an error"}). The launch agent notes it at its next run.`);
    return { owed: false };
  }
}

/** The moment L3 reached this Mac: the note's `from`, written as `now` when it is null (at the first run's start), and kept after. A write that fails leaves it
    null, so the next run writes it; `now` is given meanwhile. */
export function startMark(home, now) {
  const note = readOriginalsNote(home);
  if (note.from !== null) return note.from;
  try {
    writeOriginalsNote(home, { ...note, from: now });
  } catch (e) {
    // Left null: the next run writes it.
  }
  return now;
}

/** At a run's start, owe what an import or a hand-off missed (a writer that stopped before it owed, or whose owe could not be written), for each video kept on this
    Mac whose Mac copy is still in video/ and that no pending owes (an archived one is owed its upload alone, so that its only copy is not left on one Mac):
    (a) the upload of a recording not moved, imported on or after `from` (startMark), as the import owes it (oweAtImport): never a video made from a plan, whose
        originals are its parts. Videos imported before L3 reached this Mac are not uploaded;
    (b) the release of a recording whose video is handed off (releaseDue; for a part, its plan's video), as the hand-off owes it (releaseOriginals), moved or not,
        only when that hand-off was on or after `from`: what was handed off before L3 reached this Mac (every session among them, and one whose copy was moved
        then) stays as it is. Nor is one owed whose release a check put away on purpose, keeping the Mac's copy, while that copy is the file it kept (the note's
        `kept`): its check would only keep it again. A copy kept because it could not be taken off is owed again KEPT_RETRY_MS after its check kept it.
    It asks no agent: it is the agent. Gives { owed, released }, the ids of the uploads and of the releases written. */
export function oweMissing({ episode: { root, machine, home }, clock = Date.now, log = () => {} }) {
  const owed = [];
  const released = [];
  const now = clock();
  const from = startMark(home, now);
  const kept = readOriginalsNote(home).kept;
  const deleted = readDeletedNote(home);
  let names;
  try {
    names = readdirSync(workFolder(home));
  } catch (e) {
    return { owed, released };
  }
  const since = (at) => Date.parse(at) >= from;
  const ctx = { home, root, machine, now: clock };
  let links = null;
  for (const name of names) {
    if (name.startsWith(".")) continue;
    try {
      if (!statSync(episodeFilesFolder(home, name), { throwIfNoEntry: false })?.isDirectory()) continue;
      const folder = join(episodesFolder(root), name);
      const read = readEpisode(folder);
      const record = read.record;
      if (!record || read.newer || !keptOnAMac(record) || record.local.on !== machine || !record.video || typeof record.video.file !== "string" || !record.video.file) continue;
      const one = { name, folder, record };
      // A recording she deleted from Dropbox is owed neither (plan L4c).
      if (!onThisMac(home, one) || deletedOnPurpose(home, record, deleted)) continue;
      if (readPendingAt(home, pendingFile(record.id)) !== null) continue;
      const isMoved = moved(record);
      // (b) The release, owed by the video's hand-off: for a part, its plan's video's. A video made from a plan releases its parts, never its own recording.
      let video = null;
      if (isPart(record)) {
        links ??= linksOf(root);
        const plan = links.find(record.partOf.id);
        if (plan && releaseDue(root, record)) video = { id: plan.record.id, name: basename(plan.folder), at: plan.record.finished.at };
      } else if (!isFromPlan(record) && releaseDue(root, record)) {
        video = { id: record.id, name, at: record.finished.at };
      }
      if (video) {
        if (!since(video.at)) continue;
        if (stillKept(kept[record.id], join(episodeFilesFolder(home, name), record.video.file), now)) continue;
        writePending(home, releaseOf(ctx, one, { id: video.id, name: video.name }));
        released.push(record.id);
        log(`${nameIn(record)}: its recording is noted to go into Original files.`);
        continue;
      }
      // (a) The upload, as the import owes it.
      if (isMoved || isFromPlan(record) || !(record.imported && since(record.imported.at))) continue;
      writePending(home, { ...owedPending(ctx, one, { id: record.id, name }), stage: "upload", label: nameIn(record) });
      owed.push(record.id);
      log(`${nameIn(record)}: its recording is noted to go into Original files.`);
    } catch (e) {
      log(`an episode's recording could not be noted to go into Original files (${e.code || "an error"}). The launch agent notes it at its next run.`);
    }
  }
  return { owed, released };
}

/** At a run's start, ask Dropbox to keep online-only on this Mac (`episode.machine`) the copy in Original files of each recording that is a session's, or of a
    video held beside one, that another Mac took in (spec 5.10, question 9; Jason's answer C, 18 Dec, with its default: decisions.md, L3a call 8): each record
    of Episodes kept on another Mac (keptOnAMac, `local.on` not this Mac's) that is a session, its mark cleared or not (isSessionRecord), or that one of its other
    versions holds as a session (finish.js linksOf sessionsBeside), or, by Claude's call for Jason to overturn, whose words matched one (matchedSession), and that
    lists its copy (listsOriginal). A copy Dropbox holds whole on this Mac (`isWhole`) is asked for once; one already
    online-only, or not brought down, is not whole, and is not asked for. Episodes are walked once, with one linksOf for the call. It logs by the label alone
    (nameIn), never Dropbox's own words, which may name the file; it posts no notice, and writes no record and no pending. A copy that cannot be made online-only
    is asked for again at the next run. `onlineOnly` is (path, said) => true | false | null, Dropbox's helper (makeOnlineOnly) unless a test gives one. Gives
    { asked }, how many copies were asked for. */
export function keepOthersOnline({ episode: { root, machine }, isWhole: whole = isWhole, onlineOnly, log = () => {}, tools }) {
  let names;
  try {
    names = readdirSync(episodesFolder(root));
  } catch (e) {
    return { asked: 0 };
  }
  const ask = onlineOnly || ((path, said) => makeOnlineOnly(path, { swift: (tools && tools.swift) || "", bin: tools && tools.bin, said }));
  // The look at the other versions, made once in a call. linksOf never throws: a listing of Episodes that fails reads as no episodes (finish.js
  // episodesIn), so a video held beside a session then passes as beside none, unlogged, and is asked for at the next run.
  let links = null;
  const linked = () => (links ??= linksOf(root));
  let asked = 0;
  for (const name of names) {
    if (name.startsWith(".")) continue;
    const folder = join(episodesFolder(root), name);
    // Whether the record is one whose copy is to be online-only here: only then is a failure said by its label.
    let record = null;
    let ours = false;
    try {
      const read = readEpisode(folder);
      record = read.record;
      // One she deleted from Dropbox is listed no more (plan L4c); a file of it that is there again is still asked for.
      if (!record || read.newer || !keptOnAMac(record) || record.local.on === machine || !(listsOriginal(record) || isOriginalDeleted(record))) continue;
      if (!(isSessionRecord(record) || linked().sessionsBeside(record, folder).length > 0 || matchedSession(linked(), record, { folder }))) continue;
      ours = true;
      const copy = join(folder, ORIGINALS_FOLDER, record.video.file);
      if (!whole(copy)) continue;
      asked += 1;
      // Dropbox's own words (`said`) may name the file: they are not logged.
      if (ask(copy, () => {}) === true) {
        log(`${nameIn(record)}: its recording in Original files is kept online-only on this Mac.`);
        continue;
      }
    } catch (e) {
      if (!ours) {
        log(`an episode's recording in Original files could not be looked at to keep it online-only on this Mac (${e.code || "an error"}).`);
        continue;
      }
    }
    log(`${nameIn(record)}: its recording in Original files could not be made online-only on this Mac; it is asked again at its next run.`);
  }
  return { asked };
}

const whoOf = (p) => p.label || `an episode (${String(p.id).slice(-6)})`;

/** Make the check of an `original` pending, under the episode's late-check lock (filing.js finishDue), with the pending read again: algorithm M (the move) for one owed, at
    either stage; for any other, algorithm O (the check, and at the release the Mac's copy taken off). An upload never takes it off: once the copy is uploaded, it is put
    away, or, once the video is handed off (releaseDue), written as the release and carried on as one in the same check. Synchronous; gives nothing; writes or removes
    its own pending. A throw that is not caught here is finishDue's.
    Before anything else, at either stage, and again before each write into Dropbox (the clone, the put-back, the record), BRIMM Video's folder is asked
    for (settings.js rootGone): while it is gone, the check waits and makes no folder. Before the clone and the put-back Jason's word is asked for too
    (dropbox-word.js wordCurrent): while it is not current, the check waits for the next run, and holds no run open. Either says so once (waitFor).
    `deps` are filing.js' check deps: `episode` ({ root, machine, home, checkout }), `log`, `notify`, `clock`, `alive`, `once`, `tools`, and `clone`, `sameDisk`, `isWhole`, `commit`,
    `uploaded` ((path) => true | false | null), `rootGone` ((root) => boolean) and `word` (a readWordSync result) when a test gives them. */
export function checkOriginal(p, deps) {
  const home = deps.episode.home;
  const machine = deps.episode.machine;
  const clock = deps.clock;
  const alive = deps.alive;
  const log = deps.log || (() => {});
  const once = deps.once || log;
  const notify = deps.notify || (() => {});
  const whole = deps.isWhole || isWhole;
  const gone = deps.rootGone || rootGone;
  // Dropbox's own lines name the file and its folder, which may be a client's: a line that names either is not logged. Each such failure is said by a
  // line of this check, by the label. A line by the label (putOwnRecordBack's) is.
  const named = [p.file, basename(String(p.file || ""), extname(String(p.file || ""))), basename(String(p.folder || "")), p.name].filter((n) => typeof n === "string" && n !== "");
  const opts = ruleOpts({ ...deps, log: (line) => {
    if (!named.some((n) => String(line).includes(n))) log(line);
  } });
  const rel = `${ORIGINALS_FOLDER}/${p.file}`;
  const from = join(episodeFilesFolder(home, p.name), p.file);
  const to = join(p.folder, ORIGINALS_FOLDER, p.file);
  const who = whoOf(p);
  let shown = who;
  const code = (e) => e.code || "an error";
  const base = ({ problem: _problem, nextLook: _nextLook, lookUntil: _lookUntil, ...rest }) => rest;
  const putAway = () => {
    try {
      removePending(home, p);
      return true;
    } catch (e) {
      once(`${shown}: its check is made, but it could not be put away (${code(e)}). The next run looks at it again.`);
      return false;
    }
  };
  const wait = (line) => {
    writePending(home, { ...p, nextLook: clock() + WAIT_LOOK_MS, lookUntil: Number.isFinite(p.lookUntil) ? p.lookUntil : clock() + WAIT_LOOK_FOR_MS });
    once(line);
  };
  const putOff = () => {
    writePending(home, { ...p, nextLook: clock() + LOCK_AGAIN_MS });
    once(`${shown}: its recording waits for the run at work on it to end.`);
  };
  const problem = (text) => {
    log(`${shown}: its recording stays on this Mac: ${text}`);
    if (!p.problem) notify(ORIGINALS_PROBLEM(shown));
    const { nextLook: _nextLook, ...rest } = p;
    writePending(home, { ...rest, problem: text });
  };
  const goneAway = () => {
    if (!putAway()) return;
    log(FOLDER_GONE(who));
    notify(FOLDER_GONE(who));
  };
  /** The upload waits on this Mac, owed as it is, with no problem, said once by the label, and its notice posted once while `state` lasts (access.js
      postOriginalsWaitIfDue). "gone": BRIMM Video's folder is not there, and Dropbox may be back within the hour, so it is looked at again in the run, as
      `wait` does. "word": Jason's word is not current, which only he changes, so the run looks at it no more (its hour of looks ends now, as filing.js
      writes a check that waits on another version): each run's start looks once, and his `give` asks the launch agent to run. */
  const waitFor = (state) => {
    if (state === "gone") {
      writePending(home, { ...p, nextLook: clock() + WAIT_LOOK_MS, lookUntil: Number.isFinite(p.lookUntil) ? p.lookUntil : clock() + WAIT_LOOK_FOR_MS });
      once(`${shown}: its recording stays on this Mac for now: BRIMM Video's folder in Dropbox can't be found. It is looked at again later.`);
    } else {
      const { nextLook: _nextLook, ...rest } = p;
      writePending(home, { ...rest, lookUntil: clock() });
      once(`${shown}: its recording stays on this Mac for now: Jason's check of Dropbox is not current. It is looked at again at the next run.`);
    }
    postOriginalsWaitIfDue(state, { notify, clock, home });
  };
  /** Jason's word as this Mac has it: a test's, or read from BRIMM Video (a file that can't be read is not given). */
  const word = () => {
    if (deps.word !== undefined) return deps.word;
    try {
      return readWordSync(p.root, { whole });
    } catch (e) {
      return { fault: "unread" };
    }
  };
  /** What holds an upload into Original files now: "gone", "word", or null when nothing does. */
  const held = () => (gone(p.root) ? "gone" : !wordCurrent(word(), clock()) ? "word" : null);
  /** Whether the episode's folder in Episodes is a folder now. */
  const isFolder = () => {
    try {
      return Boolean(statSync(p.folder, { throwIfNoEntry: false })?.isDirectory());
    } catch (e) {
      return false;
    }
  };
  /** Make Original files/ in the episode's folder, alone, under a folder that is there: never a folder above it. */
  const originalsFolder = () => {
    try {
      mkdirSync(join(p.folder, ORIGINALS_FOLDER));
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  };
  const folderLater = `${who}: its check waits: its folder in Episodes cannot be read now. It is looked at again later.`;
  // BRIMM Video's folder, at every stage, before Episodes is looked at: while Dropbox is signed out or has moved, nothing is looked for in it.
  if (gone(p.root)) return waitFor("gone");
  // 1. The folder, as the checks of final/ have it.
  let list;
  try {
    list = readdirSync(episodesFolder(p.root));
  } catch (e) {
    return wait(folderLater);
  }
  try {
    const folder = list.some((n) => n.normalize("NFC") === basename(p.folder).normalize("NFC")) ? statSync(p.folder, { throwIfNoEntry: false }) : undefined;
    if (!(folder && folder.isDirectory())) return goneAway();
  } catch (e) {
    return wait(folderLater);
  }
  // 2. The record in force.
  const recordLater = `${who}: its check waits: the episode's record cannot be read now. It is looked at again later.`;
  const unreadable = (found) => !recordReadable(p.folder, found);
  let read = readEpisode(p.folder);
  if (unreadable(read)) return wait(recordLater);
  shown = nameIn(read.record);
  // A recording she deleted from Dropbox (plan L4c) is copied, listed again and taken off by nothing: asked after each read of the record.
  const purposed = (record) => deletedOnPurpose(home, record);
  const deletedByHer = () => {
    if (putAway()) log(`${shown}: its recording was deleted from Dropbox on purpose, so nothing is copied into Original files or taken off this Mac.`);
  };
  if (purposed(read.record)) return deletedByHer();
  // 3. A session's recording goes as any other's does: the gate is not asked.
  const ours = () => {
    const mine = statSync(from, { throwIfNoEntry: false });
    const copy = statSync(to, { throwIfNoEntry: false });
    // A placeholder is not read, so it is not known to be ours.
    return Boolean(mine && copy && copy.size === mine.size && whole(to) && sameBytes(to, from));
  };
  /** Take this move's own copy in Original files away again (only one that is ours). */
  const takeCopyAway = () => {
    if (!ours()) return;
    try {
      rmSync(to, { force: true });
    } catch (err) {
      log(`${shown}: a copy of its recording in Original files could not be taken away (${code(err)}). Ask Jason.`);
    }
  };
  return p.owed === true ? move() : check();

  /** Algorithm M, steps 4-11. */
  function move() {
    // 4. Moved already: a look stopped between its record and its pending.
    const local = read.record.local;
    if (listsOriginal(read.record) && typeof local.original === "object" && local.original !== null) {
      writePending(home, { ...base(p), owed: false, rev: read.record.rev, entries: [{ from, to, bytes: read.record.files[rel] }], macCopy: { size: local.original.bytes, mtimeMs: local.original.mtimeMs }, lastCopy: clock() });
      return;
    }
    // 5. The Mac's copy.
    const fid = fileId(from);
    if (!fid) {
      if (putAway()) log(`${shown}: its recording is no longer on this Mac, so nothing is copied or taken off.`);
      return;
    }
    // 6. The episode's lock, tried once.
    mkdirSync(episodeWork(home, p.name), { recursive: true });
    const took = takeEpisodeLock(lockOf(home, p.name), ORIGINALS_COMMAND, alive);
    if (!took.taken) return putOff();
    try {
      // 7. Earlier writes are settled first (afterEarlierWrites).
      const after = afterEarlierWrites(p, { home, machine, read, whole, opts, log });
      if (after.later === "mark") return wait(`${who}: its check waits: a write stopped while it put its files in, and the episode's record cannot be read now. It is looked at again later.`);
      if (after.later) return wait(recordLater);
      read = after.read;
      if (purposed(read.record)) return deletedByHer();
      // 8. A change Dropbox undid waits for her command, unless it is this move's own record.
      if (undone(read.record, home)) {
        if (Number.isInteger(p.rev) && lastWritten(home, p.id) === p.rev) acceptRev(home, p.id, read.record.rev);
        else return wait(`${shown}: its recording waits: Dropbox undid this Mac's last change to it, which the next command on it says first. It is looked at again later.`);
      }
      // 9. The copy: only while BRIMM Video's folder is there and Jason's word is current; Original files/ made alone, in the episode's folder.
      const holds = held();
      if (holds) return waitFor(holds);
      if (!isFolder()) return wait(folderLater);
      if (statSync(to, { throwIfNoEntry: false })) {
        if (!ours()) return problem("Original files in Dropbox holds another file of its name.");
      } else {
        try {
          originalsFolder();
          cloneIn(from, to, opts);
        } catch (e) {
          return problem(`it could not be copied into Original files (${code(e)}).`);
        }
      }
      postOriginalsWaitIfDue(null, { notify, clock, home });
      // 10. The record, last: not while BRIMM Video's folder or the episode's is gone, since writing it would make them (episode.js writeEpisode makes record/).
      if (gone(p.root) || !isFolder()) {
        takeCopyAway();
        return waitFor("gone");
      }
      const next = { ...read.record, files: { ...read.record.files, [rel]: fid.size }, local: { ...read.record.local, original: { file: p.file, bytes: fid.size, mtimeMs: fid.mtimeMs } } };
      const work = join(runsFolder(home), `originals-${process.pid}-${clock()}`);
      let wrote;
      try {
        wrote = writeEpisode(p.folder, next, { expectRev: read.record.rev, writeText: textWriter({ work, ...opts }), writer: { commit: deps.commit || commitOf(thisCheckout()), on: machine }, home });
      } catch (e) {
        takeCopyAway();
        return wait(`${shown}: its copy in Original files could not be listed in its record (${code(e)}), so it is taken away again. It is looked at again later.`);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
      // 11. The pending, last.
      writePending(home, { ...base(p), owed: false, rev: wrote.rev, entries: [{ from, to, bytes: fid.size }], macCopy: fid, lastCopy: clock() });
      // An upload whose video was handed off since it was owed is a release at its next look, and says so now.
      const isArchived = releaseHeld(p.root, wrote);
      const kept = stageOf(p) === "upload" && !releaseDue(p.root, wrote);
      log(`${shown}: its recording is copied into Original files in Dropbox. ${isArchived ? "It stays on this Mac while its video is archived." : kept ? "It stays on this Mac until its hand-off." : "It leaves this Mac once Dropbox has it uploaded."}`);
    } finally {
      releaseEpisodeLock(lockOf(home, p.name), took.text);
    }
  }

  /** Put the copy in Original files back from the recording on this Mac, and start its 15 minutes again: an upload, so only while BRIMM Video's folder
      is there and Jason's word is current, with Original files/ made alone, in the episode's folder. */
  function putBack(what) {
    const e = p.entries[0];
    const holds = held();
    if (holds) return waitFor(holds);
    if (!isFolder()) return wait(folderLater);
    try {
      originalsFolder();
      if (existsSync(e.to)) replaceIn(e.from, e.to, opts);
      else cloneIn(e.from, e.to, opts);
    } catch (err) {
      return problem(`its copy in Original files could not be put back in Dropbox (${code(err)}).`);
    }
    postOriginalsWaitIfDue(null, { notify, clock, home });
    writePending(home, { ...base(p), lastCopy: clock() });
    log(`${shown}: its copy in Original files was not whole in Dropbox (${what}), so it is put back from the recording on this Mac.`);
  }

  /** Algorithm O, steps 4-9. */
  function check() {
    const e = p.entries[0];
    // 4. Still listed.
    if (read.record.files[rel] !== e.bytes || !(typeof read.record.local.original === "object" && read.record.local.original !== null)) {
      writePending(home, { ...base(p), owed: true, lastCopy: clock() });
      log(`${shown}: the record no longer lists its copy in Original files, so it is listed again.`);
      return;
    }
    // 5. The Mac's copy.
    if (!statSync(e.from, { throwIfNoEntry: false })) {
      if (putAway()) log(`${shown}: its recording is no longer on this Mac, so nothing is copied or taken off.`);
      return;
    }
    /** The Mac's copy is kept on purpose: noted (noteKept), so that the run's start does not owe its release again while it is this file, for good, or with
        `at` (a copy that could not be taken off) until KEPT_RETRY_MS after it. A note that cannot be written leaves it owed once more at the next run's
        start, whose check keeps it again. */
    const keptHere = (at) => {
      try {
        noteKept(home, p.id, e.from, at);
      } catch (err) {
        // Owed once more at the next run's start.
      }
    };
    const changed = () => {
      keptHere();
      if (putAway()) log(`${shown}: its recording on this Mac changed after it was copied into Original files, so it is kept on this Mac.`);
    };
    if (!sameFile(e.from, p.macCopy)) return changed();
    // Table J's rows that only look at the file: a copy not there (J2) or at another size (J3) is put back at once. Dropbox could not say it is uploaded,
    // and no file is a file nothing uploads.
    const stat = statSync(e.to, { throwIfNoEntry: false });
    if (!stat || stat.size !== e.bytes) return putBack(!stat ? "it is not there" : `it is ${stat.size} bytes there, not ${e.bytes}`);
    // 6 and 7. The flag is asked next: a copy Dropbox has not uploaded yet costs no read of the recording. Table J's byte compare comes once it says uploaded.
    const asked = deps.uploaded || ((path) => uploadedOf(path, { swift: (deps.tools && deps.tools.swift) || "", bin: deps.tools && deps.tools.bin }));
    if (asked(e.to) !== true) {
      writePending(home, { ...base(p), nextLook: clock() + UPLOAD_LOOK_MS, lookUntil: Number.isFinite(p.lookUntil) ? p.lookUntil : clock() + WAIT_LOOK_FOR_MS });
      once(`${shown}: Dropbox has not uploaded its copy in Original files yet, so the recording stays on this Mac. It is looked at again later.`);
      return;
    }
    // The copy in Dropbox, by table J.
    const judged = judgeEntry({ from: e.from, to: e.to, bytes: e.bytes }, p.folder, read.record.files, whole);
    // The record no longer lists it at these bytes (step 4 has met this already): it is listed again, not taken for whole.
    if (judged.left) {
      writePending(home, { ...base(p), owed: true, lastCopy: clock() });
      log(`${shown}: the record no longer lists its copy in Original files, so it is listed again.`);
      return;
    }
    if (judged.put) return putBack(judged.put);
    // Whole and uploaded: noted, at either stage (originals.json), once at these bytes.
    const noted = readOriginalsNote(home).uploaded[p.id];
    if (!(noted && noted.bytes === e.bytes)) {
      try {
        noteUploaded(home, p.id, e.bytes, clock());
      } catch (err) {
        log(`${shown}: its copy in Original files is uploaded, but this could not be noted on this Mac (${code(err)}).`);
      }
    }
    // Archived: whatever was owed, the Mac's copy stays. A run's start owes the release again once the video is unarchived.
    const archivedNow = () => {
      if (putAway()) log(`${shown}: Dropbox has its copy in Original files uploaded. The recording stays on this Mac while its video is archived.`);
    };
    if (releaseHeld(p.root, read.record)) return archivedNow();
    // The upload never takes the Mac's copy off. Once the video is handed off, it is the release, written so, and goes straight on.
    if (stageOf(p) === "upload") {
      if (!releaseDue(p.root, read.record)) {
        if (putAway()) log(`${shown}: Dropbox has its copy in Original files uploaded. The recording stays on this Mac until its hand-off.`);
        return;
      }
      // `p` is the pending from here on, for every write below (putOff, wait, putAway). A part's release is owed by its plan's video's hand-off, as releaseOriginals writes it.
      const video = isPart(read.record) ? linksOf(p.root).find(read.record.partOf.id) : null;
      p = { ...base(p), stage: "release", ...(video ? { of: { id: video.record.id, name: basename(video.folder) } } : {}) };
      writePending(home, p);
    }
    // 8. No run at work on it, nor on the video it was owed for, nor, for a part, on its plan's video (whatever its pending's `of` says).
    const plan = isPart(read.record) ? linksOf(p.root).find(read.record.partOf.id) : null;
    const names = [...new Set([p.name, ...(p.of && typeof p.of.name === "string" ? [p.of.name] : []), ...(plan ? [basename(plan.folder)] : [])])];
    if (names.some((n) => runningRun(home, n, alive, workCopyLockOf(home, n)))) return putOff();
    mkdirSync(episodeWork(home, p.name), { recursive: true });
    const took = takeEpisodeLock(lockOf(home, p.name), ORIGINALS_COMMAND, alive);
    if (!took.taken) return putOff();
    let deleted = false;
    try {
      // 9. Under the lock, with a fresh look at the record: the Mac's copy is deleted if it is still the one that was copied.
      const latest = readEpisode(p.folder);
      if (unreadable(latest)) return wait(recordLater);
      // The record in force still lists the copy at the move's bytes: if Dropbox lost the move's record meanwhile, nothing is taken off; the copy is owed again.
      const L = latest.record;
      if (purposed(L)) return deletedByHer();
      if (L.files[rel] !== e.bytes || !(typeof L.local === "object" && L.local !== null && typeof L.local.original === "object" && L.local.original !== null)) {
        writePending(home, { ...base(p), owed: true, lastCopy: clock() });
        log(`${shown}: the record no longer lists its copy in Original files, so it is listed again.`);
        return;
      }
      if (releaseHeld(p.root, L)) return archivedNow();
      if (!sameFile(e.from, p.macCopy)) return changed();
      // The poster of the video, made once from this copy while it is still here (posters.js; spec 5.10), under this lock. A wait or a failure is logged by the label, and
      // the release goes on: a poster is never worth keeping a recording for. It may take a while, so the copy is looked at again after it.
      posterBeforeRelease({ p, record: L, deps });
      if (!sameFile(e.from, p.macCopy)) return changed();
      try {
        rmSync(e.from, { force: true });
      } catch (err) {
        log(`${shown}: its recording could not be taken off this Mac (${code(err)}), so it stays there.`);
        keptHere(clock());
        putAway();
        return;
      }
      if (putAway()) log(`${shown}: Dropbox has its copy in Original files uploaded, so the recording is taken off this Mac.`);
      deleted = true;
    } finally {
      releaseEpisodeLock(lockOf(home, p.name), took.text);
    }
    if (!deleted) return;
    // Then Dropbox is asked to free the Mac's disk, with no lock held: its copy is a clone of the one just deleted, sharing its blocks. Never a problem, a notice or a retry.
    let made = null;
    let why = "no answer";
    try {
      made = (deps.onlineOnly || ((path, said) => makeOnlineOnly(path, { swift: (deps.tools && deps.tools.swift) || "", bin: deps.tools && deps.tools.bin, said })))(e.to, (m) => { if (m) why = String(m); });
    } catch (err) {
      // By its code, never its message, which may name the file.
      why = (err && typeof err.code === "string" && err.code) || "an error";
    }
    if (made === true) log(`${shown}: its recording in Original files is made online-only.`);
    else log(`${shown}: its recording in Original files could not be made online-only (${why}); it stays on this Mac's disk until Dropbox frees it.`);
  }
}

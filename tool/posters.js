// A video's poster (spec 2026-12-16-library-window-design 5.10; plan L3, Tasks 11 and 12): a small picture of it in its episode's folder in Dropbox, so that every
// Mac's library can show it without the video. The pure part (Task 11): where a poster is kept, the ffmpeg arguments that take its one frame, and the one rule
// that says whether a poster may be made and shown. The making (Task 12): the pending of the kind `poster`, owed when a video is answered as any kind but a session
// (edit.js answerKind) and at a run's start (owePostersMissing), made by the launch agent from the Mac's own copy of the video alone (makePosterNow), and checked
// 15 minutes on (checkPoster).
//   posterRel(record), posterPath(folder, record)   poster/<id>.jpg, named by the video's id and never by a file's name (which may be a client's)
//   posterArgs(video, out, seconds)                  the one frame, scaled to 288 wide, with none of the video's metadata
//   posterAllowed({ folder, record, links, home })   whether a poster may be made and shown: the library's own hold rule, and a little wider
//   posterGated({ folder, record, links })           whether the video is certainly gated: the only reason a poster already made is deleted (ruling F6)
//   arrivingFolders(root, { whole })                 the folders of Episodes with a record file not yet whole on this Mac, as linksOf's `skip`
//   owePoster, owePostersMissing, makePosterNow, checkPoster, dropPosterFiles, posterBeforeRelease
// A poster is made only while `posterAllowed` holds, which fails closed while a folder of Episodes is arriving; but one already made is deleted only when the video is
// certainly gated (`posterGated`), never while Studio is unsure: unsure is true for every answered video whenever any one folder is arriving. Nothing here is listed
// in a record. Every notice and log line names a video by its label (originals.js nameIn), never by its name or its file's, which may be a client's. Nothing makes
// BRIMM Video's folder or Episodes: `poster/` is made alone, under an episode's own folder that is there.
// It imports the leaves duplicates.js and library-gate.js, never library.js: library.js → app.js → unedited.js → filing.js → posters.js would be a cycle that
// runs library.js's top level early. finish.js, filing.js and originals.js are in that cycle with it, so a name taken from them is used only inside a function, and
// `checkPoster`, which filing.js' CHECKS names at its top level, is a function declaration (bound before any module of the cycle runs).
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { postOriginalsWaitIfDue } from "./access.js";
import { runningCommand } from "./detached.js";
import { cloneIn, isWhole, replaceIn } from "./dropbox.js";
import { readWordSync, wordCurrent } from "./dropbox-word.js";
import { deletedOnPurpose } from "./deleted-note.js";
import { RECORD_DIR, conflictedOf, isPart, readEpisode, recordCopies, recordNumbers } from "./episode.js";
import { LOCK_AGAIN_MS, WAIT_LOOK_FOR_MS, WAIT_LOOK_MS, logTo, readPendingAt, removePending, ruleOpts, writePending } from "./filing.js";
import { recordFilesIn, sessionHoldOf } from "./duplicates.js";
import { gated } from "./gate.js";
import { isLibraryGated, isSessionRecord } from "./library-gate.js";
import { linksOf, matchedSession } from "./finish.js";
import { nameIn, recordReadable } from "./originals.js";
import { episodeFilesFolder, episodesFolder, rootGone, runsFolder, workFolder } from "./settings.js";
import { ORIGINALS_FOLDER, POSTER_FOLDER, keptOnAMac } from "./where.js";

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
    video kept on a Mac, with a file and a picture, has one: a plan has no video, and a recording of sound alone has no frame. Nor one whose recording
    she deleted from Dropbox (plan L4c), which is asked of the Mac of `home` too (deleted-note.js deletedOnPurpose). */
export function posterAllowed({ folder, record, links, home }) {
  if (record === null || typeof record !== "object" || !record.video || !record.video.file) return false;
  if (!keptOnAMac(record) || deletedOnPurpose(home, record)) return false;
  if (record.answer && record.answer.came === "sound") return false;
  const hold = sessionHoldOf({ records: [record], newer: null, folder, linked: () => links });
  if (isLibraryGated(record, { held: hold.held || hold.unsure, part: isPart(record) })) return false;
  return noSessionSeen({ folder, record, links });
}

/** Whether nothing says that `record`, the video of the episode in `folder`, may be a session's beyond the library's own hold rule: its words matched none, and nothing it
    names is missing. Fails closed on what cannot be seen: a version whose earlier versions are not all here, and a match with an episode that is not here, may be a session's.
    The library's row asks it too (edit.js guidePass), so that a poster the gate would refuse is never shown. */
export function noSessionSeen({ folder, record, links }) {
  if (links.gapOf(record, folder)) return false;
  const match = record.answer && typeof record.answer === "object" ? record.answer.match : null;
  if (typeof match === "string" && match !== record.id && !links.find(match)) return false;
  return !matchedSession(links, record, { folder });
}

/** Whether the folder of an episode may hold something Studio cannot see: a record/ that cannot be listed or has no record file in it yet, a record file `whole` says is not
    whole on this Mac, a conflicted copy of a record that cannot be read, or a newest record that cannot be believed (originals.js recordReadable). A folder with no record/ at all is none: it is a stray folder, and says nothing. */
function setAside(folder, whole) {
  try {
    readdirSync(join(folder, RECORD_DIR));
  } catch (e) {
    return !["ENOENT", "ENOTDIR"].includes(e && e.code);
  }
  const files = recordFilesIn(folder);
  if (files.length === 0 || !files.every((file) => whole(file))) return true;
  // A conflicted copy that cannot be read (recordCopies drops it) may say the video is a session.
  if (recordCopies(folder).length < files.length - recordNumbers(folder).length) return true;
  return !recordReadable(folder, readEpisode(folder, { pastCopies: true }));
}

/** The names of the folders in Episodes of `root` that a pass over Episodes sets aside and reads nothing of (finish.js linksOf `skip`), since reading one would bring it down, or
    what it holds cannot be seen: those with a record file (duplicates.js recordFilesIn) that `whole` says is not whole on this Mac (edit.js arrivingIn), with a record/ that is empty
    or cannot be listed, or whose newest record cannot be read. Throws when Episodes cannot be listed: nothing may then be made or deleted. */
export function arrivingFolders(root, { whole }) {
  const episodes = episodesFolder(root);
  const names = readdirSync(episodes).filter((name) => !name.startsWith("."));
  return new Set(names.filter((name) => setAside(join(episodes, name), whole)));
}

/** Whether the record `read` of the episode in `folder` can be believed now: it is the record in force (originals.js recordReadable) and every record file of the folder is whole
    on this Mac (`whole`), so that no newer one is still coming. */
const believed = (folder, read, whole) => recordReadable(folder, read) && recordFilesIn(folder).every((file) => whole(file));

/** Whether the video of `record` is certainly gated, in the library's own words (library-gate.js isLibraryGated, with a hold that is certain: `held`, never `unsure`),
    or its words matched a session's (finish.js matchedSession). The only reason a poster already made is deleted: it is never deleted while a folder of Episodes is
    arriving, which makes every answered video unsure (ruling F6). `links` are as posterAllowed has them. */
export function posterGated({ folder, record, links }) {
  if (record === null || typeof record !== "object") return false;
  const hold = sessionHoldOf({ records: [record], newer: null, folder, linked: () => links });
  return isLibraryGated(record, { held: hold.held, part: isPart(record) }) || matchedSession(links, record, { folder });
}

// --- The making (plan L3, Task 12) ---

/** How long ffmpeg may take over a poster's one frame. */
export const POSTER_FFMPEG_MS = 60 * 1000;

const noop = () => {};
const code = (e) => (e && e.code) || "an error";
const pendingKey = (id) => `poster/${id}.json`;
/** What the path is, as a link is: never followed. null when it is not there. */
const lstatOf = (path) => {
  try {
    return lstatSync(path);
  } catch (e) {
    return null;
  }
};
/** Whether `folder` is a folder now. */
const isFolder = (folder) => {
  try {
    return Boolean(statSync(folder, { throwIfNoEntry: false })?.isDirectory());
  } catch (e) {
    return false;
  }
};
/** The label a pending, or a log line, names a video by when its pending holds none. */
const whoOf = (p) => p.label || `an episode (${String(p.id).slice(-6)})`;

/** The Mac's own copy of the video of `record`, in the episode's video/ folder in BRIMM Video Work, when it is a file and whole on this Mac (`whole`): the only place a
    poster is made from. Never Original files in Dropbox, which holds the recording only as a placeholder once it is online-only (where.js recordingAt's fall-back is not
    used). null when it is not there, or not whole. */
export function posterSource(home, name, record, whole = isWhole) {
  if (record === null || typeof record !== "object" || !record.video || typeof record.video.file !== "string" || !record.video.file) return null;
  const path = join(episodeFilesFolder(home, name), record.video.file);
  try {
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return null;
    return whole(path) ? path : null;
  } catch (e) {
    return null;
  }
}

/** The poster's pending for the video of `record`, owed: the pending of the kind `poster`, due at once, named by its label. */
const owedPoster = ({ root, machine, now }, { folder, name, record }) => ({ version: 1, kind: "poster", id: record.id, name, folder, root, machine, label: nameIn(record), owed: true, entries: [], work: null, lastCopy: now() });

/** Where the record of the episode in `folder` stands now, and what its poster may be: { record, allowed, gated }, with a fresh look at every other version
    (finish.js linksOf, the folders arriving set aside: arrivingFolders with `whole`, as edit.js recordsWhole has it). null when the record cannot be believed now
    (it cannot be read, a newer record is half-written or not whole here yet, or Episodes cannot be listed): nothing is then made, and nothing deleted. */
function askNow(root, folder, whole, home) {
  try {
    const read = readEpisode(folder);
    if (!believed(folder, read, whole)) return null;
    const links = linksOf(root, { skip: arrivingFolders(root, { whole }) });
    const record = read.record;
    return { record, allowed: posterAllowed({ folder, record, links, home }), gated: posterGated({ folder, record, links }) };
  } catch (e) {
    return null;
  }
}

/** What holds a poster back now: "gone" (BRIMM Video's folder is not there), "word" (Jason's Dropbox word is not current), or null. `deps` as checkPoster has them. */
function heldNow(root, deps) {
  const whole = deps.isWhole || isWhole;
  if ((deps.rootGone || rootGone)(root)) return "gone";
  let word;
  if (deps.word !== undefined) word = deps.word;
  else {
    try {
      word = readWordSync(root, { whole });
    } catch (e) {
      word = { fault: "unread" };
    }
  }
  return wordCurrent(word, (deps.clock || Date.now)()) ? null : "word";
}

/** Whether `work` is a poster's own work folder under the runs folder of `home` (named so that filing.js clearRuns' pattern matches it), the only kind removed. */
const isPosterWork = (home, work) => typeof work === "string" && resolve(dirname(work)) === resolve(runsFolder(home)) && /^poster-\d+-\d+$/.test(basename(work));
const removeWork = (home, work) => {
  if (isPosterWork(home, work)) rmSync(work, { recursive: true, force: true });
};

/** At the answer of a video as any kind but a session, owe its poster: a pending of the kind `poster` written as owed, due at once, when the video is kept on this Mac
    (`ctx.machine`), its poster may be made (posterAllowed, with the folders arriving set aside), and no poster or pending is there. A pending already there changes
    nothing. It asks no agent: its caller does. A write that throws is logged by the label; it never throws. `ctx` is { home, root, machine, now, isWhole? }.
    Gives { owed }. */
export function owePoster(ctx, { folder, name, record }) {
  try {
    if (!(keptOnAMac(record) && record.local.on === ctx.machine && record.video && typeof record.video.file === "string" && record.video.file)) return { owed: false };
    if (readPendingAt(ctx.home, pendingKey(record.id)) !== null || lstatOf(posterPath(folder, record))) return { owed: false };
    const links = linksOf(ctx.root, { skip: arrivingFolders(ctx.root, { whole: ctx.isWhole || isWhole }) });
    if (!posterAllowed({ folder, record, links, home: ctx.home })) return { owed: false };
    writePending(ctx.home, owedPoster(ctx, { folder, name, record }));
    return { owed: true };
  } catch (e) {
    logTo(ctx.home)(`${record && record.id ? nameIn(record) : "a video"}: its poster could not be noted to be made (${code(e)}). The launch agent notes it at its next run.`);
    return { owed: false };
  }
}

/** At a run's start, owe the poster of each video kept on this Mac (`episode.machine`) whose poster may be made (posterAllowed), whose own copy is whole here, that is not
    archived, and that has neither a poster nor a pending: what an answer missed (a writer that stopped, a Mac that was off), and every video answered before posters.
    It asks no agent: it is the agent. Gives { owed }, the ids written. `isWhole` is dropbox.js's unless a test gives another. */
export function owePostersMissing({ episode: { root, machine, home }, clock = Date.now, log = noop, isWhole: whole = isWhole }) {
  const owed = [];
  let names;
  try {
    names = readdirSync(workFolder(home));
  } catch (e) {
    return { owed };
  }
  let links = null;
  let aside = new Set();
  let waits = false;
  for (const name of names) {
    if (name.startsWith(".")) continue;
    try {
      if (!isFolder(episodeFilesFolder(home, name))) continue;
      const folder = join(episodesFolder(root), name);
      const read = readEpisode(folder);
      const record = read.record;
      if (!recordReadable(folder, read) || record.archived || !keptOnAMac(record) || record.local.on !== machine || !record.video || typeof record.video.file !== "string" || !record.video.file) continue;
      if (readPendingAt(home, pendingKey(record.id)) !== null || lstatOf(posterPath(folder, record))) continue;
      // What no look at Episodes can change is settled first: a video not answered or left alone, a session, a part, or a recording of sound alone is owed none, and
      // the walk over every record that posterAllowed needs is made only for a video that may have one.
      if (gated(record) || isSessionRecord(record) || isPart(record) || (record.answer && record.answer.came === "sound")) continue;
      if (!posterSource(home, name, record, whole)) continue;
      // Only for a video that may have a poster is a record file asked whether it is whole here: a record still arriving may be newer than the one read.
      if (!believed(folder, read, whole)) continue;
      if (links === null) {
        try {
          aside = arrivingFolders(root, { whole });
          links = linksOf(root, { skip: aside });
        } catch (e) {
          // Episodes cannot be listed: nothing is owed now, and the next run looks again.
          log(`Posters owed to Dropbox could not be looked for (${code(e)}). The launch agent looks again at its next run.`);
          return { owed };
        }
      }
      if (!posterAllowed({ folder, record, links, home })) {
        // One folder whose record cannot be seen refuses every video's poster, so it is said: once a run, by a count alone, since a folder's name may be a client's.
        if (aside.size > 0 && !waits) log(`Posters wait: the records of ${aside.size} ${aside.size === 1 ? "episode" : "episodes"} cannot be read whole on this Mac.`);
        waits = waits || aside.size > 0;
        continue;
      }
      writePending(home, owedPoster({ root, machine, now: clock }, { folder, name, record }));
      owed.push(record.id);
      log(`${nameIn(record)}: its poster is noted to be made.`);
    } catch (e) {
      log(`an episode's poster could not be noted to be made (${code(e)}). The launch agent notes it at its next run.`);
    }
  }
  return { owed };
}

/** Make the poster of the video of `record` now, and put it into its episode's folder in Dropbox: from the Mac's own copy alone (posterSource, whole here), never
    Original files. Gives { made }, the work folder that holds the picture, "wait" while BRIMM Video's folder is gone or Jason's word is not current (the caller says so:
    `deps.onWait(state)` is called with "gone" or "word" first, when given), or "no" when it cannot be made: no copy that is whole, no ffmpeg (`deps.tools.ffmpeg`), ffmpeg
    failing or taking over POSTER_FFMPEG_MS, the video no longer one that may have a poster, or Dropbox refusing it. ffmpeg is run by `deps.spawnSync` (node's unless a test gives
    one). The poster is asked for again (posterAllowed) after the picture is made and before it is put in Dropbox, and the gates again just before. The work folder is
    runsFolder/poster-<pid>-<time>, with `<id>.jpg` in it (filing.js clearRuns' pattern); it is kept for a caller that needs it, and removed here on "wait" and "no". A poster
    already in Dropbox is left alone. `p` is { root, folder, name }; `deps` are filing.js' check deps. Never throws. */
export function makePosterNow({ p, record, deps }) {
  const home = deps.episode.home;
  const clock = deps.clock || Date.now;
  const whole = deps.isWhole || isWhole;
  const log = deps.log || noop;
  try {
    if (!(keptOnAMac(record) && record.local.on === deps.episode.machine)) return "no";
    const source = posterSource(home, p.name, record, whole);
    if (!source || !deps.tools || typeof deps.tools.ffmpeg !== "string" || !deps.tools.ffmpeg) return "no";
    const waitFor = (state) => {
      if (deps.onWait) deps.onWait(state);
      return "wait";
    };
    let holds = heldNow(p.root, deps);
    if (holds) return waitFor(holds);
    const shown = nameIn(record);
    // The run's own work folder, one for each poster: a second made in the same millisecond takes the next, so that no check takes away another's picture.
    let stamp = clock();
    while (existsSync(join(runsFolder(home), `poster-${process.pid}-${stamp}`))) stamp += 1;
    const work = join(runsFolder(home), `poster-${process.pid}-${stamp}`);
    const out = join(work, `${record.id}.jpg`);
    const fail = (why) => {
      removeWork(home, work);
      if (why) log(`${shown}: its poster could not be made (${why}).`);
      return "no";
    };
    try {
      mkdirSync(work, { recursive: true });
      const ran = (deps.spawnSync || spawnSync)(deps.tools.ffmpeg, posterArgs(source, out, record.video.seconds), { timeout: POSTER_FFMPEG_MS, stdio: "ignore" });
      if (!ran || ran.error || ran.status !== 0 || !statSync(out, { throwIfNoEntry: false })?.size) return fail("ffmpeg did not make a picture");
      // Asked again with the picture made, before anything goes into Dropbox: a mark of a session may have come while ffmpeg ran.
      const again = askNow(p.root, p.folder, whole, home);
      if (!again || !again.allowed) return fail("");
      holds = heldNow(p.root, deps);
      if (holds) {
        removeWork(home, work);
        return waitFor(holds);
      }
      if (!isFolder(p.folder)) return fail("");
      const to = posterPath(p.folder, record);
      if (!lstatOf(to)) {
        // `poster/` is made alone, under an episode's own folder that is there; a file already there is left alone.
        try {
          mkdirSync(join(p.folder, POSTER_FOLDER));
        } catch (e) {
          if (e.code !== "EEXIST") throw e;
        }
        // Dropbox's own lines name the file and its folder: they are not logged.
        cloneIn(out, to, ruleOpts({ ...deps, log: noop }));
      }
      return { made: work };
    } catch (e) {
      return fail(code(e));
    }
  } catch (e) {
    return "no";
  }
}

/** Whether `name`, in poster/, is a conflicted copy Dropbox kept of a poster: its name without Dropbox's bracketed words (episode.js conflictedOf, which says "(Case Conflict)" too)
    is a poster's own, <id>.jpg, and is not the name itself. With `id`, of that video's poster alone. */
const POSTER_NAME = /^e-\d{8}-[0-9a-f]{6}\.jpg$/;
const isPosterCopy = (name, id) => {
  const own = conflictedOf(name);
  return own !== name && (id ? own === `${id}.jpg` : POSTER_NAME.test(own));
};
/** The poster/ folder of the episode's folder `folder`, when it is a real folder (never a link, which is followed to nothing of Studio's); else null. */
const posterDirOf = (folder) => {
  const dir = join(folder, POSTER_FOLDER);
  const found = lstatOf(dir);
  return found && found.isDirectory() && !found.isSymbolicLink() ? dir : null;
};
/** A plain file at `path`: never a link or a folder. */
const plainFileAt = (path) => {
  const found = lstatOf(path);
  return Boolean(found) && found.isFile() && !found.isSymbolicLink();
};

/** Take away each conflicted copy Dropbox kept of a poster (isPosterCopy), in the real `poster/` folder of the episode's folder `folder` (plain files only, never a link or a
    folder, and no other file whatever its name), whatever the video is. Logged without a name: a copy's own name is the video's id and a Mac's. Gives how many went; never throws. */
function dropConflictedPosters(folder, log) {
  let dropped = 0;
  try {
    const dir = posterDirOf(folder);
    if (dir) {
      for (const name of readdirSync(dir)) {
        if (!isPosterCopy(name) || !plainFileAt(join(dir, name))) continue;
        try {
          rmSync(join(dir, name), { force: true });
          dropped += 1;
        } catch (e) {
          log(`a conflicted copy of a poster could not be taken away (${code(e)}).`);
        }
      }
    }
  } catch (e) {
    // No poster/ folder, or it cannot be read: nothing to take away from it.
  }
  if (dropped) log(`${dropped === 1 ? "A conflicted copy" : `${dropped} conflicted copies`} of a poster taken away from Dropbox.`);
  return dropped;
}

/** Take away what Studio made of the poster of the video of `record` in the episode's folder `folder` (spec 5.10, question 11): `poster/<id>.jpg` when it is a plain
    file (never a link), each conflicted copy Dropbox kept of that poster (isPosterCopy) in a real `poster/` folder, and this Mac's pending of it with its work folder. Never the `poster/` folder itself
    (another Mac's poster check may be making it: ruling F7), and nothing else in Dropbox. `home` is this Mac's. It logs by the label alone, with `why` it
    was taken, and never throws. */
export function dropPosterFiles(folder, record, { home, log = noop, why = "the video is held as a session" }) {
  let dropped = 0;
  try {
    const shown = nameIn(record);
    const dir = posterDirOf(folder);
    const poster = posterPath(folder, record);
    // Each removal has its own try: a poster that cannot be taken away does not keep its pending, its work folder or its conflicted copies.
    if (dir && plainFileAt(poster)) {
      try {
        rmSync(poster, { force: true });
        dropped += 1;
      } catch (e) {
        log(`${shown}: its poster could not be taken away (${code(e)}).`);
      }
    }
    let names = [];
    try {
      names = dir ? readdirSync(dir) : [];
    } catch (e) {
      // The poster/ folder cannot be read: nothing to take away from it.
    }
    for (const name of names) {
      if (!isPosterCopy(name, record.id) || !plainFileAt(join(dir, name))) continue;
      try {
        rmSync(join(dir, name), { force: true });
        dropped += 1;
      } catch (e) {
        log(`${shown}: a conflicted copy of its poster could not be taken away (${code(e)}).`);
      }
    }
    const pending = readPendingAt(home, pendingKey(record.id));
    if (pending !== null) {
      removeWork(home, pending.work);
      removePending(home, pending);
    }
    if (dropped) log(`${shown}: its poster is taken away from Dropbox: ${why}.`);
  } catch (e) {
    try {
      log(`${record && record.id ? nameIn(record) : "a video"}: its poster could not be taken away (${code(e)}).`);
    } catch (ignored) {
      // A log that fails costs nothing but itself.
    }
  }
  return dropped;
}

/** At the mark of a video as a session (edit.js answerKind), take away the posters of the video of `record` in `folder`, of each of its other versions (`links.besideOf`) and
    of each video whose words matched any of them (`links.matchedBy`): dropPosterFiles for each. `ctx` is { home, log }; `links` are finish.js linksOf of Episodes. Never throws.
    Gives the number of posters taken away. */
export function dropPosters(ctx, links, { folder, record }) {
  let dropped = 0;
  try {
    const beside = links.besideOf(record, folder);
    const seen = new Set();
    for (const one of [{ folder, record }, ...beside, ...[record, ...beside.map((o) => o.record)].flatMap((r) => links.matchedBy(r.id))]) {
      if (!one.record || seen.has(one.record.id)) continue;
      seen.add(one.record.id);
      dropped += dropPosterFiles(one.folder, one.record, { home: ctx.home, log: ctx.log });
    }
  } catch (e) {
    try {
      ctx.log(`${record && record.id ? nameIn(record) : "a video"}: the posters of its versions could not be looked for (${code(e)}). The next run takes away what is left.`);
    } catch (ignored) {
      // A log that fails costs nothing but itself.
    }
  }
  return dropped;
}

/** Whether she deleted the recording of `record`, the episode in `folder`, from Dropbox, and nothing is in Original files under its name, for certain. */
function recordingDeleted(home, folder, record) {
  if (!record.video || typeof record.video.file !== "string" || !record.video.file || !deletedOnPurpose(home, record)) return false;
  try {
    lstatSync(join(folder, ORIGINALS_FOLDER, record.video.file));
    return false;
  } catch (e) {
    return e.code === "ENOENT";
  }
}

/** At the start of every Mac's run: the catch-all for a session mark that dropPosters missed (a Mac that was off, a write that stopped, a mark made by another
    path). For each folder of Episodes with a `poster/`, whose record files are all whole on this Mac (`isWhole`; a folder still arriving is skipped and looked at next run,
    its poster already hidden by the library's gate), its poster is taken away when the video is certainly gated (posterGated, ruling F6: never while unsure), and every
    conflicted copy in `poster/` is taken away whatever the video is, so that writeEpisode's CONFLICTED never holds for longer than one run. The poster a stopped
    delete from Dropbox left (plan L4c) goes too, once nothing is in Original files under the recording's name; while something is, or that cannot be told, it
    stays. It removes nothing but poster files (dropPosterFiles). `episode` is { root, home }. Gives { dropped }: the files taken away. Never throws. */
export function sweepPosters({ episode: { root, home }, log = noop, isWhole: whole = isWhole, rootGone: gone = rootGone }) {
  let dropped = 0;
  try {
    // Quiet while there is nothing to look at: BRIMM Video's folder or Episodes is not there (a Mac with Dropbox signed out says so elsewhere).
    if (gone(root)) return { dropped };
    const episodes = episodesFolder(root);
    let listed;
    try {
      listed = readdirSync(episodes);
    } catch (e) {
      if (["ENOENT", "ENOTDIR"].includes(e && e.code)) return { dropped };
      throw e;
    }
    // Nothing is read, and nothing asked of Dropbox, unless some folder has a poster/ at all.
    const withPosters = listed.filter((n) => !n.startsWith(".") && posterDirOf(join(episodes, n)));
    if (withPosters.length === 0) return { dropped };
    const arriving = arrivingFolders(root, { whole });
    const links = linksOf(root, { skip: arriving });
    for (const name of withPosters) {
      if (arriving.has(name)) continue;
      try {
        const folder = join(episodes, name);
        // The conflicted copies go first: while one is there the episode's record cannot be read at all (episode.js CONFLICTED).
        dropped += dropConflictedPosters(folder, log);
        const read = readEpisode(folder);
        // Deleted only on a record that can be believed: a newest record half-written or not whole here, which readEpisode passes over for an older one, deletes nothing.
        if (!believed(folder, read, whole)) continue;
        if (posterGated({ folder, record: read.record, links })) dropped += dropPosterFiles(folder, read.record, { home, log });
        else if (recordingDeleted(home, folder, read.record)) dropped += dropPosterFiles(folder, read.record, { home, log, why: "its recording was deleted from Dropbox" });
      } catch (e) {
        log(`an episode's poster could not be looked at (${code(e)}). The next run looks at it again.`);
      }
    }
  } catch (e) {
    log(`Posters in Dropbox could not be looked at (${code(e)}).`);
  }
  return { dropped };
}

/** Make the check of a `poster` pending, under the episode's own lock (as originals.js takes it), with the pending read again; synchronous; writes or removes its own
    pending. A throw that is not caught here is filing.js finishDue's.
    Before anything else BRIMM Video's folder is asked for (settings.js rootGone): while it is gone, the check waits and makes no folder, saying so once (access.js
    postOriginalsWaitIfDue, as originals.js does). Then:
    - owed: the record is read; when its poster may not be made (posterAllowed) the pending is put away. Otherwise the poster is made (makePosterNow); on a picture, the
      poster is asked for once more with a fresh look (a session's mark may have come while ffmpeg ran), and when the video is certainly gated (posterGated) its files go
      (dropPosterFiles). Otherwise the pending is written as made: `owed: false`, its work folder (which keeps clearRuns from taking it) and the entry, due 15 minutes on.
      A wait for the word or for Dropbox is said once and the poster stays owed; a picture that could not be made puts the pending away, to be owed again at the next run.
    - not owed: a video certainly gated has its poster taken away (dropPosterFiles); one that may not have a poster, though unsure, is left as it is and the pending put
      away; otherwise a poster that is not there is put back (cloneIn) and a short one replaced (replaceIn), and the pending is put away, with its work folder.
    `deps` are filing.js' check deps, as originals.js checkOriginal has them, with `spawnSync` and `word` when a test gives them. */
export function checkPoster(p, deps) {
  const home = deps.episode.home;
  const clock = deps.clock;
  const alive = deps.alive;
  const log = deps.log || noop;
  const once = deps.once || log;
  const notify = deps.notify || noop;
  const whole = deps.isWhole || isWhole;
  const gone = deps.rootGone || rootGone;
  const who = whoOf(p);
  let shown = who;
  const base = ({ problem: _problem, nextLook: _nextLook, lookUntil: _lookUntil, ...rest }) => rest;
  const putAway = () => {
    try {
      removePending(home, p);
    } catch (e) {
      once(`${shown}: its poster's check is made, but it could not be put away (${code(e)}). The next run looks at it again.`);
      return false;
    }
    removeWork(home, p.work);
    return true;
  };
  const later = (line) => {
    writePending(home, { ...p, nextLook: clock() + WAIT_LOOK_MS, lookUntil: Number.isFinite(p.lookUntil) ? p.lookUntil : clock() + WAIT_LOOK_FOR_MS });
    once(line);
  };
  /** The poster waits on this Mac, as originals.js' upload does: "gone" is looked at again in the run for an hour; "word" is only Jason's to change, so the run looks at it
      no more (each run's start looks once). The notice is posted once while `state` lasts. */
  const waitFor = (state) => {
    if (state === "gone") {
      writePending(home, { ...p, nextLook: clock() + WAIT_LOOK_MS, lookUntil: Number.isFinite(p.lookUntil) ? p.lookUntil : clock() + WAIT_LOOK_FOR_MS });
      once(`${shown}: its poster waits for now: BRIMM Video's folder in Dropbox can't be found. It is looked at again later.`);
    } else {
      const { nextLook: _nextLook, ...rest } = p;
      writePending(home, { ...rest, lookUntil: clock() });
      once(`${shown}: its poster waits for now: Jason's check of Dropbox is not current. It is looked at again at the next run.`);
    }
    postOriginalsWaitIfDue(state, { notify, clock, home });
  };
  const recordLater = `${who}: its poster waits: the episode's record cannot be read now. It is looked at again later.`;
  if (gone(p.root)) return waitFor("gone");
  if (!isFolder(p.folder)) {
    if (putAway()) log(`${who}: its poster is no longer owed: its folder in Episodes is not there.`);
    return;
  }
  // No lock of the episode is taken: the check writes no record, a reading or a mark of a session must not be refused for ffmpeg's minute, and finishDue holds the late check's
  // own lock. Only a run at work on the episode is looked for, and the check put off if one is.
  if (runningCommand(home, p.name, alive)) {
    writePending(home, { ...p, nextLook: clock() + LOCK_AGAIN_MS });
    once(`${who}: its poster waits for the run at work on it to end.`);
    return;
  }
  const asked = askNow(p.root, p.folder, whole, home);
  if (!asked) return later(recordLater);
  shown = nameIn(asked.record);
  if (p.owed === true) make(asked);
  else late(asked);

  function make(asked) {
    const { record } = asked;
    if (!asked.allowed || !keptOnAMac(record) || record.local.on !== deps.episode.machine) {
      putAway();
      return;
    }
    const made = makePosterNow({ p, record, deps: { ...deps, onWait: waitFor } });
    if (made === "wait") return;
    if (made === "no") {
      // Said only while the video may still have a poster: one that became a session meanwhile is owed none again.
      if (putAway()) {
        const still = askNow(p.root, p.folder, whole, home);
        if (still && still.allowed) once(`${shown}: its poster could not be made now, so none is kept. It is owed again at the next run.`);
      }
      return;
    }
    // The poster is in Dropbox. A session's mark may have come while it was made (spec 5.10): asked again with a fresh look, and deleted when the video is certainly gated.
    const after = askNow(p.root, p.folder, whole, home);
    if (after && after.gated) {
      dropPosterFiles(p.folder, record, { home, log });
      removeWork(home, made.made);
      return;
    }
    const from = join(made.made, `${record.id}.jpg`);
    const to = posterPath(p.folder, record);
    let bytes;
    try {
      bytes = statSync(from).size;
    } catch (e) {
      removeWork(home, made.made);
      putAway();
      return;
    }
    writePending(home, { ...base(p), owed: false, work: made.made, entries: [{ from, to, bytes }], lastCopy: clock() });
    postOriginalsWaitIfDue(null, { notify, clock, home });
    log(`${shown}: its poster is put into Dropbox. It is looked at again in 15 minutes.`);
  }

  function late(asked) {
    const e = p.entries[0];
    if (asked.gated) {
      dropPosterFiles(p.folder, asked.record, { home, log });
      return;
    }
    // Not certainly gated, but a poster may not be made now (a folder arriving, a video no longer kept here): nothing is deleted, put back or replaced.
    if (!asked.allowed || !e) {
      putAway();
      return;
    }
    const found = lstatOf(e.to);
    // Whole, or something that is not a plain file (a link, a folder), which is not Studio's to replace.
    if (found && (!found.isFile() || found.size === e.bytes)) {
      putAway();
      return;
    }
    if (!existsSync(e.from)) {
      if (putAway()) log(`${shown}: its poster is not whole in Dropbox, and its picture is gone from this Mac, so it is made again at the next run.`);
      return;
    }
    const holds = heldNow(p.root, deps);
    if (holds) return waitFor(holds);
    if (!isFolder(p.folder)) {
      later(`${who}: its poster waits: its folder in Episodes cannot be read now. It is looked at again later.`);
      return;
    }
    const opts = ruleOpts({ ...deps, log: noop });
    try {
      try {
        mkdirSync(join(p.folder, POSTER_FOLDER));
      } catch (err) {
        if (err.code !== "EEXIST") throw err;
      }
      if (found) replaceIn(e.from, e.to, opts);
      else cloneIn(e.from, e.to, opts);
    } catch (err) {
      if (putAway()) log(`${shown}: its poster could not be put back in Dropbox (${code(err)}). It is made again at the next run.`);
      return;
    }
    postOriginalsWaitIfDue(null, { notify, clock, home });
    log(`${shown}: its poster was not whole in Dropbox (${found ? `it is ${found.size} bytes there, not ${e.bytes}` : "it is not there"}), so it is put back.`);
    putAway();
  }
}

/** Just before the release deletes the Mac's copy of a recording (originals.js checkOriginal), and under the episode's lock it holds: make the poster of the video of
    `record` once, when its poster may be made (posterAllowed) and none is in Dropbox, from the copy about to go. No pending is kept: a wait for the word or for Dropbox, or a
    failure, is logged by the label, and the release goes on, since a poster is never worth keeping a recording for. The poster is asked for again after it is put in, and
    deleted when the video is then certainly gated. Its work folder is removed. `p` is { root, folder, name }; `deps` as checkOriginal has them (`tools.ffmpeg`, `spawnSync`).
    Gives "made", "wait", "no" or "skipped"; never throws. */
export function posterBeforeRelease({ p, record, deps }) {
  const home = deps.episode.home;
  const log = deps.log || noop;
  try {
    if (!record || !record.video || !keptOnAMac(record) || lstatOf(posterPath(p.folder, record))) return "skipped";
    const asked = askNow(p.root, p.folder, deps.isWhole || isWhole, home);
    if (!asked || !asked.allowed) return "skipped";
    const made = makePosterNow({ p, record: asked.record, deps: { ...deps, onWait: undefined } });
    if (made === "wait") {
      log(`${nameIn(record)}: its poster waits for Jason's check of Dropbox or for BRIMM Video's folder, and is not made before its recording leaves this Mac.`);
      return "wait";
    }
    if (made === "no") return "no";
    // Kept as a poster's check keeps one made in a run, so that its late check puts the picture back if Dropbox undoes it: the Mac's copy of the recording is about to go, and the
    // picture is then the only thing left to make it again from.
    const from = join(made.made, `${record.id}.jpg`);
    const to = posterPath(p.folder, record);
    let bytes = null;
    try {
      bytes = statSync(from).size;
    } catch (e) {
      removeWork(home, made.made);
    }
    if (bytes !== null) writePending(home, { ...owedPoster({ root: p.root, machine: deps.episode.machine, now: deps.clock || Date.now }, { folder: p.folder, name: p.name, record }), owed: false, work: made.made, entries: [{ from, to, bytes }] });
    const after = askNow(p.root, p.folder, deps.isWhole || isWhole, home);
    if (after && after.gated) dropPosterFiles(p.folder, record, { home, log });
    return "made";
  } catch (e) {
    return "no";
  }
}

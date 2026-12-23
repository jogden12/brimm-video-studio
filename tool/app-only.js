// What the scripts only the app runs share (spec 2026-12-16-library-window-design 5.11; plan 2026-12-22-library-window-l4b, Task 2): cloud.js and
// copyout.js and trash.js, which the library window starts as it starts add.js. Here are the entry point they share and how it is kept
// from her chat (appMain), the one video a request names (videoOf), when that video may be used (mayUse), whether a check of it is still owed on this
// Mac (pendingState), and every line they can say (FILES_WORDS).
//
// Only the app runs them, held twice over, as add.js is. Her chat's allow rule and its guard let edit.js through alone (studio.js, open-lock.js), and
// edit.js imports neither this file nor any of them. And appMain asks first of all whether it runs under Claude, and runs nothing where it cannot
// tell: a command that names neither edit.js nor the checkout's tool folder is one the open lock's sandbox runs, and there this is what refuses.
//
// Nothing here writes a file. What a script says is a line of FILES_WORDS or busy.js's own of an update, and the only thing of a video in it is the
// library's name for it (library.js nameOf): never a path, a file's name or an error's own words.
import { readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { ADD_WORDS } from "./add.js";
import { updatingWhy } from "./busy.js";
import { chainUp, processTable, readProcesses } from "./chain.js";
import { contextFor, episodeAt, unsureNow } from "./edit.js";
import { isPart, isPlannedRecord, kindOf, recordNumbers, undone } from "./episode.js";
import { PENDING_KINDS } from "./filing.js";
import { linksOf } from "./finish.js";
import { gated as gateHolds } from "./gate.js";
import { homeRefusal, studioHome } from "./home.js";
import { isLibraryGated, nameOf } from "./library.js";
import { atWorkWords, recordReadable } from "./originals.js";
import { arrivingFolders } from "./posters.js";
import { pendingFolder, rootGone } from "./settings.js";
import { jsonLine, readerOf } from "./setup/protocol.js";
import { underClaude } from "./under-claude.js";
import { keptOnAMac } from "./where.js";

/** Every line the scripts can say, by the verb that says it and the code it is said with; a line any of them can say stands by its code alone. One with
    a name, a part or a file's ending in it is a function: `name` is the library's name for the video (videoOf), and `part` how much is done (add.js
    partWords). */
export const FILES_WORDS = Object.freeze({
  // Download: cloud.js down.
  down: Object.freeze({
    // The line Add says while it brings a file down, from there, so that it lives in one place.
    bringing: ADD_WORDS.bringing,
    done: (name) => `${name} is on this Mac now.`,
    here: (name) => `${name} is on this Mac already.`,
    room: (name) => `There isn't room on this Mac to bring ${name} down.`,
    failed: (name) => `Couldn't bring ${name} from Dropbox. Try again in a moment.`,
    stopped: (name) => `Stopped. ${name} is still in Dropbox.`
  }),
  // Keep in the cloud only: cloud.js online.
  online: Object.freeze({
    done: (name) => `${name} is kept in the cloud only now.`,
    cloud: (name) => `${name} is in the cloud only already.`,
    "not-uploaded": (name) => `Dropbox hasn't said ${name} is uploaded yet, so it stays on this Mac.`,
    "not-done": (name) => `Studio hasn't finished with the original of ${name}, so it stays on this Mac.`,
    failed: (name) => `Couldn't make ${name} cloud only. It is still on this Mac.`
  }),
  // Copy to…: copyout.js copy. The four codes of a folder that is not copied into are "dropbox", "cant-tell", "studio" and "drop".
  copy: Object.freeze({
    copying: (name, part) => `Copying ${name} · ${part}`,
    done: (name) => `Copied ${name}.`,
    /** The copy's file name: `name` already safe for one (names.js fileSafe), `ending` the source's own, its dot with it, and `n` from 2 when the
        names before it are taken. */
    fileName: (name, { original = false, n = 1, ending = "" } = {}) => `${name}${original ? ", original" : ""}${n > 1 ? ` ${n}` : ""}${ending}`,
    dropbox: "Choose a folder outside Dropbox. Nothing was copied.",
    "cant-tell": "Studio can't tell whether that folder is in Dropbox, so nothing was copied. Choose another.",
    studio: "That folder is one of Studio's own. Choose another. Nothing was copied.",
    drop: "Couldn't write to that folder. Nothing was copied.",
    room: (name) => `There isn't room there for ${name}. Nothing was copied.`,
    failed: (name) => `Couldn't copy ${name}. Nothing was left behind.`,
    stopped: "Stopped. Nothing was left behind."
  }),
  // Move to Trash…: trash.js look and take. `size` is a size as the library writes one (kinds.js sizeText).
  trash: Object.freeze({
    title: (name) => `Move ${name} to the Trash?`,
    button: "Move to Trash",
    these: "These go to the Trash:",
    copy: (size) => `The copy for HyperFrames, ${size}`,
    recording: (size) => `The recording, ${size}. Its original stays in Dropbox.`,
    /** `recording` and the three `stays`, when she deleted the recording from Dropbox and no original is seen there: none is claimed (plan L4c). */
    "recording-gone": (size) => `The recording, ${size}.`,
    rough: (size) => `The rough cut, ${size}`,
    words: (size) => `Claude's working files, ${size}`,
    stays: "The record and the original in Dropbox stay.",
    "stays-final": "The record, the final video and the original in Dropbox stay.",
    "stays-handoff": "The record, the hand-off and the original in Dropbox stay.",
    "stays-gone": "The record stays.",
    "stays-final-gone": "The record and the final video stay.",
    "stays-handoff-gone": "The record and the hand-off stay.",
    projects: "Its HyperFrames projects stay too.",
    "reel-kit": "Its Reel Kit edits stay too.",
    captions: "Its captions and Claude's notes stay on this Mac.",
    warning: "To edit it again, you would need these files back from the Trash.",
    /** Beside it, when she deleted the recording from Dropbox and this Mac's copy is the last of it (plan L4c). */
    "last-copy": "This is the last copy of the recording.",
    done: (name, size) => `${name}: ${size} moved to the Trash. Empty the Trash to get the room back.`,
    nothing: (name) => `There is nothing of ${name} to move to the Trash on this Mac.`,
    "only-copy": (name) => `The only copy of the recording of ${name} may be on this Mac, so nothing was moved.`,
    open: "Quit HyperFrames first, then try again. Nothing was moved.",
    "cant-tell": "Studio can't tell whether HyperFrames is open. Quit it if it is, then try again. Nothing was moved.",
    changed: (name) => `The files of ${name} changed while you were looking. Nothing was moved. Try again.`,
    refused: (name) => `The Trash wouldn't take the files of ${name}. They are where they were.`,
    partial: (name) => `Something went wrong with the files of ${name}. Ask Jason.`,
    /** The folder the files go into, in the Trash: `n` from 2 when the names before it are taken. */
    folder: (name, n = 1) => `${name}, from BRIMM Video Studio${n === 1 ? "" : ` ${n}`}`
  }),
  // Delete from Dropbox…: dropdelete.js look and take. `size` as above. The first sentences of the dialog stand by the codes of what they say.
  dropdelete: Object.freeze({
    title: (name) => `Delete the recording of ${name} from Dropbox?`,
    button: "Delete",
    first: (size) => `This deletes the recording (${size}) from Dropbox.`,
    gone: (size) => `The recording (${size}) is already gone from Dropbox. Delete keeps Studio from putting it back.`,
    here: "A copy stays on this Mac.",
    none: "No other copy is left.",
    "cant-tell": "Studio can't tell whether another copy is left.",
    history: "An older copy stays in Dropbox, in this video's history. Ask Jason about that one.",
    rest: "Other files of this video stay in Dropbox. Ask Jason about those.",
    "to-post": "This recording is the video you post. With no copy left, there is nothing to post.",
    last: "Dropbox keeps deleted files for a while; after that it is gone.",
    deleted: (name) => `The recording of ${name} is deleted from Dropbox.`,
    uploading: (name) => `Studio hasn't finished putting the recording of ${name} into Dropbox. Try again later. If it still says this tomorrow, ask Jason.`,
    "not-uploaded": (name) => `Dropbox hasn't said the recording of ${name} is uploaded, so nothing was deleted. Check that Dropbox is running, then try again.`,
    changed: (name) => `The recording of ${name} changed while you were looking. Nothing was deleted. Try again.`,
    failed: (name) => `Couldn't delete the recording of ${name}. It is still in Dropbox.`,
    partial: (name) => `The recording of ${name} couldn't be deleted and is still in Dropbox. Try again. If it says this again, ask Jason.`,
    /** For `failed` and `partial` of a file that was already gone at the look, which may not be said to be still in Dropbox: the window's own line. */
    unfinished: "That didn't finish. Ask Jason.",
    nothing: (name) => `No recording of ${name} is in Dropbox.`
  }),
  "at-work": atWorkWords,
  missing: (name) => `That file of ${name} isn't where Studio left it. Ask Jason.`,
  /** With no name, of a video that is not found or whose record cannot be believed: videoOf gives it none. */
  "not-now": (name) => `That can't be done with ${name || "this video"} now. Look again at the list.`
});

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// --- appMain: the entry point ---

/** Whether a script may not run: it runs under Claude, by the one rule add.js asks too (under-claude.js), or that cannot be told. The process table is
    read once, here, its chain up from this process given to `saw`, and the table given to that rule, which lets a command through when the table cannot be read; here that refuses. In the open lock's sandbox
    `ps` cannot be run, and a command can take CLAUDECODE out of its own environment. A table in which this process's chain does not lead up to launchd
    tells no more: a claude above the gap would not be seen. */
function claudeOrUntold(env, deps, saw = () => {}) {
  let told = true;
  const ps = () => {
    const table = (deps.ps || readProcesses)();
    const chain = typeof table === "string" ? chainUp(processTable(table), deps.pid !== undefined ? deps.pid : process.pid) : [];
    told = chain.at(-1)?.pid === 1;
    saw(chain);
    return table;
  };
  try {
    return underClaude(env, { ...deps, ps }) || !told;
  } catch (e) {
    return true;
  }
}

/** A stop, as add.js's (stopperOf there): { stopping, set(), on(fn) }. `set()` makes `stopping` true and calls, once, each `fn` given to `on`; `on(fn)`
    calls `fn` at once when the stop has come, and gives back what takes `fn` off. An `fn` that throws keeps no other from being called. */
function stopperOf() {
  const waiting = new Set();
  const call = (fn) => {
    try {
      fn();
    } catch (e) {
      // What it meant to stop is its own to say.
    }
  };
  const stop = {
    stopping: false,
    set() {
      if (stop.stopping) return;
      stop.stopping = true;
      for (const fn of [...waiting]) call(fn);
      waiting.clear();
    },
    on(fn) {
      if (stop.stopping) {
        call(fn);
        return () => {};
      }
      waiting.add(fn);
      return () => waiting.delete(fn);
    }
  };
  return stop;
}

/** The entry point of a script only the app runs, `argv` its one word, the verb's name. Resolves to the exit code, and throws nothing:
    - 2, with nothing said and stdin not read, under Claude or where that cannot be told (claudeOrUntold), for a BRIMM_VIDEO_HOME or a home that is not
      a whole path, and for a verb it does not have;
    - 0 once a last line is said: {"files":1,"event":"done","ok","code","words"} with the verb's answer, or for a verb marked `one: true` its one line,
      {"files":1, …its own answer};
    - 1, with no last line, on a fault: a verb that throws or answers with something else, a line that is no request, this Mac's settings that
      cannot be read. Nothing is said of it, on stdout or stderr, since it may name a file or a person: an end with no last line tells the window.
    `verbs` holds each verb by its name, `async ({ ctx, request, tell, stop, deps }) => ({ ok, code, words })`: `ctx` is edit.js contextFor's, whose
    `say` says nothing; `request` the one line read from `stdin`; `tell({ done, total, words })` says a step,
    {"files":1,"event":"progress","done","total","words"}, never after the last line and never for a verb marked `one`; `stop` is the stop (stopperOf).
    A line {"cancel":true}, the end of stdin or an error on it, SIGTERM and SIGINT each set it, and what the script then says is the verb's. One that
    comes before any request ends the script with the code "stopped", and an update under way with "updating" and busy.js's own line, neither starting
    the verb; a verb marked `one` is answered for with {"files":1,"error":{"code","words"}}.
    `refuses({ chain, env, home })`, when a script gives it, is asked after all of those and before stdin is read: true, or a throw, ends it 2 with nothing
    said, so that a script may refuse more than every script does (dropdelete.js). `chain` is this process's, from itself up to launchd.
    `home` is Studio's home (home.js studioHome of `env` when not given); `deps` are a test's stand-ins: `ps`, `pid` and `signals` here, contextFor's,
    and the verb's own. A script ends as add.js does: isMain, the code to process.exitCode, and stdin destroyed. */
export async function appMain(argv, { verbs, refuses, home, env = process.env, stdin = process.stdin, stdout = process.stdout, deps = {} } = {}) {
  // Set before anything is awaited, as add.js sets its own: a SIGTERM that comes later is a stop, not the end of the process.
  const stop = stopperOf();
  const signals = deps.signals || process;
  const onSignal = () => stop.set();
  signals.on("SIGTERM", onSignal);
  signals.on("SIGINT", onSignal);
  // Left on once it ends: a pipe's EPIPE comes after the write that met it, which may be the last.
  if (typeof stdout.on === "function") stdout.on("error", () => {});
  try {
    let chain = [];
    if (claudeOrUntold(env, deps, (seen) => (chain = seen))) return 2;
    if (home === undefined && homeRefusal(env)) return 2;
    const at = home === undefined ? studioHome(env) : home;
    if (typeof at !== "string" || !isAbsolute(at)) return 2;
    if (refuses) {
      let refused = true;
      try {
        refused = refuses({ chain, env, home: at });
      } catch (e) {
        // One that cannot be asked refuses.
      }
      if (refused !== false) return 2;
    }
    const verb = argv.length === 1 && Object.hasOwn(verbs, argv[0]) ? verbs[argv[0]] : null;
    if (!verb) return 2;
    return await runVerb(verb, { home: at, env, stdin, stdout, deps, stop });
  } catch (e) {
    return 1;
  } finally {
    signals.off("SIGTERM", onSignal);
    signals.off("SIGINT", onSignal);
  }
}

/** What appMain does once it may run and has its `verb`: the request read, the verb run and its answer said. Gives the exit code. */
async function runVerb(verb, { home, env, stdin, stdout, deps, stop }) {
  const say = (value) => {
    const line = `${jsonLine(value)}\n`;
    try {
      stdout.write(line);
    } catch (e) {
      // Nothing more can be said: the app has gone. What was begun still goes to its end.
    }
  };
  /** The last line for an end that is not the verb's own answer, in the shape the window reads from this verb. */
  const instead = (code, words) => {
    say(verb.one ? { files: 1, error: { code, words } } : { files: 1, event: "done", ok: false, code, words });
    return 0;
  };
  stdin.on("error", () => stop.set());
  const reader = readerOf(stdin);
  const ends = (line) => line === null || line.cancel === true;
  let off = () => {};
  const request = await Promise.race([reader.next(), new Promise((resolve) => (off = stop.on(() => resolve(null))))]);
  off();
  if (stop.stopping || ends(request)) return instead("stopped", FILES_WORDS.copy.stopped);
  if (request.fault !== undefined) return 1;
  // The rest of stdin, heard while the verb works: the app sends {"cancel":true}, or closes stdin when it quits or crashes.
  (async () => {
    for (;;) if (ends(await reader.next())) return stop.set();
  })();
  const updating = updatingWhy({ home, now: (deps.now || Date.now)() });
  if (updating) return instead("updating", updating);
  const ctx = contextFor({ ...deps, env, home, say: () => {} });
  if (ctx.why) return 1;
  let over = false;
  const tell = ({ done, total, words }) => {
    if (!over && !verb.one) say({ files: 1, event: "progress", done, total, words });
  };
  let answer;
  try {
    answer = await verb({ ctx, request, tell, stop, deps });
  } finally {
    over = true;
  }
  if (!isObject(answer)) return 1;
  if (verb.one) {
    say({ files: 1, ...answer });
    return 0;
  }
  // Field by field, so that a line holds what the window reads and nothing a verb's answer carries beside it.
  const { ok, code, words } = answer;
  if (typeof ok !== "boolean" || typeof code !== "string" || typeof words !== "string") return 1;
  say({ files: 1, event: "done", ok, code, words });
  return 0;
}

// --- The one video, and when it may be used ---

/** The video of the exact id `id`, and never one found by its words, its label or its folder, read afresh each time it is asked:
    { found: { name, folder, held }, read, record, name, gated }, or { code: "gone" }. `found` and `read` are as edit.js episodeAt gives them and
    `record` the record in force; `name` is the library's name for it and `gated` whether the library gates it, as its row has them or stricter (edit.js
    libraryRow; a footage part, which has no row of its own, is gated and named by its label).
    Nothing is written (no session is noted, episodeAt's `note`), and nothing of a video whose record Dropbox has not brought to this Mac is read: it is
    "gone" until it is here. So is an id that two folders hold, as a conflicted copy of a folder does, since which of them she chose cannot be told,
    and any id while BRIMM Video or its Episodes is not there.
    A record that cannot be believed gives no name, "", and is gated: what it says of the video, its title and that it is not a session among them,
    may be what a newer record took back. That is one originals.js recordReadable refuses, as an older one read while the newest is half written,
    and one older than this Mac last wrote, Dropbox having taken the newer one away (episode.js undone). One that may be a version of a session and
    cannot be told (mayBeUntoldSession) is named and gated as one that is held, which its row may not be. */
export function videoOf(ctx, id) {
  const gone = { code: "gone" };
  if (typeof id !== "string" || id === "" || rootGone(ctx.root)) return gone;
  let names;
  try {
    names = readdirSync(ctx.episodes).filter((name) => !name.startsWith("."));
  } catch (e) {
    return gone;
  }
  // One still arriving is given with no record in force, so it is none of these.
  const all = names.map((name) => episodeAt(ctx, name, null, { note: false, whole: true })).filter((e) => e.inForce?.id === id);
  if (all.length !== 1) return gone;
  const [e] = all;
  const { name, folder, read, inForce: record, held } = e;
  const found = { name, folder, held };
  if (!recordReadable(folder, read) || undone(read.record, ctx.home) !== "") return { found, read, record, name: "", gated: true };
  // As the library's row, of one that may be a version of what Dropbox has not brought down (`unsure`); and of what the row does not ask besides.
  const hold = held || e.unsure || mayBeUntoldSession(ctx, found, record);
  return {
    found, read, record,
    name: nameOf({ kind: isPlannedRecord(record) ? "plan" : "video", record, held: hold }),
    gated: isLibraryGated(record, { held: hold, part: isPart(record) })
  };
}

/** Whether the answered video of `record`, the episode `found`, which nothing read holds as a session, may yet be a version of one that cannot be
    read. Asked now, of the links as the posters read them (posters.js), and wider than edit.js unsureNow, which asks only of a record Dropbox has
    not brought whole. So it is when
    - a folder of Episodes has a record that cannot be believed (posters.js arrivingFolders), its newest half written, empty, garbled or not to be
      opened, a newer Studio's, a conflicted copy that does not read, or a record/ with no record in it yet: nothing of that folder is read, and it
      may hold the session, or the version that links to it;
    - a version this one names is not in Episodes, or its versions name each other (finish.js linksOf gapOf);
    - another of its versions is older than this Mac last wrote (episode.js undone): what Dropbox took away may have said it is a session;
    - Episodes cannot be listed.
    Not one held already, one the gate holds or one not answered: each is private as it is. Nothing is written. */
function mayBeUntoldSession(ctx, found, record) {
  if (found.held || gateHolds(record) || kindOf(record) === null) return false;
  let links;
  try {
    links = linksOf(ctx.root, { skip: arrivingFolders(ctx.root, { whole: ctx.isWhole }) });
  } catch (e) {
    return true;
  }
  return links.skipped || links.gapOf(record, found.folder) !== null || links.besideOf(record, found.folder).some((one) => undone(one.record, ctx.home) !== "");
}

/** Why the video `video` (videoOf's answer) may not be used now, { code: "not-now" }, or null when it may. Refused, in this order:
    - one that is not there, or whose record cannot be believed: it does not read, it is in two copies, a newer Studio wrote it, or a newer one is there
      or half written (originals.js recordReadable). The folder is listed again now, and must still hold the record that was read, since recordReadable
      finds nothing newer in a folder that is gone or will not list. Nor one Dropbox took a change of this Mac's away from (episode.js undone), until a
      command that writes has said so;
    - one kept on another Mac (where.js onOtherMac), on no Mac, whose files are all in BRIMM Video, or on one its record does not name;
    - a plan, and a footage part, which is its plan's;
    - a private one, as the library gates it, unless the caller asks for those too (`gated: true`): a session, its mark cleared or not, a version of
      one, a video left alone or not answered;
    - one that may be a version of a session that cannot be read (edit.js unsureNow and mayBeUntoldSession, both asked now), for every caller. */
export function mayUse(ctx, video, { gated = false } = {}) {
  const no = { code: "not-now" };
  const { found, read, record } = video || {};
  if (!found || !read || !record) return no;
  if (!recordReadable(found.folder, read) || recordNumbers(found.folder)[0] !== read.record.rev || undone(read.record, ctx.home) !== "") return no;
  if (!keptOnAMac(record) || record.local.on !== ctx.machine) return no;
  if (isPlannedRecord(record) || isPart(record)) return no;
  // Only a plain false says that the library does not gate it.
  if (video.gated !== false && !gated) return no;
  // unsureNow first: it lists record folders alone, and mayBeUntoldSession reads every record.
  return unsureNow(ctx, found, record) || mayBeUntoldSession(ctx, found, record) ? no : null;
}

/** Whether this Mac still owes the video `id` a check of the kind `kind`, one of filing.js PENDING_KINDS, each kept in a folder of its own: "there" when
    a file of that video is in it (filing.js pendingKeyOf: <id>.json, or <id>-<revision>.json of a hand-off), whole, garbled or half written; "none"
    when none is, or the folder is not there; and "cant-tell" when the folder will not list, or of another kind, whose folder is never there. It opens
    nothing: filing.js readPendingAt and readPendingsOf pass over a file they cannot read, as if nothing were owed. Only "none" lets a script go on. */
export function pendingState(home, kind, id) {
  if (!PENDING_KINDS.includes(kind) || ![home, id].every((word) => typeof word === "string" && word !== "")) return "cant-tell";
  let names;
  try {
    names = readdirSync(join(pendingFolder(home), kind));
  } catch (e) {
    return e?.code === "ENOENT" ? "none" : "cant-tell";
  }
  return names.some((name) => name.startsWith(`${id}.`) || name.startsWith(`${id}-`)) ? "there" : "none";
}

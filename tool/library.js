// The library window's pure parts (spec 2026-12-16-library-window-design, 5.1, 5.2, 5.4 and Appendix A). `edit.js library` builds its
// one JSON line from the guide's own pass, and takes from here everything that is a rule rather than a read:
//   VIEWS            the sidebar's videos views, in order, each with its words and the line it shows when empty
//   LIFECYCLE        the five views a video is in at most one of
//   STAGES           every stage the guide can return, and the library's own: its row words, its view, its button rule and its step on the trail
//   stageOf(id, …)   a stage's id, words and view for one row, another Mac's video put in In progress rather than Waiting on you
//   nameOf(item)     the one name rule (5.2), isLibraryGated the library's wider gate, isSessionRecord its session, cleared or not (both from
//                    library-gate.js), unreadName and FOLDER_NAME (from edit.js)
//   tileOf, lengthWords, lineOf, linePlace, lineDetail, placeOf, ROLES, TRAILS, trailFor, buttonOf, RUNNABLE, mayRun, WORDS
//   viewsOf, countsOf, orderRows, macViewId, macViews   which views a row is in, their counts, the list's order, and each Mac's view (5.1)
//   dropKey, KINDS, kindWords                           a drop file's key (5.2), and the words of a video's kind
//   otherMacStage, rowKey                               another Mac's video's stage from its record alone, and a row's key (5.2; plan L1 Task 12)
//   dayWords, fileRow, REVEAL_ROLES, playAction, archiveAction, freeAction, revealAction, FILES_JOBS, filesAction, projectRows, reelKitRows, opsOf   a row's details (5.1 Details, 5.2)
//   NOTE_PLACES, notesOf                                the line's notes (5.2 Output): the drop folder that cannot be read, the import's finding
//   OTHER_PLACES                                        the other places, read-only (5.7): their ids and words
// Everything here is pure: nothing is read or written, and this file never imports edit.js. Every line she reads is Jason's to approve
// word for word: tests/fixtures/library-words.json is the list, and tests/library.test.js holds every word here to it.
import { createHash } from "node:crypto";
import { accessLine } from "./access.js";
import { KEPT, byReelKit, needsName } from "./app.js";
import { kindOf, shownName } from "./episode.js";
import { gatedName, heldName, isLabelled } from "./gate.js";
import { OPS, nextFor, noteKindOf, ordered } from "./guide.js";
import { spokenMac, unlabelled } from "./kinds.js";
import { isLibraryGated, isSessionRecord } from "./library-gate.js";
import { statusFileName } from "./settings.js";
import { recordingBackWords, recordingDeletedWords } from "./deleted-note.js";

/** The sidebar's videos views, in its order (5.1; Archived from L4a). */
export const VIEWS = Object.freeze([
  { id: "waiting", words: "Waiting on you", empty: "Nothing is waiting on you." },
  { id: "progress", words: "In progress", empty: "Nothing in progress." },
  { id: "handed", words: "Handed off", empty: "Nothing handed off yet." },
  { id: "planned", words: "Planned", empty: "No planned videos." },
  { id: "sessions", words: "Sessions", empty: "No sessions." },
  { id: "left", words: "Left alone", empty: "Nothing left alone." },
  { id: "archived", words: "Archived", empty: "Nothing archived." },
  { id: "all", words: "All", empty: "No videos yet. Drop one here, or choose Add videos." },
].map((v) => Object.freeze(v)));

/** The views every unarchived video is in at most one of, by its stage (5.1). Sessions and All are not among them. */
export const LIFECYCLE = Object.freeze(["waiting", "progress", "handed", "planned", "left"]);

/** @typedef {"Imported"|"Answered"|"Read"|"Named"|"Chosen"|"Planned"|"Filmed"|"In HyperFrames"|"Exported"|"Handed off"} TrailStep
    The step of the trail a stage stands at: the last step the video has reached, as the trail shows it "now" (the output's sample: Exported is
    "now" once it is exported). A video's trail is Imported › Answered › Read › Named › In HyperFrames › Exported › Handed off, a session's
    Imported › Answered › Read › Chosen › Handed off, a plan's Planned › Filmed › In HyperFrames › Exported › Handed off (TRAILS). A stage's
    `at` is one step, or one for each kind ({ video, session, plan }) where the kinds it is given to stand at different steps (the ledger's F5:
    conflicted, on-other-mac, open-elsewhere). A step a kind's trail does not have stands at the last step that trail has before it (trailFor). */

/** @typedef {{ label: string, say?: string, lead?: true, run?: string[] }} ButtonRule
    The row's one button, as the table words it; Task 7's buttonOf makes it the row's button.
    - `say`: the sentence it copies, with "<name>" where the video's name goes.
    - `lead`: it copies the stage's lead prompt, the first option `cardFor` gives (prompts.js).
    - `run`: the command it runs, the record's id and "--json" still to add: ["app"] or ["guide", "ops"].
    - none of these: Talk to Claude's sentence, "What's next for “<name>”?". */

const talk = Object.freeze({ label: "Talk to Claude" });
const talkLead = Object.freeze({ label: "Talk to Claude", lead: true });
const handOff = Object.freeze({ label: "Hand it off…", say: "Hand off “<name>”" });
const openApp = Object.freeze({ label: "Open in HyperFrames", run: Object.freeze(["app"]) });

/** One stage of the table. `words` is a string, or a function of the stage's facts: `mac` (the Mac as Studio speaks it, or "another Mac"
    when no Mac was given), `day`, `revision`. A fact not given is left out of the words, never said as "undefined". */
const stage = (words, view, button, at) => Object.freeze({ words, view, button, at });

/** Every stage the guide can return (each toDo of guide.js, BRIMM Ops' step `ops`, `done` and each Reel Kit state's), from Appendix A; the
    stages Appendix A leaves out are drafted by its rules (the plan's Task 6). Then the library's own: left alone, from before the card, made
    by a newer Studio, a record that can't be read, and a record still arriving from Dropbox. The guide's own `arriving` is a drop file coming
    into a drop folder, so the library's record still arriving is `record-arriving`. */
export const STAGES = Object.freeze({
  // A drop file, and its import.
  arriving: stage("Arriving…", "progress", null, "Imported"),
  importing: stage("Importing…", "progress", null, "Imported"),
  retry: stage("The import stopped", "waiting", Object.freeze({ label: "Try again…", say: "Try it again" }), "Imported"),
  blocked: stage("Can't be read yet", "waiting", Object.freeze({ label: "Talk to Claude", say: "Look again" }), "Imported"),
  zoom: stage("Held: Zoom download", "waiting", null, "Imported"),
  // Its card, and the Macs it is on.
  waiting: stage("Needs your answer", "waiting", Object.freeze({ label: "Answer…", say: "What's waiting?" }), "Imported"),
  "answering-elsewhere": stage(({ mac }) => `Being answered on ${mac}`, "progress", null, "Imported"),
  // A session is open elsewhere once she has made her choice, before its reading is done (guide.js sessionStep).
  "open-elsewhere": stage(({ mac }) => `Open on ${mac}`, "progress", null, Object.freeze({ video: "In HyperFrames", session: "Answered", plan: "In HyperFrames" })),
  "on-other-mac": stage(({ mac }) => `On ${mac}`, "progress", null, Object.freeze({ video: "Imported", session: "Imported", plan: "Planned" })),
  "held-session": stage("Held beside a session", "waiting", Object.freeze({ label: "Talk to Claude", say: "It was a session after all" }), "Imported"),
  conflicted: stage("Dropbox kept two copies", "waiting", Object.freeze({ label: "Talk to Claude", say: "Sort out the conflict" }), Object.freeze({ video: "Imported", session: "Imported", plan: "Planned" })),
  // Claude's reading, and what it found.
  reading: stage("Claude is reading", "progress", null, "Answered"),
  "reading-later": stage("Claude is reading", "progress", null, "Answered"),
  "reading-failed": stage("The reading stopped", "waiting", talk, "Answered"),
  "readings-off": stage("Readings are off here", "waiting", null, "Answered"),
  spellings: stage("Check spellings", "waiting", Object.freeze({ label: "Check spellings", say: "What did Claude find in “<name>”?" }), "Read"),
  name: stage("Needs a name", "waiting", Object.freeze({ label: "Name…", say: "Give “<name>” its name" }), "Read"),
  // Its edit: HyperFrames, or Reel Kit.
  "kit-offer": stage("Choose how to edit it", "waiting", talk, "Named"),
  "open-app": stage("Ready to edit", "waiting", openApp, "Named"),
  "making-copy": stage("Making the copy for HyperFrames", "progress", null, "Named"),
  "in-app": stage("In HyperFrames", "progress", openApp, "In HyperFrames"),
  "app-off": stage("HyperFrames isn't set up here", "waiting", null, "Named"),
  "clip-next": stage("Ready to edit or hand off", "waiting", handOff, "Named"),
  exported: stage("Exported", "waiting", handOff, "Exported"),
  "reel-kit-queued": stage("Reel Kit: working", "progress", null, "Named"),
  "reel-kit-working": stage("Reel Kit: working", "progress", null, "Named"),
  "reel-kit-rendering": stage("Reel Kit: working", "progress", null, "Named"),
  "reel-kit-storyboard": stage("Reel Kit: your turn", "waiting", talkLead, "Named"),
  "reel-kit-ready": stage("Reel Kit: your turn", "waiting", talkLead, "Named"),
  "reel-kit-stopped": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-refused": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-render-failed": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-failed": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-unread": stage("Reel Kit: can't be read", "waiting", null, "Named"),
  "reel-kit-opened": stage("Open in HyperFrames", "waiting", Object.freeze({ label: "Hand it off…", lead: true }), "In HyperFrames"),
  "reel-kit-rendered": stage("Exported", "waiting", handOff, "Exported"),
  // Its hand-off, and BRIMM Ops. The Reels are exported and their hand-off is next, so they stand at Exported: Handed off is the end of the
  // trail, with every step done (trailFor), for `ops` and `done` alone.
  "reels-exported": stage("Reels exported", "waiting", Object.freeze({ label: "Hand off the Reels…", lead: true }), "Exported"),
  // A finished video arrives made: its next step is its hand-off.
  "handoff-owed": stage("Ready to hand off", "waiting", handOff, "Exported"),
  "waits-v2": stage("Waiting for version 2 here", "waiting", null, "Exported"),
  "finish-running": stage("Handing off…", "progress", null, "Exported"),
  ops: stage(({ day, revision }) => [day ? `Handed off ${day}` : "Handed off", revision != null && revision !== "" ? `revision ${revision}` : "", "waiting in BRIMM Ops"].filter(Boolean).join(" · "), "handed", Object.freeze({ label: "Open BRIMM Ops", run: Object.freeze(["guide", "ops"]) }), "Handed off"),
  done: stage("Done", "handed", null, "Handed off"),
  // A client or group session. Hand it off… is never offered for one: it has its own prompts.
  "session-mark": stage("Session: your choice", "waiting", talkLead, "Answered"),
  "session-choice": stage("Session: your choice", "waiting", talkLead, "Answered"),
  "session-empty-owed": stage("Session: your choice", "waiting", talkLead, "Answered"),
  "session-off": stage("Session: readings are off here", "waiting", null, "Answered"),
  "session-reading": stage("Claude is reading", "progress", null, "Answered"),
  "session-decide": stage("Session: your choice", "waiting", talkLead, "Read"),
  // Every item decided, its hand-off still to write when she says "done" (guide.js): hers to do, so Waiting on you, its button the stage's
  // lead prompt, "Done" (prompts.js). Claude's call, for Jason to overturn: Appendix A put it with the handed-off videos, words "Done".
  "session-done": stage("Session: your choice", "waiting", talkLead, "Chosen"),
  // A planned video.
  film: stage("Planned", "planned", talk, "Planned"),
  footage: stage("Planned", "planned", talk, "Planned"),
  "heygen-voice": stage("Planned", "planned", talk, "In HyperFrames"),
  "heygen-open": stage("Planned", "planned", talk, "In HyperFrames"),
  joining: stage("Joining the parts", "progress", null, "Filmed"),
  "join-failed": stage("The join stopped", "waiting", talk, "Filmed"),
  // The library's own.
  archived: stage("Archived", "archived", Object.freeze({ label: "Unarchive", run: Object.freeze(["unarchive"]) }), "Imported"),
  "left-alone": stage("Left alone", "left", null, "Imported"),
  "before-card": stage("From an earlier Studio", null, null, "Imported"),
  newer: stage("Made by a newer Studio", null, null, "Imported"),
  unreadable: stage("Record can't be read", "waiting", null, "Imported"),
  "record-arriving": stage("Arriving from Dropbox…", "progress", null, "Imported"),
});

/** One row's stage: its id, its words and its view. `mac` is the Mac the guide's own words name (answering-elsewhere, open-elsewhere,
    on-other-mac), `day` and `revision` BRIMM Ops' hand-off's. A video another Mac keeps (`otherMac`) is never in Waiting on you: nothing about it
    is hers to do on this Mac, so a stage whose view would be that is In progress, and its words say the Mac after the stage's (5.1, 5.2). */
export function stageOf(id, { otherMac = "", mac = "", day, revision } = {}) {
  const row = Object.hasOwn(STAGES, id) ? STAGES[id] : null;
  if (!row) throw new Error(`The library has no stage "${id}".`);
  const on = mac || otherMac;
  const words = typeof row.words === "function" ? row.words({ mac: on ? spokenMac(on) : "another Mac", day, revision }) : row.words;
  if (!otherMac) return { id, words, view: row.view };
  return { id, words: `${words} · on ${spokenMac(otherMac)}`, view: row.view === "waiting" ? "progress" : row.view };
}

// --- Which views a row is in (5.1) ---

/** A Mac's view's id: "mac:" and its status file's name (settings.js statusFileName) without ".json", so that one Mac spelled two ways
    ("Sallie's laptop", "Sallie’s laptop") is one view (gotchas.md: Macs are compared by statusFileName). */
export const macViewId = (mac) => `mac:${statusFileName(mac).replace(/\.json$/, "")}`;

/** The MACS views (5.1), in the sidebar's order: this Mac's first, "This Mac", whether or not it keeps a video; then each other Mac in `macs`
    (the Macs the rows are kept on, in the order the records are read), once, by the first spelling seen, as Studio speaks it (kinds.js
    spokenMac: "the Mac Studio", "Sallie's laptop"). A row with no Mac ("") makes no view. Gives [{ id, words }]. */
export function macViews(macs, thisMac) {
  const views = [{ id: macViewId(thisMac), words: "This Mac" }];
  for (const mac of macs) {
    if (typeof mac !== "string" || mac === "") continue;
    const id = macViewId(mac);
    if (!views.some((view) => view.id === id)) views.push({ id, words: spokenMac(mac) });
  }
  return views;
}

/** The views a row is in (5.1), by the one rule: its stage's lifecycle view, when it has one (a stage made by a newer Studio or from before the
    card has none); Sessions for a session, its mark cleared or not, and a video held beside one (`row.session`); All for every row; and the
    view of `mac`, the Mac that keeps it (`local.on`, else `imported.on`), when one does. An archived video is in Archived and no other. */
export function viewsOf(row, mac = "") {
  const view = row && row.stage ? row.stage.view : null;
  if (view === "archived") return ["archived"];
  return [...(LIFECYCLE.includes(view) ? [view] : []), ...(row && row.session === true ? ["sessions"] : []), "all", ...(typeof mac === "string" && mac !== "" ? [macViewId(mac)] : [])];
}

/** How many rows each view holds, by the views each row is in (`row.views`): { [view id]: count }, a view no row is in left out. */
export function countsOf(rows) {
  const counts = {};
  for (const row of rows) for (const id of new Set(row.views)) counts[id] = (counts[id] || 0) + 1;
  return counts;
}

/** The rows in the list's order (5.1): grouped by lifecycle view in the sidebar's order, a row in none (made by a newer Studio, from before
    the card) after them all, so that All and each Mac's view are grouped; within a group as the guide says them (guide.js ordered): a video
    waiting for her answer first, then the newest, then by name. Each row carries `at`, when it came (ms), as the guide's facts have it, and
    its stage's id, the guide's. A new list: the rows given are not changed. */
export function orderRows(rows) {
  const groupOf = (row) => {
    const at = LIFECYCLE.indexOf(row.stage ? row.stage.view : null);
    return at < 0 ? LIFECYCLE.length : at;
  };
  const asItem = (row) => ({ next: { stage: row.stage ? row.stage.id : "" }, facts: { at: Number.isFinite(row.at) ? row.at : 0, name: String(row.name ?? "") }, row });
  return Array.from({ length: LIFECYCLE.length + 1 }, (_, group) => ordered(rows.filter((row) => groupOf(row) === group).map(asItem)).map((item) => item.row)).flat();
}

// --- Another Mac's video, and a row's key (5.2; plan L1 Task 12) ---

/** The main video's HyperFrames project as its record says it (5.2, what every Mac knows): made, and opened on its Mac or not; never exported,
    which only that Mac's renders could say. A Reel Kit edit, and a project kept for an earlier kind, are none. null when it has none. */
function recordProject(record) {
  const projects = Array.isArray(record?.app?.projects) ? record.app.projects : [];
  const main = projects.find((p) => p !== null && typeof p === "object" && p.key === "main" && !byReelKit(p) && p.state !== KEPT);
  if (!main) return null;
  return { opened: (Array.isArray(main.opened) && main.opened.length > 0) || main.state === "opened", exported: false };
}

/** The stage of a video another Mac keeps (`facts`, the guide's facts of it: edit.js guideFacts, with `onOtherMac` and that Mac in `mac`), worked
    out from its `record` alone (5.2; Claude's call after the builder check), for its row's words and view; its Next box keeps the guide's own
    "It is on <Mac>. Carry on there.". The guide is asked again (nextFor), as though it were kept here: with `onOtherMac` false, and with what only
    the keeping Mac knows left out: whether it is open or being answered there (`elsewhere`), its exports and renders (its project is as its
    record says it, opened or not, and never exported: anything only renders show stays In HyperFrames), its Reel Kit edits, a finish and the
    pending checks. Its card waiting for her answer is its record's. This Mac's own settings are not that Mac's, so they are left out too: it is
    asked as on a Mac with HyperFrames and readings on, that hands off version 2, and whose teachings are on. A stage whose view is Waiting on you
    is In progress, its words with the Mac after them (stageOf). Gives { id, words, view }. */
export function otherMacStage(facts, notes, now, record = null) {
  const shaped = record !== null && typeof record === "object" && !Array.isArray(record);
  const project = shaped ? recordProject(record) : null;
  const own = {
    ...facts, onOtherMac: false, keeperFirst: false, elsewhere: false,
    waiting: shaped && kindOf(record) === null && record.answer !== null && typeof record.answer === "object" && record.answer.state === "needs your answer",
    project, way: project ? "hyperframes" : "", copy: null, reelsExported: [], reelKit: [], kitReady: false,
    finishRunning: false, checking: null, lateProblem: false, finishFailed: false,
    app: true, readingsOff: false, v2: true,
    session: facts.session !== null && typeof facts.session === "object" ? { ...facts.session, teachingsOn: true } : facts.session
  };
  const next = nextFor(own, notes, now);
  const revision = facts.handoff && Number.isInteger(facts.handoff.revision) ? facts.handoff.revision : undefined;
  return stageOf(next.done ? "done" : next.stage, { otherMac: facts.mac, revision });
}

/** A row's key (5.2): its record's `id`, and when more than one folder in Episodes holds that id (a Dropbox conflicted copy of the whole folder,
    a copy made by hand), the id only for the first of them by name (`folders`, their names), and for each other the id, "-" and 8 hex characters
    of the sha256 of its folder's name (`folder`), which names nothing. `library fetch` finds a key the same way. */
export function rowKey(id, folder, folders = []) {
  const first = [...new Set([folder, ...folders])].map(String).sort()[0];
  return String(folder) === first ? id : `${id}-${createHash("sha256").update(String(folder)).digest("hex").slice(0, 8)}`;
}

// --- A drop file's key, and the kind's words (5.2) ---

/** A drop file's key (5.2), from drop-key.js, a leaf, so that the import and add.js key a file by the same rule without reaching this file. */
export { dropKey } from "./drop-key.js";

/** The words of a video's kind (record.kind), as the row's `kind` and the details say it (5.1, 5.2: "Short video"). A video not yet answered,
    left alone or a plan has no kind, and no words. Drafted from 5.1's lines ("raw video", "short video"), for Jason's approval. */
export const KINDS = Object.freeze({ finished: "Finished video", raw: "Raw video", "short video": "Short video", session: "Session" });

/** A kind's words, or "" for none; `inLine`, as the row's second line says it after the stage, its first letter in lower case
    ("Exported · found in Downloads · short video"). */
export function kindWords(kind, { inLine = false } = {}) {
  const words = typeof kind === "string" && Object.hasOwn(KINDS, kind) ? KINDS[kind] : "";
  return inLine && words ? words[0].toLowerCase() + words.slice(1) : words;
}

// --- Names (5.2) ---

/** An episode folder's name, as names.js episodeFolderName makes it: the day, the video's name and, in brackets, the Mac, with a number after
    it when the name was taken. (Moved here from edit.js, which imports it.) */
export const FOLDER_NAME = /^(\d{4}-\d{2}-\d{2}) .*\(([^()]+)\)(?:-\d+)?$/;

/** An episode whose record cannot be read at all, as edit.js names it on every Mac: by the day and the Mac its folder's name begins and ends
    with (names.js episodeFolderName), as "an episode of 2026-10-22 from the Mac Studio whose record cannot be read", and never by the rest,
    which is the video's file's name. (Moved here from edit.js, which imports it; its words are unchanged.) */
export function unreadName(name) {
  const m = FOLDER_NAME.exec(name);
  return `an episode${m ? ` of ${m[1]} from ${spokenMac(m[2])}` : ""} whose record cannot be read`;
}

/** Whether a record is of a client or group session, its mark cleared or not (isSessionRecord), and whether the library treats a record as
    gated (isLibraryGated, 5.1): from library-gate.js, a leaf, so that originals.js and posters.js ask the same rule without reaching this file.
    Imported for nameOf's own use, then re-exported: a bare `export … from` would make no name here. */
export { isSessionRecord, isLibraryGated };

/** The one name rule (5.2), for a row and, from L5, a conversation's title. `item.kind` says what is named:
    - "plan": as every line names a plan, by its title (shownName; footage.js planTitleOf).
    - "video": a session, or a video held beside one (`held`), by its label, always (shownName would give a session's own name, which may hold
      a client's); with no label, as gate.js names one ("a client or group session (<short id>)", heldName). Another gated video by gatedName,
      any other by shownName.
    - "unread", a folder whose record cannot be read: by its day (from `folder`'s name), and by the Mac in its brackets only when Studio knows
      that Mac: `knownMacs` holds the status file names (settings.js statusFileName) of this Mac, of every record's `local.on` and `imported.on`,
      and of every status file. A bracket that is no Mac (a client's name, a Dropbox conflicted copy's) is never said, nor the rest of the folder.
    - "drop", a file in a drop folder: unlabelled (`video`, its file's name, says only whether it is a Zoom download; `bytes`, its size). */
export function nameOf({ kind, record, held = false, folder = "", video = "", bytes, knownMacs = new Set() } = {}) {
  if (kind === "plan") return shownName(record);
  if (kind === "drop") return unlabelled(video, bytes);
  if (kind === "unread") {
    const day = /^(\d{4}-\d{2}-\d{2})(?: |$)/.exec(String(folder))?.[1] ?? "";
    const mac = FOLDER_NAME.exec(String(folder))?.[2] ?? "";
    return WORDS.unread(day, mac && knownMacs.has(statusFileName(mac)) ? mac : "");
  }
  if (kind !== "video") throw new Error(`The library names no "${kind}".`);
  if (isSessionRecord(record)) return isLabelled(record) ? record.label : `a client or group session (${String(record.id).slice(-6)})`;
  if (held) return heldName(record);
  return isLibraryGated(record) ? gatedName(record, false) : shownName(record);
}

// --- Tiles, lengths and the line (5.1) ---

/** A length in seconds as the tile and the details say it: "0:48", "14:05", "1:02:10", to the nearest second. "" for anything that is not a
    length (null, missing, NaN, 0 or less), so that a record with a gap never shows "NaN", "0:00" or "undefined" (Review Focus 2). */
export function lengthWords(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return "";
  const total = Math.round(seconds);
  if (total <= 0) return "";
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** A row's plain tile (L1): "?" for a video not yet answered or left alone (`gated`), "S" for a session or a video held beside one
    (`session`), else the video's length, with no words when the length is not known. */
export function tileOf({ gated: isGated = false, session = false, seconds } = {}) {
  if (session) return { kind: "session", words: "S" };
  if (isGated) return { kind: "unanswered", words: "?" };
  return { kind: "length", words: lengthWords(seconds) };
}

/** A row's second line: the stage's words, one detail, the place and the kind, joined by " · ", each part left out when it is empty, and the
    kind left out when the stage's words already say it as a whole word ("Session: your choice", never "Session: your choice · session"). */
export function lineOf({ stage, detail, place, kind } = {}) {
  const said = (words) => typeof stage === "string" && new RegExp(`(^|[^\\p{L}])${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(stage);
  const own = typeof kind === "string" && kind.trim() !== "" && said(kind.trim()) ? "" : kind;
  return [stage, detail, place, own].filter((part) => typeof part === "string" && part.trim() !== "").join(" · ");
}

/** The place a row's second line says (5.1 Rows): where its recording is, as its FILES row (`files`, fileRow's) words it, when that is This Mac
    or Dropbox; "" for a row with no recording, one Missing, and another Mac's video, whose stage's words say its Mac already. */
export function linePlace(files) {
  const recording = (Array.isArray(files) ? files : []).find((file) => file && file.role === "recording");
  return recording && (recording.place === "here" || recording.place === "dropbox") ? recording.where : "";
}

/** The one detail a row's second line says after its stage's words (5.1 Rows; 5.2 Output's "Exported · found in Downloads · short video"): for
    an exported video (`stageId` "exported"), where its export was found, as its FILES row's Exports (`files`) places it: in Downloads, or on this
    Mac in the folder it picked; "" for any other stage, and where the export's place is not known (Downloads would not let it be seen). */
export function lineDetail(stageId, files) {
  if (stageId !== "exported") return "";
  const exports = (Array.isArray(files) ? files : []).find((file) => file && file.role === "exports");
  return exports && (exports.place === "downloads" || exports.place === "here") ? WORDS.exportsFound(exports.place) : "";
}

// --- Places and roles (5.1 FILES) ---

/** The place words of a file, by its place: here, dropbox (the window draws the cloud mark for a file online only: `cloud` adds no word),
    downloads, other (another Mac, as Studio speaks it: "On the Mac Studio"), missing, trash (she moved it to the Trash), deleted (she deleted it from
    Dropbox), arriving. */
export function placeOf(place, { mac = "" } = {}) {
  switch (place) {
    case "here": return "This Mac";
    case "dropbox": return "Dropbox";
    case "downloads": return "Downloads";
    case "other": return `On ${mac ? spokenMac(mac) : "another Mac"}`;
    case "missing": return "Missing";
    case "trash": return "In the Trash";
    case "deleted": return "Deleted";
    case "arriving": return "Arriving from Dropbox…";
    default: throw new Error(`The library has no place "${place}".`);
  }
}

/** The rows of the FILES table, in its order: each role's id and its words. A poster (L3) follows the record. */
export const ROLES = Object.freeze([
  { id: "original", words: "Original" },
  { id: "recording", words: "Recording, for editing" },
  { id: "copy", words: "Copy for HyperFrames" },
  { id: "words", words: "Words and captions" },
  { id: "exports", words: "Exports" },
  { id: "record", words: "Record" },
  { id: "poster", words: "Poster" },
  { id: "final", words: "Final video and hand-off" },
].map((r) => Object.freeze(r)));

// --- The trail (5.1 Details) ---

/** Each kind's trail, in order. L6 adds Taken and Posted. */
export const TRAILS = Object.freeze({
  video: Object.freeze(["Imported", "Answered", "Read", "Named", "In HyperFrames", "Exported", "Handed off"]),
  session: Object.freeze(["Imported", "Answered", "Read", "Chosen", "Handed off"]),
  plan: Object.freeze(["Planned", "Filmed", "In HyperFrames", "Exported", "Handed off"]),
});

/** Every step of every trail in one order, by which a step one kind's trail does not have finds the last step that trail has before it. */
const STEP_ORDER = Object.freeze(["Planned", "Filmed", "Imported", "Answered", "Read", "Named", "Chosen", "In HyperFrames", "Exported", "Handed off"]);

/** The trail for a video of `kind` ("video", "session" or "plan") whose stage stands at `at` (a STAGES `at`: one step, or one per kind): each
    step's words and state, "done" before it, "now" at it and "later" after it. A step this kind's trail does not have stands at the last step
    it has before it (a plan's reading is after it was filmed), or at its first. Handed off is the end of every trail: once it is reached,
    every step is done and none is now. Named trailFor because guide.js has a trailOf, which edit.js imports. */
export function trailFor(kind, at) {
  const steps = Object.hasOwn(TRAILS, kind) ? TRAILS[kind] : null;
  if (!steps) throw new Error(`The library has no trail for "${kind}".`);
  const step = at !== null && typeof at === "object" ? at[kind] : at;
  const order = STEP_ORDER.indexOf(step);
  if (order < 0) throw new Error(`The library's trail has no step "${step}".`);
  const before = steps.filter((s) => STEP_ORDER.indexOf(s) <= order);
  const now = before.length ? before.at(-1) : steps[0];
  const here = steps.indexOf(now);
  const end = now === steps.at(-1);
  return steps.map((words, i) => ({ words, state: end || i < here ? "done" : i === here ? "now" : "later" }));
}

// --- Buttons (5.4) ---

/** The forms of every command the window may run from a row, whole, each ending with "--json" (the ledger's F7: a prefix would pass
    `guide drop zoom`, which opens Finder where files named for clients sit, and `which <id>` without --copy-only, which falls back to the real
    file). Each word is itself, or a slot: "<id>" a record's id, "<key>" a row's key, "<n>" a Reel's number, "<role>" one of the four roles
    reveal shows. Swift's allowedRun holds the same forms, and a test deep-equals the two. The window's own runs of `library` and
    `library places <id>` are not row actions, and are not here. */
export const RUNNABLE = Object.freeze([
  ["app", "<id>", "--json"],
  ["app", "<id>", "reel", "<n>", "--json"],
  ["which", "<id>", "--copy-only", "--json"],
  ["reveal", "<id>", "<role>", "--json"],
  ["archive", "<id>", "--json"],
  ["unarchive", "<id>", "--json"],
  ["free", "<id>", "--json"],
  ["guide", "ops", "--json"],
  ["guide", "drop", "--json"],
  ["library", "fetch", "<key>", "--json"],
  ["library", "places", "hyperframes", "open", "<key>", "--json"],
].map((form) => Object.freeze(form)));

/** The roles `reveal` shows a file of (Task 4): the only FILES rows that offer Show in Finder. */
export const REVEAL_ROLES = Object.freeze(["recording", "original", "copy", "final"]);
/** An id or a key as the window passes one: letters, digits, dots, dashes and underscores, never starting with a dash, so never a flag. */
const isWord = (w) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(w);
const SLOTS = Object.freeze({ "<id>": isWord, "<key>": isWord, "<n>": (w) => /^[1-9]\d*$/.test(w), "<role>": (w) => REVEAL_ROLES.includes(w) });

/** Whether the window may run `run`, an edit.js command's words: only when they are one of RUNNABLE's forms, word for word and slot for slot. */
export function mayRun(run) {
  if (!Array.isArray(run) || !run.every((w) => typeof w === "string")) return false;
  return RUNNABLE.some((form) => form.length === run.length && form.every((w, i) => (Object.hasOwn(SLOTS, w) ? SLOTS[w](run[i]) : w === run[i])));
}

/** A row's one button (5.4), from its stage's rule (STAGES) and the row's facts: { do: "say", label, say }, a sentence to copy, or
    { do: "run", label, run, say }, a command on RUNNABLE with the sentence the window copies instead when the command's reply asks her
    something (`ask`; Library.swift sentenceOf), or null. Every run carries one: Open in HyperFrames "Open “<name>” in HyperFrames" (5.4: when
    `app` needs her answer, a project's name), any other Talk to Claude's.
    - `name` is the library's name for the row (nameOf), so a gated video's sentence names it by its label only; nothing here reads the
      record's own name.
    - Another Mac's video (`otherMac`) gets none: nothing about it is hers to do on this Mac (Appendix A).
    - Open in HyperFrames runs `app <id> --json` only for a video that is not gated, kept here and on no other Mac; for one still named by its
      file (app.js needsName, so `app` would ask her its name first) it copies "Open “<name>” in HyperFrames" instead. A gated video, or one
      not here, gets Talk to Claude.
    - A session never gets Hand it off… or Hand off the Reels…: it has its own prompts, so it gets Talk to Claude.
    - A rule that copies the stage's lead prompt copies `lead`, the first option cardFor gives (prompts.js); with none, Talk to Claude's.
    - Unarchive runs `unarchive <id> --json`, for a gated video too.
    - Talk to Claude copies "What's next for “<name>”?". */
export function buttonOf(stage, { id = null, name = "", gated: isGated = false, session = false, here = false, otherMac = "", lead = "", record = null } = {}) {
  const row = Object.hasOwn(STAGES, stage) ? STAGES[stage] : null;
  if (!row) throw new Error(`The library has no stage "${stage}".`);
  const rule = row.button;
  if (!rule || otherMac) return null;
  const talk = { do: "say", label: "Talk to Claude", say: WORDS.talk(name) };
  if (session && rule.label.startsWith("Hand")) return talk;
  if (rule.run && rule.run[0] === "app") {
    if (isGated || !here || !id) return talk;
    if (record && needsName(record)) return { do: "say", label: rule.label, say: WORDS.openIn(name) };
    return { do: "run", label: rule.label, run: ["app", id, "--json"], say: WORDS.openIn(name) };
  }
  if (rule.run && rule.run[0] === "unarchive") return id ? { do: "run", label: rule.label, run: ["unarchive", id, "--json"], say: WORDS.talk(name) } : null;
  if (rule.run) return { do: "run", label: rule.label, run: [...rule.run, "--json"], say: WORDS.talk(name) };
  if (rule.lead) return { do: "say", label: rule.label, say: typeof lead === "string" && lead.trim() ? lead : WORDS.talk(name) };
  // The name is put in as it is: a "$&" in it is no pattern.
  if (rule.say) return { do: "say", label: rule.label, say: rule.say.replace("<name>", () => name) };
  return { do: "say", label: rule.label, say: WORDS.talk(name) };
}

// --- A row's details (5.1 Details, 5.2 Output; plan L1 Task 11) ---

const MONTHS = Object.freeze(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);

/** A day as the details say it, "15 Dec", read from the text of a moment or a day as the record keeps it ("2026-12-15T10:00:00-05:00",
    "2026-12-15"), as kinds.js reads a label's day: from the text, never turned into a time, so it is the day of the Mac that wrote it. ""
    for anything that is not one. */
export function dayWords(at) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(typeof at === "string" ? at : "");
  if (!m || !MONTHS[Number(m[2]) - 1] || Number(m[3]) < 1 || Number(m[3]) > 31) return "";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
}

/** One row of the FILES table (5.1): its role and the role's words (ROLES), its place and the place's words (placeOf; `mac` for "other"),
    whether Dropbox keeps it online only (`cloud`, which the window draws as a mark and says no word of), its size in bytes, and its actions.
    `place` null leaves the place out, with no words: where an export is, when Downloads cannot be read (5.2 Speed). A size that is not a
    number is null, never NaN (Review Focus 2). */
export function fileRow(role, { place = null, mac = "", cloud = false, bytes = null, actions = [] } = {}) {
  const found = ROLES.find((r) => r.id === role);
  if (!found) throw new Error(`The library has no role "${role}".`);
  const size = typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0 ? bytes : null;
  return { role, words: found.words, place, where: place === null ? "" : placeOf(place, { mac }), cloud: Boolean(cloud), bytes: size, actions };
}

/** The foot's Play (5.1, 5.4): the recording, through `which --copy-only`, which only ever opens a copy named as the library names it; with
    Talk to Claude's sentence for the video named `name` (nameOf), which the window copies when the reply asks her something (buttonOf). */
export const playAction = (id, name) => ({ do: "run", label: WORDS.play, run: ["which", id, "--copy-only", "--json"], say: WORDS.talk(name) });

/** The foot's Archive (5.11), beside Play, for any video this Mac keeps, a gated one too; its sentence as playAction's. */
export const archiveAction = (id, name) => ({ do: "run", label: WORDS.archive, run: ["archive", id, "--json"], say: WORDS.talk(name) });

/** The foot's Free up space (5.11), between Play and Archive: `free`, which takes the video made for HyperFrames and what HyperFrames rendered
    off this Mac (free.js); its sentence as playAction's. Which rows get it is edit.js's to say (mayFree). */
export const freeAction = (id, name) => ({ do: "run", label: WORDS.free, run: ["free", id, "--json"], say: WORDS.talk(name) });

/** A FILES row's Show in Finder (5.4): `reveal`, which shows Finder the file itself, so the window never holds a path; with Talk to Claude's
    sentence for the video named `name`, as playAction. Only for the roles reveal takes (REVEAL_ROLES); any other throws. */
export function revealAction(id, role, name) {
  if (!REVEAL_ROLES.includes(role)) throw new Error(`reveal shows no "${role}".`);
  return { do: "run", label: WORDS.showInFinder, run: ["reveal", id, role, "--json"], say: WORDS.talk(name) };
}

/** The jobs a row offers that only the app runs (5.11): on a FILES row, Download and Keep in the cloud only (cloud.js down and online), and Copy to… of the
    original recording or of the main video of the hand-off (copyout.js copy); on the foot, Move to Trash… (trash.js) and Delete from Dropbox…
    (dropdelete.js). */
export const FILES_JOBS = Object.freeze(["download", "online", "copy-original", "copy-final", "trash", "dropdelete"]);

/** A FILES row's or the foot's button for the job `job`, one of FILES_JOBS (any other throws), of the video `id` named `name` (nameOf): { do: "files", label, job, id,
    name }. It holds no path and no command: the window starts the script for the job and sends it the id alone. An app from before it knows no "files",
    and shows no button. Which rows get one is edit.js's to say (mayOfferFiles, mayTrash, mayDropDelete). */
export function filesAction(job, id, name) {
  if (!FILES_JOBS.includes(job)) throw new Error(`The library has no job "${job}".`);
  const label = job === "download" ? WORDS.download : job === "online" ? WORDS.keepCloud : job === "trash" ? WORDS.moveToTrash : job === "dropdelete" ? WORDS.deleteFromDropbox : WORDS.copyTo;
  return { do: "files", label, job, id, name };
}

const REEL_KEY = /^reel ([1-9]\d*)$/;
/** A part's words, "Main video" or "Reel <n>", with the day it was exported when one is known. */
const partWords = (key, day = "") => (key === "main" ? WORDS.main(day) : WORDS.reel(REEL_KEY.exec(key)[1], day));

/** The HYPERFRAMES section (5.1) of the video `record` (id `id`, named `name` by nameOf): its HyperFrames projects in use, the main video's
    first and then each Reel's by its number, with the Reels Claude suggested and no project was made of under them in that order. A project
    kept for an earlier kind is left out, as is a Reel she dropped, and a Reel Kit edit (byReelKit), which REEL KIT lists: a Reel with one is
    not suggested again. A made project's words say the day it was exported (`exported`, by its key: what this Mac saw of it), and its action
    opens it in HyperFrames, through `app` (its Reel's form for a Reel), when its folder is on this Mac (`openable`), else it has none; it
    carries "Open “<name>” in HyperFrames", which the window copies when `app` asks her something (buttonOf). A video
    still named by its file (`named` false: app.js needsName, so `app` would ask her its name first) copies "Open “<name>” in HyperFrames"
    instead. A suggested Reel copies "Make Reel <n> of “<name>”" for her chat. Gives [{ words, action }]; nothing of a Reel's title, which
    may hold a name. */
export function projectRows({ record, id, name, exported = new Map(), openable = () => false, named = true } = {}) {
  const projects = Array.isArray(record?.app?.projects) ? record.app.projects.filter((p) => p !== null && typeof p === "object" && typeof p.key === "string") : [];
  const reels = Array.isArray(record?.reels) ? record.reels.filter((r) => r !== null && typeof r === "object" && Number.isInteger(r.n) && r.n >= 1) : [];
  const dropped = new Set(reels.filter((r) => r.status === "dropped").map((r) => r.n));
  const numberOf = (key) => (key === "main" ? 0 : Number(REEL_KEY.exec(key)[1]));
  const made = new Map();
  for (const p of projects) {
    if (byReelKit(p) || p.state === KEPT || !(p.key === "main" || REEL_KEY.test(p.key)) || dropped.has(numberOf(p.key))) continue;
    made.set(p.key, p);
  }
  const kit = new Set(projects.filter(byReelKit).map((p) => p.key));
  const open = (key) => (named
    ? { do: "run", label: WORDS.open, run: key === "main" ? ["app", id, "--json"] : ["app", id, "reel", String(numberOf(key)), "--json"], say: WORDS.openIn(name) }
    : { do: "say", label: WORDS.open, say: WORDS.openIn(name) });
  const rows = [...made].map(([key, p]) => ({ n: numberOf(key), words: partWords(key, exported.get(key) || ""), action: openable(p) ? open(key) : null }));
  for (const r of reels) {
    const key = `reel ${r.n}`;
    if ((r.status === "candidate" || r.status === "picked") && !made.has(key) && !kit.has(key) && !rows.some((row) => row.n === r.n)) {
      rows.push({ n: r.n, words: WORDS.reelSuggested(r.n), action: { do: "say", label: WORDS.makeReel, say: WORDS.makeReelSay(r.n, name) } });
    }
  }
  return rows.sort((a, b) => a.n - b.n).map(({ words, action }) => ({ words, action }));
}

/** The REEL KIT section (5.1): each edit as the guide reads it (edit.js guideReelKit, guide.js reelKitEdits: { key, state, … }), by its part
    and its stage's row words ("Main video · Reel Kit: your turn"); a state the library has no stage for is one that can't be read. */
export function reelKitRows(edits) {
  return (Array.isArray(edits) ? edits : [])
    .filter((e) => e !== null && typeof e === "object" && (e.key === "main" || REEL_KEY.test(String(e.key))))
    .map((e) => {
      const stage = Object.hasOwn(STAGES, `reel-kit-${e.state}`) ? STAGES[`reel-kit-${e.state}`] : STAGES["reel-kit-unread"];
      return { words: lineOf({ stage: partWords(e.key), detail: stage.words }) };
    });
}

/** The BRIMM OPS section (5.1, until L6): the hand-off's day and revision, "waiting in BRIMM Ops", as the `ops` stage words them; and her
    note in the guide (guide-note.js, `note`: { kind, step, revision }) as how many of BRIMM Ops' steps for the hand-off's `kind` (its
    "finished", "raw", "short video" or "session", kept by the note as guide.js noteKindOf says) she told the guide are done: only a note of
    that kind counts, a session's "withdrawn" as its first step (as guide.js notedStep counts it), and only while it is of the revision handed
    off (a newer one is taken again from the first step). Gives { words, note }. */
export function opsOf({ day = "", revision, kind, note = null } = {}) {
  const family = noteKindOf(kind);
  const steps = typeof family === "string" && family !== "withdrawal" && Object.hasOwn(OPS, family) ? OPS[family] : null;
  const ours = steps && note !== null && typeof note === "object" && note.kind === family;
  const step = ours && family === "session" && note.step === "withdrawn" ? "taken" : ours ? note.step : null;
  const done = step ? steps.indexOf(step) + 1 : 0;
  return { words: stageOf("ops", { day: day || undefined, revision }).words, note: done > 0 && note.revision === revision ? WORDS.opsNote(done, steps.length) : null };
}

// --- The line's notes (5.2 Output) ---

/** Each place the import looks in, in the words the library's notes say it by: never where it is, which would name a folder (the guide's
    chat says "your drop folder, Dropbox › …"). */
export const NOTE_PLACES = Object.freeze({ drop: "your drop folder", episodes: "BRIMM Video in Dropbox", downloads: "Downloads" });

/** The library line's notes (5.2 Output), what the guide's overview says under the drop folder's line, in the library's words, naming no folder
    and no log: first that Studio may not look in this Mac's drop folder (`dropUnreadable`, from the one reading of it that `drop` is counted
    from, for any error but its not being there), then the import's `finding` (access.js findingOf), by its place's NOTE_PLACES words and
    with no aside for Jason that names the log (accessLine's `paths` false), `switchName` and `name` as accessFinding words them. A new node is
    never said, whatever place it carries (as access.js saysInOverview); a finding about Downloads is, which the guide's overview leaves out:
    a refused Downloads leaves the exports' place out of the rows. */
export function notesOf({ dropUnreadable = false, finding = null, switchName = "its switches", name = "node" } = {}) {
  const notes = dropUnreadable ? [WORDS.dropUnreadable] : [];
  if (finding !== null && typeof finding === "object" && finding.kind !== "newNode") {
    const line = accessLine(finding, { placeWords: Object.hasOwn(NOTE_PLACES, finding.place) ? NOTE_PLACES[finding.place] : "", switchName, name, paths: false });
    if (line) notes.push(line);
  }
  return notes;
}

// --- Words (Appendix A, 5.1) ---

/** The library's other words, each on the approval list: the sentences that name a video (built here only, and sent in a row's `say`), the
    detail line's "recorded", the HYPERFRAMES, REEL KIT and BRIMM OPS sections' names (the window sets them in capitals), a HyperFrames
    project's words and actions, the name of a folder whose record cannot be read (nameOf), and what the sidebar box and `guide drop --json`
    say while a video waits in this Mac's drop folder (dropWaiting), or with no video, anything else but a dotfile (dropItems), or when Studio
    may not look in it (dropUnreadable), and the library line's errors (edit.js library): BRIMM Video's folder gone (dropboxGone), Episodes that
    cannot be read (episodesUnreadable, by its error's code) and anything else, said by its code alone as edit.js says it (stopped): none names a
    folder. And a row's details' (plan L1 Task 11): the foot's Play, a file's Show in Finder, and the BRIMM OPS section's note of how many of
    BRIMM Ops' steps she told the guide are done (opsNote), drafted for Jason's approval. And the Next box of a record that can't be read
    (askJason, Appendix A's "Ask Jason."; plan L1 Task 12): one a newer Studio made has none. And what `reveal` and `which --copy-only` reply
    while a folder of Episodes still arrives (stillArriving), and where a row's second line says its export was found (exportsFound). */
export const WORDS = Object.freeze({
  talk: (name) => `What's next for “${name}”?`,
  openIn: (name) => `Open “${name}” in HyperFrames`,
  recorded: (day) => `recorded ${day}`,
  hyperframes: "HyperFrames",
  reelKit: "Reel Kit",
  brimmOps: "BRIMM Ops",
  main: (day) => (day ? `Main video, exported ${day}` : "Main video"),
  reel: (n, day) => (day ? `Reel ${n}, exported ${day}` : `Reel ${n}`),
  reelSuggested: (n) => `Reel ${n} suggested by Claude, not made`,
  open: "Open",
  makeReel: "Make this Reel…",
  makeReelSay: (n, name) => `Make Reel ${n} of “${name}”`,
  unread: (day = "", mac = "") => (day ? `Video of ${day}${mac ? ` (${mac})` : ""}` : "Video"),
  dropWaiting: (n) => (n === 1 ? "1 video is waiting in your drop folder." : `${n} videos are waiting in your drop folder.`),
  dropItems: (n) => (n === 1 ? "1 item is waiting in your drop folder." : `${n} items are waiting in your drop folder.`),
  dropUnreadable: "This Mac does not let BRIMM Video Studio look in your drop folder. Allow it in System Settings, under Privacy & Security, Files and Folders, then ask again.",
  dropboxGone: "BRIMM Video's folder in Dropbox is not where this Mac's settings say it is. Check that Dropbox is open and signed in on this Mac.",
  episodesUnreadable: (code) => `BRIMM Video Studio could not look in BRIMM Video in Dropbox (${code || "an error"}). Ask Jason.`,
  stopped: (code) => `The work stopped (${code || "an error"}).`,
  play: "Play",
  archive: "Archive",
  free: "Free up space",
  showInFinder: "Show in Finder",
  // The jobs a FILES row offers that only the app runs (5.11; plan 2026-12-22 L4b, Task 6; filesAction).
  download: "Download",
  keepCloud: "Keep in the cloud only",
  copyTo: "Copy to…",
  moveToTrash: "Move to Trash…",
  deleteFromDropbox: "Delete from Dropbox…",
  // A recording she deleted from Dropbox is there again (plan L4c): the launch agent's notice.
  recordingBack: recordingBackWords,
  recordingDeleted: recordingDeletedWords,
  opsNote: (done, of) => `Steps done, as you told the guide: ${done} of ${of}`,
  askJason: "Ask Jason.",
  // What `library fetch` replies when it could not bring a record still arriving down from Dropbox (5.2 "Online-only"; plan L1 Task 13). The
  // window shows it on the row until its next look, which tries again.
  fetchFailed: "Couldn't bring this from Dropbox yet",
  // What `reveal` and `which --copy-only` reply for an answered video while a folder of Episodes is still arriving from Dropbox (edit.js unsureNow):
  // that folder may hold a version of it, a session, so nothing of it is shown until the folder is whole.
  stillArriving: "Dropbox is still bringing a video's record to this Mac: try again in a moment.",
  // Where an exported video's export was found, as a row's second line says it (lineDetail): in Downloads, or on this Mac, in the folder it picked.
  exportsFound: (place) => (place === "downloads" ? "found in Downloads" : "found on this Mac"),
  // The other places (5.7; plan L1 Task 22): the sidebar's words for two of them (HyperFrames' is `hyperframes`), a dated folder of the
  // transcript tool's by its day, as a Zoom call or a video, and a saved test recording by its day, never by a file's name.
  transcriptTool: "Transcript tool",
  testRecordings: "Test recordings",
  zoomCall: (day) => `Zoom call, ${day}`,
  videoDay: (day) => `Video, ${day}`,
  testRecording: (day) => `Test recording, ${day}`,
  // What every form of `library places` says to a chat's run (CLAUDECODE), so that no place's names come into a conversation (5.2 Form), and
  // what `library places hyperframes open` says of a key HyperFrames' projects folder no longer lists, or of a link.
  placesInChat: "Other places are shown only in the library window.",
  projectGone: "That project is no longer in HyperFrames' projects folder.",
});

/** The other places, read-only (5.7), in the sidebar's order, each by its id and its words: HyperFrames' projects folder, the transcript
    tool's folders, and the saved test recordings. `edit.js library places <id>` lists one; the library's line gives each that is on this
    Mac, with its count. */
export const OTHER_PLACES = Object.freeze([
  { id: "hyperframes", words: WORDS.hyperframes },
  { id: "transcripts", words: WORDS.transcriptTool },
  { id: "tests", words: WORDS.testRecordings },
].map((p) => Object.freeze(p)));

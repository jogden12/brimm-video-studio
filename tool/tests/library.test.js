// The library window's pure parts (spec 2026-12-16-library-window-design, 5.1, 5.2 and Appendix A): the stage table that gives every stage
// the guide can return its row words, its view and its button, and the library's own stages beside them. Every word it can give is held to
// the approval list, tests/fixtures/library-words.json, which Jason approves word for word.
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OPS, REEL_KIT_STATES, noteKindOf, opsNext } from "../guide.js";
import { FILES_JOBS, FOLDER_NAME, KINDS as KIND_WORDS, LIFECYCLE, OTHER_PLACES, REVEAL_ROLES, ROLES, RUNNABLE, STAGES, TRAILS, VIEWS, WORDS, archiveAction, buttonOf, countsOf, dayWords, dropKey, fileRow, filesAction, freeAction, isLibraryGated, kindWords, lengthWords, lineOf, macViewId, macViews, mayRun, nameOf, notesOf, opsOf, orderRows, otherMacStage, placeOf, playAction, projectRows, reelKitRows, revealAction, rowKey, stageOf, tileOf, trailFor, unreadName, viewsOf } from "../library.js";
import { statusFileName } from "../settings.js";
import { newPlannedEpisode } from "../episode.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const GUIDE_SOURCE = readFileSync(join(TOOL, "guide.js"), "utf8");
const APPROVAL = JSON.parse(readFileSync(join(TOOL, "tests", "fixtures", "library-words.json"), "utf8"));
const ENGINE = new Set(APPROVAL.engine);

// Every stage the guide can return, found as prompts.test.js finds them: each toDo("…") of guide.js, BRIMM Ops' steps, done, and each Reel
// Kit state's.
const STAGES_FOUND = [...new Set([...[...GUIDE_SOURCE.matchAll(/toDo\("([a-z0-9-]+)"/g)].map((m) => m[1]), "ops", "done", ...REEL_KIT_STATES.map((s) => `reel-kit-${s}`)])];
const OWN = ["done", "archived", "left-alone", "before-card", "newer", "unreadable", "record-arriving"];

/** A stage's step on the trail: one step, or one for each kind where the kinds differ (the ledger's F5). */
const isAt = (at) => (typeof at === "string" && at !== "") || (at !== null && typeof at === "object" && ["video", "session", "plan"].every((k) => typeof at[k] === "string" && at[k]));

/** A stage's row words with each marker left as its marker, as the approval list holds them. */
const MARKED = { mac: "<Mac>", day: "<day>", revision: "<n>" };
const wordsOf = (id) => (typeof STAGES[id].words === "function" ? STAGES[id].words(MARKED) : STAGES[id].words);

describe("the stage table", () => {
  it("covers every stage the guide can return, as prompts.test.js finds them", () => {
    assert.equal(STAGES_FOUND.length, 55);
    for (const id of STAGES_FOUND) {
      const stage = STAGES[id];
      assert.ok(stage, `${id} is in the table`);
      assert.ok(typeof wordsOf(id) === "string" && wordsOf(id).trim(), `${id} has row words`);
      assert.ok(LIFECYCLE.includes(stage.view), `${id}'s view ${stage.view} is a lifecycle view`);
      assert.notEqual(stage.button, undefined, `${id} has a button rule, or null`);
      assert.ok(isAt(stage.at), `${id} has its step on the trail, one or one for each kind`);
    }
  });

  it("covers the library's own stages", () => {
    for (const id of OWN) {
      assert.ok(STAGES[id], `${id} is in the table`);
      assert.ok(wordsOf(id).trim(), `${id} has row words`);
      assert.ok(STAGES[id].view === null || id === "archived" || LIFECYCLE.includes(STAGES[id].view), `${id}'s view is a lifecycle view or none`);
      assert.notEqual(STAGES[id].button, undefined);
      assert.ok(isAt(STAGES[id].at), `${id} has its step on the trail`);
    }
    // Made by a newer Studio, or from before the card: in All and its Mac's view only.
    assert.equal(stageOf("newer").view, null);
    assert.equal(stageOf("before-card").view, null);
    assert.equal(stageOf("left-alone").view, "left");
    assert.equal(stageOf("unreadable").words, "Record can't be read");
    assert.equal(stageOf("record-arriving").words, "Arriving from Dropbox…");
    assert.equal(stageOf("record-arriving").view, "progress");
  });

  it("lists the views in sidebar order, each with its empty line", () => {
    assert.deepEqual(VIEWS.map((v) => v.id), ["waiting", "progress", "handed", "planned", "sessions", "left", "archived", "all"]);
    assert.deepEqual(LIFECYCLE, ["waiting", "progress", "handed", "planned", "left"]);
    assert.deepEqual(VIEWS.map((v) => v.words), ["Waiting on you", "In progress", "Handed off", "Planned", "Sessions", "Left alone", "Archived", "All"]);
    assert.equal(VIEWS.find((v) => v.id === "archived").empty, "Nothing archived.");
    assert.equal(VIEWS.find((v) => v.id === "all").empty, "No videos yet. Drop one here, or choose Add videos.");
    // All's empty line from L2 is in engine, approved by Jason (18 Dec 2026), and the L1 line is gone from the list.
    assert.ok(ENGINE.has("No videos yet. Drop one here, or choose Add videos."));
    assert.ok(!ENGINE.has("No videos yet. Put a video in your drop folder and it shows here."));
    assert.equal(VIEWS.find((v) => v.id === "waiting").empty, "Nothing is waiting on you.");
    for (const view of VIEWS) assert.ok(view.empty, `${view.id} has its empty line`);
  });

  it("puts Appendix A's stages where it says", () => {
    assert.equal(stageOf("exported").view, "waiting");
    assert.equal(stageOf("exported").words, "Exported");
    assert.deepEqual(stageOf("ops", { day: "15 Dec", revision: 2 }), { id: "ops", words: "Handed off 15 Dec · revision 2 · waiting in BRIMM Ops", view: "handed" });
    assert.equal(stageOf("film").view, "planned");
    assert.equal(stageOf("film").words, "Planned");
    assert.equal(stageOf("conflicted").words, "Dropbox kept two copies");
    assert.equal(stageOf("conflicted").view, "waiting");
    assert.equal(stageOf("done").view, "handed");
    // Every item decided, its hand-off still to write: hers to do, by saying "done" (guide.js session-done). Claude's call, for Jason to
    // overturn, departing from Appendix A's "done, session-done | Done | Handed off".
    assert.deepEqual(stageOf("session-done"), { id: "session-done", words: "Session: your choice", view: "waiting" });
    assert.equal(STAGES["session-done"].at, "Chosen");
    assert.equal(stageOf("waiting").words, "Needs your answer");
    assert.equal(stageOf("importing").words, "Importing…");
    assert.equal(stageOf("arriving").words, "Arriving…");
    assert.equal(stageOf("in-app").view, "progress");
    assert.equal(stageOf("reel-kit-opened").words, "Open in HyperFrames");
    assert.equal(stageOf("reel-kit-opened").view, "waiting");
    assert.equal(stageOf("reel-kit-working").words, "Reel Kit: working");
    assert.equal(stageOf("reel-kit-storyboard").words, "Reel Kit: your turn");
    assert.equal(stageOf("reel-kit-render-failed").words, "Reel Kit: stopped");
    assert.equal(stageOf("answering-elsewhere", { mac: "Mac Studio" }).words, "Being answered on the Mac Studio");
    assert.equal(stageOf("open-elsewhere", { mac: "Sallie's laptop" }).words, "Open on Sallie's laptop");
    assert.equal(stageOf("on-other-mac", { otherMac: "Mac Studio" }).words.startsWith("On the Mac Studio"), true);
    assert.equal(stageOf("clip-next").words, "Ready to edit or hand off");
    assert.equal(stageOf("session-choice").words, "Session: your choice");
    assert.equal(stageOf("session-off").words, "Session: readings are off here");
    // The buttons the table names (Task 7 builds them).
    assert.deepEqual(STAGES.waiting.button, { label: "Answer…", say: "What's waiting?" });
    assert.deepEqual(STAGES["in-app"].button, { label: "Open in HyperFrames", run: ["app"] });
    assert.deepEqual(STAGES.ops.button, { label: "Open BRIMM Ops", run: ["guide", "ops"] });
    assert.deepEqual(STAGES["session-choice"].button, { label: "Talk to Claude", lead: true });
    assert.equal(STAGES["app-off"].button, null);
    assert.deepEqual(STAGES["session-done"].button, { label: "Talk to Claude", lead: true });
  });

  it("never offers Hand it off… for a session's stage", () => {
    for (const id of Object.keys(STAGES).filter((s) => s.startsWith("session-"))) assert.notEqual(STAGES[id].button?.label, "Hand it off…", id);
  });

  it("never puts another Mac's video in Waiting on you", () => {
    const waiting = Object.keys(STAGES).filter((id) => STAGES[id].view === "waiting");
    assert.ok(waiting.length > 20);
    for (const id of waiting) {
      const there = stageOf(id, { otherMac: "Mac Studio", day: "15 Dec", revision: 2 });
      assert.equal(there.view, "progress", id);
      assert.ok(there.words.endsWith(" · on the Mac Studio"), `${id}: ${there.words}`);
      assert.equal(there.words, `${stageOf(id, { day: "15 Dec", revision: 2 }).words} · on the Mac Studio`);
    }
    // Every other view stays as it is, the Mac said after the stage's words.
    assert.deepEqual(stageOf("in-app", { otherMac: "Sallie's laptop" }), { id: "in-app", words: "In HyperFrames · on Sallie's laptop", view: "progress" });
    assert.equal(stageOf("done", { otherMac: "Mac Studio" }).view, "handed");
    assert.equal(stageOf("film", { otherMac: "Mac Studio" }).view, "planned");
    assert.equal(stageOf("newer", { otherMac: "Mac Studio" }).view, null);
  });

  it("leaves out a fact it was not given, never saying undefined", () => {
    assert.equal(stageOf("ops").words, "Handed off · waiting in BRIMM Ops");
    assert.equal(stageOf("ops", { day: "15 Dec" }).words, "Handed off 15 Dec · waiting in BRIMM Ops");
    assert.equal(stageOf("ops", { revision: 2 }).words, "Handed off · revision 2 · waiting in BRIMM Ops");
    assert.equal(stageOf("ops", { day: "", revision: null }).words, "Handed off · waiting in BRIMM Ops");
    assert.equal(stageOf("answering-elsewhere").words, "Being answered on another Mac");
    assert.equal(stageOf("open-elsewhere").words, "Open on another Mac");
    assert.equal(stageOf("on-other-mac").words, "On another Mac");
    for (const id of Object.keys(STAGES)) {
      const { words } = stageOf(id);
      assert.doesNotMatch(words, /undefined|NaN|null|^\s|\s$|\s{2}/, `${id}: "${words}"`);
      assert.ok(ENGINE.has(words) || (ENGINE.has("another Mac") && ENGINE.has(words.replace("another Mac", "<Mac>"))), `${id}'s words "${words}" are in the approval list`);
    }
  });

  it("refuses a stage it does not know", () => {
    assert.throws(() => stageOf("no-such-stage"), /no-such-stage/);
  });

  it("uses only words in the approval list", () => {
    assert.equal(APPROVAL.status, "approved by Jason word for word, 17 Dec 2026; L2's lines 18 Dec 2026; L3's lines 22 Dec 2026; L4a's lines 22 Dec 2026; L4b-1's lines 23 Dec 2026; L4b-2's lines 23 Dec 2026; L4c's lines 23 Dec 2026; L5's lines 24 Dec 2026");
    assert.ok(Array.isArray(APPROVAL.window));
    // A line awaiting his word (plan L3, Task 0) is a line of some section, word for word, marker in place: L4b's, until he has approved them (plan L4b, Task 1).
    assert.ok(Array.isArray(APPROVAL.pending));
    const sectioned = new Set(Object.entries(APPROVAL).filter(([key]) => key !== "status" && key !== "pending").flatMap(([, section]) => (Array.isArray(section) ? section : Object.values(section))));
    for (const line of APPROVAL.pending) {
      assert.equal(typeof line, "string", "each pending entry is a line");
      assert.ok(sectioned.has(line), `"${line}" is in some section`);
    }
    // The dropbox section (plan L3, "Words for Jason's approval"): each line by its key, a marker kept in place.
    const DROPBOX_KEYS = ["wordWaiting", "rootGone", "help", "given", "givenAfter", "current", "lapsed", "none", "unread", "conflicted", "takenBack", "notClaude", "noRoot", "notWritten", "noteSoon", "noteSoonOne", "noteLapsed", "noteNone"];
    assert.ok(APPROVAL.dropbox !== null && typeof APPROVAL.dropbox === "object" && !Array.isArray(APPROVAL.dropbox), "dropbox is keyed");
    assert.deepEqual(Object.keys(APPROVAL.dropbox), DROPBOX_KEYS);
    for (const [key, line] of Object.entries(APPROVAL.dropbox)) {
      assert.equal(typeof line, "string", key);
      assert.doesNotMatch(line, /undefined|NaN|^\s|\s$|\s{2}/, key);
    }
    assert.equal(APPROVAL.dropbox.given, "Recorded: Dropbox's AI features are off, and only you and Sallie can open the episode folders. Good until <date>.");
    assert.equal(APPROVAL.dropbox.notWritten, "It could not be written (<code>). Nothing changed.");
    assert.equal(APPROVAL.dropbox.noteSoon, "Note: Jason's Dropbox check lapses in <n> days.");
    assert.equal(APPROVAL.dropbox.noteSoonOne, "Note: Jason's Dropbox check lapses in 1 day.");
    assert.equal(new Set(APPROVAL.pending).size, APPROVAL.pending.length, "each pending line once");
    // The files section (plan L4b, Task 1): what the scripts only the app runs say.
    assert.ok(Array.isArray(APPROVAL.files) && APPROVAL.files.length > 0, "the list has a files section");
    assert.equal(new Set(APPROVAL.files).size, APPROVAL.files.length, "each files line once");
    for (const line of APPROVAL.files) assert.doesNotMatch(line, /undefined|NaN|^\s|\s$|\s{2}/, line);
    for (const line of ["<name> is on this Mac now.", "<name> is kept in the cloud only now.", "Copied <name>.", "That can't be done with <name> now. Look again at the list."]) assert.ok(APPROVAL.files.includes(line), line);
    for (const id of Object.keys(STAGES)) {
      assert.ok(ENGINE.has(wordsOf(id)), `${id}'s words "${wordsOf(id)}" are in the approval list`);
      const button = STAGES[id].button;
      if (!button) continue;
      assert.ok(ENGINE.has(button.label), `${id}'s button "${button.label}" is in the approval list`);
      if (button.say) assert.ok(ENGINE.has(button.say), `${id}'s sentence "${button.say}" is in the approval list`);
    }
    // Another Mac's video: the stage's words, then the Mac, part by part.
    const there = stageOf("in-app", { otherMac: "Sallie's laptop" }).words.split(" · ");
    assert.ok(ENGINE.has(there[1].replace("Sallie's laptop", "<Mac>")), `"${there[1]}" is in the approval list`);
    for (const view of VIEWS) {
      assert.ok(ENGINE.has(view.words), `"${view.words}" is in the approval list`);
      assert.ok(ENGINE.has(view.empty), `"${view.empty}" is in the approval list`);
    }
    assert.ok(!APPROVAL.engine.some((w) => /undefined|NaN/.test(w)));
  });

  it("has no line waiting for Jason's word: it fails, by design, for as long as one does", () => {
    // What keeps unapproved words from being merged. New lines wait in `pending` until he approves them, before the pull request (plan L4b, Tasks 8
    // and 13): it passes once the list is emptied on his word, and is never made weaker.
    assert.deepEqual(APPROVAL.pending, []);
  });
});

// Task 7: the name rule, tiles, the line, places, the trail and the buttons. ZZCLIENTZZ stands for a client's name: it is in every file name,
// folder name and session name below, and no word the library makes may hold it.
const ANSWERED = Object.freeze({ id: "e-20261212-aaaaaa", kind: "short video", label: "Video of 12 Dec, 10:42 (Mac Studio)", video: { file: "ZZCLIENTZZ holiday.mov" }, name: { text: "Holiday hours", placeholder: false }, answer: { state: "answered" } });
const WAITING = Object.freeze({ id: "e-20261214-bbbbbb", kind: null, label: "Video of 14 Dec, 10:42 (Mac Studio)", video: { file: "ZZCLIENTZZ.mov" }, name: { text: "ZZCLIENTZZ", placeholder: true }, answer: { state: "waiting" } });
const LEFT = Object.freeze({ ...WAITING, answer: { state: "not for brimm-video" } });
const SESSION = Object.freeze({ id: "e-20261212-cccccc", kind: "session", label: "Session, 2026-12-12", video: { file: "ZZCLIENTZZ call.mp4" }, name: { text: "ZZCLIENTZZ coaching" }, session: { cleared: null } });
const CLEARED = Object.freeze({ ...SESSION, session: { cleared: { confirmed: "dialog" } } });
/** A cleared session as edit.js writes it (`kind … --clear-session`, edit.js kind): its kind is what the video really is, never "session"
    (CLEAR_BY_KIND), and its mark says what it was cleared to. Only its mark says it was a session. */
const CLEARED_AS_WRITTEN = Object.freeze({ ...SESSION, kind: "finished", session: { marked: "2026-12-12T10:00:00-05:00", on: "Mac Studio", teachings: null, cleared: { at: "2026-12-12T11:00:00-05:00", on: "Mac Studio", to: "finished", confirmed: "dialog" } } });
const PLAN = Object.freeze({ ...newPlannedEpisode({ id: "e-20261104-3fa9c1", machine: "Mac Studio", at: "2026-11-04T09:12:00-05:00", title: "Too many SKUs", route: "script", voice: null, writer: { commit: "c709b57", on: "Mac Studio" } }), rev: 1 });
const BY_FILE = Object.freeze({ ...ANSWERED, video: { file: "IMG_1234.mov" }, name: { text: "IMG_1234", placeholder: false }, app: { projects: [] } });
const KNOWN = new Set([statusFileName("Mac Studio"), statusFileName("Sallie's laptop")]);
const KINDS = ["video", "session", "plan"];
const GB = Math.round(1.2 * 1024 ** 3);

describe("the name rule", () => {
  it("names a session by its label even when she gave it a name", () => {
    assert.equal(nameOf({ kind: "video", record: { label: "Session, 2026-12-12", name: { text: "ZZCLIENTZZ coaching" }, kind: "session" } }), "Session, 2026-12-12");
    assert.equal(nameOf({ kind: "video", record: SESSION }), "Session, 2026-12-12");
    assert.equal(nameOf({ kind: "video", record: CLEARED }), "Session, 2026-12-12", "a cleared session too");
    assert.equal(nameOf({ kind: "video", record: CLEARED_AS_WRITTEN }), "Session, 2026-12-12", "a cleared session as edit.js writes it, of kind finished");
    const { label, ...unlabelled } = CLEARED_AS_WRITTEN;
    assert.equal(nameOf({ kind: "video", record: unlabelled }), "a client or group session (cccccc)", "and with no label, as gate.js names a session");
  });

  it("names each kind by the rule", () => {
    assert.equal(nameOf({ kind: "plan", record: PLAN }), "Too many SKUs", "a plan: its title");
    assert.equal(nameOf({ kind: "video", record: CLEARED }), "Session, 2026-12-12", "a session: its label");
    assert.equal(nameOf({ kind: "video", record: ANSWERED, held: true }), "Video of 12 Dec, 10:42 (Mac Studio)", "held beside a session: its label");
    assert.equal(nameOf({ kind: "video", record: WAITING }), "Video of 14 Dec, 10:42 (Mac Studio)", "another gated video: gatedName");
    assert.equal(nameOf({ kind: "video", record: LEFT }), "Video of 14 Dec, 10:42 (Mac Studio)", "left alone: gatedName");
    assert.equal(nameOf({ kind: "video", record: ANSWERED }), "Holiday hours", "any other: shownName");
    assert.equal(nameOf({ kind: "unread", folder: "2026-12-12 ZZCLIENTZZ holiday (Mac Studio)", knownMacs: KNOWN }), "Video of 2026-12-12 (Mac Studio)", "unread: its day and Mac");
    assert.equal(nameOf({ kind: "drop", video: "ZZCLIENTZZ.mov", bytes: GB }), "a video of 1.2 GB", "a drop file: unlabelled");
    assert.equal(nameOf({ kind: "drop", video: "ZZCLIENTZZ.mov" }), "a video", "a drop file with no size");
    // Without a label, a session and a held video fall back as gate.js names them, never by their own name.
    const { label, ...unlabelled } = SESSION;
    assert.equal(nameOf({ kind: "video", record: unlabelled }), "a client or group session (cccccc)");
    const { label: l2, ...plain } = ANSWERED;
    assert.equal(nameOf({ kind: "video", record: plain, held: true }), "a video (aaaaaa)");
    assert.throws(() => nameOf({ kind: "no-such-kind" }), /no-such-kind/);
  });

  it("names an unread folder by its day alone when its bracket is no Mac Studio knows", () => {
    assert.equal(nameOf({ kind: "unread", folder: "2026-12-12 Call (ZZCLIENTZZ)", knownMacs: KNOWN }), "Video of 2026-12-12");
    assert.equal(nameOf({ kind: "unread", folder: "2026-12-12 ZZCLIENTZZ (Mac Studio) (Jason's conflicted copy 2026-12-12)", knownMacs: KNOWN }), "Video of 2026-12-12");
    // One Mac spelled two ways is one Mac, by statusFileName; the folder's own spelling is said.
    assert.equal(nameOf({ kind: "unread", folder: "2026-12-12 ZZCLIENTZZ (Sallie’s laptop)-2", knownMacs: KNOWN }), "Video of 2026-12-12 (Sallie’s laptop)");
    assert.equal(nameOf({ kind: "unread", folder: "2026-12-12 ZZCLIENTZZ (Mac Studio)" }), "Video of 2026-12-12", "no Mac known: the day alone");
    assert.equal(nameOf({ kind: "unread", folder: "2026-12-12 ZZCLIENTZZ" }), "Video of 2026-12-12");
    assert.equal(nameOf({ kind: "unread", folder: ".DS_Store", knownMacs: KNOWN }), "Video");
    assert.equal(nameOf({ kind: "unread", folder: "ZZCLIENTZZ (Mac Studio)", knownMacs: KNOWN }), "Video");
  });

  it("keeps edit.js's words for an episode whose record cannot be read", () => {
    assert.equal(unreadName("2026-10-20 Pricing talk (Mac Studio)"), "an episode of 2026-10-20 from the Mac Studio whose record cannot be read");
    assert.equal(unreadName("2026-10-20 Pricing talk (Sallie's laptop)-2"), "an episode of 2026-10-20 from Sallie's laptop whose record cannot be read");
    assert.equal(unreadName("not a folder of ours"), "an episode whose record cannot be read");
    assert.ok(FOLDER_NAME.test("2026-10-20 Pricing talk (Mac Studio)"));
  });

  it("gates every session, cleared or not, and parts and held versions", () => {
    assert.equal(isLibraryGated(SESSION), true);
    assert.equal(isLibraryGated(CLEARED), true, "a cleared session, which gate.js passes");
    assert.equal(isLibraryGated(CLEARED_AS_WRITTEN), true, "a cleared session as edit.js writes it, of kind finished, which gate.js passes");
    assert.equal(isLibraryGated({ ...ANSWERED, session: null }), false, "a video with no mark is no session");
    assert.equal(isLibraryGated(WAITING), true);
    assert.equal(isLibraryGated(LEFT), true);
    assert.equal(isLibraryGated(ANSWERED, { held: true }), true);
    assert.equal(isLibraryGated(ANSWERED, { part: true }), true);
    assert.equal(isLibraryGated(ANSWERED), false);
    assert.equal(isLibraryGated(ANSWERED, { held: false, part: false }), false);
    assert.equal(isLibraryGated(PLAN), false);
  });
});

describe("tiles, lengths and the line", () => {
  it("gives ? for unanswered, S for a session or held, else the length", () => {
    assert.deepEqual(tileOf({ gated: true, session: false, seconds: 48 }), { kind: "unanswered", words: "?" });
    assert.deepEqual(tileOf({ gated: true, session: true, seconds: 3120 }), { kind: "session", words: "S" });
    assert.deepEqual(tileOf({ gated: false, session: true, seconds: 48 }), { kind: "session", words: "S" });
    assert.deepEqual(tileOf({ gated: false, session: false, seconds: 48 }), { kind: "length", words: "0:48" });
    assert.equal(lengthWords(48), "0:48");
    assert.equal(lengthWords(845), "14:05");
    assert.equal(lengthWords(3730), "1:02:10");
    assert.equal(lengthWords(59.6), "1:00");
    assert.equal(lengthWords(11.878), "0:12");
  });

  it("leaves a missing length or size out of the tile and the line, never NaN, 0:00 or undefined", () => {
    for (const seconds of [null, undefined, Number.NaN, 0, -3, Infinity, "48"]) {
      assert.equal(lengthWords(seconds), "", String(seconds));
      assert.deepEqual(tileOf({ gated: false, session: false, seconds }), { kind: "length", words: "" }, String(seconds));
      const line = lineOf({ stage: "Exported", detail: lengthWords(seconds), place: undefined, kind: "Short video" });
      assert.equal(line, "Exported · Short video", String(seconds));
      assert.doesNotMatch(line, /NaN|0:00|undefined|null/);
    }
    assert.deepEqual(tileOf({ gated: false, session: false }), { kind: "length", words: "" });
    assert.equal(lineOf({ stage: "Exported", detail: "found in Downloads", place: "", kind: "short video" }), "Exported · found in Downloads · short video");
    assert.equal(lineOf({ stage: "Exported", detail: null, place: "This Mac", kind: "" }), "Exported · This Mac");
    assert.equal(lineOf({ stage: "Needs your answer", detail: "  ", place: null }), "Needs your answer");
    assert.equal(lineOf({}), "");
  });

  it("says a kind once: one the stage's words already say is left out", () => {
    assert.equal(lineOf({ stage: "Session: your choice", kind: kindWords("session", { inLine: true }) }), "Session: your choice");
    assert.equal(lineOf({ stage: "Session: readings are off here", kind: "session" }), "Session: readings are off here");
    assert.equal(lineOf({ stage: "Held beside a session", kind: "session" }), "Held beside a session");
    assert.equal(lineOf({ stage: "Claude is reading", kind: "session" }), "Claude is reading · session");
    assert.equal(lineOf({ stage: "Session: your choice · on Sallie's laptop", kind: "session" }), "Session: your choice · on Sallie's laptop");
    assert.equal(lineOf({ stage: "Exported", kind: "short video" }), "Exported · short video");
    // Only a whole word counts: "sessions" says no "session".
    assert.equal(lineOf({ stage: "No sessions", kind: "session" }), "No sessions · session");
  });
});

describe("places and roles", () => {
  it("words each place, and another Mac as Studio speaks it", () => {
    assert.equal(placeOf("here"), "This Mac");
    assert.equal(placeOf("dropbox"), "Dropbox");
    assert.equal(placeOf("dropbox", { cloud: true }), "Dropbox", "the cloud mark is the window's, not a word");
    assert.equal(placeOf("downloads"), "Downloads");
    assert.equal(placeOf("other", { mac: "Mac Studio" }), "On the Mac Studio");
    assert.equal(placeOf("other", { mac: "Sallie's laptop" }), "On Sallie's laptop");
    assert.equal(placeOf("other"), "On another Mac");
    assert.equal(placeOf("missing"), "Missing");
    assert.equal(placeOf("arriving"), "Arriving from Dropbox…");
    // A file she moved to the Trash (plan L4b, Task 9): its line waits for Jason's word.
    assert.equal(placeOf("trash"), "In the Trash");
    assert.ok(ENGINE.has("In the Trash"), "In the Trash is in the approval list");
    // A recording she deleted from Dropbox (plan L4c, Task 1): its line waits for Jason's word.
    assert.equal(placeOf("deleted"), "Deleted");
    assert.throws(() => placeOf("nowhere"), /nowhere/);
  });

  it("lists the eight roles in the FILES table's order", () => {
    assert.deepEqual(ROLES.map((r) => r.id), ["original", "recording", "copy", "words", "exports", "record", "poster", "final"]);
    assert.deepEqual(ROLES.map((r) => r.words), ["Original", "Recording, for editing", "Copy for HyperFrames", "Words and captions", "Exports", "Record", "Poster", "Final video and hand-off"]);
  });
});

describe("the trail", () => {
  it("marks done, now and later along the trail", () => {
    assert.deepEqual(trailFor("video", "Exported"), [
      { words: "Imported", state: "done" }, { words: "Answered", state: "done" }, { words: "Read", state: "done" }, { words: "Named", state: "done" },
      { words: "In HyperFrames", state: "done" }, { words: "Exported", state: "now" }, { words: "Handed off", state: "later" }
    ]);
    assert.deepEqual(trailFor("video", "Imported").map((s) => s.state), ["now", "later", "later", "later", "later", "later", "later"]);
    assert.deepEqual(trailFor("session", "Chosen"), [
      { words: "Imported", state: "done" }, { words: "Answered", state: "done" }, { words: "Read", state: "done" }, { words: "Chosen", state: "now" }, { words: "Handed off", state: "later" }
    ]);
    assert.deepEqual(trailFor("plan", "Planned").map((s) => [s.words, s.state]), [["Planned", "now"], ["Filmed", "later"], ["In HyperFrames", "later"], ["Exported", "later"], ["Handed off", "later"]]);
    // Handed off is the end of every trail: nothing on it is left to do.
    for (const kind of KINDS) assert.ok(trailFor(kind, "Handed off").every((s) => s.state === "done"), kind);
    assert.deepEqual(TRAILS.video, ["Imported", "Answered", "Read", "Named", "In HyperFrames", "Exported", "Handed off"]);
  });

  it("gives every stage, for every kind, exactly one now, or every step done once it is handed off", () => {
    for (const id of Object.keys(STAGES)) {
      for (const kind of KINDS) {
        const trail = trailFor(kind, STAGES[id].at);
        assert.deepEqual(trail.map((s) => s.words), TRAILS[kind], `${id}, ${kind}`);
        const now = trail.filter((s) => s.state === "now").length;
        if (id === "done" || id === "ops") assert.ok(trail.every((s) => s.state === "done"), `${id}, ${kind}: all done`);
        else assert.equal(now, 1, `${id}, ${kind}: one now`);
      }
    }
    // Where the kinds differ the step is the kind's own: a plan's conflict is before its footage, a session open elsewhere is answered.
    assert.equal(trailFor("plan", STAGES.conflicted.at).find((s) => s.state === "now").words, "Planned");
    assert.equal(trailFor("session", STAGES["open-elsewhere"].at).find((s) => s.state === "now").words, "Answered");
    // A step the kind's trail does not have stands at the last step it has before it.
    assert.equal(trailFor("plan", "Read").find((s) => s.state === "now").words, "Filmed");
    assert.equal(trailFor("session", "Exported").find((s) => s.state === "now").words, "Chosen");
    assert.equal(trailFor("video", "Planned").find((s) => s.state === "now").words, "Imported");
    assert.throws(() => trailFor("drop", "Imported"), /drop/);
    assert.throws(() => trailFor("video", "Posted"), /Posted/);
  });
});

describe("the buttons", () => {
  const facts = (over = {}) => ({ id: ANSWERED.id, name: "Holiday hours", gated: false, session: false, here: true, otherMac: "", record: ANSWERED, ...over });

  it("copies What's waiting? for Answer…, and names a gated video by its label only", () => {
    assert.deepEqual(buttonOf("waiting", facts({ id: WAITING.id, name: WAITING.label, gated: true, record: WAITING })), { do: "say", label: "Answer…", say: "What's waiting?" });
    assert.deepEqual(buttonOf("spellings", facts()), { do: "say", label: "Check spellings", say: "What did Claude find in “Holiday hours”?" });
    assert.deepEqual(buttonOf("name", facts()), { do: "say", label: "Name…", say: "Give “Holiday hours” its name" });
    assert.deepEqual(buttonOf("exported", facts()), { do: "say", label: "Hand it off…", say: "Hand off “Holiday hours”" });
    assert.deepEqual(buttonOf("reading-failed", facts()), { do: "say", label: "Talk to Claude", say: "What's next for “Holiday hours”?" });
    assert.deepEqual(buttonOf("session-choice", facts({ id: SESSION.id, name: SESSION.label, gated: true, session: true, record: SESSION })), { do: "say", label: "Talk to Claude", say: "What's next for “Session, 2026-12-12”?" });
    assert.deepEqual(buttonOf("session-choice", facts({ id: SESSION.id, name: SESSION.label, gated: true, session: true, record: SESSION, lead: "Get its teachings" })), { do: "say", label: "Talk to Claude", say: "Get its teachings" }, "the stage's lead prompt, as cardFor gives it");
    assert.equal(buttonOf("reading", facts()), null);
    assert.equal(buttonOf("spellings", facts({ name: "Price $& $1 more" })).say, "What did Claude find in “Price $& $1 more”?", "a name is put in as it is");
    for (const id of Object.keys(STAGES)) {
      for (const record of [SESSION, CLEARED, WAITING]) {
        const button = buttonOf(id, facts({ id: record.id, name: record.label, gated: true, session: record.kind === "session", record }));
        assert.doesNotMatch(JSON.stringify(button), /ZZCLIENTZZ/, `${id}: ${JSON.stringify(button)}`);
      }
    }
  });

  it("never offers Hand it off… for a session", () => {
    for (const id of Object.keys(STAGES)) {
      const button = buttonOf(id, facts({ id: SESSION.id, name: SESSION.label, gated: true, session: true, record: SESSION }));
      assert.ok(!button || !button.label.startsWith("Hand"), `${id}: ${button?.label}`);
    }
    assert.deepEqual(buttonOf("exported", facts({ session: true, gated: true })), { do: "say", label: "Talk to Claude", say: "What's next for “Holiday hours”?" });
  });

  it("never offers Open in HyperFrames for a gated or another Mac's video", () => {
    // A run carries the sentence the window copies instead when its reply asks her something (5.4: `app` asking a project's name).
    assert.deepEqual(buttonOf("open-app", facts()), { do: "run", label: "Open in HyperFrames", run: ["app", ANSWERED.id, "--json"], say: "Open “Holiday hours” in HyperFrames" });
    assert.deepEqual(buttonOf("in-app", facts()), { do: "run", label: "Open in HyperFrames", run: ["app", ANSWERED.id, "--json"], say: "Open “Holiday hours” in HyperFrames" });
    for (const id of ["open-app", "in-app"]) {
      assert.deepEqual(buttonOf(id, facts({ gated: true, name: ANSWERED.label })), { do: "say", label: "Talk to Claude", say: "What's next for “Video of 12 Dec, 10:42 (Mac Studio)”?" }, `${id}, gated`);
      assert.equal(buttonOf(id, facts({ otherMac: "Mac Studio" })), null, `${id}, another Mac's`);
      assert.equal(buttonOf(id, facts({ here: false })).do, "say", `${id}, not here`);
      assert.equal(buttonOf(id, facts({ id: null })).do, "say", `${id}, no id`);
    }
    // Another Mac's video has nothing to do on this Mac: no button at all (Appendix A).
    for (const id of Object.keys(STAGES)) assert.equal(buttonOf(id, facts({ otherMac: "Sallie's laptop" })), null, id);
  });

  it("says Open “<name>” in HyperFrames for a video still named by its file", () => {
    assert.deepEqual(buttonOf("open-app", facts({ id: BY_FILE.id, name: "IMG_1234", record: BY_FILE })), { do: "say", label: "Open in HyperFrames", say: "Open “IMG_1234” in HyperFrames" });
    assert.deepEqual(buttonOf("ops", facts()), { do: "run", label: "Open BRIMM Ops", run: ["guide", "ops", "--json"], say: "What's next for “Holiday hours”?" });
  });

  it("gives only runs the window may run", () => {
    for (const id of Object.keys(STAGES)) {
      for (const over of [{}, { record: BY_FILE }, { gated: true }, { session: true }, { here: false }]) {
        const button = buttonOf(id, facts(over));
        if (button?.do === "run") assert.ok(mayRun(button.run), `${id}: ${button.run.join(" ")}`);
        // A run carries a sentence too, which the window copies when the command's reply asks her something (5.4); a sentence runs nothing.
        if (button) assert.ok(button.do === "run" ? Array.isArray(button.run) && typeof button.say === "string" && button.say !== "" : typeof button.say === "string" && button.say && !("run" in button), id);
      }
    }
  });

  it("allows only the window's commands", () => {
    assert.equal(mayRun(["app", "x", "--json"]), true);
    assert.equal(mayRun(["app", "x", "reel", "2", "--json"]), true);
    assert.equal(mayRun(["which", "x", "--copy-only", "--json"]), true);
    for (const role of ["recording", "original", "copy", "final"]) assert.equal(mayRun(["reveal", "x", role, "--json"]), true, role);
    assert.equal(mayRun(["guide", "ops", "--json"]), true);
    assert.equal(mayRun(["guide", "drop", "--json"]), true);
    assert.equal(mayRun(["library", "fetch", "a-0f3c9e21b7d4", "--json"]), true);
    assert.equal(mayRun(["library", "places", "hyperframes", "open", "k-12ab", "--json"]), true);
    assert.equal(mayRun(["free", "e-20261014-3fa9c1", "--json"]), true);
    for (const run of [
      ["free", "x"], ["free", "x", "library", "--json"], ["free", "--json"], ["trash", "y", "--json"], ["guide", "x", "done"], ["library"], ["library", "--json"], ["app", "x"], ["guide", "ops"],
      // The whole form, never a prefix (the ledger's F7): Finder on Zoom's folder, and which's fall back to the real file.
      ["guide", "drop", "zoom", "--json"], ["which", "x", "--json"], ["app", "x", "--json", "more"],
      ["reveal", "x", "words", "--json"], ["reveal", "x", "--json"], ["app", "x", "reel", "0", "--json"], ["app", "x", "reel", "two", "--json"],
      ["app", "--now", "--json"], ["app", "", "--json"], ["library", "places", "transcripts", "--json"], ["library", "fetch", "a b", "--json"],
      [], "app x --json", null, ["app", 7, "--json"]
    ]) assert.equal(mayRun(run), false, JSON.stringify(run));
    for (const form of RUNNABLE) {
      assert.ok(Object.isFrozen(form) && form.every((w) => typeof w === "string"), form.join(" "));
      assert.equal(form.at(-1), "--json", form.join(" "));
    }
    assert.ok(Object.isFrozen(RUNNABLE));
  });
});

describe("the library's words", () => {
  const M = { name: "<name>", day: "<day>", n: "<n>", mac: "<Mac>", code: "<code>" };
  const listed = (words, what) => assert.ok(ENGINE.has(words), `${what}: "${words}" is in the approval list`);

  it("holds every word it can emit to the approval list", () => {
    for (const role of ROLES) listed(role.words, `role ${role.id}`);
    for (const place of ["here", "dropbox", "downloads", "missing", "arriving", "trash", "deleted"]) listed(placeOf(place), `place ${place}`);
    listed(placeOf("other").replace("another Mac", "<Mac>"), "place other");
    for (const kind of KINDS) for (const step of TRAILS[kind]) listed(step, `the ${kind} trail`);
    for (const id of Object.keys(STAGES)) {
      for (const over of [{}, { record: BY_FILE }, { gated: true }, { session: true }, { here: false }]) {
        const button = buttonOf(id, { id: ANSWERED.id, name: M.name, gated: false, session: false, here: true, otherMac: "", record: ANSWERED, ...over });
        if (!button) continue;
        listed(button.label, `${id}'s button`);
        if (button.say) listed(button.say, `${id}'s sentence`);
      }
    }
    // WORDS, each key once: a key added later is held here too.
    const calls = {
      talk: WORDS.talk(M.name), openIn: WORDS.openIn(M.name), recorded: WORDS.recorded(M.day),
      hyperframes: WORDS.hyperframes, reelKit: WORDS.reelKit, brimmOps: WORDS.brimmOps,
      main: [WORDS.main(), WORDS.main(M.day)], reel: [WORDS.reel(M.n), WORDS.reel(M.n, M.day)], reelSuggested: WORDS.reelSuggested(M.n),
      open: WORDS.open, makeReel: WORDS.makeReel, makeReelSay: WORDS.makeReelSay(M.n, M.name),
      unread: [WORDS.unread(M.day, M.mac), WORDS.unread(M.day), WORDS.unread()],
      dropWaiting: [WORDS.dropWaiting(1), WORDS.dropWaiting(M.n)], dropItems: [WORDS.dropItems(1), WORDS.dropItems(M.n)], dropUnreadable: WORDS.dropUnreadable,
      // The library line's errors (plan L1 Task 9): BRIMM Video's folder gone, Episodes that cannot be read, and anything else by its code alone.
      dropboxGone: WORDS.dropboxGone, episodesUnreadable: WORDS.episodesUnreadable(M.code), stopped: WORDS.stopped(M.code),
      // A row's details (plan L1 Task 11): the foot's Play and a file's Show in Finder, and the BRIMM OPS section's note of her steps.
      play: WORDS.play, archive: WORDS.archive, free: WORDS.free, showInFinder: WORDS.showInFinder, opsNote: WORDS.opsNote(M.n, M.n),
      // The words of the jobs only the app runs (plan L4b, Task 6).
      download: WORDS.download, keepCloud: WORDS.keepCloud, copyTo: WORDS.copyTo,
      // The foot's Move to Trash… (plan L4b, Task 12).
      moveToTrash: WORDS.moveToTrash,
      // The foot's Delete from Dropbox… (plan L4c, Task 5).
      deleteFromDropbox: WORDS.deleteFromDropbox,
      recordingBack: WORDS.recordingBack(M.name), recordingDeleted: WORDS.recordingDeleted(M.name),
      // The Next box of a record that can't be read (plan L1 Task 12; Appendix A's "Ask Jason.").
      askJason: WORDS.askJason,
      // What `library fetch` replies when it could not bring a record down (plan L1 Task 13; Appendix A).
      fetchFailed: WORDS.fetchFailed,
      // What reveal and which --copy-only say while a folder of Episodes is still arriving, for an answered video (the L1a final fix wave, 1).
      stillArriving: WORDS.stillArriving,
      // Where an exported video's export was found, as a row's second line says it (the L1a final fix wave, 2).
      exportsFound: [WORDS.exportsFound("downloads"), WORDS.exportsFound("here")],
      // The other places (plan L1 Task 22): their words in the sidebar, a dated folder of the transcript tool's and a test recording by its day,
      // and what `library places` says to a chat and of a project no longer in HyperFrames' projects folder.
      transcriptTool: WORDS.transcriptTool, testRecordings: WORDS.testRecordings,
      zoomCall: WORDS.zoomCall(M.day), videoDay: WORDS.videoDay(M.day), testRecording: WORDS.testRecording(M.day),
      placesInChat: WORDS.placesInChat, projectGone: WORDS.projectGone
    };
    assert.deepEqual(Object.keys(WORDS).sort(), Object.keys(calls).sort());
    for (const [key, words] of Object.entries(calls)) for (const w of [words].flat()) listed(w, `WORDS.${key}`);
    assert.equal(WORDS.main("15 Dec"), "Main video, exported 15 Dec");
    assert.equal(WORDS.reelSuggested(4), "Reel 4 suggested by Claude, not made");
    assert.equal(WORDS.recorded("12 Dec"), "recorded 12 Dec");
    assert.equal(WORDS.dropWaiting(1), "1 video is waiting in your drop folder.");
    assert.equal(WORDS.dropWaiting(2), "2 videos are waiting in your drop folder.");
    assert.equal(WORDS.dropItems(1), "1 item is waiting in your drop folder.");
    assert.equal(WORDS.dropItems(3), "3 items are waiting in your drop folder.");
    // As edit.js says what stopped a command, by its code alone: the line lives here once, and edit.js's runMain says it from here.
    assert.equal(WORDS.stopped("EIO"), "The work stopped (EIO).");
    assert.equal(WORDS.stopped(), "The work stopped (an error).");
    assert.equal(readFileSync(join(TOOL, "edit.js"), "utf8").includes("The work stopped ("), false, "edit.js says WORDS.stopped, never its own copy");
    assert.equal(WORDS.opsNote(2, 5), "Steps done, as you told the guide: 2 of 5");
    assert.equal(WORDS.fetchFailed, "Couldn't bring this from Dropbox yet");
    assert.deepEqual([WORDS.zoomCall("13 Oct"), WORDS.videoDay("13 Oct"), WORDS.testRecording("18 Oct")], ["Zoom call, 13 Oct", "Video, 13 Oct", "Test recording, 18 Oct"]);
    assert.deepEqual(OTHER_PLACES.map(({ id, words }) => [id, words]), [["hyperframes", "HyperFrames"], ["transcripts", "Transcript tool"], ["tests", "Test recordings"]]);
    assert.ok(Object.isFrozen(WORDS));
  });
});

// The library's notes (5.2 Output `notes`; the pre-PR fix wave 2, a, b and f): what the guide's overview says under the drop folder's line, in
// the library's own place words, naming no folder and no log, a new node never.
describe("the library's notes", () => {
  const opts = { switchName: "the switch for Dropbox", name: "BRIMM Video Studio" };

  it("says the drop folder that cannot be read first, in the library's words", () => {
    assert.deepEqual(notesOf({ dropUnreadable: true }), [WORDS.dropUnreadable]);
    assert.deepEqual(notesOf({}), []);
    assert.deepEqual(notesOf({ dropUnreadable: true, finding: { kind: "refused", place: "episodes", code: "EPERM" }, ...opts }).length, 2);
    assert.equal(notesOf({ dropUnreadable: true, finding: { kind: "refused", place: "episodes", code: "EPERM" }, ...opts })[0], WORDS.dropUnreadable);
  });

  it("says the import's finding by its place's plain words, with no Finder path and no log path", () => {
    assert.deepEqual(notesOf({ finding: { kind: "refused", place: "drop", code: "EPERM" }, ...opts }), [
      'This Mac does not let the import look in your drop folder, so the videos you drop wait. In System Settings, under Privacy & Security, Files and Folders, turn on the switch for Dropbox under "BRIMM Video Studio". Then say "look again".'
    ]);
    assert.deepEqual(notesOf({ finding: { kind: "refused", place: "downloads", code: "EPERM" }, switchName: "Downloads Folder", name: "node" }), [
      'This Mac does not let the import look in Downloads, so the exports HyperFrames put there stay there. In System Settings, under Privacy & Security, Files and Folders, turn on Downloads Folder under each "node" listed. Then say "look again".'
    ]);
    assert.deepEqual(notesOf({ finding: { kind: "error", place: "episodes", code: "EIO" }, ...opts }), ["The import could not look in BRIMM Video in Dropbox (EIO). Ask Jason."]);
    assert.deepEqual(notesOf({ finding: { kind: "missing", place: "drop" }, ...opts }), ['Your drop folder is not there now. If it is on another disk, connect the disk, then say "look again".']);
    for (const finding of [
      { kind: "asking", place: "drop" }, { kind: "refused", place: "drop", code: "EPERM" }, { kind: "locked", place: "drop", code: "EACCES" }, { kind: "error", place: "drop", code: "EIO" },
      { kind: "missing", place: "drop" }, { kind: "unseen", videos: ["ZZCLIENTZZ.mov"] }, { kind: "error", place: "downloads", code: "" }
    ]) {
      const [note] = notesOf({ finding, ...opts });
      assert.equal(typeof note, "string", JSON.stringify(finding));
      assert.doesNotMatch(note, /›|\/|~|Library|Logs|launchctl|ZZCLIENTZZ/, note);
      assert.doesNotMatch(note, /\(Jason:|EACCES|\bnode\b/, note); // Jason, 17 Dec: no aside for him in her window
    }
  });

  it("never says a new node, whatever place it carries (as access.js saysInOverview)", () => {
    assert.deepEqual(notesOf({ finding: { kind: "newNode" }, ...opts }), []);
    assert.deepEqual(notesOf({ finding: { kind: "newNode", place: "downloads" }, ...opts }), []);
    assert.deepEqual(notesOf({ dropUnreadable: true, finding: { kind: "newNode", place: "drop" }, ...opts }), [WORDS.dropUnreadable]);
  });

  it("holds every note it can give to the approval list", () => {
    const marked = { switchName: "<switch>", name: "<program>" };
    const findings = [];
    for (const place of ["drop", "episodes", "downloads"]) {
      findings.push({ kind: "asking", place }, { kind: "refused", place, code: "EPERM" }, { kind: "locked", place, code: "EACCES" }, { kind: "error", place, code: "<code>" }, { kind: "error", place, code: "" });
    }
    findings.push({ kind: "missing", place: "drop" }, { kind: "unseen", videos: ["a"] });
    for (const finding of findings) {
      for (const note of notesOf({ finding, ...marked })) assert.ok(ENGINE.has(note), `"${note}" is in the approval list`);
      // On a Mac that runs node (the Mac Studio): its asking line is the same with "node" for <program>; its refused line is worded its own way.
      for (const note of notesOf({ finding, switchName: "<switch>", name: "node" })) assert.ok(ENGINE.has(note) || ENGINE.has(note.replace('"node"', '"<program>"')), `"${note}" is in the approval list`);
    }
    const [two] = notesOf({ finding: { kind: "unseen", videos: ["a", "b"] } });
    assert.ok(ENGINE.has(two.replace("2 videos", "<n> videos")), two);
  });
});

// The plan and the spec say the drop folder's rule as edit.js keeps it (dropWaiting, guide drop --json): Finder opens only while nothing but
// dotfiles is there, and the box says how many videos wait, or with none how many items, so the box and the refusal always agree.
describe("the plan and the spec say the drop folder's rule the code keeps", () => {
  const DOCS = join(TOOL, "..", "docs", "superpowers");
  const plan = readFileSync(join(DOCS, "plans", "2026-12-17-library-window-l1.md"), "utf8");
  const spec = readFileSync(join(DOCS, "specs", "2026-12-16-library-window-design.md"), "utf8");

  it("the plan gives dropWaiting's { videos, entries } and the box's words from it", () => {
    assert.ok(plan.includes("`dropWaiting(ctx) -> { videos, entries } | null`"), "Task 5's interface");
    assert.ok(!plan.includes("`dropWaiting(ctx) -> number`"), "the old interface is gone");
    assert.ok(plan.includes("`drop: { waiting: videos || entries, words: videos ? WORDS.dropWaiting(videos) : entries ? WORDS.dropItems(entries) : \"\" }`"), "Task 9's drop");
    assert.ok(plan.includes("`ZZCLIENTZZ notes.txt`") && plan.includes(`"${WORDS.dropItems(1)}"`), "Task 9's test of a non-video item");
  });

  it("the spec offers the drop folder only while nothing but dotfiles is there, and Appendix A has the items lines", () => {
    assert.ok(!spec.includes("no video file waits"), "the old rule is gone");
    assert.ok(spec.split("only while nothing but dotfiles is in the drop folder").length - 1 >= 2, "5.4's table and the settled call 3");
    const appendix = spec.slice(spec.indexOf("## Appendix A"));
    for (const line of [WORDS.dropWaiting(1), WORDS.dropItems(1), "<n> items are waiting in your drop folder."]) assert.ok(appendix.includes(`"${line}"`), line);
  });
});

// Task 10: which views a row is in, their counts, the order of the list, each Mac's view, a drop file's key and the kind's words.
describe("the views", () => {
  /** A row as libraryRows builds it, as far as the views need it: its stage, whether it is a session's, and (for orderRows) when it came. */
  const row = (id, over = {}) => ({ name: `Video ${id}`, session: false, at: 0, ...over, stage: stageOf(id, over.stage || {}) });

  it("puts a row in its stage's lifecycle view, Sessions for a session's, All, and its Mac's", () => {
    assert.deepEqual(viewsOf(row("exported"), "Mac Studio"), ["waiting", "all", "mac:mac-studio"]);
    assert.deepEqual(viewsOf(row("session-choice", { session: true }), "Sallie's laptop"), ["waiting", "sessions", "all", "mac:sallie-s-laptop"]);
    assert.deepEqual(viewsOf(row("in-app", { stage: { otherMac: "Sallie's laptop" } }), "Sallie's laptop"), ["progress", "all", "mac:sallie-s-laptop"]);
    assert.deepEqual(viewsOf(row("done")), ["handed", "all"], "no Mac: no Mac view");
    // A stage with no lifecycle view (made by a newer Studio, from before the card) is in All and its Mac's view alone.
    assert.deepEqual(viewsOf(row("newer"), "Mac Studio"), ["all", "mac:mac-studio"]);
    for (const id of Object.keys(STAGES)) assert.ok(viewsOf(row(id)).filter((v) => LIFECYCLE.includes(v)).length <= 1, id);
    // An archived video (L4a) is in Archived and nowhere else: not in Sessions, All or its Mac's view.
    assert.deepEqual(viewsOf(row("archived", { session: true }), "Mac Studio"), ["archived"]);
    const back = { do: "run", label: "Unarchive", run: ["unarchive", ANSWERED.id, "--json"], say: WORDS.talk("X") };
    for (const gated of [false, true]) assert.deepEqual(buttonOf("archived", { id: ANSWERED.id, name: "X", gated, here: true }), back);
    assert.equal(buttonOf("archived", { id: ANSWERED.id, name: "X", otherMac: "Sallie's laptop" }), null);
    assert.deepEqual(archiveAction(ANSWERED.id, "X"), { do: "run", label: "Archive", run: ["archive", ANSWERED.id, "--json"], say: WORDS.talk("X") });
    assert.deepEqual(freeAction(ANSWERED.id, "X"), { do: "run", label: "Free up space", run: ["free", ANSWERED.id, "--json"], say: WORDS.talk("X") });
    for (const name of ["archive", "unarchive"]) {
      assert.equal(mayRun([name, ANSWERED.id, "--json"]), true);
      assert.equal(mayRun([name, ANSWERED.id, "more", "--json"]), false);
      assert.equal(mayRun([name, "--json"]), false);
    }
  });

  it("counts each view's rows", () => {
    const rows = [row("exported"), row("waiting"), row("session-choice", { session: true }), row("in-app")].map((r) => ({ ...r, views: viewsOf(r, "Mac Studio") }));
    assert.deepEqual(countsOf(rows), { waiting: 3, progress: 1, sessions: 1, all: 4, "mac:mac-studio": 4 });
    assert.deepEqual(countsOf([]), {});
  });

  it("gives one Mac view for one Mac spelled two ways, This Mac first, each other by its first spelling as Studio speaks it", () => {
    assert.equal(macViewId("Sallie's laptop"), macViewId("Sallie’s laptop"));
    assert.equal(macViewId("Mac Studio"), "mac:mac-studio");
    assert.deepEqual(macViews(["Sallie’s laptop", "Mac Studio", "Sallie's laptop", "Jason's MacBook", ""], "Mac Studio"), [
      { id: "mac:mac-studio", words: "This Mac" }, { id: "mac:sallie-s-laptop", words: "Sallie’s laptop" }, { id: "mac:jason-s-macbook", words: "Jason's MacBook" }
    ]);
    // This Mac always has its view, even with nothing on it; another Mac is said as Studio speaks it.
    assert.deepEqual(macViews([], "Sallie's laptop"), [{ id: "mac:sallie-s-laptop", words: "This Mac" }]);
    assert.deepEqual(macViews(["Mac Studio"], "Sallie's laptop")[1], { id: "mac:mac-studio", words: "the Mac Studio" });
    assert.deepEqual(macViews(["Sallie’s laptop"], "Sallie's laptop"), [{ id: "mac:sallie-s-laptop", words: "This Mac" }], "this Mac spelled the other way is this Mac");
  });

  it("orders rows by lifecycle view in sidebar order, then as the guide orders them", () => {
    const rows = [
      row("done", { name: "D", at: 5 }), row("in-app", { name: "P1", at: 1 }), row("exported", { name: "W1", at: 1 }),
      row("waiting", { name: "W0", at: 0 }), row("film", { name: "Pl", at: 9 }), row("newer", { name: "N", at: 9 }),
      row("in-app", { name: "P2", at: 3 }), row("exported", { name: "W2", at: 3 }), row("exported", { name: "W3", at: 3 })
    ];
    // Waiting on you, In progress, Handed off, Planned, then a row in no lifecycle view; in each, waiting for her answer first, then newest,
    // then by name.
    assert.deepEqual(orderRows(rows).map((r) => r.name), ["W0", "W2", "W3", "W1", "P2", "P1", "D", "Pl", "N"]);
    assert.deepEqual(rows.map((r) => r.name)[0], "D", "the rows given are not changed");
  });
});

describe("another Mac's video, and a row's key (plan L1 Task 12)", () => {
  // What the guide reads of a raw video kept on Sallie's laptop (edit.js guideFacts): its step is there, and this Mac read nothing of its files.
  const THERE = { name: "Kept", id: "e-20261211-f10011", at: 0, mac: "Sallie's laptop", drop: null, conflicted: false, kind: "raw", waiting: false, heldAsSession: false, elsewhere: false, onOtherMac: true, keeperFirst: false,
    local: true, readingsOff: true, reading: "done", offersAnswered: true, v2: false, app: false, placeholder: false, upright: false, explainer: false, editedInFinalCut: false, finishRunning: false,
    checking: null, lateProblem: false, finishFailed: false, gated: false, way: "", copy: null, project: null, reelsExported: [], reelNumbers: [], reelKit: [], kitReady: false, session: null, handoff: null, source: null };
  const NOTES = { version: 1, handoffs: {}, finished: {} };
  const record = (over = {}) => ({ id: THERE.id, kind: "raw", answer: { state: "answered" }, ...over });
  const opened = (key = "main", over = {}) => ({ key, name: `Kept ${key}`, opened: ["2026-12-11T10:00:00-05:00"], state: "opened", ...over });

  it("gives the stage its record gives, In progress where that is Waiting on you, never this Mac's own settings' or renders'", () => {
    // This Mac's settings (HyperFrames off, readings off, version 1) are not the keeping Mac's.
    assert.deepEqual(otherMacStage(THERE, NOTES, 0, record()), { id: "open-app", words: "Ready to edit · on Sallie's laptop", view: "progress" });
    assert.deepEqual(otherMacStage(THERE, NOTES, 0, record({ app: { projects: [opened()] } })), { id: "in-app", words: "In HyperFrames · on Sallie's laptop", view: "progress" });
    // A project only made, and one kept for an earlier kind or made by Reel Kit, are not opened there.
    assert.equal(otherMacStage(THERE, NOTES, 0, record({ app: { projects: [opened("main", { opened: [], state: "made" })] } })).id, "open-app");
    assert.equal(otherMacStage(THERE, NOTES, 0, record({ app: { projects: [opened("main", { maker: "reel-kit", version: 1 }), opened("reel 2")] } })).id, "open-app");
    // An iPhone clip with its project opened is in HyperFrames too.
    assert.equal(otherMacStage({ ...THERE, kind: "short video" }, NOTES, 0, record({ kind: "short video", app: { projects: [opened()] } })).id, "in-app");
    // Its card not answered: its record says so, there.
    assert.deepEqual(otherMacStage({ ...THERE, kind: null, reading: "", offersAnswered: false }, NOTES, 0, record({ kind: null, answer: { state: "needs your answer" } })), { id: "waiting", words: "Needs your answer · on Sallie's laptop", view: "progress" });
    // Claude's reading and the spellings, by the record.
    assert.equal(otherMacStage({ ...THERE, offersAnswered: false }, NOTES, 0, record()).id, "spellings");
    // Handed off: BRIMM Ops' step at its revision, in Handed off; done once she said it is finished.
    const handed = { ...THERE, kind: "finished", handoff: { id: THERE.id, revision: 2, at: Date.parse("2026-12-14T13:00:00-05:00"), emptyAt: null, kind: "finished", file: "" } };
    assert.deepEqual(otherMacStage(handed, NOTES, 0, record({ kind: "finished" })), { id: "ops", words: "Handed off · revision 2 · waiting in BRIMM Ops · on Sallie's laptop", view: "handed" });
    assert.deepEqual(otherMacStage(handed, { ...NOTES, finished: { [THERE.id]: "2026-12-15T09:00:00-05:00" } }, 0, record({ kind: "finished" })), { id: "done", words: "Done · on Sallie's laptop", view: "handed" });
  });

  it("keys a row by its record's id, and each other folder that holds the same id by the id and 8 hex characters of its folder's name", () => {
    const id = "e-20261214-e10014";
    assert.equal(rowKey(id, "2026-12-14 Talk (Mac Studio)", ["2026-12-14 Talk (Mac Studio)"]), id);
    const names = ["2026-12-14 Talk (Mac Studio) copy", "2026-12-14 Talk (Mac Studio)", "2026-12-14 Talk (Mac Studio) (Sallie's laptop's conflicted copy 2026-12-14)"];
    const keys = names.map((name) => rowKey(id, name, names));
    assert.equal(keys[1], id, "the first folder by name keeps the id");
    for (const i of [0, 2]) assert.equal(keys[i], `${id}-${createHash("sha256").update(names[i]).digest("hex").slice(0, 8)}`);
    assert.equal(new Set(keys).size, 3);
  });
});

describe("a drop file's key and the kind's words", () => {
  it("keys a drop file by its device and inode alone: 12 hex characters, the same for the same file", () => {
    const key = dropKey({ dev: 16777230, ino: 123456 });
    assert.match(key, /^[0-9a-f]{12}$/);
    assert.equal(dropKey({ dev: 16777230, ino: 123456 }), key);
    assert.notEqual(dropKey({ dev: 16777230, ino: 123457 }), key);
    assert.notEqual(dropKey({ dev: 1, ino: 123456 }), key);
  });

  it("words each kind, and leaves out one it does not know", () => {
    assert.deepEqual(Object.keys(KIND_WORDS).sort(), ["finished", "raw", "session", "short video"]);
    assert.equal(kindWords("short video"), "Short video");
    for (const kind of [null, undefined, "", "planned", "no-such-kind"]) assert.equal(kindWords(kind), "", String(kind));
    // In a row's line, after the stage: in lower case, as the spec's line says it ("Exported · found in Downloads · short video").
    assert.equal(kindWords("raw", { inLine: true }), "raw video");
    for (const kind of Object.keys(KIND_WORDS)) {
      assert.ok(ENGINE.has(kindWords(kind)), `"${kindWords(kind)}" is in the approval list`);
      assert.ok(ENGINE.has(kindWords(kind, { inLine: true })), `"${kindWords(kind, { inLine: true })}" is in the approval list`);
    }
    // Another Mac's view, by its name as Studio speaks it.
    assert.ok(ENGINE.has("<Mac>"), "another Mac's view");
  });
});

// A row's details (plan L1 Task 11): the shapes library.js gives what edit.js reads.
describe("a row's details", () => {
  const ID = "e-20261215-c10015";
  const at = "2026-12-15T10:00:00-05:00";
  const project = (key, name, over = {}) => ({ key, name, madeAt: at, on: "Mac Studio", state: "opened", ...over });
  const reel = (n, status) => ({ n, status, from: n, to: n + 9, title: `ZZCLIENTZZ ${n}`, why: "", files: [], pushed: [] });

  it("says a day as the record keeps it, and nothing for what is not one", () => {
    assert.deepEqual([dayWords("2026-12-15T10:00:00-05:00"), dayWords("2026-10-05"), dayWords(""), dayWords(null), dayWords("2026-13-01T00:00")], ["15 Dec", "5 Oct", "", "", ""]);
  });

  it("gives a file's row its role's words and its place's, and leaves out a place it does not know", () => {
    assert.deepEqual(fileRow("recording", { place: "here", bytes: 300 }), { role: "recording", words: "Recording, for editing", place: "here", where: "This Mac", cloud: false, bytes: 300, actions: [] });
    assert.deepEqual(fileRow("original", { place: "other", mac: "Sallie's laptop", cloud: true }), { role: "original", words: "Original", place: "other", where: "On Sallie's laptop", cloud: true, bytes: null, actions: [] });
    assert.deepEqual(fileRow("exports", { place: null, bytes: Number.NaN }), { role: "exports", words: "Exports", place: null, where: "", cloud: false, bytes: null, actions: [] });
    assert.throws(() => fileRow("thumbnail", { place: "here" }));
  });

  it("builds the six jobs only the app runs, with no command and no path in them (plan L4b, Tasks 6 and 12; plan L4c, Task 5)", () => {
    assert.deepEqual(FILES_JOBS, ["download", "online", "copy-original", "copy-final", "trash", "dropdelete"]);
    assert.ok(Object.isFrozen(FILES_JOBS));
    assert.deepEqual(FILES_JOBS.map((job) => filesAction(job, ID, "Holiday hours")), [
      { do: "files", label: "Download", job: "download", id: ID, name: "Holiday hours" },
      { do: "files", label: "Keep in the cloud only", job: "online", id: ID, name: "Holiday hours" },
      { do: "files", label: "Copy to…", job: "copy-original", id: ID, name: "Holiday hours" },
      { do: "files", label: "Copy to…", job: "copy-final", id: ID, name: "Holiday hours" },
      { do: "files", label: "Move to Trash…", job: "trash", id: ID, name: "Holiday hours" },
      { do: "files", label: "Delete from Dropbox…", job: "dropdelete", id: ID, name: "Holiday hours" }
    ]);
    for (const job of FILES_JOBS) assert.ok(ENGINE.has(filesAction(job, ID, "X").label), job);
    // Any other job throws: a name every object has is no job.
    for (const job of ["copy", "toString", "", undefined]) assert.throws(() => filesAction(job, ID, "X"), String(job));
  });

  it("plays through which --copy-only, and shows in Finder only the roles reveal takes", () => {
    assert.deepEqual(playAction(ID, "Holiday hours"), { do: "run", label: "Play", run: ["which", ID, "--copy-only", "--json"], say: "What's next for “Holiday hours”?" });
    assert.deepEqual(REVEAL_ROLES, ["recording", "original", "copy", "final"]);
    for (const role of REVEAL_ROLES) {
      assert.ok(mayRun(revealAction(ID, role, "Holiday hours").run), role);
      assert.equal(revealAction(ID, role, "Holiday hours").say, "What's next for “Holiday hours”?", role);
    }
    for (const role of ["words", "exports", "record"]) assert.throws(() => revealAction(ID, role, "Holiday hours"), role);
    assert.ok(mayRun(playAction(ID, "Holiday hours").run));
  });

  it("lists the projects, the main video first and the Reels by number, and offers a suggested Reel not made", () => {
    const record = {
      reels: [reel(3, "dropped"), reel(1, "candidate"), reel(2, "picked"), reel(4, "candidate"), reel(5, "finished")],
      app: { projects: [project("reel 2", "R2"), project("main", "M"), project("main", "Old", { state: "kept for an earlier kind" }), project("reel 3", "R3"), project("reel 4", "R4 kit", { maker: "reel-kit", version: 1 })] }
    };
    const rows = projectRows({ record, id: ID, name: "Holiday hours", exported: new Map([["main", "15 Dec"]]), openable: (p) => p.name === "M" });
    assert.deepEqual(rows, [
      { words: "Main video, exported 15 Dec", action: { do: "run", label: "Open", run: ["app", ID, "--json"], say: "Open “Holiday hours” in HyperFrames" } },
      { words: "Reel 1 suggested by Claude, not made", action: { do: "say", label: "Make this Reel…", say: "Make Reel 1 of “Holiday hours”" } },
      { words: "Reel 2", action: null }
    ]);
    const reelOpen = projectRows({ record, id: ID, name: "Holiday hours", openable: () => true });
    assert.deepEqual(reelOpen[2], { words: "Reel 2", action: { do: "run", label: "Open", run: ["app", ID, "reel", "2", "--json"], say: "Open “Holiday hours” in HyperFrames" } });
    for (const row of reelOpen) if (row.action && row.action.do === "run") assert.ok(mayRun(row.action.run), row.action.run.join(" "));
    // A video still named by its file is opened by her chat, which asks its name first.
    assert.deepEqual(projectRows({ record, id: ID, name: "Holiday hours", openable: () => true, named: false })[0].action, { do: "say", label: "Open", say: "Open “Holiday hours” in HyperFrames" });
    assert.equal(JSON.stringify(rows).includes("ZZCLIENTZZ"), false);
    assert.deepEqual(projectRows({ record: {}, id: ID, name: "x" }), []);
  });

  it("words each Reel Kit edit by its part and its stage", () => {
    assert.deepEqual(reelKitRows([{ key: "main", state: "storyboard" }, { key: "reel 2", state: "working" }, { key: "reel 3", state: "nonsense" }]), [
      { words: "Main video · Reel Kit: your turn" }, { words: "Reel 2 · Reel Kit: working" }, { words: "Reel 3 · Reel Kit: can't be read" }
    ]);
    assert.deepEqual(reelKitRows(null), []);
  });

  it("words BRIMM Ops by its hand-off, and her note only for the revision handed off", () => {
    const note = { kind: "episode", step: "posted", revision: 2, at };
    assert.deepEqual(opsOf({ day: "15 Dec", revision: 2, kind: "finished", note }), { words: "Handed off 15 Dec · revision 2 · waiting in BRIMM Ops", note: "Steps done, as you told the guide: 3 of 5" });
    assert.deepEqual(opsOf({ day: "15 Dec", revision: 3, kind: "finished", note }), { words: "Handed off 15 Dec · revision 3 · waiting in BRIMM Ops", note: null });
    assert.deepEqual(opsOf({ day: "", revision: 1, kind: "short video", note: { kind: "short video", step: "taken", revision: 1, at } }), { words: "Handed off · revision 1 · waiting in BRIMM Ops", note: "Steps done, as you told the guide: 1 of 3" });
    assert.deepEqual(opsOf({ day: "1 Dec", revision: 1, kind: "raw", note: { kind: "episode", step: "nonsense", revision: 1, at } }).note, null);
  });

  it("counts the same step done as guide.js's next step for BRIMM Ops (opsNext), case by case", () => {
    // guide.js is a contract file, so notedStep is not exported: opsOf copies it, and this ties the copy to the guide's public opsNext. For a
    // note of the revision handed off (no session after all), the steps opsNext has passed are the steps opsOf counts done.
    const steps = [...new Set(Object.values(OPS).flat()), "nothing"];
    const families = ["episode", "short video", "session", "withdrawal", "other"];
    let compared = 0;
    for (const kind of ["finished", "raw", "short video", "session"]) {
      const own = OPS[noteKindOf(kind)];
      for (const note of [null, ...families.flatMap((family) => steps.map((step) => ({ kind: family, step, revision: 2, at: "2026-10-20T15:00:00-05:00" })))]) {
        const next = opsNext({ id: "e-20261020-a1b2c3", revision: 2, kind, emptyAt: null, at: 0, file: "" }, note);
        assert.equal(next === null || next.again === false, true, `${kind} ${JSON.stringify(note)}`);
        const done = next === null ? own.length : own.indexOf(next.step);
        assert.deepEqual(opsOf({ revision: 2, kind, note }).note, done > 0 ? WORDS.opsNote(done, own.length) : null, `${kind} ${JSON.stringify(note)}`);
        compared += 1;
      }
    }
    assert.equal(compared, 4 * (1 + families.length * steps.length));
  });

  it("counts only a note of the hand-off's own kind, as guide.js notedStep does", () => {
    const at = "2026-12-15T10:00:00-05:00";
    // A raw video is kept as an episode; a note of a short video's steps is another hand-off's.
    assert.equal(opsOf({ revision: 1, kind: "raw", note: { kind: "short video", step: "posted", revision: 1, at } }).note, null);
    assert.equal(opsOf({ revision: 1, kind: "short video", note: { kind: "episode", step: "posted", revision: 1, at } }).note, null);
    assert.equal(opsOf({ revision: 1, kind: "session", note: { kind: "episode", step: "taken", revision: 1, at } }).note, null);
    assert.equal(opsOf({ revision: 1, kind: "raw", note: { kind: "episode", step: "posted", revision: 1, at } }).note, "Steps done, as you told the guide: 3 of 5");
    // A session withdrawn is at its first step, as notedStep counts it.
    assert.equal(opsOf({ revision: 1, kind: "session", note: { kind: "session", step: "withdrawn", revision: 1, at } }).note, "Steps done, as you told the guide: 1 of 2");
    assert.equal(opsOf({ revision: 1, kind: "session", note: { kind: "session", step: "checked", revision: 1, at } }).note, "Steps done, as you told the guide: 2 of 2");
    // A hand-off of no kind it knows counts none.
    assert.equal(opsOf({ revision: 1, note: { kind: "episode", step: "posted", revision: 1, at } }).note, null);
    assert.equal(opsOf({ revision: 1, kind: "withdrawal", note: { kind: "withdrawal", step: "withdrawn", revision: 1, at } }).note, null);
    for (const words of [opsOf({ day: "<day>", revision: "<n>" }).words]) assert.ok(ENGINE.has(words), words);
  });
});

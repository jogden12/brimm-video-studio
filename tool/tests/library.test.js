// The library window's pure parts (spec 2026-12-16-library-window-design, 5.1, 5.2 and Appendix A): the stage table that gives every stage
// the guide can return its row words, its view and its button, and the library's own stages beside them. Every word it can give is held to
// the approval list, tests/fixtures/library-words.json, which Jason approves word for word.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REEL_KIT_STATES } from "../guide.js";
import { LIFECYCLE, STAGES, VIEWS, stageOf } from "../library.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const GUIDE_SOURCE = readFileSync(join(TOOL, "guide.js"), "utf8");
const APPROVAL = JSON.parse(readFileSync(join(TOOL, "tests", "fixtures", "library-words.json"), "utf8"));
const ENGINE = new Set(APPROVAL.engine);

// Every stage the guide can return, found as prompts.test.js finds them: each toDo("…") of guide.js, BRIMM Ops' steps, done, and each Reel
// Kit state's.
const STAGES_FOUND = [...new Set([...[...GUIDE_SOURCE.matchAll(/toDo\("([a-z0-9-]+)"/g)].map((m) => m[1]), "ops", "done", ...REEL_KIT_STATES.map((s) => `reel-kit-${s}`)])];
const OWN = ["done", "left-alone", "before-card", "newer", "unreadable", "record-arriving"];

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
      assert.ok(typeof stage.at === "string" && stage.at, `${id} has its step on the trail`);
    }
  });

  it("covers the library's own stages", () => {
    for (const id of OWN) {
      assert.ok(STAGES[id], `${id} is in the table`);
      assert.ok(wordsOf(id).trim(), `${id} has row words`);
      assert.ok(STAGES[id].view === null || LIFECYCLE.includes(STAGES[id].view), `${id}'s view is a lifecycle view or none`);
      assert.notEqual(STAGES[id].button, undefined);
      assert.ok(STAGES[id].at);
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
    assert.deepEqual(VIEWS.map((v) => v.id), ["waiting", "progress", "handed", "planned", "sessions", "left", "all"]);
    assert.deepEqual(LIFECYCLE, ["waiting", "progress", "handed", "planned", "left"]);
    assert.deepEqual(VIEWS.map((v) => v.words), ["Waiting on you", "In progress", "Handed off", "Planned", "Sessions", "Left alone", "All"]);
    assert.equal(VIEWS.find((v) => v.id === "all").empty, "No videos yet. Put a video in your drop folder and it shows here.");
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
    assert.equal(APPROVAL.status, "draft for Jason's approval");
    assert.ok(Array.isArray(APPROVAL.window));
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
});

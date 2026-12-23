// Studio's prompt guide (spec 2026-12-10-prompt-guide-design): one list of every prompt Sallie can say in her Studio chat, the steps of the
// workflow they belong to, what Studio never does, and the cards built from it. The list is tied here to the guide's stages and to her skill,
// so the cards, the page and the skill can't drift apart. None of it needs a disk but the two sources read: guide.js and her skill.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REEL_KIT_STATES } from "../guide.js";
import { NOT_HERE, PROMPTS, STEPS, cardFor, likeCard, notHereLine, notHereList, offered, stepCard, stepOf } from "../prompts.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const GUIDE_SOURCE = readFileSync(join(TOOL, "guide.js"), "utf8");
const SKILL = readFileSync(join(TOOL, "studio", "SKILL.md"), "utf8");
const SKILL_OPEN = readFileSync(join(TOOL, "studio", "SKILL-open.md"), "utf8");

// Every stage the guide can return: each toDo("…") of guide.js, BRIMM Ops' steps, done, and each Reel Kit state's.
const STAGES = [...new Set([...[...GUIDE_SOURCE.matchAll(/toDo\("([a-z0-9-]+)"/g)].map((m) => m[1]), "ops", "done", ...REEL_KIT_STATES.map((s) => `reel-kit-${s}`)])];
const SHARED = ["waiting", "waits-v2", "on-other-mac", "open-elsewhere", "blocked", "conflicted"];

/** Her skill's phrases: each quoted phrase in the first cell of the rows of its three phrase tables, the quoted phrases of the opening line
    of "Guide her" (those that run `guide`, before its ": run"), and the leading quoted phrases ("a" / "b") of each bullet of "Guide her" that
    begins with one. Quotes later in a bullet are answers or lines she reads, and the card's answers live in "The card: what a video is",
    which is not read. */
function skillPhrases(md) {
  const sections = {};
  let current = null;
  for (const line of md.split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      current = heading[1];
      sections[current] = [];
    } else if (current) sections[current].push(line);
  }
  // A card's own answers are not prompts (the spec): those of "The card: what a video is" are left out with that section, and a bare
  // "Yes" in a row (the Reel Kit table's "Yes", to its new board) is left out here.
  const CARD_ANSWERS = new Set(["Yes", "No"]);
  const quoted = (text) => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((q) => !CARD_ANSWERS.has(q));
  const phrases = [];
  for (const name of ["What she says, and what to run", "A client or group session", "A Reel Kit edit"]) {
    assert.ok(sections[name], `her skill has the section "${name}"`);
    for (const line of sections[name]) {
      if (!line.startsWith("|") || /^\|\s*-/.test(line) || /^\| She says/.test(line)) continue;
      phrases.push(...quoted(line.split("|")[1]));
    }
  }
  assert.ok(sections["Guide her"], 'her skill has the section "Guide her"');
  const opening = sections["Guide her"].find((line) => line.trim() && !line.startsWith("- "));
  assert.ok(opening && opening.includes(": run `guide`"), '"Guide her" opens with the line that runs guide');
  phrases.push(...quoted(opening.split(": run")[0]));
  for (const line of sections["Guide her"]) {
    const lead = /^- ((?:"[^"]+"(?: \/ )?)+)/.exec(line);
    if (lead) phrases.push(...quoted(lead[1]));
  }
  return new Set(phrases);
}

const GUIDE_OPTION = "Show me the guide";
const labels = (card) => card.questions[0].options.map((o) => o.label);
const BASE = { name: "Dec 10 at 9.14 (3fa9c1)", id: "e-20261210-3fa9c1", aliases: [], at: 0, kind: "raw", session: null, gated: false, heldAsSession: false, app: true, kitReady: true, upright: true, reelKit: [], reelNumbers: [2] };
const SESSION = { ...BASE, name: "Session 4 (aa11bb)", kind: "session", session: { choice: null, teachingsOn: true, undecided: 0, emptyOwed: false } };
const stagesOf = (lanes) => STEPS.filter((s) => lanes.includes(s.lane)).flatMap((s) => s.stages);
// Every kind of video a card is built for: raw, a finished video, an iPhone clip, a session (teachings on and off), a video the gate holds as
// a session or held beside one, and a Mac without HyperFrames, Reel Kit or a Reel.
const VARIANTS = [
  BASE,
  { ...BASE, kind: "finished" },
  { ...BASE, kind: "short video" },
  SESSION,
  { ...SESSION, session: { ...SESSION.session, teachingsOn: false } },
  { ...BASE, gated: true },
  { ...BASE, heldAsSession: true },
  { ...BASE, app: false, kitReady: false, reelNumbers: [] },
  { ...BASE, kind: "short video", app: false, kitReady: false, upright: false, reelNumbers: [] }
];

describe("the list of prompts", () => {
  it("every stage the guide can return belongs to exactly one step", () => {
    for (const stage of STAGES) {
      const steps = STEPS.filter((s) => s.stages.includes(stage));
      assert.equal(steps.length, 1, `${stage} is in ${steps.map((s) => s.id).join(", ") || "no step"}`);
      assert.equal(stepOf(stage), steps[0]);
    }
    const any = STEPS.find((s) => s.lane === "any");
    for (const stage of SHARED) assert.ok(any.stages.includes(stage), `${stage} is in the any step`);
    for (const state of REEL_KIT_STATES) assert.equal(stepOf(`reel-kit-${state}`).lane, "reel-kit");
    assert.equal(stepOf("nope"), null);
    assert.deepEqual([...new Set(STEPS.map((s) => s.lane))].sort(), ["any", "main", "reel-kit", "script", "session"]);
    assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length, "each step's id is its own");
  });

  it("every step has at least one prompt", () => {
    for (const step of STEPS) assert.ok(PROMPTS.some((p) => p.steps.includes(step.id)), `${step.id} has a prompt`);
    for (const p of PROMPTS) for (const id of p.steps) assert.ok(STEPS.some((s) => s.id === id), `${p.say}'s step ${id} is a step`);
  });

  it("the list and her skill name the same phrases, exactly, in the skill of either lock", () => {
    const list = PROMPTS.flatMap((p) => [p.say, ...p.also]);
    assert.equal(new Set(list).size, list.length, "each phrase is in the list once");
    for (const [lock, md] of Object.entries({ strict: SKILL, open: SKILL_OPEN })) {
      const skill = skillPhrases(md);
      for (const phrase of skill) assert.ok(list.includes(phrase), `${lock}: her skill's "${phrase}" is in the list`);
      for (const phrase of list) assert.ok(skill.has(phrase), `${lock}: the list's "${phrase}" is a phrase of her skill`);
    }
    assert.ok(!list.includes("Yes") && !list.includes("No"), "a card's own answers are not prompts");
  });

  it("each line she reads is short and plain: no path, no command, no placeholder", () => {
    for (const p of PROMPTS) {
      assert.ok(p.does.length > 0 && p.does.length <= 80, `${p.say}: ${p.does.length} characters`);
      assert.doesNotMatch(p.does, /[`/~<>…]|--|\.js\b/, p.say);
      assert.equal(typeof p.reelKit, "boolean");
      assert.equal(typeof p.card, "boolean");
    }
    for (const s of STEPS) {
      assert.ok(s.title.length > 0 && s.line.length > 0 && s.line.length <= 80, `${s.id}: ${s.line.length} characters`);
      assert.doesNotMatch(s.line, /[`/~<>…]|--|\.js\b/, s.id);
    }
  });

  it("a prompt with a placeholder only she can fill is never for a card", () => {
    for (const p of PROMPTS) if (/[<>…]|Hormozi|Pricing/.test(p.say)) assert.equal(p.card, false, p.say);
    for (const p of PROMPTS) if (/HyperFrames/.test(p.say) && p.card) assert.equal(p.when.app, true, p.say);
    for (const p of PROMPTS) if (/Reel \d/.test(p.say) && p.card) assert.equal(p.when.reel, true, p.say);
    for (const p of PROMPTS) if (p.reelKit) assert.equal(p.when.notSession, true, p.say);
  });
});

describe("the prompt card", () => {
  it("a session's card offers no HyperFrames, no Reel Kit and no Reel", () => {
    for (const stage of stagesOf(["session", "any"])) {
      for (const facts of [SESSION, { ...BASE, gated: true }, { ...BASE, heldAsSession: true }]) {
        for (const label of labels(cardFor({ ...facts, stage }))) assert.doesNotMatch(label, /HyperFrames|Reel Kit|Reels?\b/, `${stage}: ${label}`);
      }
    }
    for (const p of PROMPTS) if (p.card && /HyperFrames|Reel Kit|Reels?\b/.test(p.say)) assert.equal(offered(p, SESSION), false, p.say);
  });

  it("a card leaves out what the Mac or the video can't do", () => {
    const all = (facts) => STAGES.flatMap((stage) => labels(cardFor({ ...facts, stage })));
    assert.ok(all(BASE).some((l) => l.includes("HyperFrames")), "HyperFrames is offered where it can be");
    assert.ok(all(BASE).some((l) => l.includes("Reel Kit")), "Reel Kit is offered where it can be");
    assert.ok(all({ ...BASE, kind: "finished" }).includes("Make Reel 2"), "a Reel is offered where the video has one");
    assert.ok(!all({ ...BASE, app: false }).some((l) => l.includes("HyperFrames")));
    assert.ok(!all({ ...BASE, kitReady: false }).some((l) => l.includes("Reel Kit")));
    assert.ok(!all({ ...BASE, upright: false }).some((l) => l.includes("Reel Kit")));
    assert.ok(!all({ ...BASE, reelNumbers: [] }).some((l) => l.includes("Reel 2")));
  });

  it("a video already in Reel Kit keeps its Reel Kit prompts, though it was not seen upright", () => {
    const facts = { ...BASE, kind: "finished", upright: false, reelKit: [{ key: "reel 2", state: "storyboard" }] };
    assert.ok(labels(cardFor({ ...facts, stage: "reel-kit-storyboard" })).includes("Show me the storyboard"));
    assert.ok(!labels(cardFor({ ...facts, kitReady: false, stage: "reel-kit-storyboard" })).includes("Show me the storyboard"));
  });

  it('a card is two to four options (AskUserQuestion\'s limit), the last "Show me the guide"', () => {
    for (const stage of [...STAGES, "nope"]) {
      for (const facts of VARIANTS) {
        const card = cardFor({ ...facts, stage });
        assert.equal(card.questions.length, 1);
        const q = card.questions[0];
        assert.equal(q.question, `What would you like to do with ${facts.name}?`);
        assert.equal(q.multiSelect, false);
        assert.ok(q.header.length <= 12);
        assert.ok(q.options.length >= 2 && q.options.length <= 4, `${stage}: ${q.options.length} options`);
        assert.deepEqual(q.options.at(-1), { label: GUIDE_OPTION, description: "Every prompt, start to finish, and a flowchart." });
        assert.equal(new Set(labels(card)).size, q.options.length, `${stage}: no option twice`);
      }
    }
    const none = cardFor(null);
    assert.equal(none.questions[0].question, "What would you like to do?");
    assert.ok(none.questions[0].options.length >= 2 && none.questions[0].options.length <= 4);
    assert.equal(labels(none).at(-1), GUIDE_OPTION);
    for (const label of labels(none)) assert.doesNotMatch(label, /HyperFrames|Reel Kit|Reels?\b/);
  });

  it("a card takes its stage's prompts in the list's order, the one the guide names first", () => {
    const CLIP = { ...BASE, kind: "short video" };
    assert.deepEqual(labels(cardFor({ ...CLIP, stage: "kit-offer" })), ["Make a Reel Kit edit", "Open it in HyperFrames", "Hand it off", GUIDE_OPTION]);
    assert.deepEqual(labels(cardFor({ ...CLIP, app: false, stage: "kit-offer" })), ["Make a Reel Kit edit", "Hand it off", GUIDE_OPTION]);
    assert.deepEqual(labels(cardFor({ ...BASE, stage: "kit-offer" })), ["Make a Reel Kit edit", "Open it in HyperFrames", GUIDE_OPTION]);
    assert.deepEqual(labels(cardFor({ ...BASE, app: false, stage: "kit-offer" })), ["Make a Reel Kit edit", GUIDE_OPTION]);
    assert.equal(labels(cardFor({ ...BASE, stage: "conflicted" }))[0], "Sort out the conflict");
    assert.equal(labels(cardFor({ ...BASE, stage: "waiting" }))[0], "What's waiting?");
    assert.equal(labels(cardFor({ ...BASE, stage: "reel-kit-stopped" }))[0], "Carry on with the edit");
    assert.equal(labels(cardFor({ ...BASE, heldAsSession: true, stage: "held-session" }))[0], "It was a session after all");
    assert.equal(labels(cardFor({ ...SESSION, stage: "session-empty-owed" }))[0], "It was a session after all");
    assert.ok(!labels(cardFor({ ...SESSION, stage: "session-choice" })).includes("It was a session after all"));
  });

  it("a card offers only what its stage can do (the final review's misfits, each read in guide.js)", () => {
    const at = (facts, stage) => labels(cardFor({ ...facts, stage }));
    const without = (facts, stage, label) => {
      const seen = at(facts, stage);
      assert.ok(!seen.includes(label), `${facts.kind} at ${stage}: ${seen.join(", ")}`);
      assert.ok(seen.length >= 2 && seen.length <= 4, `${stage}: ${seen.length} options`);
    };
    const FINISHED = { ...BASE, kind: "finished" };
    // A raw video at its Reel Kit offer: the guide offers Reel Kit or HyperFrames, never handing it off as it is (a tap would only be refused:
    // finish has nothing of it to hand off, edit.js finishWay "unopened", and says NEVER_OPENED, or APP_NOT_SET_UP with the app off).
    without(BASE, "kit-offer", "Hand it off");
    without({ ...BASE, app: false }, "kit-offer", "Hand it off");
    assert.ok(at({ ...BASE, kind: "short video" }, "kit-offer").includes("Hand it off"), "an iPhone clip may be handed off as it is");
    // Nor on the HyperFrames way before it is opened there (app-off, open-app, making-copy): nothing is exported yet, so a tap is only refused
    // in the same words. Once it is opened (in-app) or exported, "Hand it off" is the guide's own next word.
    for (const stage of ["app-off", "open-app", "making-copy"]) {
      without(BASE, stage, "Hand it off");
      without({ ...BASE, app: false }, stage, "Hand it off");
      assert.ok(at({ ...BASE, kind: "short video" }, stage).includes("Hand it off"), `an iPhone clip may be handed off as it is at ${stage}`);
    }
    for (const stage of ["in-app", "exported"]) {
      assert.ok(at(BASE, stage).includes("Hand it off"), `a raw video in HyperFrames is handed off at ${stage}`);
      assert.ok(at({ ...BASE, app: false }, stage).includes("Hand it off"), `a raw video in HyperFrames is handed off at ${stage}, app off`);
    }
    assert.equal(at(BASE, "exported")[0], "Hand it off");
    // "Try it again" only where an import stopped: while it comes in or is imported, retry refuses, and a Zoom download is moved by hand.
    for (const stage of ["arriving", "importing", "zoom"]) without(BASE, stage, "Try it again");
    assert.equal(at(BASE, "retry")[0], "Try it again");
    // "Look again" only where the import could not look (its row in her skill): not while one comes in, runs, or stopped.
    for (const stage of ["arriving", "importing", "retry", "zoom"]) without(BASE, stage, "Look again");
    assert.equal(at(BASE, "blocked")[0], "Look again");
    // While a finish runs, nothing is handed off again; "Hand off the Reels" only where a finished video's Reels are exported.
    for (const facts of [BASE, FINISHED, { ...BASE, kind: "short video" }]) {
      without(facts, "finish-running", "Hand it off");
      without(facts, "finish-running", "Hand off the Reels");
      assert.equal(at(facts, "finish-running")[0], "How far is it?");
    }
    for (const facts of VARIANTS) {
      for (const stage of STAGES.filter((s) => s !== "reels-exported")) assert.ok(!at(facts, stage).includes("Hand off the Reels"), `${stage}`);
    }
    assert.equal(at(FINISHED, "reels-exported")[0], "Hand off the Reels");
    without(FINISHED, "reels-exported", "Hand it off");
    // A reading that failed, or readings off on this Mac: no reading is coming to tell her of.
    for (const stage of ["reading-failed", "readings-off"]) without(BASE, stage, "Tell me when it's ready");
    assert.ok(at(BASE, "reading").includes("Tell me when it's ready"));
    // A video held by a stale session mark is no session: no teachings, no transcript only, nothing read of it to find.
    const marked = { ...BASE, gated: true };
    for (const label of ["Its teachings", "The transcript only", "What did Claude find?"]) without(marked, "session-mark", label);
    assert.equal(at(marked, "session-mark")[0], "Clear the session mark");
    // A Reel Kit edit is carried on only where it stopped: one that failed, was refused, or can't be read is Jason's.
    for (const state of REEL_KIT_STATES.filter((s) => s !== "stopped")) without(BASE, `reel-kit-${state}`, "Carry on with the edit");
    assert.equal(at(BASE, "reel-kit-stopped")[0], "Carry on with the edit");
  });

  it('"Its teachings" is a client or group session\'s only', () => {
    const its = PROMPTS.find((p) => p.say === "Its teachings");
    for (const facts of [BASE, { ...BASE, kind: "finished" }, { ...BASE, kind: "short video" }, { ...BASE, gated: true }, { ...BASE, heldAsSession: true }]) {
      assert.equal(offered(its, facts), false, `${facts.kind}${facts.gated ? ", gated" : ""}${facts.heldAsSession ? ", held" : ""}`);
      assert.equal(typeof likeCard(["Its teachings"], facts).why, "string");
      assert.equal(typeof likeCard(["Get the teachings of <label>"], facts).why, "string");
      for (const stage of STAGES) assert.ok(!labels(cardFor({ ...facts, stage })).includes("Its teachings"), stage);
    }
    assert.equal(offered(its, SESSION), true);
    assert.ok(likeCard(["Its teachings"], { ...SESSION, stage: "session-choice" }).card);
  });

  it('a stage no prompt fits, or one in no step, gets "What\'s next?" and "Show me the guide"', () => {
    // A session never gets HyperFrames, so no prompt of the HyperFrames step fits one there.
    assert.deepEqual(labels(cardFor({ ...SESSION, stage: "in-app" })), ["What's next?", GUIDE_OPTION]);
    assert.deepEqual(labels(cardFor({ ...BASE, stage: "nope" })), ["What's next?", GUIDE_OPTION]);
    assert.equal(cardFor({ ...BASE, stage: "nope" }).questions[0].options[0].description, PROMPTS.find((p) => p.say === "What's next?").does);
  });

  it('"What\'s next?", "Where was I?" and "Guide me" are the guide\'s, for a card; "Help" and its wordings ask for the card itself, so are never on one', () => {
    const p = (say) => PROMPTS.find((x) => x.say === say || x.also.includes(say));
    for (const say of ["What's next?", "Where was I?", "Guide me"]) {
      assert.deepEqual(p(say).steps, ["any"], say);
      assert.equal(p(say).card, true, say);
      assert.deepEqual(labels(likeCard([say], BASE).card), ["What's next?", "None of these"], say);
    }
    for (const say of ["Help", "I'm stuck", "What can I say?"]) {
      assert.deepEqual(p(say).steps, ["any"], say);
      assert.equal(p(say).card, false, say);
      assert.equal(typeof likeCard([say], BASE).why, "string", say);
    }
    assert.deepEqual(p(GUIDE_OPTION).steps, ["any"]);
    assert.equal(p(GUIDE_OPTION).does, "Every prompt, start to finish, and a flowchart.", "the same line as the card's own last option");
    assert.deepEqual(labels(likeCard([GUIDE_OPTION, "Hand it off"], BASE).card), [GUIDE_OPTION, "Hand it off", "None of these"]);
  });

  it('a card never offers "Show me the guide" twice, though it is a prompt of the "any time" step', () => {
    for (const stage of [...STAGES, "nope"]) {
      for (const facts of [BASE, SESSION, { ...BASE, app: false, kitReady: false, reelNumbers: [] }]) {
        const seen = labels(cardFor({ ...facts, stage }));
        assert.equal(seen.filter((l) => l === GUIDE_OPTION).length, 1, `${stage}: ${seen.join(", ")}`);
        assert.equal(seen.at(-1), GUIDE_OPTION, stage);
      }
    }
    assert.equal(labels(cardFor(null)).filter((l) => l === GUIDE_OPTION).length, 1);
  });

  it("a card never offers a session's teachings where this Mac can't read them", () => {
    const off = { ...SESSION, session: { ...SESSION.session, teachingsOn: false } };
    for (const stage of stagesOf(["session", "any"])) assert.ok(!labels(cardFor({ ...off, stage })).includes("Its teachings"), stage);
    assert.equal(labels(cardFor({ ...off, stage: "session-off" }))[0], "The transcript only");
    assert.equal(labels(cardFor({ ...SESSION, stage: "session-choice" }))[0], "Its teachings");
    assert.equal(typeof likeCard(["Its teachings"], off).why, "string");
    assert.ok(likeCard(["Its teachings"], SESSION).card);
  });

  it("a card fills a Reel's number from the video, never offers a card: false prompt, and offers no label with < > or …", () => {
    const facts = { ...BASE, kind: "finished", reelNumbers: [3, 5] };
    const every = STAGES.flatMap((stage) => cardFor({ ...facts, stage }).questions[0].options);
    assert.ok(every.some((o) => o.label === "Make Reel 3"), "the first of its Reels");
    assert.ok(!every.some((o) => /Reel 2\b/.test(o.label) || /Reel 2\b/.test(o.description)));
    const unfit = new Set(PROMPTS.filter((p) => !p.card).map((p) => p.say));
    for (const facts2 of [facts, BASE, SESSION]) {
      for (const stage of STAGES) {
        for (const o of cardFor({ ...facts2, stage }).questions[0].options) {
          assert.ok(!unfit.has(o.label), `${stage}: ${o.label}`);
          assert.doesNotMatch(o.label, /[<>…]/, `${stage}: ${o.label}`);
        }
      }
    }
  });

  it("a card's every option but the guide's is a prompt of the list, with its own line", () => {
    for (const stage of STAGES) {
      const options = cardFor({ ...BASE, kind: "finished", stage }).questions[0].options.slice(0, -1);
      for (const o of options) {
        const p = PROMPTS.find((x) => x.say === o.label || (x.when.reel === true && x.say.replace(/Reel 2\b/, "Reel N") === o.label.replace(/Reel \d+\b/, "Reel N")));
        assert.ok(p, `${stage}: ${o.label} is in the list`);
        assert.equal(o.description, p.does);
      }
    }
  });
});

describe("likeCard", () => {
  it("likeCard takes only the list's words", () => {
    const card = likeCard(["Hand it off", "Is it ready?"], BASE).card;
    assert.equal(card.questions[0].question, "Did you mean one of these?");
    assert.deepEqual(labels(card), ["Hand it off", "I've dropped it", "None of these"]);
    assert.equal(card.questions[0].options[0].description, PROMPTS.find((p) => p.say === "Hand it off").does);
    assert.ok(likeCard(["Hand it off"], null).card);
    assert.equal(typeof likeCard(["Hand it off now please"], BASE).why, "string");
    assert.equal(typeof likeCard(["hand it off"], BASE).why, "string", "the list's words exactly");
    assert.equal(typeof likeCard(["Hand it off", "How far is it?", "Update Studio", "What's waiting?"], BASE).why, "string", "at most three");
    assert.equal(typeof likeCard([], BASE).why, "string");
  });

  it("likeCard fills a Reel's number, and refuses what is never for a card or what this video can't do", () => {
    assert.deepEqual(labels(likeCard(["Open Reel 2 in HyperFrames"], { ...BASE, reelNumbers: [4] }).card), ["Make Reel 4", "None of these"]);
    assert.equal(typeof likeCard(["Make Reel 2"], { ...BASE, reelNumbers: [] }).why, "string");
    assert.equal(typeof likeCard(["Make Reel 2"], null).why, "string");
    assert.equal(typeof likeCard(["Call it …"], BASE).why, "string");
    assert.equal(typeof likeCard(["Open it in HyperFrames"], SESSION).why, "string");
    assert.equal(typeof likeCard(["Make a Reel Kit edit"], { ...BASE, kitReady: false }).why, "string");
  });
});

describe("what Studio doesn't do", () => {
  it("notHereLine gives the spec's six lines, word for word, and the line for anything that isn't about her videos", () => {
    assert.equal(notHereLine("post"), "Studio never posts. Only what you approve in BRIMM Ops goes out, through your scheduler.");
    assert.equal(notHereLine("ai-sallie"), "The BRIMM doesn't use an AI Sallie for now. Ask Jason if that changes.");
    assert.equal(notHereLine("session-out"), "A session stays off HeyGen and Higgsfield to keep clients private.");
    assert.equal(notHereLine("opusclip"), 'OpusClip isn\'t used anymore. Reels are made here: say "Show me the Reels".');
    assert.equal(notHereLine("change-studio"), "That's Jason's to change. Tell him what you'd like.");
    // Deleting a video is the window's (plan L4c, Task 7): her guide lists each line bare, so this one names what it is about.
    assert.equal(notHereLine("delete"), "To delete a video, use the library window: choose the video. Delete from Dropbox… takes its recording out of Dropbox; Move to Trash… takes this Mac's files.");
    assert.deepEqual(NOT_HERE.find((n) => n.key === "delete").asks, ["delete a video"]);
    // Archiving is the library window's (plan L4a): the chat never does it.
    assert.equal(notHereLine("archive"), "Archive it in the library window: choose the video, then Archive.");
    assert.deepEqual(NOT_HERE.find((n) => n.key === "archive").asks, ["archive a video"]);
    // Freeing space is the library window's too (plan L4b, Task 8): the chat never runs `free`.
    assert.equal(notHereLine("free"), "Do it in the library window: choose the video, then Free up space.");
    assert.deepEqual(NOT_HERE.find((n) => n.key === "free").asks, ["free up space"]);
    // And so is the Trash (plan L4b, Task 13): the chat never runs trash.js.
    assert.equal(notHereLine("trash"), "Do it in the library window: choose the video, then Move to Trash….");
    assert.deepEqual(NOT_HERE.find((n) => n.key === "trash").asks, ["put a video in the Trash"]);
    assert.equal(notHereLine("nope"), null);
    // The seventh, last: what is on no list, near no prompt and on no route ends here (Task 4's review), a draft for Jason's approval.
    assert.equal(notHereLine("elsewhere"), "Studio is only for your videos. For anything else, ask Jason.");
    assert.deepEqual(NOT_HERE.find((n) => n.key === "elsewhere").asks, ["anything that isn't about your videos"]);
    assert.deepEqual(NOT_HERE.map((n) => n.key), ["post", "ai-sallie", "session-out", "opusclip", "change-studio", "delete", "archive", "free", "trash", "elsewhere"]);
  });

  it("notHereList gives each key and the asks it covers, one line each", () => {
    assert.deepEqual(notHereList(), NOT_HERE.map((n) => `${n.key}: ${n.asks.join(", ")}`));
    for (const n of NOT_HERE) assert.ok(n.asks.length > 0, n.key);
  });
});

describe("a how-to question: a step's card, and the prompt that starts a new video (Jason, 11 Dec)", () => {
  const NEW = PROMPTS.find((p) => p.say === "I have a new video");

  it('"I have a new video" is in the list at Drop it in, in Jason\'s words, and offered only when no video is meant', () => {
    assert.ok(NEW, "it is in the list");
    assert.deepEqual(NEW.steps, ["drop"]);
    assert.equal(NEW.does, "Start a new video: say whether it's a session, then drop it in.");
    assert.equal(NEW.card, true);
    assert.equal(offered(NEW, null), true);
    for (const v of VARIANTS) for (const stage of STAGES) assert.equal(offered(NEW, { ...v, stage }), false, `${v.kind} at ${stage}`);
  });

  it("with no video under way, the card starts with it", () => {
    assert.deepEqual(labels(cardFor(null)), ["I have a new video", "I've dropped it", "I have a script", GUIDE_OPTION]);
  });

  it("a step's card: up to three of its prompts that need no video, then Show me the guide; Drop it in leads with I have a new video", () => {
    const drop = stepCard("drop");
    assert.equal(drop.questions[0].question, "What would you like to do?");
    assert.equal(drop.questions[0].header, "Prompts");
    assert.equal(labels(drop)[0], "I have a new video");
    for (const step of STEPS) {
      const ls = labels(stepCard(step.id));
      assert.ok(ls.length >= 2 && ls.length <= 4, `${step.id}: ${ls.join(", ")}`);
      assert.equal(ls.at(-1), GUIDE_OPTION, step.id);
      assert.equal(new Set(ls).size, ls.length, `${step.id}: no option twice`);
      for (const label of ls.slice(0, -1)) {
        const p = PROMPTS.find((x) => x.say === label);
        assert.ok(p && p.card && offered(p, null), `${step.id}: ${label} needs no video`);
      }
    }
    assert.equal(stepCard("nope"), null);
  });
});

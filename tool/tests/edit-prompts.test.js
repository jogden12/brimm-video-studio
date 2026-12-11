// `edit.js prompts` (spec 2026-12-10-prompt-guide-design, plan Task 3): the prompt card for her newest video under way or the one she names, a
// card of the prompts she likely meant, the line for something Studio never does, and the guide page, written in the support folder and opened in
// her browser. prompts.test.js and prompts-page.test.js have the words and the page by themselves; here a made-up episode is read as `guide` reads
// it, in a made-up home (exports-world.js). Nothing touches the real home, Dropbox or a program: `open` is a stand-in that writes down its asks.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COMMAND_NAMES, HELP } from "../edit.js";
import { NO_FIT, NOT_SET_UP } from "../guide.js";
import { NOT_HERE, STEPS, cardFor, likeCard, notHereLine, notHereList, stepCard } from "../prompts.js";
import { pageHtml, stepPageHtml } from "../prompts-page.js";
import { episodeAs } from "./episodes.js";
import { ANSWERED } from "./exports-world.js";
import { OFFERS, READ, depsOf, guideWorld } from "./guide-world.js";
import { PLAIN, on } from "./workcopy-world.js";

const NAMED = "Pricing: what to charge? (3fa9c1)";
const CARD = "Prompt card: ";
const INSTALLED = { mode: "installed", version: "1.1.0", build: 6, commit: "eb9cc4a0".padEnd(40, "0"), short: "eb9cc4a", feed: "https://example.test/appcast.xml", channel: "stable", support: "", broken: false };

const worlds = [];
after(() => {
  for (const w of worlds) w.t.done();
});
const made = (opts = {}) => {
  const w = guideWorld({ projects: null, ...opts });
  worlds.push(w);
  return w;
};
/** The deps of a prompts run: the light import, Reel Kit not set up here unless a test says so, and `open` a stand-in that writes down its asks. */
const depsFor = (w, over = {}) => {
  const asked = [];
  const deps = depsOf(w, { reelKitReady: () => false, run: async (cmd, args) => (asked.push([cmd, args]), { code: 0, stderr: "" }), ...over });
  return { deps, asked };
};
/** The card a line prints: the JSON after "Prompt card: ", parsed. */
const cardIn = (line) => {
  assert.ok(typeof line === "string" && line.startsWith(CARD), String(line));
  return JSON.parse(line.slice(CARD.length));
};
const plain = (r) => assert.doesNotMatch(r.text, PLAIN, r.text);
/** The facts cardFor reads, for the made-up raw episode the guide sends to HyperFrames (its stage `open-app`): read, its spellings answered, this
    Mac set up for the app, seen wide, not in Reel Kit, with Reels 1 and 2. */
const RAW_FACTS = { name: NAMED, stage: "open-app", kind: "raw", session: null, gated: false, heldAsSession: false, app: true, kitReady: false, upright: false, reelKit: [], reelNumbers: [1, 2] };
const support = (w) => join(w.t.home, "Library", "Application Support", "BRIMM Video");
const pageFile = (w) => join(support(w), "guide", "index.html");

describe("prompts: the card for a video", () => {
  it("prints the card for her newest video under way: one line, the card cardFor gives its facts at its stage", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.length, 1, r.text);
    assert.deepEqual(cardIn(r.said[0]), cardFor(RAW_FACTS));
    assert.equal(cardIn(r.said[0]).questions[0].question, `What would you like to do with ${NAMED}?`);
    plain(r);
  });

  it("takes the newest video that is not done, passing over one she said is finished", async () => {
    const w = made();
    episodeAs(w.t, { id: "e-20261025-eeeeee", name: "2026-10-25 Rates talk (Mac Studio)", record: { kind: "finished", answer: ANSWERED, reading: READ("finished"), offers: OFFERS, name: { text: "Rates talk", placeholder: false }, imported: { on: "Mac Studio", at: "2026-10-25T09:00:00-05:00" } } });
    const { deps } = depsFor(w);
    const newest = await on(deps, "prompts");
    assert.equal(newest.code, 0, newest.text);
    assert.equal(cardIn(newest.said[0]).questions[0].question, "What would you like to do with Rates talk (eeeeee)?");
    assert.deepEqual(newest.said, (await on(deps, "prompts", "eeeeee")).said, "the newest's card is the card of it by name");
    assert.equal((await on(deps, "guide", "eeeeee", "finished")).code, 0);
    const next = await on(deps, "prompts");
    assert.equal(next.code, 0, next.text);
    assert.deepEqual(cardIn(next.said[0]), cardFor(RAW_FACTS));
  });

  it('prints "What would you like to do?" when no video is under way, and ends 0 (Focus 3)', async () => {
    const w = made();
    const { deps } = depsFor(w);
    assert.equal((await on(deps, "guide", "3fa9c1", "finished")).code, 0);
    const r = await on(deps, "prompts");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.length, 1, r.text);
    assert.deepEqual(cardIn(r.said[0]), cardFor(null));
    assert.equal(cardIn(r.said[0]).questions[0].question, "What would you like to do?");
    plain(r);
  });

  it('prints the card of the video she names, and refuses words that fit none with the guide\'s words, ending 1', async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(cardIn(r.said[0]), cardFor(RAW_FACTS));
    const none = await on(deps, "prompts", "Nothing like it");
    assert.deepEqual({ code: none.code, said: none.said }, { code: 1, said: [NO_FIT] });
    plain(r);
    plain(none);
  });

  it("gives the card of a video she said is finished BRIMM Ops' prompts, at its last step", async () => {
    const w = made();
    const { deps } = depsFor(w);
    assert.equal((await on(deps, "guide", "3fa9c1", "finished")).code, 0);
    const r = await on(deps, "prompts", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(cardIn(r.said[0]), cardFor({ ...RAW_FACTS, stage: "done" }));
  });

  it('prints valid JSON for a name holding ", : and é (Focus 4)', async () => {
    const text = 'Café "Pricing": what to charge';
    const w = made({ over: { name: { text, placeholder: false } } });
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts");
    assert.equal(r.code, 0, r.text);
    const card = cardIn(r.said[0]);
    assert.equal(card.questions[0].question, `What would you like to do with ${text} (3fa9c1)?`);
    assert.deepEqual(card, cardFor({ ...RAW_FACTS, name: `${text} (3fa9c1)` }));
    plain(r);
  });

  it("is refused with the guide's words on a Mac not set up for the guide", async () => {
    const w = made();
    for (const words of [[], ["3fa9c1"], ["like", "What's waiting?"]]) {
      const r = await on({ ...w.t.ctx.deps, run: async () => ({ code: 0 }) }, "prompts", ...words);
      assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: [NOT_SET_UP] }, words.join(" "));
    }
  });
});

describe("guideFacts' reelNumbers, as the card fills a Reel's number", () => {
  it("gives the record's Reels' numbers: the first fills Make Reel", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "like", "Make Reel 2");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(cardIn(r.said[0]), likeCard(["Make Reel 2"], RAW_FACTS).card);
    assert.equal(cardIn(r.said[0]).questions[0].options[0].label, "Make Reel 1");
  });

  it("leaves out a Reel she dropped", async () => {
    const w = made({ over: { reels: [{ n: 1, status: "dropped", from: 5.772, to: 9.943, title: "The opening", why: "It says what the talk is about.", files: [], pushed: [] }, { n: 2, status: "picked", from: 13.279, to: 21.388, title: "Know your costs", why: "It makes one point and stands alone.", files: [], pushed: [] }] } });
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "like", "Make Reel 2");
    assert.equal(r.code, 0, r.text);
    assert.equal(cardIn(r.said[0]).questions[0].options[0].label, "Make Reel 2");
  });

  it("gives [] for a record with no Reels: Make Reel can't be done for it", async () => {
    const w = made({ over: { reels: [] } });
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "like", "Make Reel 2");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: [likeCard(["Make Reel 2"], { ...RAW_FACTS, reelNumbers: [] }).why] });
    plain(r);
  });
});

describe("prompts like: a card of the prompts she meant", () => {
  it("prints a card of the named prompts, as the list words them, with None of these", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "like", "What's waiting?", "Is it ready?");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.length, 1, r.text);
    const card = cardIn(r.said[0]);
    assert.deepEqual(card, likeCard(["What's waiting?", "Is it ready?"], RAW_FACTS).card);
    assert.equal(card.questions[0].question, "Did you mean one of these?");
    assert.deepEqual(card.questions[0].options.map((o) => o.label), ["What's waiting?", "I've dropped it", "None of these"]);
    plain(r);
  });

  it("takes a named video's facts: prompts \"<video>\" like", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "3fa9c1", "like", "Make Reel 2");
    assert.equal(r.code, 0, r.text);
    assert.equal(cardIn(r.said[0]).questions[0].options[0].label, "Make Reel 1");
  });

  it("uses no video's facts with none under way", async () => {
    const w = made();
    const { deps } = depsFor(w);
    assert.equal((await on(deps, "guide", "3fa9c1", "finished")).code, 0);
    const r = await on(deps, "prompts", "like", "Make Reel 2");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: [likeCard(["Make Reel 2"], null).why] });
  });

  it("refuses a wording not in the list with its why, ending 1", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "like", "Make it sparkle");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: [likeCard(["Make it sparkle"], RAW_FACTS).why] });
    plain(r);
  });

  it("is asked wrongly with no prompt or more than three: the help, ending 2", async () => {
    const w = made();
    const { deps } = depsFor(w);
    for (const words of [[], ["a", "b", "c", "d"]]) {
      const r = await on(deps, "prompts", "like", ...words);
      assert.deepEqual({ code: r.code, said: r.said }, { code: 2, said: [HELP] }, words.join(" "));
    }
  });
});

describe("prompts not: what Studio never does", () => {
  it('prints the line for "post" as given', async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "not", "post");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [notHereLine("post")] });
    plain(r);
  });

  it("prints each key with its asks, alone", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "not");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: notHereList() });
    assert.equal(r.said.length, NOT_HERE.length);
    plain(r);
  });

  it("refuses a key not on the list, ending 1, and is asked wrongly with two", async () => {
    const w = made();
    const { deps } = depsFor(w);
    const r = await on(deps, "prompts", "not", "fly");
    assert.equal(r.code, 1, r.text);
    assert.equal(r.said.length, 1);
    assert.ok(!r.text.includes("fly"), r.text);
    plain(r);
    assert.deepEqual(await on(deps, "prompts", "not", "post", "delete"), { code: 2, said: [HELP], text: HELP });
  });

  it("needs no videos: it runs on a Mac not set up for the guide", async () => {
    const w = made();
    const r = await on({ ...w.t.ctx.deps }, "prompts", "not", "post");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [notHereLine("post")] });
  });
});

describe("prompts page: the guide page, in her browser", () => {
  it("writes the page in the support folder's guide folder, for an installed Studio's version, and opens it", async () => {
    const w = made();
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "page");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: ["The guide is open in your browser."] });
    assert.deepEqual(asked, [["/usr/bin/open", [pageFile(w)]]]);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)" }));
    assert.deepEqual(readdirSync(join(support(w), "guide")), ["index.html"], "no temporary file is left");
    plain(r);
  });

  it("names a git checkout by the first 7 of its commit", async () => {
    const w = made();
    const { deps } = depsFor(w, { build: { mode: "dev" }, commit: "0123456789abcdef0123456789abcdef01234567" });
    const r = await on(deps, "prompts", "page");
    assert.equal(r.code, 0, r.text);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "a git checkout at 0123456" }));
  });

  it("writes the page anew over the last one", async () => {
    const w = made();
    mkdirSync(join(support(w), "guide"), { recursive: true });
    writeFileSync(pageFile(w), "AN OLD PAGE");
    const { deps } = depsFor(w, { build: INSTALLED });
    assert.equal((await on(deps, "prompts", "page")).code, 0);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)" }));
  });

  it("needs no videos: it runs on a Mac not set up for the guide", async () => {
    const w = made();
    const asked = [];
    const r = await on({ ...w.t.ctx.deps, build: INSTALLED, run: async (cmd, args) => (asked.push([cmd, args]), { code: 0 }) }, "prompts", "page");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: ["The guide is open in your browser."] });
    assert.equal(asked.length, 1);
  });

  it("says so plainly when the browser could not be opened, ending 1, with no path in what she reads", async () => {
    const w = made();
    for (const ends of [{ code: 1, stderr: `LSOpenURLsWithRole() failed for ${pageFile(w)}` }, { code: 0, outOfTime: true, stderr: "" }]) {
      const { deps } = depsFor(w, { build: INSTALLED, run: async () => ends });
      const r = await on(deps, "prompts", "page");
      assert.equal(r.code, 1, r.text);
      assert.equal(r.said.length, 1, r.text);
      assert.ok(!r.text.includes("open in your browser"), r.text);
      plain(r);
    }
  });

  it("leaves no half page when the page can't be written: the last one stays whole, no temporary file is left, and nothing is opened (Focus 5)", async () => {
    const w = made();
    const guide = join(support(w), "guide");
    mkdirSync(guide, { recursive: true });
    writeFileSync(pageFile(w), "AN OLD PAGE");
    chmodSync(guide, 0o555);
    try {
      const { deps, asked } = depsFor(w, { build: INSTALLED });
      const r = await on(deps, "prompts", "page");
      assert.equal(r.code, 1, r.text);
      assert.equal(r.said.length, 1, r.text);
      plain(r);
      assert.deepEqual(asked, []);
      assert.equal(readFileSync(pageFile(w), "utf8"), "AN OLD PAGE");
      assert.deepEqual(readdirSync(guide), ["index.html"]);
    } finally {
      chmodSync(guide, 0o755);
    }
  });

  it("refuses plainly where the support folder is not there, making nothing (Focus 5)", async () => {
    const w = made();
    rmSync(support(w), { recursive: true, force: true });
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "page");
    assert.equal(r.code, 1, r.text);
    assert.equal(r.said.length, 1, r.text);
    plain(r);
    assert.deepEqual(asked, []);
    assert.equal(existsSync(join(support(w), "guide")), false);
  });
});

describe("prompts: its forms", () => {
  it("is one of edit.js's commands, with a line in the help", () => {
    assert.ok(COMMAND_NAMES.includes("prompts"));
    assert.match(HELP, /^ {2}node edit\.js prompts /m);
  });

  it("prints the help and ends 2 for a form it hasn't got", async () => {
    const w = made();
    const { deps } = depsFor(w);
    for (const words of [["page", "now"], ["3fa9c1", "more"], ["3fa9c1", "like"]]) {
      const r = await on(deps, "prompts", ...words);
      assert.deepEqual({ code: r.code, said: r.said }, { code: 2, said: [HELP] }, words.join(" "));
    }
  });
});

describe("prompts how: a how-to question, answered at its step of the guide (Jason, 11 Dec)", () => {
  const stepFile = (w, id) => join(support(w), "guide", `${id}.html`);

  it("lists each step's id and title, alone", async () => {
    const w = made();
    const { deps, asked } = depsFor(w);
    const r = await on(deps, "prompts", "how");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: STEPS.map((s) => `${s.id}: ${s.title}`) });
    assert.deepEqual(asked, []);
  });

  it("says the step's line, opens the guide at that step, and prints the step's card", async () => {
    const w = made();
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "how", "drop");
    const drop = STEPS.find((s) => s.id === "drop");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.length, 3, r.text);
    assert.deepEqual(r.said.slice(0, 2), [drop.line, "The guide is open in your browser."]);
    assert.deepEqual(cardIn(r.said[2]), stepCard("drop"));
    assert.deepEqual(asked, [["/usr/bin/open", [stepFile(w, "drop")]]]);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)" }));
    assert.equal(readFileSync(stepFile(w, "drop"), "utf8"), stepPageHtml("drop"));
    assert.deepEqual(readdirSync(join(support(w), "guide")).sort(), ["drop.html", "index.html"], "no temporary file is left");
    plain(r);
  });

  it("refuses a step not in the guide, ending 1, and opens nothing", async () => {
    const w = made();
    const { deps, asked } = depsFor(w);
    const r = await on(deps, "prompts", "how", "nope");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["That is not a step of the guide."] });
    assert.deepEqual(asked, []);
  });

  it("is asked wrongly with two steps: the help, ending 2", async () => {
    const { deps } = depsFor(made());
    const r = await on(deps, "prompts", "how", "drop", "read");
    assert.equal(r.code, 2);
    assert.deepEqual(r.said, [HELP]);
  });
});

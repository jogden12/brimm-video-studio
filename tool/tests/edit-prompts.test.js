// `edit.js prompts` (spec 2026-12-10-prompt-guide-design, plan Task 3): the prompt card for her newest video under way or the one she names, a
// card of the prompts she likely meant, the line for something Studio never does, and the guide page, written in the support folder and staged
// in her folder for the side panel (plan 2026-12-13, Task 5), or opened in her browser with `local`. prompts.test.js and prompts-page.test.js
// have the words and the page by themselves, and storyboard-opening.test.js the page's kind in both locks; here a made-up episode is read as
// `guide` reads it, in a made-up home (exports-world.js). Nothing touches the real home, Dropbox or a program: `open` is a stand-in that writes
// down its asks, and no Artifact tool is run.
import { after, describe, it } from "node:test";
import { standInWindow } from "./chat-window.js";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { COMMAND_NAMES, HELP } from "../edit.js";
import { NO_FIT, NOT_SET_UP } from "../guide.js";
import { NOT_HERE, STEPS, cardFor, likeCard, notHereLine, notHereList, stepCard } from "../prompts.js";
import { pageHtml } from "../prompts-page.js";
import { pageFile as pageFile_, readShow } from "../chat-page.js";
import { CAPABILITIES, STORYBOARDS, openingDecision, pageOf, publishInput, publishLine, readRegistry, recordUrl, registryFile, stagedPage } from "../storyboard-opening.js";
import { afterRestart } from "./restarted.js";
import { guardDecision, studioFolder } from "../studio.js";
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
const filesFile = (w) => join(support(w), "guide", "files.json");

/** What `prompts page` says to her, and what it opens in her browser with `local`: words she reads, as given. */
const READY = "The guide is ready for the side panel.";
const OPEN = "The guide is open in your browser.";
/** The line for her chat (never said to her) with the exact publish to make, and what it starts with. */
const FOR_CLAUDE = "For Claude: ";
const PUBLISH = `${FOR_CLAUDE}publish it with the Artifact tool exactly as this gives it, after reading its file_path whole: `;
/** The publish a line prints: the JSON after its words, parsed. */
const publishIn = (line) => {
  assert.ok(typeof line === "string" && line.startsWith(PUBLISH), String(line));
  return JSON.parse(line.slice(PUBLISH.length));
};
/** Her Studio folder on the made-up Mac, made: where the guide is staged for the side panel. */
const herFolder = (w) => {
  mkdirSync(studioFolder(w.t.home), { recursive: true });
  return studioFolder(w.t.home);
};
/** Where the guide's version `n` is staged in her folder, by its real path. */
const stagedFile = (w, n) => join(realpathSync(studioFolder(w.t.home)), STORYBOARDS, "guide", `v${n}`, "index.html");
/** Nothing she reads holds a path: her lines, the lines for her chat left out. */
const plainHers = (r) => {
  for (const line of r.said.filter((l) => !l.startsWith(FOR_CLAUDE))) assert.doesNotMatch(line, PLAIN, line);
};
const URL_1 = "https://claude.ai/artifact/AbCdEf123456";
const URL_2 = "https://claude.ai/code/artifact/0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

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

describe("prompts page: the guide, staged in her folder for the side panel (plan 2026-12-13, Task 5)", () => {
  it("writes the page and its files.json in the support folder's guide folder, stages it, says its line and then the exact publish for her chat, and opens nothing", async () => {
    const w = made();
    const folder = herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "page");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.length, 2, r.text);
    assert.equal(r.said[0], READY);
    const page = pageOf(w.t.home, "guide");
    assert.equal(r.said[1], publishLine(page));
    const input = publishIn(r.said[1]);
    assert.deepEqual(input, publishInput(page));
    assert.deepEqual(input, { file_path: stagedFile(w, 1), files: {}, capabilities: CAPABILITIES, title: "Your Studio guide", description: page.description, icon: page.icon });
    assert.deepEqual(asked, [], "nothing is opened: her chat shows the page");
    // The page and its list of other files (none), written whole in the support folder, and the page staged in her folder byte for byte.
    const html = pageHtml({ version: "1.1.0 (build 6)" });
    assert.equal(readFileSync(pageFile(w), "utf8"), html);
    assert.deepEqual(JSON.parse(readFileSync(filesFile(w), "utf8")), []);
    assert.deepEqual(readdirSync(join(support(w), "guide")).sort(), ["files.json", "index.html"], "no temporary file is left");
    assert.equal(readFileSync(input.file_path, "utf8"), html);
    assert.ok(input.file_path.startsWith(join(realpathSync(folder), STORYBOARDS) + "/"));
    // The registry holds the one page of kind guide, by the slug guide, with no URL yet.
    assert.deepEqual(readRegistry(w.t.home).pages.map((p) => [p.id, p.slug, p.kind, p.version, p.url]), [["guide", "guide", "guide", 1, null]]);
    plainHers(r);
  });

  it("goes to the same page each time: its recorded URL is kept, the same page is not staged again, and a changed one is its next version", async () => {
    const w = made();
    herFolder(w);
    const { deps } = depsFor(w, { build: INSTALLED });
    const first = publishIn((await on(deps, "prompts", "page")).said[1]);
    assert.equal(first.url, undefined);
    // Her chat's first publish gives the page its URL (the hook records it from the publish's own result).
    assert.equal(recordUrl(w.t.home, "guide", URL_1), "");
    const again = await on(deps, "prompts", "page");
    assert.deepEqual(again.said.slice(0, 1), [READY]);
    const second = publishIn(again.said[1]);
    assert.deepEqual(second, { ...first, url: URL_1 }, "the same page, staged once, to its URL");
    // A Studio updated since: the page names the new version, a new version of the same page, to the same URL.
    const updated = await on({ ...deps, build: { ...INSTALLED, version: "1.3.0", build: 9 } }, "prompts", "page");
    assert.equal(updated.code, 0, updated.text);
    const third = publishIn(updated.said[1]);
    assert.deepEqual([third.file_path, third.url], [stagedFile(w, 2), URL_1]);
    assert.equal(readFileSync(third.file_path, "utf8"), pageHtml({ version: "1.3.0 (build 9)" }));
    // And a how-to question's page, its step first: the next version again, to the same URL; the registry still holds the one page.
    const how = await on({ ...deps, build: { ...INSTALLED, version: "1.3.0", build: 9 } }, "prompts", "how", "drop");
    const fourth = publishIn(how.said[2]);
    assert.deepEqual([fourth.file_path, fourth.url], [stagedFile(w, 3), URL_1]);
    assert.deepEqual(readRegistry(w.t.home).pages.map((p) => [p.id, p.kind, p.version, p.url]), [["guide", "guide", 3, URL_1]]);
    // A URL once recorded is never another.
    assert.equal(recordUrl(w.t.home, "guide", URL_2), "changed");
  });

  it("goes to the same page after a restart, when the disk has another device number: the version staged before, and no new one", async () => {
    // macOS gives a volume its device number when it mounts it: the registry's number for the staged page is then another than the
    // file reports, and nothing of the page has changed (tests/restarted.js).
    const w = made();
    const folder = herFolder(w);
    const { deps } = depsFor(w, { build: INSTALLED });
    const first = publishIn((await on(deps, "prompts", "page")).said[1]);
    assert.equal(recordUrl(w.t.home, "guide", URL_1), "");
    afterRestart(w.t.home);
    const again = await on(deps, "prompts", "page");
    assert.deepEqual(again.said.slice(0, 1), [READY]);
    const second = publishIn(again.said[1]);
    assert.deepEqual(second, { ...first, url: URL_1 }, "the page staged before the restart, to its URL");
    assert.deepEqual(readdirSync(join(realpathSync(folder), STORYBOARDS, "guide")), ["v1"], "no new version's folder");
    assert.equal(openingDecision({ tool_name: "Artifact", tool_input: second }, { home: w.t.home, folder }).decision, "allow");
    assert.equal(guardDecision({ tool_name: "Artifact", tool_input: second }, { checkout: "/checkout", node: "/opt/homebrew/bin/node", folder }).decision, "allow");
  });

  it("prints the publish her folder's opening lets through, in the strict lock too, and with any one field changed or left out it is refused", async () => {
    const w = made();
    const folder = herFolder(w);
    const { deps } = depsFor(w, { build: INSTALLED });
    const input = publishIn((await on(deps, "prompts", "page")).said[1]);
    const decided = (toolInput) => openingDecision({ tool_name: "Artifact", tool_input: toolInput }, { home: w.t.home, folder }).decision;
    assert.equal(decided(input), "allow");
    assert.equal(decided({ action: "publish", ...input }), "allow");
    assert.equal(guardDecision({ tool_name: "Artifact", tool_input: input }, { checkout: "/checkout", node: "/opt/homebrew/bin/node", folder }).decision, "allow");
    for (const [key, value] of [
      ["file_path", pageFile(w)], ["files", { "more.css": join(dirname(input.file_path), "more.css") }], ["capabilities", {}], ["title", "Studio guide"],
      ["description", "A Reel Kit storyboard for The BRIMM."], ["icon", "film"], ["url", URL_1], ["root", dirname(input.file_path)]
    ]) assert.equal(decided({ ...input, [key]: value }), "deny", key);
    for (const key of Object.keys(input)) {
      const { [key]: _, ...less } = input;
      assert.equal(decided(less), "deny", `without ${key}`);
    }
    // Once its URL is recorded, the next publish goes to that URL and no other.
    assert.equal(recordUrl(w.t.home, "guide", URL_1), "");
    const later = publishIn((await on(deps, "prompts", "page")).said[1]);
    assert.equal(decided(later), "allow");
    assert.equal(decided({ ...later, url: URL_2 }), "deny");
  });

  it("names a git checkout by the first 7 of its commit", async () => {
    const w = made();
    herFolder(w);
    const { deps } = depsFor(w, { build: { mode: "dev" }, commit: "0123456789abcdef0123456789abcdef01234567" });
    const r = await on(deps, "prompts", "page");
    assert.equal(r.code, 0, r.text);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "a git checkout at 0123456" }));
    assert.equal(readFileSync(publishIn(r.said[1]).file_path, "utf8"), pageHtml({ version: "a git checkout at 0123456" }));
  });

  it("writes the page anew over the last one", async () => {
    const w = made();
    herFolder(w);
    mkdirSync(join(support(w), "guide"), { recursive: true });
    writeFileSync(pageFile(w), "AN OLD PAGE");
    writeFileSync(filesFile(w), JSON.stringify(["old.css"]));
    const { deps } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "page");
    assert.equal(r.code, 0, r.text);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)" }));
    assert.deepEqual(JSON.parse(readFileSync(filesFile(w), "utf8")), []);
    assert.deepEqual(publishIn(r.said[1]).files, {});
  });

  it("needs no videos: it runs on a Mac not set up for the guide", async () => {
    const w = made();
    herFolder(w);
    const asked = [];
    const r = await on({ ...w.t.ctx.deps, build: INSTALLED, run: async (cmd, args) => (asked.push([cmd, args]), { code: 0 }) }, "prompts", "page");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(r.said.slice(0, 1), [READY]);
    assert.ok(r.said[1].startsWith(PUBLISH), r.text);
    assert.deepEqual(asked, []);
  });

  it("says so plainly when the page can't be staged (no folder of hers on this Mac, a registry it can't read, Storyboards a link), ending 1: no publish, nothing opened", async () => {
    for (const [what, make] of [
      ["no folder of hers", () => {}],
      ["a registry it can't read", (w) => {
        herFolder(w);
        mkdirSync(dirname(registryFile(w.t.home)), { recursive: true });
        writeFileSync(registryFile(w.t.home), "{");
      }],
      ["Storyboards a link out of her folder", (w) => {
        mkdirSync(join(w.t.home, "Elsewhere"), { recursive: true });
        symlinkSync(join(w.t.home, "Elsewhere"), join(herFolder(w), STORYBOARDS));
      }]
    ]) {
      const w = made();
      make(w);
      const { deps, asked } = depsFor(w, { build: INSTALLED });
      const r = await on(deps, "prompts", "page");
      assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["The guide page could not be made on this Mac. Say it again. If it says this again, tell Jason."] }, what);
      assert.deepEqual(asked, [], what);
      assert.ok(!existsSync(join(w.t.home, "Elsewhere", "guide")), what);
      plain(r);
    }
  });

  it("leaves no half page when the page can't be written: the last one stays whole, no temporary file is left, and nothing is staged or opened (Focus 5)", async () => {
    for (const words of [["page"], ["page", "local"], ["how", "drop", "local"]]) {
      const w = made();
      herFolder(w);
      const guide = join(support(w), "guide");
      mkdirSync(guide, { recursive: true });
      writeFileSync(pageFile(w), "AN OLD PAGE");
      chmodSync(guide, 0o555);
      try {
        const { deps, asked } = depsFor(w, { build: INSTALLED });
        const r = await on(deps, "prompts", ...words);
        assert.equal(r.code, 1, r.text);
        assert.equal(r.said.length, 1, r.text);
        plain(r);
        assert.deepEqual(asked, []);
        assert.equal(readFileSync(pageFile(w), "utf8"), "AN OLD PAGE");
        assert.deepEqual(readdirSync(guide), ["index.html"]);
        assert.equal(pageOf(w.t.home, "guide"), null);
      } finally {
        chmodSync(guide, 0o755);
      }
    }
  });

  it("refuses plainly where the support folder is not there, making nothing (Focus 5)", async () => {
    for (const words of [["page"], ["page", "local"], ["how", "drop", "local"]]) {
      const w = made();
      herFolder(w);
      rmSync(support(w), { recursive: true, force: true });
      const { deps, asked } = depsFor(w, { build: INSTALLED });
      const r = await on(deps, "prompts", ...words);
      assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["The guide page could not be made on this Mac: tell Jason."] }, words.join(" "));
      plain(r);
      assert.deepEqual(asked, []);
      assert.equal(existsSync(join(support(w), "guide")), false);
      assert.equal(existsSync(join(studioFolder(w.t.home), STORYBOARDS)), false);
    }
  });
});

describe("prompts page local: the guide in her browser, where her chat could not publish it (Focus 5)", () => {
  it("writes the whole guide in the support folder's guide folder, for an installed Studio's version, and opens it, staging nothing", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "page", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [OPEN] });
    assert.deepEqual(asked, [["/usr/bin/open", [pageFile(w)]]]);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)" }));
    assert.deepEqual(readdirSync(join(support(w), "guide")), ["index.html"], "no temporary file is left");
    assert.equal(pageOf(w.t.home, "guide"), null);
    assert.equal(existsSync(join(studioFolder(w.t.home), STORYBOARDS)), false);
    plain(r);
  });

  it("opens the whole guide after a how-to question's page was staged, and leaves that page as it was", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    assert.equal((await on(deps, "prompts", "how", "drop")).code, 0);
    const staged = readFileSync(stagedFile(w, 1), "utf8");
    const r = await on(deps, "prompts", "page", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [OPEN] });
    assert.deepEqual(asked, [["/usr/bin/open", [pageFile(w)]]]);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)" }));
    assert.equal(readFileSync(stagedFile(w, 1), "utf8"), staged);
    assert.equal(pageOf(w.t.home, "guide").version, 1);
  });

  it("needs no videos and no folder of hers: it runs on a Mac not set up for the guide", async () => {
    const w = made();
    const asked = [];
    const r = await on({ ...w.t.ctx.deps, build: INSTALLED, run: async (cmd, args) => (asked.push([cmd, args]), { code: 0 }) }, "prompts", "page", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [OPEN] });
    assert.equal(asked.length, 1);
  });

  it("says so plainly when the browser could not be opened, ending 1, with no path in what she reads", async () => {
    const w = made();
    for (const ends of [{ code: 1, stderr: `LSOpenURLsWithRole() failed for ${pageFile(w)}` }, { code: 0, outOfTime: true, stderr: "" }]) {
      const { deps } = depsFor(w, { build: INSTALLED, run: async () => ends });
      const r = await on(deps, "prompts", "page", "local");
      assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["The guide could not be opened in your browser. Say it again. If it says this again, tell Jason."] });
      plain(r);
    }
  });
});

describe("prompts: its forms", () => {
  it("is one of edit.js's commands, with a line in the help that names page local and how's local", () => {
    assert.ok(COMMAND_NAMES.includes("prompts"));
    assert.match(HELP, /^ {2}node edit\.js prompts /m);
    assert.match(HELP, /^ {2}node edit\.js prompts .*\| page \[local\] \| how \["<step>" \[local\]\]$/m);
  });

  it("prints the help and ends 2 for a form it hasn't got", async () => {
    const w = made();
    const { deps } = depsFor(w);
    for (const words of [["page", "now"], ["page", "local", "now"], ["page", "Local"], ["how", "drop", "Local"], ["how", "drop", "local", "now"], ["3fa9c1", "more"], ["3fa9c1", "like"]]) {
      const r = await on(deps, "prompts", ...words);
      assert.deepEqual({ code: r.code, said: r.said }, { code: 2, said: [HELP] }, words.join(" "));
    }
  });
});

describe("prompts page and how, in her chat in the Mac app: the guide opens beside the chat (L5, part 3)", () => {
  const CHAT = "0b0f4a3e-6c55-4d3a-9a4e-0c3f6d1a2b4c";
  const APP = { BRIMM_STUDIO_CHAT: "1", CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT };
  const OPEN_BESIDE = "The guide is open beside this chat.";

  it("opens the guide beside the app's chat and prints nothing to publish", async (t) => {
    const w = made();
    herFolder(w);
    standInWindow(t, w.t.home);
    const { deps, asked } = depsFor(w, { build: INSTALLED, env: APP });
    const r = await on(deps, "prompts", "page");
    assert.deepEqual([r.said, r.code], [[OPEN_BESIDE], 0]);
    assert.deepEqual(asked, []);
    const shown = readShow(w.t.home);
    assert.deepEqual([shown.chat, shown.page, Number.isInteger(shown.at)], [CHAT, "guide", true]);
    assert.equal(stagedPage(w.t.home, studioFolder(w.t.home), "guide").file, stagedFile(w, 1));
  });

  it("says a how-to's line, that the guide is open beside the chat, and its card", async (t) => {
    const w = made();
    herFolder(w);
    standInWindow(t, w.t.home);
    const { deps } = depsFor(w, { build: INSTALLED, env: APP });
    const r = await on(deps, "prompts", "how", "drop");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(r.said.slice(0, 2), [STEPS.find((s) => s.id === "drop").line, OPEN_BESIDE]);
    assert.equal(r.said.length, 3, r.text);
    assert.deepEqual(cardIn(r.said[2]), stepCard("drop"));
    assert.equal(readShow(w.t.home).page, "guide");
  });

  it("says the guide is open only when the window says it shows it", async (t) => {
    const fault = `This page couldn't be shown. Say "open it in my browser".`;
    for (const shown of [false, null]) {
      const w = made();
      herFolder(w);
      if (shown !== null) standInWindow(t, w.t.home, { shown });
      const { deps } = depsFor(w, { build: INSTALLED, env: APP });
      deps.pageLimit = 100;
      const page = await on(deps, "prompts", "page");
      assert.deepEqual([page.code, page.said], [1, [fault]], String(shown));
      const how = await on(deps, "prompts", "how", "drop");
      assert.ok(how.said.includes(fault), how.text);
      assert.ok(!how.said.includes(OPEN_BESIDE), how.text);
    }
  });

  it("does today's in the old chat", async () => {
    const w = made();
    herFolder(w);
    const { deps } = depsFor(w, { build: INSTALLED, env: { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT } });
    for (const words of [["page"], ["how", "drop"]]) {
      const r = await on(deps, "prompts", ...words);
      assert.equal(r.code, 0, r.text);
      assert.ok(r.said.some((line) => line.startsWith(PUBLISH)), r.text);
      assert.ok(r.said.includes(READY), r.text);
    }
    assert.equal(readShow(w.t.home), null);
  });

  it("says the page could not be made where the chat's id can't be told, or the file to show it can't be written", async () => {
    const w = made();
    herFolder(w);
    const none = await on(depsFor(w, { build: INSTALLED, env: { BRIMM_STUDIO_CHAT: "1" } }).deps, "prompts", "page");
    assert.equal(none.code, 1, none.text);
    assert.deepEqual(none.said, ["The guide page could not be made on this Mac. Say it again. If it says this again, tell Jason."]);
    mkdirSync(pageFile_(w.t.home), { recursive: true });
    const kept = await on(depsFor(w, { build: INSTALLED, env: APP }).deps, "prompts", "page");
    assert.deepEqual([kept.code, kept.said], [1, none.said]);
  });
});

describe("prompts how: a how-to question, answered at its step of the guide (Jason, 11 Dec), the step first in the side panel (13 Dec)", () => {
  it("lists each step's id and title, alone", async () => {
    const w = made();
    const { deps, asked } = depsFor(w);
    const r = await on(deps, "prompts", "how");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: STEPS.map((s) => `${s.id}: ${s.title}`) });
    assert.deepEqual(asked, []);
  });

  it("says the step's line, stages the guide with that step first, says its line and the exact publish for her chat, and prints the step's card", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "how", "drop");
    const drop = STEPS.find((s) => s.id === "drop");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.length, 4, r.text);
    assert.deepEqual(r.said.slice(0, 2), [drop.line, READY]);
    const page = pageOf(w.t.home, "guide");
    assert.equal(r.said[2], publishLine(page));
    assert.deepEqual(publishIn(r.said[2]), publishInput(page));
    assert.deepEqual(cardIn(r.said[3]), stepCard("drop"));
    assert.deepEqual(asked, [], "nothing is opened: her chat shows the page");
    const html = pageHtml({ version: "1.1.0 (build 6)", first: "drop" });
    assert.equal(readFileSync(pageFile(w), "utf8"), html);
    assert.equal(readFileSync(page.file, "utf8"), html, "staged byte for byte, the step first");
    assert.equal(page.file, stagedFile(w, 1));
    assert.deepEqual(readdirSync(join(support(w), "guide")).sort(), ["files.json", "index.html"], "no step page beside it, and no temporary file");
    plainHers(r);
  });

  it("puts each step first when asked about it", async () => {
    const w = made();
    herFolder(w);
    const { deps } = depsFor(w, { build: INSTALLED });
    for (const step of STEPS) {
      const r = await on(deps, "prompts", "how", step.id);
      assert.equal(r.code, 0, `${step.id}: ${r.text}`);
      assert.equal(readFileSync(publishIn(r.said[2]).file_path, "utf8"), pageHtml({ version: "1.1.0 (build 6)", first: step.id }), step.id);
    }
  });

  it("says the step's line and then that the page could not be made when it can't be staged, ending 1, with no publish and no card", async () => {
    const w = made();
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "how", "drop");
    const drop = STEPS.find((s) => s.id === "drop");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: [drop.line, "The guide page could not be made on this Mac. Say it again. If it says this again, tell Jason."] });
    assert.deepEqual(asked, []);
  });

  it("refuses a step not in the guide, ending 1, and writes, stages and opens nothing", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w);
    const r = await on(deps, "prompts", "how", "nope");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["That is not a step of the guide."] });
    assert.deepEqual(asked, []);
    assert.equal(existsSync(pageFile(w)), false);
    assert.equal(pageOf(w.t.home, "guide"), null);
  });

  it("is asked wrongly with two steps: the help, ending 2", async () => {
    const { deps } = depsFor(made());
    const r = await on(deps, "prompts", "how", "drop", "read");
    assert.equal(r.code, 2);
    assert.deepEqual(r.said, [HELP]);
  });
});

// Where her chat could not publish a how-to question's page, the guide opens in her browser at that step, not at its top (Jason, 11 Dec): the
// page with that step first, as `prompts page local` opens the whole guide. Its one line is hers; the step's line and card came before.
describe('prompts how "<step>" local: a how-to question\'s guide in her browser, its step first, where her chat could not publish it', () => {
  it("writes the guide with that step first and opens it in her browser, saying only its line: no step line, no card, nothing staged", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "how", "drop", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [OPEN] });
    assert.deepEqual(asked, [["/usr/bin/open", [pageFile(w)]]]);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)", first: "drop" }));
    assert.deepEqual(readdirSync(join(support(w), "guide")), ["index.html"], "no files.json, and no temporary file");
    assert.equal(pageOf(w.t.home, "guide"), null);
    assert.equal(existsSync(join(studioFolder(w.t.home), STORYBOARDS)), false);
    plain(r);
    // Each step first when asked about it.
    for (const step of STEPS) {
      const each = await on(deps, "prompts", "how", step.id, "local");
      assert.deepEqual({ code: each.code, said: each.said }, { code: 0, said: [OPEN] }, step.id);
      assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)", first: step.id }), step.id);
    }
  });

  it("after its page was staged and the publish failed, opens that step's guide in her browser and leaves the staged page as it was", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    assert.equal((await on(deps, "prompts", "how", "read")).code, 0);
    const staged = readFileSync(stagedFile(w, 1), "utf8");
    const r = await on(deps, "prompts", "how", "read", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [OPEN] });
    assert.deepEqual(asked, [["/usr/bin/open", [pageFile(w)]]]);
    assert.equal(readFileSync(pageFile(w), "utf8"), pageHtml({ version: "1.1.0 (build 6)", first: "read" }));
    assert.equal(readFileSync(stagedFile(w, 1), "utf8"), staged);
    assert.equal(pageOf(w.t.home, "guide").version, 1);
  });

  it("needs no videos and no folder of hers: it runs on a Mac not set up for the guide", async () => {
    const w = made();
    const asked = [];
    const r = await on({ ...w.t.ctx.deps, build: INSTALLED, run: async (cmd, args) => (asked.push([cmd, args]), { code: 0 }) }, "prompts", "how", "drop", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 0, said: [OPEN] });
    assert.deepEqual(asked, [["/usr/bin/open", [pageFile(w)]]]);
  });

  it("refuses a step not in the guide, ending 1, and writes and opens nothing", async () => {
    const w = made();
    herFolder(w);
    const { deps, asked } = depsFor(w, { build: INSTALLED });
    const r = await on(deps, "prompts", "how", "nope", "local");
    assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["That is not a step of the guide."] });
    assert.deepEqual(asked, []);
    assert.equal(existsSync(pageFile(w)), false);
  });

  it("says so plainly when the browser could not be opened, ending 1, with no path in what she reads", async () => {
    const w = made();
    for (const ends of [{ code: 1, stderr: `LSOpenURLsWithRole() failed for ${pageFile(w)}` }, { code: 0, outOfTime: true, stderr: "" }]) {
      const { deps } = depsFor(w, { build: INSTALLED, run: async () => ends });
      const r = await on(deps, "prompts", "how", "drop", "local");
      assert.deepEqual({ code: r.code, said: r.said }, { code: 1, said: ["The guide could not be opened in your browser. Say it again. If it says this again, tell Jason."] });
      plain(r);
    }
  });
});

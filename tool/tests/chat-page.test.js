// The page her chat in the Mac app shows beside it (L5, part 3, ruling M7): which one, as Studio's commands write it and the host reads
// it (chat-page.js), and the check that a staged page is still as it was staged (storyboard-opening.js stagedPage). Everything is in
// made-up homes under the temp folder.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PAGE_WORDS, chatOf, inAppChat, pageFile, readShow, showPage, showStaged } from "../chat-page.js";
import { stagePage, stagedPage } from "../storyboard-opening.js";
import { studioFolder } from "../studio.js";
import { PROMPTS } from "../prompts.js";

const CHAT = "0b0f4a3e-6c55-4d3a-9a4e-0c3f6d1a2b4c";
const OTHER = "11111111-2222-4333-8444-555555555555";
const NOW = Date.parse("2026-12-28T15:00:00.000Z");
const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const APP = { BRIMM_STUDIO_CHAT: "1", CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT };

/** A made-up home with her folder, and `stage()`, which stages a page there as Studio does. */
function world(t) {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-chat-page-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const folder = studioFolder(home);
  mkdirSync(folder, { recursive: true });
  const from = join(home, "from");
  mkdirSync(join(from, "fonts"), { recursive: true });
  writeFileSync(join(from, "index.html"), "<!doctype html><p>Made up.</p>");
  writeFileSync(join(from, "fonts", "a.ttf"), "font");
  writeFileSync(join(from, "files.json"), JSON.stringify(["fonts/a.ttf"]));
  const stage = (slug = "guide", kind = "guide") => stagePage(home, folder, { from, slug, kind, title: "Your Studio guide" });
  return { home, folder, from, stage };
}

describe("whose chat a command is run in", () => {
  it("is the app's only with its mark, and has an id only when Claude Code's session id is one", () => {
    assert.equal(inAppChat(APP), true);
    assert.equal(chatOf(APP), CHAT);
    for (const env of [{}, { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT }, { ...APP, BRIMM_STUDIO_CHAT: "0" }, undefined]) {
      assert.deepEqual([inAppChat(env), chatOf(env)], [false, null], JSON.stringify(env));
    }
    for (const id of [undefined, "", "abc", `${CHAT}x`, `${CHAT}\n`]) assert.equal(chatOf({ ...APP, CLAUDE_CODE_SESSION_ID: id }), null, String(id));
  });
});

describe("the page to show", () => {
  it("is written whole, for the chat that asked, as a file only she can read", (t) => {
    const { home } = world(t);
    assert.equal(readShow(home), null);
    assert.equal(showPage(home, { chat: CHAT, page: "guide", now: NOW }), true);
    assert.equal(readFileSync(pageFile(home), "utf8"), `${JSON.stringify({ version: 1, at: NOW, chat: CHAT, page: "guide" })}\n`);
    assert.equal(dirname(pageFile(home)), join(home, "Library", "Application Support", "BRIMM Video"));
    assert.equal(statSync(pageFile(home)).mode & 0o777, 0o600);
    assert.deepEqual(readShow(home), { at: NOW, chat: CHAT, page: "guide" });
    assert.equal(showPage(home, { chat: CHAT, page: "style", now: NOW + 1 }), true);
    assert.deepEqual(readShow(home), { at: NOW + 1, chat: CHAT, page: "style" });
  });

  it("is not written for no chat, a name that is no page's, or a time that is none", (t) => {
    const { home } = world(t);
    for (const given of [{ chat: null }, { chat: "abc" }, { page: "../x" }, { page: "" }, { page: undefined }, { now: -1 }, { now: 1.5 }, { now: undefined }]) {
      assert.equal(showPage(home, { chat: CHAT, page: "guide", now: NOW, ...given }), false, JSON.stringify(given));
    }
    assert.equal(readShow(home), null);
  });

  it("says no when it can't be written, and leaves nothing behind", (t) => {
    const { home } = world(t);
    mkdirSync(pageFile(home), { recursive: true });
    assert.equal(showPage(home, { chat: CHAT, page: "guide", now: NOW }), false);
    assert.equal(readShow(home), null);
  });

  it("is read only as it was written: not through a link, not too big, not another shape", (t) => {
    const { home } = world(t);
    const good = { version: 1, at: NOW, chat: CHAT, page: "guide" };
    mkdirSync(dirname(pageFile(home)), { recursive: true });
    for (const text of ["", "x", "[]", "null", JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, at: "now" }), JSON.stringify({ ...good, at: -1 }),
      JSON.stringify({ ...good, chat: "abc" }), JSON.stringify({ ...good, page: "a/b" }), `${JSON.stringify(good)}${" ".repeat(1024)}`]) {
      writeFileSync(pageFile(home), text);
      assert.equal(readShow(home), null, text.slice(0, 60));
    }
    const elsewhere = join(home, "elsewhere.json");
    writeFileSync(elsewhere, JSON.stringify(good));
    rmSync(pageFile(home));
    symlinkSync(elsewhere, pageFile(home));
    assert.equal(readShow(home), null);
    // Writing over a link replaces the link, not what it leads to.
    assert.equal(showPage(home, { chat: OTHER, page: "guide", now: NOW }), true);
    assert.equal(readFileSync(elsewhere, "utf8"), JSON.stringify(good));
  });
});

describe("a staged page, checked before it is shown", () => {
  it("is the registry's page when its stage is in her folder and every file is as staged", (t) => {
    const { home, folder, stage } = world(t);
    const staged = stage();
    const page = stagedPage(home, folder, "guide");
    assert.deepEqual([page.id, page.kind, page.title, page.stage, page.file], ["guide", "guide", "Your Studio guide", staged.stage, staged.file]);
    assert.equal(stagedPage(home, folder, "style"), null, "an id that is not there");
  });

  it("is none with a file changed by one byte, one made a link, or a stage outside her folder", (t) => {
    const { home, folder, stage } = world(t);
    const { stage: at } = stage();
    for (const rel of ["index.html", join("fonts", "a.ttf")]) {
      const file = join(at, rel);
      const before = readFileSync(file);
      appendFileSync(file, "x");
      assert.equal(stagedPage(home, folder, "guide"), null, `${rel}: one byte more`);
      writeFileSync(file, before);
      assert.notEqual(stagedPage(home, folder, "guide"), null, `${rel}: as staged again`);
      renameSync(file, `${file}.was`);
      symlinkSync(`${file}.was`, file);
      assert.equal(stagedPage(home, folder, "guide"), null, `${rel}: a link`);
      rmSync(file);
      renameSync(`${file}.was`, file);
    }
    const other = join(home, "Elsewhere");
    mkdirSync(other);
    assert.equal(stagedPage(home, other, "guide"), null, "staged in another folder than hers");
    assert.equal(stagedPage(home, join(home, "not there"), "guide"), null);
  });

  it("is shown by its id, for the app's chat alone", (t) => {
    const { home, stage } = world(t);
    stage();
    assert.equal(showStaged(home, "guide", { env: {}, now: NOW }), false);
    assert.equal(showStaged(home, "style", { env: APP, now: NOW }), false);
    assert.equal(readShow(home), null);
    assert.equal(showStaged(home, "guide", { env: APP, now: NOW }), true);
    assert.deepEqual(readShow(home), { at: NOW, chat: CHAT, page: "guide" });
  });
});

describe("the words", () => {
  it("are held for Jason's word", () => {
    for (const [key, words] of Object.entries(PAGE_WORDS)) {
      assert.equal(APPROVAL.move[key], words, key);
    }
    assert.deepEqual(Object.keys(PAGE_WORDS), ["guideOpen", "boardOpen", "styleNew", "styleNow"]);
  });
});

describe("the words about the storyboard, which both chats say", () => {
  it("names no side panel, in the guide, the prompt cards or the guide page", () => {
    // Comments aside: what is left of each file is what it can say.
    const said = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const name of ["guide.js", "prompts.js", "prompts-page.js"]) assert.doesNotMatch(said(name), /side panel/, name);
  });

  it("says what the storyboard's two prompts do, in words held for Jason's word", () => {
    const does = (say) => PROMPTS.find((p) => p.say === say).does;
    assert.equal(does("Show me the storyboard"), "The edit's storyboard, for your notes.");
    assert.equal(does("My notes are in"), "Pass on your notes on the storyboard.");
    assert.equal(APPROVAL.move.boardDoes, does("Show me the storyboard"));
    assert.equal(APPROVAL.move.notesDoes, does("My notes are in"));
    assert.equal(APPROVAL.move.boardStep, `<its> Reel Kit storyboard is ready. Say "show me the storyboard" to see it and give your notes, then "make the changes", or "looks good, render it" if it is right.`);
  });
});

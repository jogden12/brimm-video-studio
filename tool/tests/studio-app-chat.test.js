// The window's side of her chat in the app (design 2026-12-23-chat-in-the-app; plan L5 part 2): the line protocol, the titles, a card's
// answers, the state one window holds, Claude's words as plain shapes and the host as a child. Chat.swift, ChatText.swift and
// ChatClient.swift are asked through studio-check; what studio-check cannot compile (the model and the views) is read as text.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CHAT_WORDS } from "../chat-host.js";
import { CHAT_ID, CHAT_VIDEO, EVENTS } from "./chat-events.js";
import { check, noChecker } from "./studio-app-check.js";

const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const source = (name) => readFileSync(`${SOURCES}${name}`, "utf8");

/** studio-check's answer to `command`, which must have ended with 0. */
function ask(command, args = [], input = "") {
  const ran = check(command, args, { input });
  assert.equal(ran.status, 0, `studio-check ${command} ${args.join(" ")} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

const APP = "/Applications/BRIMM Video Studio.app";
const NODE = `${APP}/Contents/Resources/node/bin/node`;
const OWN = `${APP}/Contents/Resources/Studio/tool`;
const CHECKOUT = "/Users/jason/Claude Code/brimm-video-studio";

describe("whether the app has a chat, and how its host runs", { skip: noChecker }, () => {
  it("shows none in a real build until part 3 ships it, and shows the stand-in's in a stand-in build", () => {
    // The arguments are: shipped, the build is a stand-in.
    assert.deepEqual(ask("chat-offered", ["false", "false"]), { offered: false, shipped: false });
    assert.deepEqual(ask("chat-offered", ["false", "true"]), { offered: true, shipped: false });
    assert.deepEqual(ask("chat-offered", ["true", "false"]), { offered: true, shipped: false });
  });

  it("runs chat-host.js with no argument: the app's own on a laptop, the checkout's on the Mac Studio, nothing before it is known", () => {
    assert.deepEqual(ask("chat-command", [APP, "laptop", "none"]), { program: NODE, arguments: [`${OWN}/chat-host.js`] });
    assert.deepEqual(ask("chat-command", [APP, "laptop", CHECKOUT]), { program: NODE, arguments: [`${OWN}/chat-host.js`] });
    assert.deepEqual(ask("chat-command", [APP, "dev", CHECKOUT]), { program: NODE, arguments: [`${CHECKOUT}/tool/chat-host.js`] });
    assert.equal(ask("chat-command", [APP, "dev", "none"]), null);
  });
});

describe("the host's lines", { skip: noChecker }, () => {
  const lines = (list) => ask("chat-lines", [], list.map((line) => `${line}\n`).join(""));

  it("reads one good line of every event", () => {
    assert.deepEqual(lines(EVENTS.map((event) => JSON.stringify(event))), { read: EVENTS.map(() => true) });
  });

  it("passes over a line that is not one, whole", () => {
    const bad = ["", "words", "[]", '{"event":"chats","chats":[]}', '{"chat":2,"event":"chats","chats":[]}', '{"chat":1,"event":"else"}',
      '{"chat":1,"event":"text","id":"a","block":"b1"}', '{"chat":1,"event":"card","id":"a","card":"c","questions":"no"}'];
    assert.deepEqual(lines(bad), { read: bad.map(() => false) });
  });
});

describe("a chat's title and the line under it", { skip: noChecker }, () => {
  it("names a chat by its video, else by when it began, and says when a held one goes", () => {
    const SESSION = "s20261208-1000-k5";
    const chat = { id: CHAT_ID, video: null, started: "2026-12-14T15:05:00.000Z", last: "2026-12-20T15:05:00.000Z", open: false, goes: true, held: false };
    const chats = [{ ...chat, video: CHAT_VIDEO }, { ...chat, video: SESSION, held: true }, { ...chat, video: "v-gone" }, chat, { ...chat, held: true, goes: false }];
    const input = JSON.stringify({ line: JSON.stringify({ chat: 1, event: "chats", chats }), names: { [CHAT_VIDEO]: "Spring offer", [SESSION]: "Session, 8 Dec" } });
    assert.deepEqual(ask("chat-titles", ["America/New_York"], input), [
      ["Spring offer", "14 Dec 10:05"],
      ["Session, 8 Dec", "Deleted after today"],
      ["Chat, 14 Dec 10:05", null],
      ["Chat, 14 Dec 10:05", null],
      ["Chat, 14 Dec 10:05", null]
    ]);
  });
});

describe("a card's answers", { skip: noChecker }, () => {
  const one = { question: "Which?", header: "Kind", many: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] };
  const any = { ...one, many: true };
  const card = (questions, ...acts) => ask("chat-card", [], JSON.stringify({ questions, acts }));

  it("answers one question of one choice by one pick", () => {
    assert.deepEqual(card([one], ["pick", 0, 1]), { atOnce: true, answers: [{ picked: ["B"] }] });
  });

  it("waits until every question has its answer, and keeps many picks in the options' order", () => {
    assert.deepEqual(card([one, any], ["pick", 0, 0]), { atOnce: false, answers: null });
    assert.deepEqual(card([one, any], ["pick", 0, 0], ["pick", 0, 1], ["pick", 1, 1], ["pick", 1, 0]), { atOnce: false, answers: [{ picked: ["B"] }, { picked: ["A", "B"] }] });
    assert.deepEqual(card([any], ["pick", 0, 1], ["pick", 0, 1]), { atOnce: false, answers: null });
  });

  it("takes her own words in place of a pick, and no blank ones", () => {
    assert.deepEqual(card([one], ["pick", 0, 1], ["type", 0, "  "]), { atOnce: true, answers: null });
    assert.deepEqual(card([one], ["type", 0, "Neither"]), { atOnce: true, answers: [{ typed: "Neither" }] });
  });
});

describe("the words the host and the window both say", () => {
  it("keeps the window's copies word for word", () => {
    const library = source("Library.swift");
    for (const [name, key] of [["chatChecking", "checking"], ["chatAnswering", "answering"], ["chatBefore", "before"], ["chatTooLong", "long"], ["chatNext", "next"]]) {
      assert.ok(library.includes(`static let ${name} = ${JSON.stringify(CHAT_WORDS[key])}`), name);
      assert.ok(APPROVAL.window.includes(CHAT_WORDS[key]), key);
    }
  });
});

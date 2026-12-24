// The window's side of her chat in the app (design 2026-12-23-chat-in-the-app; plan L5 part 2): the line protocol, the titles, a card's
// answers, the state one window holds, Claude's words as plain shapes and the host as a child. Chat.swift, ChatText.swift and
// ChatClient.swift are asked through studio-check; what studio-check cannot compile (the model and the views) is read as text.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAT_WORDS } from "../chat-host.js";
import { MOVE_WORDS, moveFile, noteFailedReply, noteGoodChat, oldChat } from "../chat-move.js";
import { CHAT_ID, CHAT_VIDEO, EVENTS } from "./chat-events.js";
import { PAGE_WORDS } from "../chat-page.js";
import { check, noChecker } from "./studio-app-check.js";

const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const source = (name) => readFileSync(`${SOURCES}${name}`, "utf8");

/** `name`'s code: its lines that are only a comment left out. */
const code = (name) => source(name).split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
/** From `start` to the next line that is `end` alone: a member of a type ("    }"), or a top-level function ("}"). */
function upTo(text, start, end) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const stop = text.indexOf(`\n${end}\n`, at);
  return text.slice(at, stop < 0 ? undefined : stop);
}
const member = (text, start) => upTo(text, start, "    }");
const topLevel = (text, start) => upTo(text, start, "}");

/** studio-check's answer to `command`, which must have ended with 0. */
function ask(command, args = [], input = "", env = undefined) {
  const ran = check(command, args, { input, env });
  assert.equal(ran.status, 0, `studio-check ${command} ${args.join(" ")} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

const APP = "/Applications/BRIMM Video Studio.app";
const NODE = `${APP}/Contents/Resources/node/bin/node`;
const OWN = `${APP}/Contents/Resources/Studio/tool`;
const CHECKOUT = "/Users/jason/Claude Code/brimm-video-studio";

describe("whether the app has a chat, and how its host runs", { skip: noChecker }, () => {
  it("is in a real build and a stand-in one, now it is shipped", () => {
    // The arguments are: shipped, the build is a stand-in.
    assert.deepEqual(ask("chat-offered", ["false", "false"]), { offered: false, shipped: true });
    assert.deepEqual(ask("chat-offered", ["false", "true"]), { offered: true, shipped: true });
    assert.deepEqual(ask("chat-offered", ["true", "false"]), { offered: true, shipped: true });
  });

  it("runs chat-host.js with no argument: the app's own on a laptop, the checkout's on the Mac Studio, nothing before it is known", () => {
    assert.deepEqual(ask("chat-command", [APP, "laptop", "none"]), { program: NODE, arguments: [`${OWN}/chat-host.js`] });
    assert.deepEqual(ask("chat-command", [APP, "laptop", CHECKOUT]), { program: NODE, arguments: [`${OWN}/chat-host.js`] });
    assert.deepEqual(ask("chat-command", [APP, "dev", CHECKOUT]), { program: NODE, arguments: [`${CHECKOUT}/tool/chat-host.js`] });
    assert.equal(ask("chat-command", [APP, "dev", "none"]), null);
  });
});

describe("a chat that couldn't start is noted by the app", { skip: noChecker }, () => {
  const T0 = Date.parse("2026-12-28T15:00:00.000Z");
  const failures = (...steps) => ask("chat-run", [], JSON.stringify([["started"], ...steps.flatMap((s) => (typeof s[0] === "string" ? [s] : s))])).state.failures;
  const told = (code, words) => ["took", { chat: 1, event: "ended", code, words }];

  it("counts a host that ends before it is ready, never starts, never comes or dies with nothing said", () => {
    assert.equal(failures(["hostEnded", 1]), 1);
    assert.equal(failures(["hostEnded", -1]), 1);
    assert.equal(failures(["gaveUp"]), 1);
    assert.equal(failures(["took", { chat: 1, event: "ready", chats: [] }], ["hostEnded", 9]), 1);
  });

  it("counts no quit she asked for, and none whose end the host said itself", () => {
    assert.equal(failures(["quitting"], ["hostEnded", 1]), 0);
    assert.equal(failures(["quitting"], ["gaveUp"]), 0);
    assert.equal(failures(["quitting"], told("asked", ""), ["hostEnded", 0]), 0);
    assert.equal(failures(told("second", CHAT_WORDS.second), ["hostEnded", 0]), 0);
    // The host noted its own fault (chat-host.js).
    assert.equal(failures(told("fault", CHAT_WORDS.shut), ["hostEnded", 0]), 0);
  });

  const withHome = (run) => () => {
    const home = mkdtempSync(join(tmpdir(), "brimm-chat-failed-"));
    try {
      run(home, (now = T0) => ask("chat-failed", [home, String(now)]).noted);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  };
  const record = (home) => JSON.parse(readFileSync(moveFile(home), "utf8"));
  const put = (home, text) => {
    mkdirSync(dirname(moveFile(home)), { recursive: true });
    writeFileSync(moveFile(home), text);
  };
  const on = (home, days) => oldChat(home, { installed: true, keep: false, shipped: true, now: T0 + days * 86400000 });

  it("writes the failure where chat-move.js reads it, for this Mac user alone, and leaves the settings be", withHome((home, note) => {
    const settings = join(dirname(moveFile(home)), "settings.json");
    mkdirSync(dirname(settings), { recursive: true });
    writeFileSync(settings, '{"machine":"Made-up"}\n');
    assert.equal(note(), true);
    assert.deepEqual(record(home), { version: 1, began: null, failed: new Date(T0).toISOString() });
    assert.equal(statSync(moveFile(home)).mode & 0o777, 0o600);
    assert.deepEqual(on(home, 99), { over: false, line: "" });
    assert.equal(readFileSync(settings, "utf8"), '{"machine":"Made-up"}\n');
    assert.deepEqual(readdirSync(dirname(settings)).sort(), ["chat-move.json", "settings.json"]);
    noteGoodChat(home, T0 + 86400000);
    assert.equal(on(home, 15).over, true);
  }));

  it("keeps the date the two weeks count from, a reply not finished, and the first failure's date", withHome((home, note) => {
    noteGoodChat(home, T0 - 20 * 86400000);
    noteFailedReply(home);
    const began = record(home).began;
    assert.equal(on(home, 0).over, true);
    assert.equal(note(), true);
    assert.deepEqual(record(home), { version: 1, began, failed: new Date(T0).toISOString(), missed: true });
    assert.equal(on(home, 0).over, false);
    const held = [readFileSync(moveFile(home), "utf8"), statSync(moveFile(home)).ino];
    assert.equal(note(T0 + 86400000), true);
    assert.deepEqual([readFileSync(moveFile(home), "utf8"), statSync(moveFile(home)).ino], held);
  }));

  it("writes over one that doesn't read, never through a link, and never throws", withHome((home, note) => {
    put(home, "{");
    assert.equal(note(), true);
    assert.equal(record(home).failed, new Date(T0).toISOString());
    rmSync(moveFile(home));
    const target = join(home, "elsewhere.json");
    writeFileSync(target, "made-up\n");
    symlinkSync(target, moveFile(home));
    assert.equal(note(), true);
    assert.equal(readFileSync(target, "utf8"), "made-up\n");
    assert.equal(lstatSync(moveFile(home)).isSymbolicLink(), false);
    rmSync(moveFile(home));
    mkdirSync(moveFile(home));
    assert.equal(note(), false);
    assert.deepEqual(readdirSync(dirname(moveFile(home))), ["chat-move.json"], "no file left beside it");
  }));

  it("notes nothing while an update is replacing the app, and does once its marker has lapsed", withHome((home, note) => {
    const marker = join(dirname(moveFile(home)), "updating.json");
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, "{}");
    utimesSync(marker, new Date(T0 - 30000), new Date(T0 - 30000));
    assert.equal(note(), false);
    assert.equal(existsSync(moveFile(home)), false);
    utimesSync(marker, new Date(T0 - 600000), new Date(T0 - 600000));
    assert.equal(note(), true);
  }));

  it("then has her folder's skill put back by the host's own script, run for that alone", () => {
    assert.deepEqual(ask("chat-failed-command", [APP, "laptop", "none"]), { program: NODE, arguments: [`${OWN}/chat-host.js`, "--failed"] });
    assert.deepEqual(ask("chat-failed-command", [APP, "dev", CHECKOUT]), { program: NODE, arguments: [`${CHECKOUT}/tool/chat-host.js`, "--failed"] });
    assert.equal(ask("chat-failed-command", [APP, "dev", "none"]), null);
  });

  it("is wired in the app: the model says so, and a practice run notes nothing", () => {
    assert.match(member(code("ChatModel.swift"), "    private func act("), /failures > [^\n]*\n?[\s\S]*onFailed\?\(\)/);
    const app = code("AppModel.swift");
    assert.match(app, /chat\.onFailed = /);
    assert.match(member(app, "    private func noteChatFailure("), /!fake, noteChatStartFailed\(home: home, now: Date\(\)\)[\s\S]*chatFailedCommand\(/);
  });

  it("says the way back in its line, as the old chat will be open", () => {
    assert.ok(APPROVAL.window.includes(`Chat couldn't start. Ask Jason. ${MOVE_WORDS.wayBack}`));
    assert.ok(source("Library.swift").includes(`static let chatFailed = "Chat couldn't start. Ask Jason. ${MOVE_WORDS.wayBack}"`));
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
    assert.ok(library.includes(`static let pageFault = ${JSON.stringify(PAGE_WORDS.pageFault)}`), "the page's words");
    assert.ok(library.includes(`static let stylePageFault = ${JSON.stringify(PAGE_WORDS.stylePageFault)}`), "the style board's words");
    assert.ok(library.includes(`static let close = ${JSON.stringify(APPROVAL.move.close)}`), "Close");
  });
});

// MARK: The state one window holds (Chat.swift's ChatState, through studio-check chat-run)

const A = CHAT_ID;
const B = "33333333-3333-4333-8333-333333333333";
const V = "v20261210-0900-b2";
const W = "v20261211-1200-c3";
/** LibraryWords' lines by name. */
const LIBRARY = Object.fromEntries([...source("Library.swift").matchAll(/static let (\w+) = ("(?:[^"\\]|\\.)*")/g)].map((m) => [m[1], JSON.parse(m[2])]));

// Every helper gives a list of steps but `ev`, `card` and `dropped`, which give one.
const ev = (event, fields = {}) => ["took", { chat: 1, event, ...fields }];
const up = (chats = []) => [ev("ready", { chats })];
const opened = (id, video, resumed = false) => [ev("checking", { id, words: CHAT_WORDS.checking }), ev("opened", { id, video, resumed })];
const live = (id) => [...up(), ["choose", "new", null], ...opened(id, null)];
const history = (id) => [ev("history", { id, messages: [], more: false })];
const entry = (id, more = {}) => ({ id, video: null, started: "2026-12-14T15:05:00.000Z", last: "2026-12-14T15:05:00.000Z", open: false, goes: true, held: false, ...more });
const card = (id) => ev("card", { id: A, card: id, questions: [{ question: "Which?", header: "Kind", many: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] }] });
const dropped = (message) => ev("message", { id: A, message, state: "dropped" });
const say = (message, words, state = "read") => [
  ["type", words], ["send", message], ev("message", { id: A, message, state }),
  ...(state === "read" ? [ev("turn", { id: A, by: "her", words: CHAT_WORDS.answering })] : [])
];
/** The state after the steps of every list given (a lone step counts as a list of one), the host begun first. */
const run = (...steps) => ask("chat-run", [], JSON.stringify([["started"], ...steps.flatMap((s) => (typeof s[0] === "string" ? [s] : s))]));
/** Each request sent, as its `do` with its video or id. */
const sent = (r) => r.sent.map((s) => (s.do === "list" ? "list" : `${s.do} ${s.video ?? s.id ?? "new"}`));

describe("the chat's state: choosing and opening", { skip: noChecker }, () => {
  it("opens what she chose last, one at a time, and once", () => {
    assert.deepEqual(sent(run(up(), ["choose", { video: V }, null], ["choose", { video: W }, null], ["choose", "new", null])), [`open ${V}`]);
    assert.deepEqual(sent(run(up(), ["choose", { video: V }, null], ["choose", { video: W }, null], ["choose", "new", null], ...opened(A, V))), [`open ${V}`, "open new"]);
    assert.deepEqual(sent(run([["choose", { video: V }, null], ev("ready", { chats: [] })])), [`open ${V}`]);
  });

  it("reads a listed chat back before it goes on, reads only one from before an update, and leaves the open chat open", () => {
    const goes = entry(A, { video: V }), before = entry(B, { video: W, goes: false });
    assert.deepEqual(sent(run(up([goes, before]), ["choose", { video: V }, null])), [`read ${A}`, `open ${A}`]);
    const r = run(up([goes, before]), ["choose", { chat: A }, null], history(A), ...opened(A, V), ["choose", { chat: B }, null], history(B), ["choose", { chat: A }, null]);
    assert.deepEqual(sent(r), [`read ${A}`, `open ${A}`, `read ${B}`]);
    assert.equal(r.state.phase, "ready");
    const old = run(up([before]), ["choose", { chat: B }, null]).state;
    assert.deepEqual([old.phase, old.line, old.boxOpen], ["old", CHAT_WORDS.before, false]);
  });

  it("puts Talk to Claude's sentence in the box, once, after what she had typed, and never sends it", () => {
    const talk = ["choose", { video: V }, "Talk about “Spring offer”"];
    const r = run(up(), talk, ...opened(A, V), talk, ["type", "Wait"], talk);
    assert.equal(r.state.draft, "Wait\nTalk about “Spring offer”");
    assert.equal(sent(r).some((s) => s.startsWith("say")), false);
    assert.equal(run(up(), talk, ...opened(A, V), talk).state.draft, "Talk about “Spring offer”");
  });

  it("keeps Send off until the chat is open and read back, and for blank or too long words", () => {
    const typed = (words) => run(up(), ["choose", "new", null], ...opened(A, null), ["type", words]).state;
    assert.equal(run(up(), ["choose", "new", null], ["type", "Hello"]).state.canSend, false);
    assert.equal(run(up([entry(A)]), ["choose", { chat: A }, null], ...opened(A, null, true), ["type", "Hello"]).state.canSend, false);
    assert.deepEqual([typed("Hello").canSend, typed(" \n").canSend, typed("é".repeat(100000)).canSend], [true, false, true]);
    assert.deepEqual([typed("🙂".repeat(50001)).canSend, typed("🙂".repeat(50001)).line], [false, CHAT_WORDS.long]);
  });

  it("does not take the open chat as open while another is opening, and opens it again after", () => {
    const listed = [...up([entry(A)]), ["choose", { chat: A }, null], ...history(A), ...opened(A, null, true), ["choose", { video: V }, null], ["choose", { chat: A }, null]];
    const waiting = run(...listed, ["type", "Hi"]);
    assert.deepEqual([waiting.state.shown, waiting.state.phase, waiting.state.canSend], [{ chat: A }, "opening", false]);
    const after = run(...listed, ...opened(B, V));
    assert.deepEqual(sent(after), [`read ${A}`, `open ${A}`, `open ${V}`, `open ${A}`]);
  });

  it("takes a video or a new chat chosen again while it opens as the one opening, with its words", () => {
    const r = run(up(), ["choose", { video: V }, null], ev("checking", { id: A, words: CHAT_WORDS.checking }), ["choose", { video: V }, "Talk"], ev("opened", { id: A, video: V, resumed: false }));
    assert.deepEqual([sent(r), r.state.shown, r.state.draft, r.state.phase], [[`open ${V}`], { chat: A }, "Talk", "ready"]);
  });

  it("keeps the words of a chat nothing was said in, for the next one of its kind, and never asks for that chat again", () => {
    const moved = [...live(A), ["type", "Idea"], ["choose", { video: V }, null], ...opened(B, V), ["choose", "new", null]];
    const r = run(...moved);
    assert.deepEqual([sent(r).at(-1), r.state.draft], ["open new", "Idea"]);
    const again = run(...live(A), ["type", "Idea"], ["hostEnded", 1], ["started"], ...up());
    assert.deepEqual([sent(again).at(-1), again.state.draft], ["open new", "Idea"]);
    const shut = run(...live(A), ["type", "Idea"], ev("shut", { id: A, code: "ended", words: "x" }), ["openAgain"]);
    assert.deepEqual([sent(shut).at(-1), shut.state.draft], ["open new", "Idea"]);
  });

  it("does not take the open chat's shut as the end of another chat's opening", () => {
    const r = run(...live(A), ["choose", { video: V }, null], ev("shut", { id: A, code: "ended", words: "x" }), ...opened(B, V));
    assert.deepEqual([r.state.shown, r.state.phase, r.state.line], [{ chat: B }, "ready", null]);
  });

  it("opens the chat shown again after Try again", () => {
    const r = run(...live(A), ["hostEnded", 1], ["started"], ev("ready", { chats: [entry(A)] }), ...opened(A, null, true));
    assert.deepEqual([r.state.phase, r.state.host, sent(r).at(-1)], ["ready", "up", `open ${A}`]);
  });
});

describe("an app that is quitting", { skip: noChecker }, () => {
  it("no longer counts a chat as answering, so a quit that is asked for twice asks once", () => {
    const sent = run(...up(), ["choose", "new", null], ...opened(A, null), ["type", "go"], ["send", "m1"]);
    assert.equal(sent.state.answering, true);
    const quit = run(...up(), ["choose", "new", null], ...opened(A, null), ["type", "go"], ["send", "m1"], ["quitting"]);
    assert.equal(quit.state.answering, false);
  });
});

describe("the head of the thread", { skip: noChecker }, () => {
  it("knows the video of the chat shown: the one asked for, the listed one's, or the one opened here", () => {
    assert.equal(run(...up(), ["choose", { video: V }, null]).state.shownVideo, V);
    assert.equal(run(...up(), ["choose", { video: V }, null], ...opened(A, V)).state.shownVideo, V);
    assert.equal(run(...up([entry(A, { video: W })]), ["choose", { chat: A }, null]).state.shownVideo, W);
    assert.equal(run(...up(), ["choose", "new", null], ...opened(A, null)).state.shownVideo, null);
    assert.equal(run(...up()).state.shownVideo, null);
  });
});

describe("the chat's state: the thread and what she sends", { skip: noChecker }, () => {
  it("keeps an old reply when the chat is opened again and its blocks start at b1", () => {
    const reply = (words) => [ev("text", { id: A, block: "b1", add: words }), ev("turn-end", { id: A, code: "done", words: "" })];
    const r = run(live(A), ...say("m1", "One"), ...reply("First"), ev("shut", { id: A, code: "changed", words: CHAT_WORDS.changed }), ["openAgain"], ...opened(A, null, true), ...say("m2", "Two"), ...reply("Second"));
    assert.deepEqual(r.state.items.filter((i) => i[0] === "claude"), [["claude", "First"], ["claude", "Second"]]);
    assert.equal(new Set(r.state.itemIds).size, r.state.itemIds.length);
  });

  it("shows what she sends during a reply as waiting, last, and gives it back on Stop, before what she typed since", () => {
    const r = run(live(A), ...say("m1", "One"), ...say("m2", "Two", "next"), ...say("m3", "Three", "next"), ev("text", { id: A, block: "b1", add: "Hi" }), ["type", "Four"]);
    assert.deepEqual(r.state.items, [["hers", "One", false], ["claude", "Hi"], ["hers", "Two", true], ["hers", "Three", true]]);
    const stopped = [["stop"], dropped("m2"), dropped("m3"), ev("turn-end", { id: A, code: "stopped", words: "Stopped." })];
    const s = run(live(A), ...say("m1", "One"), ...say("m2", "Two", "next"), ...say("m3", "Three", "next"), ["type", "Four"], ...stopped).state;
    assert.deepEqual([s.draft, s.items, s.answering], ["Two\nThree\nFour", [["hers", "One", false], ["note", "Stopped."]], false]);
  });

  it("loses no words when the chat shuts, the host ends or a message is refused, and gives none back twice", () => {
    const sentTwo = [...live(A), ["type", "One"], ["send", "m1"], ["type", "Two"], ["send", "m2"]];
    for (const end of [[ev("shut", { id: A, code: "ended", words: "x" }), dropped("m1"), dropped("m2")], [["hostEnded", 1]], [["gaveUp"]], [ev("wrong", { do: "say", id: A, code: "not-open", words: "" })]])
      assert.equal(run(...sentTwo, ...end).state.draft, "One\nTwo", JSON.stringify(end));
  });

  it("asks before a reply is stopped for another chat, and opens it when the reply has ended", () => {
    const busy = [...live(A), ...say("m1", "One")];
    const r = run(...busy, ["choose", { video: V }, "Talk"]);
    assert.deepEqual([r.state.ask, r.state.shown], [["leave", { video: V }], { chat: A }]);
    assert.deepEqual(r.sent, run(...busy).sent, "the choice itself sends nothing");
    assert.equal(run(...busy, ["choose", { video: V }, "Talk"], ["cancelAsk"]).state.ask, null);
    const yes = [...busy, ["choose", { video: V }, "Talk"], ["confirm"]];
    assert.deepEqual(sent(run(...yes)).at(-1), `stop ${A}`);
    const after = run(...yes, ev("turn-end", { id: A, code: "stopped", words: "Stopped." }));
    assert.ok(sent(after).includes(`open ${V}`));
    assert.equal(after.state.draft, "Talk");
  });

  it("takes a card's answer once, gives its buttons back if it was refused, and drops it at the turn's end", () => {
    const asked = [...live(A), ...say("m1", "One"), card("c1")];
    assert.equal(run(...asked).state.line, null);
    assert.deepEqual(run(...asked).state.says.at(-1), "Claude asks: Which?");
    const answered = [...asked, ["answer", "c1", [{ picked: ["A"] }]]];
    assert.deepEqual(run(...answered).state.items.at(-1), ["card", "c1", [{ picked: ["A"] }], false]);
    assert.equal(run(...answered, ["answer", "c1", [{ picked: ["B"] }]]).sent.filter((s) => s.do === "answer").length, 1);
    assert.deepEqual(run(...answered, ev("wrong", { do: "answer", id: A, code: "request", words: "" })).state.items.at(-1), ["card", "c1", null, false]);
    assert.deepEqual(run(...asked, ev("turn-end", { id: A, code: "stopped", words: "Stopped." })).state.items.at(-2), ["card", "c1", null, true]);
  });

  it("says each state's one line, as the plan's table has it", () => {
    const asked = ["choose", "new", null], words = CHAT_WORDS, busy = [...live(A), ...say("m1", "One")], more = ["type", "Two"];
    const quiet = ev("quiet", { id: A, words: words.quiet });
    const shut = (code, said) => ev("shut", { id: A, code, words: said });
    const no = LIBRARY.chatFailed;
    for (const [steps, line, boxOpen, canSend, canStop, working] of [
      [[...up(), ["hostEnded", 1]], no, false, false, false, false],
      [[ev("ended", { code: "second", words: words.second })], words.second, false, false, false, false],
      [[...up(), asked, ["gaveUp"]], no, false, false, false, false],
      [[asked, more], words.checking, true, false, false, true],
      [[...up(), asked, ev("checking", { id: A, words: words.testing }), more], words.testing, true, false, false, true],
      [[...up(), asked, ev("checking", { id: A, words: words.checking }), shut("signed-out", words.signedOut), more], words.signedOut, false, false, false, false],
      [[...up(), ["choose", { video: V }, null], ev("wrong", { do: "open", id: "", code: "request", words: "" })], no, false, false, false, false],
      [[...live(A), ev("wrong", { do: "delete", id: A, code: "kept", words: words.kept }), more], words.kept, true, true, false, false],
      [[...busy, card("c1"), more], null, true, true, true, false],
      [[...busy, more], words.answering, true, true, true, true],
      [[...busy, quiet, more], words.quiet, true, true, true, true],
      [[...busy, quiet, ev("text", { id: A, block: "b1", add: "Hi" })], words.answering, true, false, true, true],
      [[...busy, ev("turn-end", { id: A, code: "limit", words: words.limit }), more], null, true, true, false, false],
      [[...live(A), more], null, true, true, false, false]
    ]) {
      const s = run(...steps).state;
      assert.deepEqual([s.line, s.boxOpen, s.canSend, s.canStop, s.working], [line, boxOpen, canSend, canStop, working], JSON.stringify(steps.at(-1)));
    }
  });

  it("shows a refused message's or an unread chat's own words, until she sends or chooses", () => {
    const refused = [...live(A), ["type", "One"], ["send", "m1"], ev("wrong", { do: "say", id: A, code: "long", words: CHAT_WORDS.long })];
    assert.equal(run(...refused).state.line, CHAT_WORDS.long);
    assert.equal(run(...refused, ["send", "m2"]).state.line, CHAT_WORDS.answering);
    const unread = [...up([entry(A)]), ["choose", { chat: A }, null], ev("wrong", { do: "read", id: A, code: "unread", words: CHAT_WORDS.unread }), ...opened(A, null, true)];
    const s = run(...unread, ["type", "Hi"]).state;
    assert.deepEqual([s.line, s.canSend], [CHAT_WORDS.unread, true]);
  });
});

describe("the chat's state: the list, deleting and jobs", { skip: noChecker }, () => {
  it("asks for the list when a chat is first heard, at each turn's end and after a shut", () => {
    const lists = (...steps) => sent(run(...live(A), ...steps)).filter((s) => s === "list").length;
    const end = ev("turn-end", { id: A, code: "done", words: "" });
    assert.deepEqual([lists(), lists(...say("m1", "One")), lists(...say("m1", "One"), end), lists(ev("shut", { id: A, code: "ended", words: "x" }))], [0, 1, 2, 1]);
  });

  it("deletes only on her yes, never while it answers, and shows nothing after", () => {
    const listed = [...live(A), ev("chats", { chats: [entry(A)] })];
    assert.equal(run(...listed, ...say("m1", "One"), ["askDelete", A]).state.ask, null);
    assert.equal(run(...listed, ...say("m1", "One")).state.canDelete, false);
    assert.equal(sent(run(...listed, ["askDelete", A])).includes(`delete ${A}`), false);
    const gone = run(...listed, ["askDelete", A], ["confirm"], ev("deleted", { id: A }));
    assert.deepEqual([sent(gone).at(-1), gone.state.shown, gone.state.phase, gone.state.entries], [`delete ${A}`, null, "none", []]);
  });

  it("says a background job's turn in the thread, and stops each job", () => {
    const r = run(...live(A), ev("jobs", { id: A, jobs: ["j1", "j2"] }), ev("turn", { id: A, by: "job", words: CHAT_WORDS.job }), ["stopJobs"]);
    assert.deepEqual([r.state.items, r.state.jobs], [[["note", CHAT_WORDS.job]], ["j1", "j2"]]);
    assert.deepEqual(r.sent.slice(-2), [{ do: "stop-job", id: A, job: "j1" }, { do: "stop-job", id: A, job: "j2" }]);
  });
});

// MARK: What the host may refuse or shut (part 1 as fixed after its review)

describe("a refusal or a shut the host may now give", { skip: noChecker }, () => {
  const words = CHAT_WORDS;
  const UPDATING = "BRIMM Video Studio is being updated on this Mac. Try again once it has finished.";
  const turnEnd = ev("turn-end", { id: A, code: "done", words: "" });
  const wrong = (act, code, said, id = A) => ev("wrong", { do: act, id, code, words: said });
  const shut = (code, said, id = A) => ev("shut", { id, code, words: said });
  const chats = (...entries) => ev("chats", { chats: entries });
  const jobs = (...list) => ev("jobs", { id: A, jobs: list });
  const onVideo = [...up(), ["choose", { video: V }, null], ...opened(A, V), ...say("m1", "One"), turnEnd, chats(entry(A, { video: V, open: true }))];
  const where = (s) => [s.shown, s.phase, s.line, s.draft];

  it("goes back to the chat with a job when another is refused, so that she can see and stop it", () => {
    const busy = [...live(A), ...say("m1", "One"), turnEnd, chats(entry(A, { open: true })), jobs("j1")];
    const refused = [...busy, ["choose", { video: W }, "Talk W"], wrong("open", "job", words.jobRunning, "")];
    const r = run(...refused);
    assert.deepEqual(where(r.state), [{ chat: A }, "ready", words.jobRunning, ""]);
    assert.deepEqual([r.state.jobs, r.state.items], [["j1"], [["hers", "One", false]]]);
    assert.deepEqual(run(...refused, ["stopJobs"]).sent.at(-1), { do: "stop-job", id: A, job: "j1" });
    // What was put in the other's box waits there, and the line goes when the job does.
    assert.equal(run(...refused, jobs()).state.line, null);
    assert.equal(run(...refused, jobs(), ["choose", { video: W }, null]).state.draft, "Talk W");
  });

  it("takes a chat whose day is past off the page and the list, saying why, her refused words kept for a new one", () => {
    const over = [...onVideo, ["type", "Two"], ["send", "m2"], wrong("say", "day-over", words.dayOver)];
    const s = run(...over).state;
    assert.deepEqual(where(s), [{ video: V }, "shut", words.dayOver, "Two"]);
    assert.deepEqual([s.items, s.entries, s.boxOpen, s.canSend, s.canDelete, s.startsAnew], [[], [], false, false, false, true]);
    // The host's sweep says the rest later, and lists it until then: nothing changes.
    const later = run(...over, chats(entry(A, { video: V, held: true, goes: false })), shut("day-over", words.dayOver), ev("deleted", { id: A }), chats()).state;
    assert.deepEqual([...where(later), later.entries], [{ video: V }, "shut", words.dayOver, "Two", []]);
    // Before the host has closed it, New chat opens another and not that one.
    const again = run(...over, ["openAgain"]);
    assert.equal(sent(again).at(-1), `open ${V}`);
    const next = run(...over, ["openAgain"], ...opened(B, V)).state;
    assert.deepEqual([next.shown, next.draft, next.canSend], [{ chat: B }, "Two", true]);
  });

  it("lets a reply under way and a job finish before the chat leaves", () => {
    const busy = [...onVideo, ...say("m2", "Two"), ["type", "Three"], ["send", "m3"], wrong("say", "day-over", words.dayOver)];
    const during = run(...busy).state;
    assert.deepEqual([during.shown, during.phase, during.line, during.draft, during.canStop], [{ chat: A }, "ready", words.dayOver, "Three", true]);
    assert.equal(run(...busy, jobs("j1"), turnEnd).state.shown.chat, A);
    const gone = run(...busy, jobs("j1"), turnEnd, jobs()).state;
    assert.deepEqual([...where(gone), gone.items], [{ video: V }, "shut", words.dayOver, "Three", []]);
  });

  it("does the same when the host shuts it, and keeps what she had typed", () => {
    const over = [...onVideo, ["type", "Half"], shut("day-over", words.dayOver), ev("deleted", { id: A }), chats()];
    const s = run(...over).state;
    assert.deepEqual([...where(s), s.items, s.entries], [{ video: V }, "shut", words.dayOver, "Half", [], []]);
    // Where the deletion fails only the shut comes, and the list still names it: it stays off.
    const kept = run(...onVideo, shut("day-over", words.dayOver), chats(entry(A, { video: V, held: true, goes: false }))).state;
    assert.deepEqual([kept.items, kept.entries], [[], []]);
  });

  it("takes it away when the open of it is refused", () => {
    const r = run(up([entry(B, { video: W, held: true })]), ["choose", { chat: B }, null], history(B), wrong("open", "day-over", words.dayOver, B));
    assert.deepEqual([...where(r.state), r.state.items, r.state.entries], [{ video: W }, "shut", words.dayOver, "", [], []]);
  });

  it("asks to open a held chat that does not go on, and shows nothing of it until the host says why", () => {
    const held = [up([entry(B, { video: W, held: true, goes: false })]), ["choose", { chat: B }, null]];
    assert.deepEqual(sent(run(...held)), [`open ${B}`]);
    const past = run(...held, wrong("open", "day-over", words.dayOver, B));
    assert.deepEqual([past.state.shown, past.state.entries, past.state.items], [{ video: W }, [], []]);
    assert.equal(sent(past).includes(`read ${B}`), false);
    const older = run(...held, wrong("open", "before", words.before, B));
    assert.deepEqual([sent(older).at(-1), older.state.shown, older.state.phase, older.state.line], [`read ${B}`, { chat: B }, "old", words.before]);
  });

  it("puts back only the words the host refused, the ones it took staying in the thread", () => {
    const two = [...live(A), ["type", "One"], ["send", "m1"], ["type", "Two"], ["send", "m2"]];
    const one = run(...two, wrong("say", "updating", UPDATING)).state;
    assert.deepEqual([one.draft, one.items, one.line, one.phase], ["Two", [["hers", "One", false]], UPDATING, "ready"]);
    const both = run(...two, wrong("say", "updating", UPDATING), wrong("say", "updating", UPDATING)).state;
    assert.deepEqual([both.draft, both.items, both.canSend], ["One\nTwo", [], true]);
    // One that waits its turn was taken.
    const waits = run(...live(A), ...say("m1", "One", "next"), ["type", "Two"], ["send", "m2"], wrong("say", "before", words.before)).state;
    assert.deepEqual([waits.draft, waits.line, waits.items], ["Two", words.before, [["hers", "One", true]]]);
  });

  it("leaves an opening alone when the chat's own ending run is shut before the host names it", () => {
    const r = run(up([entry(A)]), ["choose", { chat: A }, null], history(A), shut("ended", words.ended), ...opened(A, null, true)).state;
    assert.deepEqual([r.phase, r.openID, r.line], ["ready", A, null]);
  });

  it("shows each shut's own words with Open again, and the check's line again after a failed check", () => {
    for (const [code, said] of [["time", words.shut], ["changed", words.changed], ["record", words.shut], ["ended", words.ended], ["self-test", words.newVersion]]) {
      const failed = [...up(), ["choose", "new", null], ev("checking", { id: A, words: words.checking }), shut(code, said)];
      const s = run(...failed).state;
      assert.deepEqual([s.phase, s.line, s.startsAnew], ["shut", said, false], code);
      const again = run(...failed, ["openAgain"], ev("checking", { id: A, words: words.testing }));
      assert.deepEqual([sent(again).filter((x) => x.startsWith("open")).length, again.state.line], [2, words.testing], code);
    }
  });

  it("keeps a reply going when the list says the chat is deleted tomorrow", () => {
    const s = run(...live(A), ...say("m1", "One"), chats(entry(A, { open: true, held: true }))).state;
    assert.deepEqual([s.line, s.canStop, s.items.length], [words.answering, true, 1]);
  });
});

// MARK: Claude's words as plain shapes (ChatText.swift)

const ran = (command, args, input) => check(command, args, { input });
const text = (words) => ask("chat-text", [], words);
const link = (address) => ask("chat-link", [address]);
/** A reply with every shape in it, short enough to read every beginning of. */
const SAMPLE = "## H\n**b** *i* `c` [a](https://x.test/y)\n> q\n---\n- l\n  1. m\n\n| h | k |\n|---|---|\n| v\n\n```\nz\n```\n![p](u) https://z.test.";

describe("Claude's words as plain shapes", { skip: noChecker }, () => {
  it("reads paragraphs, lists, tables, code and headings, and nothing else", () => {
    assert.deepEqual(text("One **two** *three*\nfour\n\n## Five\n- six\n  - seven\n1. eight"), [
      ["p", ["One ", ["m", "two"], " three\nfour"]], ["h", ["Five"]], ["li", 0, "•", ["six"]], ["li", 1, "•", ["seven"]], ["li", 0, "1.", ["eight"]]]);
    assert.deepEqual(text("| a | b |\n|---|---|\n| 1 |"), [["table", [["a"], ["b"]], [[["1"], []]]]]);
    assert.deepEqual(text("```js\nlet  a = **1**\n"), [["code", "let  a = **1**"]]);
    assert.deepEqual(text("> A quoted `word`\n\n---\n\n2 * 3 * 4 and snake_case_name and ** alone"), [
      ["p", ["A quoted word"]], ["p", ["2 * 3 * 4 and snake_case_name and ** alone"]]]);
    assert.deepEqual(text("| a | b |"), [["p", ["| a | b |"]]]);
  });

  it("shows a link's own address, and makes only that clickable", () => {
    assert.deepEqual(text("[our site](https://thebrimm.com/a)."), [["p", ["our site (", ["a", "https://thebrimm.com/a"], ")."]]]);
    assert.deepEqual(text("[https://bank.com](https://evil.test)"), [["p", ["https://bank.com (", ["a", "https://evil.test"], ")"]]]);
    assert.deepEqual(text("See https://thebrimm.com/a, now"), [["p", ["See ", ["a", "https://thebrimm.com/a"], ", now"]]]);
    assert.deepEqual(text("**https://thebrimm.com**"), [["p", [["a", "https://thebrimm.com"]]]]);
    assert.deepEqual(text("**Here: https://thebrimm.com** done"), [["p", [["m", "Here: "], ["a", "https://thebrimm.com"], " done"]]]);
    assert.deepEqual(text("[no](javascript:alert(1)) `https://in.code`"), [["p", ["no (javascript:alert(1)) https://in.code"]]]);
  });

  it("opens only a plain web address", () => {
    assert.equal(link("https://thebrimm.com/a?b=c"), "https://thebrimm.com/a?b=c");
    for (const no of ["javascript:alert(1)", "file:///etc/hosts", "claude://x", "mailto:a@b.test", "https://", "https://a@evil.test", "https://bänk.test", "https://a.test/\u202Egpj", "https://a.test/ b", "//a.test", "https://a.test\\@evil.test"]) {
      assert.equal(link(no), null, no);
    }
  });

  it("never makes an image or html anything but words", () => {
    assert.deepEqual(text("![A chart](https://evil.test/x.png)"), [["p", ["A chart"]]]);
    assert.deepEqual(text('<img src="https://evil.test/x"> <b>hi</b>'), [["p", ['<img src="', ["a", "https://evil.test/x"], '"> <b>hi</b>']]]);
  });

  it("reads any beginning of a reply, and a long one in time", () => {
    assert.ok(SAMPLE.length < 200, `${SAMPLE.length}`);
    for (let n = 0; n <= SAMPLE.length; n += 1) assert.equal(ran("chat-text", [], SAMPLE.slice(0, n)).status, 0, SAMPLE.slice(0, n));
    for (const shape of ["*[`|", "[](", "**_~~", "| a\n|-\n"]) {
      const at = Date.now();
      text(shape.repeat(50000));
      assert.ok(Date.now() - at < 3000, shape);
    }
  });
});

// MARK: The host as a child (ChatClient.swift), against the stand-in dev/fake-chat.mjs

const FAKE_CHAT = fileURLToPath(new URL("../studio-app/dev/fake-chat.mjs", import.meta.url));

/** studio-check's chat-client: it starts `program` with `args`, sends it `requests` and ends it. */
function client(requests, program = process.execPath, args = [FAKE_CHAT]) {
  const temp = mkdtempSync(join(tmpdir(), "brimm-chat-client-"));
  try {
    return ask("chat-client", [program, ...args], requests.map((r) => JSON.stringify(r)).join("\n"), { ...process.env, TMPDIR: temp });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

describe("the chat host as the app's child", { skip: noChecker }, () => {
  it("sends in order, reads a batch, and ends the host by closing its stdin", () => {
    const r = client([{ chat: 1, do: "list" }, { chat: 1, do: "open" }]);
    assert.deepEqual([r.started, r.code, r.ends, r.lines.at(-1).event, r.lines.at(-1).code], [true, 0, 1, "ended", "asked"]);
    assert.deepEqual(r.lines.map((l) => l.event).slice(0, 4), ["ready", "chats", "checking", "opened"]);
  });

  it("says it did not start when the program can't be run", () =>
    assert.deepEqual(client([], "/nonexistent/node"), { started: false, lines: [], code: null, ends: 0 }));
});

// MARK: The model, and Talk to Claude (ChatModel.swift, AppModel.swift)

describe("the chat in the app's model", () => {
  // A stand-in build runs its own stand-in host even on a Mac it takes for a development Mac, never a checkout's chat-host.js.
  it("starts no chat host and copies as today unless the chat is offered, and no checkout's host in a stand-in build", () => {
    const model = code("AppModel.swift");
    assert.match(model, /var chatOn: Bool \{ chatOffered\(shipped: chatShipped, fake: fake\) \}/);
    assert.equal((model.match(/chat\.begin\(/g) ?? []).length, 1);
    assert.match(member(model, "    private func libraryTick()"), /if chatOn, let command = chatCommand\(app: app, dev: onDevMac && !fake, checkout: checkout\)/);
    const talk = member(model, "    func talk(_ sentence: String, video: String?)");
    assert.match(talk, /guard chatOn else \{\s*say\(sentence\)\s*return\s*\}/);
    assert.match(talk, /show\(\.chat\)/);
    assert.doesNotMatch(talk, /\.send\(/, "nothing is sent for her");
    assert.equal((model.match(/[^.\w]say\(/g) ?? []).length, 2, "say is called by talk alone, beside its own declaration");
    assert.equal((model.match(/self\.say\(/g) ?? []).length, 0);
    assert.match(member(model, "    func newIdea()"), /talk\(LibraryWords\.newIdeaSay, video: nil\)/);
    assert.match(member(model, "    func run(_ action: LibraryAction"), /case \.say\(let sentence\):\s*talk\(sentence, video: row\.id\)/);
    // A command that ends late talks too, and only leaves the sentence in the box while she is in Chat, which only a chat that is
    // offered has.
    assert.match(member(model, "    func run(_ action: LibraryAction"), /\} else \{\s*self\.talk\(sentence, video: row\.id\)/);
  });

  it("shows the library for a search, for Show it and for an Add", () => {
    const model = code("AppModel.swift");
    assert.match(model, /@Published var search = "" \{\s*didSet \{ if !search\.isEmpty \{ show\(\.library\) \} \}/);
    for (const start of ["    func showIt(_ key: String)", "    func startAdding()"]) assert.match(member(model, start), /show\(\.library\)/, start);
  });

  it("sends her words only from send, and ends the host by its stdin", () => {
    const chat = code("ChatModel.swift");
    assert.equal((chat.match(/state\.send\(|\.send\(message:/g) ?? []).length, 1);
    assert.doesNotMatch(chat, /"end"/);
    assert.match(member(chat, "    func endForQuit()"), /client\?*\.end\(\)/);
    assert.match(member(chat, "    func begin(command: Command"), /state\.host == \.off/, "a host that ended is started again only by Try again");
  });

  it("asks with Return on neither button, and Escape on Cancel", () => {
    const alert = topLevel(code("ChatModel.swift"), "func chatAlert(");
    assert.match(alert, /buttons\[0\]\.keyEquivalent = ""/);
    assert.match(alert, /buttons\[1\]\.keyEquivalent = "\\u\{1b\}"/);
  });

  it("logs a code and a status, never an id or a word", () => {
    assert.match(source("LibraryWindow.swift"), /static func chat\(_ code: String, status: Int\)/);
    assert.doesNotMatch(code("ChatModel.swift"), /Logger|print\(|NSLog/);
  });
});

// MARK: The switch, the menus, the page and the list (ChatViews.swift)

describe("the chat in the window", () => {
  const windowSource = () => code("LibraryWindow.swift");
  const appSource = () => code("AppDelegate.swift");

  it("shows the switch, the menu and the page only when the chat is offered", () => {
    assert.match(windowSource(), /static func items\(chat: Bool\) -> \[NSToolbarItem\.Identifier\]/);
    assert.match(windowSource(), /chat \? \[\.flexibleSpace, pane, \.flexibleSpace, search, add, newIdea\] : \[\.flexibleSpace, search, add, newIdea\]/);
    assert.match(windowSource(), /if model\.chatOn \{\s*toolbar\.centeredItemIdentifiers = \[LibraryToolbar\.pane\]/);
    assert.match(appSource(), /if model\.chatOn \{[^}]*LibraryWords\.view/);
    assert.match(code("LibraryViews.swift"), /if model\.chatOn, model\.pane == \.chat \{\s*ChatPage\(model: model, chat: model\.chat\)/);
  });

  it("has View's items with their keys, and Find shows the library first", () => {
    const app = appSource();
    assert.match(app, /title: LibraryWords\.library, action: #selector\(libraryChosen\(_:\)\), keyEquivalent: "1"/);
    assert.match(app, /title: LibraryWords\.chat, action: #selector\(chatChosen\(_:\)\), keyEquivalent: "2"/);
    assert.match(app, /title: LibraryWords\.hideChats, action: #selector\(hideChatsChosen\(_:\)\), keyEquivalent: ""/);
    assert.match(app, /title: LibraryWords\.stop, action: #selector\(stopChosen\(_:\)\), keyEquivalent: "\."/);
    assert.match(member(app, "    @objc private func findChosen("), /model\.show\(\.library\)[\s\S]*focusSearch/);
    const validate = member(app, "    func validateMenuItem(");
    assert.match(validate, /model\.chat\.state\.canStop/);
    assert.match(validate, /LibraryWords\.showChats : LibraryWords\.hideChats/);
  });

  it("gives the library its keys only while it is shown", () =>
    assert.match(windowSource(), /model\.screen == \.library, model\.pane == \.library else \{ return event \}/));

  it("titles the list through chatTitle and nothing else", () => {
    const list = topLevel(code("ChatViews.swift"), "struct ChatList") + topLevel(code("ChatViews.swift"), "private struct ChatRow");
    assert.match(list, /chatTitle\(/);
    assert.match(list, /chatUnder\(/);
    assert.doesNotMatch(list, /\.items\b|\.draft\b/);
  });

  it("no string literal is a Text or a label in the chat's views, so no Markdown is read", () =>
    assert.doesNotMatch(code("ChatViews.swift"), /Text\("|\.accessibility(Label|Hint|Value)\("/));
});

// MARK: The thread, the cards and the box (ChatViews.swift)

describe("going on after a chat has left", () => {
  it("offers New chat in place of Open again", () => {
    assert.ok(member(code("ChatViews.swift"), "private var again: some View {").includes("small(chat.state.startsAnew ? LibraryWords.newChat : LibraryWords.openAgain) { chat.openAgain() }"));
  });
});

describe("the box's keys and the thread's end", { skip: noChecker }, () => {
  const key = (command, shift) => ask("box-key", [command, String(shift)]);
  const follows = (below) => ask("follows-end", [String(below)]);

  it("sends on Return, makes a line on ⇧Return and ⌥Return, and leaves every other key", () => {
    assert.deepEqual([key("insertNewline:", false), key("insertNewline:", true), key("insertNewlineIgnoringFieldEditor:", false), key("insertLineBreak:", false), key("cancelOperation:", false), key("moveUp:", false)],
      ["send", "line", "line", "line", "pass", "pass"]);
  });

  it("follows the end within 80 points of it", () => assert.deepEqual([follows(0), follows(80), follows(81)], [true, true, false]));
});

describe("the thread, the cards and the box", () => {
  const views = () => code("ChatViews.swift");

  it("nothing in a message can load or run", () => {
    // append(contentsOf:) and write(contentsOf:) load nothing; a type made from contentsOf would.
    for (const name of ["Chat.swift", "ChatText.swift", "ChatClient.swift", "ChatModel.swift", "ChatViews.swift"]) {
      assert.doesNotMatch(code(name), /markdown:|\(html:|\.html\b|WebKit|WKWebView|AsyncImage|[A-Z]\w*\(contentsOf|contentsOfFile|contentsOfURL|URLSession|LocalizedStringKey/, name);
    }
    assert.equal((views().match(/NSWorkspace\.shared\.open\(/g) ?? []).length, 1);
    assert.match(views(), /OpenURLAction \{ url in\s*if let safe = chatLink\(url\.absoluteString\) \{ NSWorkspace\.shared\.open\(safe\) \}\s*return \.handled/);
  });

  it("the box is plain text, takes no drop, and hands Return to boxKey", () => {
    for (const want of ["isRichText = false", "importsGraphics = false", "isAutomaticQuoteSubstitutionEnabled = false", "isAutomaticDashSubstitutionEnabled = false", "isAutomaticLinkDetectionEnabled = false", "isAutomaticDataDetectionEnabled = false", "override var acceptableDragTypes", "override func updateDragTypeRegistration()", "writingToolsBehavior = .none", "boxKey(command:"]) {
      assert.ok(views().includes(want), want);
    }
  });

  it("an answered card keeps her choice plain: its options are off without being faded", () => {
    const cardView = topLevel(views(), "struct ChatCardView");
    // The system's plain style fades a button that is off, and the picked one became hard to read, most of all in dark.
    assert.match(cardView, /\.buttonStyle\(CardOptionStyle\(\)\)\s*\.disabled\(card\.answers != nil\)/);
    assert.match(cardView, /card\.answers != nil && !picked \? Brand\.muted/);
  });

  it("a card's buttons are buttons with their words for VoiceOver, and no key is given one", () => {
    const cardView = topLevel(views(), "struct ChatCardView");
    for (const want of [".accessibilityLabel(option.label)", ".accessibilityHint(option.description)", ".accessibilityAddTraits(", "LibraryWords.asks("]) assert.ok(cardView.includes(want), want);
    assert.doesNotMatch(views(), /\.keyboardShortcut|\.onTapGesture|\.onSubmit/);
  });
});

// MARK: Quitting and closing during a reply (AppDelegate.swift)

describe("a quit while Claude answers", () => {
  const app = () => code("AppDelegate.swift");

  it("asks before a quit stops a reply, changes nothing on Cancel, and waits at most 20 s for the host", () => {
    const quit = member(app(), "    func applicationShouldTerminate(");
    assert.match(quit, /if addWaiting \|\| filesWaiting \|\| chatWaiting \{ return \.terminateLater \}/);
    assert.match(quit, /if model\.chat\.state\.answering, !chatAlert\(LibraryWords\.stillAnswering, LibraryWords\.quitChatText, act: LibraryWords\.quitStop\) \{ return \.terminateCancel \}/);
    assert.ok(quit.indexOf("quitChatText") < quit.indexOf("LibraryWords.quitTitle"), "the chat is asked about first");
    assert.ok(quit.indexOf("terminateCancel") < quit.indexOf("model.quitAsked()"));
    assert.equal((quit.match(/chat\.endForQuit\(\)/g) ?? []).length, 1);
    const rule = member(app(), "    private func quitByRule()");
    assert.ok(rule.indexOf("filesHoldQuit") < rule.indexOf("chat.holdsQuit") && rule.indexOf("chat.holdsQuit") < rule.indexOf("switch model.quit"));
    assert.match(app(), /private let chatWaitLimit = 20\.0/);
    assert.match(member(app(), "    private func chatDone()"), /guard chatWaiting, !mayQuit else \{ return \}/);
  });
});

// MARK: The review's fixes

/** A session's chat of video V, read back and gone on with, words typed in its box, then another chat opened. */
const HELD = entry(A, { video: V, held: true });
const LEFT_HELD = [
  ...up([HELD, entry(B)]), ["choose", { chat: A }, null],
  ev("history", { id: A, messages: [{ by: "her", text: "SESSION WORDS" }, { by: "claude", text: "Reply" }], more: false }),
  ...opened(A, V, true), ["type", "half typed"], ["choose", { chat: B }, null], ...history(B), ...opened(B, null, true)
];
const over = (words = CHAT_WORDS.dayOver) => ev("shut", { id: A, code: "day-over", words });
const turnEnd = ev("turn-end", { id: A, code: "done", words: "" });
const hers = (state) => state.items.filter((item) => item[0] === "hers").map((item) => item[1]);

describe("a chat of a past day, or gone", { skip: noChecker }, () => {
  const none = (state) => assert.equal(JSON.stringify(state.items).includes("SESSION WORDS"), false);

  it("keeps what she typed and none of its words when the host sweeps it", () => {
    const r = run(...LEFT_HELD, over(), ev("deleted", { id: A }), ev("chats", { chats: [entry(B)] }), ["choose", { video: V }, null]);
    none(r.state);
    assert.deepEqual([r.state.draft, sent(r).at(-1)], ["half typed", `open ${V}`]);
  });

  it("leaves one the host says is gone as one whose day is past", () => {
    const r = run(...LEFT_HELD, ["choose", { chat: A }, null], ev("wrong", { do: "open", id: A, code: "gone", words: CHAT_WORDS.gone }));
    none(r.state);
    assert.deepEqual([r.state.shown, r.state.phase, r.state.line, r.state.draft, r.state.startsAnew], [{ video: V }, "shut", CHAT_WORDS.gone, "half typed", true]);
  });

  it("leaves one whose words the host will not give", () => {
    const r = run(up([HELD]), ["choose", { chat: A }, null], ev("wrong", { do: "read", id: A, code: "day-over", words: CHAT_WORDS.dayOver }));
    assert.deepEqual([r.state.shown, r.state.phase, r.state.line, r.state.items], [{ video: V }, "shut", CHAT_WORDS.dayOver, []]);
    assert.equal(r.state.entries.length, 0);
  });

  it("takes no history that comes after it left", () => {
    const late = ev("history", { id: A, messages: [{ by: "her", text: "SESSION WORDS" }], more: false });
    none(run(...LEFT_HELD, over(), late, ["choose", { chat: A }, null]).state);
  });
});

describe("Talk to Claude's sentence that comes late, while she is in Chat", () => {
  it("goes into that video's box, and shows and chooses nothing", { skip: noChecker }, () => {
    const aside = run(...live(A), ["type", "here"], ["suggest", "Sentence", V]);
    assert.deepEqual([aside.state.shown, aside.state.draft, sent(aside)], [{ chat: A }, "here", ["open new"]]);
    assert.equal(run(...live(A), ["suggest", "Sentence", V], ["choose", { video: V }, null]).state.draft, "Sentence");
    const after = run(up(), ["choose", { video: V }, null], ...opened(A, V), ["type", "mine"], ["suggest", "Sentence", V]);
    assert.equal(after.state.draft, "mine\nSentence");
  });

  it("is added so by the model, which moves no keyboard, and the late command asks which half is shown", () => {
    const suggest = member(code("ChatModel.swift"), "func suggest(");
    assert.ok(suggest.includes("$0.suggest(words, video: video)"));
    assert.equal(suggest.includes("focus"), false);
    const run = member(code("AppModel.swift"), "func run(");
    assert.match(run, /case \.say\(let sentence\):\s*if self\.pane == \.chat \{\s*self\.chat\.suggest\(sentence, video: row\.id\)\s*\} else \{\s*self\.talk\(sentence, video: row\.id\)/);
  });
});

describe("the chat's state: the page beside the chat", { skip: noChecker }, () => {
  const page = (id, at = 1, more = {}) => ev("page", { id, at, kind: "storyboard", title: `Page ${at}`, folder: "/made-up/v1", file: "/made-up/v1/index.html", ...more });
  const shownPage = (at = 1) => ({ at, kind: "storyboard", title: `Page ${at}`, folder: "/made-up/v1", file: "/made-up/v1/index.html" });
  const open = [up([entry(A, { video: V }), entry(B)]), ["choose", { chat: A }, null], history(A), ...opened(A, V)];

  it("shows the page of the chat shown, the newest asking, until she closes it", () => {
    assert.equal(run(...open).state.page, null);
    assert.deepEqual(run(...open, page(A)).state.page, shownPage(1));
    assert.deepEqual(run(...open, page(A), page(A, 2)).state.page, shownPage(2));
    assert.equal(run(...open, page(A), ["closePage"]).state.page, null);
    assert.deepEqual(run(...open, page(A), ["closePage"], page(A, 2)).state.page, shownPage(2));
  });

  it("takes a page only for the chat that is open, and keeps it with that chat", () => {
    assert.equal(run(...open, page(B)).state.page, null);
    assert.equal(run(...open, page(B), ["choose", { chat: B }, null]).state.page, null);
    const away = run(...open, page(A), ["choose", { chat: B }, null], history(B), ...opened(B, null));
    assert.equal(away.state.page, null);
    assert.deepEqual(run(...open, page(A), ["choose", { chat: B }, null], history(B), ...opened(B, null), ["choose", { chat: A }, null], ...opened(A, V, true)).state.page, shownPage(1));
    assert.equal(run(...open, page(A), ev("deleted", { id: A })).state.page, null);
  });

  it("leaves with a chat whose day is past", () => {
    const r = run(...open, page(A), ev("shut", { id: A, code: "day-over", words: CHAT_WORDS.dayOver }), ev("deleted", { id: A }));
    assert.equal(r.state.page, null);
  });

  it("tells the host that the window shows it, or could not, for the page on screen alone", () => {
    const answers = (...steps) => run(...steps).sent.filter((s) => s.do === "page-shown");
    assert.deepEqual(answers(...open, page(A, 7), ["pageShown", 7, true]), [{ do: "page-shown", id: A, at: 7, shown: true }]);
    assert.deepEqual(answers(...open, page(A, 7), ["pageShown", 7, false]), [{ do: "page-shown", id: A, at: 7, shown: false }]);
    assert.deepEqual(answers(...open, page(A, 7), ["pageShown", 6, true]), [], "an asking a later one replaced");
    assert.deepEqual(answers(...open, page(A, 7), ["closePage"], ["pageShown", 7, true]), []);
    assert.deepEqual(answers(...open, page(A, 7), ["choose", { chat: B }, null], ["pageShown", 7, true]), [], "another chat is shown");
  });

  it("takes a page only from a whole folder and its own index page", () => {
    const read = (more) => check("chat-lines", [], { input: `${JSON.stringify(page(A, 1, more)[1])}\n` }).json.read[0];
    assert.equal(read({}), true);
    for (const more of [
      { folder: "made-up/v1", file: "made-up/v1/index.html" }, { folder: "/made-up/../v1", file: "/made-up/../v1/index.html" },
      { folder: "/made-up/./v1", file: "/made-up/./v1/index.html" }, { folder: "/made-up/v1/", file: "/made-up/v1//index.html" },
      { folder: "/", file: "//index.html" }, { file: "/made-up/v1/other.html" }, { file: "/etc/passwd" }, { at: "1" }, { title: 5 }, { kind: undefined }
    ]) assert.equal(read(more), false, JSON.stringify(more));
  });
});

describe("what she types in a card's Something else…", { skip: noChecker }, () => {
  const item = "1:card:c1";
  const asked = [...live(A), ...say("m1", "go"), card("c1")];
  const before = entry(B, { video: W, goes: false });

  it("is kept while she looks elsewhere", () => {
    const r = run(...asked, ev("chats", { chats: [entry(A), before] }), ["typeCard", item, 0, "Neither"], ["choose", { chat: B }, null], history(B), ["choose", { chat: A }, null]);
    assert.deepEqual(r.state.cards, [["c1", "Neither", [{ typed: "Neither" }]]]);
  });

  it("gives way to a pick", () => {
    const r = run(...asked, ["typeCard", item, 0, "Neither"], ["pickCard", item, 0, 1]);
    assert.deepEqual(r.state.cards, [["c1", null, [{ picked: ["B"] }]]]);
  });

  it("goes into the chat's box when the card goes unanswered", () => {
    for (const gone of [ev("card-gone", { id: A, card: "c1" }), turnEnd]) {
      const r = run(...asked, ["type", "box"], ["typeCard", item, 0, "Neither"], gone);
      assert.equal(r.state.draft, "box\nNeither");
    }
    const swept = run(...asked, ["typeCard", item, 0, "Neither"], ["hostEnded", 1]);
    assert.equal(swept.state.draft, "Neither");
  });

  it("is not put in the box for a card she answered", () => {
    const r = run(...asked, ["typeCard", item, 0, "Neither"], ["answer", "c1", [{ typed: "Neither" }]], turnEnd);
    assert.equal(r.state.draft, "");
  });
});

describe("a card that went", { skip: noChecker }, () => {
  const answered = [...live(A), ...say("m1", "go"), card("c1"), ["answer", "c1", [{ typed: "Neither" }]]];
  const refused = ev("wrong", { do: "answer", id: A, code: "request", words: "" });
  const cardOf = (state) => state.items.find((item) => item[0] === "card");

  it("does not come back to life when her answer is refused after it", () => {
    for (const gone of [turnEnd, ev("card-gone", { id: A, card: "c1" })]) {
      const r = run(...answered, gone, refused);
      assert.deepEqual([cardOf(r.state)[2], cardOf(r.state)[3], r.state.draft], [null, true, "Neither"]);
    }
  });

  it("is open again when her answer is refused while it still waits", () => {
    assert.deepEqual(cardOf(run(...answered, refused).state).slice(2), [null, false]);
  });

  it("can't be answered", () => {
    const r = run(...live(A), ...say("m1", "go"), card("c1"), ev("card-gone", { id: A, card: "c1" }), ["answer", "c1", [{ picked: ["A"] }]]);
    assert.equal(sent(r).some((s) => s.startsWith("answer")), false);
  });
});

describe("a refused message", { skip: noChecker }, () => {
  const two = [...live(A), ["type", "One"], ["send", "m1"], ["type", "Two"], ["send", "m2"]];
  const read = [ev("message", { id: A, message: "m2", state: "read" }), ev("turn", { id: A, by: "her", words: "" }), turnEnd];

  it("is the one the host names", () => {
    const r = run(...two, ev("wrong", { do: "say", id: A, code: "long", words: "x", message: "m1" }), read);
    assert.deepEqual([r.state.draft, hers(r.state), r.state.answering], ["One", ["Two"], false]);
  });

  it("is the newest not taken when the host names none", () => {
    const r = run(...two, ev("wrong", { do: "say", id: A, code: "long", words: "x" }));
    assert.deepEqual([r.state.draft, hers(r.state)], ["Two", ["One"]]);
  });
});

describe("Send and a quit", { skip: noChecker }, () => {
  it("keeps Send off while quitting", () => {
    const r = run(...live(A), ["type", "go"], ["quitting"], ["send", "m1"]);
    assert.deepEqual([r.state.canSend, sent(r).some((s) => s.startsWith("say"))], [false, false]);
  });
});

describe("Try again, the box, the card's clicks and the questions", () => {
  const views = () => code("ChatViews.swift");
  const model = () => code("ChatModel.swift");

  it("offers Try again only once the host's process has gone, one given up on included", { skip: noChecker }, () => {
    assert.equal(run(up(), ["gaveUp"]).state.hostGone, false);
    assert.equal(run(up(), ["gaveUp"], ["hostEnded", -1]).state.hostGone, true);
  });

  it("asks for that in the view and the model", () => {
    assert.match(views(), /if case \.ended = chat\.state\.host \{\s*if chat\.state\.hostGone \{\s*small\(LibraryWords\.tryAgain\)/);
    assert.ok(member(model(), "func tryAgain()").includes("guard case .ended = state.host, state.hostGone else { return }"));
    // One given up on was closed, so its end is no longer the client's: the state still hears the process is gone.
    assert.ok(member(model(), "private func ended(").includes("ended === client || (client == nil && closing.isEmpty)"));
  });

  it("commits what is being composed before a send, and empties the box at once after one", () => {
    const send = member(model(), "func send()");
    const order = ["hasMarkedText()", "unmarkText()", "type(", "$0.send(message: id)", "if state.draft.isEmpty { boxView?.string = \"\" }"].map((w) => send.indexOf(w));
    assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), `send: ${order}`);
    assert.ok(views().includes("made: { chat.boxView = $0 }"));
    assert.match(views(), /func makeNSView\(context: Context\) -> NSScrollView \{[\s\S]*made\(view\)/);
  });

  it("does not write over words an input method is composing", () => {
    assert.ok(views().includes("if view.string != words && !view.hasMarkedText() {"));
  });

  it("takes a one-click option only once the card has been still for 0.4 s", { skip: noChecker }, () => {
    assert.deepEqual([["10", "10.39"], ["10", "10.4"], ["10", "12"]].map((at) => ask("card-settled", at)), [false, true, true]);
    assert.match(views(), /if draft\.atOnce && !cardSettled\(since: still\.since, now: ProcessInfo\.processInfo\.systemUptime\) \{ return \}/);
    assert.match(views(), /onChange\(of: card\.frame\(in: \.named\("chat-thread"\)\)\) \{ _ in still\.moved\(\) \}/);
    assert.match(views(), /\.onAppear \{ still\.moved\(\) \}/);
  });

  it("puts its questions from the run loop, so the main queue goes on behind them", () => {
    assert.equal((model().match(/RunLoop\.main\.perform \{ \[weak self\] in self\?\.put\(\) \}/g) ?? []).length, 2);
    assert.equal(/DispatchQueue\.main\.async[^\n]*put\(\)/.test(model()), false);
  });

  it("hides the list with Hide chats", () => {
    assert.match(views(), /if !chat\.listHidden \{\s*ChatList\(/);
  });

  it("hears no lines of a host it has put by", () => {
    assert.ok(member(model(), "private func start()").includes("guard let self, let client, client === self.client else { return }"));
  });

  it("logs fixed words only", () => {
    const calls = readdirSync(SOURCES).flatMap((name) => [...code(name).matchAll(/LibraryLog\.chat\(([^,]*),/g)].map((m) => m[1]));
    assert.ok(calls.length > 0);
    assert.deepEqual(calls.filter((first) => !/^"[a-z-]+"$/.test(first)), []);
  });
});

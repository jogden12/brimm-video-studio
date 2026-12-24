// What Studio keeps of her chats in the app (chat-store.js, chat-run.js, L5): the records, which chat goes on, deleting one, the
// sweep, the run record, and reading a transcript back. Every home here is made up, and each transcript is written by the test.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chatRunFile, clearChatRun, readChatRun, sameProcess, writeChatRun } from "../chat-run.js";
import { chatFor, chatsFile, dayOf, deleteChat, goesOn, heldNow, historyOf, lookHeld, markHeld, noteChatSaid, readChats, sweepChats, transcriptOf } from "../chat-store.js";
import { markChat, untiedMark } from "../held.js";
import { claudeDirName } from "../places.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DAY = 86400000;
const day = (name) => Date.parse(`${name}T12:00:00`);

const world = () => {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-chat-store-")));
  mkdirSync(join(home, "BRIMM Video Studio"));
  return { home, done: () => rmSync(home, { recursive: true, force: true }) };
};
/** Write a transcript of the chat `chat`, its lines as given. */
const transcript = (home, chat, lines = [{ type: "user", timestamp: "2026-12-01T10:00:00.000Z", message: { role: "user", content: "Made-up words." } }]) => {
  const file = transcriptOf(home, chat);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.map((line) => (typeof line === "string" ? line : JSON.stringify({ sessionId: chat, ...line }))).join("\n") + "\n");
  return file;
};
/** A chat with a record and a transcript, its last message at `at`. */
const chat = (home, n, { at, video = null, build = "b13", held } = {}) => {
  noteChatSaid(home, { id: id(n), video, build, now: at });
  transcript(home, id(n));
  if (held !== undefined) markHeld(home, id(n), held);
  return id(n);
};

describe("the run record", () => {
  const record = { version: 1, host: { pid: 100, start: "a" }, claude: { pid: 101, start: "b" }, chat: id(1), folder: "/private/tmp/claude-501/cabc123", answering: false };

  it("is written for its owner alone, read back, and taken away", () => {
    const w = world();
    try {
      assert.equal(readChatRun(w.home), null);
      writeChatRun(w.home, record);
      assert.equal(chatRunFile(w.home), join(w.home, "Library", "Application Support", "BRIMM Video", "chat-run.json"));
      assert.equal(statSync(chatRunFile(w.home)).mode & 0o777, 0o600);
      assert.deepEqual(readChatRun(w.home), record);
      assert.deepEqual(readdirSync(dirname(chatRunFile(w.home))), ["chat-run.json"]);
      clearChatRun(w.home);
      clearChatRun(w.home);
      assert.equal(readChatRun(w.home), null);
    } finally {
      w.done();
    }
  });

  it("says it can't be read for anything that is not a run record", () => {
    const w = world();
    try {
      mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
      for (const text of ["not JSON", "[]", "null", JSON.stringify({ ...record, version: 2 }), JSON.stringify({ ...record, host: null }), JSON.stringify({ ...record, claude: { pid: "101", start: "b" } }), JSON.stringify({ ...record, answering: "yes" }), JSON.stringify({ ...record, folder: 1 })]) {
        writeFileSync(chatRunFile(w.home), text);
        assert.equal(readChatRun(w.home), "unread", text);
      }
      rmSync(chatRunFile(w.home));
      mkdirSync(chatRunFile(w.home));
      assert.equal(readChatRun(w.home), "unread");
    } finally {
      w.done();
    }
  });

  it("knows a process by its pid and its start, so that a pid used again is not taken for it", () => {
    const startOf = (pid) => (pid === 100 ? "Mon Dec 23 10:00:00 2026" : null);
    assert.equal(sameProcess({ pid: 100, start: "Mon Dec 23 10:00:00 2026" }, { startOf }), true);
    assert.equal(sameProcess({ pid: 100, start: "Mon Dec 23 09:00:00 2026" }, { startOf }), false);
    assert.equal(sameProcess({ pid: 102, start: "Mon Dec 23 10:00:00 2026" }, { startOf }), false);
    for (const bad of [null, undefined, {}, { pid: 100, start: null }, { pid: -1, start: "x" }]) assert.equal(sameProcess(bad, { startOf: () => "x" }), false);
  });
});

describe("the records", () => {
  it("are made at her first message and updated by each one, holding no word of hers", () => {
    const w = world();
    try {
      assert.deepEqual(readChats(w.home), []);
      noteChatSaid(w.home, { id: id(1), video: "e-20261201-abcdef", build: "b13", now: day("2026-12-01") });
      noteChatSaid(w.home, { id: id(1), video: "e-20261201-abcdef", build: "b13", now: day("2026-12-02") });
      noteChatSaid(w.home, { id: id(2), video: null, build: "b13", now: day("2026-12-02") });
      assert.deepEqual(readChats(w.home), [
        { id: id(1), video: "e-20261201-abcdef", started: new Date(day("2026-12-01")).toISOString(), last: new Date(day("2026-12-02")).toISOString(), build: "b13", heldDay: null },
        { id: id(2), video: null, started: new Date(day("2026-12-02")).toISOString(), last: new Date(day("2026-12-02")).toISOString(), build: "b13", heldDay: null }
      ]);
      assert.equal(chatsFile(w.home), join(w.home, "Library", "Application Support", "BRIMM Video", "chats.json"));
      assert.equal(statSync(chatsFile(w.home)).mode & 0o777, 0o600);
      assert.equal(JSON.parse(readFileSync(chatsFile(w.home), "utf8")).version, 1);
      assert.deepEqual(readdirSync(dirname(chatsFile(w.home))), ["chats.json"]);
    } finally {
      w.done();
    }
  });

  it("can't be read when the file is not theirs, and is left where it is", () => {
    const w = world();
    try {
      mkdirSync(dirname(chatsFile(w.home)), { recursive: true });
      for (const text of ["not JSON", "[]", JSON.stringify({ version: 2, chats: [] }), JSON.stringify({ version: 1, chats: [{ id: "../../x" }] })]) {
        writeFileSync(chatsFile(w.home), text);
        assert.throws(() => readChats(w.home), text);
        assert.throws(() => noteChatSaid(w.home, { id: id(1), video: null, build: "b13", now: 0 }));
        assert.equal(readFileSync(chatsFile(w.home), "utf8"), text);
      }
    } finally {
      w.done();
    }
  });

  it("mark the day a chat was first seen to hold a session's words, once", () => {
    const w = world();
    try {
      noteChatSaid(w.home, { id: id(1), video: null, build: "b13", now: day("2026-12-01") });
      markHeld(w.home, id(1), day("2026-12-01"));
      markHeld(w.home, id(1), day("2026-12-05"));
      markHeld(w.home, id(9), day("2026-12-05"));
      assert.deepEqual(readChats(w.home).map((c) => [c.id, c.heldDay]), [[id(1), "2026-12-01"]]);
    } finally {
      w.done();
    }
  });

  it("count the day by this Mac's own midnight", () => {
    const at = Date.parse("2026-12-23T03:00:00Z");
    for (const [TZ, want] of [["America/New_York", "2026-12-22"], ["Asia/Tokyo", "2026-12-23"]]) {
      const ran = spawnSync(process.execPath, ["--input-type=module", "-e", `import { dayOf } from ${JSON.stringify(pathToFileURL(join(TOOL, "chat-store.js")).href)}; process.stdout.write(dayOf(${at}));`], { env: { TZ, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
      assert.equal(ran.stdout, want, ran.stderr);
    }
    assert.match(dayOf(at), /^2026-12-2\d$/);
  });
});

describe("which chat goes on", () => {
  const rec = (n, video, last, build = "b13", heldDay = null) => ({ id: id(n), video, started: last, last, build, heldDay });
  const chats = [rec(1, "v", "2026-12-01T00:00:00.000Z"), rec(2, "v", "2026-12-03T00:00:00.000Z"), rec(3, "v", "2026-12-04T00:00:00.000Z", "b12"), rec(4, "v", "2026-12-05T00:00:00.000Z", "b13", "2026-12-09"), rec(5, null, "2026-12-06T00:00:00.000Z")];

  it("is the newest of that video that this build had and no past day holds", () => {
    assert.equal(chatFor(chats, { video: "v", build: "b13", today: "2026-12-10" }).id, id(2));
    assert.equal(chatFor(chats, { video: "v", build: "b13", today: "2026-12-09" }).id, id(4), "held today goes on today");
    assert.equal(chatFor(chats, { video: null, build: "b13", today: "2026-12-10" }).id, id(5));
    assert.equal(chatFor(chats, { video: "w", build: "b13", today: "2026-12-10" }), null);
    assert.equal(chatFor(chats, { video: "v", build: "b14", today: "2026-12-10" }), null);
  });

  it("is judged the same way for one", () => {
    assert.equal(goesOn(chats[0], { build: "b13", today: "2026-12-10" }), true);
    assert.equal(goesOn(chats[2], { build: "b13", today: "2026-12-10" }), false);
    assert.equal(goesOn(chats[3], { build: "b13", today: "2026-12-10" }), false);
    assert.equal(goesOn(chats[3], { build: "b13", today: "2026-12-09" }), true);
    assert.equal(goesOn(chats[0], { build: null, today: "2026-12-10" }), false);
  });
});

describe("whether a chat holds a session's words", () => {
  it("is not asked of a chat with no transcript yet, though a mark would hold any it can't read", () => {
    const w = world();
    try {
      untiedMark({ home: w.home, now: day("2026-12-01") });
      assert.equal(heldNow({ home: w.home, id: id(1), claude: null }), false);
      transcript(w.home, id(1));
      assert.equal(heldNow({ home: w.home, id: id(1), claude: null }), true);
    } finally {
      w.done();
    }
  });

  it("is Studio's own answer for one with a transcript", () => {
    const w = world();
    try {
      transcript(w.home, id(1));
      transcript(w.home, id(2));
      markChat({ home: w.home, env: { CLAUDE_CODE_SESSION_ID: id(2), CLAUDE_PID: "1" }, table: new Map(), pid: 5, now: day("2026-12-01") - DAY * 400 });
      assert.equal(heldNow({ home: w.home, id: id(2), claude: null }), true);
    } finally {
      w.done();
    }
  });
});

describe("a transcript's place", () => {
  it("is Claude Code's own for her folder, and only for a chat's id", () => {
    const w = world();
    try {
      assert.equal(transcriptOf(w.home, id(1)), join(w.home, ".claude", "projects", claudeDirName(join(w.home, "BRIMM Video Studio")), `${id(1)}.jsonl`));
      for (const bad of ["../../x", "", null, `${id(1)}/..`, "0F1E2D3C-4B5A-4678-9ABC-DEF012345678"]) assert.throws(() => transcriptOf(w.home, bad), bad ?? "null");
    } finally {
      w.done();
    }
  });
});

describe("deleting a chat", () => {
  it("takes its transcript, the folder beside it and its record, and leaves Studio's own marks", () => {
    const w = world();
    try {
      chat(w.home, 1, { at: day("2026-12-01") });
      chat(w.home, 2, { at: day("2026-12-01") });
      markChat({ home: w.home, env: { CLAUDE_CODE_SESSION_ID: id(1), CLAUDE_PID: "1" }, table: new Map(), pid: 5, now: day("2026-12-01") });
      const held = readdirSync(join(w.home, "Library", "Application Support", "BRIMM Video", "held"));
      const beside = transcriptOf(w.home, id(1)).slice(0, -".jsonl".length);
      mkdirSync(join(beside, "tool-results"), { recursive: true });
      writeFileSync(join(beside, "tool-results", "x.txt"), "x");
      assert.equal(deleteChat(w.home, id(1)), true);
      assert.equal(existsSync(transcriptOf(w.home, id(1))), false);
      assert.equal(existsSync(beside), false);
      assert.deepEqual(readChats(w.home).map((c) => c.id), [id(2)]);
      assert.equal(existsSync(transcriptOf(w.home, id(2))), true);
      assert.deepEqual(readdirSync(join(w.home, "Library", "Application Support", "BRIMM Video", "held")), held);
      assert.equal(deleteChat(w.home, id(1)), true, "what is not there counts as gone");
    } finally {
      w.done();
    }
  });

  it("removes a link and never follows it", () => {
    const w = world();
    try {
      chat(w.home, 1, { at: day("2026-12-01") });
      const outside = join(w.home, "outside");
      mkdirSync(outside);
      writeFileSync(join(outside, "keep.txt"), "keep");
      const file = transcriptOf(w.home, id(1));
      rmSync(file);
      symlinkSync(join(outside, "keep.txt"), file);
      symlinkSync(outside, file.slice(0, -".jsonl".length));
      assert.equal(deleteChat(w.home, id(1)), true);
      assert.throws(() => lstatSync(file), { code: "ENOENT" });
      assert.throws(() => lstatSync(file.slice(0, -".jsonl".length)), { code: "ENOENT" });
      assert.equal(readFileSync(join(outside, "keep.txt"), "utf8"), "keep");
    } finally {
      w.done();
    }
  });

  it("keeps the record, and says so, when a file stays", () => {
    const w = world();
    chat(w.home, 1, { at: day("2026-12-01") });
    const folder = dirname(transcriptOf(w.home, id(1)));
    try {
      chmodSync(folder, 0o500);
      assert.equal(deleteChat(w.home, id(1)), false);
      assert.deepEqual(readChats(w.home).map((c) => c.id), [id(1)]);
      assert.equal(existsSync(transcriptOf(w.home, id(1))), true);
    } finally {
      chmodSync(folder, 0o700);
      w.done();
    }
  });
});

describe("the sweep", () => {
  it("deletes a chat 30 days after its last message, and a held one after its day, never the open one", () => {
    const w = world();
    try {
      const now = day("2026-12-31");
      const thirty = chat(w.home, 1, { at: now - 30 * DAY });
      const twentyNine = chat(w.home, 2, { at: now - 30 * DAY + 60000 });
      const heldYesterday = chat(w.home, 3, { at: now - DAY, held: now - DAY });
      const heldToday = chat(w.home, 4, { at: now - DAY, held: now });
      assert.deepEqual(sweepChats({ home: w.home, now, open: heldYesterday }), [thirty]);
      assert.equal(existsSync(transcriptOf(w.home, heldYesterday)), true);
      assert.deepEqual(sweepChats({ home: w.home, now }), [heldYesterday]);
      assert.deepEqual(readChats(w.home).map((c) => c.id), [twentyNine, heldToday]);
      assert.ok(existsSync(transcriptOf(w.home, heldToday)) && existsSync(transcriptOf(w.home, twentyNine)));
    } finally {
      w.done();
    }
  });

  it("asks of each chat not yet marked whether it holds a session's words, and marks it that day", () => {
    const w = world();
    try {
      const now = day("2026-12-10");
      const one = chat(w.home, 1, { at: now - DAY });
      untiedMark({ home: w.home, now });
      assert.deepEqual(sweepChats({ home: w.home, now }), []);
      assert.equal(readChats(w.home)[0].heldDay, "2026-12-10");
      assert.deepEqual(sweepChats({ home: w.home, now: now + DAY }), [one]);
    } finally {
      w.done();
    }
  });

  it("takes the day from the mark that holds the chat, not from the day it was first seen to", () => {
    const w = world();
    try {
      const now = day("2026-12-10");
      const mark = (session, at, claude = null) => markChat({
        home: w.home, env: { CLAUDE_CODE_SESSION_ID: session, CLAUDE_PID: "70" }, pid: 71, now: at,
        table: claude ? new Map([[71, { pid: 71, ppid: 70, start: "n", args: "node edit.js" }], [70, { pid: 70, ppid: 1, start: claude, args: "claude --print" }]]) : new Map()
      });
      // Two marks of its own: the first is when it first touched a client session.
      const own = chat(w.home, 1, { at: now - 2 * DAY });
      mark(own, now - DAY);
      mark(own, now);
      assert.deepEqual(sweepChats({ home: w.home, now }), [own]);
      // Its Claude Code's mark, under another id.
      const claudes = chat(w.home, 2, { at: now - 2 * DAY });
      mark(id(9), now - DAY, "s");
      assert.equal(lookHeld({ home: w.home, id: claudes, claude: { pid: 70, start: "s" }, now }), true);
      assert.equal(readChats(w.home).find((c) => c.id === claudes).heldDay, "2026-12-09");
      // A mark tied to no chat, made after this one began.
      const untied = chat(w.home, 3, { at: now - 2 * DAY });
      untiedMark({ home: w.home, now: now - DAY });
      assert.equal(lookHeld({ home: w.home, id: untied, now }), true);
      assert.equal(readChats(w.home).find((c) => c.id === untied).heldDay, "2026-12-09");
      assert.equal(lookHeld({ home: w.home, id: untied, now }), false, "marked once");
    } finally {
      w.done();
    }
  });

  it("drops a record whose transcript is gone, but never the open one's", () => {
    const w = world();
    try {
      const now = day("2026-12-10");
      noteChatSaid(w.home, { id: id(1), video: null, build: "b13", now });
      assert.deepEqual(sweepChats({ home: w.home, now, open: id(1) }), []);
      assert.deepEqual(sweepChats({ home: w.home, now }), [id(1)]);
      assert.deepEqual(readChats(w.home), []);
    } finally {
      w.done();
    }
  });
});

describe("reading a chat back", () => {
  const at = "2026-12-01T10:00:00.000Z";
  // A line she typed, as Claude Code keeps one the app sent: no origin, and its source the SDK.
  const user = (content, more = {}) => ({ type: "user", timestamp: at, message: { role: "user", content }, promptSource: "sdk", ...more });
  const assistant = (messageId, content, more = {}) => ({ type: "assistant", timestamp: at, message: { id: messageId, role: "assistant", model: "claude-x", content }, ...more });
  const card = user([{ type: "tool_result", tool_use_id: "toolu_1", content: "answered" }], { toolUseResult: { questions: [], answers: { "What kind?": "Reel", "Captions?": "No" } } });

  it("gives her words, her card answers and Claude's replies, and nothing else", () => {
    const w = world();
    try {
      transcript(w.home, id(1), [
        { type: "summary", summary: "x" },
        "not JSON",
        user("It's a Reel."),
        user("<local-command>ran</local-command>", { isMeta: true }),
        assistant("m1", [{ type: "thinking", thinking: "hm" }]),
        assistant("m1", [{ type: "tool_use", id: "toolu_1", name: "AskUserQuestion", input: {} }]),
        card,
        assistant("m2", [{ type: "text", text: "One." }]),
        assistant("side", [{ type: "text", text: "a side task" }], { isSidechain: true }),
        assistant("m2", [{ type: "text", text: "Two." }]),
        { type: "assistant", timestamp: at, message: { id: "m3", model: "<synthetic>", content: [{ type: "text", text: "No response requested." }] } },
        user([{ type: "text", text: "[Request interrupted by user]" }]),
        user("[Request interrupted by user for tool use]"),
        user([{ type: "tool_result", tool_use_id: "toolu_2", content: "output" }])
      ]);
      assert.deepEqual(historyOf(w.home, id(1)), { messages: [{ by: "her", at, text: "It's a Reel." }, { by: "card", at, text: "Reel, No" }, { by: "claude", at, text: "One.\n\nTwo." }], more: false });
    } finally {
      w.done();
    }
  });

  it("gives none of what Claude Code puts in her place, a background job's note among them", () => {
    const w = world();
    try {
      const note = "<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>";
      transcript(w.home, id(1), [
        user("Hers."),
        // The row as the trial's transcripts have it.
        { type: "user", timestamp: at, message: { role: "user", content: note }, origin: { kind: "task-notification", producer: "session-task", runId: "r1" }, promptSource: "system" },
        { type: "user", timestamp: at, message: { role: "user", content: "A line of the program's own." }, promptSource: "system" },
        { type: "user", timestamp: at, message: { role: "user", content: "From somewhere else." }, origin: { kind: "channel" }, promptSource: "sdk" },
        { type: "user", timestamp: at, message: { role: "user", content: "With no source." } },
        user(note),
        { type: "queue-operation", operation: "enqueue", content: note },
        { type: "attachment", attachment: { type: "queued_command", commandMode: "task-notification", prompt: note } }
      ]);
      assert.deepEqual(historyOf(w.home, id(1)).messages, [{ by: "her", at, text: "Hers." }]);
    } finally {
      w.done();
    }
  });

  it("gives an array answer's choices in full", () => {
    const w = world();
    try {
      transcript(w.home, id(1), [user([{ type: "tool_result", tool_use_id: "t" }], { toolUseResult: { answers: { "Which?": ["One", "Two"] } } })]);
      assert.deepEqual(historyOf(w.home, id(1)).messages, [{ by: "card", at, text: "One, Two" }]);
    } finally {
      w.done();
    }
  });

  it("gives the newest 500, saying there are more", () => {
    const w = world();
    try {
      transcript(w.home, id(1), Array.from({ length: 501 }, (_, i) => user(`message ${i}`)));
      const got = historyOf(w.home, id(1));
      assert.equal(got.messages.length, 500);
      assert.equal(got.messages[0].text, "message 1");
      assert.equal(got.more, true);
    } finally {
      w.done();
    }
  });

  it("is null with no transcript to read", () => {
    const w = world();
    try {
      assert.equal(historyOf(w.home, id(1)), null);
    } finally {
      w.done();
    }
  });
});

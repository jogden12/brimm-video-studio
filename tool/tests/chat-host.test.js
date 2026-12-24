// The host of her chat in the app (chat-host.js, L5): the refusals, the checks in their order, one chat at a time, what is kept, and
// the words. The Claude Code is a stand-in (stand-ins/claude-chat.mjs) in a made-up home, the process table and codesign and git are
// made up, and no real Claude Code is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CHAT_ANSWERING, UPDATING, markUpdating } from "../busy.js";
import { CHAT_WORDS, chatLog, chatLogFile, chatMain } from "../chat-host.js";
import { chatRunFile } from "../chat-run.js";
import { noteTried } from "../chat-selftest.js";
import { chatsFile, noteChatSaid, transcriptOf } from "../chat-store.js";
import { runShort } from "../claude-at.js";
import { markChat } from "../held.js";
import { settingsFile } from "../settings.js";
import { SHORT, running, standIn, until } from "./chat-world.js";

const START = "Mon Oct 26 09:00:00 2026";
const COMMIT = "a".repeat(40);
const BUILD = `g${COMMIT}`;
const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
/** A process table in which this process leads up to launchd and no Claude Code is above it, with `more` rows. */
const table = (more = []) => [[1, 0, "/sbin/launchd"], [process.pid, 1, "node chat-host.js"], ...more]
  .map(([pid, ppid, args]) => `${String(pid).padStart(5)} ${String(ppid).padStart(5)} ${START} ${args}`).join("\n") + "\n";
const startOf = (pid) => (running(pid) ? `start-${pid}` : null);

/** A made-up Mac: a home with her folder and the stand-in claude, a short temp folder, and a way to start a host on it. */
function mac(t, plan = {}) {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-chat-host-")));
  const tmp = mkdtempSync("/tmp/t");
  mkdirSync(join(home, "BRIMM Video Studio"));
  const standing = standIn(home, plan);
  const w = { home, tmp, ...standing, commit: COMMIT, dirty: "", signed: 0, table: () => table(), run: null, deps: {} };
  const hosts = [];

  /** What a short program answers: codesign and git made up, the stand-in's own run. */
  w.run = async (command, args, options) => {
    if (command === "/usr/bin/codesign") return { code: w.signed, stdout: "", outOfTime: false };
    if (command === "/usr/bin/git") return { code: 0, stdout: args.includes("rev-parse") ? `${w.commit}\n` : w.dirty, outOfTime: false };
    return runShort(command, args, options);
  };
  /** Keep a pass of the self-test, so that opening a chat runs none. */
  w.passed = (claude = "2.1.354", result = "passed") => noteTried(home, { claude, build: `g${w.commit}`, result });
  w.folders = () => {
    const shared = join(tmp, `claude-${process.getuid()}`);
    return existsSync(shared) ? readdirSync(shared) : [];
  };
  w.alive = () => w.log().starts.some((start) => running(start.pid));
  /** Her messages that reached a Claude Code, the self-test's own words left out. */
  w.messages = () => w.log().lines.filter((line) => line.type === "user" && !/^Made-up words (one|two)\.$/.test(line.message.content[0].text));
  w.selfTests = () => w.log().starts.filter((start) => start.env.ANTHROPIC_BASE_URL).length;

  w.host = ({ argv = [], env = {}, deps = {}, raw = false } = {}) => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const signals = new EventEmitter();
    let out = "";
    const events = [];
    let held = "";
    stdout.on("data", (chunk) => {
      out += chunk;
      held += chunk;
      const lines = held.split("\n");
      held = lines.pop();
      for (const line of lines) events.push(JSON.parse(line));
    });
    const exit = chatMain(argv, {
      home, env: { HOME: home, USER: "made-up", LOGNAME: "made-up", ...env }, stdin, stdout,
      deps: {
        first: [], brew: false, ps: () => w.table(), pid: process.pid, startOf, run: (...given) => w.run(...given), tmp,
        limits: { ...SHORT, selfTest: 30000, other: 800 }, signals, ...w.deps, ...deps
      }
    });
    let seen = 0;
    const h = {
      events, exit, stdin, signals,
      get out() {
        return out;
      },
      send: (line) => stdin.write(`${JSON.stringify({ chat: 1, ...line })}\n`),
      sendRaw: (text) => stdin.write(`${text}\n`),
      /** The next event named `name` not yet given. */
      next: async (name) => {
        const found = await until(() => {
          const at = events.findIndex((event, i) => i >= seen && event.event === name);
          return at < 0 ? null : { at };
        }, `the ${name} line; got ${events.slice(seen).map((e) => JSON.stringify(e)).join(" ")}`);
        seen = found.at + 1;
        return events[found.at];
      },
      /** Open a chat and give the line that answers: opened or shut. */
      open: async (line = {}) => {
        const from = events.length;
        h.send({ do: "open", ...line });
        const answered = await until(() => events.slice(from).find((event) => ["opened", "shut", "wrong", "ended"].includes(event.event)), "open's answer");
        seen = events.indexOf(answered) + 1;
        return answered;
      },
      say: (id, words = "Made-up words", message = randomUUID()) => {
        h.send({ do: "say", id, message, words });
        return message;
      },
      end: () => {
        h.send({ do: "end" });
        return exit;
      }
    };
    if (!raw) h.ready = h.next("ready");
    hosts.push(h);
    return h;
  };

  t.after(async () => {
    for (const h of hosts) {
      h.stdin.end();
      await h.exit;
    }
    for (const { pid } of w.log().starts) if (running(pid)) process.kill(pid, "SIGKILL");
    rmSync(home, { recursive: true, force: true });
    rmSync(tmp, { recursive: true, force: true });
  });
  return w;
}

describe("the refusals", () => {
  it("ends 2, saying nothing and reading nothing, under Claude, where that can't be told, and given an argument", async (t) => {
    const w = mac(t);
    for (const given of [{ env: { CLAUDECODE: "1" } }, { deps: { ps: () => null } }, { deps: { ps: () => table([[process.pid, 2, "node"], [2, 1, "claude --print"]]) } }, { deps: { ps: () => `${String(process.pid).padStart(5)}     7 ${START} node\n` } }, { argv: ["x"] }, { env: { BRIMM_VIDEO_HOME: "relative" }, home: undefined }]) {
      const stdin = new PassThrough();
      const stdout = new PassThrough();
      let out = "";
      stdout.on("data", (chunk) => (out += chunk));
      const code = await chatMain(given.argv ?? [], { ...("home" in given ? {} : { home: w.home }), env: { HOME: w.home, ...given.env }, stdin, stdout, deps: { pid: process.pid, ps: () => table(), first: [], brew: false, ...given.deps } });
      assert.deepEqual({ code, out, read: stdin.readableFlowing }, { code: 2, out: "", read: null }, JSON.stringify(given));
    }
    assert.equal(existsSync(chatLogFile(w.home)), false);
  });
});

describe("a chat", () => {
  it("is opened after a self-test, carries her words and Claude's, keeps one record, and ends", async (t) => {
    const w = mac(t, { asks: true });
    const h = w.host();
    assert.deepEqual(await h.ready, { chat: 1, event: "ready", chats: [] });
    const opened = await h.open();
    const { id } = opened;
    assert.deepEqual(opened, { chat: 1, event: "opened", id, video: null, resumed: false });
    assert.deepEqual(h.events.filter((e) => e.event === "checking").map((e) => e.words), [CHAT_WORDS.checking, CHAT_WORDS.testing]);
    assert.equal(w.selfTests(), 1);
    assert.equal(w.log().args.at(-2), "--session-id");
    assert.equal(w.log().env.HOME, w.home);
    assert.equal(w.log().cwd, join(w.home, "BRIMM Video Studio"));
    assert.deepEqual(Object.keys(w.log().env).filter((name) => name.startsWith("ANTHROPIC")), []);
    const run = JSON.parse(readFileSync(chatRunFile(w.home), "utf8"));
    assert.deepEqual([run.chat, run.answering, run.host.pid, run.claude.pid], [id, false, process.pid, w.log().pid]);
    assert.equal(lstatSync(run.folder).mode & 0o777, 0o700);
    assert.equal(existsSync(chatsFile(w.home)), false, "a chat has no record until she says something");

    const message = h.say(id);
    assert.equal((await h.next("message")).state, "read");
    assert.deepEqual(await h.next("turn"), { chat: 1, event: "turn", id, by: "her", words: CHAT_WORDS.answering });
    assert.deepEqual(await h.next("text"), { chat: 1, event: "text", id, block: "b1", add: "Made-up " });
    assert.equal((await h.next("text-whole")).text, "Made-up reply.");
    assert.deepEqual(await h.next("turn-end"), { chat: 1, event: "turn-end", id, code: "done", words: "" });
    assert.equal(w.messages().at(-1).uuid, message);
    assert.equal(JSON.parse(readFileSync(chatRunFile(w.home), "utf8")).answering, false);
    h.send({ do: "list" });
    const { chats } = await h.next("chats");
    assert.deepEqual(chats.map((c) => [c.id, c.video, c.open, c.goes, c.held]), [[id, null, true, true, false]]);
    h.send({ do: "read", id });
    assert.deepEqual((await h.next("history")).messages.map((m) => [m.by, m.text]), [["her", "Made-up words"], ["claude", "Made-up reply."]]);
    assert.deepEqual(await h.open({ id }), { chat: 1, event: "opened", id, video: null, resumed: false });
    assert.equal(w.log().starts.length, 2, "the self-test's and the chat's own");

    assert.equal(await h.end(), 0);
    assert.deepEqual(h.events.at(-1), { chat: 1, event: "ended", code: "asked", words: "" });
    assert.equal(w.alive(), false);
    assert.deepEqual(w.folders(), []);
    assert.equal(existsSync(chatRunFile(w.home)), false);
    assert.equal(existsSync(join(dirname(settingsFile(w.home)), "chat.lock")), false);
    const log = readFileSync(chatLogFile(w.home), "utf8");
    for (const code of ["start", "self-test-passed", `opened chat=${id} claude=2.1.354 build=${BUILD}`, `turn chat=${id} by=her`, "turn-end-done", "end-sigint", "ended-asked"]) assert.ok(log.includes(code), code);
    assert.equal(log.includes("Made-up words"), false);
  });

  it("goes on with this build and starts again with the next", async (t) => {
    const w = mac(t);
    w.passed();
    const video = "made-up.video_1";
    let h = w.host();
    await h.ready;
    const { id } = await h.open({ video });
    h.say(id);
    await h.next("turn-end");
    await h.end();

    h = w.host();
    await h.ready;
    assert.deepEqual(await h.open({ video }), { chat: 1, event: "opened", id, video, resumed: true });
    assert.deepEqual(w.log().args.slice(-2), ["--resume", id]);
    await h.end();

    w.commit = "b".repeat(40);
    w.passed();
    h = w.host();
    const { chats } = await h.ready;
    assert.deepEqual(chats.map((c) => [c.id, c.goes]), [[id, false]]);
    const before = await h.open({ id });
    assert.deepEqual([before.event, before.code, before.words], ["wrong", "before", CHAT_WORDS.before]);
    const next = await h.open({ video });
    assert.notEqual(next.id, id);
    assert.equal(next.resumed, false);
    assert.equal(w.log().args.at(-2), "--session-id");
    assert.equal((await h.open({ video })).id, next.id, "one opened and not yet spoken to is still the one");
    assert.equal(w.log().starts.length, 3);
  });
});

/** Each line of the plan's "The checks", in its order: how the Mac is spoilt, and the code and words it gives. */
const CHECKS = [
  ["an update under way", (w) => markUpdating({ home: w.home }), "updating", UPDATING],
  ["no program", (w) => rmSync(w.claude), "no-claude", CHAT_WORDS.noClaude],
  ["a signature that doesn't hold", (w) => (w.signed = 1), "unsigned", CHAT_WORDS.shut],
  ["an old version", (w) => w.plans({ version: "2.1.353" }), "old", CHAT_WORDS.old],
  ["a changed Studio", (w) => (w.dirty = " M tool/chat-host.js\n"), "build", CHAT_WORDS.shut],
  ["a self-test that fails now", (w) => w.plans({ asks: true, guard: "lets-through" }), "self-test", CHAT_WORDS.newVersion],
  ["a kept failure", (w) => w.passed("2.1.354", "failed"), "self-test", CHAT_WORDS.newVersion],
  ["signed out", (w) => (w.passed(), w.plans({ auth: { loggedIn: false }, authCode: 1 })), "signed-out", CHAT_WORDS.signedOut],
  ["signed in another way", (w) => (w.passed(), w.plans({ auth: { loggedIn: true, authMethod: "apiKey" } })), "sign-in", CHAT_WORDS.shut],
  ["a table that can't be read", (w) => (w.passed(), (w.table = () => null)), "untold", CHAT_WORDS.shut],
  ["no folder", (w) => (w.passed(), rmSync(join(w.home, "BRIMM Video Studio"), { recursive: true })), "folder", CHAT_WORDS.shut],
  ["a folder that is a link", (w) => {
    w.passed();
    rmSync(join(w.home, "BRIMM Video Studio"), { recursive: true });
    mkdirSync(join(w.home, "elsewhere"));
    symlinkSync(join(w.home, "elsewhere"), join(w.home, "BRIMM Video Studio"));
  }, "folder", CHAT_WORDS.shut],
  ["a temp folder too long", (w) => w.passed(), "plugin", CHAT_WORDS.shut, (w) => {
    const long = join(w.home, "a-temp-folder-far-too-long-for-claude-code-to-keep-its-own-in");
    mkdirSync(long);
    w.deps.tmp = long;
  }],
  ["a run record that can't be written", (w) => (w.passed(), mkdirSync(chatRunFile(w.home), { recursive: true })), "record", CHAT_WORDS.shut],
  ["a program that doesn't start", (w) => (w.passed(), w.plans({ life: 0 })), "start", CHAT_WORDS.shut],
  ["no word from the lock's hook", (w) => (w.passed(), w.plans({ sessionStart: "none" })), "session-start", CHAT_WORDS.shut, (w) => (w.deps.limits = { ...SHORT, ready: 3000 })],
  ["other settings in effect", (w) => (w.passed(), w.plans({ settings: "other" })), "settings", CHAT_WORDS.shut]
];

describe("the checks", () => {
  for (const [name, spoil, code, words, atStart] of CHECKS) {
    it(`shuts the chat on ${name}: ${code}`, async (t) => {
      const w = mac(t);
      atStart?.(w);
      const h = w.host();
      await h.ready;
      spoil(w);
      const answered = await h.open();
      assert.deepEqual(answered, { chat: 1, event: "shut", id: answered.id, code, words });
      assert.equal(w.messages().length, 0);
      await until(() => !w.alive(), "the program to end");
      assert.deepEqual(w.folders(), []);
      if (code !== "record") assert.equal(existsSync(chatRunFile(w.home)), false);
      h.send({ do: "list" });
      await h.next("chats");
    });
  }

  it("says a chat open somewhere else is, and stops at the first check that fails", async (t) => {
    const w = mac(t);
    w.passed();
    const id = randomUUID();
    noteChatSaid(w.home, { id, build: BUILD });
    const transcript = transcriptOf(w.home, id, { env: { HOME: w.home } });
    mkdirSync(dirname(transcript), { recursive: true });
    writeFileSync(transcript, "");
    w.table = () => table([[4242, 1, `claude --resume ${id}`]]);
    const h = w.host();
    await h.ready;
    assert.deepEqual(await h.open({ id }), { chat: 1, event: "shut", id, code: "elsewhere", words: CHAT_WORDS.elsewhere });
    assert.equal(w.log().starts.length, 0);
    const auths = w.log().auths;
    w.signed = 1;
    rmSync(w.claude);
    standIn(w.home, {});
    utimesSync(w.claude, new Date(0), new Date(0));
    assert.equal((await h.open({ id })).code, "unsigned");
    assert.equal(w.log().auths, auths, "no sign-in is asked of a program that isn't Anthropic's");
  });

  it("keeps a pass, so the next open runs no self-test, until Claude Code or Studio is another", async (t) => {
    const w = mac(t, { asks: true });
    const h = w.host();
    await h.ready;
    assert.equal((await h.open()).event, "opened");
    assert.equal((await h.open()).event, "opened");
    assert.equal(w.selfTests(), 1);
    // A newer Claude Code is another file.
    w.plans({ asks: true, version: "2.1.355" });
    utimesSync(w.claude, new Date(1000), new Date(1000));
    assert.equal((await h.open()).event, "opened");
    assert.equal(w.selfTests(), 2);
    w.commit = "c".repeat(40);
    assert.equal((await h.open()).event, "opened");
    assert.equal(w.selfTests(), 3);
  });

  it("ends the chat that stops being right: a skill file changed, a report, a program that goes", async (t) => {
    const w = mac(t, { turns: [[{ die: true }]] });
    w.passed();
    const h = w.host();
    await h.ready;
    let { id } = await h.open();
    const run = JSON.parse(readFileSync(chatRunFile(w.home), "utf8"));
    writeFileSync(join(run.folder, "skill", "skills", "brimm-edit", "script.md"), "changed");
    h.say(id);
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "plugin", words: CHAT_WORDS.shut });
    assert.equal(w.messages().length, 0);

    ({ id } = await h.open());
    h.say(id);
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "ended", words: CHAT_WORDS.ended });
    await until(() => !existsSync(chatRunFile(w.home)), "the record to go");
    assert.deepEqual(w.folders(), []);

    w.plans({ init: { claude_code_version: "2.1.999" } });
    ({ id } = await h.open());
    h.say(id);
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "changed", words: CHAT_WORDS.changed });
    h.send({ do: "say", id, message: randomUUID(), words: "again" });
    assert.equal((await h.next("wrong")).code, "not-open");
  });
});

describe("the requests", () => {
  it("says what is wrong with a line that is no request, and goes on", async (t) => {
    const w = mac(t);
    w.passed();
    const h = w.host();
    await h.ready;
    for (const line of ["not JSON", "[]", '{"chat":1,"do":"fly"}', '{"chat":1,"do":"say","id":"x"}', '{"do":"list"}', '{"chat":1,"do":"open","video":"a b"}', '{"chat":1,"do":"open","id":"nope"}']) {
      h.sendRaw(line);
      const wrong = await h.next("wrong");
      assert.deepEqual([wrong.code, wrong.words], ["request", ""], line);
    }
    const { id } = await h.open();
    for (const [line, code, words] of [
      [{ do: "say", id, message: "x", words: "w" }, "request", ""],
      [{ do: "say", id, message: randomUUID(), words: "  " }, "request", ""],
      [{ do: "say", id, message: randomUUID(), words: "w".repeat(100001) }, "long", CHAT_WORDS.long],
      [{ do: "say", id: randomUUID(), message: randomUUID(), words: "w" }, "not-open", ""],
      [{ do: "answer", id, card: "none", answers: [] }, "request", ""],
      [{ do: "dismiss", id, card: "none" }, "request", ""],
      [{ do: "stop-job", id, job: "none" }, "request", ""],
      [{ do: "stop", id: randomUUID() }, "not-open", ""],
      [{ do: "read", id: randomUUID() }, "gone", CHAT_WORDS.gone],
      [{ do: "open", id: randomUUID() }, "gone", CHAT_WORDS.gone],
      [{ do: "delete", id: randomUUID() }, "gone", CHAT_WORDS.gone]
    ]) {
      h.send(line);
      const wrong = await h.next("wrong");
      assert.deepEqual([wrong.do, wrong.code, wrong.words], [line.do, code, words], JSON.stringify(line).slice(0, 80));
    }
    h.say(id);
    assert.equal((await h.next("turn-end")).code, "done");
    assert.equal(w.messages().length, 1);
  });

  it("holds one chat at a time: no other while a reply is under way", async (t) => {
    const w = mac(t, { turns: [[{ card: { questions: [{ question: "Q?", header: "H", options: [{ label: "A" }] }] } }, { hang: true }]] });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    const { card } = await h.next("card");
    const busy = await h.open();
    assert.deepEqual([busy.event, busy.code, busy.words], ["wrong", "busy", CHAT_WORDS.busy]);
    assert.equal(JSON.parse(readFileSync(chatRunFile(w.home), "utf8")).answering, true);
    h.say(id, "more");
    assert.deepEqual(await h.next("message"), { chat: 1, event: "message", id, message: w.messages().at(-1)?.uuid ?? h.events.filter((e) => e.event === "message").at(-1).message, state: "next", words: CHAT_WORDS.next });
    h.send({ do: "stop", id });
    assert.equal((await h.next("card-gone")).card, card);
    assert.equal((await h.next("turn-end")).words, "Stopped.");
    const first = w.log().pid;
    const other = await h.open();
    assert.equal(other.event, "opened");
    assert.equal(running(first), false);
  });

  it("carries a card to her and her answer back, and a background job to stop", async (t) => {
    const w = mac(t, { turns: [[{ jobs: ["job-1"] }, { card: { questions: [{ question: "Q?", header: "H", options: [{ label: "A" }] }] } }]] });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    assert.deepEqual(await h.next("jobs"), { chat: 1, event: "jobs", id, jobs: ["job-1"] });
    const { card, questions } = await h.next("card");
    assert.equal(questions[0].question, "Q?");
    h.send({ do: "answer", id, card, answers: [{ picked: ["A"] }] });
    assert.equal((await h.next("turn-end")).code, "done");
    h.send({ do: "stop-job", id, job: "job-1" });
    assert.deepEqual((await h.next("jobs")).jobs, []);
    const log = readFileSync(chatLogFile(w.home), "utf8");
    assert.ok(log.includes(`card-asked chat=${id}`));
    assert.ok(log.includes(`card-answered chat=${id}`));
  });

  it("says when the plan's limit ends, in her own time", async (t) => {
    const now = new Date(2026, 11, 23, 10, 0).getTime();
    const limit = (at) => [{ line: { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: at.getTime() / 1000 } } }, { result: { is_error: true, terminal_reason: "api_error", api_error_status: 429 } }];
    const w = mac(t, { turns: [limit(new Date(2026, 11, 23, 15, 37))] });
    w.passed();
    w.deps.now = () => now;
    let h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    assert.equal((await h.next("turn-end")).words, "You've reached your plan's limit. Try again after 3:37 PM.");
    w.plans({ turns: [limit(new Date(2026, 11, 24, 0, 5))] });
    await h.open();
    const second = await h.open();
    h.say(second.id);
    assert.equal((await h.next("turn-end")).words, "You've reached your plan's limit. Try again after 24 Dec 12:05 AM.");
  });
});

describe("deleting, holding and ending", () => {
  it("deletes the open chat, ending it first", async (t) => {
    const w = mac(t);
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await h.next("turn-end");
    const transcript = transcriptOf(w.home, id, { env: { HOME: w.home } });
    assert.equal(existsSync(transcript), true);
    h.send({ do: "delete", id });
    assert.deepEqual(await h.next("deleted"), { chat: 1, event: "deleted", id });
    assert.deepEqual((await h.next("chats")).chats, []);
    assert.equal(w.alive(), false);
    assert.equal(existsSync(transcript), false);
    assert.equal(existsSync(chatRunFile(w.home)), false);
  });

  it("marks a chat that was shown a session's words, and deletes it the next day only once it has ended", async (t) => {
    let now = Date.now();
    const w = mac(t, { turns: [[{ wait: 800 }]] });
    w.passed();
    w.deps.now = () => now;
    w.deps.limits = { ...SHORT, sweep: 100 };
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await h.next("turn");
    markChat({ home: w.home, env: { CLAUDE_CODE_SESSION_ID: id }, table: new Map(), pid: 1 });
    await h.next("turn-end");
    const { chats } = await h.next("chats");
    assert.deepEqual(chats.map((c) => [c.id, c.held]), [[id, true]]);
    now += 86400000 * 2;
    await new Promise((done) => setTimeout(done, 400));
    assert.equal(existsSync(transcriptOf(w.home, id, { env: { HOME: w.home } })), true, "never the open chat");
    w.passed();
    await h.open();
    await until(() => !existsSync(transcriptOf(w.home, id, { env: { HOME: w.home } })), "the sweep");
    h.send({ do: "list" });
    assert.deepEqual((await h.next("chats")).chats, []);
  });

  it("says a chat whose Claude Code goes is held and no longer open", async (t) => {
    const w = mac(t, { turns: [[{ wait: 800 }, { die: true }]] });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await h.next("turn");
    markChat({ home: w.home, env: { CLAUDE_CODE_SESSION_ID: id }, table: new Map(), pid: 1 });
    await h.next("shut");
    const { chats } = await h.next("chats");
    assert.deepEqual(chats.map((c) => [c.id, c.held, c.open]), [[id, true, false]]);
  });

  it("is no longer answering once a Stop throws out words that were only waiting", async (t) => {
    const w = mac(t, { hold: true });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    const message = h.say(id);
    await until(() => w.messages().length === 1, "her words to arrive");
    assert.equal(JSON.parse(readFileSync(chatRunFile(w.home), "utf8")).answering, true);
    h.send({ do: "stop", id });
    assert.deepEqual(await h.next("message"), { chat: 1, event: "message", id, message, state: "dropped" });
    await until(() => JSON.parse(readFileSync(chatRunFile(w.home), "utf8")).answering === false, "the record");
  });

  for (const [how, close] of [["the app closes its end", (h) => h.stdin.end()], ["SIGTERM", (h) => h.signals.emit("SIGTERM")], ["SIGINT", (h) => h.signals.emit("SIGINT")]]) {
    it(`ends Claude Code mid-reply and takes its folder when ${how}`, async (t) => {
      const w = mac(t, { turns: [[{ hang: true }]] });
      w.passed();
      const h = w.host();
      await h.ready;
      const { id } = await h.open();
      h.say(id);
      await h.next("turn");
      close(h);
      assert.equal(await h.exit, 0);
      assert.equal(h.events.at(-1).event, "ended");
      assert.equal(h.events.at(-1).code, "asked");
      assert.equal(w.alive(), false);
      assert.deepEqual(w.folders(), []);
      assert.equal(existsSync(chatRunFile(w.home)), false);
    });
  }

  it("does not wait a self-test out when the app closes, and keeps nothing of it", async (t) => {
    const w = mac(t, { silent: true });
    const h = w.host();
    await h.ready;
    h.send({ do: "open" });
    await until(() => w.selfTests() === 1, "the self-test");
    const began = Date.now();
    h.signals.emit("SIGTERM");
    assert.equal(await h.exit, 0);
    assert.ok(Date.now() - began < 15000);
    assert.equal(w.alive(), false);
    assert.equal(h.events.some((e) => e.event === "opened"), false);
    assert.equal(existsSync(join(dirname(settingsFile(w.home)), "chat-claude.json")), false);
  });

  it("lets a second copy wait, then says chat is already open", async (t) => {
    const w = mac(t);
    const first = w.host();
    await first.ready;
    const second = w.host({ raw: true });
    assert.equal(await second.exit, 0);
    assert.deepEqual(second.events, [{ chat: 1, event: "ended", code: "second", words: CHAT_WORDS.second }]);
    first.send({ do: "list" });
    await first.next("chats");
  });

  it("ends a program an earlier host left, only while it is that process, and takes its folder", async (t) => {
    const w = mac(t);
    const shared = join(w.tmp, `claude-${process.getuid()}`);
    mkdirSync(shared, { mode: 0o700 });
    for (const [recorded, ends] of [[(pid) => `start-${pid}`, true], [() => "another time", false]]) {
      const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
      t.after(() => child.kill("SIGKILL"));
      const gone = new Promise((done) => child.on("exit", done));
      const folder = join(shared, ends ? "cAAAAAA" : "cBBBBBB");
      mkdirSync(folder);
      mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
      writeFileSync(chatRunFile(w.home), JSON.stringify({ version: 1, host: { pid: 1, start: "x" }, claude: { pid: child.pid, start: recorded(child.pid) }, chat: randomUUID(), folder, answering: true }));
      const signals = [];
      const h = w.host({ deps: { kill: (pid, signal) => (signals.push(signal), process.kill(pid, signal)) } });
      await h.ready;
      if (ends) await gone;
      assert.equal(running(child.pid), !ends);
      assert.deepEqual(signals, ends ? ["SIGINT"] : []);
      assert.equal(existsSync(folder), false);
      assert.equal(existsSync(chatRunFile(w.home)), false);
      await h.end();
      child.kill("SIGKILL");
    }
  });

  it("removes only a run folder of its own kind", async (t) => {
    const w = mac(t);
    const keep = join(w.home, "keep");
    mkdirSync(keep);
    mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
    writeFileSync(chatRunFile(w.home), JSON.stringify({ version: 1, host: { pid: 1, start: "x" }, claude: { pid: 999999, start: "x" }, chat: randomUUID(), folder: keep, answering: false }));
    const h = w.host();
    await h.ready;
    assert.equal(existsSync(keep), true);
    await h.end();
  });

  for (const [what, spoil] of [["run record", (w) => writeFileSync(chatRunFile(w.home), "no")], ["chats file", (w) => writeFileSync(chatsFile(w.home), "no")]]) {
    it(`says it ended on a fault when the ${what} can't be read, and leaves it`, async (t) => {
      const w = mac(t);
      mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
      spoil(w);
      const h = w.host({ raw: true });
      assert.equal(await h.exit, 0);
      assert.deepEqual(h.events, [{ chat: 1, event: "ended", code: "fault", words: CHAT_WORDS.shut }]);
      assert.equal(readFileSync(what === "chats file" ? chatsFile(w.home) : chatRunFile(w.home), "utf8"), "no");
    });
  }
});

describe("what is private, and the words", () => {
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : entry.isFile() ? [join(dir, entry.name)] : []));

  it("keeps nothing she or Claude said, and nothing of the sign-in, in a log, a file or a line of its own", async (t) => {
    const secret = "ZZCLIENTZZ";
    const w = mac(t, {
      auth: { loggedIn: true, authMethod: "claude.ai", email: `${secret}@example.com`, orgName: secret },
      turns: [[{ stderr: secret }, { say: [secret] }, { card: { questions: [{ question: `${secret}?`, header: secret, options: [{ label: secret }] }] } }]]
    });
    w.passed();
    const h = w.host();
    await h.ready;
    h.send({ do: "open", video: `${secret} call` });
    await h.next("wrong");
    h.sendRaw(`{"chat":1,"do":"${secret}","id":"${secret}"}`);
    await h.next("wrong");
    const { id } = await h.open();
    h.say(id, secret);
    const { card } = await h.next("card");
    h.send({ do: "answer", id, card, answers: [{ typed: secret }] });
    await h.next("turn-end");
    w.run = async (command, args, options) => {
      if (args.includes("auth")) throw new Error(secret);
      return command === "/usr/bin/git" ? { code: 0, stdout: args.includes("rev-parse") ? `${w.commit}\n` : "", outOfTime: false } : runShort(command, args, options);
    };
    h.send({ do: "open" });
    assert.equal(await h.exit, 0);
    assert.equal(h.events.at(-1).code, "fault");
    assert.equal(w.alive(), false);
    const theirs = [join(w.home, ".local"), join(w.home, ".claude")];
    for (const file of files(w.home)) {
      if (theirs.some((folder) => file.startsWith(`${folder}/`))) continue;
      assert.equal(readFileSync(file, "utf8").includes(secret), false, file);
    }
    for (const line of h.events.filter((e) => ["shut", "wrong", "ended"].includes(e.event))) assert.equal(JSON.stringify(line).includes(secret), false, line.event);
  });

  it("writes only a closed list of facts to its log, and turns it over when it is large", async (t) => {
    const w = mac(t);
    chatLog(w.home, "made-up", { chat: "ZZ", claude: "2.1.354", build: "b13", ms: 4, n: -1, by: "her", path: "/ZZ", words: "ZZ" }, 0);
    assert.equal(readFileSync(chatLogFile(w.home), "utf8"), "1970-01-01T00:00:00.000Z made-up chat=? claude=2.1.354 build=b13 ms=4 n=? by=her\n");
    writeFileSync(chatLogFile(w.home), "x".repeat(512 * 1024 + 1));
    const h = w.host();
    await h.ready;
    await h.end();
    assert.equal(readFileSync(`${chatLogFile(w.home)}.1`, "utf8").length, 512 * 1024 + 1);
    assert.ok(readFileSync(chatLogFile(w.home), "utf8").length < 1000);
  });

  it("says only lines of the list's chat section, all of them new ones waiting on Jason", () => {
    assert.deepEqual([...APPROVAL.chat].sort(), [...Object.values(CHAT_WORDS), CHAT_ANSWERING].sort());
    for (const line of APPROVAL.chat) if (line !== "Stopped.") assert.ok(APPROVAL.pending.includes(line), line);
    assert.equal(APPROVAL.pending.includes("Stopped."), false);
  });
});

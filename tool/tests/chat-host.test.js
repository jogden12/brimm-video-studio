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
import { CHAT_ANSWERING, UPDATING, markUpdating, updatingFile } from "../busy.js";
import { CHAT_WORDS, chatLog, chatLogFile, chatMain } from "../chat-host.js";
import { chatRunFile } from "../chat-run.js";
import { noteTried } from "../chat-selftest.js";
import { MOVE_WORDS, moveFile, noteGoodChat } from "../chat-move.js";
import { pageFile, showPage, readAnswer } from "../chat-page.js";
import { stagePage } from "../storyboard-opening.js";
import { afterRestart } from "./restarted.js";
import { chatsFile, markHeld, noteChatSaid, transcriptOf } from "../chat-store.js";
import { runShort } from "../claude-at.js";
import { markChat } from "../held.js";
import { editMain } from "../edit.js";
import { settingsFile, writeSettings } from "../settings.js";
import { writeHerSkill, writeStudio } from "../studio.js";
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
        limits: { ...SHORT, selfTest: 30000, other: 800, page: 20 }, signals, ...w.deps, ...deps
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
      // A host that does not end has failed its test already: it is not waited for without end.
      await new Promise((done) => {
        const timer = setTimeout(done, 30000);
        void h.exit.then(() => (clearTimeout(timer), done()));
      });
    }
    for (const { pid } of w.log().starts) if (running(pid)) process.kill(pid, "SIGKILL");
    rmSync(home, { recursive: true, force: true });
    rmSync(tmp, { recursive: true, force: true });
  });
  return w;
}

describe("the refusals", () => {
  it("ends 2, saying nothing and reading nothing, under Claude, where that can't be told, and given an argument", { timeout: 30000 }, async (t) => {
    const w = mac(t);
    for (const given of [{ env: { CLAUDECODE: "1" } }, { deps: { ps: () => null } }, { deps: { ps: () => table([[process.pid, 2, "node"], [2, 1, "claude --print"]]) } }, { deps: { ps: () => `${String(process.pid).padStart(5)}     7 ${START} node\n` } }, { argv: ["x"] }, { env: { BRIMM_VIDEO_HOME: "relative" }, home: undefined }]) {
      const stdin = new PassThrough();
      const stdout = new PassThrough();
      let out = "";
      stdout.on("data", (chunk) => (out += chunk));
      // Closed already: a host that did not refuse would end at once and fail here, where an open one would leave this waiting.
      stdin.end();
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

/** The codes of a `shut` that are no failure of the app chat (ruling M5; and an update under way, which shuts the old chat too). */
const NO_FAILURE = ["elsewhere", "ended", "changed", "day-over", "updating"];
/** The words of a `shut` as she reads them: a failure says the way back after them. */
const shutWords = (code, words) => (NO_FAILURE.includes(code) ? words : `${words} ${MOVE_WORDS.wayBack}`);
/** The failure chat-move.json holds: null when none stands. */
const failedIn = (home) => JSON.parse(readFileSync(moveFile(home), "utf8")).failed;

/** Each line of the plan's "The checks", in its order: how the Mac is spoilt, and the code and words it gives. */
const CHECKS = [
  ["an update under way", (w) => markUpdating({ home: w.home }), "updating", UPDATING],
  ["no program", (w) => rmSync(w.claude), "no-claude", CHAT_WORDS.noClaude],
  ["a signature that doesn't hold", (w) => (w.signed = 1), "unsigned", CHAT_WORDS.shut],
  ["an old version", (w) => w.plans({ version: "2.1.353" }), "old", CHAT_WORDS.old],
  ["a changed Studio", (w) => (w.dirty = " M tool/chat-host.js\n"), "build", CHAT_WORDS.shut],
  ["a self-test that fails now", (w) => w.plans({ asks: true, guard: "lets-through" }), "self-test", CHAT_WORDS.newVersion],
  ["a failure kept twice", (w) => (w.passed("2.1.354", "failed"), w.passed("2.1.354", "failed")), "self-test", CHAT_WORDS.newVersion],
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
  ["no word from the lock's hook", (w) => (w.passed(), w.plans({ sessionStart: "none" })), "time", CHAT_WORDS.shut, (w) => (w.deps.limits = { ...SHORT, ready: 3000 })],
  ["a lock's hook that fails", (w) => (w.passed(), w.plans({ sessionStart: "failed" })), "session-start", CHAT_WORDS.shut, (w) => (w.deps.limits = { ...SHORT, ready: 3000 })],
  ["other settings in effect", (w) => (w.passed(), w.plans({ settings: "other" })), "settings", CHAT_WORDS.shut]
];

describe("the checks", () => {
  for (const [name, spoil, code, words, atStart] of CHECKS) {
    it(`shuts the chat on ${name}: ${code}`, async (t) => {
      const w = mac(t);
      atStart?.(w);
      noteGoodChat(w.home, Date.now());
      const h = w.host();
      await h.ready;
      spoil(w);
      const answered = await h.open();
      assert.deepEqual(answered, { chat: 1, event: "shut", id: answered.id, code, words: shutWords(code, words) });
      assert.equal(failedIn(w.home) !== null, !NO_FAILURE.includes(code), "whether the failure is noted");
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

  it("opens after one slow start of the self-test: a time-out is not kept", async (t) => {
    const w = mac(t, { asks: true, sessionStart: "none" });
    w.deps.limits = { ...SHORT, ready: 3000, selfTest: 30000 };
    const h = w.host();
    await h.ready;
    assert.equal((await h.open()).code, "self-test");
    w.plans({ asks: true });
    assert.equal((await h.open()).event, "opened");
    assert.equal(w.selfTests(), 2);
  });

  it("tries a version again after one failed self-test, and keeps two failures", async (t) => {
    const w = mac(t, { asks: true, dies: "in-turn" });
    const h = w.host();
    await h.ready;
    assert.equal((await h.open()).code, "self-test");
    w.plans({ asks: true });
    assert.equal((await h.open()).event, "opened", "one crash, then a normal run");
    assert.equal(w.selfTests(), 2);
    // Another version, so that the pass above says nothing of it.
    w.plans({ asks: true, dies: "in-turn", version: "2.1.355" });
    utimesSync(w.claude, new Date(1000), new Date(1000));
    assert.equal((await h.open()).code, "self-test");
    assert.equal((await h.open()).code, "self-test");
    assert.equal(w.selfTests(), 4);
    w.plans({ asks: true, version: "2.1.355" });
    assert.equal((await h.open()).code, "self-test", "kept");
    assert.equal(w.selfTests(), 4);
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
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "plugin", words: shutWords("plugin", CHAT_WORDS.shut) });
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

  /** A host whose open chat has faulted on a line of its program's, which takes its time to go. */
  const ending = async (t) => {
    const w = mac(t, { deaf: ["SIGINT", "SIGTERM"], turns: [[{ say: ["a"] }, { raw: "not JSON" }, { hang: true }]] });
    w.passed();
    w.deps.limits = { ...SHORT, endInt: 1500, endTerm: 200 };
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await until(() => readFileSync(chatLogFile(w.home), "utf8").includes("end-sigint"), "the end to begin");
    return { w, h, id };
  };

  it("answers an open of a chat that is being ended only once it has ended, with a new start", async (t) => {
    const { w, h, id } = await ending(t);
    const from = h.events.length;
    h.send({ do: "open", id });
    await until(() => h.events.slice(from).some((e) => e.event === "opened"), "opened");
    const said = h.events.slice(from).filter((e) => ["shut", "opened"].includes(e.event)).map((e) => e.event);
    assert.deepEqual(said, ["shut", "opened"]);
    assert.equal(w.log().starts.length, 2);
    assert.equal(w.alive(), true);
    w.plans({});
  });

  it("answers words for a chat that is being ended only once it has said it is shut", async (t) => {
    const { w, h, id } = await ending(t);
    const from = h.events.length;
    h.say(id, "too late");
    await until(() => h.events.slice(from).some((e) => e.event === "wrong"), "the refusal");
    assert.deepEqual(h.events.slice(from).filter((e) => ["shut", "wrong", "message"].includes(e.event)).map((e) => [e.event, e.code]), [["shut", "report"], ["wrong", "not-open"]]);
    assert.equal(w.messages().length, 1);
  });

  it("takes no words while Studio is being updated, and says that", async (t) => {
    const w = mac(t);
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    markUpdating({ home: w.home });
    h.say(id);
    const said = await h.next("wrong");
    assert.deepEqual([said.do, said.id, said.code, said.words], ["say", id, "updating", UPDATING]);
    assert.equal(w.messages().length, 0);
    assert.equal(existsSync(chatsFile(w.home)), false);
  });

  it("opens no other chat while a background job runs in this one, and says why", async (t) => {
    const w = mac(t, { turns: [[{ jobs: ["job-1"] }]] });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await h.next("turn-end");
    const first = w.log().pid;
    for (const line of [{}, { video: "made-up.video_2" }]) {
      const refused = await h.open(line);
      assert.deepEqual([refused.event, refused.do, refused.code, refused.words], ["wrong", "open", "job", CHAT_WORDS.jobRunning], JSON.stringify(line));
    }
    assert.equal(running(first), true, "the job goes on");
    assert.equal((await h.open({ id })).event, "opened", "the job's own chat");
    h.send({ do: "stop-job", id, job: "job-1" });
    await h.next("jobs");
    const other = await h.open();
    assert.equal(other.event, "opened");
    assert.notEqual(other.id, id);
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

describe("Claude Code updating itself while a chat is being opened", () => {
  /** Another file at the program's place, as an update leaves it: another version and another time. */
  const update = (w, plan = {}, at = 1000) => {
    w.plans({ ...plan, version: "2.1.355" });
    utimesSync(w.claude, new Date(at), new Date(at));
  };
  /** Update the program while its sign-in is asked, once. */
  const duringAuth = (w) => {
    const short = w.run;
    let done = false;
    w.run = async (command, args, options) => {
      const answer = await short(command, args, options);
      if (args.includes("auth") && !done) {
        done = true;
        update(w);
      }
      return answer;
    };
  };

  it("checks the new one before anything of hers reaches it, and shuts the chat when it doesn't pass", async (t) => {
    const w = mac(t);
    w.passed();
    w.passed("2.1.355", "failed");
    w.passed("2.1.355", "failed");
    duringAuth(w);
    const h = w.host();
    await h.ready;
    const answered = await h.open();
    assert.deepEqual([answered.event, answered.code], ["shut", "self-test"]);
    h.say(answered.id);
    assert.equal((await h.next("wrong")).code, "not-open");
    assert.equal(w.log().starts.length, 0);
    assert.equal(w.messages().length, 0);
    assert.deepEqual(w.folders(), []);
  });

  it("starts the checks over and opens with the new one when it passes", async (t) => {
    const w = mac(t);
    w.passed();
    w.passed("2.1.355");
    duringAuth(w);
    const h = w.host();
    await h.ready;
    const { event, id } = await h.open();
    assert.equal(event, "opened");
    assert.equal(w.log().starts.length, 1);
    assert.equal(w.log().versions, 2, "asked again");
    assert.ok(readFileSync(chatLogFile(w.home), "utf8").includes(`opened chat=${id} claude=2.1.355`));
  });

  it("ends one started just as it changed, and starts again", async (t) => {
    const w = mac(t);
    w.passed();
    w.passed("2.1.355");
    let spawned = 0;
    w.deps.spawn = (...given) => {
      const child = spawn(...given);
      if (!spawned++) update(w);
      return child;
    };
    const h = w.host();
    await h.ready;
    assert.equal((await h.open()).event, "opened");
    assert.equal(spawned, 2);
    const [first, second] = w.log().starts;
    await until(() => !running(first.pid), "the first to end");
    assert.equal(running(second.pid), true);
    assert.equal(w.messages().length, 0);
    assert.equal(w.folders().length, 1);
    assert.equal(JSON.parse(readFileSync(chatRunFile(w.home), "utf8")).claude.pid, second.pid);
  });

  it("gives up after three, and says it was just updated", async (t) => {
    const w = mac(t);
    w.passed();
    w.passed("2.1.355");
    let spawned = 0;
    w.deps.spawn = (...given) => {
      const child = spawn(...given);
      update(w, {}, 1000 * ++spawned);
      return child;
    };
    const h = w.host();
    await h.ready;
    const answered = await h.open();
    assert.deepEqual([answered.event, answered.code, answered.words], ["shut", "changed", CHAT_WORDS.changed]);
    assert.equal(spawned, 3);
    await until(() => !w.alive(), "them to end");
    assert.deepEqual(w.folders(), []);
    assert.equal(existsSync(chatRunFile(w.home)), false);
  });
});

describe("the app closing while a chat is being opened", () => {
  /** What `promise` comes to, or "late" after `ms`. */
  const within = (promise, ms) => new Promise((done) => {
    const timer = setTimeout(done, ms, "late");
    void promise.then((value) => (clearTimeout(timer), done(value)));
  });

  for (const [how, close] of [["closes its end", (h) => h.stdin.end()], ["says end", (h) => h.send({ do: "end" })], ["sends SIGTERM", (h) => h.signals.emit("SIGTERM")]]) {
    it(`starts nothing more, and is gone within 15 s, when the app ${how} during codesign`, async (t) => {
      const w = mac(t, { asks: true });
      const h = w.host();
      await h.ready;
      let signing = 0;
      const short = w.run;
      // A codesign that takes far longer than the host may.
      w.run = (command, args, options) => (command === "/usr/bin/codesign"
        ? (signing++, new Promise((done) => setTimeout(done, 25000, { code: 0, stdout: "", outOfTime: false }).unref()))
        : short(command, args, options));
      h.send({ do: "open" });
      await until(() => signing === 1, "codesign");
      close(h);
      assert.equal(await within(h.exit, 15000), 0);
      assert.equal(w.log().starts.length, 0, "no self-test and no chat");
      assert.deepEqual(h.events.filter((e) => ["opened", "shut"].includes(e.event)), []);
      assert.deepEqual(h.events.at(-1), { chat: 1, event: "ended", code: "asked", words: "" });
      assert.deepEqual(w.folders(), []);
    });

    it(`ends the program it is starting, and says nothing of it, when the app ${how} before it is ready`, async (t) => {
      const w = mac(t, { sessionStart: "none" });
      w.passed();
      const h = w.host();
      await h.ready;
      h.send({ do: "open" });
      await until(() => w.log().starts.length === 1, "the start");
      close(h);
      assert.equal(await within(h.exit, 15000), 0);
      assert.equal(w.alive(), false);
      assert.deepEqual(h.events.filter((e) => ["opened", "shut"].includes(e.event)), []);
      assert.equal(h.events.at(-1).code, "asked");
      assert.deepEqual(w.folders(), []);
      assert.equal(existsSync(chatRunFile(w.home)), false);
    });
  }

  it("reads end while a self-test runs, and keeps nothing of it", async (t) => {
    const w = mac(t, { silent: true });
    const h = w.host();
    await h.ready;
    h.send({ do: "open" });
    await until(() => w.selfTests() === 1, "the self-test");
    h.send({ do: "end" });
    assert.equal(await within(h.exit, 15000), 0);
    assert.equal(w.alive(), false);
    assert.equal(h.events.some((e) => ["opened", "shut"].includes(e.event)), false);
    assert.equal(existsSync(join(dirname(settingsFile(w.home)), "chat-claude.json")), false);
  });

  it("does what was asked before end", async (t) => {
    const w = mac(t);
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await h.next("turn-end");
    h.send({ do: "delete", id });
    assert.equal(await h.end(), 0);
    assert.ok(h.events.some((e) => e.event === "deleted"));
    assert.equal(existsSync(transcriptOf(w.home, id, { env: { HOME: w.home } })), false);
  });
});

describe("a line, or a throw, no one foresaw", () => {
  it("shuts the chat on a line of the program's in a shape that can't be read, ends the program, and goes on", async (t) => {
    const w = mac(t, { turns: [[{ line: { type: "control_response", response: { response: { cancelled: 5 } } } }, { hang: true }]] });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "report", words: shutWords("report", CHAT_WORDS.shut) });
    await until(() => !w.alive(), "the program to end");
    h.send({ do: "list" });
    await h.next("chats");
  });

  for (const thrown of ["uncaughtException", "unhandledRejection"]) {
    it(`ends Claude Code and says fault on an ${thrown}, its message kept nowhere`, async (t) => {
      const w = mac(t, { turns: [[{ hang: true }]] });
      w.passed();
      const faults = new EventEmitter();
      w.deps.faults = faults;
      const h = w.host();
      await h.ready;
      const { id } = await h.open();
      h.say(id);
      await h.next("turn");
      faults.emit(thrown, new Error("ZZSECRETZZ"));
      assert.equal(await h.exit, 0);
      assert.deepEqual(h.events.at(-1), { chat: 1, event: "ended", code: "fault", words: shutWords("fault", CHAT_WORDS.shut) });
      assert.notEqual(failedIn(w.home), null, "a fault is noted");
      assert.equal(w.alive(), false);
      assert.deepEqual(w.folders(), []);
      const log = readFileSync(chatLogFile(w.home), "utf8");
      assert.ok(log.includes(" fault\n"));
      assert.equal(log.includes("ZZSECRETZZ"), false);
      assert.equal(faults.listenerCount(thrown), 0);
    });
  }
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

  /** A host with a chat open that was marked, in its first reply, as shown a session's words; `w.later()` puts the clock two days
      on. */
  const marked = async (t, plan, limits = {}) => {
    let now = Date.now();
    const w = mac(t, plan);
    w.passed();
    w.deps.now = () => now;
    w.later = () => (now += 86400000 * 2);
    w.deps.limits = { ...SHORT, ...limits };
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await h.next("turn");
    markChat({ home: w.home, env: { CLAUDE_CODE_SESSION_ID: id }, table: new Map(), pid: 1 });
    return { w, h, id, transcript: transcriptOf(w.home, id, { env: { HOME: w.home } }) };
  };

  it("closes and deletes a chat that was shown a session's words once its day is past, though it is open, saying why", async (t) => {
    const { w, h, id, transcript } = await marked(t, { turns: [[{ wait: 800 }]] }, { sweep: 100 });
    await h.next("turn-end");
    // Marked at the reply's end, or by a sweep before it.
    await until(() => h.events.some((e) => e.event === "chats" && e.chats.some((c) => c.id === id && c.held)), "the mark");
    await new Promise((done) => setTimeout(done, 300));
    assert.equal(existsSync(transcript), true, "not on its own day");
    w.later();
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "day-over", words: CHAT_WORDS.dayOver });
    assert.deepEqual(await h.next("deleted"), { chat: 1, event: "deleted", id });
    assert.deepEqual((await h.next("chats")).chats, []);
    assert.equal(existsSync(transcript), false);
    assert.equal(w.alive(), false);
    assert.deepEqual(w.folders(), []);
    assert.equal(existsSync(chatRunFile(w.home)), false);
  });

  it("lets a reply under way end before it closes a chat whose day is past", async (t) => {
    const { w, h, id, transcript } = await marked(t, { turns: [[{ wait: 1500 }, { say: ["done"] }]] }, { sweep: 100 });
    w.later();
    await new Promise((done) => setTimeout(done, 500));
    assert.equal(existsSync(transcript), true);
    assert.equal(w.alive(), true);
    assert.equal((await h.next("turn-end")).code, "done");
    assert.equal((await h.next("shut")).code, "day-over");
    assert.equal((await h.next("deleted")).id, id);
  });

  it("takes no more words for, and does not open, a chat whose day is past", async (t) => {
    const { w, h, id } = await marked(t, { turns: [[{ wait: 500 }]] });
    await h.next("turn-end");
    w.later();
    h.say(id, "another");
    const said = await h.next("wrong");
    assert.deepEqual([said.do, said.code, said.words], ["say", "day-over", CHAT_WORDS.dayOver]);
    const opened = await h.open({ id });
    assert.deepEqual([opened.event, opened.code, opened.words], ["wrong", "day-over", CHAT_WORDS.dayOver]);
    assert.equal(w.messages().length, 1);
  });

  it("says the shut before the deletion for a held chat it sweeps that is not open, then the list once", async (t) => {
    const { w, h, id, transcript } = await marked(t, { turns: [[{ wait: 500 }]] }, { sweep: 100 });
    await h.next("turn-end");
    assert.equal((await h.open()).event, "opened");
    const from = h.events.length;
    w.later();
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "day-over", words: CHAT_WORDS.dayOver });
    assert.deepEqual(await h.next("deleted"), { chat: 1, event: "deleted", id });
    assert.deepEqual((await h.next("chats")).chats, []);
    assert.deepEqual(h.events.slice(from).map((e) => e.event), ["shut", "deleted", "chats"]);
    assert.equal(existsSync(transcript), false);
  });

  it("says them after `ready` for what its first sweep deletes, and no shut for a chat that held nothing", async (t) => {
    const w = mac(t);
    w.passed();
    const day = 86400000;
    const [held, stale] = [randomUUID(), randomUUID()];
    for (const [id, at] of [[held, Date.now() - 2 * day], [stale, Date.now() - 31 * day]]) {
      noteChatSaid(w.home, { id, video: null, build: BUILD, now: at });
      const file = transcriptOf(w.home, id, { env: { HOME: w.home } });
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify({ type: "user", sessionId: id, promptSource: "sdk", message: { role: "user", content: "Made-up words." } })}\n`);
    }
    markHeld(w.home, held, Date.now() - 2 * day);
    const h = w.host();
    assert.deepEqual((await h.ready).chats, []);
    await h.next("chats");
    assert.deepEqual(h.events.map((e) => [e.event, e.id ?? null]).slice(0, 5), [["ready", null], ["shut", held], ["deleted", held], ["deleted", stale], ["chats", null]]);
  });

  it("gives no words of a chat whose day is past to a read", async (t) => {
    const { w, h, id } = await marked(t, { turns: [[{ wait: 500 }, { say: ["SESSION WORDS"] }]] });
    await h.next("turn-end");
    await h.open();
    w.later();
    h.send({ do: "read", id });
    const said = await h.next("wrong");
    assert.deepEqual([said.do, said.id, said.code, said.words], ["read", id, "day-over", CHAT_WORDS.dayOver]);
    assert.equal(h.events.some((e) => e.event === "history"), false);
  });

  it("names the message a refused say was of", async (t) => {
    const w = mac(t);
    w.passed();
    const h = w.host();
    await h.ready;
    const elsewhere = randomUUID();
    const message = h.say(elsewhere);
    const said = await h.next("wrong");
    assert.deepEqual([said.do, said.code, said.message], ["say", "not-open", message]);
    const { id } = await h.open();
    const long = h.say(id, "x".repeat(100001));
    assert.deepEqual([(await h.next("wrong")).message, long.length > 0], [long, true]);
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

  it("closes a chat whose program never begins her words once she presses Stop, and another opens", async (t) => {
    const w = mac(t, { silent: true });
    w.passed();
    w.deps.limits = { ...SHORT, stop: 500 };
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    await until(() => w.messages().length === 1, "her words to arrive");
    h.send({ do: "stop", id });
    assert.deepEqual(await h.next("shut"), { chat: 1, event: "shut", id, code: "ended", words: CHAT_WORDS.ended });
    w.plans({});
    assert.equal((await h.open()).event, "opened");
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
    assert.equal(existsSync(moveFile(w.home)), false, "another copy's chat is no failure");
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

  for (const [whose, unread] of [["Claude Code's", (pid) => pid !== process.pid], ["its own", (pid) => pid === process.pid]]) {
    it(`opens no chat when ${whose} start time can't be read, and leaves no record that would lock the chat`, async (t) => {
      const w = mac(t);
      w.passed();
      let h = w.host({ deps: { startOf: (pid) => (unread(pid) ? null : startOf(pid)) } });
      await h.ready;
      const answered = await h.open();
      assert.deepEqual([answered.event, answered.code, answered.words], ["shut", "record", shutWords("record", CHAT_WORDS.shut)]);
      await until(() => !w.alive(), "the program to end");
      assert.equal(existsSync(chatRunFile(w.home)), false);
      assert.deepEqual(w.folders(), []);
      await h.end();
      h = w.host();
      assert.equal((await h.ready).event, "ready");
    });
  }

  it("removes only a run folder of its own kind: in Claude Code's temp folder, under a name of its own", async (t) => {
    const w = mac(t);
    const shared = join(w.tmp, `claude-${process.getuid()}`);
    mkdirSync(shared, { mode: 0o700 });
    mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
    // Right by name and wrong by place, then right by place and wrong by name.
    for (const keep of [join(w.home, "cAAAAAA"), join(w.tmp, "cBBBBBB"), join(shared, "keep"), join(shared, "cCCCCCCC"), join(shared, "xDDDDDD")]) {
      mkdirSync(keep);
      writeFileSync(chatRunFile(w.home), JSON.stringify({ version: 1, host: { pid: 1, start: "x" }, claude: { pid: 999999, start: "x" }, chat: randomUUID(), folder: keep, answering: false }));
      const h = w.host();
      await h.ready;
      assert.equal(existsSync(keep), true, keep);
      assert.equal(existsSync(chatRunFile(w.home)), false);
      await h.end();
    }
  });

  it("says it ended on a fault, and keeps the record and the folder, when a program an earlier host left can't be ended", async (t) => {
    const w = mac(t);
    const folder = join(w.tmp, `claude-${process.getuid()}`, "cAAAAAA");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
    t.after(() => child.kill("SIGKILL"));
    mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
    const record = JSON.stringify({ version: 1, host: { pid: 1, start: "x" }, claude: { pid: child.pid, start: `start-${child.pid}` }, chat: randomUUID(), folder, answering: true });
    writeFileSync(chatRunFile(w.home), record);
    const signals = [];
    // Signals that do nothing, as to a process that will not go.
    const h = w.host({ raw: true, deps: { kill: (pid, signal) => signals.push(signal), limits: { ...SHORT, endInt: 100, endTerm: 100, endKill: 100, other: 800 } } });
    // The first line is looked at, so that a host that went on to be ready fails here rather than being waited for.
    await until(() => h.events.length, "a line");
    assert.deepEqual(h.events[0], { chat: 1, event: "ended", code: "fault", words: shutWords("fault", CHAT_WORDS.shut) });
    assert.equal(await h.exit, 0);
    assert.notEqual(failedIn(w.home), null, "a fault is noted");
    assert.equal(h.events.length, 1);
    assert.deepEqual(signals, ["SIGINT", "SIGTERM", "SIGKILL"]);
    assert.equal(readFileSync(chatRunFile(w.home), "utf8"), record);
    assert.equal(existsSync(folder), true);
  });

  for (const [what, spoil] of [["run record", (w) => writeFileSync(chatRunFile(w.home), "no")], ["chats file", (w) => writeFileSync(chatsFile(w.home), "no")]]) {
    it(`says it ended on a fault when the ${what} can't be read, and leaves it`, async (t) => {
      const w = mac(t);
      mkdirSync(dirname(chatRunFile(w.home)), { recursive: true });
      spoil(w);
      const h = w.host({ raw: true });
      assert.equal(await h.exit, 0);
      assert.deepEqual(h.events, [{ chat: 1, event: "ended", code: "fault", words: shutWords("fault", CHAT_WORDS.shut) }]);
      assert.notEqual(failedIn(w.home), null, "a fault is noted, whatever file is damaged");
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

  it("says only lines of the list's chat section, each one Jason has approved", () => {
    assert.deepEqual([...APPROVAL.chat].sort(), [...Object.values(CHAT_WORDS), CHAT_ANSWERING].sort());
    for (const line of APPROVAL.chat) assert.equal(APPROVAL.pending.includes(line), false, line);
  });
});

// The host keeps the day the two weeks of the move count from, and her folder's skill while it runs (chat-move.js; plan part 3 Task 3).
describe("the page beside the chat", () => {
  const NOW_AT = 1767000000000;
  /** A page staged in her folder as Studio stages one. */
  const staged = (w, slug = "guide", title = "Your Studio guide") => {
    const from = join(w.home, `from-${slug}`);
    mkdirSync(from, { recursive: true });
    writeFileSync(join(from, "index.html"), "<!doctype html><p>Made up.</p>");
    writeFileSync(join(from, "files.json"), "[]");
    return stagePage(w.home, join(w.home, "BRIMM Video Studio"), { from, slug, kind: "guide", title });
  };
  const pages = (h) => h.events.filter((e) => e.event === "page");
  /** Long enough for several looks. */
  const looked = () => new Promise((done) => setTimeout(done, 200));
  const logged = (w) => readFileSync(chatLogFile(w.home), "utf8").split("\n").map((line) => line.split(" ").slice(1).join(" ")).filter((line) => line.startsWith("page"));
  const opened = async (t) => {
    const w = mac(t);
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    return { w, h, id };
  };

  it("gives the window the page its chat asked for, once, with where it is staged", async (t) => {
    const { w, h, id } = await opened(t);
    const { stage } = staged(w);
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT }), true);
    assert.deepEqual(await h.next("page"), { chat: 1, event: "page", id, at: NOW_AT, kind: "guide", title: "Your Studio guide", folder: stage, file: join(stage, "index.html") });
    assert.equal(stage, realpathSync.native(stage), "the folder by its real path");
    await looked();
    assert.equal(pages(h).length, 1, "the same asking is not shown again");
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT + 1 }), true);
    await h.next("page");
    assert.deepEqual(logged(w), [`page chat=${id}`, `page chat=${id}`]);
    assert.equal(readFileSync(chatLogFile(w.home), "utf8").includes("Studio guide"), false);
    assert.equal(await h.end(), 0);
  });

  it("gives the window a page staged before the Mac restarted, when its disk has another device number", async (t) => {
    // macOS gives a volume its device number when it mounts it: the registry's number for each file is then another than the file
    // reports, and nothing of the page has changed (tests/restarted.js).
    const { w, h, id } = await opened(t);
    const { stage } = staged(w);
    afterRestart(w.home);
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT }), true);
    await until(() => logged(w).length, "the page's line");
    assert.deepEqual(logged(w), [`page chat=${id}`]);
    assert.equal((await h.next("page")).folder, stage);
    assert.equal(readAnswer(w.home), null, "the command is not told that it is not shown");
    assert.equal(await h.end(), 0);
  });

  it("shows nothing for another chat, garbage, or a page changed since it was staged", async (t) => {
    const { w, h, id } = await opened(t);
    const { stage } = staged(w);
    assert.equal(showPage(w.home, { chat: randomUUID(), page: "guide", now: NOW_AT }), true);
    await looked();
    writeFileSync(pageFile(w.home), "garbage");
    await looked();
    assert.deepEqual([pages(h), logged(w)], [[], []]);
    writeFileSync(join(stage, "index.html"), "<!doctype html><p>Changed.</p>");
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT + 1 }), true);
    await until(() => logged(w).length, "the refusal's line");
    assert.equal(showPage(w.home, { chat: id, page: "style", now: NOW_AT + 2 }), true);
    await until(() => logged(w).length === 2, "the second refusal's line");
    await looked();
    assert.deepEqual([pages(h), logged(w)], [[], [`page-refused chat=${id}`, `page-refused chat=${id}`]]);
    assert.deepEqual(readAnswer(w.home), { at: NOW_AT + 2, chat: id, shown: false }, "the command hears at once that it is not shown");
    assert.equal(await h.end(), 0);
  });

  it("writes the window's word for the page it last gave, and for no other", async (t) => {
    const { w, h, id } = await opened(t);
    staged(w);
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT }), true);
    await h.next("page");
    h.send({ do: "page-shown", id, at: NOW_AT - 1, shown: true });
    h.send({ do: "page-shown", id: randomUUID(), at: NOW_AT, shown: true });
    for (const bad of [{ at: String(NOW_AT), shown: true }, { at: NOW_AT, shown: "yes" }, { shown: true }]) h.send({ do: "page-shown", id, ...bad });
    for (let n = 0; n < 3; n++) assert.deepEqual(await h.next("wrong"), { chat: 1, event: "wrong", do: "page-shown", id, code: "request", words: "" });
    assert.equal(readAnswer(w.home), null);
    h.send({ do: "page-shown", id, at: NOW_AT, shown: true });
    await until(() => readAnswer(w.home), "the answer");
    assert.deepEqual(readAnswer(w.home), { at: NOW_AT, chat: id, shown: true });
    h.send({ do: "page-shown", id, at: NOW_AT, shown: false });
    await until(() => readAnswer(w.home)?.shown === false, "the later answer");
    assert.deepEqual(logged(w), [`page chat=${id}`, `page-shown chat=${id}`, `page-failed chat=${id}`]);
    assert.equal(await h.end(), 0);
  });

  it("does not show one asked for before the chat was opened", async (t) => {
    const { w, h, id } = await opened(t);
    h.say(id);
    await h.next("turn-end");
    assert.equal(await h.end(), 0);
    staged(w);
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT }), true);
    const again = w.host();
    await again.ready;
    assert.equal((await again.open({ id })).event, "opened");
    await looked();
    assert.deepEqual(pages(again), []);
    assert.equal(showPage(w.home, { chat: id, page: "guide", now: NOW_AT + 1 }), true);
    await again.next("page");
    assert.equal(await again.end(), 0);
  });
});

describe("the move: the date, the failure and her folder's skill", () => {
  const DAY = 86400000;
  const INSTALLED = { mode: "installed", version: "1.8.0", build: 180, commit: COMMIT, short: "aaaaaaa", feed: "", channel: "stable", support: "", broken: false };
  const NODE = process.execPath;
  const SKILL = [".claude", "skills", "brimm-edit", "SKILL.md"];
  const OTHERS = ["CLAUDE.md", ".claude/settings.json", ".claude/skills/brimm-edit/script.md", ".claude/skills/brimm-edit/prompts.md"];
  const short = readFileSync(new URL("../studio/SKILL-moved.md", import.meta.url), "utf8");

  /** A made-up Mac with her folder written and a clock of the test's, on an installed app that shows her chat unless `more` says so. */
  function moving(t, plan = {}, more = {}) {
    const w = mac(t, plan);
    writeSettings(w.home, { machine: "Made-up", root: join(w.home, "BRIMM Video"), checkout: "/c" });
    writeStudio(w.home, { checkout: "/c", node: NODE });
    w.folder = join(w.home, "BRIMM Video Studio");
    w.skill = () => readFileSync(join(w.folder, ...SKILL), "utf8");
    w.today = w.skill();
    w.others = () => OTHERS.map((name) => readFileSync(join(w.folder, name), "utf8"));
    w.clock = new Date(2026, 11, 28, 15, 0).getTime();
    w.pass = (days) => (w.clock += days * DAY);
    w.deps = { now: () => w.clock, build: INSTALLED, chatShipped: true, limits: { ...SHORT, selfTest: 30000, other: 800, sweep: 100 }, ...more };
    return w;
  }
  const began = (home) => JSON.parse(readFileSync(moveFile(home), "utf8")).began;
  /** A turn that ends as `result` says. */
  const ending = (result) => [{ result: { is_error: true, terminal_reason: "api_error", ...result } }];

  /** The old chat's `episodes`, as her folder's Claude runs it. */
  async function oldEpisodes(w) {
    const said = [];
    await editMain(["episodes"], { home: w.home, build: INSTALLED, chatShipped: true, now: () => w.clock, env: { CLAUDECODE: "1" }, cwd: w.folder, say: (line) => said.push(line) });
    return said;
  }

  it("writes the date at the first reply that ends well, once, and at no other end", async (t) => {
    const w = moving(t, { turns: [
      ending({ api_error: "connection_failed" }),
      [{ line: { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1798488000 } } }, { result: { is_error: true, terminal_reason: "api_error", api_error_status: 429 } }],
      ending({}),
      [{ wait: 20000 }],
      [{ say: ["done"] }],
      [{ say: ["done"] }]
    ] });
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    for (const code of ["offline", "limit", "failed", "stopped", "done", "done"]) {
      h.say(id);
      if (code === "stopped") {
        await h.next("turn");
        h.send({ do: "stop", id });
      }
      assert.equal((await h.next("turn-end")).code, code);
      // A reply that could not be finished is kept as that alone: no date, and no failure.
      const kept = existsSync(moveFile(w.home)) ? JSON.parse(readFileSync(moveFile(w.home), "utf8")) : { began: null, failed: null };
      assert.deepEqual([kept.began !== null, kept.failed], [code === "done", null], code);
      if (code === "done") break;
    }
    const held = readFileSync(moveFile(w.home), "utf8");
    assert.equal(began(w.home), new Date(w.clock).toISOString());
    w.pass(3);
    h.say(id);
    assert.equal((await h.next("turn-end")).code, "done");
    assert.equal(readFileSync(moveFile(w.home), "utf8"), held);
    assert.equal(w.skill(), w.today);
  });

  it("counts two replies in a row that could not be finished as a failure, and says the way back from the second", async (t) => {
    const failed = ending({});
    const limited = [{ line: { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1798488000 } } }, { result: { is_error: true, terminal_reason: "api_error", api_error_status: 429 } }];
    const w = moving(t, { turns: [failed, [{ say: ["done"] }], failed, ending({ api_error: "connection_failed" }), limited, [{ wait: 20000 }], failed, failed] });
    noteGoodChat(w.home, w.clock);
    w.pass(20);
    w.passed();
    const h = w.host();
    await h.ready;
    assert.equal(w.skill(), short);
    const { id } = await h.open();
    const turn = async (code) => {
      h.say(id);
      if (code === "stopped") {
        await h.next("turn");
        h.send({ do: "stop", id });
      }
      const end = await h.next("turn-end");
      assert.equal(end.code, code);
      return end.words;
    };
    const both = `${CHAT_WORDS.failed} ${MOVE_WORDS.wayBack}`;
    assert.equal(await turn("failed"), CHAT_WORDS.failed, "one alone is as before");
    assert.equal(failedIn(w.home), null);
    await turn("done");
    assert.equal(await turn("failed"), CHAT_WORDS.failed, "a good reply between");
    assert.equal(failedIn(w.home), null);
    // No internet, her plan's limit and her Stop neither count nor break the row.
    await turn("offline");
    await turn("limit");
    await turn("stopped");
    assert.equal(failedIn(w.home), null);
    assert.equal(w.skill(), short);
    assert.equal(await turn("failed"), both, "the second in a row");
    assert.notEqual(failedIn(w.home), null);
    assert.equal(w.skill(), w.today, "the old chat's skill is today's again before the words are said");
    assert.equal(await turn("failed"), both, "and each after it");
  });

  it("counts the two failed replies across a restart of the chat", async (t) => {
    const w = moving(t, { turns: [ending({}), ending({})] });
    w.passed();
    let h = w.host();
    await h.ready;
    const first = await h.open();
    h.say(first.id);
    assert.equal((await h.next("turn-end")).words, CHAT_WORDS.failed);
    await h.end();
    h = w.host();
    await h.ready;
    const again = await h.open();
    h.say(again.id);
    assert.equal((await h.next("turn-end")).words, `${CHAT_WORDS.failed} ${MOVE_WORDS.wayBack}`);
    assert.notEqual(failedIn(w.home), null);
  });

  for (const [what, spoil] of [["chats file", (w) => writeFileSync(chatsFile(w.home), "no")], ["run record", (w) => writeFileSync(chatRunFile(w.home), '{"version":2}')]]) {
    it(`puts today's skill back before it says the chat ended, when the ${what} can't be read`, async (t) => {
      const w = moving(t);
      noteGoodChat(w.home, w.clock);
      w.pass(20);
      writeHerSkill(w.home, { checkout: "/c", moved: true });
      assert.equal(w.skill(), short);
      spoil(w);
      const h = w.host({ raw: true });
      await until(() => h.events.length, "a line");
      assert.equal(w.skill(), w.today);
      assert.deepEqual(h.events[0], { chat: 1, event: "ended", code: "fault", words: `${CHAT_WORDS.shut} ${MOVE_WORDS.wayBack}` });
      assert.equal(await h.exit, 0);
      assert.ok(!(await oldEpisodes(w)).includes(MOVE_WORDS.moved));
    });
  }

  it("notes a failure the app saw and puts today's skill back, saying nothing, when it is run for that", async (t) => {
    const w = moving(t);
    noteGoodChat(w.home, w.clock);
    w.pass(20);
    writeHerSkill(w.home, { checkout: "/c", moved: true });
    const h = w.host({ argv: ["--failed"], raw: true });
    assert.equal(await h.exit, 0);
    assert.equal(h.out, "");
    assert.notEqual(failedIn(w.home), null);
    assert.equal(w.skill(), w.today);
    assert.equal(w.log().starts.length, 0);
    assert.equal(existsSync(join(dirname(settingsFile(w.home)), "chat.lock")), false);
    assert.equal(await w.host({ argv: ["--failed"], env: { CLAUDECODE: "1" }, raw: true }).exit, 2, "never from inside a chat");
  });

  it("says the way back after a reply that finds Claude signed out, and notes the failure", async (t) => {
    const w = moving(t, { turns: [ending({ api_error_status: 401 })] });
    noteGoodChat(w.home, w.clock);
    w.passed();
    const h = w.host();
    await h.ready;
    const { id } = await h.open();
    h.say(id);
    const end = await h.next("turn-end");
    assert.deepEqual([end.code, end.words], ["signed-out", `${CHAT_WORDS.signedOut} ${MOVE_WORDS.wayBack}`]);
    assert.notEqual(failedIn(w.home), null);
  });

  it("writes the short skill at the sweep after the two weeks end, and nothing else of her folder", async (t) => {
    const w = moving(t);
    noteGoodChat(w.home, w.clock);
    const h = w.host();
    await h.ready;
    const others = w.others();
    assert.equal(w.skill(), w.today);
    w.pass(14);
    await until(() => w.skill() === short, "the short skill");
    assert.deepEqual(w.others(), others);
  });

  it("opens the old chat again while the app chat fails, and ends it again at the next good reply", async (t) => {
    const w = moving(t);
    noteGoodChat(w.home, w.clock);
    w.pass(20);
    w.plans({ asks: true, guard: "lets-through" });
    const h = w.host();
    await h.ready;
    assert.equal(w.skill(), short);
    assert.deepEqual(await oldEpisodes(w), [MOVE_WORDS.moved]);
    const answered = await h.open();
    assert.deepEqual([answered.code, answered.words], ["self-test", `${CHAT_WORDS.newVersion} ${MOVE_WORDS.wayBack}`]);
    assert.equal(w.skill(), w.today);
    assert.ok(!(await oldEpisodes(w)).includes(MOVE_WORDS.moved));

    // Claude Code updates itself to a version that passes.
    w.plans({ version: "2.1.355" });
    utimesSync(w.claude, new Date(1000), new Date(1000));
    w.passed("2.1.355");
    const again = await h.open();
    assert.equal(again.event, "opened");
    h.say(again.id);
    assert.equal((await h.next("turn-end")).code, "done");
    assert.equal(failedIn(w.home), null);
    assert.equal(w.skill(), short);
    assert.deepEqual(await oldEpisodes(w), [MOVE_WORDS.moved]);
  });

  it("writes the short skill as it starts, when the app was closed as the two weeks ended, the old chat refused all the same", async (t) => {
    const w = moving(t);
    noteGoodChat(w.home, w.clock);
    w.pass(15);
    assert.equal(w.skill(), w.today);
    assert.deepEqual(await oldEpisodes(w), [MOVE_WORDS.moved]);
    const h = w.host();
    await h.ready;
    assert.equal(w.skill(), short);
  });

  for (const [name, more] of [["a git checkout", { build: { mode: "dev" } }], ["an app that does not show her chat", { chatShipped: false }]]) {
    it(`never writes her folder's skill on ${name}`, async (t) => {
      const w = moving(t, {}, more);
      noteGoodChat(w.home, w.clock);
      w.pass(30);
      writeFileSync(join(w.folder, ...SKILL), "made-up\n");
      const h = w.host();
      await h.ready;
      await new Promise((done) => setTimeout(done, 300));
      assert.equal(w.skill(), "made-up\n");
    });
  }

  it("leaves her folder while an update is under way, and only logs a write that fails", async (t) => {
    const w = moving(t);
    noteGoodChat(w.home, w.clock);
    const h = w.host();
    await h.ready;
    markUpdating({ home: w.home, now: w.clock + 14 * DAY });
    w.pass(14);
    await new Promise((done) => setTimeout(done, 400));
    assert.equal(w.skill(), w.today);
    // A folder where the skill goes cannot be written over.
    rmSync(join(w.folder, ...SKILL));
    mkdirSync(join(w.folder, ...SKILL));
    rmSync(updatingFile(w.home), { force: true });
    await until(() => readFileSync(chatLogFile(w.home), "utf8").includes(" old-kept"), "the log line");
    h.send({ do: "list" });
    await h.next("chats");
  });
});

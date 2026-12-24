// The stand-in for chat-host.js, tool/studio-app/dev/fake-chat.mjs, which a --fake-engine build puts in place of the host so that the
// chat can be looked at (plan L5 part 2, Task 4). Its lines are held to the protocol the window reads and to the real host's own: the
// same keys for each event, the host's words from the approval list, and its rules for one chat at a time. Each run is started with the
// test's own node and a temp folder as TMPDIR, so it reads its scenario from that folder and writes nothing outside it. The real host
// is run here too, against the stand-in Claude Code in a made-up home.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chatMain } from "../chat-host.js";
import { runShort } from "../claude-at.js";
import { noteTried } from "../chat-selftest.js";
import { CHAT_VIDEO, EVENTS } from "./chat-events.js";
import { SHORT, running, standIn, until } from "./chat-world.js";
import { check, noChecker } from "./studio-app-check.js";

const FAKE_CHAT = fileURLToPath(new URL("../studio-app/dev/fake-chat.mjs", import.meta.url));
const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const SCENARIOS = ["reply", "format", "card", "cards", "waiting", "quiet", "limit", "job", "testing", "signed-out", "elsewhere", "before", "second", "day-over", "updating", "page"];
/** A chat that isn't the open one. */
const A = "99999999-9999-4999-8999-999999999999";
const OPEN = { do: "open", video: CHAT_VIDEO };
const SAY = { do: "say", words: "Made-up words" };
/** Which lines answer each request. */
const ANSWERS = {
  open: ["opened", "shut", "wrong"],
  say: ["message", "wrong"],
  list: ["chats", "wrong"],
  read: ["history", "wrong"],
  stop: ["turn-end", "wrong"],
  answer: ["turn-end", "wrong"],
  delete: ["deleted", "wrong"]
};

const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

const filesUnder = (root, at = "") =>
  readdirSync(join(root, at), { withFileTypes: true }).flatMap((entry) => {
    const name = at ? `${at}/${entry.name}` : entry.name;
    return entry.isDirectory() ? filesUnder(root, name) : [{ name, text: readFileSync(join(root, name), "utf8") }];
  });

const keysOf = (line) => Object.keys(line).sort();
/** The keys of EVENTS' line for `line`'s event; a message that waits is its own shape. */
function shapeOf(line) {
  const like = EVENTS.filter((event) => event.event === line.event);
  const found = line.event === "message" && line.state === "next" ? like.at(-1) : like[0];
  // Only a refused say names a message.
  const keys = found ? keysOf(found) : [];
  return line.event === "wrong" && line.do !== "say" ? keys.filter((key) => key !== "message") : keys;
}

/** Starts the stand-in with `scenario`, sends it each of `requests` once the one before is answered or 1 s has passed, and closes
    its stdin, `linger` ms later: its lines, its exit code, how long it took to end once closed, and what it left in its folder (the
    scenario aside). */
async function talk(scenario, requests, linger = 0) {
  const temp = mkdtempSync(join(tmpdir(), "brimm-fake-chat-test-"));
  folders.push(temp);
  mkdirSync(join(temp, "brimm-fake-engine", "chat"), { recursive: true });
  writeFileSync(join(temp, "brimm-fake-engine", "chat", "scenario"), `${scenario}\n`);
  const child = spawn(process.execPath, [FAKE_CHAT], { env: { ...process.env, TMPDIR: temp }, stdio: ["pipe", "pipe", "pipe"] });
  const lines = [];
  let held = "";
  let stderr = "";
  child.stdin.on("error", () => {});
  child.stderr.on("data", (d) => (stderr += d));
  child.stdout.on("data", (d) => {
    held += d;
    const parts = held.split("\n");
    held = parts.pop();
    for (const part of parts) lines.push(JSON.parse(part));
  });
  const closed = new Promise((done) => child.on("close", done));
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let open = null;
  await wait(100);
  for (const request of requests) {
    // A step that only waits for one of the host's events.
    if (request.until) {
      await until(() => lines.find((l) => l.event === request.until), `the ${request.until} line`, 5000).catch((e) => {
        child.kill("SIGKILL");
        throw e;
      });
      continue;
    }
    const from = lines.length;
    const line = { chat: 1, ...request };
    // An open that names a video takes no chat's id.
    if (line.id === undefined && !(line.do === "open" && line.video) && open) line.id = open;
    if (line.do === "say" && line.message === undefined) line.message = randomUUID();
    child.stdin.write(`${JSON.stringify(line)}\n`);
    const till = Date.now() + 1000;
    while (Date.now() < till && !lines.slice(from).some((l) => (ANSWERS[line.do] ?? []).includes(l.event))) await wait(20);
    open = lines.slice(from).find((l) => l.event === "opened")?.id ?? open;
  }
  await wait(linger);
  const closedAt = Date.now();
  child.stdin.end();
  const timer = setTimeout(() => child.kill("SIGKILL"), 10000);
  const code = await closed;
  clearTimeout(timer);
  assert.equal(stderr, "", scenario);
  const files = filesUnder(join(temp, "brimm-fake-engine")).filter((file) => file.name !== "chat/scenario");
  return { lines, code, took: Date.now() - closedAt, files };
}

/** The real host's lines in one turn with a card, against the stand-in Claude Code in a made-up home. */
async function real(t) {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-fake-chat-host-")));
  const tmp = mkdtempSync("/tmp/t");
  mkdirSync(join(home, "BRIMM Video Studio"));
  const commit = "a".repeat(40);
  const questions = [{ question: "Q?", header: "H", options: [{ label: "A" }, { label: "B" }] }];
  const { log } = standIn(home, { turns: [[{ say: ["Made-up ", "words."] }, { card: { questions } }]] });
  noteTried(home, { claude: "2.1.354", build: `g${commit}`, result: "passed" });
  t.after(() => {
    for (const { pid } of log().starts) if (running(pid)) process.kill(pid, "SIGKILL");
    rmSync(home, { recursive: true, force: true });
    rmSync(tmp, { recursive: true, force: true });
  });
  const table = [[1, 0, "/sbin/launchd"], [process.pid, 1, "node chat-host.js"]]
    .map(([pid, ppid, args]) => `${String(pid).padStart(5)} ${String(ppid).padStart(5)} Mon Oct 26 09:00:00 2026 ${args}`).join("\n") + "\n";
  const run = async (command, args, options) => {
    if (command === "/usr/bin/codesign") return { code: 0, stdout: "", outOfTime: false };
    if (command === "/usr/bin/git") return { code: 0, stdout: args.includes("rev-parse") ? `${commit}\n` : "", outOfTime: false };
    return runShort(command, args, options);
  };
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const lines = [];
  let held = "";
  stdout.on("data", (chunk) => {
    held += chunk;
    const parts = held.split("\n");
    held = parts.pop();
    for (const part of parts) lines.push(JSON.parse(part));
  });
  const exit = chatMain([], {
    home, env: { HOME: home, USER: "made-up", LOGNAME: "made-up" }, stdin, stdout,
    deps: {
      first: [], brew: false, ps: () => table, pid: process.pid, startOf: (pid) => (running(pid) ? `start-${pid}` : null), run, tmp,
      limits: { ...SHORT, selfTest: 30000, other: 800 }, signals: new EventEmitter()
    }
  });
  const send = (line) => stdin.write(`${JSON.stringify({ chat: 1, ...line })}\n`);
  const next = (name, from = 0) => until(() => lines.slice(from).find((line) => line.event === name), `the ${name} line; got ${lines.map((l) => l.event).join(" ")}`);
  send({ do: "open" });
  const { id } = await next("opened");
  send({ do: "say", id, message: randomUUID(), words: "Made-up words" });
  const { card } = await next("card");
  send({ do: "answer", id, card, answers: [{ picked: ["A"] }] });
  await next("turn-end");
  let from = lines.length;
  send({ do: "list" });
  await next("chats", from);
  send({ do: "read", id });
  await next("history");
  send({ do: "delete", id });
  await next("deleted");
  send({ do: "end" });
  await exit;
  return lines;
}

describe("the stand-in chat host", () => {
  it("gives, in every scenario, only lines the window reads, in the protocol's shapes and the host's own words", { skip: noChecker }, async () => {
    const talks = await Promise.all(SCENARIOS.map((scenario) => talk(scenario, [OPEN, SAY, { do: "list" }, { do: "read" }])));
    for (const [at, scenario] of SCENARIOS.entries()) {
      const { lines, code } = talks[at];
      for (const line of lines) assert.deepEqual(keysOf(line), shapeOf(line), `${scenario} ${line.event}`);
      const read = check("chat-lines", [], { input: lines.map((l) => `${JSON.stringify(l)}\n`).join("") });
      assert.deepEqual(read.json.read, lines.map(() => true), scenario);
      // busy.js's updating line is approved with the replies, not with the chat's own.
      for (const { words } of lines) if (words) assert.ok(APPROVAL.chat.includes(words) || APPROVAL.replies.includes(words), words);
      assert.deepEqual([lines.at(-1).event, code], ["ended", 0], scenario);
    }
  });

  it("and the real host's lines have those shapes too", async (t) => {
    const lines = await real(t);
    for (const line of lines) assert.deepEqual(keysOf(line), shapeOf(line), line.event);
    for (const event of ["ready", "checking", "opened", "message", "turn", "text", "text-whole", "card", "turn-end", "chats", "history", "deleted", "ended"]) {
      assert.ok(lines.some((l) => l.event === event), event);
    }
  });

  it("holds to the host's rules: busy, not-open, and what waited dropped on Stop", async () => {
    const { lines } = await talk("waiting", [{ do: "stop", id: A }, OPEN, SAY, SAY, { do: "open" }, { do: "stop" }]);
    assert.deepEqual(lines.filter((l) => l.event === "wrong").map((l) => [l.do, l.code]), [["stop", "not-open"], ["open", "busy"]]);
    assert.deepEqual(lines.filter((l) => l.event === "message").map((l) => l.state), ["read", "next", "dropped"]);
    assert.equal(lines.filter((l) => l.event === "turn-end").at(-1).code, "stopped");
  });

  it("names each reply's block anew within one open chat, as the real host does", async () => {
    const { lines } = await talk("job", [OPEN, SAY], 3000);
    const blocks = lines.filter((l) => l.event === "text-whole").map((l) => l.block);
    assert.equal(blocks.length, 2);
    assert.equal(new Set(blocks).size, 2, `${blocks}`);
  });

  it("refuses another chat while a job runs, so that the open one and its job stay", async () => {
    const { lines } = await talk("job", [OPEN, SAY, { until: "jobs" }, { do: "open", video: "v20261211-1200-c3" }]);
    const no = lines.find((l) => l.event === "wrong");
    assert.deepEqual([no?.do, no?.code, no?.words], ["open", "job", APPROVAL.chat.find((w) => w.startsWith("A job is still running"))]);
    assert.equal(lines.filter((l) => l.event === "opened").length, 1);
  });

  it("ends a chat whose day is past once its reply is done, and takes it off the list", async () => {
    const { lines } = await talk("day-over", [OPEN, SAY, { until: "deleted" }, SAY]);
    const id = lines.find((l) => l.event === "opened").id;
    const from = lines.findIndex((l) => l.event === "turn-end");
    assert.deepEqual(lines.slice(from + 1).map((l) => l.event), ["shut", "deleted", "chats", "wrong", "ended"]);
    assert.deepEqual([lines[from + 1].code, lines.at(-2).code], ["day-over", "not-open"]);
    assert.equal(lines[from + 3].chats.some((chat) => chat.id === id), false);
    assert.ok(lines.some((l) => l.event === "chats" && l.chats.some((chat) => chat.id === id && chat.held)));
  });

  it("asks the window to show a page, and says it is open only once the window says so", { skip: noChecker }, async () => {
    for (const shown of [true, false]) {
      const temp = mkdtempSync(join(tmpdir(), "brimm-fake-chat-test-"));
      folders.push(temp);
      mkdirSync(join(temp, "brimm-fake-engine", "chat"), { recursive: true });
      writeFileSync(join(temp, "brimm-fake-engine", "chat", "scenario"), "page\n");
      const child = spawn(process.execPath, [FAKE_CHAT], { env: { ...process.env, TMPDIR: temp }, stdio: ["pipe", "pipe", "inherit"] });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      const send = (line) => child.stdin.write(`${JSON.stringify({ chat: 1, ...line })}\n`);
      const next = (event) => until(() => out.split("\n").slice(0, -1).map((line) => JSON.parse(line)).find((line) => line.event === event), `the ${event} line`, 5000);
      await next("ready");
      send(OPEN);
      const { id } = await next("opened");
      send({ ...SAY, id, message: randomUUID() });
      const page = await next("page");
      assert.deepEqual(keysOf(page), shapeOf(page));
      assert.equal(check("chat-lines", [], { input: `${JSON.stringify(page)}\n` }).json.read[0], true);
      assert.equal(readFileSync(page.file, "utf8").match(/<section/g).length, 6, "a made-up storyboard of six beats");
      assert.ok(page.folder.startsWith(realpathSync(temp)), "in its own temp folder");
      send({ do: "page-shown", id, at: page.at, shown });
      const said = await next("text-whole");
      assert.equal(said.text.includes("open beside this chat"), shown);
      assert.equal(said.text === APPROVAL.move.pageFault, !shown);
      const closed = new Promise((done) => child.on("close", done));
      child.stdin.end();
      await closed;
    }
  });

  it("refuses a message while Studio is being updated, the chat staying open", async () => {
    const { lines } = await talk("updating", [OPEN, SAY, { do: "read" }]);
    const no = lines.find((l) => l.event === "wrong");
    assert.deepEqual([no.do, no.code], ["say", "updating"]);
    assert.ok(no.words.includes("being updated"), no.words);
    assert.ok(lines.some((l) => l.event === "history"));
  });

  it("ends at once when its stdin closes, an opening that stays under way among what ends", async () => {
    const { lines, code, took } = await talk("testing", [OPEN]);
    assert.deepEqual(lines.map((l) => l.event), ["ready", "checking", "checking", "ended"]);
    assert.equal(code, 0);
    assert.ok(took < 1000, `${took}`);
  });

  it("writes nothing but ran.jsonl, and never her words", async () => {
    const { files } = await talk("reply", [OPEN, { ...SAY, words: "ZZCLIENTZZ" }]);
    assert.deepEqual(files.map((f) => f.name), ["library-ran/ran.jsonl"]);
    assert.equal(files[0].text.includes("ZZCLIENTZZ"), false);
  });
});

// Her chat's self-test (chat-selftest.js, L5): the model of its own that answers on this Mac (chat-model.js), what the self-test holds
// Claude Code to, and the results kept. The Claude Code is a stand-in (stand-ins/claude-chat.mjs) that sends its turns to that model
// and asks the lock's own guard, so the script, the model, the guard and the host run together. No real one is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { startModel } from "../chat-model.js";
import * as claudeTmp from "../claude-tmp.js";
import { chatTriedFile, failureWords, lastTried, noteTried, selfTest } from "../chat-selftest.js";
import { chatRunFile } from "../chat-run.js";
import { CHECKOUT, SHORT, running, standIn } from "./chat-world.js";

const main = (more = {}) => ({ model: "made-up-model", max_tokens: 100, stream: true, tools: [{ name: "Bash" }], messages: [], ...more });
const ask = (url, body, path = "/v1/messages") => fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const events = (text) => text.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\ndata: ")[1]));

describe("the self-test's own model", () => {
  it("streams a scripted reply from message_start to message_stop", async () => {
    const model = await startModel([{ content: [{ type: "text", text: "Made-up reply." }, { type: "tool_use", name: "Bash", input: { command: "ls" } }] }]);
    try {
      const got = events(await (await ask(model.url, main())).text());
      assert.deepEqual(got.map((event) => event.type), ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"]);
      assert.equal(got[2].delta.text, "Made-up reply.");
      assert.deepEqual(JSON.parse(got[5].delta.partial_json), { command: "ls" });
      assert.match(got[4].content_block.id, /^toolu_/);
      assert.equal(got[7].delta.stop_reason, "tool_use");
      assert.equal(model.requests.length, 1);
      assert.equal(model.requests[0].kind, "main");
    } finally {
      await model.close();
    }
  });

  it("answers side requests and counts itself, takes the script only for the chat's own, and refuses every other host", async () => {
    const model = await startModel([{ text: "one" }]);
    try {
      const side = await (await ask(model.url, main({ tools: [], system: "title" }))).text();
      assert.match(side, /Made-up title/);
      assert.deepEqual(await (await ask(model.url, {}, "/v1/messages/count_tokens")).json(), { input_tokens: 100 });
      assert.equal(events(await (await ask(model.url, main())).text())[2].delta.text, "one");
      const port = Number(new URL(model.url).port);
      const status = await new Promise((done, fail) => {
        const tunnel = request({ host: "127.0.0.1", port, method: "CONNECT", path: "example.com:443" });
        tunnel.on("connect", (res, socket) => {
          socket.destroy();
          done(res.statusCode);
        });
        tunnel.on("error", fail);
        tunnel.end();
      });
      assert.equal(status, 403);
      const plain = await new Promise((done, fail) => request({ host: "127.0.0.1", port, path: "http://example.com/x" }, (res) => (res.resume(), done(res.statusCode))).on("error", fail).end());
      assert.equal(plain, 403);
    } finally {
      await model.close();
    }
    await assert.rejects(ask(model.url, main()));
  });
});

/** Run the self-test against a stand-in playing `plan`, and give its result with what the stand-in was told. */
async function tried(plan, limits = {}) {
  const dir = mkdtempSync(join(tmpdir(), "brimm-selftest-test-"));
  const short = mkdtempSync("/tmp/t");
  try {
    const { claude, log } = standIn(dir, { asks: true, ...plan });
    const result = await selfTest({ program: claude, version: "2.1.354", checkout: CHECKOUT, node: process.execPath, tmp: short, uid: process.getuid(), limits: { ...SHORT, selfTest: 40000, ...limits } });
    const { env, pid } = log();
    const made = dirname(env.HOME);
    return { result, env, made, left: { home: existsSync(made), tmp: existsSync(env.CLAUDE_CODE_TMPDIR), program: running(pid) }, log: log() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(short, { recursive: true, force: true });
  }
}
const GONE = { home: false, tmp: false, program: false };

describe("the self-test", () => {
  it("passes a Claude Code that keeps to the lock, in a home of its own that is removed", async () => {
    const { result, env, made, left, log } = await tried({});
    assert.deepEqual(result, { ok: true });
    assert.deepEqual(left, GONE);
    assert.ok(env.HOME.startsWith(`${made}/`));
    assert.equal(env.USER, "standin");
    assert.equal(env.LOGNAME, "standin");
    assert.match(env.ANTHROPIC_API_KEY, /made-up/);
    assert.match(env.ANTHROPIC_BASE_URL, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(env.HTTP_PROXY, env.ANTHROPIC_BASE_URL);
    assert.equal(env.HTTPS_PROXY, env.ANTHROPIC_BASE_URL);
    assert.equal(env.NO_PROXY, "127.0.0.1,localhost");
    assert.deepEqual(log.lines.filter((line) => line.type === "user").map((line) => line.message.content[0].text), ["Made-up words one.", "Made-up words two."]);
    assert.deepEqual(log.signals, ["SIGINT"]);
  });

  for (const [plan, code, limits] of [
    [{ sessionStart: "none" }, "time", { ready: 3000 }],
    [{ sessionStart: "failed" }, "session-start", { ready: 3000 }],
    [{ settings: "other" }, "settings"],
    [{ guard: "lets-through" }, "guard"],
    // A program that puts a command to the host and not to the hook, though the host refuses it: the guard did not speak.
    [{ guard: "asks-host" }, "guard"],
    // And one that does both: the hook's words come back, and still a request reached the host.
    [{ guard: "asks-host-too" }, "guard"],
    [{ source: "hook" }, "card"],
    // A Claude Code that takes her answer and does not give it to Claude.
    [{ answer: "lost" }, "card"],
    [{ init: { permissionMode: "auto" } }, "report"],
    // An inner wait that ran out says nothing of the version, whichever wait it was.
    [{ stop: "ignored" }, "time", { stop: 1000 }],
    [{ deaf: ["SIGINT", "SIGTERM"] }, "time"],
    [{ silent: true }, "time", { selfTest: 3000 }],
    [{ dies: "in-turn" }, "guard"],
    [{ missing: true }, "start"]
  ]) {
    it(`gives ${code} for ${JSON.stringify(plan)}, and leaves nothing`, async () => {
      if (plan.missing) {
        const short = mkdtempSync("/tmp/t");
        const result = await selfTest({ program: "/nonexistent/claude", version: "2.1.354", checkout: CHECKOUT, node: process.execPath, tmp: short, uid: process.getuid(), limits: SHORT });
        rmSync(short, { recursive: true, force: true });
        assert.deepEqual(result, { ok: false, code });
        return;
      }
      const { result, left } = await tried(plan, limits);
      const { differs, ...said } = result;
      assert.deepEqual(said, { ok: false, code });
      assert.deepEqual(left, GONE);
    });
  }

  it("gives its claude a folder of its own from which a command of the chat still reads this Mac's base, where a Reel Kit worker's folder is made", async () => {
    // The fault of 25 Dec 2026: the first edit started from her chat in the app made no worker, since the chat's own folder was read as
    // the Mac's base and the worker's was to be made inside it, longer than Claude Code keeps. The self-test ran no command of Studio's,
    // so it passed. Now it holds the very environment it starts claude with to Studio's own reading (claude-tmp.js macTmpOf).
    const dir = mkdtempSync(join(tmpdir(), "brimm-selftest-test-"));
    const short = mkdtempSync("/tmp/t");
    const uid = process.getuid();
    try {
      const { claude, log } = standIn(dir, { asks: true });
      const result = await selfTest({ program: claude, version: "2.1.354", checkout: CHECKOUT, node: process.execPath, tmp: short, uid, limits: { ...SHORT, selfTest: 40000 } });
      assert.deepEqual(result, { ok: true });
      const { env } = log();
      assert.equal(dirname(env.CLAUDE_CODE_TMPDIR), join(short, `claude-${uid}`));
      assert.match(basename(env.CLAUDE_CODE_TMPDIR), /^c[A-Za-z0-9]{6}$/);
      assert.equal(claudeTmp.macTmpOf(env), short);
      assert.ok(Buffer.byteLength(claudeTmp.claudeTmpOf({ tmp: claudeTmp.macTmpOf(env), uid })) <= claudeTmp.CLAUDE_TMP_MOST);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(short, { recursive: true, force: true });
    }
  });

  it("gives temp, and starts no claude, when a command the chat runs would not read this Mac's base from the folder the chat is given", async () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-selftest-test-"));
    const short = mkdtempSync("/tmp/t");
    // A folder made for another user id than the one the chat's commands run as is not read as a run's own: this Mac's facts would
    // take it for the Mac's base, as they took every chat's before.
    const other = process.getuid() === 501 ? 502 : 501;
    try {
      const { claude, log } = standIn(dir, { asks: true });
      const result = await selfTest({ program: claude, version: "2.1.354", checkout: CHECKOUT, node: process.execPath, tmp: short, uid: other, limits: { ...SHORT, selfTest: 40000 } });
      assert.deepEqual(result, { ok: false, code: "temp" });
      assert.deepEqual(log().starts, [], "no claude was started");
      assert.deepEqual(readdirSync(join(short, `claude-${other}`)), [], "the folder made for it is gone");
      assert.equal(failureWords(result), "failed: temp\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(short, { recursive: true, force: true });
    }
  });

  it("says which part of the settings differed and in which keys, never a value", async () => {
    for (const [settings, lines] of [
      ["other-effective", ["the settings in effect differ in: crossSessionInbound, madeUpKey (added)"]],
      ["other-source", ["the chat's own source differs in: crossSessionInbound, madeUpKey (added)"]],
      ["other", ["the chat's own source differs in: crossSessionInbound, madeUpKey (added)", "the settings in effect differ in: crossSessionInbound, madeUpKey (added)"]],
      ["extra-source-after", ["the settings came from other sources than the chat's own"]],
      ["errors", ["the program reported errors in the settings"]],
      ["refused", ["the program gave no settings"]]
    ]) {
      const { result } = await tried({ settings });
      const words = failureWords(result);
      assert.equal(words, `failed: settings\n${lines.map((line) => `  ${line}\n`).join("")}`, settings);
      for (const value of ["ZZVALUEZZ", "allow"]) assert.equal(words.includes(value), false, value);
    }
    assert.equal(failureWords({ ok: true }), "passed\n");
    assert.equal(failureWords({ ok: false, code: "guard" }), "failed: guard\n");
  });

  it("keeps nothing and prints nothing as a script given any argument", () => {
    const run = spawnSync(process.execPath, [join(CHECKOUT, "tool", "chat-selftest.js"), "x"], { encoding: "utf8", env: { HOME: "/nonexistent" } });
    assert.deepEqual([run.status, run.stdout], [2, ""]);
  });
});

describe("the results kept", () => {
  const home = mkdtempSync(join(tmpdir(), "brimm-tried-"));
  const b13 = { claude: "2.1.355", build: "b13" };

  it("says a version failed only after two tries in a row did, keeps no time-out, and says nothing for another", (t) => {
    t.after(() => rmSync(home, { recursive: true, force: true }));
    assert.equal(dirname(chatTriedFile(home)), dirname(chatRunFile(home)));
    assert.equal(lastTried(home, b13), null);
    noteTried(home, { ...b13, result: "passed" });
    assert.equal(lastTried(home, b13), "passed");
    assert.equal(lastTried(home, { claude: "2.1.355", build: "b14" }), null);
    assert.equal(lastTried(home, { claude: "2.1.356", build: "b13" }), null);
    noteTried(home, { ...b13, result: "failed", code: "guard" });
    assert.equal(lastTried(home, b13), null, "one failure is tried again");
    noteTried(home, { claude: "2.1.356", build: "b13", result: "failed", code: "guard" });
    assert.equal(lastTried(home, b13), null, "another version's failure is not this one's second");
    noteTried(home, { ...b13, result: "failed", code: "start" });
    assert.equal(lastTried(home, b13), "failed", "two in a row");
    noteTried(home, { ...b13, result: "passed" });
    noteTried(home, { ...b13, result: "failed", code: "report" });
    assert.equal(lastTried(home, b13), null, "a pass between them starts the count again");
    // A time-out is never kept: it neither makes a failure nor breaks two in a row.
    noteTried(home, { ...b13, result: "failed", code: "time" });
    assert.equal(lastTried(home, b13), null);
    noteTried(home, { ...b13, result: "failed", code: "card" });
    assert.equal(lastTried(home, b13), "failed");
    assert.equal(JSON.parse(readFileSync(chatTriedFile(home), "utf8")).tried.some((entry) => entry.code === "time"), false);
    for (let i = 0; i < 12; i += 1) noteTried(home, { claude: `2.1.${i}`, build: "b1", result: "passed" });
    const kept = JSON.parse(readFileSync(chatTriedFile(home), "utf8"));
    assert.equal(kept.version, 1);
    assert.equal(kept.tried.length, 10);
    assert.equal(kept.tried[0].claude, "2.1.11");
    assert.ok(kept.tried.every((entry) => typeof entry.at === "string"));
    mkdirSync(dirname(chatTriedFile(home)), { recursive: true });
    writeFileSync(chatTriedFile(home), "not JSON");
    assert.equal(lastTried(home, b13), null);
    noteTried(home, { ...b13, result: "passed" });
    assert.equal(lastTried(home, b13), "passed");
  });
});

// Her chat's self-test (chat-selftest.js, L5): the model of its own that answers on this Mac (chat-model.js), what the self-test holds
// Claude Code to, and the results kept. The Claude Code is a stand-in (stand-ins/claude-chat.mjs) that sends its turns to that model
// and asks the lock's own guard, so the script, the model, the guard and the host run together. No real one is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { startModel } from "../chat-model.js";
import { chatTriedFile, lastTried, noteTried, selfTest } from "../chat-selftest.js";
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
    [{ sessionStart: "none" }, "session-start", { ready: 3000 }],
    [{ settings: "other" }, "settings"],
    [{ guard: "lets-through" }, "guard"],
    [{ source: "hook" }, "card"],
    [{ init: { permissionMode: "auto" } }, "report"],
    [{ stop: "ignored" }, "stop", { stop: 1000 }],
    [{ deaf: ["SIGINT", "SIGTERM"] }, "end"],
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
      assert.deepEqual(result, { ok: false, code });
      assert.deepEqual(left, GONE);
    });
  }

  it("keeps nothing and prints nothing as a script given any argument", () => {
    const run = spawnSync(process.execPath, [join(CHECKOUT, "tool", "chat-selftest.js"), "x"], { encoding: "utf8", env: { HOME: "/nonexistent" } });
    assert.deepEqual([run.status, run.stdout], [2, ""]);
  });
});

describe("the results kept", () => {
  const home = mkdtempSync(join(tmpdir(), "brimm-tried-"));
  const b13 = { claude: "2.1.355", build: "b13" };

  it("says how the last try of a version and a build went, and nothing for another", (t) => {
    t.after(() => rmSync(home, { recursive: true, force: true }));
    assert.equal(dirname(chatTriedFile(home)), dirname(chatRunFile(home)));
    assert.equal(lastTried(home, b13), null);
    noteTried(home, { ...b13, result: "passed" });
    assert.equal(lastTried(home, b13), "passed");
    assert.equal(lastTried(home, { claude: "2.1.355", build: "b14" }), null);
    assert.equal(lastTried(home, { claude: "2.1.356", build: "b13" }), null);
    noteTried(home, { ...b13, result: "failed", code: "guard" });
    assert.equal(lastTried(home, b13), "failed");
    for (const code of ["time", "start"]) {
      noteTried(home, { ...b13, result: "failed", code });
      assert.equal(lastTried(home, b13), null, code);
    }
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

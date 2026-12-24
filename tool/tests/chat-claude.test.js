// Her chat's run of Claude Code (chat-claude.js, L5): the start and check 6, words both ways, and each way a turn ends. The Claude
// Code is a stand-in (stand-ins/claude-chat.mjs) in a made-up home; no real one is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAT_LIMITS, ChatFault } from "../chat-claude.js";
import { chatWorld, until } from "./chat-world.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const M1 = "11111111-1111-4111-8111-111111111111";
const M2 = "22222222-2222-4222-8222-222222222222";

const names = (events) => events.map((event) => event.event);
const of = (run, name) => run.events.filter((event) => event.event === name);
/** Wait until the run has said `count` events named `name`. */
const said = (run, name, count = 1) => until(() => of(run, name).length >= count && of(run, name)[count - 1], `${count} ${name}`);

/** Run `check` in a made-up world playing `plan`, which is taken down after. */
async function inWorld(plan, check) {
  const w = chatWorld({ plan });
  try {
    await check(w);
  } finally {
    await w.done();
  }
}

describe("the time limits", () => {
  it("are the plan's, and no one changes them", () => {
    assert.deepEqual({ ...CHAT_LIMITS }, { version: 10000, git: 10000, sign: 30000, auth: 30000, app: 60000, ready: 15000, quiet: 20000, stop: 10000, endInterrupt: 3000, endInt: 5000, endTerm: 5000, endKill: 2000, selfTest: 90000, other: 15000, sweep: 3600000 });
    assert.equal(Object.isFrozen(CHAT_LIMITS), true);
  });
});

describe("words both ways", () => {
  it("writes her words as plain words, and says the reply as it comes", () => inWorld({}, async (w) => {
    const run = await w.start();
    assert.equal(run.pid, w.log().pid);
    assert.equal(run.answering, false);
    run.say(M1, "/clear @notes Made-up words");
    assert.equal(run.answering, true);
    await said(run, "turn-end");
    assert.equal(run.answering, false);
    const written = w.log().lines.at(-1);
    assert.deepEqual(written, { type: "user", message: { role: "user", content: [{ type: "text", text: "/clear @notes Made-up words" }] }, parent_tool_use_id: null, uuid: M1, client_composed: true });
    assert.deepEqual(names(run.events), ["message", "turn", "text", "text", "text-whole", "turn-end"]);
    assert.deepEqual(run.events, [
      { event: "message", message: M1, state: "read" },
      { event: "turn", by: "her" },
      { event: "text", block: "b1", add: "Made-up " },
      { event: "text", block: "b1", add: "reply." },
      { event: "text-whole", block: "b1", text: "Made-up reply." },
      { event: "turn-end", code: "done" }
    ]);
  }));

  it("starts it with check 6 passed: the settings asked for once", () => inWorld({}, async (w) => {
    await w.start();
    const asked = w.log().lines.filter((line) => line.type === "control_request" && line.request.subtype === "get_settings");
    assert.equal(asked.length, 1);
    assert.equal(w.log().cwd, w.folder);
    assert.equal(w.log().args.includes("--strict-mcp-config"), true);
    assert.equal(w.log().env.DISABLE_AUTOUPDATER, "1");
  }));

  it("rejects, with no word of hers sent and the program ended, when check 6 does not pass", async () => {
    for (const [plan, code] of [[{ sessionStart: "none" }, "session-start"], [{ sessionStart: "failed" }, "session-start"], [{ settings: "extra-source" }, "settings"], [{ settings: "other" }, "settings"], [{ settings: "errors" }, "settings"], [{ settings: "silent" }, "settings"]]) {
      const w = chatWorld({ plan });
      try {
        await assert.rejects(w.start({ limits: { ready: 3000 } }), (error) => error instanceof ChatFault && error.code === code && error.message === code, `${JSON.stringify(plan)} gives ${code}`);
        assert.equal(w.log().lines.filter((line) => line.type === "user").length, 0);
        assert.equal(w.alive(), false);
      } finally {
        await w.done();
      }
    }
  });

  it("rejects when the program can't be started, or ends before it is ready", () => inWorld({ life: 0 }, async (w) => {
    await assert.rejects(w.start(), { code: "start" });
  }));

  it("ends the chat on a report of a turn that is not the one checked", async () => {
    for (const [init, code] of [
      [{ permissionMode: "auto" }, "report"],
      [{ mcp_servers: [{ name: "x" }] }, "report"],
      [{ cwd: "/tmp" }, "report"],
      [{ session_id: randomUUID() }, "report"],
      [{ apiKeySource: "ANTHROPIC_API_KEY" }, "report"],
      [{ plugins: [{ name: "x", path: "/x", source: "x@inline" }] }, "report"],
      [{ plugins: [{ name: "studio", path: "/x", source: "studio@inline" }] }, "report"],
      [{ plugins: [] }, "report"],
      [{ tools: ["Bash", "Write"] }, "report"],
      [{ tools: ["Bash", "mcp__x__y"] }, "report"],
      [{ claude_code_version: "2.1.999" }, "changed"]
    ]) {
      await inWorld({ init }, async (w) => {
        const run = await w.start();
        run.say(M1, "Made-up words");
        assert.equal(await run.closed, code, JSON.stringify(init));
        assert.equal(names(run.events).includes("turn"), false);
        await until(() => !w.alive(), "the program to end");
      });
    }
  });

  it("says each way a turn ends, judged by is_error and never the subtype", async () => {
    const resets = 1798052580;
    for (const [turn, want] of [
      [[{ result: { is_error: false, subtype: "error_during_execution" } }], { code: "done" }],
      [[{ result: { is_error: true, terminal_reason: "aborted_tools", subtype: "error_during_execution" } }], { code: "stopped" }],
      [[{ line: { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: resets } } }, { result: { is_error: true, terminal_reason: "api_error", api_error_status: 429 } }], { code: "limit", resetsAt: resets }],
      [[{ line: { type: "assistant", message: { model: "<synthetic>", content: [{ type: "text", text: "limit" }] }, api_error: "usage_limit_reached", api_error_params: { rate_limit_info: { resetsAt: resets } }, parent_tool_use_id: null } }, { result: { is_error: true, terminal_reason: "api_error", api_error: "usage_limit_reached" } }], { code: "limit", resetsAt: resets }],
      [[{ result: { is_error: true, terminal_reason: "api_error", api_error: "usage_limit_reached" } }], { code: "limit" }],
      [[{ line: { type: "rate_limit_event", rate_limit_info: { status: "allowed" } } }, { result: { is_error: true, terminal_reason: "api_error", api_error_status: 429 } }], { code: "failed" }],
      [[{ result: { is_error: true, terminal_reason: "api_error", api_error_status: 401 } }], { code: "signed-out" }],
      [[{ result: { is_error: true, terminal_reason: "api_error", api_error: "no_credential" } }], { code: "signed-out" }],
      [[{ result: { is_error: true, terminal_reason: "api_error", api_error: "connection_failed" } }], { code: "offline" }],
      [[{ line: { type: "assistant", message: { model: "<synthetic>", content: [{ type: "text", text: "x" }] }, api_error: "connection_failed", parent_tool_use_id: null } }, { result: { is_error: true, terminal_reason: "api_error" } }], { code: "offline" }],
      [[{ result: { is_error: true, terminal_reason: "api_error", api_error_status: 529 } }], { code: "failed" }]
    ]) {
      await inWorld({ turns: [turn] }, async (w) => {
        const run = await w.start();
        run.say(M1, "Made-up words");
        assert.deepEqual(await said(run, "turn-end"), { event: "turn-end", ...want }, JSON.stringify(turn));
        assert.equal(of(run, "text-whole").length, 0, "nothing of the program's own lines is shown");
      });
    }
  });

  it("goes on after a result: a turn nobody asked for is a job's", () => inWorld({ turns: [[{ say: ["One."] }, { then: [{ say: ["Two."] }] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    await said(run, "turn-end", 2);
    assert.deepEqual(of(run, "turn").map((turn) => turn.by), ["her", "job"]);
    assert.deepEqual(of(run, "text-whole").map((text) => [text.block, text.text]), [["b1", "One."], ["b2", "Two."]]);
  }));

  it("says a message of hers sent mid-reply comes next, and that it was read", () => inWorld({ turns: [[{ wait: 300 }, { say: ["One."] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "first");
    await said(run, "turn");
    run.say(M2, "second");
    await said(run, "turn-end", 2);
    assert.deepEqual(of(run, "message"), [{ event: "message", message: M1, state: "read" }, { event: "message", message: M2, state: "next" }, { event: "message", message: M2, state: "read" }]);
    assert.deepEqual(of(run, "turn").map((turn) => turn.by), ["her", "her"]);
    assert.equal(run.answering, false);
  }));

  it("stays answering between a reply and her next message being read", () => inWorld({ turns: [[{ wait: 300 }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "first");
    await said(run, "turn");
    run.say(M2, "second");
    await said(run, "turn-end", 2);
    assert.deepEqual(run.answeringAt.filter(([event]) => event === "turn-end"), [["turn-end", true], ["turn-end", false]]);
  }));

  it("takes back a half reply the program drops, and shows the reply that came whole", () => inWorld({ turns: [[{ say: ["half ", "a reply"], id: "msg_a", abandon: true }, { whole: "All of it.", id: "msg_a" }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    await said(run, "turn-end");
    assert.deepEqual(run.events.filter((event) => event.block), [
      { event: "text", block: "b1", add: "half " },
      { event: "text", block: "b1", add: "a reply" },
      { event: "text-gone", block: "b1" },
      { event: "text-whole", block: "b2", text: "All of it." }
    ]);
  }));

  it("shows nothing of Claude's thinking, of a side task or of the program's own lines", () => inWorld({ turns: [[
    { line: { type: "assistant", message: { id: "m1", model: "made-up-model", content: [{ type: "thinking", thinking: "hm" }] }, parent_tool_use_id: null } },
    { line: { type: "assistant", message: { id: "m2", model: "made-up-model", content: [{ type: "text", text: "side" }] }, parent_tool_use_id: "toolu_9" } },
    { line: { type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "side" } }, parent_tool_use_id: "toolu_9" } },
    { line: { type: "something_new", words: "x" } },
    { line: { type: "system", subtype: "status", status: "requesting" } },
    { say: ["Shown."] }
  ]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    await said(run, "turn-end");
    assert.deepEqual(names(run.events), ["message", "turn", "text", "text-whole", "turn-end"]);
  }));

  it("keeps a word split between two reads of the pipe whole", () => inWorld({ turns: [[{ chunked: { type: "assistant", message: { id: "m", model: "made-up-model", content: [{ type: "text", text: "café crème" }] }, parent_tool_use_id: null }, at: "é" }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    await said(run, "turn-end");
    assert.equal((await said(run, "text-whole")).text, "café crème");
  }));

  it("ends the chat on a line that is not one of the program's, and drops nothing on stderr into it", () => inWorld({ turns: [[{ stderr: "ZZSECRETZZ" }, { say: ["ok"] }, { raw: "not JSON ZZSECRETZZ" }, { hang: true }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    assert.equal(await run.closed, "report");
    assert.equal(JSON.stringify(run.events).includes("ZZSECRETZZ"), false);
    await until(() => !w.alive(), "the program to end");
  }));

  it("says it is waiting once when nothing comes, and again only after something new", () => inWorld({ turns: [[{ wait: 700 }, { say: ["a"] }, { wait: 700 }, { say: ["b"] }]] }, async (w) => {
    const run = await w.start({ limits: { quiet: 250 } });
    run.say(M1, "Made-up words");
    await said(run, "turn-end");
    assert.equal(of(run, "quiet").length, 2);
    await new Promise((done) => setTimeout(done, 500));
    assert.equal(of(run, "quiet").length, 2, "never between turns");
  }));

  it("closes as fault ended when the program goes by itself", () => inWorld({ turns: [[{ die: true }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    assert.equal(await run.closed, "ended");
    assert.equal(run.answering, false);
  }));

  it("ends when asked, and writes nothing after", () => inWorld({}, async (w) => {
    const run = await w.start();
    await run.end();
    assert.equal(await run.closed, "asked");
    assert.equal(w.alive(), false);
    const before = w.log().lines.length;
    run.say(M1, "Made-up words");
    await run.end();
    assert.equal(w.log().lines.length, before);
  }));

  it("never asks for a permission that would last (updatedPermissions is in no chat file)", () => {
    const files = readdirSync(TOOL).filter((name) => /^(chat-.*|claude-at)\.js$/.test(name));
    assert.ok(files.includes("chat-claude.js"));
    for (const name of files) assert.equal(readFileSync(join(TOOL, name), "utf8").includes("updatedPermissions"), false, name);
  });
});

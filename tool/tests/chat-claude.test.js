// Her chat's run of Claude Code (chat-claude.js, L5): the start and check 6, words both ways, and each way a turn ends. The Claude
// Code is a stand-in (stand-ins/claude-chat.mjs) in a made-up home; no real one is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAT_LIMITS, ChatFault, HOST_REFUSED, endLeft } from "../chat-claude.js";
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
    assert.deepEqual({ ...CHAT_LIMITS }, { version: 10000, git: 10000, sign: 30000, auth: 30000, app: 60000, ready: 15000, quiet: 20000, stop: 10000, endInterrupt: 3000, endInt: 5000, endTerm: 5000, endKill: 2000, selfTest: 90000, other: 15000, sweep: 3600000, page: 500 });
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
    // A wait that ran out is "time", which says nothing of the program (no word from the hook, no settings given).
    for (const [plan, code] of [[{ sessionStart: "none" }, "time"], [{ sessionStart: "failed" }, "session-start"], [{ settings: "extra-source" }, "settings"], [{ settings: "extra-source-after" }, "settings"], [{ settings: "other-name" }, "settings"], [{ settings: "other" }, "settings"], [{ settings: "other-source" }, "settings"], [{ settings: "other-effective" }, "settings"], [{ settings: "errors" }, "settings"], [{ settings: "refused" }, "settings"], [{ settings: "silent" }, "time"]]) {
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

const QUESTIONS = [
  { question: "One?", header: "H1", options: [{ label: "Red", description: "first" }, { label: "Blue" }], multiSelect: false },
  { question: "Two?", header: "H2", options: [{ label: "Square", description: "" }, { label: "Star, big", description: "" }], multiSelect: true },
  { question: "Three?", header: "H3", options: [{ label: "Yes", description: "" }, { label: "No", description: "" }] }
];
const GOOD = [{ picked: ["Red"] }, { picked: ["Square", "Star, big"] }, { typed: "Made-up words" }];
const one = [{ question: "Which?", header: "H", options: [{ label: "A" }, { label: "B" }] }];
const responses = (w) => w.log().lines.filter((line) => line.type === "control_response");

describe("cards", () => {
  it("shows a card as it came, and sends back her choices and nothing else", () => inWorld({ turns: [[{ card: { questions: QUESTIONS, written: { "One?": "Blue" } } }, { say: ["ok"] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    const shown = await said(run, "card");
    assert.deepEqual(shown, {
      event: "card", card: "req-1",
      questions: [
        { question: "One?", header: "H1", options: [{ label: "Red", description: "first" }, { label: "Blue", description: "" }], many: false },
        { question: "Two?", header: "H2", options: [{ label: "Square", description: "" }, { label: "Star, big", description: "" }], many: true },
        { question: "Three?", header: "H3", options: [{ label: "Yes", description: "" }, { label: "No", description: "" }], many: false }
      ]
    });
    for (const bad of [
      [], GOOD.slice(0, 2), [...GOOD, { typed: "more" }], null, "Red",
      [{ picked: ["Purple"] }, GOOD[1], GOOD[2]], [{ picked: [] }, GOOD[1], GOOD[2]], [{ picked: ["Red", "Blue"] }, GOOD[1], GOOD[2]],
      [GOOD[0], { picked: ["Square", "Square"] }, GOOD[2]], [GOOD[0], GOOD[1], { typed: "  " }], [GOOD[0], GOOD[1], { typed: 4 }],
      [GOOD[0], GOOD[1], {}], [{ picked: ["Red"], typed: "x" }, GOOD[1], GOOD[2]]
    ]) assert.equal(run.answer(shown.card, bad), "request", JSON.stringify(bad));
    assert.equal(run.answer("req-none", GOOD), "request");
    assert.equal(responses(w).length, 0);
    assert.equal(run.answer(shown.card, GOOD), "");
    assert.equal(run.answer(shown.card, GOOD), "request", "a second click");
    await said(run, "turn-end");
    assert.deepEqual(responses(w), [{ type: "control_response", response: { subtype: "success", request_id: "req-1", response: { behavior: "allow", updatedInput: { questions: QUESTIONS, answers: { "One?": "Red", "Two?": ["Square", "Star, big"], "Three?": "Made-up words" } } } } }]);
    assert.equal(names(run.events).includes("card-gone"), false);
    assert.equal(run.closed instanceof Promise, true);
    assert.equal(of(run, "turn-end")[0].code, "done", "her own click passes the check of who answered");
  }));

  it("takes a multiSelect question's typed words, or one of its labels", () => inWorld({ turns: [[{ card: { questions: [QUESTIONS[1]] } }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    const { card } = await said(run, "card");
    assert.equal(run.answer(card, [{ typed: "Both, please" }]), "");
    await said(run, "turn-end");
    assert.equal(responses(w)[0].response.response.updatedInput.answers["Two?"], "Both, please");
  }));

  it("says she closed a card without answering", () => inWorld({ turns: [[{ card: { questions: one } }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    const { card } = await said(run, "card");
    assert.equal(run.dismiss(card), "");
    assert.equal(run.dismiss(card), "request");
    await said(run, "turn-end");
    assert.deepEqual(responses(w)[0].response, { subtype: "success", request_id: card, response: { behavior: "deny", message: "She closed the card without answering." } });
    assert.equal(of(run, "turn-end")[0].code, "done");
  }));

  it("holds two cards open, answered in either order", () => inWorld({ turns: [[{ cards: [{ questions: one }, { questions: [QUESTIONS[0]] }] }, { say: ["ok"] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    const second = await said(run, "card", 2);
    const first = of(run, "card")[0];
    assert.equal(run.answer(second.card, [{ picked: ["Blue"] }]), "");
    assert.equal(run.answer(first.card, [{ picked: ["B"] }]), "");
    await said(run, "turn-end");
    assert.deepEqual(responses(w).map((line) => line.response.request_id), [second.card, first.card]);
    assert.equal(of(run, "turn-end")[0].code, "done");
  }));

  it("shows no card of another shape, and says to ask in words", async () => {
    const q = (more) => ({ question: "Q?", header: "H", options: [{ label: "A" }], ...more });
    for (const questions of [[], [q(), q()], [q({ question: "" })], [q({ question: undefined })], [q({ options: [] })], [q({ options: [{ label: "" }] })], [q({ options: [{ label: "A" }, { label: "A" }] })], Array.from({ length: 5 }, (_, i) => q({ question: `Q${i}?` })), "not a list"]) {
      await inWorld({ turns: [[{ card: { questions } }]] }, async (w) => {
        const run = await w.start();
        run.say(M1, "Made-up words");
        await said(run, "turn-end");
        assert.equal(of(run, "card").length, 0, JSON.stringify(questions));
        assert.deepEqual(responses(w)[0].response.response, { behavior: "deny", message: "That card could not be shown. Ask in words instead." });
        assert.equal(of(run, "turn-end")[0].code, "done");
      });
    }
  });

  it("refuses every other request", () => inWorld({ turns: [[
    { ask: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "ls" }, tool_use_id: "t1" }, requestId: "r1" },
    { ask: { subtype: "mcp_message", server_name: "x" }, requestId: "r2" },
    { ask: { subtype: "something_new" }, requestId: "r3" }
  ]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    await said(run, "turn-end");
    assert.deepEqual(responses(w).map((line) => line.response), [
      { subtype: "success", request_id: "r1", response: { behavior: "deny", message: HOST_REFUSED } },
      { subtype: "error", request_id: "r2", error: "Not in this chat." },
      { subtype: "error", request_id: "r3", error: "Not in this chat." }
    ]);
    assert.equal(of(run, "card").length, 0);
  }));

  it("ends the chat when a card was answered by anything but her click", async () => {
    for (const source of ["hook", "user_permanent", "none"]) {
      await inWorld({ turns: [[{ card: { questions: one, source } }, { hang: true }]] }, async (w) => {
        const run = await w.start();
        run.say(M1, "Made-up words");
        const { card } = await said(run, "card");
        run.answer(card, [{ picked: ["A"] }]);
        assert.equal(await run.closed, "card-source", source);
        await until(() => !w.alive(), "the program to end");
      });
    }
    await inWorld({ turns: [[{ unasked: "toolu_x" }, { hang: true }]] }, async (w) => {
      const run = await w.start();
      run.say(M1, "Made-up words");
      assert.equal(await run.closed, "card-source", "a card the host was never asked about");
    });
  });

  it("takes a card down at the end of its turn, and sends no click after", () => inWorld({ turns: [[{ leaves: { questions: one } }, { say: ["ok"] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    await said(run, "turn-end");
    const card = of(run, "card")[0].card;
    const names = run.events.map((e) => e.event);
    assert.ok(names.indexOf("card-gone") > names.indexOf("card") && names.indexOf("card-gone") < names.indexOf("turn-end"), names.join(" "));
    assert.deepEqual(of(run, "card-gone").map((e) => e.card), [card]);
    assert.equal(run.answer(card, [{ picked: [one[0].options[0].label] }]), "request");
    assert.equal(run.dismiss(card), "request");
    assert.equal(w.log().lines.filter((line) => line.type === "control_response").length, 0);
  }));

  it("takes a card down when the program takes it back", () => inWorld({ turns: [[{ card: { questions: one, cancel: 200 } }, { say: ["ok"] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    const { card } = await said(run, "card");
    assert.deepEqual(await said(run, "card-gone"), { event: "card-gone", card });
    assert.equal(run.answer(card, [{ picked: ["A"] }]), "request");
    await said(run, "turn-end");
  }));

  it("takes the card down when the program dies, and sends no click after", () => inWorld({ dies: "with-card", turns: [[{ card: { questions: one } }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    const { card } = await said(run, "card");
    assert.equal(await run.closed, "ended");
    assert.deepEqual(of(run, "card-gone"), [{ event: "card-gone", card }]);
    const before = w.log().lines.length;
    assert.equal(run.answer(card, [{ picked: ["A"] }]), "request");
    assert.equal(run.dismiss(card), "request");
    await new Promise((done) => setTimeout(done, 100));
    assert.equal(w.log().lines.length, before);
  }));

  it("says no quiet line while a card is open", () => inWorld({ turns: [[{ card: { questions: one } }]] }, async (w) => {
    const run = await w.start({ limits: { quiet: 200 } });
    run.say(M1, "Made-up words");
    const { card } = await said(run, "card");
    await new Promise((done) => setTimeout(done, 600));
    assert.equal(of(run, "quiet").length, 0);
    run.answer(card, [{ picked: ["A"] }]);
    await said(run, "turn-end");
  }));
});

describe("Stop", () => {
  it("throws her waiting words back, and ends the turn as stopped", () => inWorld({ turns: [[{ card: { questions: one } }, { say: ["never"] }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "first");
    const { card } = await said(run, "card");
    run.say(M2, "second");
    await until(() => of(run, "message").length === 2, "next");
    run.stop();
    await said(run, "turn-end");
    assert.deepEqual(of(run, "message").filter((m) => m.state === "dropped").map((m) => m.message), [M2]);
    assert.deepEqual(of(run, "turn-end"), [{ event: "turn-end", code: "stopped" }]);
    assert.deepEqual(of(run, "card-gone"), [{ event: "card-gone", card }]);
    assert.equal(run.answering, false);
    const interrupt = w.log().lines.filter((line) => line.request?.subtype === "interrupt");
    assert.deepEqual(interrupt.map((line) => line.request), [{ subtype: "interrupt", cancel_queued: true }]);
    await new Promise((done) => setTimeout(done, 300));
    assert.equal(of(run, "turn").length, 1, "her words never run later by themselves");
  }));

  it("does nothing with nothing under way", () => inWorld({}, async (w) => {
    const run = await w.start();
    run.stop();
    await new Promise((done) => setTimeout(done, 100));
    assert.equal(w.log().lines.filter((line) => line.request?.subtype === "interrupt").length, 0);
  }));

  it("ends the program when no result comes", () => inWorld({ stop: "ignored", turns: [[{ hang: true }]] }, async (w) => {
    const run = await w.start({ limits: { stop: 300 } });
    run.say(M1, "Made-up words");
    await said(run, "turn");
    run.stop();
    assert.equal(await run.closed, "time");
    assert.equal(w.alive(), false);
  }));

  it("waits for nothing she sends after it", () => inWorld({ turns: [[{ card: { questions: one } }], [{ wait: 900 }, { say: ["ok"] }]] }, async (w) => {
    const run = await w.start({ limits: { stop: 300 } });
    run.say(M1, "Made-up words");
    await said(run, "card");
    run.stop();
    run.say(randomUUID(), "Made-up words after");
    await said(run, "turn-end", 2);
    assert.deepEqual(run.events.filter((e) => e.event === "turn-end").map((e) => e.code), ["stopped", "done"]);
  }));

  it("ends the program when her words were written and never begun", () => inWorld({ silent: true }, async (w) => {
    const run = await w.start({ limits: { stop: 300 } });
    run.say(M1, "Made-up words");
    run.stop();
    assert.equal(await run.closed, "time");
    assert.equal(w.alive(), false);
  }));

  it("leaves a background job going, which stop-job ends", () => inWorld({ turns: [[{ jobs: ["job-1", "job-2"] }, { hang: true }]] }, async (w) => {
    const run = await w.start();
    run.say(M1, "Made-up words");
    assert.deepEqual(await said(run, "jobs"), { event: "jobs", jobs: ["job-1", "job-2"] });
    run.stop();
    await said(run, "turn-end");
    assert.equal(of(run, "jobs").length, 1, "Stop leaves the jobs");
    assert.equal(run.stopJob("job-9"), "request");
    assert.equal(run.stopJob("job-1"), "");
    assert.deepEqual(await said(run, "jobs", 2), { event: "jobs", jobs: ["job-2"] });
    assert.deepEqual(w.log().lines.filter((line) => line.request?.subtype === "stop_task").map((line) => line.request), [{ subtype: "stop_task", task_id: "job-1" }]);
  }));
});

describe("ending", () => {
  it("interrupts first, then signals one step at a time until it is gone", () => inWorld({ deaf: ["SIGINT", "SIGTERM"], stop: "ignored", turns: [[{ card: { questions: one } }]] }, async (w) => {
    const run = await w.start({ limits: { endInterrupt: 200, endInt: 200, endTerm: 200 } });
    run.say(M1, "Made-up words");
    const { card } = await said(run, "card");
    const ending = run.end();
    assert.deepEqual(of(run, "card-gone"), [{ event: "card-gone", card }]);
    assert.equal(run.answer(card, [{ picked: ["A"] }]), "request");
    assert.equal(run.end() === ending || (await run.end()) === (await ending), true, "safe twice");
    assert.equal(await ending, "asked");
    assert.equal(w.log().lines.filter((line) => line.request?.subtype === "interrupt").length, 1);
    assert.deepEqual(run.signals, ["SIGINT", "SIGTERM", "SIGKILL"]);
    assert.equal(w.alive(), false);
  }));

  it("stops at the step that ends it, and asks no interrupt when nothing is under way", () => inWorld({}, async (w) => {
    const run = await w.start();
    await run.end();
    assert.deepEqual(run.signals, ["SIGINT"]);
    assert.equal(w.log().lines.filter((line) => line.request?.subtype === "interrupt").length, 0);
  }));

  it("ends a program left by an earlier host only while it is that process", async () => {
    const signals = [];
    const kill = (pid, signal) => signals.push([pid, signal]);
    const limits = { endInt: 50, endTerm: 50, endKill: 50 };
    assert.equal(await endLeft({ pid: 4242, start: "then" }, { kill, startOf: () => "another", limits }), true);
    assert.deepEqual(signals, []);
    let asked = 0;
    assert.equal(await endLeft({ pid: 4242, start: "then" }, { kill, startOf: () => (signals.length ? "another" : "then"), limits }), true);
    assert.deepEqual(signals, [[4242, "SIGINT"]], "the pid taken by another between two steps gets no more");
    signals.length = 0;
    assert.equal(await endLeft({ pid: 4242, start: "then" }, { kill, startOf: () => ((asked += 1), "then"), limits }), false);
    assert.deepEqual(signals, [[4242, "SIGINT"], [4242, "SIGTERM"], [4242, "SIGKILL"]]);
    signals.length = 0;
    const gone = () => {
      throw Object.assign(new Error("gone"), { code: "ESRCH" });
    };
    assert.equal(await endLeft({ pid: 4242, start: "then" }, { kill: gone, startOf: () => "then", limits }), true);
  });
});

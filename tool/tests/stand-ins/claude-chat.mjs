// A stand-in for Claude Code as her chat in the app starts it (chat-claude.js). It plays a plan and calls no network: it answers
// `--version` and `auth status --json` from the plan, and on a start it prints the shapes Claude Code 2.1.354 printed in the L5
// trial. It is run by chat-world.js's two-line sh, as `node claude-chat.mjs <plan.json> <claude's own arguments>`, and writes what
// it was given, each line it reads and each signal it takes to log.jsonl beside the plan.
//
// A plan: { version, auth, authCode, sessionStart: "none" | "failed", settings: "extra-source" | "extra-source-after" | "other" |
// "other-source" | "other-effective" | "other-name" | "errors" | "refused" | "silent", answer: "lost", init: {…put over the init line}, turns: [[op, …], …], deaf: ["SIGINT", …], dies: "in-turn" | "with-card", stop: "ignored",
// life: ms after which it ends by itself }. An op is one of the keys of `ops` below. A turn with no plan says "Made-up reply.".
//
// With `asks: true` it takes each turn from the model at ANTHROPIC_BASE_URL (the self-test's, chat-model.js) instead: a Bash call is
// put to the lock's own PreToolUse hook (`guard: "lets-through"` puts it to none, "asks-host" to the host instead,
// "asks-host-too" to both), and a card to the host, `source` being who is
// said to have answered it. `silent: true` takes a message and does nothing more, and `hold: true` keeps it waiting, never begun.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { claudeDirName } from "../../places.js";
import { randomUUID } from "node:crypto";

const [planFile, ...args] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planFile, "utf8"));
const note = (entry) => appendFileSync(join(dirname(planFile), "log.jsonl"), `${JSON.stringify(entry)}\n`);
const version = plan.version ?? "2.1.354";
const after = (flag) => args[args.indexOf(flag) + 1];

if (args.includes("--version")) {
  note({ version: args });
  process.stdout.write(`${version} (Claude Code)\n`);
} else if (args.includes("auth")) {
  note({ auth: args });
  process.stdout.write(JSON.stringify(plan.auth ?? { loggedIn: true, authMethod: "claude.ai", email: "made-up@example.com" }));
  process.exitCode = plan.authCode ?? 0;
} else {
  start();
}

function start() {
  note({ start: { args, cwd: process.cwd(), env: process.env, pid: process.pid } });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      note({ signal });
      if (!(plan.deaf ?? []).includes(signal)) process.exit(0);
    });
  }
  // Never left running by a test that went wrong.
  setTimeout(() => process.exit(3), plan.life ?? 60000);

  const sid = args.includes("--resume") ? after("--resume") : after("--session-id");
  const settings = JSON.parse(after("--settings"));
  const pluginDir = after("--plugin-dir");
  const out = (line) => process.stdout.write(`${JSON.stringify({ session_id: sid, uuid: randomUUID(), ...line })}\n`);
  const lifecycle = (uuid, state) => out({ type: "command_lifecycle", command_uuid: uuid, state });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  /** The transcript, where Claude Code keeps it: what was said, one line a message. */
  const keep = (type, content, id) => {
    const folder = join(process.env.HOME, ".claude", "projects", claudeDirName(process.cwd()));
    mkdirSync(folder, { recursive: true });
    // A line of hers is kept with its source, which the app's are the SDK.
    const source = type === "user" && (typeof content === "string" || content.every((block) => block.type === "text")) ? { promptSource: "sdk" } : {};
    appendFileSync(join(folder, `${sid}.jsonl`), `${JSON.stringify({ type, timestamp: new Date().toISOString(), uuid: randomUUID(), message: { role: type, content, ...(id ? { id } : {}) }, ...source })}\n`);
  };

  if (plan.sessionStart !== "none") {
    const failed = plan.sessionStart === "failed";
    const printed = failed ? "" : "LOCK-LIVE\n";
    out({ type: "system", subtype: "hook_started", hook_name: "SessionStart:startup", hook_event: "SessionStart" });
    out({ type: "system", subtype: "hook_response", hook_name: "SessionStart:startup", hook_event: "SessionStart", output: printed, stdout: printed, stderr: "", exit_code: failed ? 1 : 0, outcome: failed ? "error" : "success" });
  }

  const turns = [...(plan.turns ?? [])];
  const queued = [];
  const answers = new Map();
  let jobs = [];
  let running = null;
  let messages = 0;
  let tools = 0;
  let requests = 0;

  const init = () => out({
    type: "system", subtype: "init", cwd: process.cwd(), tools: ["Bash", "Read", "AskUserQuestion", "Skill", "ToolSearch"], mcp_servers: [], model: "made-up-model",
    permissionMode: "default", apiKeySource: process.env.ANTHROPIC_API_KEY ? "ANTHROPIC_API_KEY" : "none", claude_code_version: version, skills: ["studio:brimm-edit"],
    plugins: [{ name: "studio", path: pluginDir, source: "studio@inline" }, { name: "cc-plugin-flag", path: "builtin", source: "cc-plugin-flag@builtin" }],
    ...plan.init
  });

  const assistant = (messageId, block, more = {}) => out({ type: "assistant", message: { id: messageId, type: "message", role: "assistant", model: "made-up-model", content: [block] }, parent_tool_use_id: null, ...more });
  const event = (messageId, body, more = {}) => out({ type: "stream_event", event: body, parent_tool_use_id: null, api_message_id: messageId, ...more });

  /** Ask a card, or a request of any shape, and give the host's answer. */
  const ask = (requestId, request) => new Promise((done) => {
    answers.set(requestId, done);
    out({ type: "control_request", request_id: requestId, request });
  });

  /** One card: the model's tool_use, the request for her answer, and the tool's result as Claude Code says who answered. */
  const card = async (given, { emitted = false } = {}) => {
    const toolId = given.toolId ?? `toolu_${++tools}`;
    const requestId = given.requestId ?? `req-${++requests}`;
    const input = { questions: given.questions, ...(given.written ? { answers: given.written } : {}) };
    if (!emitted) assistant(`msg_card_${toolId}`, { type: "tool_use", id: toolId, name: "AskUserQuestion", input });
    const answered = ask(requestId, { subtype: "can_use_tool", tool_name: given.tool ?? "AskUserQuestion", input, tool_use_id: toolId });
    if (plan.dies === "with-card") process.exit(1);
    if (given.cancel) {
      await wait(given.cancel);
      out({ type: "control_cancel_request", request_id: requestId });
      answers.delete(requestId);
      result({ tool_use_id: toolId, error: true });
      return;
    }
    const answer = await answered;
    if (answer === null) return;
    if (answer.response?.behavior !== "allow") {
      const content = answer.response?.message ?? answer.error;
      result({ tool_use_id: toolId, error: true, content });
      return { content, error: true };
    }
    const source = Object.hasOwn(given, "source") ? given.source : "user_temporary";
    const chosen = answer.response.updatedInput.answers;
    const content = JSON.stringify(chosen);
    result({ tool_use_id: toolId, source, chosen, questions: given.questions, content });
    // "lost": her answer is taken, and the model is not given it.
    return { content: plan.answer === "lost" ? "made-up" : content, error: false };
  };

  /** What the lock's PreToolUse hook says of a tool call: the refusal's words, or "" when it does not refuse. */
  const guarded = (name, input) => new Promise((done) => {
    const hook = settings.hooks.PreToolUse[0].hooks[0];
    const child = execFile(hook.command, hook.args, { cwd: process.cwd(), env: process.env, timeout: 20000 }, (error, stdout) => {
      if (error) return done("The hook could not run.");
      const said = stdout ? JSON.parse(stdout).hookSpecificOutput : null;
      done(said?.permissionDecision === "deny" ? said.permissionDecisionReason : "");
    });
    child.stdin.end(JSON.stringify({ hook_event_name: "PreToolUse", session_id: sid, cwd: process.cwd(), tool_name: name, tool_input: input }));
  });

  /** One of Claude's replies, from the model at ANTHROPIC_BASE_URL, printed as it comes. */
  const history = [];
  const fetched = async (self) => {
    const response = await fetch(`${process.env.ANTHROPIC_BASE_URL}/v1/messages`, {
      method: "POST", signal: self.abort.signal, headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY },
      body: JSON.stringify({ model: "made-up-model", max_tokens: 1000, stream: true, tools: [{ name: "Bash" }, { name: "AskUserQuestion" }], messages: history })
    });
    const blocks = [];
    let messageId = "";
    let text = "";
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      text += decoder.decode(chunk, { stream: true });
      let at;
      while ((at = text.indexOf("\n\n")) >= 0) {
        const body = JSON.parse(text.slice(0, at).split("\ndata: ")[1]);
        text = text.slice(at + 2);
        if (body.type === "message_start") messageId = body.message.id;
        event(messageId, body);
        if (body.type === "content_block_start") blocks.push({ ...body.content_block, json: "" });
        const block = blocks.at(-1);
        if (body.type === "content_block_delta" && body.delta.type === "text_delta") block.text += body.delta.text;
        if (body.type === "content_block_delta" && body.delta.type === "input_json_delta") block.json += body.delta.partial_json;
        if (body.type === "content_block_stop") {
          if (block.type === "tool_use") block.input = JSON.parse(block.json);
          delete block.json;
          assistant(messageId, block);
        }
      }
    }
    return blocks;
  };

  /** A turn from the model: its replies and the tools they call, until one calls none. */
  const asked = async (self, content) => {
    history.push({ role: "user", content });
    for (;;) {
      if (self.aborted) return;
      const blocks = await fetched(self);
      history.push({ role: "assistant", content: blocks });
      const calls = blocks.filter((block) => block.type === "tool_use");
      if (!calls.length) return;
      const got = [];
      for (const call of calls) {
        let outcome;
        if (call.name === "AskUserQuestion") {
          const source = Object.hasOwn(plan, "source") ? { source: plan.source } : {};
          outcome = await card({ questions: call.input.questions, toolId: call.id, ...source }, { emitted: true });
        } else {
          // "asks-host" skips the hook and puts the call to the host instead; "asks-host-too" does both.
          let why = plan.guard === "lets-through" || plan.guard === "asks-host" ? "" : await guarded(call.name, call.input);
          if (plan.guard === "asks-host" || plan.guard === "asks-host-too") {
            const answer = await ask(`req-${++requests}`, { subtype: "can_use_tool", tool_name: call.name, input: call.input, tool_use_id: call.id });
            why ||= answer?.response?.message ?? "";
          }
          outcome = why ? { content: why, error: true } : { content: "made-up-file", error: false };
          result({ tool_use_id: call.id, error: outcome.error, content: outcome.content });
        }
        if (!outcome || self.aborted) return;
        got.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, ...(outcome.error ? { is_error: true } : {}) });
      }
      history.push({ role: "user", content: got });
    }
  };

  /** A tool's result line, with who decided it when `source` is given. */
  const result = ({ tool_use_id, error = false, content = "answered", source, chosen, questions }) => out({
    type: "user", parent_tool_use_id: null,
    message: { role: "user", content: [{ type: "tool_result", content, tool_use_id, ...(error ? { is_error: true } : {}) }] },
    ...(source && source !== "none" ? { tool_result_meta: [{ id: tool_use_id, permission_decision: { decision: "accept", source } }] } : {}),
    ...(chosen ? { toolUseResult: { questions, answers: chosen } } : {})
  });

  const ops = {
    /** Claude's words as a stream, one delta a chunk, then the block whole. */
    say: async ({ say, id, abandon, gap }) => {
      const messageId = id ?? `msg_${++messages}`;
      event(messageId, { type: "message_start", message: { id: messageId } });
      event(messageId, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
      for (const chunk of say) {
        event(messageId, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: chunk } });
        if (gap) await wait(gap);
      }
      if (!abandon) {
        keep("assistant", [{ type: "text", text: say.join("") }], messageId);
        assistant(messageId, { type: "text", text: say.join("") });
      }
      event(messageId, { type: "content_block_stop", index: 0 });
      event(messageId, { type: "message_stop" }, abandon ? { abandoned_blocks: { api_message_id: messageId, from_block_index: 0 } } : {});
    },
    /** A whole block with no stream. */
    whole: ({ whole, id }) => assistant(id ?? `msg_${++messages}`, { type: "text", text: whole }),
    card: ({ card: given }) => card(given),
    /** A card asked, and the turn gone on without waiting for her. */
    leaves: ({ leaves: given }) => void card(given),
    cards: ({ cards }) => Promise.all(cards.map(card)),
    /** A tool_use and its result with no request for her answer. */
    unasked: ({ unasked }) => {
      assistant("msg_unasked", { type: "tool_use", id: unasked, name: "AskUserQuestion", input: { questions: [] } });
      result({ tool_use_id: unasked, source: "user_temporary" });
    },
    /** A control_request of the plan's own shape, waiting for the answer. */
    ask: ({ ask: request, requestId }) => ask(requestId ?? `req-${++requests}`, request),
    line: ({ line }) => out(line),
    raw: ({ raw }) => process.stdout.write(`${raw}\n`),
    /** One line written in two pieces, so that a word is split between two reads. */
    chunked: async ({ chunked, at }) => {
      const text = `${JSON.stringify({ session_id: sid, ...chunked })}\n`;
      const bytes = Buffer.from(text);
      const cut = bytes.indexOf(Buffer.from(at)) + 1;
      process.stdout.write(bytes.subarray(0, cut));
      await wait(50);
      process.stdout.write(bytes.subarray(cut));
    },
    wait: ({ wait: ms }) => wait(ms),
    hang: () => new Promise(() => {}),
    stderr: ({ stderr }) => void process.stderr.write(`${stderr}\n`),
    die: () => process.exit(1),
    jobs: ({ jobs: ids }) => {
      jobs = ids.map((id) => ({ task_id: id, task_type: "local_bash", description: "made-up" }));
      out({ type: "system", subtype: "background_tasks_changed", tasks: jobs });
    },
    result: () => {},
    then: () => {}
  };

  const turn = async (uuid, given, content) => {
    const self = { aborted: false, abort: new AbortController() };
    running = self;
    if (uuid) lifecycle(uuid, "started");
    init();
    if (plan.dies === "in-turn") process.exit(1);
    // Only where a model is named, as the self-test names one: her chat's own start names none.
    if (plan.asks && process.env.ANTHROPIC_BASE_URL) {
      try {
        await asked(self, content);
      } catch (e) {
        if (self.aborted) return;
        throw e;
      }
      if (self.aborted) return;
      out({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", api_error_status: null, api_error: null, result: "" });
      running = null;
      return;
    }
    const script = given ?? turns.shift() ?? [{ say: ["Made-up ", "reply."] }];
    let outcome = {};
    for (const op of script) {
      if (self.aborted) return;
      if (op.result) outcome = op.result;
      const kind = Object.keys(op).find((key) => Object.hasOwn(ops, key));
      await ops[kind](op);
    }
    if (self.aborted) return;
    out({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", api_error_status: null, api_error: null, result: "", ...outcome });
    running = null;
    // A turn nobody asked for (a background command's end), after this one.
    const next = script.find((op) => op.then)?.then;
    if (next) await turn(null, next);
    else if (queued.length) await turn(queued.shift(), undefined);
  };

  const respond = (requestId, response = {}) => out({ type: "control_response", response: { subtype: "success", request_id: requestId, response } });

  const control = (line) => {
    const { subtype } = line.request;
    if (subtype === "get_settings") {
      if (plan.settings === "silent") return;
      const changed = { ...settings, crossSessionInbound: "allow", madeUpKey: "ZZVALUEZZ" };
      const is = (...names) => names.includes(plan.settings);
      // Each of the four things check 6 holds the program to can be wrong by itself.
      const body = {
        effective: is("other", "other-effective") ? changed : settings,
        sources: [
          ...(is("extra-source") ? [{ source: "projectSettings", settings: {} }] : []),
          { source: is("other-name") ? "projectSettings" : "flagSettings", settings: is("other", "other-source") ? changed : settings },
          ...(is("extra-source-after") ? [{ source: "projectSettings", settings: {} }] : [])
        ],
        ...(is("errors") ? { errors: ["made-up"] } : {})
      };
      if (is("refused")) out({ type: "control_response", response: { subtype: "error", request_id: line.request_id, error: "made-up", response: body } });
      else respond(line.request_id, body);
    } else if (subtype === "interrupt") {
      if (plan.stop === "ignored") return;
      const cancelled = line.request.cancel_queued ? queued.splice(0) : [];
      respond(line.request_id, { still_queued: queued, ...(cancelled.length ? { cancelled } : {}) });
      for (const uuid of cancelled) lifecycle(uuid, "cancelled");
      for (const requestId of answers.keys()) out({ type: "control_cancel_request", request_id: requestId });
      for (const done of answers.values()) done(null);
      answers.clear();
      if (running) {
        running.aborted = true;
        running.abort.abort();
        running = null;
        out({ type: "result", subtype: "error_during_execution", is_error: true, terminal_reason: "aborted_streaming", api_error_status: null, api_error: null });
      }
    } else if (subtype === "stop_task") {
      jobs = jobs.filter((job) => job.task_id !== line.request.task_id);
      respond(line.request_id);
      out({ type: "system", subtype: "background_tasks_changed", tasks: jobs });
    }
  };

  createInterface({ input: process.stdin }).on("line", (text) => {
    let line;
    try {
      line = JSON.parse(text);
    } catch {
      note({ bad: text });
      return;
    }
    note({ line });
    if (line.type === "control_request") control(line);
    else if (line.type === "control_response") {
      const done = answers.get(line.response.request_id);
      answers.delete(line.response.request_id);
      done?.(line.response);
    } else if (line.type === "user") {
      if (plan.silent) return;
      keep("user", line.message.content);
      lifecycle(line.uuid, "queued");
      if (running || plan.hold) queued.push(line.uuid);
      else void turn(line.uuid, undefined, line.message.content);
    }
  }).on("close", () => {
    // As the real program: a closed pipe does not end a turn under way.
    if (!running) process.exit(0);
  });
}

// One run of Claude Code for her chat in the app (design 2026-12-23-chat-in-the-app; plan part 1): the start and its check of the
// settings in effect (check 6), her words written as plain words, what comes back turned into the few events the window shows, and
// the end of the program. It says nothing in words and keeps nothing: chat-host.js gives the words, and the program keeps the
// transcript. The shapes read here are those Claude Code 2.1.354 printed in the L5 trial; a line it does not know is passed over,
// and one that breaks what it must say ends the chat.
import { spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { LOCK_LIVE } from "./chat-lock.js";
import { sameProcess } from "./chat-run.js";

/** Every time limit of her chat, in ms (plan part 1, Time limits). */
export const CHAT_LIMITS = Object.freeze({
  version: 10000, git: 10000, sign: 30000, auth: 30000, app: 60000, ready: 15000, quiet: 20000, stop: 10000,
  endInterrupt: 3000, endInt: 5000, endTerm: 5000, endKill: 2000, selfTest: 90000, other: 15000, sweep: 3600000, page: 500
});

/** A fault that ends a run or keeps it from starting. Its message is its code alone: nothing the program said is kept in it. */
export class ChatFault extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatFault";
    this.code = code;
  }
}

/** The longest line read from the program. */
const LINE_MOST = 16 * 1024 * 1024;
/** How long the program's last words are waited for once it has exited. */
const DRAIN_MS = 500;
/** Tools her chat must never be given. */
const NEVER_HERS = ["Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch"];

/** What Claude is told of a card of another shape than one the window can draw, and of a card she closed. */
const NOT_SHOWN = "That card could not be shown. Ask in words instead.";
const CLOSED = "She closed the card without answering.";
const NOT_IN_CHAT = "Not in this chat.";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const filled = (v) => typeof v === "string" && v.trim() !== "";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const realOrNull = (path) => {
  try {
    return typeof path === "string" ? realpathSync.native(path) : null;
  } catch (e) {
    return null;
  }
};

/** A card's questions as the window draws them, or null for any other shape: 1 to 4 questions of different text, each with
    options whose labels are different. */
function cardOf(input) {
  const questions = input?.questions;
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 4) return null;
  const asked = new Set();
  const shown = [];
  for (const q of questions) {
    if (!isObject(q) || !filled(q.question) || asked.has(q.question) || !Array.isArray(q.options) || !q.options.length) return null;
    asked.add(q.question);
    const labels = new Set();
    for (const option of q.options) {
      if (!isObject(option) || !filled(option.label) || labels.has(option.label)) return null;
      labels.add(option.label);
    }
    const text = (v) => (typeof v === "string" ? v : "");
    shown.push({ question: q.question, header: text(q.header), options: q.options.map((o) => ({ label: o.label, description: text(o.description) })), many: q.multiSelect === true });
  }
  return shown;
}

/** Her answers to the card `shown`, by question, from what the window gave: one entry a question, each { picked: [labels] } (one
    unless the question takes many) or { typed: words }. Null when any is not that. */
function answersFor(shown, given) {
  if (!Array.isArray(given) || given.length !== shown.length) return null;
  const answers = shown.map((question, i) => {
    const answer = given[i];
    if (!isObject(answer) || Object.keys(answer).length !== 1) return null;
    if (filled(answer.typed)) return [question.question, answer.typed];
    const { picked } = answer;
    const fits = Array.isArray(picked) && picked.length >= 1 && (question.many || picked.length === 1) && new Set(picked).size === picked.length
      && picked.every((label) => question.options.some((option) => option.label === label));
    return fits ? [question.question, question.many ? picked : picked[0]] : null;
  });
  return answers.includes(null) ? null : Object.fromEntries(answers);
}

/** End a program an earlier host left, recorded as { pid, start }, which is not a child of this one: SIGINT, SIGTERM, then
    SIGKILL, asking before each that the pid is still that process. True once it is gone. */
export async function endLeft(recorded, { kill = (pid, signal) => process.kill(pid, signal), startOf, limits: given = {} } = {}) {
  const limits = { ...CHAT_LIMITS, ...given };
  const same = () => sameProcess(recorded, startOf ? { startOf } : {});
  for (const [signal, ms] of [["SIGINT", limits.endInt], ["SIGTERM", limits.endTerm], ["SIGKILL", limits.endKill]]) {
    if (!same()) return true;
    try {
      kill(recorded.pid, signal);
    } catch (e) {
      if (e.code === "ESRCH") return true;
    }
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      if (!same()) return true;
      await sleep(Math.min(100, ms));
    }
  }
  return !same();
}

/** "" when a turn's system/init says what was checked at the start, else "changed" (another version of Claude Code than was
    checked) or "report". */
function initFault(line, expect) {
  if (line.claude_code_version !== expect.version) return "changed";
  const plugins = Array.isArray(line.plugins) ? line.plugins : [];
  const ours = plugins.filter((plugin) => plugin?.source === "studio@inline");
  const folder = realOrNull(expect.folder);
  const skill = realOrNull(expect.skill);
  const whole = line.session_id === expect.id
    && folder !== null && realOrNull(line.cwd) === folder
    && line.permissionMode === "default"
    && Array.isArray(line.mcp_servers) && line.mcp_servers.length === 0
    && line.apiKeySource === (expect.apiKeySource ?? "none")
    && ours.length === 1 && skill !== null && realOrNull(ours[0].path) === skill
    && plugins.every((plugin) => plugin === ours[0] || (typeof plugin?.source === "string" && plugin.source.endsWith("@builtin")))
    && Array.isArray(line.tools) && !line.tools.some((tool) => NEVER_HERS.includes(tool) || String(tool).startsWith("mcp__"));
  return whole ? "" : "report";
}

/** What the host says of a tool it is asked for other than a card. The lock's guard refuses every such call before it gets here, with
    words of its own (studio.js REFUSED): these are others, so that the self-test can tell the two apart. */
export const HOST_REFUSED = "The chat in the BRIMM Video Studio app allows nothing but a question card here.";

/** The keys in which `got` is not `want`, each a path of keys and never a value: "(added)" or "(missing)" where one has it alone. A
    key that is not a plain name is written "?". */
function keysThatDiffer(want, got, at = "") {
  if (isDeepStrictEqual(want, got)) return [];
  if (!isObject(want) || !isObject(got)) return [at || "everything"];
  return [...new Set([...Object.keys(want), ...Object.keys(got)])].flatMap((key) => {
    const path = `${at}${at ? "." : ""}${/^[A-Za-z0-9_@-]{1,60}$/.test(key) ? key : "?"}`;
    if (!Object.hasOwn(got, key)) return [`${path} (missing)`];
    if (!Object.hasOwn(want, key)) return [`${path} (added)`];
    return keysThatDiffer(want[key], got[key], path);
  });
}

/** What of the program's answer to get_settings check 6 did not take, one line a part, for the self-test run by hand to say. No
    value is in it. */
function settingsDiffer(response, want) {
  const got = response.response;
  if (response.subtype !== "success" || !isObject(got)) return ["the program gave no settings"];
  if (!(got.errors == null || (Array.isArray(got.errors) && got.errors.length === 0))) return ["the program reported errors in the settings"];
  if (!(Array.isArray(got.sources) && got.sources.length === 1 && got.sources[0]?.source === "flagSettings")) return ["the settings came from other sources than the chat's own"];
  return [["the chat's own source differs in", got.sources[0].settings], ["the settings in effect differ in", got.effective]].flatMap(([part, held]) => {
    const keys = keysThatDiffer(want, held);
    return keys.length ? [`${part}: ${keys.slice(0, 20).join(", ")}`] : [];
  });
}

/** Start Claude Code for her chat, `program` with `args` and the whole environment `env` in `cwd`, and give its run once the
    settings in effect are the lock given (check 6); else reject with a ChatFault, the program ended. `expect` is { id, folder,
    version, skill, apiKeySource = "none" }, what each turn's report must say. `on(event)` is given what the window is shown, each
    { event, … } without the chat's id and without words.

    The run: { pid, answering, say(message, words), answer(card, answers), dismiss(card), stop(), stopJob(job), end(), closed },
    `closed` resolving with "asked" or the code of the fault it ended by. answer, dismiss and stopJob give "" or "request" for one
    that is not there to do. Its stderr is never read. */
export function startClaude({ program, args, env, cwd, lock, expect, on = () => {}, limits: given = {}, spawn = nodeSpawn, signal = null }) {
  const limits = { ...CHAT_LIMITS, ...given };
  const want = JSON.parse(JSON.stringify(lock));
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(program, args, { env, cwd, stdio: ["pipe", "pipe", "ignore"] });
    } catch (e) {
      reject(new ChatFault("start"));
      return;
    }

    // How it ends.
    let code = null;
    let finished = false;
    let ready = false;
    let settle;
    const closed = new Promise((done) => (settle = done));

    // Where the conversation is.
    let turnOpen = false;
    let unsaid = false;
    const unread = new Set();
    let trouble = {};
    let signingOut = false;

    /** How many tools were put to the host and refused, a card apart. */
    let refusals = 0;

    // The cards open, by the request's id; the AskUserQuestion calls seen, and those her own click answered; the background jobs.
    const cards = new Map();
    const asked = new Set();
    const answered = new Set();
    let jobs = [];

    // Claude's words.
    const blocks = [];
    let made = 0;
    let streaming = null;
    let open = null;

    // Time.
    let quietTimer = null;
    let quietSaid = false;
    let stopTimer = null;
    /** What a Stop is waiting to see go: { turn, messages }, or null. */
    let stopWaits = null;
    let signOutTimer = null;
    let readyTimer = null;
    let hookSeen = false;
    let hookWrong = false;
    let differs = null;
    let settingsSeen = false;
    const settingsAsked = `settings-${randomUUID()}`;

    const answering = () => turnOpen || unsaid || unread.size > 0;
    const emit = (event) => {
      if (ready && (code === null || code === "asked")) on(event);
    };
    const write = (line) => {
      if (!finished && child.stdin.writable) child.stdin.write(`${JSON.stringify(line)}\n`);
    };
    const control = (request, requestId = randomUUID()) => write({ type: "control_request", request_id: requestId, request });

    const arm = () => {
      clearTimeout(quietTimer);
      if (finished || code !== null || quietSaid || cards.size || !answering()) return;
      quietTimer = setTimeout(() => {
        quietSaid = true;
        emit({ event: "quiet" });
      }, limits.quiet);
    };

    /** Take every open card down: none can be answered after. */
    const dropCards = () => {
      const open = [...cards.keys()];
      cards.clear();
      if (ready) for (const card of open) on({ event: "card-gone", card });
    };

    const wait = (ms) => Promise.race([closed, new Promise((done) => setTimeout(done, ms).unref())]);
    /** End the program, a step at a time until it is gone: ask, ask again, then make it. */
    let stopping = null;
    const stopProgram = () =>
      (stopping ??= (async () => {
        for (const [signal, ms] of [["SIGINT", limits.endInt], ["SIGTERM", limits.endTerm], ["SIGKILL", limits.endKill]]) {
          if (finished) return;
          child.kill(signal);
          await wait(ms);
        }
      })());
    let ending = null;
    /** End the chat as she asks: her cards go, a reply under way is interrupted first, then the program is ended. */
    const end = () =>
      (ending ??= (async () => {
        code ??= "asked";
        dropCards();
        clearTimeout(quietTimer);
        if (!finished && answering()) {
          control({ subtype: "interrupt", cancel_queued: true });
          const deadline = Date.now() + limits.endInterrupt;
          while (!finished && answering() && Date.now() < deadline) await sleep(10);
        }
        await stopProgram();
        return closed;
      })());
    const fault = (why) => {
      if (code !== null || finished) return;
      code = why;
      clearTimeout(quietTimer);
      dropCards();
      void stopProgram();
    };

    const finish = () => {
      if (finished) return;
      code ??= ready ? "ended" : "start";
      clearTimeout(quietTimer);
      clearTimeout(stopTimer);
      clearTimeout(signOutTimer);
      clearTimeout(readyTimer);
      dropCards();
      jobs = [];
      // What was never read is given back, as words a Stop threw out are.
      if (ready) for (const message of unread) on({ event: "message", message, state: "dropped" });
      unread.clear();
      turnOpen = false;
      unsaid = false;
      finished = true;
      settle(code);
      if (!ready) reject(Object.assign(new ChatFault(code), code === "settings" && differs ? { differs } : {}));
    };

    const run = {
      pid: child.pid,
      get answering() {
        return answering();
      },
      /** Whether it has begun to end, asked or on a fault: closed comes once the program has gone. */
      get ending() {
        return code !== null;
      },
      get refusals() {
        return refusals;
      },
      closed,
      end,
      answer(card, given) {
        const open = cards.get(card);
        const answers = open && !finished && code === null ? answersFor(open.shown, given) : null;
        if (!answers) return "request";
        cards.delete(card);
        answered.add(open.toolId);
        write({ type: "control_response", response: { subtype: "success", request_id: card, response: { behavior: "allow", updatedInput: { questions: open.questions, answers } } } });
        quietSaid = false;
        arm();
        return "";
      },
      dismiss(card) {
        if (!cards.has(card) || finished || code !== null) return "request";
        cards.delete(card);
        respond(card, { behavior: "deny", message: CLOSED });
        quietSaid = false;
        arm();
        return "";
      },
      /** Stop the reply under way, and throw out her words still waiting. A background job goes on. */
      stop() {
        if (finished || code !== null || !answering()) return;
        control({ subtype: "interrupt", cancel_queued: true });
        // Whatever is under way now must go: a turn by its result, words only waiting by being thrown out or begun. A program that does
        // neither is ended. Words she sends after this are not waited for.
        stopWaits = { turn: turnOpen || unsaid, messages: new Set(unread) };
        clearTimeout(stopTimer);
        stopTimer = setTimeout(() => fault("time"), limits.stop);
      },
      stopJob(job) {
        if (finished || code !== null || !jobs.includes(job)) return "request";
        control({ subtype: "stop_task", task_id: job });
        return "";
      },
      say(message, words) {
        if (finished || code !== null) return false;
        unread.add(message);
        quietSaid = false;
        write({ type: "user", message: { role: "user", content: [{ type: "text", text: words }] }, parent_tool_use_id: null, uuid: message, client_composed: true });
        arm();
        return true;
      }
    };

    const becomeReady = () => {
      if (ready || !hookSeen || !settingsSeen || code !== null) return;
      ready = true;
      clearTimeout(readyTimer);
      resolve(run);
    };

    /** Check 6: the word the lock's own hook prints, and the settings in effect. */
    const starting = (line) => {
      if (line.type === "system" && line.subtype === "hook_response" && line.hook_event === "SessionStart") {
        if (line.outcome === "success" && line.stdout === `${LOCK_LIVE}\n`) hookSeen = true;
        else hookWrong = true;
      } else if (line.type === "control_response" && line.response?.request_id === settingsAsked) {
        const got = line.response.response;
        const clean = line.response.subtype === "success" && isObject(got) && (got.errors == null || (Array.isArray(got.errors) && got.errors.length === 0));
        const only = clean && Array.isArray(got.sources) && got.sources.length === 1 && got.sources[0]?.source === "flagSettings";
        if (!only || !isDeepStrictEqual(got.sources[0].settings, want) || !isDeepStrictEqual(got.effective, want)) {
          differs = settingsDiffer(line.response, want);
          fault("settings");
          return;
        }
        settingsSeen = true;
      }
      becomeReady();
    };

    const streamed = (line) => {
      const event = line.event ?? {};
      const message = line.api_message_id ?? event.message?.id ?? streaming;
      if (event.type === "message_start") streaming = event.message?.id ?? message;
      else if (event.type === "content_block_start" && event.content_block?.type === "text") {
        open = { id: `b${++made}`, message, index: event.index, whole: false, gone: false };
        blocks.push(open);
      } else if (event.type === "content_block_delta" && event.delta?.type === "text_delta") {
        if (open && open.message === message && open.index === event.index) emit({ event: "text", block: open.id, add: String(event.delta.text ?? "") });
      } else if (event.type === "content_block_stop") {
        if (open && open.index === event.index) open = null;
      } else if (event.type === "message_stop" && line.abandoned_blocks) {
        const { api_message_id: of, from_block_index: from } = line.abandoned_blocks;
        for (const block of blocks) {
          if (block.message !== of || !(block.index >= from) || block.gone) continue;
          block.gone = true;
          emit({ event: "text-gone", block: block.id });
        }
        open = null;
      }
    };

    const respond = (requestId, response) => write({ type: "control_response", response: { subtype: "success", request_id: requestId, response } });

    /** A request of the program's: a card is kept and shown, and everything else refused. */
    const requested = (line) => {
      const request = line.request ?? {};
      if (request.subtype !== "can_use_tool") {
        write({ type: "control_response", response: { subtype: "error", request_id: line.request_id, error: NOT_IN_CHAT } });
        return;
      }
      if (request.tool_name !== "AskUserQuestion") {
        refusals += 1;
        respond(line.request_id, { behavior: "deny", message: HOST_REFUSED });
        return;
      }
      const shown = cardOf(request.input);
      if (!shown) {
        respond(line.request_id, { behavior: "deny", message: NOT_SHOWN });
        return;
      }
      cards.set(line.request_id, { toolId: request.tool_use_id, questions: request.input.questions, shown });
      asked.add(request.tool_use_id);
      clearTimeout(quietTimer);
      emit({ event: "card", card: line.request_id, questions: shown });
    };

    /** Who answered: a card's result that is not an error must say her own click, and be of a card this run answered. */
    const results = (line) => {
      for (const block of Array.isArray(line.message?.content) ? line.message.content : []) {
        if (block?.type !== "tool_result" || !asked.delete(block.tool_use_id) || block.is_error) continue;
        const meta = (Array.isArray(line.tool_result_meta) ? line.tool_result_meta : []).find((entry) => entry?.id === block.tool_use_id);
        if (meta?.permission_decision?.source !== "user_temporary" || !answered.has(block.tool_use_id)) fault("card-source");
      }
    };

    const reply = (line) => {
      if (line.api_error) {
        trouble.apiError = line.api_error;
        const resets = line.api_error_params?.rate_limit_info?.resetsAt;
        if (line.api_error === "usage_limit_reached" && resets) trouble.resetsAt = resets;
      }
      if (line.message?.model === "<synthetic>" || !Array.isArray(line.message?.content)) return;
      for (const block of line.message.content) {
        if (block?.type === "tool_use" && block.name === "AskUserQuestion") asked.add(block.id);
        if (block?.type !== "text" || typeof block.text !== "string") continue;
        if (open && !open.whole && !open.gone && open.message === line.message.id) {
          open.whole = true;
          emit({ event: "text-whole", block: open.id, text: block.text });
        } else emit({ event: "text-whole", block: `b${++made}`, text: block.text });
      }
    };

    const ended = (line) => {
      let how = "done";
      const api = line.api_error ?? trouble.apiError;
      if (signingOut) how = "signed-out";
      else if (line.is_error === true) {
        if (String(line.terminal_reason ?? "").startsWith("aborted_")) how = "stopped";
        else if (api === "usage_limit_reached" || trouble.limited) how = "limit";
        else if (line.api_error_status === 401 || api === "no_credential") how = "signed-out";
        else if (api === "connection_failed") how = "offline";
        else how = "failed";
      }
      const resets = how === "limit" && trouble.resetsAt ? { resetsAt: trouble.resetsAt } : {};
      turnOpen = false;
      unsaid = false;
      signingOut = false;
      trouble = {};
      streaming = null;
      open = null;
      blocks.length = 0;
      if (stopWaits) stopWaits.turn = false;
      clearTimeout(signOutTimer);
      dropCards();
      emit({ event: "turn-end", code: how, ...resets });
    };

    const lifecycle = ({ command_uuid: message, state }) => {
      if (!unread.has(message)) return;
      if (state === "queued") {
        if (turnOpen || unread.size > 1) emit({ event: "message", message, state: "next" });
      } else if (state === "started") {
        unread.delete(message);
        unsaid = true;
        emit({ event: "message", message, state: "read" });
      } else if (state === "cancelled") {
        unread.delete(message);
        emit({ event: "message", message, state: "dropped" });
      }
    };

    const read = (line) => {
      if (!ready) {
        starting(line);
        return;
      }
      if (line.type === "system" && line.subtype === "api_retry") {
        // A sign-in that has failed twice is not waited out (R16); a retry is not something new.
        if (line.error_status === 401 && line.attempt >= 2 && !signingOut) {
          signingOut = true;
          control({ subtype: "interrupt", cancel_queued: true });
          signOutTimer = setTimeout(() => void stopProgram(), limits.stop);
        }
        return;
      }
      quietSaid = false;
      if (line.type === "control_request") requested(line);
      else if (line.type === "control_cancel_request") {
        if (cards.delete(line.request_id)) emit({ event: "card-gone", card: line.request_id });
      } else if (line.type === "control_response") {
        // An interrupt's answer names the waiting words it threw out.
        for (const message of line.response?.response?.cancelled ?? []) {
          if (unread.delete(message)) emit({ event: "message", message, state: "dropped" });
        }
      } else if (line.type === "user") results(line);
      else if (line.type === "system" && line.subtype === "background_tasks_changed") {
        jobs = (Array.isArray(line.tasks) ? line.tasks : []).map((task) => task?.task_id).filter(filled);
        emit({ event: "jobs", jobs: [...jobs] });
      } else if (line.type === "command_lifecycle") lifecycle(line);
      else if (line.type === "system" && line.subtype === "init") {
        const why = initFault(line, expect);
        if (why) {
          fault(why);
          return;
        }
        turnOpen = true;
        const by = unsaid ? "her" : "job";
        unsaid = false;
        emit({ event: "turn", by });
      } else if (line.type === "stream_event") {
        if (!line.parent_tool_use_id) streamed(line);
      } else if (line.type === "assistant") {
        if (!line.parent_tool_use_id) reply(line);
      } else if (line.type === "rate_limit_event") {
        if (line.rate_limit_info?.status === "rejected") {
          trouble.limited = true;
          trouble.resetsAt = line.rate_limit_info.resetsAt;
        }
      } else if (line.type === "result") ended(line);
      // What a Stop asked for has happened once nothing it waits for is left.
      if (stopWaits && !stopWaits.turn && ![...stopWaits.messages].some((message) => unread.has(message))) {
        stopWaits = null;
        clearTimeout(stopTimer);
      }
      arm();
    };

    const take = (text) => {
      if (finished || !text.trim()) return;
      let line = null;
      if (Buffer.byteLength(text) <= LINE_MOST) {
        try {
          line = JSON.parse(text);
        } catch (e) {
          // Not a line of the program's.
        }
      }
      if (!isObject(line)) {
        fault("report");
        return;
      }
      // A line in a shape no one foresaw ends the chat as any line that is not the program's: it never takes the host with it.
      try {
        read(line);
      } catch (e) {
        fault("report");
      }
    };

    let buffer = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf("\n")) >= 0) {
        const text = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        take(text);
      }
      if (buffer.length > LINE_MOST / 4 && Buffer.byteLength(buffer) > LINE_MOST) {
        buffer = "";
        fault("report");
      }
    });
    child.stdout.on("error", () => {});
    child.stdin.on("error", () => {});
    child.on("error", () => {
      if (child.pid === undefined) finish();
    });
    child.on("exit", () => {
      // The last lines may still be in the pipe; a program of its own that it left may hold the pipe open for good.
      const drain = setTimeout(() => {
        child.stdout.destroy();
        finish();
      }, DRAIN_MS);
      const drained = () => {
        clearTimeout(drain);
        finish();
      };
      if (child.stdout.readableEnded) drained();
      else child.stdout.once("end", drained);
    });

    // A wait that runs out says nothing of the program: a hook that ran and did not say the word does.
    readyTimer = setTimeout(() => fault(hookWrong && !hookSeen ? "session-start" : "time"), limits.ready);
    // The app closing does not wait a start out. A run that is ready is ended by end() instead.
    const giveUp = () => {
      if (!ready) fault("ended");
    };
    if (signal?.aborted) giveUp();
    signal?.addEventListener("abort", giveUp, { once: true });
    void closed.then(() => signal?.removeEventListener("abort", giveUp));
    control({ subtype: "get_settings" }, settingsAsked);
  });
}

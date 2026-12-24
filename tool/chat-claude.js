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

/** Every time limit of her chat, in ms (plan part 1, Time limits). */
export const CHAT_LIMITS = Object.freeze({
  version: 10000, git: 10000, sign: 30000, auth: 30000, app: 60000, ready: 15000, quiet: 20000, stop: 10000,
  endInterrupt: 3000, endInt: 5000, endTerm: 5000, endKill: 2000, selfTest: 90000, other: 15000, sweep: 3600000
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

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const realOrNull = (path) => {
  try {
    return typeof path === "string" ? realpathSync.native(path) : null;
  } catch (e) {
    return null;
  }
};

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

/** Start Claude Code for her chat, `program` with `args` and the whole environment `env` in `cwd`, and give its run once the
    settings in effect are the lock given (check 6); else reject with a ChatFault, the program ended. `expect` is { id, folder,
    version, skill, apiKeySource = "none" }, what each turn's report must say. `on(event)` is given what the window is shown, each
    { event, … } without the chat's id and without words.

    The run: { pid, answering, say(message, words), end(), closed }, `closed` resolving with "asked" or the code of the fault it
    ended by. Its stderr is never read. */
export function startClaude({ program, args, env, cwd, lock, expect, on = () => {}, limits: given = {}, spawn = nodeSpawn }) {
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

    // Claude's words.
    const blocks = [];
    let made = 0;
    let streaming = null;
    let open = null;

    // Time.
    let quietTimer = null;
    let quietSaid = false;
    let stopTimer = null;
    let readyTimer = null;
    let hookSeen = false;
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
      if (finished || code !== null || quietSaid || !answering()) return;
      quietTimer = setTimeout(() => {
        quietSaid = true;
        emit({ event: "quiet" });
      }, limits.quiet);
    };

    const wait = (ms) => Promise.race([closed, new Promise((done) => setTimeout(done, ms).unref())]);
    /** End the program: ask, then make it. */
    const stopProgram = async () => {
      if (finished) return;
      child.kill("SIGINT");
      await wait(limits.endInt);
      if (finished) return;
      child.kill("SIGKILL");
      await wait(limits.endKill);
    };
    const end = async () => {
      code ??= "asked";
      await stopProgram();
      return closed;
    };
    const fault = (why) => {
      if (code !== null || finished) return;
      code = why;
      clearTimeout(quietTimer);
      void stopProgram();
    };

    const finish = () => {
      if (finished) return;
      code ??= ready ? "ended" : "start";
      clearTimeout(quietTimer);
      clearTimeout(stopTimer);
      clearTimeout(readyTimer);
      // What was never read is given back, as words a Stop threw out are.
      if (ready) for (const message of unread) on({ event: "message", message, state: "dropped" });
      unread.clear();
      turnOpen = false;
      unsaid = false;
      finished = true;
      settle(code);
      if (!ready) reject(new ChatFault(code));
    };

    const run = {
      pid: child.pid,
      get answering() {
        return answering();
      },
      closed,
      end,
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
      } else if (line.type === "control_response" && line.response?.request_id === settingsAsked) {
        const got = line.response.response;
        const clean = line.response.subtype === "success" && isObject(got) && (got.errors == null || (Array.isArray(got.errors) && got.errors.length === 0));
        const only = clean && Array.isArray(got.sources) && got.sources.length === 1 && got.sources[0]?.source === "flagSettings";
        if (!only || !isDeepStrictEqual(got.sources[0].settings, want) || !isDeepStrictEqual(got.effective, want)) {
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

    const reply = (line) => {
      if (line.api_error) {
        trouble.apiError = line.api_error;
        const resets = line.api_error_params?.rate_limit_info?.resetsAt;
        if (line.api_error === "usage_limit_reached" && resets) trouble.resetsAt = resets;
      }
      if (line.message?.model === "<synthetic>" || !Array.isArray(line.message?.content)) return;
      for (const block of line.message.content) {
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
      clearTimeout(stopTimer);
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
          stopTimer = setTimeout(() => void stopProgram(), limits.stop);
        }
        return;
      }
      quietSaid = false;
      if (line.type === "command_lifecycle") lifecycle(line);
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
      read(line);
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

    readyTimer = setTimeout(() => fault(hookSeen ? "settings" : "session-start"), limits.ready);
    control({ subtype: "get_settings" }, settingsAsked);
  });
}

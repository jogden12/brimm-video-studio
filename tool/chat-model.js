// The model her chat's self-test answers with (chat-selftest.js, L5): the Messages API on 127.0.0.1, answering from a script. It is
// also the "proxy" the self-test names, so every other host Claude Code tries to reach is refused. It writes nothing to disk, and
// nothing it is sent leaves it.
import { createServer } from "node:http";

const ERRORS = { 400: "invalid_request_error", 401: "authentication_error", 403: "permission_error", 429: "rate_limit_error", 500: "api_error", 529: "overloaded_error" };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** The chat's own requests, as against Claude Code's side requests (a title, say): they offer tools, or carry its main prompt. */
function isMain(body) {
  if (!body || typeof body !== "object" || body.max_tokens <= 1) return false;
  if (Array.isArray(body.tools) && body.tools.length > 0) return true;
  return /You are Claude Code|Claude Agent SDK/.test(JSON.stringify(body.system || ""));
}

/** Start the model on `script`, the replies to the chat's own requests in order, and give { url, requests, close() }. A reply is
    { text } or { content: [{ type: "text", text } | { type: "tool_use", name, input, id? } | { type: "thinking", thinking }] },
    with stop_reason?, delayMs, chunk (characters a delta, 40), chunkDelayMs and hang (begun and never finished); or
    { error: status, message?, headers?, times: 1 | n | "all" }. `requests` holds each { n, method, url, kind, body }, kind being
    "main", "side", "count" or "other". */
export async function startModel(script = []) {
  const replies = script.map((reply) => ({ ...reply }));
  const requests = [];
  let n = 0;

  const send = async (res, body, reply, id) => {
    const content = reply.content ?? [{ type: "text", text: reply.text ?? "" }];
    const blocks = content.map((block, i) => (block.type === "tool_use" ? { id: `toolu_standin_${id}_${i}`, input: {}, ...block } : block));
    const stop = reply.stop_reason ?? (blocks.some((block) => block.type === "tool_use") ? "tool_use" : "end_turn");
    const message = { id: `msg_standin_${id}`, type: "message", role: "assistant", model: body?.model || "stand-in", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } };
    if (!body?.stream) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ...message, content: blocks, stop_reason: stop }));
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", "request-id": `req_standin_${id}` });
    const event = (type, data) => {
      if (!res.destroyed) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    };
    event("message_start", { message });
    for (const [index, block] of blocks.entries()) {
      const [start, key, deltaType, whole] = block.type === "tool_use" ? [{ ...block, input: {} }, "partial_json", "input_json_delta", JSON.stringify(block.input)]
        : block.type === "thinking" ? [{ type: "thinking", thinking: "", signature: "" }, "thinking", "thinking_delta", block.thinking]
          : [{ type: "text", text: "" }, "text", "text_delta", block.text];
      event("content_block_start", { index, content_block: start });
      const size = reply.chunk || 40;
      for (let at = 0; at < whole.length && !res.destroyed; at += size) {
        if (reply.chunkDelayMs) await sleep(reply.chunkDelayMs);
        event("content_block_delta", { index, delta: { type: deltaType, [key]: whole.slice(at, at + size) } });
      }
      if (block.type === "thinking") event("content_block_delta", { index, delta: { type: "signature_delta", signature: "c3RhbmQtaW4=" } });
      if (reply.hang) return;
      event("content_block_stop", { index });
    }
    event("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } });
    event("message_stop", {});
    res.end();
  };

  const answer = async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let body = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch (e) {
      // Not JSON: a side request with no body to read.
    }
    const json = (status, value, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", "request-id": `req_standin_${n}`, ...headers });
      res.end(JSON.stringify(value));
    };
    // Asked as a proxy for another host.
    if (!req.url.startsWith("/")) return json(403, {});
    const path = req.url.split("?")[0];
    const kind = path === "/v1/messages/count_tokens" ? "count" : path !== "/v1/messages" ? "other" : isMain(body) ? "main" : "side";
    requests.push({ n: ++n, method: req.method, url: req.url, kind, body });
    if (kind === "count") return json(200, { input_tokens: 100 });
    if (kind === "other") return json(200, {});
    if (kind === "side") return send(res, body, { text: '{"title":"Made-up title"}' }, n);
    let reply = replies[0];
    if (!reply) reply = { text: "[stand-in: the script has ended]" };
    else if (reply.error && reply.times === "all") { /* stays */ } else if (reply.error && reply.times > 1) reply.times -= 1;
    else replies.shift();
    if (reply.delayMs) await sleep(reply.delayMs);
    if (reply.error) return json(reply.error, { type: "error", error: { type: ERRORS[reply.error] || "api_error", message: reply.message || `Stand-in error ${reply.error}` } }, reply.headers || {});
    return send(res, body, reply, n);
  };

  const server = createServer((req, res) => {
    res.on("error", () => {});
    answer(req, res).catch(() => res.destroy());
  });
  server.on("connect", (req, socket) => {
    socket.on("error", () => {});
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  });
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", done);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((done) => {
      server.closeAllConnections();
      server.close(() => done());
    })
  };
}

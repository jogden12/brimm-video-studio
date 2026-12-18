// `--json` on any command of edit.js (library window design 5.2, plan L1 Task 2): what the command would have said, as one line of JSON,
// { ok, code, words, ask }, for the library window to read. Lines for Claude are left out, and a card, or `app`'s question of the video's
// name, is the reply's `ask`. The exit code stays the command's own. No test here runs HyperFrames, the app, HeyGen or `claude`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HELP, editMain } from "../edit.js";
import { jsonReply, takeJson } from "../json-reply.js";
import { NAME_ASK } from "../project-names.js";
import { writeSettings } from "../settings.js";
import { FOLDER, reread } from "./episodes.js";
import { episode } from "./phase4.js";

const STAND_IN = fileURLToPath(new URL("./stand-ins/hyperframes.mjs", import.meta.url));
const GUIDANCE = fileURLToPath(new URL("./fixtures/hyperframes-0.8.208/init/CLAUDE.md", import.meta.url));
const AT = "2026-10-20T15:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: AT, private: "no" };
const RAW = { version: 3, kind: "raw", answer: ANSWERED };

/** Run edit.js by its deps: { code, said }, each line it said. */
async function on(deps, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...deps, say: (line) => said.push(line) });
  return { code, said };
}
/** The one line a `--json` run says, read: it fails unless exactly one line was said and it is { ok, code, words, ask }. */
function replyOf(r) {
  assert.equal(r.said.length, 1, `one line: ${JSON.stringify(r.said)}`);
  const reply = JSON.parse(r.said[0]);
  assert.deepEqual(Object.keys(reply), ["ok", "code", "words", "ask"]);
  assert.equal(reply.code, r.code, "the reply's code is the run's own");
  assert.equal(reply.ok, r.code === 0);
  return reply;
}
/** What the stand-in for HyperFrames' command line wrote down of each run of it. */
function runsOf(t) {
  const log = join(t.home, "hyperframes-stand-in.log");
  return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
}

describe("jsonReply: a command's lines as one reply", () => {
  it("drops For Claude: lines, keeps the rest in order, ok only for code 0", () => {
    assert.deepEqual(jsonReply(["Opened X.", "For Claude: do Y"], 0), { ok: true, code: 0, words: ["Opened X."], ask: null });
    assert.deepEqual(jsonReply(["One.", "For Claude: run Z", "Two.", "Three."], 1), { ok: false, code: 1, words: ["One.", "Two.", "Three."], ask: null });
    assert.deepEqual(jsonReply([], 2), { ok: false, code: 2, words: [], ask: null });
  });
  it("turns a printed card into ask", () => {
    const card = { questions: [{ question: "What next for Pricing talk?", options: [{ label: "Open it in HyperFrames" }, { label: "Not now" }] }] };
    for (const prefix of ["Next card: ", "Prompt card: ", "    Card: "]) {
      const reply = jsonReply(["Before.", `${prefix}${JSON.stringify(card)}`, "After."], 0);
      assert.deepEqual(reply, { ok: true, code: 0, words: ["Before.", "After."], ask: card }, prefix);
    }
  });
  it("turns app's name question into ask", () => {
    assert.deepEqual(jsonReply([NAME_ASK], 0), { ok: true, code: 0, words: [], ask: { question: NAME_ASK } });
  });
});

describe("takeJson: --json taken out of a command's words", () => {
  it("says whether --json was given, and gives the words without it", () => {
    assert.deepEqual(takeJson(["which", "nobody", "--json"]), { argv: ["which", "nobody"], json: true });
    assert.deepEqual(takeJson(["--json", "guide", "ops"]), { argv: ["guide", "ops"], json: true });
    assert.deepEqual(takeJson(["which", "nobody"]), { argv: ["which", "nobody"], json: false });
  });
});

describe("editMain --json", () => {
  it("turns app's name question into ask", async () => {
    const { t, found } = episode({ ...RAW, name: { text: "Pricing talk", placeholder: true } });
    writeSettings(t.home, { app: "hyperframes" });
    t.ctx.deps.app = { cli: STAND_IN, node: process.execPath, guidance: GUIDANCE };
    const r = await on(t.ctx.deps, "app", FOLDER, "--json");
    const reply = replyOf(r);
    assert.equal(r.code, 0);
    assert.deepEqual(reply.ask, { question: NAME_ASK });
    assert.ok(!reply.words.includes(NAME_ASK));
    // It claims, opens and starts nothing.
    assert.deepEqual([reread(found).rev, reread(found).app, t.waits, t.started, runsOf(t)], [1, undefined, [], [], []]);
    t.done();
  });
  it("prints exactly one line through editMain, for a refusal and for no settings", async () => {
    const { t } = episode(RAW);
    const plain = await on(t.ctx.deps, "which", "nobody");
    const refused = await on(t.ctx.deps, "which", "nobody", "--json");
    const reply = replyOf(refused);
    assert.equal(refused.code, plain.code);
    assert.notEqual(refused.code, 0);
    assert.deepEqual(reply.words, plain.said);
    // --json never reaches the command's words: `free` takes no flag, and would say the help for one.
    t.ctx.deps.running = () => false;
    const freed = replyOf(await on(t.ctx.deps, "free", FOLDER, "--json"));
    assert.ok(!freed.words.includes(HELP), JSON.stringify(freed));
    t.done();
    // A home with no settings: one line, code 2.
    const dir = mkdtempSync(join(tmpdir(), "brimm-json-"));
    const home = join(dir, "home");
    mkdirSync(home, { recursive: true });
    const bare = await on({ home, env: {} }, "episodes", "--json");
    const none = replyOf(bare);
    assert.equal(none.code, 2);
    assert.equal(none.words.length, 1);
    assert.match(none.words[0], /^This Mac is not set up for episodes yet\./);
    rmSync(dir, { recursive: true, force: true });
  });
  it("says the help as one line for no command, and ends 2", async () => {
    const { t } = episode(RAW);
    const reply = replyOf(await on(t.ctx.deps, "--json"));
    assert.deepEqual([reply.code, reply.words], [2, [HELP]]);
    t.done();
  });
  it("run as a program, says a refused home as one line too, and ends 2", () => {
    const EDIT_JS = fileURLToPath(new URL("../edit.js", import.meta.url));
    const run = (...argv) => spawnSync(process.execPath, [EDIT_JS, ...argv], { env: { ...process.env, BRIMM_VIDEO_HOME: "not-a-whole-path", CLAUDECODE: "" }, encoding: "utf8" });
    const json = run("episodes", "--json");
    assert.equal(json.status, 2);
    const lines = json.stdout.split("\n").filter(Boolean);
    assert.equal(lines.length, 1);
    assert.deepEqual(JSON.parse(lines[0]), { ok: false, code: 2, words: ["BRIMM_VIDEO_HOME must be a whole path: not-a-whole-path."], ask: null });
    const plain = run("episodes");
    assert.deepEqual([plain.status, plain.stdout], [2, "BRIMM_VIDEO_HOME must be a whole path: not-a-whole-path.\n"]);
  });
  it("leaves a run without --json as it was", async () => {
    const { t } = episode(RAW);
    const r = await on(t.ctx.deps, "which", "nobody");
    assert.ok(r.said.length >= 1);
    assert.throws(() => JSON.parse(r.said[0]));
    t.done();
  });
});

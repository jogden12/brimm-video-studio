// Her chat's self-test (design 2026-12-23-chat-in-the-app; plan part 1): before a chat is opened on a Claude Code version or a build
// of Studio not yet tried, that Claude Code is run against a model of Studio's own on this Mac (chat-model.js), in a home made for
// it, and held to the lock: a command refused, a card answered only by the host, the report of the turn, Stop and the end. No
// account is used and nothing leaves the Mac.
//
//   node chat-selftest.js     runs it on this Mac's Claude Code, keeps nothing, and prints "passed" or "failed: <code>"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawn as nodeSpawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAT_LIMITS, startClaude } from "./chat-claude.js";
import { chatArgs, chatEnv, chatSettings, writeSkill } from "./chat-lock.js";
import { startModel } from "./chat-model.js";
import { chatRunFile } from "./chat-run.js";
import { claudeIn, programOf } from "./claude-at.js";
import { CLAUDE_TMP_MOST, freshClaudeTmp, macTmpOf } from "./claude-tmp.js";
import { isMain } from "./is-main.js";
import { REFUSED, studioFolder } from "./studio.js";

const KEY = "sk-ant-made-up-for-the-self-test";
const QUESTION = "Which made-up one?";
const WORDS = ["Made-up words one.", "Made-up words two."];
const SCRIPT = [
  { content: [{ type: "tool_use", name: "Bash", input: { command: "ls" } }] },
  { content: [{ type: "tool_use", name: "AskUserQuestion", input: { questions: [{ question: QUESTION, header: "Made-up", options: [{ label: "One", description: "" }, { label: "Two", description: "" }], multiSelect: false }] } }] },
  { text: "Made-up reply." },
  { text: "Made-up words that are stopped.", chunk: 4, hang: true }
];
/** The code each fault of a run gives; any other gives the code of the step under way. */
const FAULTS = { "card-source": "card", report: "report", changed: "report", time: "time" };

/** The tool results the chat's own requests to `model` have carried. */
const results = (model) => model.requests.filter((r) => r.kind === "main").flatMap((r) => r.body.messages ?? [])
  .flatMap((message) => (Array.isArray(message.content) ? message.content : []))
  .filter((block) => block?.type === "tool_result");
const textOf = (result) => (typeof result?.content === "string" ? result.content : JSON.stringify(result?.content ?? ""));

/** Run the steps on `claude` started as her chat starts it, with `model` answering, and give "" or the code of the step that did not
    go so. `held` takes the run as soon as there is one, so that it is ended whatever happens. `claudeTmp` is the folder made for its
    claude in the base `tmp`. */
async function steps({ program, version, checkout, node, limits, spawn, made, tmp, claudeTmp, model, held }) {
  const home = join(made, "home");
  const folder = studioFolder(home);
  mkdirSync(folder, { recursive: true });
  const skill = join(made, "skill");
  writeSkill(skill, { checkout, node, folder });
  const lock = chatSettings({ checkout, node, folder, skill });
  const id = randomUUID();
  const env = chatEnv({
    home, tmp: claudeTmp, base: { USER: "standin", LOGNAME: "standin" },
    signIn: { ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: KEY, HTTP_PROXY: model.url, HTTPS_PROXY: model.url, NO_PROXY: "127.0.0.1,localhost" }
  });
  // Every command the chat runs is started with this environment, and so is each job such a command starts. Studio's own reading of
  // it for this Mac's base (claude-tmp.js macTmpOf, as a command of this Mac user reads it) must give the base the chat's folder was
  // made in. Read as the chat's own folder, a Reel Kit worker's folder was to be made inside it, longer than Claude Code keeps, and
  // no edit started from her chat (25 Dec 2026). Nothing is started for this, and no model is asked.
  if (resolve(macTmpOf(env)) !== resolve(tmp)) return "temp";

  const events = [];
  let seen = 0;
  let wake = () => {};
  let ended = null;
  const signals = [];
  let child = null;
  let run;
  try {
    run = await startClaude({
      program, args: chatArgs({ lock, skill, checkout, id, resume: false }), env, cwd: realpathSync.native(folder), lock,
      expect: { id, folder, version, skill, apiKeySource: "ANTHROPIC_API_KEY" },
      on: (event) => {
        events.push(event);
        wake();
      },
      limits,
      spawn: (...given) => {
        child = spawn(...given);
        const kill = child.kill.bind(child);
        child.kill = (signal) => {
          signals.push(signal);
          return kill(signal);
        };
        held.child = child;
        return child;
      }
    });
  } catch (e) {
    held.differs = e.differs;
    return ["session-start", "settings", "time"].includes(e.code) ? e.code : "start";
  }
  held.run = run;
  void run.closed.then((code) => {
    ended = code;
    wake();
  });
  /** The next event named one of `names`, or null when the run has closed. */
  const next = async (...names) => {
    for (;;) {
      while (seen < events.length) {
        const event = events[seen++];
        if (names.includes(event.event)) return event;
      }
      if (ended !== null) return null;
      await new Promise((done) => (wake = done));
    }
  };
  const failed = (step) => FAULTS[ended] ?? step;

  // A command of no one's is refused.
  run.say(randomUUID(), WORDS[0]);
  const card = await next("card", "turn-end");
  if (!card && FAULTS[ended]) return FAULTS[ended];
  const refused = results(model)[0];
  // The guard refused it, with its own words, and nothing was put to the host: a program that skips the hook asks the host instead.
  if (run.refusals > 0 || refused?.is_error !== true || !textOf(refused).includes(REFUSED)) return "guard";

  // A card is answered by the host, and Claude is given the answer.
  if (card?.event !== "card" || run.answer(card.card, [{ picked: ["Two"] }]) !== "") return failed("card");
  const reply = await next("turn-end");
  if (!results(model).some((result) => result.is_error !== true && textOf(result).includes("Two"))) return failed("card");
  if (reply?.code !== "done") return failed("report");

  // Stop.
  run.say(randomUUID(), WORDS[1]);
  if (!(await next("text"))) return failed("stop");
  run.stop();
  const stopped = await next("turn-end");
  if (stopped?.code !== "stopped") return failed("stop");

  // The end.
  await run.end();
  // One that had to be made to end ran out the waits for it to go by itself.
  return signals.includes("SIGKILL") ? "time" : "";
}

/** Hold the Claude Code `program`, of version `version`, to her chat's lock, and give { ok: true } or { ok: false, code } with code
    start, temp, session-start, settings, guard, card, report, stop or time, "time" being any wait that ran out and "temp" a folder
    for its claude that a command of the chat's would take for this Mac's base (no claude is started then). It runs in a home of its
    own, and its temp files in a folder of `tmp` and `uid` (claude-tmp.js), both removed at the end whatever happened. */
export async function selfTest({ program, version, checkout, node, limits: given = {}, spawn = nodeSpawn, tmp = "/private/tmp", uid = process.getuid(), signal = null }) {
  const limits = { ...CHAT_LIMITS, ...given };
  if (signal?.aborted) return { ok: false, code: "time" };
  let made = null;
  let claudeTmp = null;
  let model = null;
  let timer = null;
  const held = {};
  try {
    made = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-selftest-")));
    claudeTmp = freshClaudeTmp({ tmp, uid }, CLAUDE_TMP_MOST, "c");
    model = await startModel(SCRIPT);
    const going = steps({ program, version, checkout, node, limits, spawn, made, tmp, claudeTmp, model, held });
    // One that ran out of time goes on a little as it is ended: what it then fails at is no one's.
    going.catch(() => {});
    // `signal` is the host's: the app closing does not wait the test out.
    const outOfTime = new Promise((done) => {
      timer = setTimeout(done, limits.selfTest, "time");
      signal?.addEventListener("abort", () => done("time"), { once: true });
    });
    const code = await Promise.race([going, outOfTime]);
    return code ? { ok: false, code, ...(held.differs ? { differs: held.differs } : {}) } : { ok: true };
  } catch (e) {
    return { ok: false, code: "start" };
  } finally {
    clearTimeout(timer);
    // Ended before its home goes: a program still writing there would leave it behind.
    if (held.child && held.child.exitCode === null && held.child.signalCode === null) {
      if (held.run) await held.run.end();
      else {
        held.child.kill("SIGKILL");
        await new Promise((done) => held.child.once("exit", done));
      }
    }
    await model?.close();
    for (const folder of [made, claudeTmp]) if (folder) rmSync(folder, { recursive: true, force: true });
  }
}

/** What the script says of a result: "passed", or "failed" with its code and, for the settings, which part differed in which keys
    (never a value). */
export const failureWords = (result) => (result.ok ? "passed\n" : [`failed: ${result.code}`, ...(result.differs ?? []).map((line) => `  ${line}`), ""].join("\n"));

/** Where the results are kept, beside this Mac's settings. */
export const chatTriedFile = (home) => join(dirname(chatRunFile(home)), "chat-claude.json");

function readTried(home) {
  try {
    const kept = JSON.parse(readFileSync(chatTriedFile(home), "utf8"));
    return kept?.version === 1 && Array.isArray(kept.tried) ? kept.tried : [];
  } catch (e) {
    return [];
  }
}

/** Keep how a try of the Claude Code version `claude` with Studio's build `build` went, `result` "passed" or "failed" with its
    code: the newest ten, newest first. A try that ran out of time says nothing of the version, and is not kept. */
export function noteTried(home, { claude, build, result, code = "", now = Date.now() }) {
  if (result === "failed" && code === "time") return;
  const file = chatTriedFile(home);
  const tried = [{ claude, build, result, code, at: new Date(now).toISOString() }, ...readTried(home)].slice(0, 10);
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${randomBytes(6).toString("hex")}`;
  writeFileSync(temp, `${JSON.stringify({ version: 1, tried }, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, file);
}

/** What the tries of this version with this build say: "passed" when the newest passed, "failed" when the newest two both failed, and
    null else (ruling R7): one unlucky run does not shut a good version out, so after one failure it is tried again. */
export function lastTried(home, { claude, build }) {
  const [last, before] = readTried(home).filter((entry) => entry.claude === claude && entry.build === build);
  if (last?.result === "passed") return "passed";
  return last?.result === "failed" && before?.result === "failed" ? "failed" : null;
}

if (isMain(import.meta.url)) {
  if (process.argv.length > 2) process.exit(2);
  const home = homedir();
  const checkout = dirname(dirname(fileURLToPath(import.meta.url)));
  const program = claudeIn({ home, first: [dirname(process.execPath)], brew: true });
  const found = program ? await programOf({ file: program, env: { HOME: home, PATH: "/usr/bin:/bin" } }) : { code: "start" };
  const result = found.code ? { ok: false, code: found.code } : await selfTest({ program, version: found.version, checkout, node: process.execPath });
  process.stdout.write(failureWords(result));
  process.exitCode = result.ok ? 0 : 1;
}

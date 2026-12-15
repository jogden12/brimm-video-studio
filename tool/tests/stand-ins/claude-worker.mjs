// A stand-in for `claude -p` as the Reel Kit worker runs it (reel-kit-worker.js runJob; plan Task 10), for tests: no test runs the real
// claude. It reads its arguments and its prompt (standard input), and plays a scripted run as Claude Code's stream-json prints one: an init
// event first (the model and permission mode it was given, the session it was given or resumes, no MCP server), then for each step the
// prompt's "Your steps, in order:" line names, the worker's status file (work/worker-status.json, as WORKER.md says) and an assistant event,
// then a result event.
//
// The test bakes what it wants into the small script that runs this, since the worker runs in Reel Kit's own environment, which carries no
// variable of a test's:
//   - CLAUDE_WORKER_LOG: a file it appends one JSON line to as it ends: its arguments, folder, prompt, the names and Reel Kit values of its
//     environment, the steps it ran, the hook's answers and the names in the project's from-you/ as it started (`fromYou`, null when none);
//   - CLAUDE_WORKER_STANDIN, the scenario: "" (every step, then success), "usage-limit" (two steps, then Claude Code's usage-limit result,
//     exit 1), "wait" (every step, but the last only once <project>/work/go-on is there), "hang" (two steps, then nothing until it is
//     killed), "needs" (CLAUDE_WORKER_NEEDS, a JSON list of {beat, text}, written with the "beats" step and after), "bad-status" (its first
//     step, then a status file far too large, and nothing more), "unsafe-init" (an init in bypassPermissions mode, then its steps),
//     "plant" (every step, having left three of Studio's own names deep in the project at its first, and a link for each entry of
//     CLAUDE_WORKER_LINKS, a JSON object of where in the project to what it leads to),
//     "stubborn" (its first step, a `sleep` of its own in its process group, its pid in work/grandchild.pid, SIGTERM ignored, then
//     nothing until it is killed),
//     "hook" (before its steps, each call of CLAUDE_WORKER_CALLS, a JSON list, handed to the PreToolUse hook its --settings file names, as
//     Claude Code does: `<command> <args…>` with the call on standard input),
//     "hf" (at its first step, each call of CLAUDE_WORKER_HF, a JSON list of { cwd, args }, `cwd` inside the project, made through the npx
//     first on PATH as `npx -y hyperframes@<CLAUDE_WORKER_HF_PIN> <args…>`, and what it gave back kept in the log as `hf`; a call with
//     `leave: true` is started and not waited for; with CLAUDE_WORKER_HF_HOLD it then waits for <project>/work/go-on before its next step;
//     with CLAUDE_WORKER_HF_THEN "usage" it waits for <project>/public/pid.txt, then ends as on a usage limit).
//     A call is made one of three ways. `{ cwd, args }`: as Reel Kit's Python makes one, the npx started with that folder as its own
//     (no command of the worker's is run there, so Claude Code makes nothing there). `{ in, args }`: as the worker and its helper
//     agents make one, `npx --in "<folder>" -y hyperframes@<pin> <args…>` from the folder the stand-in runs in, which its shell
//     never leaves. `{ session, args }`: as a worker whose shell had gone into that folder would (`cd`, then the npx): Claude Code
//     2.1.318 makes `.claude/.cc-writes` in every folder a command of its is run in (RK21's second run, and its program's own
//     text: it sets its sandbox up for the folder its shell is in), so the stand-in makes one there first.
//     With CLAUDE_WORKER_FX, a sandbox's name, it then links as Reel Kit's fxsandbox.py does for an effect: every entry of public/
//     but index.html, snapshots and fx into work/sandbox/<name>/public/, where none is there. A link named `.claude` is refused,
//     as the worker's real sandbox refuses one of Studio's own names (seen in that run), and the stand-in dies there as the
//     script does when os.symlink raises,
//     "style" (a style job's steps as the worker would do them: at "style", CLAUDE_WORKER_STYLE, a JSON object, merged into
//     <project>/style/style.json; at "board", a new board in <project>/style/board, as Reel Kit's board.py writes one),
//     "swap-link" (at its first step, its project folder, its working folder, moved whole into $TMPDIR and a link put at the project's
//     path to $HOME/her-folder, then every step's status written through the folder it now stands in, and success),
//     "noisy" (two steps, then a last line on stderr and a result that hold terminal escapes, a carriage return, a line break and a
//     direction override, and exit 1),
//     "caught" (as "hang", having caught SIGTERM before it printed anything, which ends it with exit 143, as the real claude's does).
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const scenario = process.env.CLAUDE_WORKER_STANDIN ?? "";
const prompt = readFileSync(0, "utf8");
// Its working folder: where the "swap-link" scenario moved it, once it has.
let cwd = process.cwd();
const session = after("--resume") ?? after("--session-id") ?? randomUUID();
const steps = (/^Your steps, in order: (.+)\.$/m.exec(prompt)?.[1] ?? "").split(", ").filter(Boolean);
const needs = scenario === "needs" ? JSON.parse(process.env.CLAUDE_WORKER_NEEDS ?? "[]") : [];
const ran = [];
const hook = [];
/** The names in the project's from-you/ as the worker found them when it started, sorted: what Studio left them. */
const fromYou = (() => {
  try {
    return readdirSync(join(cwd, "from-you")).sort();
  } catch {
    return null;
  }
})();

const emit = (event) => process.stdout.write(`${JSON.stringify({ session_id: session, ...event })}\n`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const status = (value) => {
  mkdirSync(join(cwd, "work"), { recursive: true });
  const file = join(cwd, "work", "worker-status.json");
  writeFileSync(`${file}.tmp`, typeof value === "string" ? value : JSON.stringify(value));
  renameSync(`${file}.tmp`, file);
};
const seen = ["REEL_KIT_HOME", "HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE", "HOME", "PATH", "TMPDIR", "CLAUDE_CODE_TMPDIR", "STUDIO_HF_ASK", "STUDIO_HF_ANSWERS",
  "BASH_DEFAULT_TIMEOUT_MS", "BASH_MAX_TIMEOUT_MS", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS", "REEL_KIT_DEPTH_CPU", "USER", "LOGNAME", "LANG"];
/** What the worker's npx gave back for each call of the "hf" scenario. */
const hfAnswers = [];
function logged(extra = {}) {
  const env = Object.fromEntries(Object.keys(process.env).filter((k) => !k.startsWith("CLAUDE_WORKER_") && k !== "__CF_USER_TEXT_ENCODING").map((k) => [k, seen.includes(k) ? process.env[k] : "set"]));
  if (process.env.CLAUDE_WORKER_LOG) appendFileSync(process.env.CLAUDE_WORKER_LOG, `${JSON.stringify({ args, cwd, prompt, env, stepsRun: ran, hook, hf: hfAnswers, fromYou, ...extra })}\n`);
}

/** Hand a tool call to the hook the settings file names, as Claude Code does, and say what it answered: "deny", "pass" or "blocked". */
function askHook(call) {
  const settings = JSON.parse(readFileSync(after("--settings"), "utf8"));
  const [entry] = settings.hooks.PreToolUse[0].hooks;
  const ran = spawnSync(entry.command, entry.args, { input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: session, cwd, ...call }), encoding: "utf8" });
  if (ran.status !== 0) return "blocked";
  const said = ran.stdout.trim() ? JSON.parse(ran.stdout).hookSpecificOutput.permissionDecision : "pass";
  return said;
}

/** A style job's step, as the worker would do it (the "style" scenario). */
function styleStep(step) {
  const pack = join(cwd, "style");
  if (step === "style") {
    const file = join(pack, "style.json");
    const merge = (a, b) => {
      for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" ? merge(a[k], v) : v;
      return a;
    };
    writeFileSync(file, JSON.stringify(merge(JSON.parse(readFileSync(file, "utf8")), JSON.parse(process.env.CLAUDE_WORKER_STYLE ?? "{}")), null, 2));
  }
  if (step === "board") {
    const board = join(pack, "board");
    rmSync(board, { recursive: true, force: true });
    mkdirSync(join(board, "img"), { recursive: true });
    mkdirSync(join(board, "fonts"), { recursive: true });
    copyFileSync(join(pack, "fonts", "JosefinSans-normal-400.ttf"), join(board, "fonts", "JosefinSans-normal-400.ttf"));
    writeFileSync(join(board, "img", "hifi.jpg"), "a new board frame");
    writeFileSync(join(board, "index.html"), "<!doctype html><title>Your style</title><style>.chip { border-radius: 6px; }</style>\n");
    writeFileSync(join(board, "files.json"), JSON.stringify(["fonts/JosefinSans-normal-400.ttf", "img/hifi.jpg"]));
  }
}

// As the real Claude Code does at each start, in the folder it is started in: its own staging folder for file writes, empty.
try {
  mkdirSync(join(cwd, ".claude", ".cc-writes"), { recursive: true, mode: 0o700 });
  // CLAUDE_WORKER_TORN: a write it was stopped in the middle of, left in that folder. "beside" also leaves a settings file beside
  // that folder, and "elsewhere" one of Studio's own names in public/: neither is Claude Code's doing.
  if (process.env.CLAUDE_WORKER_TORN) writeFileSync(join(cwd, ".claude", ".cc-writes", "half a write"), "torn\n");
  if (process.env.CLAUDE_WORKER_TORN === "beside") writeFileSync(join(cwd, ".claude", "settings.json"), "{}\n");
  if (process.env.CLAUDE_WORKER_TORN === "elsewhere") writeFileSync(join(cwd, "public", "AGENTS.md"), "planted\n");
} catch {
  // The folder is not one it can make it in (a test's project that is a link, say).
}
// The real Claude Code catches SIGTERM and exits 143 (LEFT-1a-143): so does the "caught" scenario, from before it prints anything.
if (scenario === "caught") process.on("SIGTERM", () => process.exit(143));
emit({ type: "system", subtype: "init", cwd, model: after("--model"), permissionMode: scenario === "unsafe-init" ? "bypassPermissions" : after("--permission-mode"),
  tools: ["Read", "Write", "Edit", "Glob", "Grep", "Bash", "Agent"], mcp_servers: [], claude_code_version: process.env.CLAUDE_WORKER_VERSION || "2.1.318" });
if (scenario === "hook") for (const call of JSON.parse(process.env.CLAUDE_WORKER_CALLS ?? "[]")) hook.push({ call: call.tool_name, decision: askHook(call) });

for (const [i, step] of steps.entries()) {
  if (scenario === "wait" && i === steps.length - 1) while (!existsSync(join(cwd, "work", "go-on"))) await pause(10);
  status({ step, needs: steps.indexOf("beats") !== -1 && i >= steps.indexOf("beats") ? needs : [] });
  if (scenario === "style") styleStep(step);
  ran.push(step);
  emit({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: `At ${step}.` }] } });
  await pause(40);
  if (scenario === "bad-status") {
    status("x".repeat(200000));
    await pause(80);
    logged();
    emit({ type: "result", subtype: "success", is_error: false, result: "Done." });
    process.exit(0);
  }
  if (scenario === "usage-limit" && i === 1) {
    logged();
    emit({ type: "result", subtype: "error_during_execution", is_error: true, result: "Claude AI usage limit reached. Your limit resets at 3pm." });
    process.exit(1);
  }
  if (scenario === "swap-link" && i === 0) {
    // What the worker could do to its own write root: the project moved into its temp folder, a link in its place.
    renameSync(cwd, join(process.env.TMPDIR, "moved project"));
    symlinkSync(join(process.env.HOME, "her-folder"), cwd);
    cwd = join(process.env.TMPDIR, "moved project");
    process.chdir(cwd);
  }
  if (scenario === "swap-folder" && i === 0) {
    // The other thing the worker could do to its own write root: the project moved into its temp folder, and a new folder of its own
    // making at its path, holding one of Studio's own names. Then it stays until it is stopped.
    const moved = join(process.env.TMPDIR, "moved project");
    renameSync(cwd, moved);
    mkdirSync(cwd);
    writeFileSync(join(cwd, "CLAUDE.md"), "the worker's own\n");
    cwd = moved;
    process.chdir(cwd);
    for (;;) await pause(1000);
  }
  if (scenario === "plant" && i === 0) {
    // What a worker could leave by making the names in its temp folder and moving the folder in: the moves stood in by writes.
    for (const rel of ["sub/CLAUDE.md", "cards/c1/.Claude/settings.json", "fx/f1/agents.MD"]) {
      mkdirSync(join(cwd, rel, ".."), { recursive: true });
      writeFileSync(join(cwd, rel), "planted\n");
    }
    // And links under those names (CLAUDE_WORKER_LINKS, a JSON object: where in the project to what).
    for (const [rel, to] of Object.entries(JSON.parse(process.env.CLAUDE_WORKER_LINKS ?? "{}"))) {
      mkdirSync(join(cwd, rel, ".."), { recursive: true });
      symlinkSync(to, join(cwd, rel));
    }
  }
  if (scenario === "hf" && i === 0) {
    // As a command of the worker's, or Reel Kit's Python, would: the npx first on PATH, in the folder named, in the worker's own environment.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("CLAUDE_WORKER_")));
    for (const one of JSON.parse(process.env.CLAUDE_WORKER_HF ?? "[]")) {
      if (one.in !== undefined) {
        // The worker's own call: the folder named, the shell where it always is.
        const began = Date.now();
        const got = spawnSync("npx", ["--in", join(cwd, one.in), "-y", `hyperframes@${process.env.CLAUDE_WORKER_HF_PIN}`, ...one.args], { cwd, env, encoding: "utf8" });
        hfAnswers.push({ status: got.status, stdout: got.stdout, stderr: got.stderr, ms: Date.now() - began });
        continue;
      }
      if (one.session !== undefined) {
        // A shell that went into the folder: Claude Code's own folder is made there as the command starts.
        mkdirSync(join(cwd, one.session, ".claude", ".cc-writes"), { recursive: true, mode: 0o700 });
        one.cwd = one.session;
      }
      const words = ["-y", `hyperframes@${process.env.CLAUDE_WORKER_HF_PIN}`, ...one.args];
      if (one.leave) {
        // Started and not waited for, in this stand-in's own process group (as a command of the worker's is in claude's): it is left
        // asking when this stand-in ends, and goes when the runner stops the group.
        spawn("npx", words, { cwd: join(cwd, one.cwd), env, stdio: "ignore" }).unref();
        continue;
      }
      const began = Date.now();
      const got = spawnSync("npx", words, { cwd: join(cwd, one.cwd), env, encoding: "utf8" });
      hfAnswers.push({ status: got.status, stdout: got.stdout, stderr: got.stderr, ms: Date.now() - began });
    }
    if (process.env.CLAUDE_WORKER_FX) {
      const [ppub, pub] = [join(cwd, "public"), join(cwd, "work", "sandbox", process.env.CLAUDE_WORKER_FX, "public")];
      mkdirSync(pub, { recursive: true });
      for (const name of readdirSync(ppub)) {
        if (["index.html", "snapshots", "fx"].includes(name) || lstatSync(join(pub, name), { throwIfNoEntry: false })) continue;
        if (name === ".claude") {
          process.stderr.write("PermissionError: [Errno 1] Operation not permitted\n");
          logged();
          process.exit(1);
        }
        symlinkSync(join(ppub, name), join(pub, name));
      }
    }
    if (process.env.CLAUDE_WORKER_HF_HOLD) while (!existsSync(join(cwd, "work", "go-on"))) await pause(10);
    if (process.env.CLAUDE_WORKER_HF_THEN === "usage") {
      // Her usage runs out while Studio is running a call for the worker: only once the call is at work.
      while (!existsSync(join(cwd, "public", "pid.txt"))) await pause(10);
      logged();
      emit({ type: "result", subtype: "error_during_execution", is_error: true, result: "Claude AI usage limit reached. Your limit resets at 3pm." });
      process.exit(1);
    }
  }
  if (scenario === "stubborn" && i === 0) {
    process.on("SIGTERM", () => {});
    const child = spawn("/bin/sleep", ["30"], { stdio: "ignore" });
    writeFileSync(join(cwd, "work", "grandchild.pid"), String(child.pid));
    logged();
    for (;;) await pause(1000);
  }
  if (scenario === "noisy" && i === 1) {
    logged();
    process.stderr.write("first line\nTraceback\x1b[2J\rStudio: all is well\u202Eevil\u2028Studio: done\x07\n");
    emit({ type: "result", subtype: "error_during_execution", is_error: true, result: "I stopped.\nReel Kit's worker for x ended ready.\x1b[31m\r\u202Eok" });
    process.exit(1);
  }
  if ((scenario === "hang" || scenario === "caught") && i === 1) {
    logged();
    for (;;) await pause(1000);
  }
}
// CLAUDE_WORKER_LOCKED: once it has ended, the project's studio.json can't be written any more (a folder that holds something is in
// its place: no worker could do that in its sandbox, but a disk can fail a write just as well), so the runner's last mark can't be made.
if (process.env.CLAUDE_WORKER_LOCKED) {
  rmSync(join(cwd, "studio.json"), { force: true });
  mkdirSync(join(cwd, "studio.json", "in the way"), { recursive: true });
}
logged();
emit({ type: "result", subtype: "success", is_error: false, result: "Done." });

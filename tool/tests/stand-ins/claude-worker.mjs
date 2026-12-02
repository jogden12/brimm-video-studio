// A stand-in for `claude -p` as the Reel Kit worker runs it (reel-kit-worker.js runJob; plan Task 10), for tests: no test runs the real
// claude. It reads its arguments and its prompt (standard input), and plays a scripted run as Claude Code's stream-json prints one: an init
// event first (the model and permission mode it was given, the session it was given or resumes, no MCP server), then for each step the
// prompt's "Your steps, in order:" line names, the worker's status file (work/worker-status.json, as WORKER.md says) and an assistant event,
// then a result event.
//
// The test bakes what it wants into the small script that runs this, since the worker runs in Reel Kit's own environment, which carries no
// variable of a test's:
//   - CLAUDE_WORKER_LOG: a file it appends one JSON line to as it ends: its arguments, folder, prompt, the names and Reel Kit values of its
//     environment, the steps it ran and the hook's answers;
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
//     with CLAUDE_WORKER_HF_THEN "usage" it waits for <project>/public/pid.txt, then ends as on a usage limit; before each call it
//     makes `.claude/.cc-writes` in the call's folder, as Claude Code 2.1.318 does in every folder a command of its is run in (it
//     sets its sandbox up again for the folder its shell is in: seen in RK21's second run, and in its program's own text); and with
//     CLAUDE_WORKER_FX, a sandbox's name, it then links as Reel Kit's own scripts do for an effect: every entry of public/ but
//     index.html, snapshots and fx into work/sandbox/<name>/public/ where none is there (pipeline/fxsandbox.py, by the project's
//     path as the worker was given it: CLAUDE_WORKER_FX_GIVEN, or the folder it runs in), then every entry of that but
//     index.html and snapshots into work/sandbox/<name>/clip/, made anew (pipeline/fxclip.py, by each entry's real path); with
//     CLAUDE_WORKER_FX_COMMAND, the command the worker would run fxsandbox.py by, that command is first handed to the hook, from
//     the folder the stand-in runs in, and its answer kept in the log's `hook` (anything but a pass ends the stand-in, 1); and
//     with CLAUDE_WORKER_FX_REFUSES the link named `.claude` is refused, as the worker's real sandbox refuses one of Studio's own
//     names, and the stand-in dies there as the script does when os.symlink raises),
//     "style" (a style job's steps as the worker would do them: at "style", CLAUDE_WORKER_STYLE, a JSON object, merged into
//     <project>/style/style.json; at "board", a new board in <project>/style/board, as Reel Kit's board.py writes one),
//     "swap-link" (at its first step, its project folder, its working folder, moved whole into $TMPDIR and a link put at the project's
//     path to $HOME/her-folder, then every step's status written through the folder it now stands in, and success).
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, symlinkSync as link, writeFileSync } from "node:fs";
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

const emit = (event) => process.stdout.write(`${JSON.stringify({ session_id: session, ...event })}\n`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const status = (value) => {
  mkdirSync(join(cwd, "work"), { recursive: true });
  const file = join(cwd, "work", "worker-status.json");
  writeFileSync(`${file}.tmp`, typeof value === "string" ? value : JSON.stringify(value));
  renameSync(`${file}.tmp`, file);
};
const seen = ["REEL_KIT_HOME", "HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE", "HOME", "PATH", "TMPDIR", "CLAUDE_CODE_TMPDIR", "STUDIO_HF_ASK", "STUDIO_HF_ANSWERS"];
/** What the worker's npx gave back for each call of the "hf" scenario. */
const hfAnswers = [];
function logged(extra = {}) {
  const env = Object.fromEntries(Object.keys(process.env).filter((k) => !k.startsWith("CLAUDE_WORKER_") && k !== "__CF_USER_TEXT_ENCODING").map((k) => [k, seen.includes(k) ? process.env[k] : "set"]));
  if (process.env.CLAUDE_WORKER_LOG) appendFileSync(process.env.CLAUDE_WORKER_LOG, `${JSON.stringify({ args, cwd, prompt, env, stepsRun: ran, hook, hf: hfAnswers, ...extra })}\n`);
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
    writeFileSync(join(board, "index.html"), "<!doctype html><title>Your style</title>\n");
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
      // Claude Code's own, in the folder the command is run in.
      mkdirSync(join(cwd, one.cwd, ".claude", ".cc-writes"), { recursive: true, mode: 0o700 });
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
      if (process.env.CLAUDE_WORKER_FX_COMMAND) {
        const decision = askHook({ tool_name: "Bash", tool_input: { command: process.env.CLAUDE_WORKER_FX_COMMAND, description: "build the effect's sandbox" } });
        hook.push({ call: "Bash", decision });
        if (decision !== "pass") {
          logged();
          process.exit(1);
        }
      }
      const symlinkSync = (to, at) => {
        if (process.env.CLAUDE_WORKER_FX_REFUSES && at.endsWith("/.claude")) {
          process.stderr.write("PermissionError: [Errno 1] Operation not permitted\n");
          logged();
          process.exit(1);
        }
        link(to, at);
      };
      const given = process.env.CLAUDE_WORKER_FX_GIVEN || cwd;
      const lexists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;
      const [ppub, pub, clip] = [join(given, "public"), join(given, "work", "sandbox", process.env.CLAUDE_WORKER_FX, "public"), join(given, "work", "sandbox", process.env.CLAUDE_WORKER_FX, "clip")];
      mkdirSync(pub, { recursive: true });
      for (const name of readdirSync(ppub)) if (!["index.html", "snapshots", "fx"].includes(name) && !lexists(join(pub, name))) symlinkSync(join(ppub, name), join(pub, name));
      rmSync(clip, { recursive: true, force: true });
      mkdirSync(clip);
      for (const name of readdirSync(pub)) if (!["index.html", "snapshots"].includes(name)) symlinkSync(realpathSync(join(pub, name)), join(clip, name));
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
  if (scenario === "hang" && i === 1) {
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

// Studio runs every HyperFrames call of its Reel Kit worker (RK21, option 1; Jason, 2026-12-01: "A: Studio runs every call").
//
// RK21's first run (2026-11-24, the build ledger) found that HyperFrames' headless Chrome cannot run inside the worker's Claude Code
// sandbox: it needs a loopback port and a Mach port registration, which Claude Code's sandbox has no setting for. And a wrapper let out
// of that sandbox (`sandbox.excludedCommands`) would reach only the worker's own commands, never the calls Reel Kit's own Python makes
// (storyboard.py's snapshot, fxclip.py's render), which start HyperFrames through the `npx` first on PATH. So nothing is let out of the
// worker's sandbox at all, and the worker never starts HyperFrames or its Chrome:
//   - the worker's npx (reel-kit.js npxShim), for the worker's own commands and Reel Kit's Python alike, leaves a request in the run's temp
//     folder, `<tmp>/hf-ask/<id>.ask` (the folder it was run in, then its words, a line each), and waits;
//   - Studio's job runner (reel-kit-worker.js), outside any sandbox, serves them while the worker runs (serveHyperframes): each is read the
//     safe way, judged by the guard's own table (reel-kit-worker-tools.js hfDecision: nothing a request says is believed), and, when
//     allowed, run as `sandbox-exec -f <profile> <node> <HyperFrames> <words…>` in the folder asked, under Studio's own profile
//     (reel-kit-profile.js renderProfile: the worker's very places, plus the loopback, Mach port and priority HyperFrames' Chrome needs),
//     in Reel Kit's own environment without the two folders, so that HyperFrames run by Studio asks Studio for nothing;
//   - the answer (what it printed, and how it ended) is written where the worker reads and never writes, REEL_KIT_HOME's
//     `tools/studio/hf-answers/<slug>/<id>/`: `out`, `err`, then `code`, which the npx waits for.
//
// The requests' folder is one sandboxed code writes, so Studio only reads there, never through a link, and takes nothing away from it
// (gotchas: code that moves or deletes in a folder sandboxed code wrote); once the folder is no longer the one Studio made, it serves
// nothing more. A refused request is answered 126 with one line, and named in the log. The cost Jason chose with option 1 stands: a
// model-written composition, run in Studio's profile, reaches the services listening on this Mac's loopback (no internet, and no file
// outside the project and the run's temp folder).
import { spawn } from "node:child_process";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SANDBOX_EXEC } from "./reel-kit-profile.js";
import { killGroup, writeWhole } from "./reel-kit-worker-own.js";
import { HF_REFUSED, hfDecision } from "./reel-kit-worker-tools.js";

/** How long one HyperFrames call may run before Studio stops it: an hour. A card or a clip renders in minutes. */
export const HF_MS = 60 * 60 * 1000;
/** How many HyperFrames calls run at once (each starts a Chrome). Reel Kit launches its card and effect builders together and each asks
    on its own, as they would run side by side without Studio in between; the worker's own commands time out in minutes, so a call is
    not kept waiting behind a small number. Past this many the rest wait their turn: a stop against a run that asks without end. */
export const HF_AT_ONCE = 8;
/** How many requests one run may make before Studio serves no more of them: far more than an edit asks for (a storyboard's frames, each
    card's and effect's checks, stills and renders), and a stop against code that asks without end. */
export const ASKS_MOST = 2000;
/** The largest request read: 64 KB. */
const ASK_MOST = 64 * 1024;
/** How much of what a call printed goes into its answer, from its end: 1 MB each of its output and its errors. */
const OUT_MOST = 1 << 20;
/** A request's name, as the worker's npx makes one (mktemp's twelve letters and digits). */
const ASK_NAME = /^([A-Za-z0-9]{12})\.ask$/;
/** Text from a request, as a log may hold it: the request is written by code inside the worker's sandbox, so nothing in it is printed as
    it is. Every control character (an escape, a carriage return, a bell) becomes `?`. */
const plain = (text) => String(text).replace(/\p{Cc}/gu, "?");

/** What a refused or failed request ends with, as a shell says a command could not be run; and one stopped for running too long. */
const CODE_REFUSED = 126;
const CODE_TIME = 124;

/** Where the worker's npx leaves its requests: in the run's temp folder `tmp`, which the worker may write. */
export const askDirOf = (tmp) => join(tmp, "hf-ask");
/** Where Studio leaves its answers for the project `slug`: in REEL_KIT_HOME's tools/, which the worker's commands may read and nothing
    of the worker's may write (reel-kit-worker-tools.js workerSandbox: HOME_READS, and allowWrite only the project and the temp folder). */
export const answersDirOf = (rkHome, slug) => {
  if (typeof slug !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) throw new Error(`answersDirOf: ${JSON.stringify(slug)} is not a slug`);
  return join(rkHome, "tools", "studio", "hf-answers", slug);
};

/** The request in the file `path`, read the safe way (no link followed, no pipe waited on, looked at once it is open): `{ cwd, args }`;
    `{ fault }` for a plain file that is not a request (too large, no line's end, nothing in it); null for anything that is not a plain
    file (a folder, a link), which is passed over without a word. */
function readAsk(path) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const opened = fstatSync(fd);
    if (!opened.isFile()) return null;
    if (opened.size > ASK_MOST) return { fault: "too large" };
    const buffer = Buffer.alloc(opened.size);
    let got = 0;
    while (got < buffer.length) {
      const n = readSync(fd, buffer, got, buffer.length - got, got);
      if (n === 0) break;
      got += n;
    }
    const text = buffer.subarray(0, got).toString("utf8");
    if (!text.endsWith("\n")) return { fault: "not whole" };
    const [cwd, ...args] = text.slice(0, -1).split("\n");
    return { cwd, args };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Serve the HyperFrames requests of one run of the Reel Kit worker, from now until `stop()`. Given:
    - `ask` (askDirOf of the run's temp folder, made here: the temp folder is fresh) and `answers` (answersDirOf, made fresh here: what an
      earlier run left is taken away);
    - `profile`, the file of Studio's sandbox-exec profile for this run's project (written by the runner, out of the worker's reach),
      `node` and `cli` (Studio's node and the pinned HyperFrames program), `env` (Reel Kit's own environment, without the two folders),
      and `tools` (`{ project, kit, rkHome, bin }`, what the table judges by);
    - `name`, what the log calls the run; `log`; `running`, called with the list `[{ pid, start }]` of the calls now running, each
      leading a process group of its own, whenever it changes (the runner keeps it where the next job finds it, to stop what a dead
      runner left); `startOf` (the worker's processStart);
    - `sandboxExec` (macOS's own), `every` (ms between looks at the folder), `limit` (HF_MS), `atOnce` (HF_AT_ONCE), `grace` and `wait`
      (how a group is stopped: SIGTERM, then SIGKILL).
    Each look: the folder must still be the one made here (a folder, not a link, the same device and inode), or nothing more is served,
    said once in the log; each `<id>.ask` not seen before is read (readAsk), judged (hfDecision), and refused (answered 126, HF_REFUSED,
    named in the log by its own words, with no control character and only their start) or put in line. Once a run has asked `most`
    times (ASKS_MOST) no more are served, said once in the log. A call that runs past `limit` is stopped and answered 124; one whose sandbox program can't be
    started is answered 126, and HyperFrames is never run without it. `stop()` starts nothing more, stops every call still running
    (its whole group) and waits for them; a call it cut short gets no answer, as nothing waits for one. */
export function serveHyperframes({
  ask, answers, profile, node, cli, env, tools, name = "", sandboxExec = SANDBOX_EXEC, every = 200, limit = HF_MS, atOnce = HF_AT_ONCE, most = ASKS_MOST, grace = 5000,
  wait = (ms) => new Promise((r) => setTimeout(r, ms)), startOf = () => null, running = () => {}, log = () => {}
}) {
  const of = name ? ` of Reel Kit's worker for ${name}` : "";
  rmSync(answers, { recursive: true, force: true });
  mkdirSync(answers, { recursive: true });
  mkdirSync(ask);
  const made = lstatSync(ask);
  const seen = new Set();
  const line = [];
  const active = new Map();
  let stopped = false;
  let lost = false;

  const tell = () => {
    try {
      running([...active.values()].map(({ pid, start }) => ({ pid, start })));
    } catch (e) {
      log(`The HyperFrames calls now running${of} could not be noted: ${e.code || e.message}.`);
    }
  };
  /** Write the answer to the request `id`: its folder (never one there already), `out`, `err`, then `code`, whole, last. */
  const answer = (id, { out = "", err = "", code }) => {
    try {
      const dir = join(answers, id);
      mkdirSync(dir);
      writeFileSync(join(dir, "out"), out, { flag: "wx" });
      writeFileSync(join(dir, "err"), err, { flag: "wx" });
      writeWhole(join(dir, "code"), String(code));
    } catch (e) {
      log(`A HyperFrames request${of} could not be answered: ${e.code || e.message}.`);
    }
  };
  const start = ({ id, cwd, args }) => {
    let child;
    try {
      child = spawn(sandboxExec, ["-f", profile, node, cli, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    } catch (e) {
      answer(id, { err: "Studio couldn't start HyperFrames.\n", code: CODE_REFUSED });
      log(`A HyperFrames request${of} could not be started: ${e.code || e.message}.`);
      return;
    }
    const run = { pid: child.pid ?? null, start: null, exited: false, timedOut: false, closed: null };
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out = (out + d).slice(-OUT_MOST)));
    child.stderr.on("data", (d) => (err = (err + d).slice(-OUT_MOST)));
    child.on("exit", () => (run.exited = true));
    const clock = setTimeout(() => {
      run.timedOut = true;
      if (run.pid) void killGroup(run.pid, { grace, gone: () => run.exited, wait });
    }, limit);
    run.closed = new Promise((done) => {
      let failed = null;
      child.on("error", (e) => {
        failed = e;
        if (!run.pid) finish(null, null);
      });
      let finished = false;
      const finish = (code) => {
        // A call that could not be started may say so twice (its error, then its close): it is answered once.
        if (finished) return;
        finished = true;
        clearTimeout(clock);
        active.delete(id);
        // Anything it left running in its group goes with it.
        if (run.pid) {
          try {
            process.kill(-run.pid, "SIGKILL");
          } catch {
            // nothing left of it
          }
        }
        if (!stopped) {
          if (failed !== null) {
            answer(id, { err: "Studio couldn't start HyperFrames.\n", code: CODE_REFUSED });
            log(`A HyperFrames request${of} could not be started: ${failed.code || failed.message}.`);
          } else if (run.timedOut) {
            answer(id, { out, err: `${err}Studio stopped HyperFrames: it ran too long.\n`, code: CODE_TIME });
            log(`A HyperFrames call${of} was stopped for running too long: ${plain(args.join(" ")).slice(0, 200)}.`);
          } else answer(id, { out, err, code: Number.isInteger(code) ? code : 128 + 9 });
        }
        tell();
        done();
        pump();
      };
      child.on("close", finish);
    });
    if (run.pid) {
      run.start = startOf(run.pid);
      active.set(id, run);
      tell();
    }
  };
  function pump() {
    while (!stopped && active.size < atOnce && line.length) start(line.shift());
  }
  const look = () => {
    if (stopped || lost) return;
    try {
      const now = lstatSync(ask);
      if (now.isSymbolicLink() || !now.isDirectory() || now.dev !== made.dev || now.ino !== made.ino) throw new Error("another folder");
    } catch {
      lost = true;
      log(`The folder for HyperFrames requests${of} is no longer the one Studio made, so no more of them are run.`);
      return;
    }
    let names = [];
    try {
      names = readdirSync(ask);
    } catch {
      return;
    }
    for (const file of names.sort()) {
      const id = ASK_NAME.exec(file)?.[1];
      if (id === undefined || seen.has(id)) continue;
      if (seen.size >= most) {
        lost = true;
        log(`Reel Kit's worker${name ? ` for ${name}` : ""} asked for HyperFrames more times than a run may (${most}), so no more of its requests are run.`);
        break;
      }
      seen.add(id);
      const request = readAsk(join(ask, file));
      if (request === null) continue;
      const decision = request.fault ? { decision: "refuse" } : hfDecision(request, tools);
      if (decision.decision !== "run") {
        answer(id, { err: `${HF_REFUSED}\n`, code: CODE_REFUSED });
        log(`A HyperFrames request${of} was refused: ${plain(request.fault ?? `${request.args.join(" ")} in ${request.cwd}`)}`.slice(0, 400));
        continue;
      }
      line.push({ id, cwd: decision.cwd, args: request.args });
    }
    pump();
  };
  const timer = setInterval(look, every);

  return {
    async stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      line.length = 0;
      const left = [...active.values()];
      await Promise.all(left.map(async (run) => {
        await killGroup(run.pid, { grace, gone: () => run.exited, wait });
        await run.closed;
      }));
      tell();
    }
  };
}

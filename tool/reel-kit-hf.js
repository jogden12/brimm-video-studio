// Studio runs every HyperFrames call of its Reel Kit worker (RK21, option 1; Jason, 2026-12-01: "A: Studio runs every call").
//
// RK21's first run (2026-11-24, the build ledger) found that HyperFrames' headless Chrome cannot run inside the worker's Claude Code
// sandbox: it needs a loopback port and a Mach port registration, which Claude Code's sandbox has no setting for. And a wrapper let out
// of that sandbox (`sandbox.excludedCommands`) would reach only the worker's own commands, never the calls Reel Kit's own Python makes
// (storyboard.py's snapshot, fxclip.py's render), which start HyperFrames through the `npx` first on PATH. So nothing is let out of the
// worker's sandbox at all, and the worker never starts HyperFrames or its Chrome:
//   - the worker's npx (reel-kit.js npxShim), for the worker's own commands and Reel Kit's Python alike, leaves a request in the run's temp
//     folder, `<tmp>/hf-ask/<id>.ask` (the folder it was run in, its own pid, then its words, a line each), and waits;
//   - Studio's job runner (reel-kit-worker.js), outside any sandbox, serves them while the worker runs (serveHyperframes): each is read the
//     safe way, judged by the hook's own table (reel-kit-worker-tools.js hfDecision: nothing a request says is believed), and, when
//     allowed, run as `sandbox-exec -f <profile> <node> <HyperFrames> <words…>` in the folder asked, under Studio's own profile
//     (reel-kit-profile.js renderProfile: the worker's very places, plus the loopback, Mach port and priority HyperFrames' Chrome needs),
//     in an environment that is Studio's alone: nothing of the request's, of the asking command's, or of a file in the folder;
//   - the answer (what it printed, and how it ended) is written where the worker reads and never writes, REEL_KIT_HOME's
//     `tools/studio/hf-answers/<slug>/<id>/`: `out`, `err`, then `code`, which the npx waits for.
//
// What holds, whatever the worker's code does (the RK21 design review's list, 2026-12-01):
//   - Studio writes nothing in the folder the worker writes, never through a path the worker can change, and takes no path from a
//     request but the folder to run in, which the table judges by its real path. In the requests' folder it only reads, never through a
//     link, and takes nothing away (gotchas: code that moves or deletes in a folder sandboxed code wrote). Once that folder is no longer
//     the one Studio made, it serves nothing more.
//   - A request is read once: a plain file with one name (no link, no second hard link, no pipe), of 16 KB at most. Only that copy is
//     judged and run. None of its bytes go into an answer or the log: a refusal is one fixed line, and the log names why by a fixed
//     word and the command by its name only when HyperFrames has a command of that name.
//   - Every request found gets one answer, a refusal at once (126). Nothing here waits on a request: every run is its own process,
//     its output read through a pipe and kept only from its end, and a fault in handling one request refuses that one alone.
//   - Nothing a call starts outlives it: it leads a process group of its own, and what it started in groups of their own (puppeteer
//     starts Chrome so) is found under it and stopped with it, SIGTERM first, so that HyperFrames closes its browser, then SIGKILL. A
//     call is stopped when the command that asked for it has gone (the worker's own time limit ended it, say), when it has run as
//     long as the job may, and when the server stops, which the runner awaits before it looks the project over.
//
// The cost Jason chose with option 1 stands: a model-written composition, run in Studio's profile, reaches the services listening on
// this Mac's loopback (no internet, and no file outside the project and the run's temp folder). And a limit stays, as for the worker's
// own commands (gotchas): a process under the profile that leaves both its group and its parent is not found by this, only held by the
// profile.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sandboxProgram } from "./reel-kit-profile.js";
import { writeWhole } from "./reel-kit-worker-own.js";
import { HF_REFUSED, hfDecision, hfRefusal, hfSaid } from "./reel-kit-worker-tools.js";
import { isRunning } from "./run.js";

/** How long one HyperFrames call may run before Studio stops it: as long as a worker's whole job may (the runner gives its own limit).
    A call whose asking command has gone is stopped long before. */
export const HF_MS = 4 * 3600 * 1000;
/** How many HyperFrames calls run at once (each starts a Chrome). Reel Kit launches its card and effect builders together and each asks
    on its own, as they would run side by side without Studio in between; the worker's own commands time out in minutes, so a call is
    not kept waiting behind a small number. Past this many the rest wait their turn: a stop against a run that asks without end. */
export const HF_AT_ONCE = 8;
/** How many requests one run may make before Studio serves no more of them: far more than an edit asks for (a storyboard's frames, each
    card's and effect's checks, stills and renders), and a stop against code that asks without end. */
export const ASKS_MOST = 2000;
/** The largest request read: 16 KB. Reel Kit's longest (a storyboard's times, a clip's whole path) is well under one. */
const ASK_MOST = 16 * 1024;
/** How much of what a call printed goes into its answer, from its end: 1 MB each of its output and its errors. */
const OUT_MOST = 1 << 20;
/** A request's name, as the worker's npx makes one (mktemp's twelve letters and digits). */
const ASK_NAME = /^([A-Za-z0-9]{12})\.ask$/;
/** A pid as a request gives its asker's: a whole number above 1 (never 0 or a group). */
const PID = /^[1-9]\d{0,9}$/;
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

/** The request in the file `path`, read once and the safe way: opened with no link followed and no pipe waited on, and looked at once it
    is open, so the facts and the bytes are one file's. `{ cwd, pid, args }` (the folder the npx was run in, the npx's own pid, its
    words), or null for anything that is not a request: not a plain file (a folder, a link, a pipe, a device), a file with a second name
    (a hard link: its bytes may be another file's), one larger than 16 KB, one with no line's end, or one whose second line is no pid. */
function readAsk(path) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.size > ASK_MOST) return null;
    const buffer = Buffer.alloc(opened.size);
    let got = 0;
    while (got < buffer.length) {
      const n = readSync(fd, buffer, got, buffer.length - got, got);
      if (n === 0) break;
      got += n;
    }
    const text = buffer.subarray(0, got).toString("utf8");
    if (!text.endsWith("\n")) return null;
    const [cwd, pid, ...args] = text.slice(0, -1).split("\n");
    if (typeof pid !== "string" || !PID.test(pid) || Number(pid) < 2) return null;
    return { cwd, pid: Number(pid), args };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** The process groups of `pid` and of every process under it now, as `ps` lists them (`run`: spawnSync), the runner's own group and
    anything at or below 1 left out: what a call started in groups of its own (puppeteer starts Chrome detached, a session and group of
    its own) is found while its parent still lives. `[pid]` alone when `ps` can't be asked. */
export function groupsUnder(pid, run = spawnSync) {
  const groups = new Set([pid]);
  try {
    const listed = run("/bin/ps", ["-A", "-o", "pid=,ppid=,pgid="], { encoding: "utf8", timeout: 10000, env: { LC_ALL: "C" } });
    if (!listed || listed.status !== 0) return [pid];
    const rows = String(listed.stdout ?? "").split("\n").map((line) => line.trim().split(/\s+/).map(Number)).filter((row) => row.length === 3 && row.every(Number.isInteger));
    const mine = rows.find(([p]) => p === process.pid)?.[2];
    const under = new Set([pid]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [p, parent] of rows) {
        if (under.has(parent) && !under.has(p)) {
          under.add(p);
          grew = true;
        }
      }
    }
    for (const [p, , group] of rows) if (under.has(p) && group > 1 && group !== mine && group !== process.pid) groups.add(group);
  } catch {
    // ps could not be asked: the call's own group is what is stopped
  }
  return [...groups];
}

/** Stop the call `pid` leads and everything under it, in whatever groups (groupsUnder): SIGTERM to each, so that HyperFrames closes its
    browser itself, then, once `gone()` or `grace` ms have passed, SIGKILL to each and to any group found under it since. */
export async function stopCall(pid, { grace, gone, wait, run = spawnSync }) {
  const signal = (groups, sig) => {
    for (const group of groups) {
      try {
        process.kill(-group, sig);
      } catch {
        // the group is gone
      }
    }
  };
  const first = groupsUnder(pid, run);
  signal(first, "SIGTERM");
  for (let waited = 0; waited < grace && !gone(); waited += 25) await wait(25);
  signal([...new Set([...first, ...groupsUnder(pid, run)])], "SIGKILL");
}

/** Serve the HyperFrames requests of one run of the Reel Kit worker, from now until `stop()`. Given:
    - `ask` (askDirOf of the run's temp folder, made here: the temp folder is fresh) and `answers` (answersDirOf, made fresh here: what an
      earlier run left is taken away);
    - `profile`, the file of Studio's sandbox-exec profile for this run's project (written by the runner, out of the worker's reach),
      `node` and `cli` (Studio's node and the pinned HyperFrames program), `env` (the whole environment of every run: Studio's own,
      never the two folders, nothing from a request), and `tools` (`{ project, kit, rkHome, bin }`, what the table judges by);
    - `name`, what the log calls the run; `log`; `running`, called with the list `[{ pid, start }]` of the calls now running, each
      leading a process group of its own, whenever it changes (the runner keeps it in the Mac's worker record, where the next job finds
      it, to stop what a dead runner left); `startOf` (the worker's processStart); `alive` (whether a pid still runs);
    - `sandboxExec`, the sandbox program, always given (reel-kit-profile.js sandboxProgram: a throw when it is not, and when a test
      gives macOS's own); `every` (ms between looks at the folder), `limit` (HF_MS), `atOnce` (HF_AT_ONCE), `most`
      (ASKS_MOST), `grace` and `wait` (how a call is stopped), `settle` (ms a call's output is waited for once it has ended), `track`
      (ms between looks at what runs under each call), `run` (spawnSync, for `ps`), `decide` (hfDecision; a test's).
    Each look: a call whose asking command has gone (`alive` of the request's pid) is stopped, and one still waiting its turn is
    dropped, neither answered: no one waits. The folder must still be the one made here (a folder, not a link, the same device and
    inode), and hold no more files than a run's requests could be, or nothing more is served, said once in the log. Then each
    `<id>.ask` not seen before is read (readAsk) and judged (`decide`): refused (answered 126 with the table's one fixed line, and named
    in the log by hfSaid, which holds none of its bytes) or put in line; once a run has asked `most` times no more are served, said
    once. A call that runs past `limit` is stopped and answered 124; one whose sandbox program can't be started is answered 126, and
    HyperFrames is never run without it. While a call runs, the groups under it are noted (every `track` ms), so that what it started
    in a session of its own goes with it even when it dies with no clean-up. A call is answered when it has ended, its output waited for `settle` ms at most (something it
    started may hold the pipe open). A request is judged once more when its turn comes, and refused if it is no longer allowed in the
    folder first judged. `stop()` starts nothing more, stops every call still running (stopCall) and waits for them (a call it cut short
    gets no answer), then takes the answers' folder away. Nothing a request holds can throw out of a look: a fault refuses that one
    request. */
export function serveHyperframes({
  ask, answers, profile, node, cli, env, tools, name = "", sandboxExec, every = 200, limit = HF_MS, atOnce = HF_AT_ONCE, most = ASKS_MOST,
  grace = 5000, settle = 2000, track = 2000, wait = (ms) => new Promise((r) => setTimeout(r, ms)), startOf = () => null, alive = isRunning, run = spawnSync,
  decide = hfDecision, running = () => {}, log = () => {}
}) {
  const of = name ? ` of Reel Kit's worker for ${name}` : "";
  sandboxProgram(sandboxExec, "serveHyperframes");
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
      // Each call's own group, and every group seen under it that is surely known (its start read).
      running([...active.values()].filter((call) => call.pid).flatMap((call) => [{ pid: call.pid, start: call.start },
        ...[...call.under].filter(([, start]) => typeof start === "string").map(([pid, start]) => ({ pid, start }))]));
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
  const refuse = (id, text = HF_REFUSED) => answer(id, { err: `${text}\n`, code: CODE_REFUSED });
  const start = ({ id, cwd, args, asker }) => {
    const call = { id, asker, pid: null, start: null, under: new Map(), exited: false, timedOut: false, cancelled: false, closed: Promise.resolve() };
    // Judged again now that its turn has come: the worker's code may have changed the folder since (a card's folder swapped for a link
    // to the video's). Only a request that is still allowed, in the very folder first judged, is run. A small window stays between
    // this look and the start itself; the profile, not the table, is what holds whatever runs.
    let still = null;
    try {
      still = decide({ cwd, args }, tools);
    } catch {
      still = null;
    }
    if (still?.decision !== "run" || still.cwd !== cwd) {
      refuse(id, hfRefusal(still?.why));
      log(`A HyperFrames request${of} was refused when its turn came: ${hfSaid(args, still?.why ?? "folder")}.`);
      return;
    }
    let child;
    try {
      child = spawn(sandboxExec, ["-f", profile, node, cli, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    } catch (e) {
      refuse(id, "Studio couldn't start HyperFrames.");
      log(`A HyperFrames request${of} could not be started: ${e.code || e.message}.`);
      return;
    }
    call.pid = child.pid ?? null;
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out = (out + d).slice(-OUT_MOST)));
    child.stderr.on("data", (d) => (err = (err + d).slice(-OUT_MOST)));
    const clock = setTimeout(() => {
      call.timedOut = true;
      if (call.pid) void stopCall(call.pid, { grace, gone: () => call.exited, wait, run });
    }, limit);
    call.closed = new Promise((done) => {
      let failed = null;
      let finished = false;
      let drain = null;
      const finish = (code) => {
        // A call that could not be started may say so twice (its error, then its close), and one whose output is held open is ended by
        // the wait after its exit: it is answered once.
        if (finished) return;
        finished = true;
        clearTimeout(clock);
        clearTimeout(drain);
        active.delete(id);
        // Anything it left running in its own group goes with it; and what was seen under it in a group of its own while it ran (the
        // browser, when the call died with no clean-up of its own), each only while it is surely still that process (its start).
        if (call.pid) {
          try {
            process.kill(-call.pid, "SIGKILL");
          } catch {
            // nothing left of it
          }
        }
        for (const [group, start] of call.under) {
          try {
            if (typeof start === "string" && startOf(group) === start) process.kill(-group, "SIGKILL");
          } catch {
            // gone already
          }
        }
        if (!stopped && !call.cancelled) {
          if (failed !== null) {
            refuse(id, "Studio couldn't start HyperFrames.");
            log(`A HyperFrames request${of} could not be started: ${failed.code || failed.message}.`);
          } else if (call.timedOut) {
            answer(id, { out, err: `${err}Studio stopped HyperFrames: it ran too long.\n`, code: CODE_TIME });
            log(`A HyperFrames call${of} was stopped for running too long.`);
          } else answer(id, { out, err, code: Number.isInteger(code) ? code : 128 + 9 });
        }
        tell();
        done();
        pump();
      };
      child.on("error", (e) => {
        failed = e;
        if (!call.pid) finish(null);
      });
      child.on("exit", (code) => {
        call.exited = true;
        // Its output is waited for a moment: something it started may hold the pipe open long after.
        drain = setTimeout(() => {
          child.stdout.destroy();
          child.stderr.destroy();
          finish(code);
        }, settle);
      });
      child.on("close", (code) => finish(code));
    });
    if (call.pid) {
      call.start = startOf(call.pid);
      active.set(id, call);
      tell();
    }
  };
  function pump() {
    while (!stopped && active.size < atOnce && line.length) start(line.shift());
  }
  /** Stop the calls whose asking command has gone, and drop those still waiting their turn: no one waits for their answers. */
  const cancelGone = () => {
    for (let i = line.length - 1; i >= 0; i--) if (!alive(line[i].asker)) line.splice(i, 1);
    for (const call of active.values()) {
      if (call.cancelled || call.timedOut || alive(call.asker)) continue;
      call.cancelled = true;
      log(`A HyperFrames call${of} was stopped: the command that asked for it had ended.`);
      if (call.pid) void stopCall(call.pid, { grace, gone: () => call.exited, wait, run });
    }
  };
  /** Note, every `track` ms, the groups now under each running call (groupsUnder), each with when its leader started: what a call
      starts in a session of its own is found only while the call lives, so it is noted then, for the end of a call that dies with no
      clean-up, and for the record a later job reads. */
  let tracked = 0;
  const noteUnder = () => {
    if (active.size === 0 || Date.now() - tracked < track) return;
    tracked = Date.now();
    let grew = false;
    for (const call of active.values()) {
      if (!call.pid || call.exited) continue;
      for (const group of groupsUnder(call.pid, run)) {
        if (group === call.pid || call.under.has(group)) continue;
        call.under.set(group, startOf(group));
        grew = true;
      }
    }
    if (grew) tell();
  };
  const look = () => {
    if (stopped) return;
    cancelGone();
    noteUnder();
    if (lost) return;
    let names = [];
    try {
      const now = lstatSync(ask);
      if (now.isSymbolicLink() || !now.isDirectory() || now.dev !== made.dev || now.ino !== made.ino) throw new Error("another folder");
      names = readdirSync(ask);
    } catch {
      lost = true;
      log(`The folder for HyperFrames requests${of} is no longer the one Studio made, so no more of them are run.`);
      return;
    }
    if (names.length > 2 * most + 100) {
      lost = true;
      log(`Reel Kit's worker${name ? ` for ${name}` : ""} left more files than a run's requests could be in the folder for them, so no more of its requests are run.`);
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
      try {
        const request = readAsk(join(ask, file));
        if (request === null) {
          refuse(id);
          log(`A HyperFrames request${of} was refused: it was not a request Studio reads.`);
          continue;
        }
        const decision = decide({ cwd: request.cwd, args: request.args }, tools);
        if (decision?.decision !== "run" || typeof decision.cwd !== "string") {
          refuse(id, hfRefusal(decision?.why));
          log(`A HyperFrames request${of} was refused: ${hfSaid(request.args, decision?.why)}.`);
          continue;
        }
        line.push({ id, cwd: decision.cwd, args: request.args, asker: request.pid });
      } catch (e) {
        refuse(id);
        log(`A HyperFrames request${of} could not be judged, so it was refused: ${e.code || e.name}.`);
      }
    }
    pump();
  };
  const guarded = () => {
    try {
      look();
    } catch (e) {
      log(`A look at the HyperFrames requests${of} went wrong: ${e.code || e.name}.`);
    }
  };
  const timer = setInterval(guarded, every);

  return {
    async stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      line.length = 0;
      const left = [...active.values()];
      await Promise.all(left.map(async (call) => {
        if (call.pid) await stopCall(call.pid, { grace, gone: () => call.exited, wait, run });
        await call.closed;
      }));
      tell();
      // The answers go with the run: every worker reads this place, and what HyperFrames printed for one project is not the next's
      // to read. (An npx still waiting somewhere ends when it finds the folder gone.)
      try {
        rmSync(answers, { recursive: true, force: true });
      } catch (e) {
        log(`The answers to the HyperFrames requests${of} could not be taken away: ${e.code || e.message}.`);
      }
    }
  };
}

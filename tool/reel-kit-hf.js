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
//   - cutout.py's background removal (the table's one shape of it: Jason, 2026-12-02, "Build it, after this merge") runs the same way
//     but under the cutout's own profile (reel-kit-profile.js cutoutProfile: no network at all, and of the cutout's home only its model
//     and onnxruntime-node) and with that home as HOME, where HyperFrames finds both (reel-kit.js cutoutLayout). On a Mac whose cutout
//     isn't set up it is refused in a line that says so, and nothing is run: HyperFrames would try to download both.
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
//     call is stopped when the command that asked for it has gone (its job ended, the helper agent that ran it reported, or Claude
//     Code stopped it: 2.1.334 moves a command past its ten minutes to the background, where it runs on, rather than ending it, and
//     2.1.335 stops a command of the worker's own ten minutes after that move, RK20), when it has run
//     as long as the job may (the cutout, sooner: CUTOUT_MS, and one at a time), and when the server stops, which the runner awaits
//     before it looks the project over.
//
// The final render's Python (reel-kit-render.js: Reel Kit's render.py, run with no network at all) asks the same way, and is served the
// same way around its run, by the table's entry for that render alone (reel-kit-worker-tools.js finalWhy: its `check` and its `render -q
// delivery` in the render's copy's public/, and nothing else).
//
// The cost Jason chose with option 1 stands: a model-written composition, run in Studio's profile, reaches the services listening on
// this Mac's loopback (no internet, and no file outside the project and the run's temp folder). And a limit stays, as for the worker's
// own commands (gotchas): a process under the profile that leaves both its group and its parent is not found by this, only held by the
// profile.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { sandboxProgram } from "./reel-kit-profile.js";
import { writeWhole } from "./reel-kit-worker-own.js";
import { HF_REFUSED, hfDecision, hfRefusal, hfSaid } from "./reel-kit-worker-tools.js";
import { isRunning } from "./run.js";

/** How long one HyperFrames call may run before Studio stops it: as long as a worker's whole job may (the runner gives its own limit).
    A call whose asking command has gone is stopped long before. */
export const HF_MS = 4 * 3600 * 1000;
/** How long cutout.py's background removal may run before Studio stops it when the length of its footage can't be read, answered 124
    in Studio's line, which cutout.py turns into a failed step (cutout-serve-6): Studio's own limit, since its asker no longer ends at ten
    minutes (Claude Code 2.1.334 moves a command past its limit to the background, where it runs on: RK7-1), and the asker is whatever
    pid the request names. A little over the ten minutes a worker's command may ask for. Its limit otherwise grows with the footage
    (cutoutLimitFor): Jason settled it on 4 Dec 2026 ("Yes, scale it"), after a 2:06 clip's 86.6-second cut was stopped at these 11
    minutes on the CPU, where RK7's 44 seconds took 7.6. */
export const CUTOUT_MS = 11 * 60 * 1000;
/** The cutout's time for each second of its footage, and the time more it is given (cutoutLimitFor). On CoreML, which its profile allows
    since #94, it takes about 5 seconds for each second; on the CPU, where it falls back when CoreML can't start, about 10 to 13. The
    limit stays the CPU's, the safe ceiling. */
export const CUTOUT_MS_PER_SECOND = 15 * 1000;
export const CUTOUT_MS_MORE = 3 * 60 * 1000;

/** How long a cutout of `seconds` of footage may run: 15 seconds for each second and 3 minutes more, never past HF_MS (a worker's
    whole job, WORKER_MS); CUTOUT_MS when the length is not a length. */
export function cutoutLimitFor(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return CUTOUT_MS;
  return Math.min(HF_MS, Math.round(seconds * CUTOUT_MS_PER_SECOND + CUTOUT_MS_MORE));
}

/** The length in seconds of the video `file`, by `ffprobe` (Reel Kit's own, in its tools/bin), or null when it can't be read. Studio
    reads it itself, never what the worker says: only a file of its own (no link is followed), only the file protocol, in ten seconds
    at most. */
export function footageSeconds(file, { ffprobe, run = spawnSync } = {}) {
  try {
    if (!lstatSync(file).isFile()) return null;
  } catch {
    return null;
  }
  try {
    const got = run(ffprobe, ["-v", "error", "-protocol_whitelist", "file", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] });
    if (!got || got.error || got.status !== 0) return null;
    const seconds = Number(String(got.stdout ?? "").trim());
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}
/** How many HyperFrames calls run at once (each starts a Chrome). Reel Kit launches its card and effect builders together and each asks
    on its own, as they would run side by side without Studio in between, so a call is not kept waiting behind a small number; a command
    past its ten minutes runs on in the background (Claude Code 2.1.334), holding its place as long as it runs. Past this many the rest
    wait their turn: a stop against a run that asks without end. One of them a cutout at most: each is a background removal on every
    core, about 1.5 GB by HyperFrames' own figure, so a second waits its turn while one runs, every other call going past it
    (cutout-serve-6). */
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

/** The name of Studio's place for its answers, one folder per project in it (answersDirOf). */
const ANSWERS_PLACE = "hf-answers";
/** The most process groups noted under one call: a real call starts one (its browser). */
export const UNDER_MOST = 64;

/** Where the worker's npx leaves its requests: in the run's temp folder `tmp`, which the worker may write. */
export const askDirOf = (tmp) => join(tmp, "hf-ask");
/** Where Studio leaves its answers for the project `slug`: in REEL_KIT_HOME's tools/, which the worker's commands may read and nothing
    of the worker's may write (reel-kit-worker-tools.js workerSandbox: HOME_READS, and allowWrite only the project and the temp folder). */
export const answersDirOf = (rkHome, slug) => {
  if (typeof slug !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) throw new Error(`answersDirOf: ${JSON.stringify(slug)} is not a slug`);
  return join(rkHome, "tools", "studio", ANSWERS_PLACE, slug);
};

/** Take away every project's answers in Studio's place for them under `rkHome`: what runners that died left there (an answer is what
    HyperFrames printed for one project, and every worker may read the place). Only for the one that holds the Mac's worker lock
    (reel-kit-worker.js runJob, once it has it): no server is then at work for another project. Nothing is done through a link or
    anything else that is no folder there. */
export function clearAnswers(rkHome) {
  const place = join(rkHome, "tools", "studio", ANSWERS_PLACE);
  try {
    if (!lstatSync(place).isDirectory()) return;
  } catch {
    return;
  }
  for (const name of readdirSync(place)) rmSync(join(place, name), { recursive: true, force: true });
}

/** The request in the file `path`, read once and the safe way: opened with no link followed and no pipe waited on, and looked at once it
    is open, so the facts and the bytes are one file's. `{ cwd, pid, args }` (the folder the npx was run in, the npx's own pid, its
    words), or null for anything that is not a request: not a plain file (a folder, a link, a pipe, a device), a file with a second name
    (a hard link: its bytes may be another file's), one larger than 16 KB, one with no line's end, or one whose second line is no pid. */
export function readAsk(path) {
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

/** Every process on the Mac now, as one `ps` lists them (`run`: spawnSync): `[{ pid, parent, group, start }]`, `start` when the
    process started as `ps` says it (the worker's processStart gives the same words), or null when `ps` can't be asked. One listing
    answers everything a look needs: what is under a call, in which groups, and whether a number is still the process it was. */
export function processesNow(run = spawnSync) {
  try {
    const listed = run("/bin/ps", ["-A", "-o", "pid=,ppid=,pgid=,lstart="], { encoding: "utf8", timeout: 10000, env: { LC_ALL: "C" } });
    if (!listed || listed.status !== 0) return null;
    const rows = [];
    for (const line of String(listed.stdout ?? "").split("\n")) {
      const [pid, parent, group, ...when] = line.trim().split(/\s+/);
      const numbers = [pid, parent, group].map(Number);
      if (!numbers.every(Number.isInteger)) continue;
      // `lstart` is five words, the day of the month set right in two places ("Dec  1"), as processStart reads it.
      const start = when.length === 5 ? `${when[0]} ${when[1]} ${when[2].padStart(2, " ")} ${when[3]} ${when[4]}` : null;
      rows.push({ pid: numbers[0], parent: numbers[1], group: numbers[2], start });
    }
    return rows;
  } catch {
    return null;
  }
}

/** The process groups of `pid` and of every process under it in the listing `rows` (processesNow), each `{ group, start }` with when
    the group's leader started (null when it is not listed): the call's own group first, then what it started in groups of its own
    (puppeteer starts Chrome detached, a session and group of its own), found while its parent still lives. The runner's own group
    and anything at or below 1 are never among them. `[{ group: pid, start }]` alone when there is no listing. */
export function groupsIn(rows, pid) {
  const startOf = (p) => rows?.find((row) => row.pid === p)?.start ?? null;
  const groups = new Map([[pid, startOf(pid)]]);
  if (!rows) return [{ group: pid, start: null }];
  const mine = rows.find((row) => row.pid === process.pid)?.group;
  const under = new Set([pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const row of rows) {
      if (under.has(row.parent) && !under.has(row.pid)) {
        under.add(row.pid);
        grew = true;
      }
    }
  }
  for (const row of rows) if (under.has(row.pid) && row.group > 1 && row.group !== mine && row.group !== process.pid && !groups.has(row.group)) groups.set(row.group, startOf(row.group));
  return [...groups].map(([group, start]) => ({ group, start }));
}

/** The process groups of `pid` and of every process under it now (processesNow, groupsIn): their numbers. `[pid]` alone when `ps`
    can't be asked. */
export function groupsUnder(pid, run = spawnSync) {
  return groupsIn(processesNow(run), pid).map(({ group }) => group);
}

/** Whether the group `group`, noted when its leader had started at `start`, may still be signalled, by the listing `rows`: its
    leader is still that process (the same start), or no process has that number at all (a group whose leader has gone can only be
    the one noted: a number is not given to a new process while a group still has it). A number that is another process now, or one
    whose start was never read, is never signalled: a number is used again. */
export const stillThat = (rows, group, start) => {
  const now = rows.find((row) => row.pid === group);
  return now === undefined || (typeof start === "string" && now.start === start);
};

/** Note in `under` (a Map: group, to when its leader started) the groups now under the call `pid`, by the listing `rows`: what a call
    starts in a session of its own is found only while the call lives, so it is noted then, for the end of a call that dies with no
    clean-up, and for the record a later job reads. A noted group whose leader has gone, or is another process now, is no longer
    noted (nothing would be signalled by it; never because it is no longer under the call: one left behind by a call that died is
    what the note is for). No more than `most` are noted. Gives { changed, full }: whether `under` changed, and whether a group
    was left out for want of room. */
export function noteGroups(rows, pid, under, most = UNDER_MOST) {
  let changed = false;
  let full = false;
  for (const [group, start] of under) {
    if (rows.find((row) => row.pid === group)?.start === start) continue;
    under.delete(group);
    changed = true;
  }
  for (const { group, start } of groupsIn(rows, pid)) {
    if (group === pid || under.has(group) || typeof start !== "string") continue;
    if (under.size >= most) {
      full = true;
      break;
    }
    under.set(group, start);
    changed = true;
  }
  return { changed, full };
}

/** onnxruntime's own name for a compiled part of the model in macOS's per-user temp folder, its pid caught (reel-kit-profile.js
    ORT_MODEL, the one name the cutout's profile lets it make there); and CoreML's compiler's working folder in its TemporaryItems
    (NSIRD_NODE). */
const ORT_NAME = /^onnxruntime-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}-([0-9]+)-[0-9A-F]{16}\.model\.mlmodelc?$/;
const NSIRD_NAME = /^NSIRD_node_[A-Za-z0-9]{6}$/;
/** How old a working folder of CoreML's compiler is before the next job's start takes it for one a dead cutout left: a compile takes
    seconds. */
export const COREML_STALE_MS = 3600 * 1000;

/** The names of CoreML's in this Mac's per-user temp folder `dir`: `{ models }` (onnxruntime's, in it) and `{ compiler }` (in its
    TemporaryItems), each a list of `{ name, at }`; none when either can't be read. */
export function coremlEntries(dir) {
  const read = (folder, name) => {
    try {
      return readdirSync(folder).filter((n) => name.test(n)).map((n) => ({ name: n, at: join(folder, n) }));
    } catch {
      return [];
    }
  };
  if (typeof dir !== "string" || dir === "") return { models: [], compiler: [] };
  return { models: read(dir, ORT_NAME), compiler: read(join(dir, "TemporaryItems"), NSIRD_NAME) };
}

/** Take each of `entries` away, a folder with what is in it and a link as a link; any trouble passed over (the folder is macOS's own,
    which empties itself in time). The names taken away. */
function takeAway(entries) {
  const gone = [];
  for (const { name, at } of entries) {
    try {
      rmSync(at, { recursive: true, force: true });
      gone.push(name);
    } catch {
      // passed over
    }
  }
  return gone;
}

/** Clear, from this Mac's per-user temp folder `dir`, everything of CoreML's the cutout whose node had the pid `pid` made there (the
    review of #94): each compiled model by onnxruntime's name with that pid in it, and every compiled model and compiler's working folder
    that was not there before it started (`before`, coremlEntries then), whoever's name is in it. onnxruntime clears its own when it ends
    well; a cutout stopped past its limit, or during its compile, leaves them. Nothing else there is touched. The names cleared. */
export function clearCoreml(dir, { pid, before = null } = {}) {
  const now = coremlEntries(dir);
  const had = new Set(before ? [...before.models, ...before.compiler].map(({ at }) => at) : []);
  const ours = (entry) => (before !== null && !had.has(entry.at)) || (Number.isInteger(pid) && pid > 0 && ORT_NAME.exec(entry.name)?.[1] === String(pid));
  return takeAway([...now.models.filter(ours), ...now.compiler.filter((entry) => before !== null && !had.has(entry.at))]);
}

/** Clear, at the next job's start, what CoreML left for calls a dead runner left (reel-kit-worker.js stopLeftOver; the review of #94, 2):
    each compiled model by onnxruntime's name with one of `pids` in it (each a call's that is surely gone), and each of its compiler's
    working folders older than COREML_STALE_MS (`now`, a test's), whatever made it. The names cleared. */
export function clearCoremlLeft(dir, { pids = [], now = Date.now() } = {}) {
  const gone = new Set(pids.filter((p) => Number.isInteger(p) && p > 0).map(String));
  const entries = coremlEntries(dir);
  const stale = entries.compiler.filter(({ at }) => {
    try {
      return now - lstatSync(at).mtimeMs > COREML_STALE_MS;
    } catch {
      return false;
    }
  });
  return takeAway([...entries.models.filter(({ name }) => gone.has(ORT_NAME.exec(name)?.[1])), ...stale]);
}

/** SIGKILL what a call that has ended may have left running: its own group, and the groups noted under it while it ran (its
    browser, when the call died with no clean-up of its own). The call itself ended a moment ago, perhaps longer, and a number is
    used again: by the listing `rows`, its own group is signalled only while no other process has its number (stillThat), and a
    noted group only while its leader is still the process it was. With no listing (null), its own group is signalled all the same
    (the call ended a moment ago: what it left in its group is not left running because `ps` could not be asked), and no noted
    group, which can't be checked. */
export function killLeft(rows, pid, start, under, kill = (target, signal) => process.kill(target, signal)) {
  const send = (group) => {
    try {
      kill(-group, "SIGKILL");
    } catch {
      // nothing left of it
    }
  };
  if (rows === null) {
    if (pid) send(pid);
    return;
  }
  if (pid && stillThat(rows, pid, start)) send(pid);
  for (const [group, was] of under) if (rows.find((row) => row.pid === group)?.start === was) send(group);
}

/** Stop the call `pid` leads and everything under it, in whatever groups (groupsIn): SIGTERM to each, so that HyperFrames closes its
    browser itself, then, once `gone()` or `grace` ms have passed, SIGKILL. By then the numbers of the first look are up to `grace`
    ms old, and a number is used again, so the second pass signals only what is surely still the call's:
    - the groups under the call now, looked for again only while the call is still that process: `gone()` not yet true when the
      call is the runner's own child (`child`, as it is by default: its number is the child's until the runner has seen it end),
      or its start, `start` or the first look's, still the same (all there is to go by for a process another runner left:
      `child: false`);
    - a group of the first look only while its leader is still the process it was, or no process has its number (stillThat).
    When `ps` can't be asked the second time, only the call's own group is signalled, and only while it has not gone (the runner's
    own child, or a process whose start was known when this began).
    `kill` is process.kill (a test's, to see what would be signalled). */
export async function stopCall(pid, { grace, gone, wait, run = spawnSync, start, child = true, kill = (target, signal) => process.kill(target, signal) }) {
  const send = (group, signal) => {
    try {
      kill(-group, signal);
    } catch {
      // the group is gone
    }
  };
  // When its start is known (`start`), the first look checks the number too: another process at it now is not the call, and
  // nothing of it, or under it, is touched; none at it leaves the call's own group, with nothing looked for under it.
  const listed = processesNow(run);
  const at = typeof start === "string" ? listed?.find((row) => row.pid === pid) : undefined;
  if (at !== undefined && at.start !== start) return;
  const first = typeof start === "string" && listed !== null && at === undefined ? [{ group: pid, start }] : groupsIn(listed, pid);
  const own = typeof start === "string" ? start : first[0].start;
  for (const { group } of first) send(group, "SIGTERM");
  for (let waited = 0; waited < grace && !gone(); waited += 25) await wait(25);
  const rows = processesNow(run);
  if (rows === null) {
    // No listing to check by. What has not gone is killed all the same when it is the runner's own child, or was surely the process
    // its record names when this began (`start` given and, a moment ago, matched): leaving a worker that ignores SIGTERM running
    // beside the next one is the worse of the two.
    if ((child || typeof own === "string") && !gone()) send(pid, "SIGKILL");
    return;
  }
  const ours = (child && !gone()) || (typeof own === "string" && rows.find((row) => row.pid === pid)?.start === own);
  const now = ours ? groupsIn(rows, pid).map(({ group }) => group) : [];
  const before = first.filter(({ group, start: was }) => !now.includes(group) && stillThat(rows, group, group === pid ? own : was)).map(({ group }) => group);
  for (const group of [...now, ...before]) send(group, "SIGKILL");
}

/** Stop everything a runner that died left running, together: `entries` are `{ pid, start }`, each surely the process its record names
    a moment ago (the caller checked), a worker's claude and the calls Studio ran for it. One listing finds every group under each;
    SIGTERM goes to all of them; then one `grace` is waited for the lot (not one each: a dead runner's calls are no one's children any
    more, and each can ignore being asked), until none of the entries is alive (`alive`); then, by one more listing, SIGKILL to every
    group that is still the one noted (stillThat) and to what an entry that is still that process started since. With no second
    listing, an entry still alive is killed by its own group alone. An entry whose number is another process's by the first
    listing is left out of all of it. */
export async function stopLeft(entries, { grace, alive, wait, run = spawnSync, kill = (target, signal) => process.kill(target, signal) }) {
  if (!entries.length) return;
  const send = (group, signal) => {
    try {
      kill(-group, signal);
    } catch {
      // the group is gone
    }
  };
  // The caller looked at each entry a while ago (one `ps` each, for hundreds perhaps), and a number is used again: by this one
  // listing, an entry whose number now has another start is another process, and nothing of it, or under it, is touched. One with
  // no process at its number keeps its own group (a gone leader's group can only be its own), and nothing is looked for under it.
  const first = processesNow(run);
  const noted = new Map();
  const left = [];
  for (const entry of entries) {
    const row = first?.find((one) => one.pid === entry.pid);
    if (row !== undefined && row.start !== entry.start) continue;
    left.push(entry);
    if (first !== null && row === undefined) {
      if (!noted.has(entry.pid)) noted.set(entry.pid, entry.start);
      continue;
    }
    for (const one of groupsIn(first, entry.pid)) if (!noted.has(one.group)) noted.set(one.group, one.group === entry.pid ? entry.start : one.start);
  }
  for (const group of noted.keys()) send(group, "SIGTERM");
  for (let waited = 0; waited < grace && left.some(({ pid }) => alive(pid)); waited += 25) await wait(25);
  const rows = processesNow(run);
  if (rows === null) {
    for (const { pid } of left) if (alive(pid)) send(pid, "SIGKILL");
    return;
  }
  for (const { pid, start } of left) {
    if (rows.find((row) => row.pid === pid)?.start !== start) continue;
    for (const one of groupsIn(rows, pid)) if (!noted.has(one.group)) noted.set(one.group, one.start);
  }
  for (const [group, start] of noted) if (stillThat(rows, group, start)) send(group, "SIGKILL");
}

/** Serve the HyperFrames requests of one run of the Reel Kit worker, from now until `stop()`. Given:
    - `ask` (askDirOf of the run's temp folder, made here: the temp folder is fresh) and `answers` (answersDirOf, made fresh here: what
      an earlier run of this project left is taken away, and no other project's: a second server may be at work in the same place.
      It throws when Studio's place for answers is a link or no folder);
    - `profile`, the file of Studio's sandbox-exec profile for this run's project (written by the runner, out of the worker's reach),
      `node` and `cli` (Studio's node and the pinned HyperFrames program), `env` (the whole environment of every run: Studio's own,
      never the two folders, nothing from a request), and `tools` (`{ project, kit, rkHome, bin }`, what the table judges by);
    - `cutout`, `{ profile, env, userTemp }` when this Mac's cutout is set up (reel-kit-install.js cutoutReady), null when it is not:
      the profile file and the whole environment cutout.py's background removal runs with, in place of `profile` and `env` (the table
      says which call that is: hfDecision's `cutout`), and this Mac's per-user temp folder, where its CoreML writes (null when not
      known: clearCoreml clears that call's leavings there once it ends). With none, that call is refused in its own line ("cutoutMissing");
    - `name`, what the log calls the run; `log`; `running`, called with the list `[{ pid, start }]` of the calls now running, each
      leading a process group of its own, whenever it changes (the runner keeps it in the Mac's worker record, where the next job finds
      it, to stop what a dead runner left); `startOf` (the worker's processStart); `alive` (whether a pid still runs);
    - `sandboxExec`, the sandbox program, always given (reel-kit-profile.js sandboxProgram: a throw when it is not, and when a test
      gives macOS's own); `every` (ms between looks at the folder), `limit` (HF_MS), `cutoutLimit` (CUTOUT_MS: the cutout's own when its
      footage's length can't be read, never longer than `limit`), `cutoutSeconds` (that length, from the call's folder, by ffprobe:
      footageSeconds; a test's), `atOnce` (HF_AT_ONCE: the cutout one at a time among them), `most`
      (ASKS_MOST), `grace` and `wait` (how a call is stopped), `settle` (ms a call's output is waited for once it has ended), `track`
      (ms between looks at what runs under each call), `under` (the most groups noted under one call), `run` (spawnSync, for `ps`),
      `kill` (process.kill; a test's, to see what would be signalled), `decide` (hfDecision; a test's), `clock` (a call's time
      limit: `(ms, fn)` giving what cancels it, setTimeout by default; a test's, to let the limit pass when it says).
    Each look: a call whose asking command has gone (`alive` of the request's pid) is stopped, and one still waiting its turn is
    dropped, neither answered: no one waits. The folder must still be the one made here (a folder, not a link, the same device and
    inode), and hold no more files than a run's requests could be, or nothing more is served, said once in the log. Then each
    `<id>.ask` not seen before is read (readAsk) and judged (`decide`): refused (answered 126 with the table's one fixed line, and named
    in the log by hfSaid, which holds none of its bytes) or put in line; once a run has asked `most` times no more are served, said
    once. A call that runs past `limit` is stopped and answered 124; one whose sandbox program can't be started is answered 126, and
    HyperFrames is never run without it. While a call runs, the groups under it are noted (every `track` ms, by one `ps` listing a
    look, no more than `under` for one call), so that what it started in a session of its own goes with it even when it dies with no
    clean-up. A call is answered when it has ended, its output waited for `settle` ms at most (something it started may hold the pipe
    open); a snapshot or a render that ended badly is said in one fixed line of the log. A call that has ended is never stopped
    again (when its asker goes, at its time limit, or at `stop()`): its number may be another process's by then, and what it left
    is signalled at its end only while it is surely still that (stillThat). A request is judged once more when its turn comes, and
    refused if it is no longer allowed in the folder first judged. `stop()` starts nothing more, stops every call still running
    (stopCall) and waits for them (a call it cut short gets no answer), then takes the answers' folder away; asked again, it gives
    the same promise. Nothing a request holds can throw out of a look: a fault refuses that one request. */
export function serveHyperframes({
  ask, answers, profile, node, cli, env, tools, cutout = null, name = "", sandboxExec, every = 200, limit = HF_MS, cutoutLimit = CUTOUT_MS, atOnce = HF_AT_ONCE, most = ASKS_MOST,
  cutoutSeconds = (cwd) => (tools?.bin ? footageSeconds(join(cwd, "assets", "aroll.mp4"), { ffprobe: join(tools.bin, "ffprobe") }) : null),
  grace = 5000, settle = 2000, track = 2000, under = UNDER_MOST, wait = (ms) => new Promise((r) => setTimeout(r, ms)), startOf = () => null, alive = isRunning,
  run = spawnSync, kill = (target, signal) => process.kill(target, signal), decide = hfDecision, running = () => {}, log = () => {},
  clock = (ms, fn) => {
    const set = setTimeout(fn, ms);
    return () => clearTimeout(set);
  }
}) {
  const of = name ? ` of Reel Kit's worker for ${name}` : "";
  sandboxProgram(sandboxExec, "serveHyperframes");
  // Studio's place for answers is a folder of Studio's own making, or not there yet: a link in its place (or anything else) is never
  // gone through, to take away or to write, and nothing is served. This run's own folder in it is made fresh; another project's is
  // another server's (the runner clears what dead runners left, once it holds the Mac: clearAnswers).
  const place = dirname(answers);
  if (basename(place) === ANSWERS_PLACE) {
    let at = null;
    try {
      at = lstatSync(place);
    } catch {
      // none there yet
    }
    if (at !== null && !at.isDirectory()) throw Object.assign(new Error("Studio's place for HyperFrames answers is not a folder of Studio's own"), { code: "ENOTDIR" });
  }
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
      // Each call's own group, and every group noted under it (each with its start).
      running([...active.values()].filter((call) => call.pid).flatMap((call) => [{ pid: call.pid, start: call.start }, ...[...call.under].map(([pid, start]) => ({ pid, start }))]));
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
  const start = ({ id, cwd, args, asker, isCutout }) => {
    const call = { id, asker, isCutout, command: args[0], pid: null, start: null, under: new Map(), full: false, exited: false, timedOut: false, cancelled: false, coremlBefore: null, closed: Promise.resolve() };
    // Judged again now that its turn has come: the worker's code may have changed the folder since (a card's folder swapped for a link
    // to the video's). Only a request that is still allowed, in the very folder first judged, is run. A small window stays between
    // this look and the start itself; the profile, not the table, is what holds whatever runs.
    let still = null;
    try {
      still = decide({ cwd, args }, tools);
    } catch {
      still = null;
    }
    if (still?.decision !== "run" || still.cwd !== cwd || still.cutout !== isCutout) {
      refuse(id, hfRefusal(still?.why));
      log(`A HyperFrames request${of} was refused when its turn came: ${hfSaid(args, still?.why ?? "folder")}.`);
      return;
    }
    // The cutout runs under its own profile and with its own home; it is never put in line without them (look).
    const use = isCutout ? cutout : { profile, env };
    // What CoreML already has in this Mac's per-user temp folder, so that everything of its the cutout makes there is cleared when it
    // ends (clearCoreml).
    if (isCutout && typeof cutout?.userTemp === "string") call.coremlBefore = coremlEntries(cutout.userTemp);
    let child;
    try {
      child = spawn(sandboxExec, ["-f", use.profile, node, cli, ...args], { cwd, env: use.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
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
    // The cutout has a limit of its own, as no other call has (cutout-serve-6): its asker no longer ends at ten minutes. It grows with
    // the footage this very call is given (the cut, assets/aroll.mp4 in its folder), read by Studio; `cutoutLimit` when it can't be.
    let own = cutoutLimit;
    if (isCutout) {
      try {
        const seconds = cutoutSeconds(cwd);
        if (Number.isFinite(seconds) && seconds > 0) own = cutoutLimitFor(seconds);
      } catch {
        // The limit it has without a length.
      }
    }
    const cancelClock = clock(isCutout ? Math.min(limit, own) : limit, () => {
      // One that has ended (its output still waited for) is not stopped again: its number may be another process's by now.
      if (call.exited) return;
      call.timedOut = true;
      if (call.pid) void stopCall(call.pid, { grace, gone: () => call.exited, wait, run, start: call.start, kill });
    });
    call.closed = new Promise((done) => {
      let failed = null;
      let finished = false;
      let drain = null;
      const finish = (code) => {
        // A call that could not be started may say so twice (its error, then its close), and one whose output is held open is ended by
        // the wait after its exit: it is answered once.
        if (finished) return;
        finished = true;
        cancelClock();
        clearTimeout(drain);
        active.delete(id);
        // Anything it left running in its own group goes with it; and what was noted under it in a group of its own while it ran (the
        // browser, when the call died with no clean-up of its own): each only while it is surely still that, by one listing
        // (killLeft). By now the call itself has ended, perhaps `settle` ms ago.
        killLeft(processesNow(run), call.pid, call.start, call.under, kill);
        // And what CoreML left of the cutout's compiled model, when it was stopped before it could clear it (clearCoreml).
        if (call.isCutout && typeof cutout?.userTemp === "string") clearCoreml(cutout.userTemp, { pid: call.pid, before: call.coremlBefore });
        if (!stopped && !call.cancelled) {
          if (failed !== null) {
            refuse(id, "Studio couldn't start HyperFrames.");
            log(`A HyperFrames request${of} could not be started: ${failed.code || failed.message}.`);
          } else if (call.timedOut) {
            answer(id, { out, err: `${err}Studio stopped HyperFrames: it ran too long.\n`, code: CODE_TIME });
            log(`A HyperFrames call${of} was stopped for running too long.`);
          } else {
            const ended = Number.isInteger(code) ? code : 128 + 9;
            answer(id, { out, err, code: ended });
            // A snapshot, a render or the cutout that ends badly is said, for Jason: the command's name and the number, none of its
            // bytes. Never for check or lint, which end nonzero on ordinary findings.
            if (ended !== 0 && ["snapshot", "render", "remove-background"].includes(call.command)) log(`A HyperFrames ${call.command}${of} ended ${ended}.`);
          }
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
  /** Start what may start, in turn: no more than `atOnce` at once, and one cutout at a time, a second waiting its turn while one runs
      and every other call going past it (cutout-serve-6). */
  function pump() {
    const cutoutRuns = () => [...active.values()].some((call) => call.isCutout);
    for (let i = 0; !stopped && active.size < atOnce && i < line.length; ) {
      if (line[i].isCutout && cutoutRuns()) i++;
      else start(line.splice(i, 1)[0]);
    }
  }
  /** Stop the calls whose asking command has gone, and drop those still waiting their turn: no one waits for their answers. */
  const cancelGone = () => {
    for (let i = line.length - 1; i >= 0; i--) if (!alive(line[i].asker)) line.splice(i, 1);
    for (const call of active.values()) {
      // One that has ended already (its output still waited for) is not stopped again: it is answered when its output is in.
      if (call.cancelled || call.timedOut || call.exited || alive(call.asker)) continue;
      call.cancelled = true;
      log(`A HyperFrames call${of} was stopped: the command that asked for it had ended.`);
      if (call.pid) void stopCall(call.pid, { grace, gone: () => call.exited, wait, run, start: call.start, kill });
    }
  };
  /** Note, every `track` ms, the groups now under each running call (noteGroups), by one listing a look, however many calls and
      groups (processesNow). No more than `under` are noted for one call, said once: what comes after is held by the sandbox alone. */
  let tracked = 0;
  const noteUnder = () => {
    if (active.size === 0 || Date.now() - tracked < track) return;
    tracked = Date.now();
    const rows = processesNow(run);
    if (rows === null) return;
    let changed = false;
    for (const call of active.values()) {
      if (!call.pid || call.exited) continue;
      const noted = noteGroups(rows, call.pid, call.under, under);
      changed ||= noted.changed;
      if (noted.full && !call.full) log(`A HyperFrames call${of} started more process groups than Studio notes for one call (${under}): the rest are held by its sandbox alone.`);
      call.full ||= noted.full;
    }
    if (changed) tell();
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
        const isCutout = decision.cutout === true;
        if (isCutout && (cutout === null || typeof cutout?.profile !== "string" || cutout.env === null || typeof cutout.env !== "object")) {
          refuse(id, hfRefusal("cutoutMissing"));
          log(`A HyperFrames request${of} was refused: ${hfSaid(request.args, "cutoutMissing")}.`);
          continue;
        }
        line.push({ id, cwd: decision.cwd, args: request.args, asker: request.pid, isCutout });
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

  /** Start nothing more, stop every call still running and wait for them, then take the answers' folder away. */
  const halt = async () => {
    stopped = true;
    clearInterval(timer);
    line.length = 0;
    const left = [...active.values()];
    await Promise.all(left.map(async (call) => {
      // One that has ended already is only waited for: its number may be another process's by now.
      if (call.pid && !call.exited) await stopCall(call.pid, { grace, gone: () => call.exited, wait, run, start: call.start, kill });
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
  };
  let stopping = null;
  return {
    /** Asked again, it gives the first stop's promise: every caller waits until what ran has been stopped and the answers are gone. */
    stop() {
      stopping ??= halt();
      return stopping;
    }
  };
}

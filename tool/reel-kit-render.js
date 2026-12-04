// The headless render of a Reel Kit edit (spec 2026-11-23 Reel Kit in Studio; plan Task 14, Decisions 6 and 7).
//
// Once she said go and the worker's finalize ended `ready`, Studio renders the edit itself, never the worker: Reel Kit's own
// pipeline/render.py, which runs its build.py (importing the project's edit.py, which the worker wrote), then HyperFrames' check and
// render, ffmpeg and qa.py. So render.py runs model-written code, and Studio runs it under an OS limit as the worker is held:
// `/usr/bin/sandbox-exec -f <profile>`, with a profile Studio writes from the very rules of the worker's sandbox (reel-kit-worker-tools.js
// workerSandbox): no network at all, as the worker's own sandbox has none (Python is held by no browser's CORS, and a local server on
// this Mac with no login for local requests could be told to post: Jason, 2 December, "Close it before any real render"); writes only
// in a copy of the project (an APFS clone, in a fresh temp folder of its own) and that temp folder,
// never Studio's own names there; reads only the system and, in the home, the copy, the temp folder, the project itself (never written: its
// source clip is what edit.py names), KIT, Reel Kit's HyperFrames, HyperFrames' Chrome (~/.cache/hyperframes/chrome alone) and
// REEL_KIT_HOME's .venv, .venv-mp, tools, models, vendor, style, fx, cards and hf. The render never writes the project, so an edit she
// saves in the app while it renders is never built over, and the fingerprint finalize recorded stays what a render is judged by. Only the
// render and its phone copy come back into the project's renders/. HyperFrames' headless Chrome needs loopback, its own Mach port and
// `system-sched` (RK21's first run, 2026-11-24: CHROME_NEEDS), which render.py's Python is never given: its two HyperFrames calls (its
// `check` and its `render -q delivery` in the copy's public/) go through Studio's broker, as the worker's do (reel-kit-hf.js
// serveHyperframes: its npx asks, Studio judges the request by the table's entry for the final render alone, reel-kit-worker-tools.js
// finalWhy, and runs HyperFrames under the same profile with CHROME_NEEDS, outside the Python's sandbox).
//
// What is here:
//   - renderWhy: why an edit may not be rendered, in her words, or "": only a `ready` one whose composition is still what finalize
//     recorded (reel-kit-project.js compositionFingerprint); one changed in HyperFrames since is hers to export from the app;
//   - renderProfile: the sandbox-exec profile's text;
//   - renderReelKit: the render, the detached half's job, under the Mac-wide worker lock (reel-kit-worker.js macLock), so that a render and
//     a worker never run at once: `PY <kit>/pipeline/render.py <the copy> <slug>-v<n> --no-deliver`, never without --no-deliver, and only of
//     a copy whose own fingerprint is the one finalize recorded; then, when QA passed, the render brought into the project's renders/,
//     the meta record exports.js reads (writeMeta) and the state `rendered`. A QA that failed keeps nothing as an export, and says so.
//     Between QA's pass and the render brought back, Studio looks at its frames (reel-kit-frames.js checkFrames, Reel Kit's ffmpeg under
//     the Python's own profile): a render with stray frames is made once more in the same copy, and one with them again keeps nothing
//     (`lastRender.why` "frames", RENDER_SAY.frames, the edit left ready); what each look found is kept in `lastRender.frames`.
//     The copy is taken away whole, with anything the render's code left in it (no deliver runs, so no copy is left beside the project's
//     own source clip, and nothing in the copy is gone into by its path after the render's code had it: V3);
//   - writeMeta: `<project>/public/renders/<entry name>_<YYYY-MM-DD>_<HH-MM-SS>.meta.json` (Decision 7).
//
// What she reads holds no path, no flag and no name of a command.
import { spawn, spawnSync } from "node:child_process";
import { constants, cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { plainName } from "./app.js";
import { catchStops, endBy, releaseEpisodeLock } from "./detached.js";
import { thisCheckout } from "./filing.js";
import { HF_ANSWERS, HF_ASK, binDir, hfCli, hyperframesPins, kitDir, reelKitBase, reelKitEnv, reelKitHome, venvPython } from "./reel-kit.js";
import { reelKitReady } from "./reel-kit-install.js";
import { changedInApp, compositionFingerprint, readCapped, readState, writeStateHere } from "./reel-kit-project.js";
import { pinned, readStateHere, unpinned } from "./reel-kit-state.js";
import { UNDER_MOST, answersDirOf, askDirOf, clearAnswers, groupsIn, killLeft, noteGroups, processesNow, serveHyperframes, stillThat, stopCall } from "./reel-kit-hf.js";
import { MAC_WAIT_MS, macLock, macWorkerFile, plainOutput, processStart, settingsFileOf, stopLeftOver, sweepProject, waitForMac, workerTmp } from "./reel-kit-worker.js";
import { holdersOf, rootOf, stopHolders, writeWhole } from "./reel-kit-worker-own.js";
import { CHROME_NEEDS, MACH_SERVICES, SANDBOX_EXEC, programsOf, renderProfile, sandboxProgram } from "./reel-kit-profile.js";
import { ownName } from "./reel-kit-worker-tools.js";
import { checkFrames } from "./reel-kit-frames.js";
import { isRunning } from "./run.js";
import { factsOf } from "./settings.js";

/** The profile a render runs in, and macOS's own sandbox program: reel-kit-profile.js's, named here for those that read them of a render. */
export { CHROME_NEEDS, MACH_SERVICES, SANDBOX_EXEC, renderProfile };

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** What a render is, as the meta record says it: Reel Kit renders an upright 1080 by 1920 MP4. */
export const RENDER_SETTINGS = Object.freeze({ format: "mp4", resolution: "1080x1920" });
/** How long a render may run before it is stopped: three hours. A Reel renders in minutes. */
const RENDER_MS = 3 * 3600 * 1000;
/** How much of what the render prints is kept for the log. */
const OUT_MOST = 8000;
const SLUG = /^[0-9a-z]{6}-(?:main|reel-[1-9]\d*)-v[1-9]\d*$/;

/** The most HyperFrames calls and groups under them the Mac's record of a render keeps, as the worker's record keeps (reel-kit-worker.js). */
const RECORD_HF_MOST = 1000;

/** What a render says, in her words. */
export const RENDER_SAY = Object.freeze({
  changed: (name) => `${name} was changed in HyperFrames, so Reel Kit won't render it: export it from HyperFrames on This Mac.`,
  notBuilt: `It isn't built to render yet: say "go" when its storyboard is right.`,
  rendered: "It is rendered already.",
  odd: "Its project isn't as Reel Kit left it, so it wasn't rendered: ask Jason.",
  planted: "Something that isn't Reel Kit's was found in its project, so it wasn't rendered: ask Jason.",
  unread: "Its project can't be read, so it wasn't rendered: ask Jason.",
  notSetUp: "Reel Kit isn't set up on this Mac as it should be, so it wasn't rendered: ask Jason.",
  busy: "It is being rendered already.",
  waited: "It waited hours for this Mac while another Reel Kit job held it, so it wasn't rendered: say it again.",
  qaFailed: "Reel Kit's own checks of the render didn't pass, so nothing was kept as an export: ask Jason.",
  failed: "The render didn't finish, so nothing was kept as an export: ask Jason.",
  stopped: "The render was stopped before it finished (the Mac restarted or logged out, or its run was stopped), so nothing was kept as an export: say it again.",
  open: "It is open in HyperFrames or another app on this Mac, so it wasn't rendered: close it there first, then say it again.",
  own: "The render left something in its project that isn't Reel Kit's, so nothing was kept as an export: ask Jason.",
  oddRender: "The render didn't come out as Reel Kit makes one, so nothing was kept as an export: ask Jason.",
  moved: "It was changed while it rendered, so nothing was kept as an export.",
  unrecorded: "The render finished, but its record couldn't be written, so nothing was kept as an export: ask Jason.",
  frames: "The render flashed a wrong picture for a moment, and did again when it was made a second time, so nothing was kept as an export: ask Jason."
});

// --- Whether it may render ---

/** Whether the run the edit's studio.json `state` names as rendering it (`rendering: { pid, start }`) still runs: its pid alive, and, when its
    start was recorded, the same process (`startOf(pid)`, the worker's processStart), as a pid is used again. */
export function renderingBy(state, alive = isRunning, startOf = processStart) {
  const mark = state?.rendering;
  if (!isObject(mark) || !Number.isInteger(mark.pid) || !alive(mark.pid)) return false;
  return typeof mark.start !== "string" || startOf(mark.pid) === mark.start;
}

/** Why the edit in `dir`, whose studio.json says `state`, may not be rendered, in her words, or "": a render is only of an edit the
    worker's finalize ended `ready` (after her go), with an edit.py, whose composition's fingerprint is still the one recorded then (or
    after its last render). One changed in HyperFrames since is refused in the words RENDER_SAY.changed says, naming it by its project's
    name as the app shows it; one whose fingerprint can't be made (a link inside) is refused too, as is one with none recorded. */
export function renderWhy(dir, state) {
  if (!isObject(state)) return RENDER_SAY.unread;
  // A rendered edit is rendered already, unless it was changed in the app since: then it is the app's, exported there (renderedChanged).
  if (state.state === "rendered") return renderedChanged(dir, state) || RENDER_SAY.rendered;
  if (state.state !== "ready" || typeof state.fingerprint !== "string" || !/^sha256-[0-9a-f]{64}$/.test(state.fingerprint)) return RENDER_SAY.notBuilt;
  try {
    if (!lstatSync(join(dir, "edit.py")).isFile()) return RENDER_SAY.odd;
  } catch {
    return RENDER_SAY.notBuilt;
  }
  let now;
  try {
    now = compositionFingerprint(dir);
  } catch {
    return RENDER_SAY.odd;
  }
  if (now === state.fingerprint) return "";
  return RENDER_SAY.changed(typeof state.name === "string" && state.name.trim() !== "" ? state.name : "This edit");
}

/** For a rendered edit in `dir` (its studio.json `state`) whose composition is no longer the one finalize recorded (changed in the HyperFrames
    app after its render: reel-kit-project.js changedInApp), RENDER_SAY.changed, which says to export it from HyperFrames on This Mac; else "".
    Never Reel Kit again: a rendered edit is not revised, and further Reel Kit changes are a new edit. */
export function renderedChanged(dir, state) {
  if (!isObject(state) || state.state !== "rendered") return "";
  return changedInApp(dir, state) === "changed" ? RENDER_SAY.changed(typeof state.name === "string" && state.name.trim() !== "" ? state.name : "This edit") : "";
}

// --- Where it runs (the profile itself is reel-kit-profile.js's) ---

/** Where a render's profile is written for the project `slug`, its Python's (no network): beside the worker's settings, out of the
    render's reach. */
export const renderProfileFile = (home, slug) => join(dirname(settingsFileOf(home, slug)), `${slug}.render.sb`);
/** Where the profile of the HyperFrames calls Studio runs for a render is written (the render's own, with what HyperFrames' Chrome
    needs): beside it. */
export const renderHfProfileFile = (home, slug) => join(dirname(settingsFileOf(home, slug)), `${slug}.render-hf.sb`);
/** Where what a render that ended badly printed is kept for Jason (RENDER-2, RK7-6): beside its profiles, out of the render's reach.
    What it printed is edit.py's, which the worker wrote, so it is never a line of Studio's log: the log names this file. */
export const renderOutFile = (home, slug) => join(dirname(settingsFileOf(home, slug)), `${slug}.render-out.txt`);

/** The two profiles of a render, from the same inputs (renderProfile): `python`, Reel Kit's render.py's, with no network at all
    (`chrome: false`), and `hf`, the one Studio runs its HyperFrames calls in, with what HyperFrames' Chrome needs. `copy` is the render's
    copy of the project (written), `dir` the edit's own project (only read: its source clip), `tmp` the render's temp folder (written),
    `facts` this Mac's (settings.js factsOf), `node` Studio's. The network probe on the Reel Kit By-Hand Checks page writes the very same
    (spikes/2026-12-02-render-no-network/netprobe.mjs). */
export function renderProfiles({ checkout, home, copy, dir, tmp, facts, node }) {
  const inputs = { checkout, project: copy, readOnly: [dir], kit: kitDir(home), rkHome: reelKitHome(home), facts, tmp, programs: programsOf(home, node) };
  return { python: renderProfile({ ...inputs, chrome: false }), hf: renderProfile(inputs) };
}

/** `text` as a regular expression matches it, letter for letter. */
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// --- The meta record (Decision 7) ---

const pad = (n) => String(n).padStart(2, "0");
/** A moment as a meta record's name gives it, in the Mac's zone: `<YYYY-MM-DD>_<HH-MM-SS>`. */
const metaStamp = (at) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}_${pad(at.getHours())}-${pad(at.getMinutes())}-${pad(at.getSeconds())}`;

/** A folder `path` of the project's own, made when it is not there (never through a link, never with the folders above it), or a throw. */
function ownFolder(path) {
  try {
    const kind = lstatSync(path);
    if (kind.isSymbolicLink() || !kind.isDirectory()) throw new Error(`${path} is not a folder of the project's own`);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    mkdirSync(path);
  }
}

/** Whether `file` is a render in the project `dir`'s own renders/: a plain file (no link) named straight in `<dir>/renders/`, that folder
    a folder of the project's own and not a link, and the file's real path inside that folder's real path. */
export function renderInProject(dir, file) {
  try {
    if (typeof file !== "string" || !isAbsolute(file)) return false;
    const renders = join(dir, "renders");
    if (join(renders, basename(file)) !== file) return false;
    const folder = lstatSync(renders);
    if (folder.isSymbolicLink() || !folder.isDirectory() || !lstatSync(file).isFile()) return false;
    return dirname(realpathSync.native(file)) === realpathSync.native(renders);
  } catch {
    return false;
  }
}

/** Write the meta record of a render in the project `dir`, as the app leaves one for an export (exports.js metaNameOf and metaOf read
    it): `<dir>/public/renders/<name>_<YYYY-MM-DD>_<HH-MM-SS>.meta.json`, `at` (a Date, when the render began) in the Mac's zone, holding
    `{ status: "complete", exportedTo: <file>, settings: { format: "mp4", resolution: "1080x1920" } }`, `file` the render's whole path in
    `<dir>/renders/` (renderInProject: anything else is refused). Written whole, only into a public/ and a renders/ that are the project's
    own folders and not links, never over one there already. The path it wrote; a throw when it can't. */
export function writeMeta(dir, { name, file, at }) {
  if (!plainName(name)) throw new Error(`writeMeta: ${JSON.stringify(name)} is not a project's name`);
  if (!renderInProject(dir, file)) throw new Error("writeMeta: the render is not a file in the project's own renders/ folder");
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) throw new Error("writeMeta: when it began is a Date");
  const pub = join(dir, "public");
  const kind = lstatSync(pub);
  if (kind.isSymbolicLink() || !kind.isDirectory()) throw new Error("writeMeta: public/ is not a folder of the project's own");
  const renders = join(pub, "renders");
  // Made and written in the project's own folders, gone into from the project itself (reel-kit-state.js pinned): never where a
  // link put at one of those paths meanwhile leads.
  pinned(dir, () => ownFolder("renders"), { into: ["public"] });
  const record = `${name}_${metaStamp(at)}.meta.json`;
  pinned(dir, () => {
    try {
      lstatSync(record);
      throw Object.assign(new Error("writeMeta: a record of that name is there already"), { code: "EEXIST" });
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    writeWhole(record, `${JSON.stringify({ status: "complete", exportedTo: file, settings: { ...RENDER_SETTINGS } }, null, 2)}\n`);
  }, { into: ["public", "renders"] });
  return join(renders, record);
}

// --- The render ---

/** The number of the next render of the project `slug`: one after the highest its studio.json lists or its renders/ holds, so that a
    render never writes over another. */
function nextRender(dir, slug, state) {
  const ours = new RegExp(`^${escaped(slug)}-v([1-9]\\d*)(?:-phone)?\\.mp4$`);
  const numbers = (Array.isArray(state.renders) ? state.renders : []).map((r) => ours.exec(`${r?.name}.mp4`)?.[1]);
  try {
    numbers.push(...readdirSync(join(dir, "renders")).map((name) => ours.exec(name)?.[1]));
  } catch {
    // no renders yet
  }
  const all = numbers.filter(Boolean).map(Number);
  return all.length ? Math.max(...all) + 1 : 1;
}

/** The picture cuts and reframes of the edit whose copy is `clone`, in seconds, from its timeline.json (Reel Kit's: `picture_cuts`
    and `reframes`), read the safe way (readCapped: a plain file, no link, 1 MB at most); none when it isn't there or isn't that. */
function cutsOf(clone) {
  try {
    const t = JSON.parse(readCapped(join(clone, "timeline.json"), 1024 * 1024) ?? "null");
    if (!isObject(t)) return [];
    return [...(Array.isArray(t.picture_cuts) ? t.picture_cuts : []), ...(Array.isArray(t.reframes) ? t.reframes : [])].filter((c) => typeof c === "number" && Number.isFinite(c) && c >= 0).slice(0, 10000);
  } catch {
    return [];
  }
}

/** Whether `path` is a plain file. */
const plainFile = (path) => {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
};

/** A clock: `fn` run once `ms` have passed. What cancels it. */
const startClock = (ms, fn) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

/** Run the render: `sandboxExec -f <profile> <PY> <kit>/pipeline/render.py <dir> <name> --no-deliver` in the project, in its own process
    group, recorded as the Mac's one worker (macWorkerFile) while it runs, so that the next job stops it if this run died; stopped whole
    when it runs out of time, with whatever runs under it in groups of their own (reel-kit-hf.js stopCall). Those groups are noted
    while it runs (every `track` ms; HyperFrames' browser is one), kept in the record, and killed at its end when they were left
    behind (killLeft). Once it has ended, its output is waited for `settle` ms at most, as the broker waits for a HyperFrames call's
    (reel-kit-hf.js serveHyperframes): something it started may hold the pipe open long after, and the render must still end, so that
    what was left is killed, the record taken away and the Mac's lock let go. Its time limit runs on `timer` ((ms, fn), giving what
    cancels it; startClock by default). When it started is read by `startOf` (processStart by default). `hf` is the broker serving the
    render's HyperFrames calls (reel-kit-hf.js serveHyperframes), and `served` what it reports running ({ list, rewrite }): those calls
    are kept in the Mac's record beside the render and the groups under it (they are the runner's children, never the render's, and
    the next job stops what a dead runner left by that record), and the broker is stopped, and waited for, before the record goes.
    Stopped from outside while it runs (SIGTERM, SIGINT or SIGHUP, on `signals`: detached.js catchStops), it is stopped as at its time
    limit and its end runs as always, the signal kept in `stopped.by`, by which renderReelKit ends the runner once the Mac is let go of
    (LEFT-1a): the render, its groups and its HyperFrames calls are in sessions of their own, which the runner's own end never reaches.
    { code, signal, out, timedOut }, `out` the end of what it printed. */
async function runRender({ home, dir, name, profile, env, sandboxExec, limit, grace, wait, track, run, settle, timer, hf, served, signals = process, stopped = { by: "" }, startOf = processStart, log = () => {} }) {
  const args = ["-f", profile, venvPython(home), join(kitDir(home), "pipeline", "render.py"), dir, name, "--no-deliver"];
  const child = spawn(sandboxExec, args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let out = "";
  const keep = (d) => (out = (out + d).slice(-OUT_MOST));
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  let exited = false;
  let drain = null;
  /** Whether something still held the render's output once it had ended and been waited for. */
  let held = false;
  const closed = new Promise((done) => {
    child.on("error", (e) => done({ code: 127, signal: "", error: e }));
    child.on("exit", (code, signal) => {
      exited = true;
      // Its output is waited for a moment, then let go: a process it started may hold the pipe open, and the render ends all the same.
      drain = setTimeout(() => {
        held = true;
        child.stdout.destroy();
        child.stderr.destroy();
        done({ code, signal });
      }, settle);
    });
    child.on("close", (code, signal) => done({ code, signal }));
  });
  // The Mac's record names the render and, as they are noted, the groups under it (`hf`, as a worker's record names its HyperFrames
  // calls): what a runner that died leaves is found there by the next job (stopLeftOver).
  const start = child.pid ? startOf(child.pid) : null;
  const at = new Date().toISOString();
  const under = new Map();
  const record = () => writeWhole(macWorkerFile(home), `${JSON.stringify({ pid: child.pid, start, dir, at, render: true, hf: [...[...under].map(([pid, began]) => ({ pid, start: began })), ...served.list].slice(0, RECORD_HF_MOST) })}\n`);
  // Each change in what the broker runs is written there too, while the render runs.
  served.rewrite = () => {
    if (!child.pid) return;
    try {
      record();
    } catch {
      // The record could not be written: the calls are stopped with the render all the same.
    }
  };
  // HyperFrames starts its browser in a session of its own: while the render runs, the groups under it are noted (every `track` ms,
  // one listing a look), so that a browser left by a HyperFrames that died with no clean-up goes with the render all the same.
  const tracker = setInterval(() => {
    if (!child.pid || exited) return;
    const rows = processesNow(run);
    if (rows === null) return;
    try {
      if (noteGroups(rows, child.pid, under).changed) record();
    } catch {
      // The record could not be written: the groups are noted here all the same.
    }
  }, track);
  let timedOut = false;
  // A render that has ended is never stopped again (its number may be another process's by now): what it left holding its output is
  // killed, each only while it is surely still that (killLeft), so that its output closes. One still running: everything under it, in
  // whatever groups, is asked to stop and then killed (stopCall).
  const halt = () => {
    if (!child.pid) return;
    if (exited) {
      killLeft(processesNow(run), child.pid, start, under);
      return;
    }
    void stopCall(child.pid, { grace, gone: () => exited, wait, run, start });
  };
  const cancelClock = timer(limit, () => {
    if (child.pid && !exited) timedOut = true;
    halt();
  });
  // Stopped from outside: as at its time limit, and the signal kept for renderReelKit (LEFT-1a).
  const stops = catchStops((signal) => {
    stopped.by = signal;
    halt();
  }, signals);
  try {
    // Written here, where a write that fails still runs the end below: the render it has started is stopped, its clock and its
    // look taken away, and nothing is left running that no record names.
    if (child.pid) record();
    const { code, signal } = await closed;
    return { code, signal, out, timedOut };
  } finally {
    cancelClock();
    clearTimeout(drain);
    clearInterval(tracker);
    if (child.pid && !exited) {
      // Not seen to end (the record could not be written, and nothing was waited for): the render is this runner's own child, and its
      // number and its group stay its own until this runner has seen it end, so its group is killed with no start to check by (as
      // reel-kit-hf.js stopCall kills its own child). killLeft below needs a start for one still listed, and when `ps` could not give
      // one, the render would be left running with no record and the Mac's lock let go.
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // the group is gone
      }
    }
    // Every HyperFrames call Studio ran for it is stopped and waited for, and its answers taken away, before the record that names
    // those calls goes: a call outlives no render.
    await hf.stop();
    served.rewrite = () => {};
    if (child.pid) {
      // What it left in its own group and in the groups noted under it, each only while it is surely still that (killLeft). First,
      // one more look: what is still alive in the render's own group may have started something in a group of its own since the
      // last noting, and it is found only while that parent lives.
      const rows = processesNow(run);
      if (rows !== null && stillThat(rows, child.pid, start)) {
        for (const row of rows) {
          if (row.group !== child.pid) continue;
          for (const one of groupsIn(rows, row.pid)) {
            // Not the member itself (groupsIn gives the process asked about first, as if it led a group: it is in the render's own).
            if (one.group !== child.pid && one.group !== row.pid && typeof one.start === "string" && !under.has(one.group) && under.size < UNDER_MOST) under.set(one.group, one.start);
          }
        }
      }
      killLeft(rows, child.pid, start, under);
      // Said for Jason: what held it may be something Studio could not find (a process that left both its group and its parent).
      if (held) log(`Something Reel Kit's render ${name} started still held its output after it ended, so its output was let go: what Studio could find of it was stopped.`);
      try {
        const left = JSON.parse(readCapped(macWorkerFile(home), 64 * 1024) ?? "null");
        if (isObject(left) && left.pid === child.pid) rmSync(macWorkerFile(home), { force: true });
      } catch {
        // the record is another's, or none
      }
    }
    // Last: a second signal while all this ran was taken for the first.
    stops.off();
  }
}

/** Take away what earlier renders of the edit `slug` left in Reel Kit's tmp/ (`parent`): the fixed `<slug>.render` of renders before
    each had a folder of its own, and every `<slug>.render.<letters>` a runner that died left, a link taken away as a link. A render
    that ends takes its own away; these are a dead runner's, or what a process it left made there. One that can't be taken away is
    said in the log and left: the new render's own folder is never one of them. */
function clearOldRenders(parent, slug, log) {
  let names;
  try {
    names = readdirSync(parent);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  for (const name of names) {
    if (name !== `${slug}.render` && !name.startsWith(`${slug}.render.`)) continue;
    const path = join(parent, name);
    try {
      rmSync(path, { recursive: lstatSync(path).isDirectory(), force: true });
    } catch (e) {
      log(`What an earlier render of Reel Kit's ${slug} left in its temp folders could not be taken away (${e.code || e.message}).`);
    }
  }
}

/** Copy the project `dir` into `clone` for a render, by APFS cloning (copy-on-write, so the 4K source costs nothing; a plain copy where
    the disk can't clone), links copied as links (a link in the composition is refused by its fingerprint before this), and with none
    of Studio's own names (ownName, as the Mac's disk folds a name, at any depth: studio.json, the notes for the app's agent, a
    .claude folder, a `.env`, which HyperFrames would read its browser's program from): the copy is the render's, and anything under one of those names found in it afterwards was put there by the render.
    The project's renders/ is not copied (an empty one is made): the render's file is all that comes back from it. */
export function copyProject(dir, clone) {
  cpSync(dir, clone, {
    recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false, mode: constants.COPYFILE_FICLONE,
    filter: (source) => {
      const rel = relative(dir, source);
      if (rel === "") return true;
      if (rel === "renders") return false;
      return !rel.split(sep).some(ownName);
    }
  });
  mkdirSync(join(clone, "renders"));
}

/** Bring the render `name` (and its phone copy, when it made one) from the copy's renders/ into the project's own, by renaming: only a
    plain file straight in the copy's own renders/ (renderInProject of the copy), into the project's renders/, a folder of its own and not
    a link (made when it is not there), never over a file there. The render's whole path in the project, or null when it can't come back
    (said in the log); a phone copy that can't is left in the copy and goes with it. */
function bringBack(clone, dir, name, log) {
  const from = join(clone, "renders", `${name}.mp4`);
  if (!renderInProject(clone, from)) {
    log(`Reel Kit's render ${name} is not a file in its copy's own renders folder, so it was not kept.`);
    return null;
  }
  /** Move `source` in under the name `target`, the process being in the project's own renders/ (pinned): never over a file there. */
  const moveIn = (source, target) => {
    try {
      lstatSync(target);
      return false;
    } catch (e) {
      if (e.code !== "ENOENT") return false;
    }
    renameSync(source, target);
    return true;
  };
  /** Run `fn` in the project's own renders/, gone into from the project itself (reel-kit-state.js pinned): never where a link at the
      project's path, or in that folder's place, leads. */
  const inRenders = (fn) => pinned(dir, fn, { into: ["renders"] });
  try {
    pinned(dir, () => ownFolder("renders"));
    const final = join(dir, "renders", `${name}.mp4`);
    if (!inRenders(() => moveIn(from, `${name}.mp4`)) || !renderInProject(dir, final)) {
      log(`Reel Kit's render ${name} could not be brought into its project's renders folder.`);
      return null;
    }
    const phone = join(clone, "renders", `${name}-phone.mp4`);
    if (renderInProject(clone, phone) && !inRenders(() => moveIn(phone, `${name}-phone.mp4`))) log(`Reel Kit's phone copy of ${name} could not be brought into its project.`);
    return final;
  } catch (e) {
    log(`Reel Kit's render ${name} could not be brought into its project's renders folder: ${e.code || e.message}.`);
    return null;
  }
}

/** The processes other than this run (and the one that started it) that hold the project `dir` open (the worker's holdersOf, by lsof), or
    null when that can't be asked. */
function othersHolding(dir, run) {
  const pids = holdersOf([dir], run);
  return pids === null ? null : pids.filter((pid) => pid !== process.pid && pid !== process.ppid);
}

/** Render the Reel Kit edit in the project `dir`, the record's `entry`, headless: the detached half's job of `reelkit render`. { ok, file,
    why }: `file` the render's whole path, `why` the line she reads when it wasn't rendered. The render runs in a copy of the project, so
    the project itself is never written by it: what holds is that the edit she approved, as finalize recorded it (`state.fingerprint`), is
    what renders, and that nothing she does in the app meanwhile is written over or taken for Reel Kit's. In this order:
    - renderWhy, before anything waits: an edit not `ready`, or changed in HyperFrames, renders nothing; nor one another live run renders
      (renderingBy, by its pid and start);
    - the project is marked `rendering` ({ pid, start, at }) by this run, which takes a mark her chat made with its pid for its own;
    - it waits for the Mac-wide worker lock (macLock), so that a render and a worker never run at once; inside it, a worker or render an
      earlier runner left running is stopped (the worker's stopLeftOver), what dead runners left of HyperFrames answers is taken away
      (clearAnswers), and renderWhy is asked again, as what she did meanwhile counts;
    - as a courtesy, not a guard, a project that something else holds open (lsof: the HyperFrames app, a Terminal, QuickTime) is not
      rendered, RENDER_SAY.open, each holder named in the log and left running (stopHolders): the app may read files into memory and hold
      none, so the copy is the guard;
    - the project is copied into a temp folder made new for this render alone (`<slug>.render.<six letters or digits>` beside the worker's temp
      folders, by mkdtemp, so that nothing an earlier render left can know its path: RENDER-1), as `project/` (copyProject:
      APFS clones, without Studio's own names), the copy looked over for Studio's own names (sweepProject: a find refuses it,
      RENDER_SAY.planted, `lastRender.why` "planted"), and the copy's own fingerprint compared with `state.fingerprint`: a copy that is not
      the edit she approved (an app save between the look above and the copy) renders nothing, RENDER_SAY.changed; two profiles
      written beside the worker's settings from the same inputs (renderProfile: the copy and the temp folder written, the project only
      read, for edit.py's source clip): the Python's, with no network at all (`chrome: false`), and HyperFrames' (with CHROME_NEEDS);
      Studio's broker started for the render's own HyperFrames calls (reel-kit-hf.js serveHyperframes, judged by the table's entry for
      this render alone: reel-kit-worker-tools.js finalWhy, `final` its name; a render it can't be set up for renders nothing); and Reel
      Kit's render.py run on the copy through sandbox-exec under the Python's profile, in Reel Kit's own environment (reel-kit.js
      reelKitEnv, TMPDIR the temp folder, and the two folders its npx asks Studio through) as `<slug>-v<n>`, n the next render's number,
      always with --no-deliver; the broker stopped, its calls with it, when it ends;
    - after it, whatever it ended with: first, the copy must still be the folder made for it (rootOf, recorded right after the copy:
      not a link, the same device and inode), or nothing under its path is looked at, swept or brought back, and the render fails as a
      find does (`state: "failed"`, `why: "own"`, RENDER_SAY.own); then the copy looked over again for Studio's own names (any found set aside, and the render failed,
      `state: "failed"`, `why: "own"`, RENDER_SAY.own, as the worker's run fails), and only the render and its phone copy brought back
      into the project's renders/ (bringBack); what else the render made (its own records in public/renders/, a link, anything in its
      copy's source/) stays in the copy, which is then taken away whole. `state.fingerprint` is never
      recorded again: it stays as finalize recorded it, so an edit she made in the app while it rendered is refused at her next render as
      changed in HyperFrames;
    - a render that ended 0 and came back, and an edit still `ready`: the meta record (writeMeta), then `state: "rendered"`, `lastRender`
      and the render added to `renders` with the fingerprint it ran on (`state.fingerprint`, which its copy matched), by which exports.js
      takes it only while the edit is still that one; any other: nothing kept as an export, `lastRender` says why (`qa` when Reel Kit's QA failed,
      `error`, `time`, `odd`, `record`, `own`, `planted`), the state left as it is, and she reads its line. The mark comes off, the copy is taken
      away and the lock is let go, whatever happened.
    `deps`: `sandboxExec` (always given: reel-kit-profile.js sandboxProgram), `run` (spawnSync: lsof and ps), `alive`, `startOf`, `wait`, `every` (ms
    between looks at the lock), `waitMost` (the worker's MAC_WAIT_MS: once one run has held the Mac's lock that long while this one waited,
    it gives up, seam-1: nothing is rendered, its mark comes off, `lastRender.why` is "waited" and she reads RENDER_SAY.waited), `limit`, `grace`, `track`, `settle` (ms its output is waited for once it has ended), `timer` (the clock
    its limit runs on: a test's, to start it only once its stand-in is ready), `facts` (settings.js factsOf of ctx.settings by default), `node` (Studio's), `log`,
    `copy` (copyProject; a test's, to change the copy between the steps), `signals` (process: where SIGTERM, SIGINT and SIGHUP are caught
    while it renders, LEFT-1a) and `endBy` (detached.js endBy: how this run ends by such a signal once all is let go of; a test's).
    `ctx`: `home`, `settings`, `checkout`, `node`, `deps` (its `env`, else process.env: the run's own environment, reel-kit.js reelKitBase;
    RK7-11), `now`. */
export async function renderReelKit(ctx, target, deps = {}) {
  const stopped = { by: "" };
  try {
    return await renderOnce(ctx, target, deps, stopped);
  } finally {
    // Stopped from outside while it rendered (LEFT-1a): the render, what it started and its HyperFrames calls are stopped by now, its
    // mark and the Mac's lock let go of, and this run ends by that signal, as it would have.
    if (stopped.by) (deps.endBy ?? endBy)(stopped.by, deps.signals ?? process);
  }
}

/** renderReelKit's run itself: `stopped` is handed to runRender, which keeps there a signal that stopped it. */
async function renderOnce(ctx, { dir, entry }, deps, stopped) {
  const {
    sandboxExec, run = spawnSync, alive = isRunning, startOf = processStart, wait = (ms) => new Promise((r) => setTimeout(r, ms)),
    every = 2000, limit = RENDER_MS, grace = 5000, track = 2000, settle = 2000, timer = startClock, facts, node = ctx.node ?? process.execPath,
    log = () => {}, copy = copyProject, waitMost = MAC_WAIT_MS, frames: lookAtFrames = checkFrames
  } = deps;
  const home = ctx.home;
  sandboxProgram(sandboxExec, "renderReelKit");
  const refuse = (why) => ({ ok: false, file: null, why });
  const first = readState(dir);
  /** Mark the project, read and written in its own folder in one go (reel-kit-state.js pinned). A project whose path is a link, or
      not a folder, is never written through: said once, and the render goes on to refuse it at its next look. */
  let unwritten = false;
  const mark = (fields) => {
    try {
      pinned(dir, () => writeStateHere({ ...(readStateHere() ?? {}), ...fields }));
    } catch (e) {
      if (!unpinned(e)) throw e;
      if (!unwritten) log(`Reel Kit's project at ${dir} is no longer the folder Studio made (a link, or nothing, is at its path), so nothing was written through it.`);
      unwritten = true;
    }
  };
  // Her chat's mark for this very run comes off when it renders nothing.
  const unmark = () => {
    try {
      if (readState(dir)?.rendering?.pid === process.pid) mark({ rendering: undefined });
    } catch {
      // the mark dies with this run
    }
  };
  const why = renderWhy(dir, first);
  if (why) {
    unmark();
    return refuse(why);
  }
  if (!isObject(entry) || !plainName(entry.name) || typeof first.slug !== "string" || !SLUG.test(first.slug)) {
    unmark();
    return refuse(RENDER_SAY.unread);
  }
  const slug = first.slug;
  if (first.rendering?.pid !== process.pid && renderingBy(first, alive, startOf)) return refuse(RENDER_SAY.busy);
  const at = new Date(ctx.now ? ctx.now() : Date.now());
  mark({ rendering: { pid: process.pid, start: startOf(process.pid) ?? undefined, at: at.toISOString() } });

  const lock = macLock(home);
  mkdirSync(dirname(lock), { recursive: true });
  const took = await waitForMac(lock, "reelkit render", { alive, startOf, wait, every, most: waitMost });
  if (took === null) {
    // One run held the Mac longer than any job or render may (seam-1): nothing is rendered, and the edit stays ready, to render again.
    const holder = readCapped(lock, 4096) ?? "";
    log(`Reel Kit's render of ${slug} waited ${Math.round(waitMost / 3600000)} hours for this Mac, held the whole time by ${holder.slice(0, 300)}, and was not run: Jason looks at what holds the Mac's Reel Kit lock (${lock}).`);
    try {
      if (readState(dir)?.rendering?.pid === process.pid) mark({ rendering: undefined, lastRender: { at: at.toISOString(), qa: "", why: "waited" } });
    } catch {
      // the mark dies with this run
    }
    return refuse(RENDER_SAY.waited);
  }
  // The render's temp folder: one of its own, made new by this run in Reel Kit's tmp/ under a name no one can know before (mkdtemp, for
  // this user alone), never a fixed path (RENDER-1). A process an earlier render left, still confined by that render's profile, may
  // write that render's folder, and could have put a link at a fixed path, or swapped a folder of the copy for one while Studio copied
  // the project in: it can write nothing of this one's.
  const tmps = dirname(workerTmp(home, `${slug}.render`));
  let tmp = null;
  let clone = null;
  /** What the render's temp folder is (rootOf: device and inode), once this run has made it: a write root of the render's sandbox,
      and the folder the copy is in. undefined until then: a temp folder an earlier render left is never gone into. */
  let tmpRoot;
  try {
    await stopLeftOver(home, { alive, startOf, grace, wait, log });
    // As a worker's run does once it holds the Mac: what dead runners left in Studio's place for HyperFrames answers is taken away, as
    // the render's Python reads that place too.
    try {
      clearAnswers(reelKitHome(home));
    } catch (e) {
      log(`The answers an earlier Reel Kit worker left could not be taken away: ${e.code || e.message}.`);
    }
    const state = readState(dir);
    const again = renderWhy(dir, state);
    if (again) {
      mark({ rendering: undefined });
      return refuse(again);
    }
    // An install may have changed Reel Kit while the render waited (it holds this lock while it runs).
    if (!reelKitReady(home, { alive })) {
      mark({ rendering: undefined });
      return refuse(RENDER_SAY.notSetUp);
    }
    // A courtesy: she is told to close the app first. The copy, not this look, keeps her edits from Reel Kit's build.
    const holding = othersHolding(dir, run);
    if (holding?.length) {
      await stopHolders({ dirs: [dir], said: `Before Reel Kit's render of ${slug}`, run, startOf: (pid) => startOf(pid), log });
      mark({ rendering: undefined });
      return refuse(RENDER_SAY.open);
    }
    const name = `${slug}-v${nextRender(dir, slug, state)}`;
    const began = new Date(ctx.now ? ctx.now() : Date.now());
    try {
      clearOldRenders(tmps, slug, log);
      mkdirSync(tmps, { recursive: true });
      tmp = mkdtempSync(join(tmps, `${slug}.render.`));
    } catch (e) {
      log(`The temp folder of Reel Kit's render of ${slug} could not be made (${e.code || e.message}), so nothing was rendered.`);
      mark({ rendering: undefined });
      return refuse(RENDER_SAY.failed);
    }
    tmpRoot = rootOf(tmp);
    clone = join(tmp, "project");
    // The copy is made from the project's folder itself (pinned), by its own names: what a link at its path leads to is never
    // copied to where the render's code can read it.
    let threw = null;
    try {
      pinned(dir, () => {
        try {
          copy(".", clone);
        } catch (e) {
          threw = { e };
        }
      });
    } catch (e) {
      if (!unpinned(e)) throw e;
      log(`Reel Kit's project at ${dir} is no longer the folder Studio made (a link, or nothing, is at its path), so it was not copied and nothing was rendered.`);
      mark({ rendering: undefined });
      return refuse(RENDER_SAY.unread);
    }
    if (threw) throw threw.e;
    // The copy is a write root of the render's sandbox: what it is (device and inode) is recorded now, before anything sandboxed runs,
    // and every look into it after is only into that folder.
    const root = rootOf(clone);
    // What the copy holds before the render runs: anything under Studio's own names fails it (said as such in status), and so does a copy
    // that is not the edit she approved (an app save between the look above and the copy), which renders nothing.
    if (sweepProject(home, slug, clone, { said: `Before Reel Kit's render of ${slug}`, log, root }).planted.length) {
      mark({ rendering: undefined, lastRender: { at: began.toISOString(), name, qa: "", why: "planted" } });
      return refuse(RENDER_SAY.planted);
    }
    let copied = null;
    try {
      copied = compositionFingerprint(clone);
    } catch {
      copied = null;
    }
    if (copied !== state.fingerprint) {
      log(`Reel Kit's ${slug} changed as it was copied for its render, so it was not rendered.`);
      mark({ rendering: undefined });
      return refuse(RENDER_SAY.changed(typeof state.name === "string" && state.name.trim() !== "" ? state.name : "This edit"));
    }
    // The edit's picture cuts and reframes (its timeline.json, in seconds), read from the copy before anything of the render's runs:
    // the frame on such a cut may be one Reel Kit shows a layer's absence on, on purpose (post-wall, search-suggest), so the look passes
    // a flag there (reel-kit-frames.js).
    const cuts = cutsOf(clone);
    // Two profiles from the same inputs: the Python's, with no network at all, and the one Studio runs its HyperFrames calls in, with
    // what HyperFrames' Chrome needs (CHROME_NEEDS). Both beside the worker's settings, out of the render's reach.
    const profiles = renderProfiles({ checkout: ctx.checkout ?? thisCheckout(), home, copy: clone, dir, tmp, facts: facts ?? factsOf(home, ctx.settings, {}), node });
    const profile = renderProfileFile(home, slug);
    writeWhole(profile, profiles.python);
    const hfProfile = renderHfProfileFile(home, slug);
    writeWhole(hfProfile, profiles.hf);
    // Reel Kit's own environment, and the variables no file of the copy may set for HyperFrames (reel-kit.js hyperframesPins: its `.env`
    // loader adds only what is not there already): HyperFrames' own, Studio's alone. The Python's adds the two folders its npx asks
    // Studio through, as the worker's does: so the npx starts nothing itself. Made from the same base as the worker's (reelKitBase,
    // RK7-11), of which reelKitEnv takes HOME alone: no caller hands one in.
    const studioEnv = { ...reelKitEnv({ home, node, base: reelKitBase({ home, env: ctx.deps?.env || process.env }) }), ...hyperframesPins(home), TMPDIR: tmp };
    const answers = answersDirOf(reelKitHome(home), `${slug}.render`);
    const env = { ...studioEnv, [HF_ASK]: askDirOf(tmp), [HF_ANSWERS]: answers };
    // Studio serves the Python's HyperFrames calls while it runs, judged by the table's entry for this render alone (`final`, its own
    // name: render.py's `check`, and its `render -q delivery` into the copy's own renders/, in the copy's public/), each run under
    // hfProfile. Its own limit is left at the broker's (longer than a render's), so that the render's own limit is the one that
    // stops a render, and its calls with it. A render it can't be set up for renders nothing.
    const last = { at: began.toISOString(), name };
    const leave = (fields, said) => {
      mark({ rendering: undefined, ...fields });
      return refuse(said);
    };
    // What Studio's look at the render's frames found, each render's (reel-kit-frames.js): kept in lastRender.
    const looked = [];
    const rendered = join(clone, "renders", `${name}.mp4`);
    // Both renders, when there are two, share one limit, so that the Mac's lock is held no longer than one render may hold it (with
    // the looks, under MAC_WAIT_MS: a job waiting for the Mac never gives up on a render that is still within its limit).
    const until = Date.now() + limit;
    for (let round = 1; ; round++) {
      const left = round === 1 ? limit : until - Date.now();
      if (left <= 0) {
        log(`Reel Kit's render ${name} had no time left to be rendered again, so nothing was kept.`);
        return leave({ lastRender: { ...last, frames: looked, qa: "passed", why: "time" } }, RENDER_SAY.failed);
      }
      // Studio serves the Python's HyperFrames calls while it runs, judged by the table's entry for this render alone (`final`, its own
      // name: render.py's `check`, and its `render -q delivery` into the copy's own renders/, in the copy's public/), each run under
      // hfProfile. Its own limit is left at the broker's (longer than a render's), so that the render's own limit is the one that
      // stops a render, and its calls with it. A render it can't be set up for renders nothing. A render again (stray frames) is
      // served by a broker of its own.
      const served = { list: [], rewrite: () => {} };
      let hf;
      try {
        hf = serveHyperframes({
          ask: askDirOf(tmp), answers, profile: hfProfile, node, cli: hfCli(home), env: studioEnv, name: slug, sandboxExec,
          tools: { project: clone, kit: kitDir(home), rkHome: reelKitHome(home), bin: binDir(home), final: name },
          // Whether a call's asker (the npx render.py started) still runs is asked of the Mac itself: the asker is a real process
          // here, whatever `alive` a caller gives for the lock's holder and a mark's run.
          grace, wait, settle, run, startOf: (pid) => startOf(pid), alive: isRunning, log,
          running: (list) => {
            served.list = list;
            served.rewrite();
          }
        });
      } catch (e) {
        log(`Studio could not be set up to run HyperFrames for Reel Kit's render of ${slug}, so nothing was rendered: ${e.code || e.message}.`);
        mark({ rendering: undefined, lastRender: { at: began.toISOString(), name, qa: "", why: "error", ...(looked.length ? { frames: looked } : {}) } });
        return refuse(RENDER_SAY.failed);
      }
      let ran;
      try {
        ran = await runRender({ home, dir: clone, name, profile, env, sandboxExec, limit: left, grace, wait, track, run, settle, timer, startOf, log, hf, served, signals: deps.signals ?? process, stopped });
      } finally {
        // runRender stops it before its record goes; here too, in case it threw before its own end ran.
        await hf.stop();
      }
      const lastNow = looked.length ? { ...last, frames: looked } : last;
      // The render could move its copy away and put a link (or another folder) at its path, so that what follows went wherever that led:
      // a copy that is no longer the folder recorded is not looked over, swept or brought back from, and fails as the render's own find
      // does. The project itself is never the render's to write, so its studio.json says so.
      if (tmpRoot === null || rootOf(tmp) !== tmpRoot || rootOf(clone) === null || rootOf(clone) !== root) {
        log(`After Reel Kit's render of ${slug}, its copy or its temp folder is no longer the folder Studio made (it was replaced, by a link or another folder), so nothing in it was looked at or brought back.`);
        return leave({ state: "failed", why: "own", lastRender: { ...lastNow, qa: "", why: "own" } }, RENDER_SAY.own);
      }

      // What the render left: Studio's own names in its copy fail it. Nothing else in the copy is looked for: it is taken away whole.
      const planted = sweepProject(home, slug, clone, { said: `After Reel Kit's render of ${slug}`, log, root }).planted;
      if (planted.length) return leave({ state: "failed", why: "own", lastRender: { ...lastNow, qa: "", why: "own" } }, RENDER_SAY.own);
      if (ran.code !== 0 || !plainFile(rendered)) {
        const qa = /QA failed/.test(ran.out);
        // A stop from outside (a restart, a log-out: catchStops, LEFT-1a) is no broken render: she says it again (LBS-N1).
        const failed = qa ? "qa" : ran.timedOut ? "time" : stopped.by ? "stopped" : "error";
        const ended = `ended ${ran.code ?? ran.signal} (${failed})${stopped.by ? `, Studio's run of it stopped by ${stopped.by}` : ""}`;
        const file = renderOutFile(home, slug);
        try {
          writeWhole(file, `Reel Kit's render of ${slug}, begun ${last.at}, ${ended}. The end of what it printed:\n\n${plainOutput(ran.out)}`);
          log(`Reel Kit's render of ${slug} ${ended}; what it printed is in ${file}.`);
        } catch (e) {
          log(`Reel Kit's render of ${slug} ${ended}; what it printed could not be kept: ${e.code || "unwritten"}.`);
        }
        return leave({ lastRender: { ...lastNow, qa: qa ? "failed" : "", why: failed } }, qa ? RENDER_SAY.qaFailed : failed === "stopped" ? RENDER_SAY.stopped : RENDER_SAY.failed);
      }
      // Reel Kit's checks passed it. Studio looks at its frames before it is kept (reel-kit-frames.js): a frame of the page at another
      // time, flashed in for one frame (RK7, 4 Dec 2026), which those checks don't catch. A render with any is rendered once more; a
      // second with any is not kept. One that couldn't be looked at is kept, and the log says so.
      // A stop from outside while it looks (or one runRender kept after the render had ended) starts no second render.
      const stops = catchStops((signal) => {
        stopped.by = signal;
      }, deps.signals ?? process);
      let seen;
      try {
        seen = lookAtFrames(rendered, { ffmpeg: join(binDir(home), "ffmpeg"), wrap: [sandboxExec, "-f", profile], env: studioEnv, cuts });
      } finally {
        stops.off();
      }
      looked.push(seen);
      if (stopped.by) {
        log(`Reel Kit's render of ${slug} was stopped by ${stopped.by} once it had rendered, so it was not looked at again or kept.`);
        return leave({ lastRender: { ...last, frames: looked, qa: "passed", why: "stopped" } }, RENDER_SAY.stopped);
      }
      if (!seen.checked) {
        log(`Reel Kit's render ${name} could not be looked at for stray frames (${seen.why}), so it is kept as Reel Kit's own checks passed it.`);
        break;
      }
      if (!seen.stray.length) break;
      const at = seen.stray.map((one) => `${one.at} s`).join(", ");
      if (round >= 2) {
        log(`Reel Kit's render ${name} had stray frames again on its second render (at ${at}), so nothing was kept: Jason looks at it.`);
        return leave({ lastRender: { ...last, frames: looked, qa: "passed", why: "frames" } }, RENDER_SAY.frames);
      }
      log(`Reel Kit's render ${name} has ${seen.stray.length === 1 ? "a stray frame" : "stray frames"} (at ${at}), so it is rendered again.`);
      // The bad render and its phone copy go before the next, so that nothing of the first can be taken for the second's.
      // Taken away by their names in the copy's own renders/, gone into from the copy itself (pinned, by the copy recorded before the
      // render ran): never through a link the render put at renders/ or at the copy's path. One that isn't so keeps nothing, as
      // bringBack refuses it, and renders no more.
      try {
        pinned(clone, () => {
          for (const file of [`${name}.mp4`, `${name}-phone.mp4`]) rmSync(file, { force: true });
        }, { root, into: ["renders"] });
        // The first broker's folder for requests, in the render's own temp folder, goes too, a link there as a link: the next broker
        // makes it new.
        pinned(tmp, () => rmSync(basename(askDirOf(tmp)), { recursive: true, force: true }), { root: tmpRoot });
      } catch (e) {
        if (!unpinned(e) && e.code !== "ENOENT") throw e;
        log(`Reel Kit's render ${name} left its copy's renders folder not as Studio made it (a link, or nothing), so nothing was taken away through it or kept.`);
        return leave({ lastRender: { ...last, frames: looked, qa: "passed", why: "odd" } }, RENDER_SAY.oddRender);
      }
    }
    // A job that took the edit while it rendered (its state no longer ready) is left its own: this render is of an edit no longer there.
    if (readState(dir)?.state !== "ready") {
      log(`Reel Kit's ${slug} was taken out of ready while it rendered, so its render was not kept as an export.`);
      return leave({}, RENDER_SAY.moved);
    }
    const final = bringBack(clone, dir, name, log);
    if (final === null) return leave({ lastRender: { ...last, frames: looked, qa: "passed", why: "odd" } }, RENDER_SAY.oddRender);
    try {
      writeMeta(dir, { name: entry.name, file: final, at: began });
    } catch (e) {
      log(`Reel Kit's render of ${slug} is made, but its record could not be written: ${e.code || e.message}.`);
      return leave({ lastRender: { ...last, frames: looked, qa: "passed", why: "record" } }, RENDER_SAY.unrecorded);
    }
    const phone = join(dir, "renders", `${name}-phone.mp4`);
    const renders = [...(Array.isArray(state.renders) ? state.renders : []), { name, file: `renders/${name}.mp4`, phone: plainFile(phone) ? `renders/${name}-phone.mp4` : null, at: last.at, fingerprint: state.fingerprint }];
    mark({ state: "rendered", rendering: undefined, lastRender: { ...last, frames: looked, qa: "passed", why: "" }, renders });
    return { ok: true, file: final, why: "" };
  } catch (e) {
    log(`Reel Kit's render of ${slug} could not be done: ${e.code || e.message}.`);
    try {
      mark({ rendering: undefined, lastRender: { at: at.toISOString(), qa: "", why: "error" } });
    } catch {
      // said in the log
    }
    return refuse(RENDER_SAY.failed);
  } finally {
    // The temp folder is the render's own, made by this run, with the copy in it: taken away whole, a link in it as a link. But only
    // while it is still the folder this run made: the render could take that folder away and put a link at its path, and a delete
    // through that path would then go wherever the link led, with no sandbox around it. A temp folder that is no longer ours is left as
    // it is (the next render of the edit takes a link there away as a link: clearOldRenders), and so is one this run never made.
    try {
      if (tmpRoot !== undefined && tmpRoot !== null && rootOf(tmp) === tmpRoot) rmSync(tmp, { recursive: true, force: true });
      else if (tmpRoot !== undefined) log(`Reel Kit's temp folder for the render of ${slug} is no longer the folder Studio made, so nothing was taken away through it.`);
    } catch (e) {
      log(`Reel Kit's copy of ${slug} for its render could not be taken away: ${e.code || e.message}.`);
    }
    releaseEpisodeLock(lock, took.text);
  }
}

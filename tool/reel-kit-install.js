// Installing a pinned Reel Kit beside Studio's toolchain (spec 2026-11-23 Reel Kit in Studio, section 2; plan Task 5).
//
// installPlan says, for a dropped Reel Kit (reel-kit-drop.js readDrop), what the install would do: each step in order, in her words,
// and whether it is needed or is "here already" (made before, as the pin has it). Or one line saying why it won't be installed: an
// installed Mac (Decision 10) takes only the fingerprint Studio pins. runInstall carries the plan out, stage by stage
// (reel-kit-stages.js), and passes Reel Kit's credit line on for the caller to show once. It is all or nothing: until the last stage,
// Reel Kit's own `setup.sh --check`, ends READY, what each stage replaced is kept aside, and if anything fails or is stopped it all
// goes back, so the version in use is left as it was. Only after READY is `.setup-version` written (Reel Kit writes it only without
// --check, which Studio never runs: without it setup.sh and setup.py pip install unpinned packages and fetch what they like).
//
// Nothing here reaches the network or starts a program by itself: `programs` are given (absolute paths: Studio's node, npm, ffmpeg
// and ffprobe from findPrograms, curl, /bin/sh, tar, and ditto as `unzip`), `run` starts them and `fetch` downloads, by default
// `curl -fsSL --proto =https --proto-redir =https -o <dest> <url>` through setup/install.js runProgram. Tests give stand-ins for all of them.
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { reelKitInstallLockOf as installLockFile, reelKitWorkerLockOf as workerLockOf, releaseEpisodeLock, runningRun, takeEpisodeLock } from "./detached.js";
import { PIN, kitDir, pinFrom, reelKitHome, venvPython, npxAsks } from "./reel-kit.js";
import { isRunning } from "./run.js";
import { runProgram } from "./setup/install.js";
import { workFolder } from "./settings.js";
import { INSTALL_WHY, STAGES, cutoutHeld, ownFfmpegHere, pathsOf } from "./reel-kit-stages.js";
import { commit, recoverAll, rollBack, takeAway, there } from "./reel-kit-swap.js";

export { INSTALL_WHY };
/** The ids of the steps, in the order they run. */
export const STEP_IDS = Object.freeze(STAGES.map((s) => s.id));

const HERE_ALREADY = ": here already";

/** The lock an install holds while it runs: one for the whole Mac, beside the settings in Application Support. It is detached.js's
    reelKitInstallLockOf, the name busy.js reads it by too, passed on as it is (an export of the import, so that no cycle of imports
    can find it not yet made). */
export { installLockFile };
/** The mark an install of the version in use leaves while it changes the shared world (runInstall): written before its first stage,
    taken away once it is whole or put back whole. One left there is an install killed half way: nothing is ready until an install ends. */
export const installUnfinishedFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "reel-kit-install.unfinished");

/** A file's text with its end trimmed, or null. */
function textOf(path) {
  try {
    return readFileSync(path, "utf8").trimEnd();
  } catch {
    return null;
  }
}

/** Whether this Mac's Reel Kit may run a job (spec section 2): the pin's kit is there with Reel Kit's Python, its own check ended READY for
    the pin's version (`.setup-version`, which only that check writes), the venv's `reel-kit.pth` names this kit's pipeline (a pin bumped
    with the old venv left is not set up), its npx is the one that asks Studio for HyperFrames inside a worker (reel-kit.js npxAsks),
    no install is running (its lock held by a live run) and none was left half way (its mark).
    `alive` is how a run is known to be running. */
export function reelKitReady(home, { alive = isRunning } = {}) {
  // Its npx asks Studio for HyperFrames inside a worker (RK21, option 1): one set up before that would start HyperFrames itself, in the
  // worker's sandbox, where its Chrome can't run. The install writes it anew, and so does an app update (refreshReelKitPrograms).
  return kitHere(home) && setUpBesidesNpx(home) && npxAsks(home) && settledWhy(home, alive) === "";
}

/** Whether the pin's kit is there. */
function kitHere(home) {
  try {
    return lstatSync(join(kitDir(home), "pipeline", "new.py")).isFile();
  } catch {
    return false;
  }
}

/** Whether everything an install makes but the npx is as the pin has it: Reel Kit's Python, `.setup-version` and the venv's `reel-kit.pth`. */
function setUpBesidesNpx(home) {
  try {
    // A venv's python is a link to the Python it was made from: what it leads to must be a file.
    if (!statSync(venvPython(home)).isFile()) return false;
  } catch {
    return false;
  }
  if (textOf(join(reelKitHome(home), ".setup-version")) !== PIN.version) return false;
  const minor = PIN.python.split(".").slice(0, 2).join(".");
  return textOf(join(reelKitHome(home), ".venv", "lib", `python${minor}`, "site-packages", "reel-kit.pth")) === join(kitDir(home), "pipeline");
}

/** "" when no install is running (its lock held by a live run) and none was left half way (its mark), else which: "installing" or
    "unfinished". */
function settledWhy(home, alive) {
  if (runningRun(home, "", alive, installLockFile(home)) !== null) return "installing";
  try {
    lstatSync(installUnfinishedFile(home));
    return "unfinished";
  } catch {
    return "";
  }
}

/** Whether this Mac's cutout is set up as the pin `pin` has it (PIN by default): REEL_KIT_HOME's tools/cutout is a folder (no link) with
    Studio's note of that pin, the model by its SHA-256 and each package at its version, where HyperFrames looks (reel-kit.js
    cutoutLayout). Only then does Studio run cutout.py's background removal (reel-kit-worker.js); without it an edit still runs, and
    the cutout is refused in a line that says it isn't set up. Reel Kit's readiness (reelKitReady) does not wait on it: a Mac set up
    before the cutout stage has none until its install is run again from a chat, which the update path never does (it downloads
    nothing: refreshReelKitPrograms). Reading only; it hashes the model, about 176 MB. */
export const cutoutReady = (home, pin = PIN) => cutoutHeld(pathsOf(home, pin, pin.version).cutout, pin);

/** What refreshReelKitPrograms says, each a fixed line: why it did nothing, or what went wrong. */
export const REFRESH_WHY = Object.freeze({
  noKit: "Reel Kit isn't set up on this Mac, so there is nothing to refresh.",
  current: "Reel Kit's programs are already the ones this Studio writes.",
  installing: "A Reel Kit install is running, so its programs are left to it.",
  unfinished: "A Reel Kit install was left half way: only a whole install, from a chat, sets that right.",
  busy: "A Reel Kit edit holds this Mac, so its programs are left as they are until the next update.",
  notSetUp: "Reel Kit needs more than its programs set up again: run its install from a chat.",
  download: "Reel Kit's programs would need its own ffmpeg downloaded, which an update never does: run its install from a chat.",
  putBack: "Reel Kit's programs couldn't be set up again, and were left as they were.",
  notPutBack: "Reel Kit's programs couldn't be set up again, nor put back whole: run its install from a chat."
});

/** The Mac's worker lock, which one Reel Kit job at a time holds (reel-kit-worker.js macLock, which imports this file, is the same):
    detached.js's reelKitWorkerLockOf, the name busy.js reads it by too, passed on as it is. */
export { workerLockOf };

/** How long Studio's ffmpeg is given to say what it encodes. */
const ENCODERS_MS = 20000;

/** The update path's hook: at the end of each app update, silent ones included, it sets Reel Kit's programs (tools/bin, the bin stage)
    up again on a Mac whose Reel Kit is set up but whose npx is an old one, so that Reel Kit doesn't read "needs setting up again" until
    someone runs its install from a chat. Resolves `{ state, why }` and never throws:
    - "fresh": nothing to do. No kit is set up, or the npx already asks Studio.
    - "skipped" (`why` one of REFRESH_WHY's lines): it must not run with no one there. An install is running or was left half way; a
      Reel Kit job holds the Mac's worker lock; something else an install makes is not as the pin has it (Reel Kit's Python,
      `.setup-version`, the venv's `reel-kit.pth`); or the stage would have to download Reel Kit's own ffmpeg (Studio's ffmpeg has no
      libvpx-vp9, or didn't answer in time, and tools/ffmpeg-<version> isn't already there, stamped).
    - "done": under the Mac's worker lock (taken as a job takes it, let go at the end), it ran the bin stage's own `make`, with the
      install's journal, and the npx now asks Studio. What it set aside is taken away.
    - "failed": the stage failed, or the npx it wrote still doesn't ask, and tools/bin was put back as it was (REFRESH_WHY.putBack), or
      could not be put back whole (notPutBack).
    It asks nothing, opens no window and downloads nothing (the stage is given a fetch that refuses). It is bounded in time: one run of
    Studio's ffmpeg (`-hide_banner -encoders`) with a time limit, `encodersMs`, after which it is given up on; the stage is given that
    answer and runs nothing else. It writes only REEL_KIT_HOME/tools/bin, its `.new` and `.old` beside it during the swap, and the
    worker lock while it holds it. `programs` are Studio's node, ffmpeg and ffprobe by their whole paths (unedited.js findPrograms);
    `alive` tells a live run; `run` runs a program (runCaptured); `asks` is reel-kit.js npxAsks (a test gives its own). */
export async function refreshReelKitPrograms(home, { programs, alive = isRunning, run = runCaptured, encodersMs = ENCODERS_MS, asks = npxAsks } = {}) {
  const say = (state, why = "") => ({ state, why });
  let held = null;
  let ctx = null;
  // Undoes what this run swapped in and takes away what it was building: true when tools/bin is whole as it was.
  const putBack = () => {
    if (!ctx) return true;
    let whole = rollBack(ctx);
    try {
      takeAway(ctx, `${ctx.paths.bin}.new`);
    } catch {
      whole = false;
    }
    return whole;
  };
  try {
    if (typeof home !== "string" || home === "" || !kitHere(home)) return say("fresh", REFRESH_WHY.noKit);
    // Each check is made again once the lock is held: an install or a job may have started meanwhile.
    const judged = () => {
      if (asks(home)) return say("fresh", REFRESH_WHY.current);
      const settled = settledWhy(home, alive);
      if (settled) return say("skipped", REFRESH_WHY[settled]);
      if (!setUpBesidesNpx(home)) return say("skipped", REFRESH_WHY.notSetUp);
      return null;
    };
    const before = judged();
    if (before) return before;
    const given = programs ?? {};
    if (!["node", "ffmpeg", "ffprobe"].every((name) => typeof given[name] === "string" && isAbsolute(given[name]))) return say("failed", REFRESH_WHY.putBack);
    const lock = workerLockOf(home);
    const took = takeEpisodeLock(lock, "reelkit refresh", alive);
    if (!took.taken) return say("skipped", REFRESH_WHY.busy);
    held = { lock, text: took.text };
    const inLock = judged();
    if (inLock) return inLock;

    // One run of Studio's ffmpeg about its encoders, given up on after encodersMs.
    const stop = new AbortController();
    let timer = null;
    const gaveUp = new Promise((resolveIt) => {
      timer = setTimeout(() => {
        stop.abort();
        resolveIt({ code: null, out: "" });
      }, encodersMs);
    });
    const encoders = await Promise.race([
      Promise.resolve().then(() => run(given.ffmpeg, ["-hide_banner", "-encoders"], { env: { HOME: home, PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8" }, signal: stop.signal })).catch(() => ({ code: null, out: "" })),
      gaveUp
    ]);
    clearTimeout(timer);
    const vp9 = encoders?.code === 0 && /\blibvpx-vp9\b/.test(String(encoders.out ?? ""));
    ctx = {
      home, drop: null, pin: PIN, version: PIN.version, programs: given, signal: undefined, journal: [], paths: pathsOf(home, PIN, PIN.version),
      // The stage asks Studio's ffmpeg about its encoders again: it is given the answer above, and may run nothing else.
      run: (program, args) => Promise.resolve(program === given.ffmpeg && args.join(" ") === "-hide_banner -encoders" ? encoders : { code: 1, out: "" }),
      fetch: () => Promise.resolve({ code: 1 })
    };
    if (!vp9 && !ownFfmpegHere(ctx)) return say("skipped", REFRESH_WHY.download);
    const bin = STAGES.find((stage) => stage.id === "bin");
    try {
      await bin.make(ctx);
    } catch {
      return say("failed", putBack() ? REFRESH_WHY.putBack : REFRESH_WHY.notPutBack);
    }
    if (!asks(home)) return say("failed", putBack() ? REFRESH_WHY.putBack : REFRESH_WHY.notPutBack);
    // Whole: what was set aside goes. One that can't be taken away is left: the next swap takes it away.
    for (const { aside } of ctx.journal.splice(0)) {
      try {
        if (aside) takeAway(ctx, aside);
      } catch {
        // Left for the next swap.
      }
    }
    return say("done");
  } catch {
    return say("failed", putBack() ? REFRESH_WHY.putBack : REFRESH_WHY.notPutBack);
  } finally {
    if (held) {
      try {
        releaseEpisodeLock(held.lock, held.text);
      } catch {
        // A lock that can't be let go is a dead run's to the next job, which takes it over.
      }
    }
  }
}

/** How long setUpCutout gives itself: thirty minutes, its whole download (cutoutDownloadBytes, about 256 MB) at about 1.2 Mbit/s,
    then a few seconds to unpack and check it. */
export const CUTOUT_MS = 30 * 60 * 1000;
/** What the cutout downloads, in bytes, for the pin `pin`: its model and each npm tarball (256,093,792 for Reel Kit 1.2.0's pin). */
export const cutoutDownloadBytes = (pin = PIN) => pin.cutout.model.bytes + pin.cutout.packages.reduce((n, p) => n + p.bytes, 0);

/** What setUpCutout says, each a fixed line: why it did nothing, or what went wrong. None names a path. */
export const CUTOUT_WHY = Object.freeze({
  noKit: "Reel Kit isn't set up on this Mac, so neither is its cutout.",
  current: "Reel Kit's cutout is already set up.",
  installing: "A Reel Kit install is running, so the cutout is left to it.",
  unfinished: "A Reel Kit install was left half way: only a whole install, from a chat, sets that right.",
  busy: "A Reel Kit edit holds this Mac, so the cutout is set up another time.",
  timedOut: "Reel Kit's cutout took too long to download, so it was left as it was. It is tried again another time.",
  stopped: "Setting up Reel Kit's cutout was stopped, and it was left as it was.",
  failed: "Reel Kit's cutout couldn't be set up, so it was left as it was. It is tried again another time.",
  notPutBack: "Reel Kit's cutout couldn't be set up, nor put back whole: run Reel Kit's install from a chat."
});

/** The cutout's own stage, run alone with no one there: a named spare for anything that runs unattended (release 2's quiet step sets
    the cutout up as a stage of its own, not through this; the review of the fix pull request, F6). Resolves `{ state, why }` and never
    throws:
    - "fresh": the cutout is already set up as the pin has it (cutoutReady), and nothing was left half made.
    - "skipped" (`why` one of CUTOUT_WHY's lines): no Reel Kit kit on this Mac; an install is running or was left half way; or a Reel
      Kit job holds the Mac's worker lock (unless `lockHeld`).
    - "done": the cutout stage's own `make` ran (reel-kit-stages.js), and the cutout is now whole where HyperFrames looks.
    - "failed": a download wasn't the pin's or couldn't be had, tar failed, the time limit passed ("timedOut") or `signal` said stop
      ("stopped"). The cutout is left exactly as it was (none, or the one in use), and nothing half made is left.
    It asks nothing and shows nothing: it runs no program but `tar` (each with nothing to read from: runCaptured), fetches nothing but
    the pin's addresses, opens no window and needs no yes. It downloads cutoutDownloadBytes (the model is copied instead when the one
    in use is already the pin's), and gives up after `timeoutMs` (CUTOUT_MS by default), stopping the download it is in. `fetch` and
    `run` must end when the signal they are given says stop, as curlFetch and runCaptured do.
    It is safe to stop halfway, or to kill, and to run again: it builds in `tools/cutout.new` and swaps it in last, whole, so a part
    made before is never taken as installed (cutoutReady reads only `tools/cutout`, and checks its model's SHA-256); the next run
    takes away a `.new`, and finds a `.old` (a run killed in its swap) whole or not: put back when the cutout is not whole, taken
    away when it is. It holds the Mac's worker lock while it changes anything (taken as a job takes it, let go at the end), unless
    the caller holds it already and says so (`lockHeld`). `tar` is the program that unpacks the npm tarballs (/usr/bin/tar); `curl`
    is the one curlFetch downloads with, when no `fetch` is given; `alive` tells a live run; `pin` is PIN (a test gives its own). */
export async function setUpCutout(home, { pin = PIN, tar = "/usr/bin/tar", curl = "/usr/bin/curl", fetch, run = runCaptured, signal, timeoutMs = CUTOUT_MS, lockHeld = false, alive = isRunning } = {}) {
  const say = (state, why = "") => ({ state, why });
  let held = null;
  let ctx = null;
  let timer = null;
  let timedOut = false;
  const stop = new AbortController();
  const onStop = () => stop.abort();
  // Undoes what this run swapped in and takes away what it was building: true when the cutout is whole as it was.
  const putBack = () => {
    if (!ctx) return true;
    let whole = rollBack(ctx);
    try {
      takeAway(ctx, `${ctx.paths.cutout}.new`);
    } catch {
      whole = false;
    }
    return whole;
  };
  const failed = (why) => say("failed", putBack() ? why : CUTOUT_WHY.notPutBack);
  try {
    if (typeof home !== "string" || !isAbsolute(home) || !kitHere(home)) return say("skipped", CUTOUT_WHY.noKit);
    const paths = pathsOf(home, pin, pin.version);
    const target = paths.cutout;
    const leftOver = () => there(`${target}.new`) || there(`${target}.old`);
    if (!leftOver() && cutoutHeld(target, pin)) return say("fresh", CUTOUT_WHY.current);
    const settled = settledWhy(home, alive);
    if (settled) return say("skipped", CUTOUT_WHY[settled]);
    if (signal?.aborted) return say("failed", CUTOUT_WHY.stopped);
    if (!lockHeld) {
      const lock = workerLockOf(home);
      mkdirSync(dirname(lock), { recursive: true });
      const took = takeEpisodeLock(lock, "reelkit cutout", alive);
      if (!took.taken) return say("skipped", CUTOUT_WHY.busy);
      held = { lock, text: took.text };
    }
    // Each check again, now that nothing else changes the Mac's Reel Kit.
    const inLock = settledWhy(home, alive);
    if (inLock) return say("skipped", CUTOUT_WHY[inLock]);
    ctx = { home, drop: null, pin, version: pin.version, programs: { tar }, run, fetch: fetch ?? curlFetch({ curl, home }), signal: stop.signal, journal: [], paths };
    // What a run that was stopped or killed left: a `.old` is the cutout that was in use, set aside in a swap that never finished. Put
    // back when what is in its place isn't whole, taken away when it is. A `.new` is always taken away.
    if (there(`${target}.old`)) {
      if (cutoutHeld(target, pin)) takeAway(ctx, `${target}.old`);
      else {
        takeAway(ctx, target);
        renameSync(`${target}.old`, target);
      }
    }
    takeAway(ctx, `${target}.new`);
    if (cutoutHeld(target, pin)) return say("fresh", CUTOUT_WHY.current);

    timer = setTimeout(() => {
      timedOut = true;
      stop.abort();
    }, timeoutMs);
    signal?.addEventListener("abort", onStop, { once: true });
    const stage = STAGES.find((s) => s.id === "cutout");
    try {
      await stage.make(ctx);
    } catch {
      return failed(timedOut ? CUTOUT_WHY.timedOut : stop.signal.aborted ? CUTOUT_WHY.stopped : CUTOUT_WHY.failed);
    }
    if (stop.signal.aborted) return failed(timedOut ? CUTOUT_WHY.timedOut : CUTOUT_WHY.stopped);
    if (!cutoutHeld(target, pin)) return failed(CUTOUT_WHY.failed);
    // Whole: what was set aside goes. One that can't be taken away is left: the next run takes it away.
    for (const { aside } of ctx.journal.splice(0)) {
      try {
        if (aside) takeAway(ctx, aside);
      } catch {
        // Left for the next run.
      }
    }
    return say("done");
  } catch {
    return failed(timedOut ? CUTOUT_WHY.timedOut : CUTOUT_WHY.failed);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onStop);
    if (held) {
      try {
        releaseEpisodeLock(held.lock, held.text);
      } catch {
        // A lock that can't be let go is a dead run's to the next job, which takes it over.
      }
    }
  }
}

/** Runs a program to its end with setup/install.js runProgram, keeping what it printed: `{ code, out }`. */
export async function runCaptured(program, args, { env, signal } = {}) {
  let out = "";
  const { code } = await runProgram(program, args, { env, signal, errors: { write: (text) => (out += text) } });
  return { code, out };
}

/** The fetch an install uses unless it is given another: `curl -fsSL --proto =https --proto-redir =https -o <dest> <url>` (https alone,
    a redirect too), in an environment of its own. `{ code }`. */
export const curlFetch = ({ curl, home }) => (url, dest, { signal } = {}) =>
  runCaptured(curl, ["-fsSL", "--proto", "=https", "--proto-redir", "=https", "-o", dest, url], { env: { HOME: home, PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8" }, signal });

/** The context a stage is given. `programs` is null when only planning. */
const contextOf = ({ home, drop, pin, programs = null, run, fetch, signal }) => ({
  home, drop, pin, version: drop.version, programs, run, fetch, signal, journal: [], paths: pathsOf(home, pin, drop.version)
});

/** The steps a dev Mac runs for a Reel Kit of another version than the one in use (Decision 10: beside it, never over it): its KIT
    with its licence, and its own HyperFrames, in folders of their own. The shared world (the venvs, Python and uv, models, the
    transcription model, GSAP, tools/bin, ffmpeg and .setup-version) and the check stay the version in use's until this one is pinned. */
export const BESIDE = Object.freeze(["kit", "hyperframes"]);

const checkedPin = (pin) => (pin === PIN ? PIN : pinFrom(JSON.stringify(pin)));

/** What installing `drop` would do: `{ refused, steps: [{ id, words, needed }], pin, mode, beside }`. `refused` is "" or the one line
    why it won't be installed, and then there are no steps. `pin` is the pin of the version in use (PIN; a test gives its own), and
    `mode` "dev" (the Mac Studio) or "installed" (only the fingerprint Studio pins; that Mac's pin is always PIN).
    - A drop of the version in use must be the pinned one, by its fingerprint, in either mode; it is installed whole, check and all.
    - On a dev Mac a drop of another version is installed beside the one in use (`beside`: only the BESIDE steps), from `next`, the
      pin written for it from its download; with no such pin it is refused. Each other step's words say it is kept for the version in use.
    Each step's `words` end ": here already" when it is not needed. Reading only: it runs nothing and changes nothing. */
export function installPlan({ home, drop, pin = PIN, next, mode }) {
  if (mode !== "dev" && mode !== "installed") throw new Error(`installPlan: mode must be "dev" or "installed", not ${mode}`);
  const pinned = mode === "installed" ? PIN : checkedPin(pin);
  const refuse = (line) => ({ refused: line, steps: [], pin: pinned, mode, beside: false });
  if (!drop?.ok) return refuse(drop?.why || INSTALL_WHY.noDrop);
  if (mode === "installed" && drop.fingerprint !== PIN.fingerprint) return refuse(INSTALL_WHY.untested);
  const beside = drop.version !== pinned.version;
  if (!beside && drop.fingerprint !== pinned.fingerprint) return refuse(INSTALL_WHY.sameVersion(drop.version));
  let used = pinned;
  if (beside) {
    used = next ? checkedPin(next) : null;
    if (!used || used.version !== drop.version || used.fingerprint !== drop.fingerprint) return refuse(INSTALL_WHY.noPinYet);
  }
  if (drop.hyperframes !== used.hyperframes.version) return refuse(INSTALL_WHY.hyperframes);
  if (drop.gsap !== used.gsap.version) return refuse(INSTALL_WHY.gsap);
  const ctx = contextOf({ home, drop, pin: used });
  const steps = STAGES.map((stage) => {
    if (beside && !BESIDE.includes(stage.id)) return { id: stage.id, words: INSTALL_WHY.kept(stage.words(ctx)), needed: false };
    const needed = !stage.here(ctx);
    return { id: stage.id, words: needed ? stage.words(ctx) : `${stage.words(ctx)}${HERE_ALREADY}`, needed };
  });
  return { refused: "", steps, pin: used, mode, beside };
}

/** Takes away the folder a zip was unpacked into (readDrop's `scratch`), and only that: a real folder (no link) inside
    `<work folder>/.toolchain/incoming/`. Anything else is left where it is. */
export function takeAwayScratch(home, drop) {
  const scratch = drop?.scratch;
  if (typeof scratch !== "string" || scratch === "") return;
  try {
    const incoming = realpathSync(join(workFolder(home), ".toolchain", "incoming"));
    const at = resolve(scratch);
    if (!lstatSync(at).isDirectory()) return;
    if (!realpathSync(at).startsWith(`${incoming}/`)) return;
    rmSync(at, { recursive: true, force: true });
  } catch {
    // Nothing there, or no incoming folder: nothing to take away.
  }
}

/** Carries out `plan` for `drop`: `{ ok, lines, credit, leftOver }`. `lines` are her words, a line a step ("<step>: done.", "<step>:
    here already.", or, beside the version in use, "<step>: kept for the version in use until this one is pinned.") and, when it
    stops, why and what was left; `leftOver` names any set-aside `.old` a whole install couldn't take away (the next run does);
    `credit` is Reel Kit's credit line from a check that ended READY ("" else), for the caller to show once. `progress` hears
    `{ step, words, state }` (state "running", "done", "skipped", "kept" or "failed"). Each stage checks again, as it runs, whether
    what it makes is here already. The drop's scratch folder is taken away at the end either way. */
export async function runInstall({ home, drop, plan, programs, run = runCaptured, fetch, progress = () => {}, signal }) {
  const lines = [];
  try {
    if (!plan || plan.refused || !drop?.ok) return { ok: false, lines: [plan?.refused || drop?.why || INSTALL_WHY.noDrop], credit: "", leftOver: [] };
    // Installing the version in use changes the shared world jobs run on: marked unfinished until it is whole or put back whole.
    const marks = !plan.beside;
    if (marks) {
      mkdirSync(dirname(installUnfinishedFile(home)), { recursive: true });
      writeFileSync(installUnfinishedFile(home), `${drop.version}\n`);
    }
    const unmark = () => {
      if (marks) rmSync(installUnfinishedFile(home), { force: true });
    };
    const given = { sh: "/bin/sh", tar: "/usr/bin/tar", unzip: "/usr/bin/ditto", ...programs };
    const ctx = contextOf({ home, drop, pin: plan.pin, programs: given, run, fetch: fetch ?? curlFetch({ curl: given.curl, home }), signal });
    recoverAll(ctx, STAGES.flatMap((stage) => stage.targets(ctx)));
    let credit = "";
    for (const stage of STAGES) {
      const words = stage.words(ctx);
      const tell = (state) => progress({ step: stage.id, words, state });
      if (plan.beside && !BESIDE.includes(stage.id)) {
        tell("kept");
        lines.push(`${INSTALL_WHY.kept(words)}.`);
        continue;
      }
      try {
        if (signal?.aborted) throw Object.assign(new Error(INSTALL_WHY.stopped), { line: INSTALL_WHY.stopped });
        tell("running");
        const made = stage.here(ctx) ? "skipped" : await stage.make(ctx);
        if (made === "skipped") {
          tell("skipped");
          lines.push(`${words}${HERE_ALREADY}.`);
        } else {
          if (made?.credit) credit = made.credit;
          tell("done");
          lines.push(`${words}: done.`);
        }
      } catch (e) {
        tell("failed");
        lines.push(e?.line ?? INSTALL_WHY.failed(words));
        let whole = rollBack(ctx);
        // What the failed stage was building is taken away too: nothing of this run is left half made.
        for (const target of STAGES.flatMap((s) => s.targets(ctx))) {
          try {
            takeAway(ctx, `${target}.new`);
          } catch {
            whole = false;
          }
        }
        lines.push(whole ? INSTALL_WHY.leftAsWas : INSTALL_WHY.notPutBack);
        if (whole) unmark();
        return { ok: false, lines, credit: "", leftOver: [] };
      }
    }
    // Whole: what was set aside goes. One that can't be taken away is named in leftOver (for Jason), and the next run takes it away.
    let leftOver = [];
    try {
      leftOver = commit(ctx);
    } catch {
      leftOver = ctx.journal.map(({ aside }) => aside).filter(Boolean);
    }
    unmark();
    return { ok: true, lines, credit, leftOver };
  } finally {
    takeAwayScratch(home, drop);
  }
}

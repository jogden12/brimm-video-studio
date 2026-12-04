// Installing a pinned Reel Kit beside Studio's toolchain (spec 2026-11-23 Reel Kit in Studio, section 2; plan Task 5).
//
// installPlan says, for a dropped Reel Kit (reel-kit-drop.js readDrop), what the install would do: each step in order, in her words,
// and whether it is needed or is "here already" (made before, as the pin has it). Or one line saying why it won't be installed: an
// installed Mac (Decision 10) takes only the fingerprint Studio pins. runInstall carries the plan out, stage by stage
// (reel-kit-stages.js), and passes Reel Kit's credit line on for the caller to show once. It is all or nothing but for the cutout:
// until the last stage, Reel Kit's own `setup.sh --check`, ends READY, what each stage replaced is kept aside, and if anything fails
// or is stopped it all goes back, so the version in use is left as it was; a cutout that fails alone goes back by itself, and the
// install goes on without it (Jason's decision, CI-6). Only after READY is `.setup-version` written (Reel Kit writes it only without
// --check, which Studio never runs: without it setup.sh and setup.py pip install unpinned packages and fetch what they like).
//
// quietStep sets the version in use up with nobody there, for upkeep's quiet chore: one stage a call, each kept once it is made,
// under Reel Kit's install lock and the Mac's worker lock, so that a Mac that is seldom quiet for long still gets there: a download
// cut short goes on from its part at the next call, and one that came down whole in a stage that did not end is not fetched again.
// kitInHand gives the chore its kit: the one already on this Mac at the pin, or the shared zip in BRIMM Video, unpacked into a folder
// of this Mac's own; the zip being there at all is the switch.
//
// Nothing here reaches the network by itself. Outside `run` it starts four fixed programs by their full paths, with fixed words:
// on a Mac `/bin/cp -c`, with which a runner that keeps its downloads' parts (quietStep, setUpCutout) clones each kept part into its
// place (reel-kit-stages.js placed, dropbox.js cloneFile); `/usr/bin/caffeinate`, which keeps the Mac awake while quietStep works
// (filing.js caffeinate); and, for kitInHand, `/usr/bin/ditto`, which unpacks the shared zip (reel-kit-drop.js readDrop's default
// unzip), and `/usr/bin/stat`, which reads the flags of a zip whose blocks don't cover its size, to tell a Dropbox file that is only
// online (dropbox.js isWhole). Every other program is given in `programs` (absolute paths: Studio's node, npm, ffmpeg and ffprobe
// from findPrograms, curl, /bin/sh, tar, and ditto as `unzip`), `run` starts them and `fetch` downloads, by default curlFetch's
// `curl -q -fsSL --proto =https --proto-redir =https` with its limits, through setup/install.js runProgram. Tests give stand-ins for
// `programs`, `run` and `fetch`; each of the four can be given one too (placed's `ctx.clone`, quietStep's `keepAwake`, kitInHand's
// `unzip` and `whole`).
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { updatingWhy } from "./busy.js";
import { reelKitInstallLockOf as installLockFile, reelKitWorkerLockOf as workerLockOf, releaseEpisodeLock, runningRun, takeEpisodeLock } from "./detached.js";
import { isWhole } from "./dropbox.js";
import { caffeinate } from "./filing.js";
import { PIN, kitDir, pinFrom, reelKitHome, venvPython, npxAsks } from "./reel-kit.js";
import { readDrop } from "./reel-kit-drop.js";
import { isRunning } from "./run.js";
import { runProgram } from "./setup/install.js";
import { rootGone, workFolder } from "./settings.js";
import { INSTALL_WHY, STAGES, cutoutHeld, fault, kitMatches, ownFfmpegHere, pathsOf } from "./reel-kit-stages.js";
import { commit, kindOf, recoverAll, rollBack, takeAway, there } from "./reel-kit-swap.js";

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
    before the cutout stage, or by an install whose cutout alone failed (CI-6), has none until upkeep's quiet chore sets it up
    (quietStep, whose last stage it is) or its install is run again from a chat; the update hook never does (it downloads nothing:
    refreshReelKitPrograms). Reading only; it hashes the model, about 176 MB. */
export const cutoutReady = (home, pin = PIN) => cutoutHeld(pathsOf(home, pin, pin.version).cutout, pin);

/** What refreshReelKitPrograms says, each a fixed line: why it did nothing, or what went wrong. */
export const REFRESH_WHY = Object.freeze({
  noKit: "Reel Kit isn't set up on this Mac, so there is nothing to refresh.",
  current: "Reel Kit's programs are already the ones this Studio writes.",
  installing: "A Reel Kit install is running, so its programs are left to it.",
  unfinished: "A Reel Kit install was left half way: a laptop sets that right by itself while Reel Kit's zip is in BRIMM Video, and any Mac does when Reel Kit's install is run again from a chat.",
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
  unfinished: "A Reel Kit install was left half way: a laptop sets that right by itself while Reel Kit's zip is in BRIMM Video, and any Mac does when Reel Kit's install is run again from a chat.",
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
      ("stopped"). The cutout is left exactly as it was (none, or the one in use), and nothing half made is left but the parts of its
      downloads in `.downloads`, kept for the next run (below).
    It asks nothing and shows nothing: through `run` it runs no program but `tar` (each with nothing to read from: runCaptured); on a
    Mac, reel-kit-stages.js placed starts `/bin/cp -c` itself (dropbox.js cloneFile), which asks nothing, to clone each kept part into
    its place; it fetches nothing but the pin's addresses, opens no window and needs no yes. It downloads cutoutDownloadBytes (the
    model is copied instead when the one in use is already the pin's), and gives up after `timeoutMs` (CUTOUT_MS by default), stopping
    the download it is in. Each download comes down into a part of its own in Reel Kit's `.downloads` (`.downloads/<sha256>.part`,
    reel-kit-stages.js fetchChecked), kept from one run to the next: one that was cut (a stop, the time limit, a kill or a line that
    dropped), so that the next run goes on from where it stopped, and a whole one until the cutout is whole, when it is taken away
    (dropParts), so that the next run fetches nothing it had whole. `fetch` and `run` must end when the signal they are given says
    stop, as curlFetch and runCaptured do.
    It is safe to stop halfway, or to kill, and to run again: it builds in `tools/cutout.new` and swaps it in last, whole, so a part
    made before is never taken as installed (cutoutReady reads only `tools/cutout`, and checks its model's SHA-256); the next run
    takes away a `.new`, and finds a `.old` (a run killed in its swap) whole or not: put back when the cutout is not whole, taken
    away when it is. It holds the Mac's worker lock while it changes anything (taken as a job takes it, let go at the end), unless
    the caller holds it already and says so (`lockHeld`). It stops nothing a dead Reel Kit job left running (render.py, its npx, a
    `claude`), unlike a chat's install, which stops them since the fix pull request, and upkeep's chore, which stops them through
    quietStep's `afterLocks`: a caller that takes this spare up stops those first (reel-kit-worker.js stopLeftOver). `tar` is the
    program that unpacks the npm tarballs (/usr/bin/tar); `curl` is the one curlFetch downloads with, when no `fetch` is given;
    `alive` tells a live run; `pin` is PIN (a test gives its own). */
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
    // `parts`: a whole download's part is kept until the cutout is whole (reel-kit-stages.js fetchChecked), as quietStep keeps them.
    ctx = { home, drop: null, pin, version: pin.version, programs: { tar }, run, fetch: fetch ?? curlFetch({ curl, home }), signal: stop.signal, journal: [], paths, parts: [] };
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
    dropParts(ctx);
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

/** The order quietStep sets Reel Kit up in, one stage a call, with nobody there. `final` is Chrome's stage then Reel Kit's own check,
    run once, last but for the cutout, as the act that writes `.setup-version`; the cutout comes after it, so that Reel Kit's edits can
    run sooner, as the cutout stage of STAGES under the call's own locks. */
export const QUIET_ORDER = Object.freeze(["kit", "python", "venv", "mp", "hyperframes", "gsap", "models", "whisper", "bin", "final", "cutout"]);
/** How long one call of quietStep gives its stage: twenty minutes, well inside the take-over's half hour. */
export const QUIET_STEP_MS = 1200000;
/** The room the largest stage needs at its peak, in bytes: the transcription model's 1,530,571,735, rounded up. */
export const QUIET_ROOM = 2000000000;
/** The free space kept on the home's disk besides, in bytes: health.js's FREE_FLOOR, which a test holds it to (not imported, since
    health.js loads much). */
export const QUIET_FLOOR = 10000000000;

/** What quietStep says, each a fixed line, never a path: why it did nothing, why it waits, or that Reel Kit is whole. A stage that
    fails says its own line (INSTALL_WHY's); a fault before any stage, before the call had its locks or its context, says `failed`,
    which names no cause it can't know (the internet least of all). Each comes with a fixed reason of its own (upkeep-record.js
    REEL_KIT_REASONS), which is what upkeep's chore keeps: it keeps no line. */
export const QUIET_WHY = Object.freeze({
  noKit: "There is no Reel Kit in BRIMM Video to set up, so nothing was done.",
  busy: "Reel Kit is in use on this Mac, so it is set up another time.",
  room: "This Mac has too little room for the next part of Reel Kit, so it waits.",
  slice: "That part of Reel Kit is still coming down, and goes on at the next quiet moment.",
  whole: "Reel Kit is set up on this Mac.",
  updating: "BRIMM Video Studio is being updated on this Mac, so Reel Kit is set up another time.",
  stopped: "Setting Reel Kit up was stopped part way, and goes on at the next quiet moment.",
  failed: "Setting Reel Kit up couldn't begin on this Mac, so nothing was done; it is tried again later, by itself."
});

/** The command quietStep's locks name, by which `reelkit status` tells the chore's hold on Reel Kit's install lock from a chat install's. */
export const QUIET_COMMAND = "reelkit quiet";

/** The bytes free to this account on the disk that holds `path`, as health.js reads them. */
const freeOf = (path) => {
  const s = statfsSync(path);
  return s.bavail * s.bsize;
};

const stageOf = (id) => STAGES.find((stage) => stage.id === id);
/** The stages of STAGES an id of QUIET_ORDER runs: `final` is Chrome's, then the check's. */
const stagesOf = (id) => (id === "final" ? [stageOf("chrome"), stageOf("check")] : [stageOf(id)]);
/** Whether the id `id` of QUIET_ORDER (any but `final`, which quietMissing judges) is here, by each stage's own look: the kit's (which
    leaves real `__pycache__` folders out), and bin's with no programs (as at planning). A look that throws is not here. */
function quietHere(id, ctx) {
  try {
    return Boolean(stageOf(id).here(id === "bin" ? { ...ctx, programs: null } : ctx));
  } catch {
    return false;
  }
}
/** The ids of QUIET_ORDER that are not here, in its order. `final` is here while `.setup-version` is the pin's version (`checked`) and
    every stage before it is here: a check is of the set it checked, so one that has changed since (a pin changed within its version,
    or a piece lost) needs the check again. */
function quietMissing(ctx, checked) {
  const missing = [];
  for (const id of QUIET_ORDER) if (!(id === "final" ? checked && missing.length === 0 : quietHere(id, ctx))) missing.push(id);
  return missing;
}

/** Sets `target` aside as `<target>.old`, noted in the journal as a swap with nothing in its place: commit takes it away, and rollBack
    (or, after a run killed half way, recoverAll) puts it back. */
function setAside(ctx, target) {
  const aside = `${target}.old`;
  takeAway(ctx, aside);
  renameSync(target, aside);
  ctx.journal.push({ target, aside });
}

/** Takes away the parts of the downloads a stage used, once the stage is kept (reel-kit-stages.js fetchChecked notes each in
    `ctx.parts`). One that can't be taken away now goes with the rest once Reel Kit is whole. */
function dropParts(ctx) {
  for (const part of ctx.parts.splice(0)) {
    try {
      takeAway(ctx, part);
    } catch {
      // Taken away with the rest once Reel Kit is whole.
    }
  }
}

/** The folder in BRIMM Video that holds the shared zip of Reel Kit: beside `.studio-status`, a dot folder, so that BRIMM Ops' scan
    skips it, and outside every drop folder, which alone the import watches. */
export const SHARED_KIT = ".reel-kit";

/** The shared zip of the pin's Reel Kit in BRIMM Video (`root`): one zip, named by the pin's version. Claude puts it there, on
    Jason's yes, and every laptop's upkeep sets that Reel Kit up from it, by itself (kitInHand). */
export const sharedKitZip = (root, pin = PIN) => join(root, SHARED_KIT, `reel-kit-${pin.version}.zip`);

/** Why what is at the shared zip's name is not taken: never a path. The chore keeps only that it was refused (its reason "refused",
    upkeep.js reelKitChore), in upkeep's record and log. */
const SHARED_WHY = Object.freeze({
  notFile: "What is in BRIMM Video in place of Reel Kit's zip isn't a file, so nothing was set up from it: ask Jason.",
  unread: "Reel Kit's zip in BRIMM Video couldn't be read, so nothing was set up from it: ask Jason."
});

/** The kit already on this Mac at the pin, as a drop quietStep takes: { ok: true, kit, version, fingerprint, hyperframes, gsap, license },
    or null. Its folder (kitDir, no link) and its licence beside it (a file) are there, and its fingerprint is the pin's, by the kit stage's
    own look (reel-kit-stages.js kitMatches), which leaves out the real `__pycache__` folders Reel Kit's own check leaves; its HyperFrames
    and GSAP are the pin's. It is not read with readDrop, which refuses a path inside `.toolchain`, where Studio keeps it. Never throws. */
export function pinnedDropOf(home, pin = PIN) {
  try {
    const kit = kitDir(home, pin.version);
    const license = pathsOf(home, pin, pin.version).license;
    if (kindOf(kit) !== "folder" || kindOf(license) !== "file") return null;
    if (!kitMatches(kit, pin.fingerprint)) return null;
    return { ok: true, kit, version: pin.version, fingerprint: pin.fingerprint, hyperframes: pin.hyperframes.version, gsap: pin.gsap.version, license };
  } catch {
    return null;
  }
}

/**
 * The kit upkeep's quiet chore sets Reel Kit up from (upkeep.js reelKitChore), by the shared zip in BRIMM Video (`root`), which is the
 * switch: Jason's yes to put it there is his yes to set that Reel Kit up on every laptop, a stage at each quiet moment, and with it
 * gone nothing more is set up, whatever is on the Mac. Never throws. One of, in this order:
 * - { from: "none" }: `home` or `root` is not a whole path, BRIMM Video is gone (rootGone), or nothing is at sharedKitZip(root, pin).
 * - { from: "refused", why }: something there that is not a plain file (a folder, a link), or cannot be looked at: never a folder of
 *   files, or what a link leads to.
 * - { from: "here", drop }: the kit on this Mac at the pin (pinnedDropOf), so the zip is not read again for each stage.
 * - { from: "not-yet" }: Dropbox has not brought the zip down whole (`whole`, dropbox.js isWhole), and nothing of it is read.
 * - Otherwise readDrop unpacks it (with `unzip`, ditto by default) into a folder of this Mac's own,
 *   `<work folder>/.toolchain/incoming/<random>`, never beside it, and reads it there: its refusal is { from: "refused", why }, that
 *   folder taken away; else { from: "shared", drop }, `drop.scratch` that folder, for the caller to take away (takeAwayScratch).
 * Nothing is run from Dropbox, and whether what came down is set up at all is the pin's to say, inside the signed app, through
 * installPlan: an installed Mac takes only the fingerprint Studio pins.
 */
export function kitInHand({ home, root, pin = PIN, whole = isWhole, unzip } = {}) {
  try {
    if (typeof home !== "string" || !isAbsolute(home)) return { from: "none" };
    if (typeof root !== "string" || !isAbsolute(root) || rootGone(root)) return { from: "none" };
    const zip = sharedKitZip(root, pin);
    let found;
    try {
      found = lstatSync(zip);
    } catch (e) {
      return e?.code === "ENOENT" || e?.code === "ENOTDIR" ? { from: "none" } : { from: "refused", why: SHARED_WHY.unread };
    }
    if (!found.isFile()) return { from: "refused", why: SHARED_WHY.notFile };
    const here = pinnedDropOf(home, pin);
    if (here) return { from: "here", drop: here };
    if (!whole(zip)) return { from: "not-yet" };
    let drop;
    try {
      drop = readDrop(zip, { home, ...(unzip ? { unzip } : {}) });
    } catch {
      return { from: "refused", why: SHARED_WHY.unread };
    }
    if (!drop?.ok) {
      takeAwayScratch(home, drop);
      return { from: "refused", why: drop?.why || SHARED_WHY.unread };
    }
    return { from: "shared", drop };
  } catch {
    return { from: "refused", why: SHARED_WHY.unread };
  }
}

/** Sets the pinned Reel Kit up with nobody there, one stage a call (Jason's "By itself, quietly"): upkeep's quiet chore calls it on a
    quiet run that takes no update, again and again while the run says go on (release 3, upkeep.js reelKitChore: back to back), with the kit in hand (`drop`: kitInHand's, the kit on this Mac at the pin, or the shared zip as
    reel-kit-drop.js readDrop read it). Resolves `{ state, stage, why, reason, done, total, code, credit }` and never throws. `state` is
    "fresh" (Reel Kit is whole, and nothing changed: QUIET_WHY.whole), "done" (`stage` was set up and kept), "skipped" (`why`
    QUIET_WHY's noKit, busy or updating: nothing was done), "waiting" (room, slice or stopped: `stage` waits), "failed" (installPlan's
    refusal, the stage's own line, INSTALL_WHY's, or QUIET_WHY.failed for a fault before it had its locks, or in the caller's
    `afterLocks`, when nothing of Reel Kit was changed) or "stale" (what came down is not what the pin names, which only a new build
    follows, so the chore does not try it again on this build); `stage` an id of QUIET_ORDER or ""; `reason` the fixed word upkeep's
    record keeps (upkeep-record.js REEL_KIT_REASONS): a skip's or a wait's own (noKit, busy, updating, room, slice, stopped),
    "refused" for installPlan's refusal, "failing" for any other failure, and "" for fresh, done and stale; `done` how many of
    QUIET_ORDER's `total` are here (both 0 until it has looked); `code` the exit code of a download that failed (curl's), else null;
    `credit` Reel Kit's credit line from a `final` stage that was kept, its check having ended READY (as runInstall's `credit`), else
    "", for upkeep's record to keep and `reelkit status` to say once.
    In order: no kit in hand, or a home that is not a whole path, is skipped; a plan installPlan refuses fails; it takes Reel Kit's
    install lock, then, unless the caller holds it already (`lockHeld`), the Mac's worker lock, either held by another run being
    busy; with both held, an update's live marker is skipped; then the caller's `afterLocks`, when it gives one, is awaited once (one
    that throws fails the call, QUIET_WHY.failed, with nothing of Reel Kit touched); then what a run killed half way left is put right
    (recoverAll) and its half-way mark taken away; then the first id of QUIET_ORDER that is not here (`final` while `.setup-version`
    is not the pin's version, or while a stage before it is not here) is set up, if the home's disk has QUIET_ROOM to spare above
    QUIET_FLOOR (else it waits), with this process keeping the Mac awake (`keepAwake`, CI-8: idle sleep held off until upkeep's run
    ends, at most the stage's time later; resuming covers a lid shut all the same), under a stop that fires after `timeoutMs` (slice)
    or when `signal` says stop (stopped), and is kept (commit), and the parts of its downloads with it. Both locks are let go before
    it answers.
    It keeps each stage because a call is bounded, by its time limit and by how long the Mac stays quiet: a Mac seldom quiet for long
    still gets there, a stage at a time, and nothing kept is fetched again. A stage that fails or is stopped puts back only what it
    swapped in and takes away what it was building, every earlier stage left as it is, and the parts of its downloads are kept, the
    whole ones too, so that the next call fetches nothing it had whole and goes on from the one that was cut (reel-kit-stages.js
    fetchChecked): on a slow line a stage of several files, the transcription model's or the cutout's, would otherwise never end.
    `final` comes last and once because `.setup-version`, which only Reel Kit's own check writes, stays the one gate reelKitReady
    reads, so Reel Kit never reads as set up half way; the check, with its render, runs once, after every stage it checks is here.
    For the same reason a stage before `final` made again on a Mac whose check passed (a pin changed within its version, or a piece
    lost) first sets `.setup-version` aside, in its own journal: kept with the stage, it stays away, so that no job starts on a Reel
    Kit changed half way, until `final` runs the check again on the changed set; a stage that fails or is stopped puts it back, and
    the Reel Kit that was checked stays in use.
    The half-way mark is never written, for the same reason: no install runs while the install lock is held, so a mark is only ever a
    killed install's, and is taken away here.
    The cutout runs here, as the cutout stage of STAGES under the call's own locks, and not through setUpCutout, whose own look would
    see this call's install lock and skip; it comes after `final`, so that Reel Kit's edits can run without waiting on it.
    It looks at the marker once it holds its locks because a take-over (or another update) whose marker went up after upkeep's run
    looked may have had its idle answers before this call's lock was taken, so the stage yields to it; one that writes its marker
    after this look sees the lock (idleWhy: "Reel Kit is being set up") and waits.
    It awaits `afterLocks` there, with both locks held, past the marker's look and before recoverAll, because upkeep's chore stops
    there what a dead Reel Kit job left running (render.py, its npx, a `claude`: reel-kit-worker.js stopLeftOver, then clearAnswers),
    as a chat's install does since the Reel Kit fix pull request (#83), so that no stage swaps tools/bin or the kit under them; a call
    that skips touches nothing, so it stops nothing. The hook is the caller's: reel-kit-worker.js, which imports this file, is never
    imported here. One that throws fails the call before anything of Reel Kit is touched, as a chat's install sets nothing up when
    its stop fails.
    It ends on a whole Reel Kit with the bin stage's own make (seam-2) because an app moved or updated leaves tools/bin naming a node
    that may still be there, which the planning look, and the update hook's look at the npx's text, pass over: the make asks the
    programs' ffmpeg about its encoders and compares every link exactly, so it is set right here ("done", `stage` "bin"), and when
    nothing changed the parts no stage still needs are taken away ("fresh").
    It reaches the network only through `fetch` (curlFetch by default) and `run` (runCaptured), as runInstall does, and only for what
    the pin names. `programs` are runInstall's; `mode` "installed", the default, takes only the fingerprint Studio pins, and "dev" a
    test's pin too (installPlan); `alive` tells a live run; `free` says the bytes free to this account on the home's disk; `now` is
    the time, in milliseconds; `afterLocks`, none by default, is the caller's own act inside both locks (above). */
export async function quietStep({ home, drop, programs, pin = PIN, mode = "installed", alive = isRunning, run = runCaptured, fetch, free = freeOf, timeoutMs = QUIET_STEP_MS, lockHeld = false, signal, keepAwake = caffeinate, now = Date.now, afterLocks = null } = {}) {
  let at = "";
  let done = 0;
  let total = 0;
  const say = (state, reason, why = "", code = null) => ({ state, stage: at, why, reason, done, total, code, credit: "" });
  // Reel Kit's credit line, from the check of a `final` stage: given with its answer only once the stage is kept.
  let credit = "";
  const held = [];
  let ctx = null;
  let current = null;
  let timer = null;
  let timedOut = false;
  const stop = new AbortController();
  const onStop = () => stop.abort();
  // What a stage that did not finish leaves: its own swaps put back, and its `.new` taken away. True when all of it went back.
  const putBack = () => !ctx || undoStage(ctx, at ? stagesOf(at).flatMap((stage) => stage.targets(ctx)) : []);
  // Runs `make` under the call's own stop: after timeoutMs, or when `signal` says stop or has said it already (then nothing runs).
  const underStop = (make) => {
    timer = setTimeout(() => {
      timedOut = true;
      stop.abort();
    }, timeoutMs);
    signal?.addEventListener?.("abort", onStop, { once: true });
    if (signal?.aborted) stop.abort();
    if (stop.signal.aborted) throw fault(INSTALL_WHY.stopped);
    return make();
  };
  try {
    if (typeof home !== "string" || !isAbsolute(home) || !drop?.ok) return say("skipped", "noKit", QUIET_WHY.noKit);
    const plan = installPlan({ home, drop, pin, mode });
    if (plan.refused) return say("failed", "refused", plan.refused);
    // Reel Kit's install lock keeps a chat's install and every job off (idleWhy says Reel Kit is being set up); the worker lock is
    // the Mac's one Reel Kit run.
    for (const lock of lockHeld ? [installLockFile(home)] : [installLockFile(home), workerLockOf(home)]) {
      mkdirSync(dirname(lock), { recursive: true });
      const took = takeEpisodeLock(lock, QUIET_COMMAND, alive);
      if (!took.taken) return say("skipped", "busy", QUIET_WHY.busy);
      held.push({ lock, text: took.text });
    }
    if (updatingWhy({ home, now: now() }) !== "") return say("skipped", "updating", QUIET_WHY.updating);
    // The caller's own first act with both locks held, before anything here is put right or swapped in: upkeep's chore stops what a
    // dead Reel Kit job left running there. One that throws fails the call with nothing of Reel Kit touched (the catch: no context).
    if (typeof afterLocks === "function") await afterLocks();
    const fetchWith = fetch ?? curlFetch({ curl: programs?.curl, home });
    // `parts`: a stage's whole downloads are kept in their parts until the stage is kept (reel-kit-stages.js fetchChecked).
    ctx = { ...contextOf({ home, drop, pin: plan.pin, programs: withPrograms(programs), run, fetch: fetchWith, signal: stop.signal }), parts: [] };
    recoverAll(ctx, STAGES.flatMap((stage) => stage.targets(ctx)));
    rmSync(installUnfinishedFile(home), { force: true });

    const checked = textOf(ctx.paths.setupVersion) === ctx.pin.version;
    const missing = quietMissing(ctx, checked);
    total = QUIET_ORDER.length;
    done = total - missing.length;
    if (missing.length === 0) {
      at = "bin";
      // "skipped" with nothing swapped in: every link as it should be. Reel Kit's own ffmpeg, made now, is swapped in all the same.
      const made = await underStop(() => stageOf("bin").make(ctx));
      if (made !== "skipped" || ctx.journal.length > 0) {
        commit(ctx);
        dropParts(ctx);
        return say("done", "");
      }
      try {
        takeAway(ctx, ctx.paths.downloads);
      } catch {
        // Parts that can't be taken away now are taken away at the next whole call.
      }
      return { ...say("fresh", "", QUIET_WHY.whole), stage: "" };
    }

    at = missing[0];
    let room = 0;
    try {
      room = Number(free(home));
    } catch {
      room = 0;
    }
    // A disk that can't be asked counts as too little room, as Studio Check counts it.
    if (!(room >= QUIET_FLOOR + QUIET_ROOM)) return say("waiting", "room", QUIET_WHY.room);
    if (signal?.aborted) return say("waiting", "stopped", QUIET_WHY.stopped);
    try {
      keepAwake(process.pid);
    } catch {
      // A Mac that can't be kept awake still sets the stage up: a download a sleep cuts goes on from its part at the next call.
    }
    await underStop(async () => {
      // A stage before `final` made again on a Mac whose check passed sets `.setup-version` aside first, in its own journal.
      if (checked && QUIET_ORDER.indexOf(at) < QUIET_ORDER.indexOf("final")) setAside(ctx, ctx.paths.setupVersion);
      for (const stage of stagesOf(at)) {
        current = stage;
        const made = await stage.make(ctx);
        if (typeof made?.credit === "string" && made.credit !== "") credit = made.credit;
      }
    });
    commit(ctx);
    dropParts(ctx);
    done += 1;
    return { ...say("done", ""), credit };
  } catch (e) {
    if (!putBack()) return say("failed", "failing", INSTALL_WHY.notPutBack, e?.curl ?? null);
    if (stop.signal.aborted) return timedOut ? say("waiting", "slice", QUIET_WHY.slice) : say("waiting", "stopped", QUIET_WHY.stopped);
    // A fault before any stage began: in putting right what a killed run left, or before it had the locks and its context (the
    // caller's afterLocks among them), when nothing of Reel Kit was changed.
    if (!at) return say("failed", "failing", ctx ? INSTALL_WHY.notPutBack : QUIET_WHY.failed);
    if (e?.stale) return say("stale", "", e.line, e.curl ?? null);
    return say("failed", "failing", e?.line ?? INSTALL_WHY.failed((current ?? stagesOf(at)[0]).words(ctx)), e?.curl ?? null);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onStop);
    for (const { lock, text } of held.reverse()) {
      try {
        releaseEpisodeLock(lock, text);
      } catch {
        // A lock that can't be let go is a dead run's to the next one, which takes it over.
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

/** The fetch an install uses unless it is given another (the chat's runInstall, setUpCutout and quietStep alike): curl with `-q` first,
    so that no `~/.curlrc` is read (HOME is the real home on a laptop); `-fsSL` over https alone, a redirect too; a minute to connect;
    a download that moves less than 1 KB a second for two minutes ended, so that the next try goes on from its part (`resume`: `-C -`,
    from what `dest` holds); and, when the pin gives a size (`bytes`), a file larger than that refused (CI-2). In an environment of its
    own. `{ code }`, curl's exit code. */
export const curlFetch = ({ curl, home }) => (url, dest, { signal, resume, bytes } = {}) =>
  runCaptured(curl, [
    "-q", "-fsSL", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "60", "--speed-limit", "1024", "--speed-time", "120",
    ...(bytes ? ["--max-filesize", String(bytes)] : []), ...(resume ? ["-C", "-"] : []), "-o", dest, url
  ], { env: { HOME: home, PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8" }, signal });

/** The context a stage is given. `programs` is null when only planning. */
const contextOf = ({ home, drop, pin, programs = null, run, fetch, signal }) => ({
  home, drop, pin, version: drop.version, programs, run, fetch, signal, journal: [], paths: pathsOf(home, pin, drop.version)
});

/** The programs a run of the stages is given: Apple's /bin/sh, tar and ditto (as `unzip`) unless `programs` names others. */
const withPrograms = (programs) => ({ sh: "/bin/sh", tar: "/usr/bin/tar", unzip: "/usr/bin/ditto", ...programs });

/** Undoes one stage: what the journal noted from `since` on (its length when the stage began) goes back, newest first, and each of
    `targets`' `.new` is taken away; every earlier stage is left as it is. True when all of it went back. */
function undoStage(ctx, targets, since = 0) {
  let whole = rollBack({ ...ctx, journal: ctx.journal.splice(since) });
  for (const target of targets) {
    try {
      takeAway(ctx, `${target}.new`);
    } catch {
      whole = false;
    }
  }
  return whole;
}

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

/** The names in `.downloads` of the cutout's parts, by `pin`: its model's and each package's (reel-kit-stages.js fetchChecked). */
const cutoutParts = (pin) => [pin.cutout.model.sha256, ...pin.cutout.packages.map((p) => p.sha256)].map((sha256) => `${sha256}.part`);

/** Takes away what is in `.downloads` once an install of the version in use is whole: a part a cut download left, such as that of a
    model's source given up on when the next source came down, is no longer needed. Those named in `keep` stay: the cutout's, when
    the cutout alone was left out (CI-6), for upkeep's quiet chore to go on from. One that can't be taken away now goes at the next
    whole install, or once upkeep's chore finds Reel Kit whole. */
function dropDownloads(ctx, keep) {
  try {
    if (keep.length === 0) return takeAway(ctx, ctx.paths.downloads);
    for (const name of readdirSync(ctx.paths.downloads)) {
      if (keep.includes(name)) continue;
      try {
        takeAway(ctx, join(ctx.paths.downloads, name));
      } catch {
        // Taken away later, with the rest.
      }
    }
  } catch {
    // No .downloads, or one that can't be read or taken away now: taken away later.
  }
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
    what it makes is here already. The drop's scratch folder is taken away at the end either way.
    It keeps everything but a cutout that fails (Jason's decision, CI-6): when the cutout's stage alone fails, only what that stage
    swapped in goes back (the journal's entries since it began) and what it was building is taken away, the line after its own says
    so (INSTALL_WHY.withoutCutout), and the install goes on to the programs and the check, so that a first install ends set up
    without the cutout, `ok`, and upkeep's quiet chore (quietStep) sets the cutout up later, by itself. Otherwise it is all or
    nothing: any other stage that fails, and a stop at any stage, the cutout's included, puts everything back as it was.
    An install of the version in use that ends whole takes away the parts its downloads left in `.downloads` (dropDownloads), but the
    cutout's when the cutout was left out; one beside it leaves them, since they are the version in use's. */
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
    const given = withPrograms(programs);
    const ctx = contextOf({ home, drop, pin: plan.pin, programs: given, run, fetch: fetch ?? curlFetch({ curl: given.curl, home }), signal });
    recoverAll(ctx, STAGES.flatMap((stage) => stage.targets(ctx)));
    let credit = "";
    // Whether the cutout alone failed and was left out (CI-6): its parts in .downloads are then kept.
    let withoutCutout = false;
    for (const stage of STAGES) {
      const words = stage.words(ctx);
      const tell = (state) => progress({ step: stage.id, words, state });
      if (plan.beside && !BESIDE.includes(stage.id)) {
        tell("kept");
        lines.push(`${INSTALL_WHY.kept(words)}.`);
        continue;
      }
      const began = ctx.journal.length;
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
        let whole = true;
        // The cutout's stage alone failing keeps the rest (CI-6): its own swaps go back, its `.new` goes, and the install goes on.
        // A stop is the whole install's, and puts everything back. A cutout that can't be put back whole stops it all, as before.
        if (stage.id === "cutout" && e?.line !== INSTALL_WHY.stopped && !signal?.aborted) {
          if (undoStage(ctx, stage.targets(ctx), began)) {
            lines.push(INSTALL_WHY.withoutCutout);
            withoutCutout = true;
            continue;
          }
          whole = false;
        }
        whole = rollBack(ctx) && whole;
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
    if (marks) dropDownloads(ctx, withoutCutout ? cutoutParts(ctx.pin) : []);
    return { ok: true, lines, credit, leftOver };
  } finally {
    takeAwayScratch(home, drop);
  }
}

// Reel Kit set up one stage a call with nobody there (reel-kit-install.js quietStep), the chore upkeep runs last on a quiet run that
// takes no update. Each call holds Reel Kit's install lock and the Mac's worker lock, sets up the first stage of QUIET_ORDER that is
// not here, keeps it, and lets both locks go; a download cut by its time limit keeps its part and goes on at the next call; the
// half-way mark is never written, and `.setup-version` only by the last act. Nothing real is run or fetched: the made-up Mac is
// tests/reel-kit-world.js, whose programs are stand-ins and whose fetch serves made-up bytes. It runs on Linux too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { binDir, hfCli, kitDir, npxShim, reelKitHome } from "../reel-kit.js";
import { workFolder } from "../settings.js";
import { idleWhy, markUpdating } from "../busy.js";
import { takeEpisodeLock } from "../detached.js";
import { FREE_FLOOR } from "../health.js";
import { pathsOf } from "../reel-kit-stages.js";
import {
  INSTALL_WHY, QUIET_FLOOR, QUIET_ORDER, QUIET_ROOM, QUIET_STEP_MS, QUIET_WHY, installLockFile, installPlan, installUnfinishedFile, quietStep,
  reelKitReady, runCaptured, workerLockOf
} from "../reel-kit-install.js";
import { NODE, leftovers, sha, world } from "./reel-kit-world.js";

const TOTAL = 11;

/** One call of quietStep on the world `w`: its drop, its pin (installPlan takes a test's pin only on a dev Mac), its programs and
    fetch, room to spare, and a keepAwake that does nothing, unless `more` says otherwise. */
const step = (w, more = {}) => quietStep({ home: w.home, drop: w.drop, programs: w.programs, pin: w.pin, mode: "dev", fetch: w.fetch, free: () => 1e15, keepAwake: () => {}, ...more });

/** Calls quietStep until it has set up the stage `id`, each call answering done with a later stage of QUIET_ORDER than the last. */
async function upTo(w, id, more = {}) {
  let last = -1;
  for (let calls = 0; calls < QUIET_ORDER.length; calls++) {
    const got = await step(w, more);
    assert.equal(got.state, "done", JSON.stringify(got));
    assert.ok(QUIET_ORDER.indexOf(got.stage) > last, JSON.stringify(got));
    last = QUIET_ORDER.indexOf(got.stage);
    if (got.stage === id) return got;
  }
  throw new Error(`${id} was never set up`);
}

/** A run and a fetch that write down each call before they do what the world's do. */
function recorded(w) {
  const calls = [];
  return {
    calls,
    run: (program, args, options) => (calls.push(["run", program, ...args]), runCaptured(program, args, options)),
    fetch: (url, dest, options) => (calls.push(["fetch", url]), w.fetch(url, dest, options))
  };
}

/** What each stage leaves in place, by its paths. */
function madeBy(w) {
  const p = pathsOf(w.home, w.pin, w.pin.version);
  return {
    kit: [p.kit, p.license],
    python: [join(p.uvDir, "uv"), p.pythonDir],
    venv: [join(p.venv, "bin", "python")],
    mp: [join(p.mp, "bin", "python")],
    hyperframes: [hfCli(w.home, w.pin.hyperframes.version)],
    gsap: [p.gsap],
    models: w.pin.models.map((m) => join(p.models, m.name)),
    whisper: w.pin.whisper.files.map((f) => join(p.whisper, "blobs", f.sha256)),
    bin: [join(p.bin, "node"), join(p.bin, "npx")],
    final: [p.setupVersion],
    cutout: [join(p.cutout, ".studio-pin.json")]
  };
}

const noLocks = (w) => !existsSync(installLockFile(w.home)) && !existsSync(workerLockOf(w.home));
const partOf = (w, sha256) => join(reelKitHome(w.home), ".downloads", `${sha256}.part`);
const linesOf = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
/** What tools/bin holds: each link's target, and each file's text. */
function binOf(w) {
  const out = {};
  for (const name of readdirSync(binDir(w.home)).sort()) {
    const at = join(binDir(w.home), name);
    out[name] = lstatSync(at).isSymbolicLink() ? `-> ${readlinkSync(at)}` : readFileSync(at, "utf8");
  }
  return out;
}

describe("quietStep: Reel Kit set up one stage a call with nobody there", () => {
  it("with no kit in hand it does nothing", async () => {
    const w = world();
    const r = recorded(w);
    const nothing = { state: "skipped", stage: "", why: QUIET_WHY.noKit, done: 0, total: 0, code: null };
    for (const drop of [null, undefined, { ok: false, why: "That isn't Reel Kit." }]) assert.deepEqual(await step(w, { drop, run: r.run, fetch: r.fetch }), nothing);
    // A home that is not a whole path is no Mac's: nothing is made in the folder it was run from.
    for (const home of [undefined, "", "relative/home"]) assert.deepEqual(await step(w, { home, run: r.run, fetch: r.fetch }), nothing);
    assert.deepEqual(await quietStep(), nothing);
    assert.deepEqual(r.calls, []);
    assert.ok(noLocks(w));
    assert.ok(!existsSync(workFolder(w.home)));
    assert.ok(!existsSync(join(process.cwd(), "relative")));
  });

  it("a plan that is refused sets nothing up", async () => {
    const w = world();
    const r = recorded(w);
    const got = await step(w, { drop: { ...w.drop, fingerprint: `sha256-${"2".repeat(64)}` }, run: r.run, fetch: r.fetch });
    assert.deepEqual(got, { state: "failed", stage: "", why: INSTALL_WHY.sameVersion("1.2.0"), done: 0, total: 0, code: null });
    // An installed Mac, the default, takes only the fingerprint Studio pins: never a test's.
    const installed = await quietStep({ home: w.home, drop: w.drop, programs: w.programs, pin: w.pin, run: r.run, fetch: r.fetch, free: () => 1e15, keepAwake: () => {} });
    assert.equal(installed.state, "failed");
    assert.equal(installed.why, INSTALL_WHY.untested);
    assert.deepEqual(r.calls, []);
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.ok(noLocks(w));
  });

  it("sets one stage up a call, in order, and keeps each one", async () => {
    assert.deepEqual(QUIET_ORDER, ["kit", "python", "venv", "mp", "hyperframes", "gsap", "models", "whisper", "bin", "final", "cutout"]);
    assert.equal(QUIET_ORDER.length, TOTAL);
    const w = world();
    const made = madeBy(w);
    for (const [i, id] of QUIET_ORDER.entries()) {
      const got = await step(w);
      assert.deepEqual(got, { state: "done", stage: id, why: "", done: i + 1, total: TOTAL, code: null });
      for (const earlier of QUIET_ORDER.slice(0, i + 1)) for (const path of made[earlier]) assert.ok(existsSync(path), `after ${id}, ${earlier}'s ${path}`);
      assert.deepEqual(leftovers(workFolder(w.home)), [], `after ${id}`);
      assert.ok(noLocks(w), `after ${id}`);
      // Reel Kit reads as set up only once its own check has written .setup-version: never half way.
      assert.equal(reelKitReady(w.home), QUIET_ORDER.indexOf("final") <= i, `after ${id}`);
    }
    assert.deepEqual(await step(w), { state: "fresh", stage: "", why: QUIET_WHY.whole, done: TOTAL, total: TOTAL, code: null });
    // As a whole install leaves it: every step but Chrome's and the check is here already.
    const plan = installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" });
    assert.deepEqual(plan.steps.filter((s) => s.needed).map((s) => s.id), ["chrome", "check"]);
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
  });

  it("Chrome and Reel Kit's own check run once, last, and write .setup-version", async () => {
    const w = world();
    await upTo(w, "bin");
    const hfLog = join(w.home, "hf-stand-in.log");
    const setupVersion = join(reelKitHome(w.home), ".setup-version");
    assert.deepEqual(linesOf(hfLog), []);
    assert.deepEqual(w.setupRuns(), []);
    assert.ok(!existsSync(setupVersion));
    assert.deepEqual(await step(w), { state: "done", stage: "final", why: "", done: 10, total: TOTAL, code: null });
    // Chrome's stage first (browser ensure), then setup.sh --check, whose render test runs HyperFrames through Studio's npx.
    assert.deepEqual(linesOf(hfLog).map((line) => JSON.parse(line).args), [["browser", "ensure"], ["--version"]]);
    assert.deepEqual(w.setupRuns(), ["--check"]);
    assert.equal(readFileSync(setupVersion, "utf8"), "1.2.0\n");
    assert.deepEqual(await step(w), { state: "done", stage: "cutout", why: "", done: TOTAL, total: TOTAL, code: null });
    assert.equal(linesOf(hfLog).length, 2);
    assert.deepEqual(w.setupRuns(), ["--check"]);
  });

  it("a stage that fails takes away only what it was building, and the next call redoes it alone", async () => {
    const w = world();
    const made = madeBy(w);
    await upTo(w, "gsap");
    // The first two models come down and are swapped in, then the third can't be had: the stage's own swaps are undone too.
    const third = w.pin.models[2];
    const broken = (url, dest, options) => (third.sources.some((s) => s.url === url) ? Promise.resolve({ code: 6 }) : w.fetch(url, dest, options));
    const failed = await step(w, { fetch: broken });
    assert.deepEqual(failed, { state: "failed", stage: "models", why: INSTALL_WHY.notFetched("Reel Kit's tracking and depth models"), done: 6, total: TOTAL, code: 6 });
    for (const id of ["kit", "python", "venv", "mp", "hyperframes", "gsap"]) for (const path of made[id]) assert.ok(existsSync(path), `${id}'s ${path}`);
    for (const path of made.models) assert.ok(!existsSync(path) && !existsSync(`${path}.new`), path);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
    assert.ok(noLocks(w));
    const fetched = w.fetched.length;
    assert.deepEqual(await step(w), { state: "done", stage: "models", why: "", done: 7, total: TOTAL, code: null });
    for (const path of made.models) assert.ok(existsSync(path), path);
    // Only the models were fetched again.
    const models = new Set(w.pin.models.flatMap((m) => m.sources.map((s) => s.url)));
    assert.ok(w.fetched.slice(fetched).every((url) => models.has(url)), w.fetched.slice(fetched).join("\n"));
  });

  it("never writes the half-way mark, and mends one a killed install left", async () => {
    const w = world();
    await upTo(w, "kit");
    // What a chat's install killed in its python stage's swap leaves: its mark, and the Python in use set aside as .old, nothing in its place.
    const p = pathsOf(w.home, w.pin, "1.2.0");
    mkdirSync(`${p.pythonDir}.old`, { recursive: true });
    writeFileSync(join(`${p.pythonDir}.old`, "made-by"), "the Python in use\n");
    mkdirSync(dirname(installUnfinishedFile(w.home)), { recursive: true });
    writeFileSync(installUnfinishedFile(w.home), "1.2.0\n");
    const seen = [];
    const look = () => ({ mark: existsSync(installUnfinishedFile(w.home)), putBack: existsSync(join(p.pythonDir, "made-by")), aside: existsSync(`${p.pythonDir}.old`) });
    const fetch = (url, dest, options) => (seen.push(look()), w.fetch(url, dest, options));
    const run = (program, args, options) => (seen.push(look()), runCaptured(program, args, options));
    assert.deepEqual(await step(w, { fetch, run }), { state: "done", stage: "python", why: "", done: 2, total: TOTAL, code: null });
    // The one set aside was put back before the stage ran, and the mark was taken away.
    assert.deepEqual(seen[0], { mark: false, putBack: true, aside: false });
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
    // Its stage made Python again, as the pin has it, in place of the one put back.
    assert.ok(!existsSync(join(p.pythonDir, "made-by")));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
    // Nothing of the rest of the run writes it either.
    for (const id of QUIET_ORDER.slice(2)) {
      assert.equal((await step(w, { fetch, run })).stage, id);
      assert.ok(!existsSync(installUnfinishedFile(w.home)), id);
    }
    assert.ok(seen.length > 10 && seen.every((s) => !s.mark));
  });

  it("holds Reel Kit's install and worker locks while it works, so idleWhy says Reel Kit is being set up", async () => {
    const w = world();
    const temp = join(w.root, "temp");
    mkdirSync(temp);
    const seen = [];
    const look = () => ({ idle: idleWhy({ home: w.home, agentPid: 0, temp }), install: existsSync(installLockFile(w.home)), worker: existsSync(workerLockOf(w.home)) });
    await upTo(w, "kit");
    const fetch = (url, dest, options) => (seen.push(look()), w.fetch(url, dest, options));
    assert.equal((await step(w, { fetch })).stage, "python");
    assert.deepEqual(seen[0], { idle: `Reel Kit is being set up (process ${process.pid}).`, install: true, worker: true });
    assert.ok(noLocks(w));
    assert.equal(idleWhy({ home: w.home, agentPid: 0, temp }), "");

    // lockHeld: the caller holds the Mac's worker lock itself. Only the install lock is taken, and the caller's lock is left to it.
    const mine = takeEpisodeLock(workerLockOf(w.home), "upkeep's chore", () => true);
    assert.ok(mine.taken);
    seen.length = 0;
    const run = (program, args, options) => (seen.push({ ...look(), workerText: readFileSync(workerLockOf(w.home), "utf8") }), runCaptured(program, args, options));
    assert.equal((await step(w, { run, lockHeld: true })).stage, "venv");
    assert.ok(seen.length > 0);
    assert.ok(seen.every((s) => s.install && s.workerText === mine.text), JSON.stringify(seen));
    assert.ok(!existsSync(installLockFile(w.home)));
    assert.equal(readFileSync(workerLockOf(w.home), "utf8"), mine.text);
  });

  it("leaves Reel Kit alone while a job or an install holds it", async () => {
    const w = world();
    const r = recorded(w);
    mkdirSync(dirname(workerLockOf(w.home)), { recursive: true });
    const busy = { state: "skipped", stage: "", why: QUIET_WHY.busy, done: 0, total: 0, code: null };
    const job = takeEpisodeLock(workerLockOf(w.home), "reelkit --now start", () => true);
    assert.ok(job.taken);
    assert.deepEqual(await step(w, { run: r.run, fetch: r.fetch }), busy);
    assert.ok(!existsSync(installLockFile(w.home)), "its own install lock is let go");
    assert.equal(readFileSync(workerLockOf(w.home), "utf8"), job.text, "the job's lock is the job's");
    rmSync(workerLockOf(w.home));
    const install = takeEpisodeLock(installLockFile(w.home), "reelkit install", () => true);
    assert.ok(install.taken);
    assert.deepEqual(await step(w, { run: r.run, fetch: r.fetch }), busy);
    assert.equal(readFileSync(installLockFile(w.home), "utf8"), install.text, "the install's lock is the install's");
    assert.ok(!existsSync(workerLockOf(w.home)));
    assert.deepEqual(r.calls, []);
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
  });

  it("waits when the Mac has too little room for the next stage with Studio Check's floor kept", async () => {
    assert.equal(QUIET_FLOOR, FREE_FLOOR);
    assert.equal(QUIET_ROOM, 2000000000);
    const w = world();
    const r = recorded(w);
    const asked = [];
    const low = await step(w, { free: (at) => (asked.push(at), QUIET_FLOOR + QUIET_ROOM - 1), run: r.run, fetch: r.fetch });
    assert.deepEqual(low, { state: "waiting", stage: "kit", why: QUIET_WHY.room, done: 0, total: TOTAL, code: null });
    assert.deepEqual(asked, [w.home]);
    // A disk that cannot be asked counts as too little room, as Studio Check counts it.
    const untold = await step(w, { free: () => { throw new Error("statfs failed"); }, run: r.run, fetch: r.fetch });
    assert.equal(untold.why, QUIET_WHY.room);
    assert.deepEqual(r.calls, []);
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.ok(noLocks(w));
    assert.equal((await step(w, { free: () => QUIET_FLOOR + QUIET_ROOM })).state, "done");
  });

  it("a download cut by its time limit keeps its part and resumes at the next call", async () => {
    assert.equal(QUIET_STEP_MS, 1200000);
    const w = world();
    await upTo(w, "models");
    const [first] = w.pin.whisper.files;
    const bytes = Buffer.from(`whisper ${first.path}`);
    const half = bytes.subarray(0, Math.floor(bytes.length / 2));
    const part = partOf(w, first.sha256);
    const isFirst = (url) => url.endsWith(`/${first.path}`);
    const asked = [];
    const cut = (url, dest, options = {}) => {
      asked.push({ url, dest, resume: options.resume });
      if (!isFirst(url)) return w.fetch(url, dest, options);
      writeFileSync(dest, half);
      return new Promise((done) => options.signal.addEventListener("abort", () => done({ code: null }), { once: true }));
    };
    const began = Date.now();
    const got = await step(w, { fetch: cut, timeoutMs: 50 });
    assert.deepEqual(got, { state: "waiting", stage: "whisper", why: QUIET_WHY.slice, done: 7, total: TOTAL, code: null });
    assert.ok(Date.now() - began < 5000, "it gave up at its time limit");
    assert.deepEqual(asked.map((a) => [a.dest, a.resume]), [[part, true]]);
    assert.deepEqual(readFileSync(part), half);
    const whisper = pathsOf(w.home, w.pin, "1.2.0").whisper;
    assert.ok(!existsSync(whisper) && !existsSync(`${whisper}.new`));
    assert.ok(noLocks(w));

    const resumed = [];
    const rest = (url, dest, options = {}) => {
      resumed.push({ url, resume: options.resume, had: existsSync(dest) ? readFileSync(dest).length : 0 });
      if (!isFirst(url)) return w.fetch(url, dest, options);
      appendFileSync(dest, bytes.subarray(readFileSync(dest).length));
      return Promise.resolve({ code: 0 });
    };
    assert.deepEqual(await step(w, { fetch: rest }), { state: "done", stage: "whisper", why: "", done: 8, total: TOTAL, code: null });
    assert.deepEqual(resumed[0], { url: resumed[0].url, resume: true, had: half.length });
    assert.ok(isFirst(resumed[0].url));
    for (const f of w.pin.whisper.files) assert.equal(sha(readFileSync(join(whisper, "blobs", f.sha256))), f.sha256, f.path);
    assert.ok(!existsSync(part));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("a whole part whose SHA-256 is not the pin's is taken away and is stale, and a range the host refuses starts again from nothing", async () => {
    const w = world();
    await upTo(w, "kit");
    const uv = w.pin.uv;
    const part = partOf(w, uv.sha256);
    const what = "Reel Kit's Python installer";
    const serving = (text, code) => (url, dest, options) => (url === uv.url ? (writeFileSync(dest, text), Promise.resolve({ code })) : w.fetch(url, dest, options));
    // Whole, by curl's word, and not the pin's: the host serves something else now, which only a new build can follow.
    assert.deepEqual(await step(w, { fetch: serving("not uv at all", 0) }), { state: "stale", stage: "python", why: INSTALL_WHY.notPinned(what), done: 1, total: TOTAL, code: 0 });
    assert.ok(!existsSync(part));
    // A range the host refuses: the part is taken away, and the next try starts from nothing.
    assert.deepEqual(await step(w, { fetch: serving("a made-up", 33) }), { state: "failed", stage: "python", why: INSTALL_WHY.notFetched(what), done: 1, total: TOTAL, code: 33 });
    assert.ok(!existsSync(part));
    // Any other fault keeps what came, for the next call to go on from.
    assert.deepEqual(await step(w, { fetch: serving("a made-up", 56) }), { state: "failed", stage: "python", why: INSTALL_WHY.notFetched(what), done: 1, total: TOTAL, code: 56 });
    assert.equal(readFileSync(part, "utf8"), "a made-up");
    // One that ends 22 with the whole of the pin's bytes there (a host answering a range past its end with 416) is taken.
    assert.deepEqual(await step(w, { fetch: serving("a made-up uv tarball", 22) }), { state: "done", stage: "python", why: "", done: 2, total: TOTAL, code: null });
    assert.ok(!existsSync(part));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("judges the kit by the kit stage's own look: a checked kit's __pycache__ changes nothing", async () => {
    const w = world();
    await upTo(w, "kit");
    const kit = kitDir(w.home, "1.2.0");
    mkdirSync(join(kit, "pipeline", "__pycache__"));
    writeFileSync(join(kit, "pipeline", "__pycache__", "common.cpython-312.pyc"), "bytecode Reel Kit's check left\n");
    const folder = statSync(kit).ino;
    assert.deepEqual(await step(w), { state: "done", stage: "python", why: "", done: 2, total: TOTAL, code: null });
    assert.equal(statSync(kit).ino, folder, "the kit was not copied again");
    // A pinned file that changed is not the kit, and the kit is made again.
    writeFileSync(join(kit, "pipeline", "common.py"), "# changed after it was set up\n");
    const again = await step(w);
    assert.equal(again.stage, "kit");
    assert.equal(again.done, 2);
  });

  it("skips once it holds the locks if an update's marker went up meanwhile, and lets both go", async () => {
    const w = world();
    const r = recorded(w);
    const NOW = Date.now();
    assert.ok(markUpdating({ home: w.home, now: NOW }));
    // It looks at the marker with both its locks held.
    const held = [];
    const now = (at) => () => (held.push(existsSync(installLockFile(w.home)) && existsSync(workerLockOf(w.home))), at);
    assert.deepEqual(await step(w, { now: now(NOW + 1000), run: r.run, fetch: r.fetch }), { state: "skipped", stage: "", why: QUIET_WHY.updating, done: 0, total: 0, code: null });
    assert.deepEqual(held, [true]);
    assert.deepEqual(r.calls, []);
    assert.ok(noLocks(w));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    // A marker three minutes old has lapsed: the stage runs.
    assert.deepEqual(await step(w, { now: now(NOW + 180000) }), { state: "done", stage: "kit", why: "", done: 1, total: TOTAL, code: null });
  });

  it("with every stage here, sets tools/bin right by the bin stage's own make, and changes nothing when it is right", async () => {
    const w = world();
    await upTo(w, "cutout");
    const bin = binDir(w.home);
    const hf = { cli: hfCli(w.home, w.pin.hyperframes.version), version: w.pin.hyperframes.version };
    // An older copy's node, still there, named by the node link and the npx, as an app moved or updated leaves them: the planning
    // look (and the update hook's look at the npx's text) passes over it.
    const older = join(w.root, "older-node");
    writeFileSync(older, "#!/bin/sh\n");
    chmodSync(older, 0o755);
    rmSync(join(bin, "node"));
    symlinkSync(older, join(bin, "node"));
    writeFileSync(join(bin, "npx"), npxShim({ node: older, ...hf }));
    assert.equal(installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" }).steps.find((s) => s.id === "bin").needed, false);
    assert.deepEqual(await step(w), { state: "done", stage: "bin", why: "", done: TOTAL, total: TOTAL, code: null });
    assert.equal(readlinkSync(join(bin, "node")), NODE);
    assert.equal(readFileSync(join(bin, "npx"), "utf8"), npxShim({ node: NODE, ...hf }));
    assert.deepEqual(leftovers(workFolder(w.home)), []);

    // As it should be: one look at Studio's ffmpeg, nothing changed, and the parts no stage still needs taken away.
    const before = binOf(w);
    mkdirSync(join(reelKitHome(w.home), ".downloads"), { recursive: true });
    writeFileSync(partOf(w, "0".repeat(64)), "a part no stage needs");
    const runs = [];
    const run = (program, args, options) => (runs.push(args.join(" ")), runCaptured(program, args, options));
    assert.deepEqual(await step(w, { run }), { state: "fresh", stage: "", why: QUIET_WHY.whole, done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(runs, ["-hide_banner -encoders"]);
    assert.deepEqual(binOf(w), before);
    assert.ok(!existsSync(join(reelKitHome(w.home), ".downloads")));
  });

  it("a stop from outside takes away what the stage was building and lets both locks go before it answers", async () => {
    const w = world();
    const made = madeBy(w);
    await upTo(w, "gsap");
    // The first model comes down whole and is swapped in; the second is held part way until the stop.
    const second = w.pin.models[1];
    const part = partOf(w, second.sources[0].sha256);
    let reached;
    const there = new Promise((resolveIt) => (reached = resolveIt));
    const hold = (url, dest, options = {}) => {
      if (url !== second.sources[0].url) return w.fetch(url, dest, options);
      writeFileSync(dest, "model face_lan");
      reached();
      return new Promise((done) => options.signal.addEventListener("abort", () => done({ code: null }), { once: true }));
    };
    const stop = new AbortController();
    const going = step(w, { fetch: hold, signal: stop.signal });
    await there;
    stop.abort();
    const got = await going;
    assert.ok(noLocks(w), "both locks are let go before it answers");
    assert.deepEqual(got, { state: "waiting", stage: "models", why: QUIET_WHY.stopped, done: 6, total: TOTAL, code: null });
    for (const path of made.models) assert.ok(!existsSync(path) && !existsSync(`${path}.new`), path);
    assert.equal(readFileSync(part, "utf8"), "model face_lan");
    for (const id of ["kit", "python", "venv", "mp", "hyperframes", "gsap"]) for (const path of made[id]) assert.ok(existsSync(path), `${id}'s ${path}`);

    // A stop already given runs nothing.
    const r = recorded(w);
    const awake = [];
    const already = new AbortController();
    already.abort();
    const none = await step(w, { signal: already.signal, run: r.run, fetch: r.fetch, keepAwake: (pid) => awake.push(pid) });
    assert.deepEqual(none, { state: "waiting", stage: "models", why: QUIET_WHY.stopped, done: 6, total: TOTAL, code: null });
    assert.deepEqual([r.calls, awake], [[], []]);
    assert.ok(noLocks(w));
  });

  it("keeps the Mac awake while a stage runs, and not when it does nothing", async () => {
    const w = world();
    const events = [];
    const keepAwake = (pid) => events.push(`awake ${pid}`);
    const run = (program, args, options) => (events.push("run"), runCaptured(program, args, options));
    const fetch = (url, dest, options) => (events.push("fetch"), w.fetch(url, dest, options));
    const watched = { keepAwake, run, fetch };
    // Nothing done: no kit in hand, a job holding the Mac, too little room.
    assert.equal((await step(w, { ...watched, drop: null })).state, "skipped");
    mkdirSync(dirname(workerLockOf(w.home)), { recursive: true });
    const job = takeEpisodeLock(workerLockOf(w.home), "reelkit --now start", () => true);
    assert.equal((await step(w, watched)).why, QUIET_WHY.busy);
    rmSync(workerLockOf(w.home));
    assert.equal(job.taken, true);
    assert.equal((await step(w, { ...watched, free: () => 0 })).why, QUIET_WHY.room);
    assert.deepEqual(events, []);
    // A stage: once, with this process's number, before its first fetch or run.
    assert.equal((await step(w, watched)).stage, "kit");
    assert.deepEqual(events, [`awake ${process.pid}`]);
    events.length = 0;
    assert.equal((await step(w, watched)).stage, "python");
    assert.equal(events[0], `awake ${process.pid}`);
    assert.equal(events.filter((e) => e.startsWith("awake")).length, 1);
    assert.ok(events.includes("fetch") && events.includes("run"), events.join(" "));
    // Whole: the bin stage's own look at Studio's ffmpeg runs, and the Mac is not kept awake for it.
    await upTo(w, "cutout");
    events.length = 0;
    assert.equal((await step(w, watched)).state, "fresh");
    assert.deepEqual(events, ["run"]);
  });
});

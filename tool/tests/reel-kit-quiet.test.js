// Reel Kit set up one stage a call with nobody there (reel-kit-install.js quietStep), the chore upkeep runs last on a quiet run that
// takes no update. Each call holds Reel Kit's install lock and the Mac's worker lock, sets up the first stage of QUIET_ORDER that is
// not here, keeps it, and lets both locks go; a download cut by its time limit keeps its part and goes on at the next call; the
// half-way mark is never written, and `.setup-version` only by the last act. Nothing real is run or fetched: the made-up Mac is
// tests/reel-kit-world.js, whose programs are stand-ins and whose fetch serves made-up bytes; on a Mac, /bin/cp -c clones each part
// kept into its place (reel-kit-stages.js placed). It runs on Linux too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { PIN, binDir, hfCli, kitDir, npxShim, reelKitHome } from "../reel-kit.js";
import { workFolder } from "../settings.js";
import { idleWhy, markUpdating, updatingFile } from "../busy.js";
import { takeEpisodeLock } from "../detached.js";
import { FREE_FLOOR } from "../health.js";
import { kitMatches, pathsOf, placed } from "../reel-kit-stages.js";
import { DROP_WHY } from "../reel-kit-drop.js";
import { answersDirOf } from "../reel-kit-hf.js";
import { macWorkerFile } from "../reel-kit-worker.js";
import { reelKitChore } from "../upkeep.js";
import {
  INSTALL_WHY, QUIET_COMMAND, QUIET_FLOOR, QUIET_ORDER, QUIET_ROOM, QUIET_STEP_MS, QUIET_WHY, SHARED_KIT, cutoutReady, installLockFile, installPlan, installUnfinishedFile,
  kitInHand, pinnedDropOf, quietStep, reelKitReady, runCaptured, sharedKitZip, takeAwayScratch, workerLockOf
} from "../reel-kit-install.js";
import { CREDIT, NODE, leftovers, sha, world } from "./reel-kit-world.js";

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
/** The parts of the downloads `sha256s` name, as leftovers() gives them: relative to the work folder, in its order. */
const partsOf = (w, sha256s) => sha256s.map((s) => relative(workFolder(w.home), partOf(w, s))).sort();
/** A fetch as the host meets curl -C -: the bytes `served` that the part does not hold yet are added to it (all of them, when there
    is none); a part as long as they are or longer asks for a range past their end, which curl ends 0 when it goes on from a part. */
const goesOn = (served) => (url, dest) => {
  const had = existsSync(dest) ? readFileSync(dest).length : 0;
  if (had < served.length) appendFileSync(dest, served.subarray(had));
  return Promise.resolve({ code: 0 });
};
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
    const nothing = { state: "skipped", stage: "", why: QUIET_WHY.noKit, reason: "noKit", credit: "", done: 0, total: 0, code: null };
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
    assert.deepEqual(got, { state: "failed", stage: "", why: INSTALL_WHY.sameVersion("1.2.0"), reason: "refused", credit: "", done: 0, total: 0, code: null });
    // An installed Mac, the default, takes only the fingerprint Studio pins: never a test's.
    const installed = await quietStep({ home: w.home, drop: w.drop, programs: w.programs, pin: w.pin, run: r.run, fetch: r.fetch, free: () => 1e15, keepAwake: () => {} });
    assert.equal(installed.state, "failed");
    assert.equal(installed.why, INSTALL_WHY.untested);
    assert.equal(installed.reason, "refused");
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
      assert.deepEqual(got, { state: "done", stage: id, why: "", reason: "", credit: id === "final" ? CREDIT : "", done: i + 1, total: TOTAL, code: null });
      for (const earlier of QUIET_ORDER.slice(0, i + 1)) for (const path of made[earlier]) assert.ok(existsSync(path), `after ${id}, ${earlier}'s ${path}`);
      assert.deepEqual(leftovers(workFolder(w.home)), [], `after ${id}`);
      assert.ok(noLocks(w), `after ${id}`);
      // Reel Kit reads as set up only once its own check has written .setup-version: never half way.
      assert.equal(reelKitReady(w.home), QUIET_ORDER.indexOf("final") <= i, `after ${id}`);
    }
    assert.deepEqual(await step(w), { state: "fresh", stage: "", why: QUIET_WHY.whole, reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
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
    assert.deepEqual(await step(w), { state: "done", stage: "final", why: "", reason: "", credit: CREDIT, done: 10, total: TOTAL, code: null });
    // Chrome's stage first (browser ensure), then setup.sh --check, whose render test runs HyperFrames through Studio's npx.
    assert.deepEqual(linesOf(hfLog).map((line) => JSON.parse(line).args), [["browser", "ensure"], ["--version"]]);
    assert.deepEqual(w.setupRuns(), ["--check"]);
    assert.equal(readFileSync(setupVersion, "utf8"), "1.2.0\n");
    assert.deepEqual(await step(w), { state: "done", stage: "cutout", why: "", reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
    assert.equal(linesOf(hfLog).length, 2);
    assert.deepEqual(w.setupRuns(), ["--check"]);
  });

  it("a pin changed within its version sets .setup-version aside while a stage changes, and Reel Kit's own check runs again", async () => {
    const w = world();
    await upTo(w, "cutout");
    const setupVersion = join(reelKitHome(w.home), ".setup-version");
    assert.equal(reelKitReady(w.home), true);
    // A build whose pin is still Reel Kit 1.2.0's, but names another depth model.
    const next = JSON.parse(JSON.stringify(w.pin));
    const [depth] = next.models;
    const newer = Buffer.from("a newer depth model, still Reel Kit 1.2.0");
    depth.sources = [{ url: depth.sources[0].url, sha256: sha(newer) }];
    assert.equal(next.version, w.pin.version);
    const seen = [];
    const serving = (code) => (url, dest, options) => {
      if (url !== depth.sources[0].url) return w.fetch(url, dest, options);
      // While the stage changes Reel Kit, nothing reads it as set up, its install lock aside.
      seen.push({ setupVersion: existsSync(setupVersion), ready: reelKitReady(w.home, { alive: () => false }) });
      if (code === 0) writeFileSync(dest, newer);
      return Promise.resolve({ code });
    };
    // Its download fails: the stage is undone and .setup-version put back, so the Reel Kit that was checked stays in use.
    const what = INSTALL_WHY.notFetched("Reel Kit's tracking and depth models");
    assert.deepEqual(await step(w, { pin: next, fetch: serving(7) }), { state: "failed", stage: "models", why: what, reason: "failing", credit: "", done: 9, total: TOTAL, code: 7 });
    assert.deepEqual(seen, [{ setupVersion: false, ready: false }]);
    assert.equal(readFileSync(setupVersion, "utf8"), "1.2.0\n");
    assert.equal(reelKitReady(w.home), true);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
    // It comes down: the stage is kept, and .setup-version stays away until Reel Kit's own check has run on what changed.
    assert.deepEqual(await step(w, { pin: next, fetch: serving(0) }), { state: "done", stage: "models", why: "", reason: "", credit: "", done: 10, total: TOTAL, code: null });
    assert.ok(!existsSync(setupVersion));
    assert.equal(reelKitReady(w.home), false);
    assert.deepEqual(w.setupRuns(), ["--check"]);
    assert.deepEqual(await step(w, { pin: next }), { state: "done", stage: "final", why: "", reason: "", credit: CREDIT, done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(w.setupRuns(), ["--check", "--check"]);
    assert.equal(readFileSync(setupVersion, "utf8"), "1.2.0\n");
    assert.equal(reelKitReady(w.home), true);
    assert.deepEqual(await step(w, { pin: next }), { state: "fresh", stage: "", why: QUIET_WHY.whole, reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("a pin that changes only Reel Kit's own ffmpeg, where Studio's has no libvpx-vp9, makes bin again and runs the check again", async () => {
    const w = world({ vp9: false });
    await upTo(w, "cutout");
    const setupVersion = join(reelKitHome(w.home), ".setup-version");
    const own = pathsOf(w.home, w.pin, "1.2.0").ffmpeg;
    assert.equal(readlinkSync(join(binDir(w.home), "ffmpeg")), join(own, "ffmpeg"));
    // A build whose pin is still Reel Kit 1.2.0's, and its ffmpeg 9.0.2, but names another ffmpeg zip.
    const next = JSON.parse(JSON.stringify(w.pin));
    const zip = Buffer.from("a newer made-up ffmpeg zip, still 9.0.2");
    next.ffmpeg.ffmpeg.sha256 = sha(zip);
    assert.equal(next.version, w.pin.version);
    const serving = (url, dest, options) => (url === next.ffmpeg.ffmpeg.url ? (writeFileSync(dest, zip), Promise.resolve({ code: 0 })) : w.fetch(url, dest, options));
    // bin's own look sees Reel Kit's ffmpeg is not the pin's: bin is made again, and .setup-version stays away until the check has run.
    assert.deepEqual(await step(w, { pin: next, fetch: serving }), { state: "done", stage: "bin", why: "", reason: "", credit: "", done: 10, total: TOTAL, code: null });
    assert.ok(!existsSync(setupVersion));
    assert.equal(reelKitReady(w.home), false);
    assert.deepEqual(w.setupRuns(), ["--check"]);
    assert.deepEqual(await step(w, { pin: next, fetch: serving }), { state: "done", stage: "final", why: "", reason: "", credit: CREDIT, done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(w.setupRuns(), ["--check", "--check"]);
    assert.equal(reelKitReady(w.home), true);
    assert.deepEqual(await step(w, { pin: next, fetch: serving }), { state: "fresh", stage: "", why: QUIET_WHY.whole, reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("a stage that fails takes away only what it was building, and the next call redoes it alone", async () => {
    const w = world();
    const made = madeBy(w);
    await upTo(w, "gsap");
    // The first two models come down and are swapped in, then the third can't be had: the stage's own swaps are undone too. What
    // came down whole is kept in its part, for the next call.
    const [first, second, third, fourth] = w.pin.models;
    const broken = (url, dest, options) => (third.sources.some((s) => s.url === url) ? Promise.resolve({ code: 6 }) : w.fetch(url, dest, options));
    const failed = await step(w, { fetch: broken });
    assert.deepEqual(failed, { state: "failed", stage: "models", why: INSTALL_WHY.notFetched("Reel Kit's tracking and depth models"), reason: "failing", credit: "", done: 6, total: TOTAL, code: 6 });
    for (const id of ["kit", "python", "venv", "mp", "hyperframes", "gsap"]) for (const path of made[id]) assert.ok(existsSync(path), `${id}'s ${path}`);
    for (const path of made.models) assert.ok(!existsSync(path) && !existsSync(`${path}.new`), path);
    assert.deepEqual(leftovers(workFolder(w.home)), partsOf(w, [first, second].map((m) => m.sources[0].sha256)));
    for (const m of [first, second]) assert.equal(sha(readFileSync(partOf(w, m.sources[0].sha256))), m.sources[0].sha256, m.name);
    assert.ok(noLocks(w));
    const fetched = w.fetched.length;
    assert.deepEqual(await step(w), { state: "done", stage: "models", why: "", reason: "", credit: "", done: 7, total: TOTAL, code: null });
    for (const path of made.models) assert.ok(existsSync(path), path);
    for (const [i, m] of w.pin.models.entries()) assert.equal(sha(readFileSync(made.models[i])), m.sources[0].sha256, m.name);
    // Only what had not come down was fetched again: the two kept took their places from their parts, and the host was not asked.
    assert.deepEqual(w.fetched.slice(fetched), [third.sources[0].url, fourth.sources[0].url]);
    // Kept, the stage's parts are taken away.
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("counts the models stale only when every source of a model served other bytes than the pin's: one that can't be reached is tried again", async () => {
    const w = world();
    await upTo(w, "gsap");
    const pose = w.pin.models.find((m) => m.sources.length > 1);
    const urls = pose.sources.map((s) => s.url);
    const what = "Reel Kit's tracking and depth models";
    // Each of that model's sources answers as `codes` says: 0 with other bytes than the pin's, or curl's code for no answer (7).
    const serving = (codes) => (url, dest, options) => {
      const i = urls.indexOf(url);
      if (i < 0) return w.fetch(url, dest, options);
      if (codes[i] === 0) writeFileSync(dest, "not the model the pin names");
      return Promise.resolve({ code: codes[i] });
    };
    // Every source serves other bytes: the host serves something else, which only a new build follows (stale).
    assert.deepEqual(await step(w, { fetch: serving(urls.map(() => 0)) }), { state: "stale", stage: "models", why: INSTALL_WHY.notPinned(what), reason: "", credit: "", done: 6, total: TOTAL, code: 0 });
    // One serves other bytes and another can't be reached, in either order: that one may answer later, so the stage failed, with
    // the code of the download that could not be had, and is tried again.
    for (const codes of [urls.map((_, i) => (i === 0 ? 0 : 7)), urls.map((_, i) => (i === 0 ? 7 : 0))]) {
      assert.deepEqual(await step(w, { fetch: serving(codes) }), { state: "failed", stage: "models", why: INSTALL_WHY.notFetched(what), reason: "failing", credit: "", done: 6, total: TOTAL, code: 7 }, JSON.stringify(codes));
    }
    // Tried again once the source answers: the models are set up.
    assert.deepEqual(await step(w), { state: "done", stage: "models", why: "", reason: "", credit: "", done: 7, total: TOTAL, code: null });
    assert.equal(sha(readFileSync(join(reelKitHome(w.home), "models", pose.name))), pose.sources[0].sha256);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("a stage cut after a whole download keeps that download's part too, and the next call fetches only the rest", async () => {
    const w = world();
    await upTo(w, "models");
    // The transcription model: its first file comes down whole, then the slice ends part way through the second, the big one.
    const [config, model] = w.pin.whisper.files;
    const isModel = (url) => url.endsWith(`/${model.path}`);
    const bytes = Buffer.from(`whisper ${model.path}`);
    const half = bytes.subarray(0, Math.floor(bytes.length / 2));
    const cut = (url, dest, options = {}) => {
      if (!isModel(url)) return w.fetch(url, dest, options);
      writeFileSync(dest, half);
      return new Promise((done) => options.signal.addEventListener("abort", () => done({ code: null }), { once: true }));
    };
    assert.deepEqual(await step(w, { fetch: cut, timeoutMs: 50 }), { state: "waiting", stage: "whisper", why: QUIET_WHY.slice, reason: "slice", credit: "", done: 7, total: TOTAL, code: null });
    const whisper = pathsOf(w.home, w.pin, "1.2.0").whisper;
    assert.ok(!existsSync(whisper) && !existsSync(`${whisper}.new`));
    assert.deepEqual(leftovers(workFolder(w.home)), partsOf(w, [config.sha256, model.sha256]));
    assert.equal(sha(readFileSync(partOf(w, config.sha256))), config.sha256);
    assert.deepEqual(readFileSync(partOf(w, model.sha256)), half);
    // The next call asks the host nothing for the whole one, and goes on from the cut one.
    const asked = [];
    const rest = (url, dest, options = {}) => (asked.push(url), isModel(url) ? goesOn(bytes)(url, dest, options) : w.fetch(url, dest, options));
    assert.deepEqual(await step(w, { fetch: rest }), { state: "done", stage: "whisper", why: "", reason: "", credit: "", done: 8, total: TOTAL, code: null });
    assert.deepEqual(asked, w.pin.whisper.files.slice(1).map((f) => `https://huggingface.co/${w.pin.whisper.repo}/resolve/${w.pin.whisper.revision}/${f.path}`));
    for (const f of w.pin.whisper.files) assert.equal(sha(readFileSync(join(whisper, "blobs", f.sha256))), f.sha256, f.path);
    assert.deepEqual(leftovers(workFolder(w.home)), []);

    // The cutout, after Reel Kit's own check: its model comes down whole, then the slice ends part way through onnxruntime-node.
    await upTo(w, "final");
    const [node] = w.pin.cutout.packages;
    const tarball = Buffer.from(`npm tarball ${node.name} ${node.version}`);
    const slow = (url, dest, options = {}) => {
      if (url !== node.url) return w.fetch(url, dest, options);
      writeFileSync(dest, tarball.subarray(0, 5));
      return new Promise((done) => options.signal.addEventListener("abort", () => done({ code: null }), { once: true }));
    };
    assert.deepEqual(await step(w, { fetch: slow, timeoutMs: 50 }), { state: "waiting", stage: "cutout", why: QUIET_WHY.slice, reason: "slice", credit: "", done: 10, total: TOTAL, code: null });
    assert.deepEqual(leftovers(workFolder(w.home)), partsOf(w, [w.pin.cutout.model.sha256, node.sha256]));
    const again = [];
    const on = (url, dest, options = {}) => (again.push(url), url === node.url ? goesOn(tarball)(url, dest, options) : w.fetch(url, dest, options));
    assert.deepEqual(await step(w, { fetch: on }), { state: "done", stage: "cutout", why: "", reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(again, w.pin.cutout.packages.map((p) => p.url));
    assert.equal(cutoutReady(w.home, w.pin), true);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("gives a whole download its place as a clone of its part, a file of its own, and a stage cut after it leaves the part whole", async () => {
    const w = world();
    await upTo(w, "gsap");
    // The first model comes down whole and is swapped in; when the second is asked for, the first's part and its place are looked
    // at, and the stage is stopped.
    const [first, second] = w.pin.models;
    const part = partOf(w, first.sources[0].sha256);
    const place = join(reelKitHome(w.home), "models", first.name);
    const stop = new AbortController();
    let seen = null;
    const looks = (url, dest, options = {}) => {
      if (url !== second.sources[0].url) return w.fetch(url, dest, options);
      const [p, d] = [statSync(part), statSync(place)];
      seen = { sameBytes: readFileSync(place).equals(readFileSync(part)), apart: p.ino !== d.ino, nlink: [p.nlink, d.nlink] };
      stop.abort();
      return Promise.resolve({ code: null });
    };
    assert.deepEqual(await step(w, { fetch: looks, signal: stop.signal }), { state: "waiting", stage: "models", why: QUIET_WHY.stopped, reason: "stopped", credit: "", done: 6, total: TOTAL, code: null });
    // Two files, each of one name: never one file under two names (a hard link, rule K1).
    assert.deepEqual(seen, { sameBytes: true, apart: true, nlink: [1, 1] });
    // Undone with the stage, the place is gone and the part is whole, for the next try, which asks the host nothing for it.
    assert.ok(!existsSync(place));
    assert.equal(sha(readFileSync(part)), first.sources[0].sha256);
    const fetched = w.fetched.length;
    assert.deepEqual(await step(w), { state: "done", stage: "models", why: "", reason: "", credit: "", done: 7, total: TOTAL, code: null });
    assert.deepEqual(w.fetched.slice(fetched), w.pin.models.slice(1).map((m) => m.sources[0].url));
    assert.equal(sha(readFileSync(place)), first.sources[0].sha256);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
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
    assert.deepEqual(await step(w, { fetch, run }), { state: "done", stage: "python", why: "", reason: "", credit: "", done: 2, total: TOTAL, code: null });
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
    const busy = { state: "skipped", stage: "", why: QUIET_WHY.busy, reason: "busy", credit: "", done: 0, total: 0, code: null };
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

  it("says plainly, without naming the internet, that a set-up whose locks can't be taken did nothing", async () => {
    const w = world();
    const r = recorded(w);
    // Where Reel Kit's locks go, beside settings.json, is a file: neither lock can be taken, and nothing is changed.
    const support = dirname(installLockFile(w.home));
    mkdirSync(dirname(support), { recursive: true });
    writeFileSync(support, "not a folder\n");
    const got = await step(w, { run: r.run, fetch: r.fetch });
    assert.doesNotMatch(got.why, /internet/);
    assert.deepEqual(got, { state: "failed", stage: "", why: QUIET_WHY.failed, reason: "failing", credit: "", done: 0, total: 0, code: null });
    assert.equal(QUIET_WHY.failed, "Setting Reel Kit up couldn't begin on this Mac, so nothing was done; it is tried again later, by itself.");
    assert.deepEqual(r.calls, []);
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.equal(readFileSync(support, "utf8"), "not a folder\n");
  });

  it("waits when the Mac has too little room for the next stage with Studio Check's floor kept", async () => {
    assert.equal(QUIET_FLOOR, FREE_FLOOR);
    assert.equal(QUIET_ROOM, 2000000000);
    const w = world();
    const r = recorded(w);
    const asked = [];
    const low = await step(w, { free: (at) => (asked.push(at), QUIET_FLOOR + QUIET_ROOM - 1), run: r.run, fetch: r.fetch });
    assert.deepEqual(low, { state: "waiting", stage: "kit", why: QUIET_WHY.room, reason: "room", credit: "", done: 0, total: TOTAL, code: null });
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
    assert.deepEqual(got, { state: "waiting", stage: "whisper", why: QUIET_WHY.slice, reason: "slice", credit: "", done: 7, total: TOTAL, code: null });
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
    assert.deepEqual(await step(w, { fetch: rest }), { state: "done", stage: "whisper", why: "", reason: "", credit: "", done: 8, total: TOTAL, code: null });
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
    assert.deepEqual(await step(w, { fetch: serving("not uv at all", 0) }), { state: "stale", stage: "python", why: INSTALL_WHY.notPinned(what), reason: "", credit: "", done: 1, total: TOTAL, code: 0 });
    assert.ok(!existsSync(part));
    // A range the host refuses: the part is taken away, and the next try starts from nothing.
    assert.deepEqual(await step(w, { fetch: serving("a made-up", 33) }), { state: "failed", stage: "python", why: INSTALL_WHY.notFetched(what), reason: "failing", credit: "", done: 1, total: TOTAL, code: 33 });
    assert.ok(!existsSync(part));
    // Any other fault keeps what came, for the next call to go on from.
    assert.deepEqual(await step(w, { fetch: serving("a made-up", 56) }), { state: "failed", stage: "python", why: INSTALL_WHY.notFetched(what), reason: "failing", credit: "", done: 1, total: TOTAL, code: 56 });
    assert.equal(readFileSync(part, "utf8"), "a made-up");
    // One that ends 22 with the whole of the pin's bytes there (a host answering a range past its end with 416) is taken.
    assert.deepEqual(await step(w, { fetch: serving("a made-up uv tarball", 22) }), { state: "done", stage: "python", why: "", reason: "", credit: "", done: 2, total: TOTAL, code: null });
    assert.ok(!existsSync(part));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("a part whose own bytes are wrong is fetched once more from nothing, and only what comes down from nothing is stale", async () => {
    // A part a crash left half written: half as long as uv's tarball, and its bytes not the tarball's.
    const corrupt = async (served) => {
      const w = world();
      await upTo(w, "kit");
      const part = partOf(w, w.pin.uv.sha256);
      mkdirSync(dirname(part), { recursive: true });
      writeFileSync(part, Buffer.alloc(Math.floor(served.length / 2), 7));
      const asked = [];
      const fetch = (url, dest, options = {}) => {
        if (url !== w.pin.uv.url) return w.fetch(url, dest, options);
        asked.push({ resume: options.resume, had: existsSync(dest) ? readFileSync(dest).length : 0 });
        return goesOn(served)(url, dest, options);
      };
      return { w, part, asked, got: await step(w, { fetch }) };
    };
    // curl goes on from the part and ends 0, and what is there is not the pin's: the part is taken away, and the tarball fetched
    // again, from nothing, in the same call.
    const right = Buffer.from("a made-up uv tarball");
    const mended = await corrupt(right);
    assert.deepEqual(mended.got, { state: "done", stage: "python", why: "", reason: "", credit: "", done: 2, total: TOTAL, code: null });
    assert.deepEqual(mended.asked, [{ resume: true, had: Math.floor(right.length / 2) }, { resume: true, had: 0 }]);
    assert.ok(!existsSync(mended.part));
    assert.deepEqual(leftovers(workFolder(mended.w.home)), []);
    // A host that serves something else now: what comes down from nothing is not the pin's either, and only that is stale.
    const other = await corrupt(Buffer.from("something else at uv's address"));
    assert.deepEqual(other.got, { state: "stale", stage: "python", why: INSTALL_WHY.notPinned("Reel Kit's Python installer"), reason: "", credit: "", done: 1, total: TOTAL, code: 0 });
    assert.deepEqual(other.asked.map((a) => a.had), [15, 0]);
    assert.ok(!existsSync(other.part));

    // A part as long as the pin says, and not the pin's, is no beginning of the cutout's model: a host that refuses the range past
    // its end (22) has the part taken away and the model fetched again from nothing, in the same call.
    const c = world();
    await upTo(c, "final");
    const model = c.pin.cutout.model;
    const bytes = Buffer.from("a made-up cutout model");
    assert.equal(model.bytes, bytes.length);
    mkdirSync(dirname(partOf(c, model.sha256)), { recursive: true });
    writeFileSync(partOf(c, model.sha256), Buffer.alloc(model.bytes, 120));
    const tries = [];
    const refuses = (url, dest, options = {}) => {
      if (url !== model.url) return c.fetch(url, dest, options);
      const had = existsSync(dest) ? readFileSync(dest).length : 0;
      tries.push({ bytes: options.bytes, had });
      return had >= model.bytes ? Promise.resolve({ code: 22 }) : goesOn(bytes)(url, dest, options);
    };
    assert.deepEqual(await step(c, { fetch: refuses }), { state: "done", stage: "cutout", why: "", reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
    assert.deepEqual(tries, [{ bytes: model.bytes, had: model.bytes }, { bytes: model.bytes, had: 0 }]);
    assert.equal(cutoutReady(c.home, c.pin), true);
    assert.deepEqual(leftovers(workFolder(c.home)), []);
  });

  it("judges the kit by the kit stage's own look: a checked kit's __pycache__ changes nothing", async () => {
    const w = world();
    await upTo(w, "kit");
    const kit = kitDir(w.home, "1.2.0");
    mkdirSync(join(kit, "pipeline", "__pycache__"));
    writeFileSync(join(kit, "pipeline", "__pycache__", "common.cpython-312.pyc"), "bytecode Reel Kit's check left\n");
    const folder = statSync(kit).ino;
    assert.deepEqual(await step(w), { state: "done", stage: "python", why: "", reason: "", credit: "", done: 2, total: TOTAL, code: null });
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
    assert.deepEqual(await step(w, { now: now(NOW + 1000), run: r.run, fetch: r.fetch }), { state: "skipped", stage: "", why: QUIET_WHY.updating, reason: "updating", credit: "", done: 0, total: 0, code: null });
    assert.deepEqual(held, [true]);
    assert.deepEqual(r.calls, []);
    assert.ok(noLocks(w));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    // A marker three minutes old has lapsed: the stage runs.
    assert.deepEqual(await step(w, { now: now(NOW + 180000) }), { state: "done", stage: "kit", why: "", reason: "", credit: "", done: 1, total: TOTAL, code: null });
  });

  it("calls afterLocks once it holds both locks and has passed the marker's look, before anything of the stage is touched, and never when it skips", async () => {
    const w = world();
    const r = recorded(w);
    let hooks = 0;
    const counting = { afterLocks: () => hooks++, run: r.run, fetch: r.fetch };
    // Nothing done: no kit in hand, a plan refused, a job or an install holding Reel Kit, or an update's live marker. Nothing is
    // touched, so nothing is stopped.
    assert.equal((await step(w, { ...counting, drop: null })).reason, "noKit");
    assert.equal((await step(w, { ...counting, drop: { ...w.drop, fingerprint: `sha256-${"2".repeat(64)}` } })).reason, "refused");
    mkdirSync(dirname(workerLockOf(w.home)), { recursive: true });
    const job = takeEpisodeLock(workerLockOf(w.home), "reelkit --now start", () => true);
    assert.equal((await step(w, counting)).reason, "busy");
    rmSync(workerLockOf(w.home));
    const install = takeEpisodeLock(installLockFile(w.home), "reelkit install", () => true);
    assert.equal((await step(w, counting)).reason, "busy");
    rmSync(installLockFile(w.home));
    assert.ok(job.taken && install.taken);
    const NOW = Date.now();
    assert.ok(markUpdating({ home: w.home, now: NOW }));
    assert.equal((await step(w, { ...counting, now: () => NOW + 1000 })).reason, "updating");
    rmSync(updatingFile(w.home));
    assert.equal(hooks, 0);
    assert.deepEqual(r.calls, []);
    assert.ok(noLocks(w));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));

    // A stage: what a chat's install killed in its python stage's swap left (its mark, and the Python in use set aside as .old) is
    // still as it was when the hook runs, both locks are held, and no run, fetch or keeping awake has come before it.
    await upTo(w, "kit");
    const p = pathsOf(w.home, w.pin, "1.2.0");
    mkdirSync(`${p.pythonDir}.old`, { recursive: true });
    writeFileSync(join(`${p.pythonDir}.old`, "made-by"), "the Python in use\n");
    mkdirSync(dirname(installUnfinishedFile(w.home)), { recursive: true });
    writeFileSync(installUnfinishedFile(w.home), "1.2.0\n");
    const events = [];
    const seen = [];
    const lockText = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);
    const watched = {
      afterLocks: () => {
        seen.push({ before: [...events], install: lockText(installLockFile(w.home)), worker: lockText(workerLockOf(w.home)), aside: existsSync(join(`${p.pythonDir}.old`, "made-by")), mark: existsSync(installUnfinishedFile(w.home)) });
        events.push("hook");
      },
      keepAwake: () => events.push("awake"),
      run: (program, args, options) => (events.push("run"), runCaptured(program, args, options)),
      fetch: (url, dest, options) => (events.push("fetch"), w.fetch(url, dest, options))
    };
    assert.deepEqual(await step(w, watched), { state: "done", stage: "python", why: "", reason: "", credit: "", done: 2, total: TOTAL, code: null });
    assert.equal(seen.length, 1);
    const [at] = seen;
    assert.deepEqual(at.before, []);
    assert.deepEqual([at.install?.pid, at.install?.command, at.worker?.pid, at.worker?.command], [process.pid, QUIET_COMMAND, process.pid, QUIET_COMMAND]);
    assert.deepEqual([at.aside, at.mark], [true, true]);
    assert.equal(events[0], "hook");
    assert.ok(events.includes("awake") && events.includes("run"), events.join(" "));
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
    assert.ok(noLocks(w));

    // A wait for room has held both locks and passed the marker's look: the hook ran, once, before it waited.
    seen.length = 0;
    assert.equal((await step(w, { ...watched, free: () => 0 })).reason, "room");
    assert.equal(seen.length, 1);
    // A caller that holds the Mac's worker lock itself (lockHeld): once, with Reel Kit's install lock held and the caller's lock left
    // to it.
    const mine = takeEpisodeLock(workerLockOf(w.home), "upkeep's chore", () => true);
    assert.ok(mine.taken);
    seen.length = 0;
    assert.equal((await step(w, { ...watched, lockHeld: true })).stage, "venv");
    assert.equal(seen.length, 1);
    assert.deepEqual([seen[0].install?.command, seen[0].worker?.command], [QUIET_COMMAND, "upkeep's chore"]);
    assert.equal(readFileSync(workerLockOf(w.home), "utf8"), mine.text);
    rmSync(workerLockOf(w.home));
  });

  it("a hook that throws fails the call before anything of the stage is touched, as a chat's install sets nothing up when its stop fails, and lets both locks go", async () => {
    const w = world();
    await upTo(w, "kit");
    // What a killed chat install left, which a call puts right before its stage: still as it was after a hook that throws.
    const p = pathsOf(w.home, w.pin, "1.2.0");
    mkdirSync(`${p.pythonDir}.old`, { recursive: true });
    writeFileSync(join(`${p.pythonDir}.old`, "made-by"), "the Python in use\n");
    mkdirSync(dirname(installUnfinishedFile(w.home)), { recursive: true });
    writeFileSync(installUnfinishedFile(w.home), "1.2.0\n");
    const r = recorded(w);
    const awake = [];
    const failed = { state: "failed", stage: "", why: QUIET_WHY.failed, reason: "failing", credit: "", done: 0, total: 0, code: null };
    // Thrown at once, or a promise that rejects with what a failed download carries: neither's curl code, line or staleness is taken.
    const faults = [
      () => {
        throw new Error("the stop failed");
      },
      async () => {
        throw Object.assign(new Error("the stop failed"), { code: "EPERM", curl: 22, stale: true, line: "A line of its own." });
      }
    ];
    for (const afterLocks of faults) {
      assert.deepEqual(await step(w, { afterLocks, run: r.run, fetch: r.fetch, keepAwake: (pid) => awake.push(pid) }), failed);
      assert.ok(noLocks(w));
    }
    assert.doesNotMatch(failed.why, /internet/);
    assert.deepEqual([r.calls, awake], [[], []]);
    assert.ok(existsSync(join(`${p.pythonDir}.old`, "made-by")));
    assert.ok(existsSync(installUnfinishedFile(w.home)));
    assert.ok(!existsSync(p.pythonDir));
    // Once its hook ends well, the call goes on as before: what the killed install left is put right, then the stage.
    assert.deepEqual(await step(w, { afterLocks: () => {} }), { state: "done", stage: "python", why: "", reason: "", credit: "", done: 2, total: TOTAL, code: null });
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
    assert.ok(noLocks(w));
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
    assert.deepEqual(await step(w), { state: "done", stage: "bin", why: "", reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
    assert.equal(readlinkSync(join(bin, "node")), NODE);
    assert.equal(readFileSync(join(bin, "npx"), "utf8"), npxShim({ node: NODE, ...hf }));
    assert.deepEqual(leftovers(workFolder(w.home)), []);

    // As it should be: one look at Studio's ffmpeg, nothing changed, and the parts no stage still needs taken away.
    const before = binOf(w);
    mkdirSync(join(reelKitHome(w.home), ".downloads"), { recursive: true });
    writeFileSync(partOf(w, "0".repeat(64)), "a part no stage needs");
    const runs = [];
    const run = (program, args, options) => (runs.push(args.join(" ")), runCaptured(program, args, options));
    assert.deepEqual(await step(w, { run }), { state: "fresh", stage: "", why: QUIET_WHY.whole, reason: "", credit: "", done: TOTAL, total: TOTAL, code: null });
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
    assert.deepEqual(got, { state: "waiting", stage: "models", why: QUIET_WHY.stopped, reason: "stopped", credit: "", done: 6, total: TOTAL, code: null });
    for (const path of made.models) assert.ok(!existsSync(path) && !existsSync(`${path}.new`), path);
    assert.equal(readFileSync(part, "utf8"), "model face_lan");
    // The first model, which came down whole and was swapped in, is undone with the stage, and its part is kept whole.
    const [first] = w.pin.models;
    assert.equal(sha(readFileSync(partOf(w, first.sources[0].sha256))), first.sources[0].sha256);
    for (const id of ["kit", "python", "venv", "mp", "hyperframes", "gsap"]) for (const path of made[id]) assert.ok(existsSync(path), `${id}'s ${path}`);

    // A stop already given runs nothing.
    const r = recorded(w);
    const awake = [];
    const already = new AbortController();
    already.abort();
    const none = await step(w, { signal: already.signal, run: r.run, fetch: r.fetch, keepAwake: (pid) => awake.push(pid) });
    assert.deepEqual(none, { state: "waiting", stage: "models", why: QUIET_WHY.stopped, reason: "stopped", credit: "", done: 6, total: TOTAL, code: null });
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

/** A whole part with `text` in a `.downloads` folder of its own under the world `w`'s root, and the name of its place in a folder beside
    it, as fetchChecked has them: { part, dest }. `name` keeps each case's folders apart. */
function partAndPlace(w, name, text) {
  const downloads = join(w.root, name, ".downloads");
  const into = join(w.root, name, "models");
  mkdirSync(downloads, { recursive: true });
  mkdirSync(into, { recursive: true });
  const part = join(downloads, `${sha(Buffer.from(text))}.part`);
  writeFileSync(part, text);
  return { part, dest: join(into, "model.onnx.new") };
}

describe("placed: a whole part given its place by a clone, never by a hard link (rule K1)", () => {
  it("with the runner's parts kept, gives the part its place as a clone of it: two names, each a file of its own, and the part noted", () => {
    const w = world();
    const { part, dest } = partAndPlace(w, "kept", "a whole download");
    const ctx = { parts: [] };
    placed(ctx, part, dest);
    assert.deepEqual([readFileSync(part, "utf8"), readFileSync(dest, "utf8")], ["a whole download", "a whole download"]);
    // Two files, each of one name (cp -c on a Mac, a plain copy elsewhere): never one file under two names.
    const [p, d] = [statSync(part), statSync(dest)];
    assert.notEqual(p.ino, d.ino);
    assert.deepEqual([p.nlink, d.nlink], [1, 1]);
    assert.deepEqual(ctx.parts, [part]);
    // What is written into the place is not written into the part.
    appendFileSync(dest, ", changed in its place");
    assert.equal(readFileSync(part, "utf8"), "a whole download");
  });

  it("when onSameDisk says two disks, or the clone fails, renames the part itself into place and notes nothing", () => {
    const w = world();
    // Each case's stand-ins, in ctx as the runner's own are, writing down each call in `calls`.
    const cases = [
      // cp -c copies byte for byte across disks, and the clone is there to take no more room: it is never asked for. Each rename
      // here is on one disk, as every test's is: a real one across disks is refused (EXDEV), and placed throws.
      ["two disks", (calls) => ({ sameDisk: (...args) => (calls.push(["sameDisk", ...args]), false), clone: (...args) => calls.push(["clone", ...args]) })],
      ["a disk that can't be told", (calls) => ({ sameDisk: (...args) => { calls.push(["sameDisk", ...args]); throw new Error("no such folder"); }, clone: (...args) => calls.push(["clone", ...args]) })],
      ["a clone that fails", (calls) => ({ clone: (...args) => { calls.push(["clone", ...args]); throw new Error("cp: clonefile failed"); } })],
      // What a clone that failed part way left at the place, the part replaces.
      ["a clone that fails part way", (calls) => ({ clone: (from, to) => { calls.push(["clone", from, to]); writeFileSync(to, "a who"); throw new Error("cp: no room"); } })]
    ];
    for (const [i, [why, standIns]] of cases.entries()) {
      const { part, dest } = partAndPlace(w, `case-${i}`, `a whole download, ${why}`);
      const calls = [];
      const ctx = { parts: [], ...standIns(calls) };
      placed(ctx, part, dest);
      assert.equal(readFileSync(dest, "utf8"), `a whole download, ${why}`, why);
      assert.ok(!existsSync(part), why);
      assert.equal(statSync(dest).nlink, 1, why);
      assert.deepEqual(ctx.parts, [], why);
      assert.deepEqual(calls, why.startsWith("a clone") ? [["clone", part, dest]] : [["sameDisk", part, dirname(dest)]], why);
    }
  });

  it("a runner that keeps no parts renames the part into place, as before, and asks for no clone", () => {
    const w = world();
    const { part, dest } = partAndPlace(w, "none-kept", "a whole download");
    const calls = [];
    placed({ sameDisk: (...args) => (calls.push(["sameDisk", ...args]), true), clone: (...args) => calls.push(["clone", ...args]) }, part, dest);
    assert.equal(readFileSync(dest, "utf8"), "a whole download");
    assert.ok(!existsSync(part));
    assert.deepEqual(calls, []);
  });
});

/** A zip's first bytes as readDrop looks at them (a local file header's signature), and nothing more: no test unpacks it, since the
    unzip stand-in puts the world's made-up download where it was asked to. */
const ZIPPED = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60)]);

/** BRIMM Video's folder beside the world `w`'s home, with the shared zip of the pin's version in it unless `zip` is false: { root, zip }. */
function shared(w, { zip = true } = {}) {
  const root = join(w.root, "BRIMM Video");
  mkdirSync(root, { recursive: true });
  const at = sharedKitZip(root, w.pin);
  if (zip) {
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, ZIPPED);
  }
  return { root, zip: at };
}

/** An unzip as readDrop calls it, (zip, into): it writes each call down and puts the world's made-up download (the plugin folder, with
    skills/reel-kit and its LICENSE) into `into`; `change`, when given, then changes what it put there. */
function unzipOf(w, change) {
  const calls = [];
  const unzip = (zip, into) => {
    calls.push([zip, into]);
    cpSync(join(w.root, "download"), into, { recursive: true });
    change?.(into);
  };
  return { calls, unzip };
}

/** Everything under a folder, by its path from it: "folder", or a file's SHA-256. */
function filesOf(dir) {
  const seen = {};
  const walk = (at, rel) => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      const relPath = rel ? `${rel}/${name}` : name;
      if (lstatSync(path).isDirectory()) {
        seen[relPath] = "folder";
        walk(path, relPath);
      } else seen[relPath] = sha(readFileSync(path));
    }
  };
  walk(dir, "");
  return seen;
}

describe("the shared zip: Reel Kit's switch, and the kit in hand for upkeep's chore", () => {
  it("names the shared zip by the pin's version, in BRIMM Video's .reel-kit folder", () => {
    const w = world();
    assert.equal(SHARED_KIT, ".reel-kit");
    assert.equal(sharedKitZip("/R", w.pin), join("/R", ".reel-kit", `reel-kit-${w.pin.version}.zip`));
    assert.equal(sharedKitZip("/R"), join("/R", ".reel-kit", `reel-kit-${PIN.version}.zip`));
    assert.equal(sharedKitZip("/R", { ...w.pin, version: "1.3.0" }), join("/R", ".reel-kit", "reel-kit-1.3.0.zip"));
  });

  it("the zip is the switch: none there, not a file, or not yet whole changes nothing", async () => {
    const w = world();
    const { root, zip } = shared(w, { zip: false });
    const seen = [];
    const whole = (path) => (seen.push(path), false);
    const { calls, unzip } = unzipOf(w);
    const hand = (more = {}) => kitInHand({ home: w.home, root, pin: w.pin, whole, unzip, ...more });
    // No .reel-kit folder, then nothing at the zip's name in it: none.
    assert.deepEqual(hand(), { from: "none" });
    mkdirSync(dirname(zip));
    assert.deepEqual(hand(), { from: "none" });
    // A BRIMM Video that is gone, a file, or not a whole path; a home that is not one: none.
    writeFileSync(join(w.root, "a file"), "");
    for (const gone of [join(w.root, "gone"), join(w.root, "a file"), "BRIMM Video", "", undefined]) assert.deepEqual(hand({ root: gone }), { from: "none" }, String(gone));
    writeFileSync(zip, ZIPPED);
    for (const home of ["relative/home", undefined]) assert.deepEqual(hand({ home }), { from: "none" }, String(home));
    rmSync(zip);

    // Something at the zip's name that is not a plain file, a folder of files or a link: refused, in one line with no path.
    mkdirSync(join(zip, "skills", "reel-kit"), { recursive: true });
    writeFileSync(join(zip, "skills", "reel-kit", "SKILL.md"), "---\nname: reel-kit\n---\n");
    let got = hand();
    assert.equal(got.from, "refused");
    assert.match(got.why, /\S/);
    assert.doesNotMatch(got.why, /\//);
    rmSync(zip, { recursive: true });
    writeFileSync(join(w.root, "elsewhere.zip"), ZIPPED);
    symlinkSync(join(w.root, "elsewhere.zip"), zip);
    got = hand();
    assert.equal(got.from, "refused");
    assert.doesNotMatch(got.why, /\//);
    rmSync(zip);
    assert.deepEqual([seen, calls], [[], []]);

    // A zip Dropbox has not brought down whole: not yet, and nothing of it is unpacked or read.
    writeFileSync(zip, ZIPPED);
    assert.deepEqual(hand(), { from: "not-yet" });
    assert.deepEqual(seen, [zip]);
    assert.deepEqual(calls, []);

    // The kit set up on this Mac at the pin, and the zip taken away: the switch is off, whatever is on this Mac.
    await upTo(w, "kit");
    rmSync(zip);
    assert.deepEqual(hand(), { from: "none" });
    assert.deepEqual(calls, []);
    assert.ok(!existsSync(join(workFolder(w.home), ".toolchain", "incoming")));
  });

  it("a kit already on this Mac at the pin is used, and the zip is not read", async () => {
    const w = world();
    const { root } = shared(w);
    await upTo(w, "kit");
    const seen = [];
    const whole = (path) => (seen.push(path), true);
    const { calls, unzip } = unzipOf(w);
    const hand = () => kitInHand({ home: w.home, root, pin: w.pin, whole, unzip });
    const here = { ok: true, kit: kitDir(w.home, "1.2.0"), version: "1.2.0", fingerprint: w.pin.fingerprint, hyperframes: w.pin.hyperframes.version, gsap: w.pin.gsap.version, license: pathsOf(w.home, w.pin, "1.2.0").license };
    assert.deepEqual(hand(), { from: "here", drop: here });
    assert.deepEqual(pinnedDropOf(w.home, w.pin), here);
    assert.deepEqual([seen, calls], [[], []]);
    // The kit stage's own look takes it as here.
    assert.equal(installPlan({ home: w.home, drop: here, pin: w.pin, mode: "dev" }).steps.find((s) => s.id === "kit").needed, false);
    // Reel Kit's own check leaves __pycache__ folders in the kit: they change nothing, as in the kit stage's own look.
    mkdirSync(join(here.kit, "pipeline", "__pycache__"));
    writeFileSync(join(here.kit, "pipeline", "__pycache__", "common.cpython-312.pyc"), "bytecode the check's Python wrote");
    assert.deepEqual(hand(), { from: "here", drop: here });
    assert.deepEqual([seen, calls], [[], []]);
    // The kit stage's own look still takes it as here: the chore and the stage judge the kit by one look (kitMatches).
    assert.equal(installPlan({ home: w.home, drop: here, pin: w.pin, mode: "dev" }).steps.find((s) => s.id === "kit").needed, false);
    assert.equal(kitMatches(here.kit, w.pin.fingerprint), true);
    // A kit with no licence beside it is not here.
    const licence = readFileSync(here.license);
    rmSync(here.license);
    assert.equal(pinnedDropOf(w.home, w.pin), null);
    writeFileSync(here.license, licence);
    assert.deepEqual(pinnedDropOf(w.home, w.pin), here);
    // No kit at this pin's version, or none on this Mac at all: nothing here.
    assert.equal(pinnedDropOf(w.home, { ...w.pin, version: "1.3.0" }), null);
    assert.equal(pinnedDropOf(join(w.root, "another home"), w.pin), null);
    // A kit with a file that is not the pin's: the zip is unpacked and read in its place.
    appendFileSync(join(here.kit, "SKILL.md"), "\nchanged\n");
    assert.equal(kitMatches(here.kit, w.pin.fingerprint), false);
    assert.equal(pinnedDropOf(w.home, w.pin), null);
    const got = hand();
    assert.equal(got.from, "shared");
    assert.equal(got.drop.fingerprint, w.pin.fingerprint);
    assert.equal(seen.length, 1);
    assert.equal(calls.length, 1);
    takeAwayScratch(w.home, got.drop);
  });

  it("unpacks the zip into a folder of this Mac's own, never beside it, and reads it there", () => {
    const w = world();
    const { root, zip } = shared(w);
    const before = filesOf(root);
    const { calls, unzip } = unzipOf(w);
    const got = kitInHand({ home: w.home, root, pin: w.pin, whole: () => true, unzip });
    assert.equal(got.from, "shared");
    assert.equal(calls.length, 1);
    const [from, into] = calls[0];
    assert.equal(from, zip);
    assert.ok(into.startsWith(`${join(workFolder(w.home), ".toolchain", "incoming")}/`), into);
    assert.ok(!into.startsWith(root), into);
    assert.equal(got.drop.ok, true);
    assert.equal(got.drop.scratch, into);
    assert.equal(got.drop.kit, join(into, "skills", "reel-kit"));
    assert.equal(got.drop.version, "1.2.0");
    assert.equal(got.drop.fingerprint, w.pin.fingerprint);
    // BRIMM Video is as it was: nothing is written beside the zip, nor anywhere in it.
    assert.deepEqual(filesOf(root), before);
    // The scratch is the caller's to take away, as the chore does after its stage.
    takeAwayScratch(w.home, got.drop);
    assert.ok(!existsSync(into));
  });

  it("a zip whose kit is not the pin's is refused, and nothing is set up", async () => {
    const w = world();
    const { root } = shared(w);
    const r = recorded(w);
    // One file of the unpacked kit is not the pinned one's.
    const { unzip } = unzipOf(w, (into) => appendFileSync(join(into, "skills", "reel-kit", "fx", "LIBRARY.md"), "\nchanged\n"));
    const got = kitInHand({ home: w.home, root, pin: w.pin, whole: () => true, unzip });
    assert.equal(got.from, "shared");
    assert.notEqual(got.drop.fingerprint, w.pin.fingerprint);
    try {
      // As upkeep's chore calls it, on an installed Mac, which takes only the fingerprint Studio pins; and on a dev Mac, by the test's pin.
      const installed = await quietStep({ home: w.home, drop: got.drop, programs: w.programs, run: r.run, fetch: r.fetch, free: () => 1e15, keepAwake: () => {} });
      assert.deepEqual(installed, { state: "failed", stage: "", why: INSTALL_WHY.untested, reason: "refused", credit: "", done: 0, total: 0, code: null });
      const dev = await step(w, { drop: got.drop, run: r.run, fetch: r.fetch });
      assert.deepEqual(dev, { state: "failed", stage: "", why: INSTALL_WHY.sameVersion("1.2.0"), reason: "refused", credit: "", done: 0, total: 0, code: null });
    } finally {
      takeAwayScratch(w.home, got.drop);
    }
    assert.deepEqual(r.calls, []);
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.ok(noLocks(w));
    assert.ok(!existsSync(got.drop.scratch));

    // A zip that can't be opened, or that holds no Reel Kit: refused in readDrop's own line, and what it was unpacked into taken away.
    const cases = [
      [DROP_WHY.unzip, () => {
        throw new Error("ditto could not unpack the zip");
      }],
      [DROP_WHY.noSkill, () => {}]
    ];
    for (const [why, bad] of cases) {
      assert.deepEqual(kitInHand({ home: w.home, root, pin: w.pin, whole: () => true, unzip: bad }), { from: "refused", why });
      assert.deepEqual(readdirSync(join(workFolder(w.home), ".toolchain", "incoming")), [], why);
    }
  });
});

describe("upkeep's chore with Reel Kit's own quietStep and worker: what a dead Reel Kit job left is stopped inside both locks, before the stage", () => {
  it("stops it and takes away the answers dead runners left, by Reel Kit's own worker, and a stop that fails sets nothing up", async () => {
    const w = world();
    const real = await import("../reel-kit-install.js");
    // The chore's own module, with this world's kit in hand and its test pin, which installPlan takes only on a dev Mac.
    const load = async () => ({
      ...real,
      kitInHand: () => ({ from: "here", drop: w.drop }),
      quietStep: (args) => real.quietStep({ ...args, pin: w.pin, mode: "dev", fetch: w.fetch, free: () => 1e15, keepAwake: () => {} })
    });
    const logged = [];
    const chore = (more = {}) => reelKitChore({ home: w.home, root: w.root, tools: join(w.root, "tools"), load, programs: w.programs, log: (line) => logged.push(line), ...more });

    // The record a dead runner left of its worker, naming a process that is not running, and the HyperFrames answers dead runners left.
    const record = macWorkerFile(w.home);
    mkdirSync(dirname(record), { recursive: true });
    writeFileSync(record, `${JSON.stringify({ pid: 2147483646, start: "Mon Dec  1 09:00:00 2026", dir: join(w.root, "an edit"), at: "2026-12-01T09:00:00.000Z", hf: [] })}\n`);
    const answers = answersDirOf(reelKitHome(w.home), "pricing-talk");
    mkdirSync(join(answers, "1"), { recursive: true });
    writeFileSync(join(answers, "1", "out"), "what HyperFrames printed\n");

    // A stop that fails, with both locks held: nothing is set up, both locks are let go, and the record and the answers are left.
    const held = [];
    const failing = async () => ({
      stopLeftOver: async () => {
        held.push(existsSync(installLockFile(w.home)) && existsSync(workerLockOf(w.home)));
        throw Object.assign(new Error("a stop that failed"), { code: "EPERM" });
      },
      clearAnswers: () => {
        throw new Error("never asked");
      },
      reelKitHome
    });
    assert.deepEqual(await chore({ loadWorker: failing }), { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" });
    assert.deepEqual(held, [true]);
    assert.ok(noLocks(w));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.ok(existsSync(record));
    assert.ok(existsSync(join(answers, "1", "out")));
    // Upkeep's log says why in one line, by the error's code alone.
    assert.deepEqual(logged, ["Reel Kit: could not stop what a dead job left (EPERM)"]);
    logged.length = 0;

    // Reel Kit's own worker, by the chore's own loader: the record read, nothing it names running, so nothing stopped and nothing said,
    // the record taken away, the answers taken away, then the stage.
    assert.deepEqual(await chore(), { state: "done", stage: "kit", reason: "", done: 1, total: TOTAL, code: null, credit: "" });
    assert.ok(!existsSync(record));
    assert.ok(!existsSync(answers));
    assert.deepEqual(logged, []);
    assert.ok(noLocks(w));
  });
});

describe("upkeep's chore with Reel Kit's own quietStep: a Reel Kit install a chat's install left half way is set right on a laptop by itself", () => {
  it("sets right a Reel Kit install a chat's install left half way: takes the killed install's locks, puts back what it set aside, takes the mark away, then sets up a part a run until Reel Kit is whole", async () => {
    const w = world();
    await upTo(w, "kit");
    const real = await import("../reel-kit-install.js");
    // The chore's own module, with this world's kit in hand and its test pin, which installPlan takes only on a dev Mac.
    const load = async () => ({
      ...real,
      kitInHand: () => ({ from: "here", drop: w.drop }),
      quietStep: (args) => real.quietStep({ ...args, pin: w.pin, mode: "dev", fetch: w.fetch, free: () => 1e15, keepAwake: () => {} })
    });
    const logged = [];
    const chore = () => reelKitChore({ home: w.home, root: w.root, tools: join(w.root, "tools"), load, programs: w.programs, log: (line) => logged.push(line) });

    // What a chat's install killed in its python stage's swap leaves: Reel Kit's install lock and the Mac's worker lock, both held by
    // a process no longer running; its half-way mark; and the Python in use set aside as .old, nothing in its place.
    const dead = JSON.stringify({ pid: 2147483646, command: "reelkit install", nonce: "an-install-that-was-killed" });
    for (const lock of [installLockFile(w.home), workerLockOf(w.home)]) {
      mkdirSync(dirname(lock), { recursive: true });
      writeFileSync(lock, dead);
    }
    mkdirSync(dirname(installUnfinishedFile(w.home)), { recursive: true });
    writeFileSync(installUnfinishedFile(w.home), "1.2.0\n");
    const p = pathsOf(w.home, w.pin, "1.2.0");
    mkdirSync(`${p.pythonDir}.old`, { recursive: true });
    writeFileSync(join(`${p.pythonDir}.old`, "made-by"), "the Python in use\n");
    assert.equal(reelKitReady(w.home, { alive: () => false }), false);

    // The next quiet run: the locks taken over, the one set aside put back and the mark taken away before its stage, which makes
    // Python again as the pin has it; both locks let go.
    assert.deepEqual(await chore(), { state: "done", stage: "python", reason: "", done: 2, total: TOTAL, code: null, credit: "" });
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
    assert.ok(!existsSync(`${p.pythonDir}.old`));
    assert.ok(!existsSync(join(p.pythonDir, "made-by")));
    assert.ok(noLocks(w));
    // Then a part a run, until Reel Kit is whole and ready for a job.
    for (const id of QUIET_ORDER.slice(2)) assert.equal((await chore()).stage, id);
    assert.equal((await chore()).state, "fresh");
    assert.ok(reelKitReady(w.home, { alive: () => false }));
    assert.deepEqual(logged, []);
    assert.ok(noLocks(w));
  });
});

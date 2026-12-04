// The headless render of a Reel Kit edit (reel-kit-render.js; spec 2026-11-23 Reel Kit in Studio; plan Task 14, Decisions 6 and 7).
// Every test builds a temp home (with a space in its name, as BRIMM Video Work has) holding a made-up kit, Reel Kit's Python and a project
// whose edit she approved and the worker finalized (studio.json `ready`, with its fingerprint). Nothing real is run: Reel Kit's Python is
// the stand-in tests/stand-ins/reel-kit.mjs (its render.py and qa.py), `sandbox-exec` is tests/stand-ins/sandbox-exec.mjs (it writes down
// what it was given, then runs the rest).
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import fs, { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync, renameSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { metaNameOf, metaOf } from "../exports.js";
import { binDir, hfCli, hfDir, hyperframesPins, kitDir, reelKitEnv, reelKitHome, venvPython } from "../reel-kit.js";
import { answersDirOf, askDirOf } from "../reel-kit-hf.js";
import { markReady, standInReelKitHf } from "./reel-kit-ready.js";
import { compositionFingerprint, projectDirOf, readState, writeState } from "../reel-kit-project.js";
import { CHROME_NEEDS, MACH_SERVICES, RENDER_SAY, copyProject, flaggedSeconds, renderOutFile, renderProfile, renderReelKit, renderWhy, writeMeta } from "../reel-kit-render.js";
import { asideDir, macLock, macWorkerFile, noteOwnFile, settingsFileOf } from "../reel-kit-worker.js";
import { workerSandbox } from "../reel-kit-worker-tools.js";
import { pinHooks } from "../reel-kit-state.js";
import { factsOf, workFolder } from "../settings.js";

const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const REEL_KIT = fileURLToPath(new URL("./stand-ins/reel-kit.mjs", import.meta.url));
const SANDBOX = fileURLToPath(new URL("./stand-ins/sandbox-exec.mjs", import.meta.url));
const q = (p) => `'${String(p).replace(/'/g, "'\\''")}'`;
const SLUG = "abc123-reel-2-v1";
const NAME = "Pricing, Reel 2 Reel Kit v1";
const TITLE = "Pricing, plainly";
/** RK21's loopback lines, word for word: HyperFrames' server on a random loopback port, and its Chrome reaching it. */
const LOOPBACK = ['(allow network-bind (local ip "localhost:*"))', '(allow network-inbound (local ip "localhost:*"))', '(allow network-outbound (remote ip "localhost:*"))'];

const homes = [];
/** What a test of this file left running: every process whose command line names one of its made-up homes, by either spelling. */
const leftOver = () => {
  const spelt = homes.flatMap((home) => {
    try {
      return [home, realpathSync(home)];
    } catch {
      return [home];
    }
  });
  const ps = spawnSync("ps", ["-A", "-o", "pid=", "-o", "args="], { encoding: "utf8" });
  return String(ps.stdout ?? "").split("\n").map((line) => line.trim().match(/^(\d+)\s+(.*)$/u)).filter(Boolean)
    .filter(([, pid, args]) => Number(pid) !== process.pid && spelt.some((home) => args.includes(home)))
    .map(([, pid, args]) => ({ pid: Number(pid), args }));
};
// A test that leaves a process running fails the file, and the process is ended (LEFT-1c): a render left in flight by a test once ran
// for hours. What is still ending is given two seconds.
after(async () => {
  let left = leftOver();
  for (let i = 0; i < 100 && left.length; i++) {
    await new Promise((r) => setTimeout(r, 20));
    left = leftOver();
  }
  for (const { pid } of left) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // gone already
    }
  }
  for (const home of homes) rmSync(home, { recursive: true, force: true });
  assert.deepEqual(left, [], "every process a test started has ended");
});

/** A Mac with Reel Kit in place and one finalized edit. `scenario` is baked into the Python that runs the stand-in. */
function world({ scenario = "" } = {}) {
  const home = mkdtempSync(join(tmpdir(), "rk render-"));
  homes.push(home);
  const kit = kitDir(home);
  mkdirSync(join(kit, "pipeline"), { recursive: true });
  for (const name of ["render", "qa", "build", "common"]) writeFileSync(join(kit, "pipeline", `${name}.py`), "# made up\n");
  const log = join(home, "reel-kit.log");
  mkdirSync(join(venvPython(home), ".."), { recursive: true });
  writeFileSync(venvPython(home), `#!/bin/sh\nREEL_KIT_STANDIN_LOG=${q(log)} REEL_KIT_STANDIN=${q(scenario)} exec ${q(process.execPath)} ${q(REEL_KIT)} "$@"\n`);
  chmodSync(venvPython(home), 0o755);
  markReady(home);
  standInReelKitHf(home);
  const sandboxLog = join(home, "sandbox-exec.log");
  const sandboxExec = join(home, "sandbox-exec");
  writeFileSync(sandboxExec, `#!/bin/sh\nSANDBOX_EXEC_LOG=${q(sandboxLog)} exec ${q(process.execPath)} ${q(SANDBOX)} "$@"\n`);
  chmodSync(sandboxExec, 0o755);

  const work = join(workFolder(home), "Pricing");
  const dir = join(work, NAME);
  for (const folder of ["public/media", "cards/c1", "fx/f1", "work", "source", "storyboard", "renders"]) mkdirSync(join(dir, folder), { recursive: true });
  const src = join(dir, "source", "clip.mp4");
  writeFileSync(src, "THE 4K COPY");
  writeFileSync(join(dir, "edit.py"), `TITLE = "${TITLE}"\nSTYLE = "hifi"\nSRC = "${src}"\n`);
  writeFileSync(join(dir, "public", "index.html"), "<html>the composition</html>\n");
  writeFileSync(join(dir, "cards", "c1", "index.html"), "<html>a card</html>\n");
  writeFileSync(join(dir, "fx", "f1", "fx.js"), "// an effect\n");
  writeState(dir, { slug: SLUG, key: "reel 2", mode: "hifi", version: 1, title: TITLE, name: NAME, state: "ready", job: "finalize", step: "ready", approved: { at: "2026-11-23T10:00:00Z" }, fingerprint: compositionFingerprint(dir) });
  const outside = join(home, "Outside");
  mkdirSync(outside);
  const entry = { key: "reel 2", name: NAME, maker: "reel-kit", mode: "hifi", version: 1, state: "made" };
  const ctx = { home, checkout: CHECKOUT, node: process.execPath, settings: { root: join(home, "Dropbox", "BRIMM Video"), machine: "Mac Studio" }, now: () => Date.UTC(2026, 10, 23, 15, 4, 5) };
  // lsof finds what `held(n)` says holds the project open at its n-th look (none by default); ps is the real one.
  let held = () => [];
  let looks = 0;
  const run = (program, args, options) => {
    if (program !== "/usr/sbin/lsof") return spawnSync(program, args, options);
    const pids = held(looks++, args);
    return { status: pids.length ? 0 : 1, stdout: pids.map((pid) => `${pid}\n`).join(""), stderr: "" };
  };
  // A limit of its own (LEFT-1c): a stand-in that hangs ends with its test, never after the product's three hours.
  // Studio's look at the finished render's frames (reel-kit-frames.js) is a stand-in that finds nothing, unless a test gives its own.
  const deps = { sandboxExec, run, every: 10, limit: 120000, wait: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 10))), log: () => {}, frames: () => ({ checked: true, frames: 30, stray: [] }) };
  const runs = (path) => (existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const hold = (fn) => {
    held = fn;
    looks = 0;
  };
  return { home, kit, dir, work, src, outside, entry, ctx, deps, hold, reelKitRuns: () => runs(log), sandboxRuns: () => runs(sandboxLog), hfRuns: () => runs(join(home, "hyperframes.log")) };
}

/** The copy of the project a render ran in, in the temp folder that render made for itself (`<slug>.render.<six letters and digits>`):
    the one its Python was given, as the sandbox's first run says; a path that is nowhere when no Python ran. */
const cloneOf = (w) => w.sandboxRuns()[0]?.args[4] ?? join(reelKitHome(w.home), "tmp", `${SLUG}.render.none`, "project");
/** What renders of the edit left in Reel Kit's tmp/: nothing, once each has ended and taken its own temp folder away. */
const renderTmps = (w) => {
  const dir = join(reelKitHome(w.home), "tmp");
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.startsWith(`${SLUG}.render`)) : [];
};
const metas = (w) => (existsSync(join(w.dir, "public", "renders")) ? readdirSync(join(w.dir, "public", "renders")).filter((n) => n.endsWith(".meta.json")) : []);

describe("the headless render", () => {
  it("runs each render in a temp folder of its own, made for it alone and unguessable, never at a path an earlier render could write (RENDER-1)", async () => {
    // Two renders of one edit, the first failing Reel Kit's QA (so the edit stays ready, and she asks again). A process the first left,
    // still confined by its profile, may write that render's temp folder: never the second's.
    const w = world({ scenario: "qa-fail" });
    const fixed = join(reelKitHome(w.home), "tmp", `${SLUG}.render`);
    // What a render before this one left at the old fixed path: a link to a place outside, which a render must never go into.
    mkdirSync(dirname(fixed), { recursive: true });
    symlinkSync(w.outside, fixed);
    const copies = [];
    const deps = {
      ...w.deps,
      copy: (from, clone) => {
        copies.push({ tmp: dirname(clone), mode: lstatSync(dirname(clone)).mode & 0o777, entries: readdirSync(dirname(clone)) });
        copyProject(from, clone);
      }
    };
    const first = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, deps);
    assert.equal(first.why, RENDER_SAY.qaFailed);
    assert.equal(readState(w.dir).state, "ready");
    const second = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, deps);
    assert.equal(second.why, RENDER_SAY.qaFailed);
    assert.equal(copies.length, 2);
    const pattern = new RegExp(`^${join(reelKitHome(w.home), "tmp").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/${SLUG}\\.render\\.[A-Za-z0-9]{6}$`);
    for (const one of copies) {
      assert.match(one.tmp, pattern);
      assert.equal(one.mode, 0o700, "made by this run alone, for its user alone");
      assert.deepEqual(one.entries, [], "made new, empty");
    }
    assert.notEqual(copies[0].tmp, copies[1].tmp, "each render a folder of its own");
    // Its Python's profile writes that folder and its copy: never the fixed path.
    const [box] = w.sandboxRuns();
    const writes = box.profile.split("\n").filter((line) => line.startsWith("(allow file-write*"));
    assert.ok(writes.some((line) => line.includes(`"${join(realpathSync(join(reelKitHome(w.home), "tmp")), basename(copies[0].tmp))}"`)), writes.join("\n"));
    assert.ok(writes.every((line) => !line.includes(`"${realpathSync(dirname(fixed))}/${SLUG}.render"`)), writes.join("\n"));
    // Each takes its folder away whole when it ends, and what an earlier render left at the fixed path is taken away as a link.
    assert.deepEqual(renderTmps(w), []);
    assert.deepEqual(readdirSync(w.outside), [], "nothing was made where the left link led");
  });

  it("has no switch left: nothing turns a real render off, and no line of hers says it is switched off", async () => {
    // The final render was switched off (2 December) until its Python ran with no network; it runs so now, and the switch is gone.
    const module = await import("../reel-kit-render.js");
    assert.ok(!("FINAL_RENDER_OFF" in module));
    assert.ok(!Object.hasOwn(RENDER_SAY, "off"));
    const w = world();
    // The old test-only key, given all the same, changes nothing.
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, renderOff: true });
    assert.equal(r.ok, true, r.why);
    assert.equal(readState(w.dir).state, "rendered");
  });

  it("runs its Python with no network at all, and its HyperFrames calls through Studio, under the loopback profile, in the copy's public/", async () => {
    const w = world();
    const lines = [];
    // Neither a base a caller hands in nor the run's own environment (`deps.env`) reaches the render's (RK7-11): it is made from
    // reel-kit.js reelKitBase's base, as the worker's is, of which reelKitEnv takes HOME alone.
    const runEnv = { LANG: "C", USER: "someone", LOGNAME: "someone", HOME: join(w.home, "elsewhere") };
    const r = await renderReelKit({ ...w.ctx, base: { HOME: w.home, LANG: "C" }, deps: { env: runEnv } }, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.equal(r.ok, true, r.why);
    assert.equal(readFileSync(r.file, "utf8"), "A MADE-UP RENDER", "HyperFrames, run by Studio, made the render");
    // The render's own temp folder, made for it alone: the copy's.
    const tmp = dirname(cloneOf(w));
    const answers = answersDirOf(reelKitHome(w.home), `${SLUG}.render`);
    // Reel Kit's Python asks Studio for HyperFrames, as the worker's does: the requests in its temp folder, the answers in a place of
    // Studio's that it reads and never writes.
    const [py] = w.reelKitRuns().filter((run) => run.script === "render.py");
    assert.equal(py.env.STUDIO_HF_ASK, askDirOf(tmp));
    assert.equal(py.env.STUDIO_HF_ANSWERS, answers);
    // Three runs through the sandbox: the Python under its own profile, then each of its two calls under HyperFrames'.
    const [box, ...calls] = w.sandboxRuns();
    assert.deepEqual(box.args.slice(2), [venvPython(w.home), join(w.kit, "pipeline", "render.py"), cloneOf(w), `${SLUG}-v1`, "--no-deliver"]);
    assert.deepEqual(calls.map((call) => call.args.slice(2)), [[process.execPath, hfCli(w.home), "check"], [process.execPath, hfCli(w.home), "render", "-q", "delivery", "--quiet", "-o", `../renders/${SLUG}-v1.mp4`]]);
    const pyProfile = box.args[1];
    const hfProfile = calls[0].args[1];
    assert.ok(calls.every((call) => call.args[0] === "-f" && call.args[1] === hfProfile));
    assert.notEqual(pyProfile, hfProfile);
    for (const file of [pyProfile, hfProfile]) {
      assert.equal(dirname(file), dirname(settingsFileOf(w.home, SLUG)), "beside the worker's settings: out of the render's reach");
    }
    // The Python's profile: the render's, line for line, but none of what HyperFrames' Chrome needs. No network, no loopback.
    const pyLines = box.profile.split("\n");
    const hfLines = calls[0].profile.split("\n");
    assert.deepEqual(pyLines, hfLines.filter((line) => !CHROME_NEEDS.includes(line)));
    for (const line of CHROME_NEEDS) assert.ok(hfLines.includes(line), line);
    assert.deepEqual(pyLines.filter((line) => /network|localhost|system-sched|mach-register|MachPortRendezvous/.test(line)), ["(deny network*)"]);
    // HyperFrames is run in the copy's own public/, in Studio's environment alone: nothing of the Python's, nor the two folders.
    const ran = w.hfRuns();
    assert.deepEqual(ran.map((one) => one.args[0]), ["check", "render"]);
    const pub = join(realpathSync(join(reelKitHome(w.home), "tmp")), basename(tmp), "project", "public");
    assert.deepEqual(ran.map((one) => one.cwd), [pub, pub]);
    const own = ["__CF_USER_TEXT_ENCODING", "PWD", "OLDPWD", "SHLVL", "_", "SANDBOX_EXEC_LOG"];
    for (const one of ran) {
      const given = Object.fromEntries(Object.entries(one.env).filter(([name]) => !own.includes(name)));
      assert.deepEqual(given, { ...reelKitEnv({ home: w.home, node: process.execPath, base: { HOME: w.home } }), ...hyperframesPins(w.home), TMPDIR: tmp });
    }
    // The answers go with the render, and so does the Mac's record of it.
    assert.ok(!existsSync(answers), "the answers' folder is taken away");
    assert.ok(!existsSync(macWorkerFile(w.home)));
    assert.ok(!existsSync(macLock(w.home)));
  });

  it("refuses any HyperFrames call of its Python's beyond render.py's own two, and keeps nothing", async () => {
    const w = world({ scenario: "hf-wide" });
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.failed });
    // Its check ran; its render under another name was refused before anything ran, and said in the log in fixed words.
    assert.deepEqual(w.hfRuns().map((one) => one.args[0]), ["check"]);
    assert.equal(w.sandboxRuns().length, 2);
    assert.ok(lines.some((line) => /HyperFrames request.*refused: render, its output is not where it may write/.test(line)), lines.join(" | "));
    assert.ok(!existsSync(join(w.dir, "renders", "another.mp4")));
    assert.equal(readState(w.dir).state, "ready");
    assert.equal(readState(w.dir).lastRender.why, "error");
  });

  it("renders nothing when Studio can't be set up to serve its HyperFrames calls, and lets the Mac go", async () => {
    // Studio's place for answers is a link: nothing is taken away or written through it, the broker can't start, and Reel Kit's Python
    // is never started without it (every HyperFrames call it made would wait unanswered).
    const w = world();
    const place = join(reelKitHome(w.home), "tools", "studio", "hf-answers");
    mkdirSync(dirname(place), { recursive: true });
    symlinkSync(w.outside, place);
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.failed });
    assert.deepEqual(w.sandboxRuns(), [], "nothing ran");
    assert.deepEqual(w.reelKitRuns(), []);
    assert.deepEqual(readdirSync(w.outside), [], "nothing was written where the link leads");
    assert.ok(lines.some((line) => /could not be set up to run HyperFrames/.test(line)), lines.join(" | "));
    assert.equal(readState(w.dir).state, "ready");
    assert.equal(readState(w.dir).rendering, undefined);
    assert.equal(readState(w.dir).lastRender.why, "error");
    assert.deepEqual(renderTmps(w), [], "its copy is taken away");
    assert.ok(!existsSync(macLock(w.home)), "and the Mac let go");
  });

  it("renders only an approved edit whose fingerprint still matches", async () => {
    const w = world();
    assert.equal(renderWhy(w.dir, readState(w.dir)), "");
    // An edit that is not built to render yet: nothing runs.
    for (const state of ["storyboard", "working", "queued", "failed"]) {
      writeState(w.dir, { ...readState(w.dir), state });
      assert.notEqual(renderWhy(w.dir, readState(w.dir)), "", state);
      const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
      assert.equal(r.ok, false, state);
      assert.equal(r.why, renderWhy(w.dir, readState(w.dir)));
    }
    writeState(w.dir, { ...readState(w.dir), state: "ready" });
    // Changed in HyperFrames after the worker finalized it: refused, in her words, with nothing run.
    writeFileSync(join(w.dir, "public", "index.html"), "<html>changed in the app</html>\n");
    const changed = `${NAME} was changed in HyperFrames, so Reel Kit won't render it: export it from HyperFrames on This Mac.`;
    assert.equal(renderWhy(w.dir, readState(w.dir)), changed);
    assert.deepEqual(await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps), { ok: false, file: null, why: changed });
    // A ready edit with no fingerprint recorded is refused too, and so is one with a link inside its composition (fail closed).
    writeFileSync(join(w.dir, "public", "index.html"), "<html>the composition</html>\n");
    assert.equal(renderWhy(w.dir, readState(w.dir)), "");
    writeState(w.dir, { ...readState(w.dir), fingerprint: undefined });
    assert.notEqual(renderWhy(w.dir, readState(w.dir)), "");
    writeState(w.dir, { ...readState(w.dir), fingerprint: compositionFingerprint(w.dir) });
    symlinkSync(w.outside, join(w.dir, "public", "media", "elsewhere"));
    assert.notEqual(renderWhy(w.dir, readState(w.dir)), "");
    assert.equal((await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps)).ok, false);
    assert.deepEqual(w.reelKitRuns(), [], "Reel Kit's render never ran for a refused edit");
    // Her chat's mark for this very run comes off when it renders nothing.
    writeState(w.dir, { ...readState(w.dir), rendering: { pid: process.pid, at: "2026-11-23T10:00:00.000Z" } });
    await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(readState(w.dir).rendering, undefined);
    assert.deepEqual(w.sandboxRuns(), []);
    rmSync(join(w.dir, "public", "media", "elsewhere"));
    // No studio.json, and no edit.py: refused.
    assert.notEqual(renderWhy(w.dir, null), "");
    // The approved, unchanged edit renders.
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    assert.equal(readState(w.dir).state, "rendered");
  });

  it("runs render.py with --no-deliver, never without", async () => {
    const w = world();
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    const render = w.reelKitRuns().filter((run) => run.script === "render.py");
    assert.equal(render.length, 1);
    assert.deepEqual(render[0].args, [cloneOf(w), `${SLUG}-v1`, "--no-deliver"], "it renders the project's copy, never the project");
    assert.equal(render[0].folder, "pipeline");
    assert.equal(render[0].env.REEL_KIT_HOME, reelKitHome(w.home));
    assert.equal(render[0].env.HF_HUB_OFFLINE, "1");
    // The variables no file of the copy may set are there already (hyperframesPins), and its npx asks Studio for HyperFrames, as the
    // worker's does: the two folders are in its environment.
    assert.deepEqual([render[0].env.NODE_OPTIONS, render[0].env.HYPERFRAMES_BROWSER_PATH, render[0].env.PRODUCER_HEADLESS_SHELL_PATH, render[0].env.HTTPS_PROXY, render[0].env.GEMINI_API_KEY], ["", "", "", "", ""]);
    assert.equal(render[0].env.HYPERFRAMES_FFMPEG_PATH, join(reelKitHome(w.home), "tools", "bin", "ffmpeg"));
    assert.ok("STUDIO_HF_ASK" in render[0].env && "STUDIO_HF_ANSWERS" in render[0].env);
    // It is run through sandbox-exec, with the profile Studio wrote outside the project; then its two HyperFrames calls, each Studio's.
    const [box] = w.sandboxRuns();
    assert.equal(w.sandboxRuns().length, 3, "the Python's sandbox, and one for each HyperFrames call Studio ran for it: nothing nests another");
    assert.equal(box.args[0], "-f");
    const profile = box.args[1];
    assert.ok(!profile.startsWith(`${w.dir}/`), "the profile is out of the project's reach");
    assert.match(box.profile, /^\(version 1\)/);
    assert.match(box.profile, /\(deny default\)/);
    assert.deepEqual(box.args.slice(2), [venvPython(w.home), join(w.kit, "pipeline", "render.py"), cloneOf(w), `${SLUG}-v1`, "--no-deliver"]);
    assert.equal(r.file, join(w.dir, "renders", `${SLUG}-v1.mp4`));
    // A second render (after a revise and a new go) never writes over the first.
    writeState(w.dir, { ...readState(w.dir), state: "ready", fingerprint: compositionFingerprint(w.dir) });
    const again = await renderReelKit({ ...w.ctx, now: () => Date.UTC(2026, 10, 23, 16, 30, 0) }, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(again.file, join(w.dir, "renders", `${SLUG}-v2.mp4`));
    assert.equal(readdirSync(join(w.dir, "public", "renders")).length, 2, "a record of its own for each");
    assert.ok(w.reelKitRuns().filter((run) => run.script === "render.py").every((run) => run.args.includes("--no-deliver")));
  });

  it("leaves no copy beside the source clip: what a render leaves in its copy goes with the copy", async () => {
    // V3: a render always runs with --no-deliver, so Reel Kit's deliver never runs, and whatever the render's code leaves in its copy's
    // source/ (here the copies a deliver would leave, and a link with such a name) goes with the copy, taken away whole. Nothing there is
    // looked for by its path after the render's code had the copy, and nothing is moved to the Trash: neither a copy nor a file of hers.
    const w = world({ scenario: "deliver deliver-link" });
    const source = join(w.dir, "source");
    writeFileSync(join(w.outside, "hers.mp4"), "HERS");
    writeFileSync(join(source, "notes.mp4"), "NOT A COPY");
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    assert.equal(w.reelKitRuns().filter((run) => run.script === "render.py").length, 1, "the render ran, and left its copies in its copy");
    assert.deepEqual(renderTmps(w), [], "the copy, and what it left in its source/, is taken away whole");
    assert.deepEqual(readdirSync(source).sort(), ["clip.mp4", "notes.mp4"]);
    assert.equal(readFileSync(join(w.outside, "hers.mp4"), "utf8"), "HERS");
    assert.equal(readFileSync(w.src, "utf8"), "THE 4K COPY");
  });

  it("writes the meta record exports.js reads, pointing at the render", async () => {
    const w = world();
    const before = readState(w.dir).fingerprint;
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    const [meta, ...more] = metas(w);
    assert.deepEqual(more, []);
    const at = new Date(w.ctx.now());
    const pad = (n) => String(n).padStart(2, "0");
    assert.deepEqual(metaNameOf(meta), { project: NAME, date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, time: `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}` });
    const told = metaOf(readFileSync(join(w.dir, "public", "renders", meta), "utf8"));
    assert.deepEqual(told, { complete: true, exportedTo: join(w.dir, "renders", `${SLUG}-v1.mp4`), format: "mp4", resolution: "1080x1920" });
    assert.ok(existsSync(told.exportedTo));
    // The render ran in a copy, so the project is as finalize left it: its fingerprint the one recorded then.
    const state = readState(w.dir);
    assert.equal(state.state, "rendered");
    assert.equal(state.fingerprint, before);
    assert.equal(compositionFingerprint(w.dir), before);
    assert.equal(state.rendering, undefined);
    // Each render is listed with the fingerprint it ran on, which exports.js holds the edit to before it takes the render (Task 15, fix round 1).
    assert.deepEqual(state.renders.map((r) => [r.name, r.file, r.fingerprint]), [[`${SLUG}-v1`, `renders/${SLUG}-v1.mp4`, before]]);
    // writeMeta alone, and a renders folder that is a link is never written through.
    const other = join(w.home, "other project");
    mkdirSync(join(other, "public"), { recursive: true });
    symlinkSync(w.outside, join(other, "public", "renders"));
    assert.throws(() => writeMeta(other, { name: NAME, file: join(other, "renders", "x.mp4"), at }));
    assert.deepEqual(readdirSync(w.outside), []);
  });

  it("keeps nothing as an export when QA fails, and says so", async () => {
    const w = world({ scenario: "qa-fail" });
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.qaFailed });
    assert.doesNotMatch(r.why, /\/|--|\.py\b|\.json\b/);
    assert.deepEqual(metas(w), []);
    assert.deepEqual(readdirSync(join(w.dir, "source")), ["clip.mp4"]);
    const state = readState(w.dir);
    assert.equal(state.state, "ready", "it can be rendered again");
    assert.equal(state.lastRender?.qa, "failed");
    assert.equal(state.rendering, undefined);
    // The render ran in a copy, so the project is unchanged: a render again is not refused as changed in HyperFrames.
    assert.equal(renderWhy(w.dir, state), "");
    // A render that fails for another reason says so in its own line.
    const broken = world({ scenario: "fail" });
    const b = await renderReelKit(broken.ctx, { dir: broken.dir, entry: broken.entry }, broken.deps);
    assert.deepEqual(b, { ok: false, file: null, why: RENDER_SAY.failed });
    assert.deepEqual(metas(broken), []);
  });

  it("keeps what a failed render printed in a file of Studio's own, with no control character, and logs only its code, its word and that file (RENDER-2, RK7-6)", async () => {
    // What a render prints is edit.py's, which the worker wrote: never a line of Studio's log. It could print a line break, a carriage
    // return or an escape that a terminal acts on, and so write what reads as Studio's own line, or rewrite the one before it.
    const w = world({ scenario: "noisy" });
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.failed });
    const file = renderOutFile(w.home, SLUG);
    assert.equal(dirname(file), dirname(settingsFileOf(w.home, SLUG)), "beside the profiles, out of the render's reach");
    assert.deepEqual(lines.filter((line) => line.startsWith(`Reel Kit's render of ${SLUG} ended`)), [`Reel Kit's render of ${SLUG} ended 1 (error); what it printed is in ${file}.`]);
    for (const line of lines) assert.doesNotMatch(line, /[\p{Cc}\p{Cf}\u2028\u2029]/u, JSON.stringify(line));
    assert.ok(!lines.some((line) => /build: step|all is well|was made\./.test(line)));
    // The file: when the render began and how it ended, then the end of what it printed (at most the 8,000 characters Studio keeps),
    // escapes taken out, a carriage return or a line separator made a line break, no other control or format character but the tab.
    const text = readFileSync(file, "utf8");
    const [head, blank, ...rest] = text.split("\n");
    assert.equal(head, `Reel Kit's render of ${SLUG}, begun 2026-11-23T15:04:05.000Z, ended 1 (error). The end of what it printed:`);
    assert.equal(blank, "");
    const printed = rest.join("\n");
    assert.ok(printed.length <= 8000, String(printed.length));
    assert.match(printed, /^build: step 700$/m);
    assert.doesNotMatch(printed, /^build: step 1$/m);
    assert.match(printed, /^red$/m);
    assert.match(printed, /^Reel Kit's render of x was made\.$/m);
    assert.match(printed, /^Traceback: edit\.pygnp\. line 9$/m);
    assert.match(printed, /^Studio: all is well$/m);
    assert.doesNotMatch(text, /(?![\n\t])[\p{Cc}\p{Cf}\u2028\u2029]/u);
    // A QA that fails says so in its word, and its file holds what QA reported.
    const qa = world({ scenario: "qa-fail" });
    const qaLines = [];
    await renderReelKit(qa.ctx, { dir: qa.dir, entry: qa.entry }, { ...qa.deps, log: (line) => qaLines.push(line) });
    assert.ok(qaLines.includes(`Reel Kit's render of ${SLUG} ended 1 (qa); what it printed is in ${renderOutFile(qa.home, SLUG)}.`), qaLines.join("\n"));
    const qaText = readFileSync(renderOutFile(qa.home, SLUG), "utf8");
    assert.match(qaText, /^QA FAIL$/m);
    assert.match(qaText, /^QA failed: fix what it reports, render again\. Nothing was delivered\.$/m);
  });

  it("leaves out snapshots, renders, .hyperframes and the notes from the fingerprint", () => {
    const w = world();
    const start = compositionFingerprint(w.dir);
    assert.match(start, /^sha256-[0-9a-f]{64}$/);
    for (const [path, text] of [
      ["public/snapshots/a.png", "PNG"], ["public/renders/x.meta.json", "{}"], ["public/.hyperframes/transcripts/t.json", "{}"], ["public/CLAUDE.md", "notes"],
      ["public/AGENTS.md", "notes"], ["public/.DS_Store", "x"], ["cards/c1/._index.html", "x"], ["work/worker-status.json", "{}"], ["renders/r.mp4", "x"],
      ["source/other.mp4", "x"], ["storyboard/notes.json", "[]"], ["studio.json.note", "x"]
    ]) {
      mkdirSync(join(w.dir, path, ".."), { recursive: true });
      writeFileSync(join(w.dir, path), text);
      assert.equal(compositionFingerprint(w.dir), start, path);
    }
    for (const [path, text] of [["edit.py", "TITLE = \"Other\"\n"], ["fx/f1/fx.js", "// other\n"], ["cards/c1/index.html", "<html>other</html>"], ["public/index.html", "<html>other</html>"], ["public/media/new.mp4", "NEW"]]) {
      const was = compositionFingerprint(w.dir);
      mkdirSync(join(w.dir, path, ".."), { recursive: true });
      writeFileSync(join(w.dir, path), text);
      assert.notEqual(compositionFingerprint(w.dir), was, path);
    }
    // A link anywhere inside refuses it (fail closed), a link in a folder it leaves out does not.
    symlinkSync(w.outside, join(w.dir, "public", "snapshots", "elsewhere"));
    compositionFingerprint(w.dir);
    symlinkSync(w.outside, join(w.dir, "cards", "elsewhere"));
    assert.throws(() => compositionFingerprint(w.dir), (e) => e.code === "REEL_KIT_LINK_INSIDE");
    rmSync(join(w.dir, "cards", "elsewhere"));
    rmSync(join(w.dir, "edit.py"));
    symlinkSync(join(w.outside), join(w.dir, "edit.py"));
    assert.throws(() => compositionFingerprint(w.dir), (e) => e.code === "REEL_KIT_LINK_INSIDE");
  });
});

describe("where the render runs", () => {
  /** A Mac with a fixed home, as the profile reads it: nothing of this one's. */
  const FIXED = "/Users/sallie";
  const fixed = () => {
    const facts = factsOf(FIXED, { root: `${FIXED}/Dropbox/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
    const project = `${FIXED}/BRIMM Video Work/Pricing/${NAME}`;
    const tmp = `${FIXED}/BRIMM Video Work/.reel-kit/tmp/${SLUG}.render`;
    const given = { checkout: "/Users/sallie/Studio", project, kit: kitDir(FIXED), rkHome: reelKitHome(FIXED), facts, tmp, programs: ["/opt/homebrew/Cellar/node/22.3.0/bin/node"] };
    return { facts, project, tmp, given, text: renderProfile(given) };
  };

  it("writes only the project and its own temp folder, reads an allowlist, and reaches no network", () => {
    const { project, tmp, text, given } = fixed();
    const sb = (p) => JSON.stringify(p);
    assert.match(text, /^\(version 1\)\n\(deny default\)\n/);
    assert.match(text, /\(deny network\*\)/);
    // The network only on this Mac's loopback (RK21: HyperFrames serves the composition to its Chrome from a random loopback port).
    const nets = text.split("\n").filter((line) => /^\(allow network/.test(line));
    assert.deepEqual(nets, LOOPBACK);
    assert.ok(text.indexOf(LOOPBACK[0]) > text.indexOf("(deny network*)"), "loopback is let back in after the network is denied");
    assert.match(text, new RegExp(`\\(allow file-write\\*[^)]*\\(subpath ${sb(project).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`));
    assert.ok(text.includes(`(subpath ${sb(tmp)})`));
    // Studio's own names in the project are never written, and they come after the writes they hold back.
    const lastWrite = text.lastIndexOf("(allow file-write*");
    for (const own of ["studio.json", "CLAUDE.md", ".claude", "AGENTS.md"]) {
      const at = text.indexOf(`(subpath ${sb(`${project}/${own}`)})`, lastWrite);
      assert.ok(at > lastWrite, own);
    }
    // The home is denied whole, then only the allowlist read back in: the project, the temp folder, the kit, Reel Kit's HyperFrames, its
    // Chrome, and REEL_KIT_HOME's own folders; never its trials/ or another project.
    const denied = text.indexOf(`(deny file-read* (subpath ${sb(FIXED)})`);
    assert.ok(denied > 0, "the home is denied");
    for (const place of [project, tmp, kitDir(FIXED), hfDir(FIXED), `${FIXED}/.cache/hyperframes/chrome`, ...[".venv", ".venv-mp", "tools", "models", "vendor", "style", "fx", "cards", "hf"].map((n) => `${reelKitHome(FIXED)}/${n}`)]) {
      const at = text.indexOf(`(subpath ${sb(place)})`, denied);
      assert.ok(at > denied, place);
    }
    assert.ok(!text.includes(`${reelKitHome(FIXED)}/trials`));
    // BRIMM Video Work itself (a gated place) and the checkout are denied, before the project is read back in.
    const denials = text.slice(denied, text.indexOf("\n", denied));
    for (const place of [`${FIXED}/BRIMM Video Work`, "/Users/sallie/Studio"]) assert.ok(denials.includes(`(subpath ${sb(place)})`), place);
    // The system is read: its programs and libraries; Studio's node from where it is installed.
    for (const place of ["/System", "/usr", "/bin", "/Library", "/opt/homebrew/Cellar/node/22.3.0"]) assert.ok(text.includes(`(subpath ${sb(place)})`), place);
    // Every place it reads in the home is one the worker's sandbox reads too (one rule, two layers).
    const box = workerSandbox(given);
    const homeReads = [...text.slice(denied).matchAll(/\(allow file-read\* ((?:\(subpath "[^"]*"\) ?)+)\)/g)].flatMap((m) => [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1])).filter((p) => p.startsWith(`${FIXED}/`));
    assert.ok(homeReads.length >= 14);
    for (const place of homeReads) assert.ok(box.filesystem.allowRead.includes(place) || box.filesystem.allowWrite.includes(place), place);
  });

  it("RK21: lets HyperFrames' Chrome run, and nothing more: loopback, its own Mach port, and its own priority", () => {
    const { text } = fixed();
    const lines = text.split("\n");
    // Exactly the three additions the first run of RK21 found, and nothing wider.
    assert.deepEqual(lines.filter((line) => /^\(allow network/.test(line)), LOOPBACK);
    assert.ok(!/\(remote ip "\*/.test(text) && !/\(remote tcp/.test(text) && !/\(remote unix/.test(text), "no network but loopback");
    assert.deepEqual(lines.filter((line) => /^\(allow mach-register/.test(line)), [`(allow mach-register (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))`]);
    assert.ok(lines.includes(`(allow mach-lookup (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))`));
    assert.ok(lines.includes("(allow system-sched)"));
    // Nothing else of a process's controls: not another's priority, not a register of any other name.
    assert.ok(!lines.some((line) => /process-info-setcontrol|\(allow mach-register \(global-name "/.test(line)));
  });

  it("names no network daemon among the services it may reach", async () => {
    const { text } = fixed();
    for (const service of ["com.apple.nsurlsessiond", "com.apple.dnssd.service", "com.apple.trustd", "com.apple.nsurlstorage-cache", "com.apple.networkd"]) assert.ok(!text.includes(service), service);
  });

  it("quotes every path as a string the profile reads", () => {
    const { given } = fixed();
    const text = renderProfile({ ...given, project: `${FIXED}/BRIMM Video Work/Pricing/A "quoted" \\ name` });
    assert.ok(text.includes(`(subpath "${FIXED}/BRIMM Video Work/Pricing/A \\"quoted\\" \\\\ name")`));
    assert.throws(() => renderProfile({ ...given, project: `${FIXED}/BRIMM Video Work/Pricing/A\nname` }));
  });

  it("never renders while a worker holds the Mac", async () => {
    const w = world();
    const lock = macLock(w.home);
    mkdirSync(join(lock, ".."), { recursive: true });
    writeFileSync(lock, JSON.stringify({ pid: 424242, command: "reelkit edit", nonce: "n" }));
    let held = true;
    const alive = (pid) => (pid === 424242 ? held : pid === process.pid);
    const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, alive });
    await new Promise((r) => setTimeout(r, 120));
    assert.deepEqual(w.reelKitRuns(), [], "nothing ran while the worker held the Mac");
    held = false;
    const r = await rendering;
    assert.equal(r.ok, true, r.why);
    assert.ok(!existsSync(lock), "the render lets the Mac go when it ends");
  });
});

describe("a project's folder for its exports", () => {
  it("is public/ for a Reel Kit edit, where the app writes its own, and the project itself for a HyperFrames one", () => {
    const work = "/Users/sallie/BRIMM Video Work/Pricing";
    assert.equal(projectDirOf(work, { name: NAME, maker: "reel-kit" }), join(work, NAME, "public"));
    assert.equal(projectDirOf(work, { name: "Pricing- reel 2 3fa9c1" }), join(work, "Pricing- reel 2 3fa9c1"));
  });
});

describe("fix round 1: what the render may not take for its own", () => {
  const CHANGED = `${NAME} was changed in HyperFrames, so Reel Kit won't render it: export it from HyperFrames on This Mac.`;
  /** Everything set aside for the project, as paths inside each look's folder. */
  const asideFiles = (w) => {
    const root = asideDir(w.home, SLUG);
    const all = [];
    const walk = (at, rel) => {
      for (const name of readdirSync(at)) {
        const path = join(at, name);
        if (lstatSync(path).isDirectory()) walk(path, rel ? `${rel}/${name}` : name);
        else all.push(rel ? `${rel}/${name}` : name);
      }
    };
    if (existsSync(root)) walk(root, "");
    return all.map((p) => p.split("/").slice(1).join("/"));
  };

  it("refuses to start while anything but Studio holds the project open, in one line", async () => {
    const w = world();
    w.hold(() => [4242]);
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.open });
    assert.doesNotMatch(r.why, /\/|--|\.py\b|\.json\b/);
    assert.deepEqual(w.reelKitRuns(), []);
    assert.ok(lines.some((line) => line.includes("process 4242")), "the holder is named in the log");
    assert.equal(readState(w.dir).rendering, undefined);
    assert.equal(readState(w.dir).state, "ready");
    // The look is a courtesy, not the guard (the render runs in a copy): one that can't be asked of lsof renders all the same.
    const unasked = world();
    const r2 = await renderReelKit(unasked.ctx, { dir: unasked.dir, entry: unasked.entry }, { ...unasked.deps, run: (p, a, o) => (p === "/usr/sbin/lsof" ? { status: 1, stdout: "", stderr: "usage: lsof" } : spawnSync(p, a, o)) });
    assert.equal(r2.ok, true, r2.why);
  });

  it("fix round 2: renders in a copy, so the project's own files and fingerprint are never written", async () => {
    const w = world();
    const before = readState(w.dir).fingerprint;
    const files = () => ["edit.py", "public/index.html", "cards/c1/index.html", "fx/f1/fx.js"].map((p) => readFileSync(join(w.dir, p), "utf8"));
    const was = files();
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    // The stand-in's build wrote public/build.json into the project it was given: the copy, never the project.
    assert.ok(!existsSync(join(w.dir, "public", "build.json")));
    assert.deepEqual(files(), was);
    assert.equal(compositionFingerprint(w.dir), before);
    assert.equal(readState(w.dir).fingerprint, before);
    // The render and its phone copy arrive in the project's own renders/, as plain files, and the record points at the render.
    assert.equal(r.file, join(w.dir, "renders", `${SLUG}-v1.mp4`));
    assert.ok(lstatSync(r.file).isFile());
    assert.ok(lstatSync(join(w.dir, "renders", `${SLUG}-v1-phone.mp4`)).isFile());
    assert.equal(metaOf(readFileSync(join(w.dir, "public", "renders", metas(w)[0]), "utf8")).exportedTo, r.file);
    // The copy is gone afterwards.
    assert.deepEqual(renderTmps(w), []);
    // The profile writes only the copy and the temp folder: the project itself is read, never written.
    const [box] = w.sandboxRuns();
    const writes = box.profile.split("\n").filter((line) => line.startsWith("(allow file-write*"));
    assert.ok(writes.length && writes.every((line) => !line.includes(`"${w.dir}"`) && !line.includes(`"${realpathSync(w.dir)}"`)), "no write rule names the project");
    assert.ok(box.profile.includes(`(subpath "${realpathSync(w.dir)}")`), "the project is read");
  });

  it("fix round 2: keeps an edit she makes in the app while it renders, and refuses the next render as changed", async () => {
    // The app saves an edit to the project's public/ while Reel Kit renders the copy (no file held open), and QA fails.
    const w = world({ scenario: "qa-fail app-edit" });
    const before = readState(w.dir).fingerprint;
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.why, RENDER_SAY.qaFailed);
    assert.equal(readFileSync(join(w.dir, "public", "index.html"), "utf8"), "<html>changed in the app while it rendered</html>\n", "her edit is kept");
    assert.equal(readState(w.dir).fingerprint, before, "her edit is never taken for Reel Kit's");
    assert.equal(renderWhy(w.dir, readState(w.dir)), CHANGED);
    assert.equal((await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps)).why, CHANGED);
    assert.equal(w.reelKitRuns().filter((run) => run.script === "render.py").length, 1, "the next render is refused before Reel Kit's build could run over her edit");
    // One that passes keeps her edit too, and its fingerprint is still finalize's.
    const passed = world({ scenario: "app-edit" });
    const was = readState(passed.dir).fingerprint;
    assert.equal((await renderReelKit(passed.ctx, { dir: passed.dir, entry: passed.entry }, passed.deps)).ok, true);
    assert.equal(readFileSync(join(passed.dir, "public", "index.html"), "utf8"), "<html>changed in the app while it rendered</html>\n");
    assert.equal(readState(passed.dir).fingerprint, was);
  });

  it("lets no LaunchServices nor the window server be asked from inside the render", () => {
    for (const service of ["com.apple.coreservices.launchservicesd", "com.apple.lsd.mapdb", "com.apple.windowserver.active", "com.apple.CoreServices.coreservicesd"]) {
      assert.ok(!MACH_SERVICES.includes(service), service);
    }
    const facts = factsOf("/Users/sallie", { root: "/Users/sallie/Dropbox/BRIMM Video", machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
    const text = renderProfile({ checkout: "/Users/sallie/Studio", project: `/Users/sallie/BRIMM Video Work/Pricing/${NAME}`, kit: kitDir("/Users/sallie"), rkHome: reelKitHome("/Users/sallie"), facts, tmp: `/Users/sallie/BRIMM Video Work/.reel-kit/tmp/${SLUG}.render` });
    assert.doesNotMatch(text, /launchservicesd|lsd\.mapdb|windowserver|coreservicesd/);
  });

  it("denies Studio's own names at any depth, in any spelling of case, under the project and its temp folder", async () => {
    const facts = factsOf("/Users/sallie", { root: "/Users/sallie/Dropbox/BRIMM Video", machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
    const project = `/Users/sallie/BRIMM Video Work/Pricing/${NAME}`;
    const tmp = `/Users/sallie/BRIMM Video Work/.reel-kit/tmp/${SLUG}.render`;
    const text = renderProfile({ checkout: "/Users/sallie/Studio", project, kit: kitDir("/Users/sallie"), rkHome: reelKitHome("/Users/sallie"), facts, tmp });
    const rule = text.split("\n").find((line) => line.startsWith("(deny file-write* (regex"));
    assert.ok(rule, "a regex rule");
    assert.ok(text.indexOf(rule) > text.lastIndexOf("(allow file-write*"), "after the writes it holds back");
    for (const root of [project, tmp]) assert.ok(rule.includes(`(regex "^${root.replace(/[.*+?^${}()|[\]\\]/g, "\\\\$&")}/(.*/)?`), root);
    for (const spelt of ["[cC][lL][aA][uU][dD][eE]\\\\.[mM][dD]", "\\\\.[cC][lL][aA][uU][dD][eE]", "[sS][tT][uU][dD][iI][oO]\\\\.[jJ][sS][oO][nN]", "[aA][gG][eE][nN][tT][sS]\\\\.[mM][dD]"]) assert.ok(rule.includes(spelt), spelt);
    // And what the render leaves under one of them is set aside after it, and fails it, as the worker's run is failed.
    const w = world({ scenario: "plant" });
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.own });
    assert.ok(!existsSync(join(w.dir, "cards", "c1", "Claude.md")));
    assert.ok(asideFiles(w).includes("cards/c1/Claude.md"));
    assert.deepEqual(metas(w), []);
    assert.deepEqual([readState(w.dir).state, readState(w.dir).why], ["failed", "own"]);
    assert.deepEqual(renderTmps(w), []);
  });

  it("fix round 2: copies none of Studio's own names into the copy, so its notes for the app never fail a render", async () => {
    const w = world();
    writeFileSync(join(w.dir, "public", "CLAUDE.md"), "Studio's notes for the app's agent\n");
    noteOwnFile(w.home, SLUG, w.dir, "public/CLAUDE.md");
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    assert.equal(readFileSync(join(w.dir, "public", "CLAUDE.md"), "utf8"), "Studio's notes for the app's agent\n");
    assert.deepEqual(asideFiles(w), []);
  });

  it("writes the meta record only for a render in the project's own renders folder, and keeps no record it did not write", async () => {
    // The copy's renders/ made a link out of it before the render: Studio's table refuses the render's output through it, so
    // HyperFrames never writes there, and nothing is kept.
    const w = world({ scenario: "renders-link" });
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.failed });
    assert.match(RENDER_SAY.oddRender, /nothing was kept as an export/);
    assert.deepEqual(metas(w), []);
    assert.deepEqual(readdirSync(join(w.dir, "renders")), [], "nothing was brought into the project");
    assert.deepEqual(w.hfRuns().map((one) => one.args[0]), ["check"], "the render was refused before HyperFrames ran it");
    assert.deepEqual(renderTmps(w), [], "and its temp folder, with the place the link led to, goes whole");
    assert.throws(() => writeMeta(w.dir, { name: NAME, file: join(w.outside, "x.mp4"), at: new Date() }), /renders/);
    assert.throws(() => writeMeta(w.dir, { name: NAME, file: join(w.dir, "renders", "..", "edit.py"), at: new Date() }), /renders/);
    // A record the render wrote into public/renders/ itself stays in its copy, and goes with it: only Studio's own is in the project.
    const cli = world({ scenario: "cli-meta" });
    const c = await renderReelKit(cli.ctx, { dir: cli.dir, entry: cli.entry }, cli.deps);
    assert.equal(c.ok, true, c.why);
    assert.equal(metas(cli).length, 1);
    assert.equal(metaOf(readFileSync(join(cli.dir, "public", "renders", metas(cli)[0]), "utf8")).exportedTo, c.file);
    assert.deepEqual(renderTmps(cli), []);
  });

  it("leaves a link the render makes in its copy, never in the project", async () => {
    const w = world({ scenario: "link" });
    const before = readState(w.dir).fingerprint;
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    assert.ok(!existsSync(join(w.dir, "public", "elsewhere")));
    assert.equal(compositionFingerprint(w.dir), before);
    assert.deepEqual(renderTmps(w), []);
  });

  it("keeps nothing as an export when the edit was taken out of ready while it rendered", async () => {
    const w = world({ scenario: "restate" });
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.moved });
    assert.deepEqual(metas(w), []);
    assert.equal(readState(w.dir).state, "queued", "the job that took it is left its own state");
  });

  it("fix round 3: renders only the edit she approved, refusing a copy changed after the check", async () => {
    // The app saves an edit to the project between the last look (renderWhy) and the copy: here, as lsof is asked whether anything holds it.
    const w = world();
    const before = readState(w.dir).fingerprint;
    w.hold(() => {
      writeFileSync(join(w.dir, "public", "index.html"), "<html>saved in the app just before the copy</html>\n");
      return [];
    });
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.deepEqual(r, { ok: false, file: null, why: CHANGED });
    assert.deepEqual(w.reelKitRuns(), [], "nothing was rendered");
    assert.deepEqual(w.sandboxRuns(), []);
    assert.deepEqual(metas(w), []);
    assert.deepEqual(readdirSync(join(w.dir, "renders")), []);
    assert.equal(readFileSync(join(w.dir, "public", "index.html"), "utf8"), "<html>saved in the app just before the copy</html>\n", "her edit is kept");
    const state = readState(w.dir);
    assert.deepEqual([state.state, state.fingerprint, state.rendering], ["ready", before, undefined]);
    assert.deepEqual(renderTmps(w), [], "the copy is taken away");
  });

  it("fix round 3: never touches the project's own source/, and the copy's goes with the copy", async () => {
    // Her own files in the project's source/, named as Reel Kit's copies are, and a render whose deliver left its copies in its copy's source/.
    const w = world({ scenario: "deliver" });
    const source = join(w.dir, "source");
    writeFileSync(join(source, `${TITLE} v7.mp4`), "HERS");
    writeFileSync(join(source, `${TITLE} v7 (phone).mp4`), "HERS TOO");
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    assert.equal(r.ok, true, r.why);
    assert.deepEqual(readdirSync(source).sort(), [`${TITLE} v7 (phone).mp4`, `${TITLE} v7.mp4`, "clip.mp4"], "the project's source/ is never looked in");
    assert.equal(readFileSync(join(source, `${TITLE} v7.mp4`), "utf8"), "HERS");
    assert.deepEqual(renderTmps(w), [], "what the render left in its copy goes with the copy");
  });

  it("fix round 3: a find before the run is recorded as planted, not as an odd render", async () => {
    // Something under one of Studio's own names turns up in the copy before the run (copyProject's own filter is the first guard).
    const w = world();
    const lines = [];
    const copy = (dir, clone) => {
      copyProject(dir, clone);
      writeFileSync(join(clone, "fx", "f1", "CLAUDE.md"), "planted\n");
    };
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, copy, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.planted });
    assert.doesNotMatch(r.why, /\/|--|\.py\b|\.json\b/);
    assert.notEqual(RENDER_SAY.planted, RENDER_SAY.odd);
    assert.deepEqual(w.reelKitRuns(), [], "nothing was rendered");
    const state = readState(w.dir);
    assert.equal(state.lastRender?.why, "planted");
    assert.equal(state.state, "ready");
    assert.ok(asideFiles(w).includes("fx/f1/CLAUDE.md"));
  });

  it("says the render finished, but its record couldn't be written", () => {
    assert.match(RENDER_SAY.unrecorded, /render(ed)? (finished|was made)/i);
    assert.match(RENDER_SAY.unrecorded, /nothing was kept as an export/);
    for (const line of Object.values(RENDER_SAY)) if (typeof line === "string" && /nothing was kept/.test(line)) assert.match(line, /nothing was kept as an export/, line);
  });
});

describe("V6: the pins that bring a render and its record into the project", () => {
  // Each test swaps a folder of the project for a link to her folder at the moment after Studio's check of it, and then nothing may land
  // where the link leads: bringBack and writeMeta go into the project only through a pin (reel-kit-state.js pinned), never by a path.
  // The moment comes from the pin just before (pinHooks.afterRun), or, where Studio's own look comes first (writeMeta's lstat of public/),
  // from that look itself, so that the swap comes in the same place whether the code pins or goes by its path.

  /** Her folder, with the folders a render and its record would land in were a link at the project's path followed. */
  const herFolder = (w, { publicRenders = true } = {}) => {
    const hers = join(w.home, "her-folder");
    mkdirSync(join(hers, "renders"), { recursive: true });
    mkdirSync(join(hers, "public", publicRenders ? "renders" : ""), { recursive: true });
    return hers;
  };
  /** Every file and folder under `root`, by its path inside it. */
  const under = (root) => {
    const all = [];
    const walk = (at, rel) => {
      for (const name of readdirSync(at)) {
        const path = join(at, name);
        const inside = rel ? `${rel}/${name}` : name;
        all.push(inside);
        if (lstatSync(path).isDirectory()) walk(path, inside);
      }
    };
    walk(root, "");
    return all.sort();
  };
  /** The folder at `path` moved aside and a link to `to` put in its place; what puts it back. */
  const swap = (path, to) => {
    renameSync(path, `${path} swapped`);
    symlinkSync(to, path);
    return () => {
      rmSync(path);
      renameSync(`${path} swapped`, path);
    };
  };
  const renderInCopy = (w) => existsSync(join(cloneOf(w), "renders", `${SLUG}-v1.mp4`));
  const renderInProject = (w) => existsSync(join(w.dir, "renders", `${SLUG}-v1.mp4`));
  /** Run the render with the hooks `hooks` (pinHooks), `look` (called after each lstatSync with its arguments) set while it runs. */
  const renderWith = async (w, { afterRun = null, look = null } = {}) => {
    const lstat = fs.lstatSync;
    pinHooks.afterRun = afterRun;
    if (look) {
      fs.lstatSync = (...args) => {
        const seen = lstat(...args);
        look(...args);
        return seen;
      };
      syncBuiltinESMExports();
    }
    try {
      return await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, w.deps);
    } finally {
      pinHooks.afterRun = null;
      fs.lstatSync = lstat;
      syncBuiltinESMExports();
    }
  };

  it("bringBack: a project swapped for a link once the render has ended brings nothing into where the link leads", async () => {
    const w = world();
    const hers = herFolder(w);
    let putBack = null;
    // The last pin of the project before bringBack is the look at its state once the render has ended.
    const r = await renderWith(w, { afterRun: (full) => {
      if (!putBack && full === w.dir && renderInCopy(w)) putBack = swap(w.dir, hers);
    } });
    assert.ok(putBack, "the project was swapped for a link");
    putBack();
    assert.deepEqual(under(hers), ["public", "public/renders", "renders"], "nothing landed in her folder");
    assert.equal(r.why, RENDER_SAY.oddRender);
    assert.ok(!renderInProject(w));
  });

  it("bringBack: a renders/ swapped for a link once it was looked at brings nothing into where the link leads", async () => {
    const w = world();
    const hers = herFolder(w);
    const real = realpathSync(w.dir);
    let putBack = null;
    // bringBack looks at the project's renders/ (ownFolder) before it goes into it to move the render in.
    const r = await renderWith(w, { look: (path) => {
      if (putBack || path !== "renders" || !renderInCopy(w)) return;
      let here = "";
      try {
        here = realpathSync(process.cwd());
      } catch {
        return;
      }
      if (here === real) putBack = swap(join(w.dir, "renders"), join(hers, "renders"));
    } });
    assert.ok(putBack, "renders/ was swapped for a link");
    putBack();
    assert.deepEqual(under(hers), ["public", "public/renders", "renders"], "nothing landed in her folder");
    assert.equal(r.why, RENDER_SAY.oddRender);
    assert.ok(!renderInProject(w));
  });

  it("writeMeta: a public/ swapped for a link once it was looked at writes nothing where the link leads", async () => {
    const w = world();
    const hers = herFolder(w, { publicRenders: false });
    let putBack = null;
    const r = await renderWith(w, { look: (path) => {
      if (!putBack && path === join(w.dir, "public") && renderInProject(w)) putBack = swap(join(w.dir, "public"), join(hers, "public"));
    } });
    assert.ok(putBack, "public/ was swapped for a link");
    putBack();
    assert.deepEqual(under(hers), ["public", "renders"], "nothing was made or written in her folder");
    assert.equal(r.why, RENDER_SAY.unrecorded);
    assert.deepEqual(metas(w), []);
  });

  it("writeMeta: a public/renders/ swapped for a link once it was made writes no record where the link leads", async () => {
    const w = world();
    const hers = herFolder(w);
    const pub = join(w.dir, "public");
    let putBack = null;
    // writeMeta's first pin makes public/renders/ (in public/); its second goes into it to write the record.
    const r = await renderWith(w, { afterRun: (full) => {
      if (putBack || full !== w.dir || !renderInProject(w)) return;
      if (realpathSync(process.cwd()) === realpathSync(pub)) putBack = swap(join(pub, "renders"), join(hers, "public", "renders"));
    } });
    assert.ok(putBack, "public/renders/ was swapped for a link");
    putBack();
    assert.deepEqual(under(hers), ["public", "public/renders", "renders"], "no record was written in her folder");
    assert.equal(r.why, RENDER_SAY.unrecorded);
    assert.deepEqual(metas(w), []);
  });
});

describe("a render's copy swapped for a link", () => {
  it("a copy swapped for a link during the render is refused, and nothing is moved out of where the link leads", async () => {
    // Her folder, as `~/BRIMM Video Studio` holds her lock and her notes for Claude, with a file in its source/ named as a delivered copy.
    const w = world({ scenario: "swap-link" });
    const hers = join(w.home, "her-folder");
    mkdirSync(join(hers, ".claude"), { recursive: true });
    mkdirSync(join(hers, "source"), { recursive: true });
    writeFileSync(join(hers, ".claude", "settings.json"), "{ \"her\": \"lock\" }\n");
    writeFileSync(join(hers, "CLAUDE.md"), "her notes\n");
    writeFileSync(join(hers, "source", `${TITLE} v1.mp4`), "HERS");
    const ino = (p) => lstatSync(p).ino;
    const was = { settings: ino(join(hers, ".claude", "settings.json")), notes: ino(join(hers, "CLAUDE.md")), copy: ino(join(hers, "source", `${TITLE} v1.mp4`)) };
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.equal(w.reelKitRuns().length, 1, "render.py ran, and swapped its copy");
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.own });
    assert.equal(ino(join(hers, ".claude", "settings.json")), was.settings, "her lock is where it was");
    assert.equal(ino(join(hers, "CLAUDE.md")), was.notes, "her notes are where they were");
    assert.equal(ino(join(hers, "source", `${TITLE} v1.mp4`)), was.copy, "nothing of hers was sent to the Trash");
    const aside = asideDir(w.home, SLUG);
    assert.ok(!existsSync(aside) || readdirSync(aside).every((when) => readdirSync(join(aside, when)).length === 0), "nothing was set aside");
    assert.ok(!existsSync(join(hers, "renders")), "nothing was brought back through the link");
    const state = readState(w.dir);
    assert.equal(state.state, "failed");
    assert.equal(state.why, "own");
    assert.equal(state.lastRender?.why, "own");
    assert.equal(state.rendering, undefined);
    assert.ok(lines.some((line) => /no longer the folder Studio made/.test(line)), lines.join(" | "));
  });

  it("a project whose path is a link by the time of the copy is never copied, written through or rendered", async () => {
    const w = world();
    const hers = join(w.home, "her-folder");
    mkdirSync(join(hers, "public"), { recursive: true });
    writeFileSync(join(hers, "CLAUDE.md"), "her notes\n");
    writeFileSync(join(hers, "public", "secret.html"), "hers\n");
    const lines = [];
    // What got away from an earlier worker of this project swaps its path once the last look has passed: here, as lsof is asked.
    w.hold(() => {
      renameSync(w.dir, `${w.dir} away`);
      symlinkSync(hers, w.dir);
      return [];
    });
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.unread });
    assert.deepEqual(w.reelKitRuns(), [], "nothing was rendered");
    assert.deepEqual(w.sandboxRuns(), []);
    assert.ok(!existsSync(join(cloneOf(w), "public", "secret.html")), "nothing of hers was copied to where the render's code reads");
    assert.deepEqual(readdirSync(hers).sort(), ["CLAUDE.md", "public"], "and nothing was written into her folder");
    assert.deepEqual(readdirSync(join(hers, "public")), ["secret.html"]);
    assert.ok(lines.some((line) => /no longer the folder Studio made/.test(line)), lines.join(" | "));
  });

  it("a temp folder swapped for a link during the render is never cleaned up through: nothing is deleted where the link leads", async () => {
    // Any folder on the Mac that holds one named `project`, as several in BRIMM Video Work do.
    const w = world({ scenario: "swap-tmp" });
    const victim = join(w.home, "victim");
    mkdirSync(join(victim, "project", "deep"), { recursive: true });
    writeFileSync(join(victim, "project", "keep.txt"), "hers");
    writeFileSync(join(victim, "project", "deep", "keep.txt"), "hers");
    mkdirSync(join(victim, "project", "source"));
    writeFileSync(join(victim, "project", "source", `${TITLE} v1.mp4`), "HERS");
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, log: (line) => lines.push(line) });
    assert.equal(w.reelKitRuns().length, 1, "render.py ran, and swapped its temp folder");
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.own });
    assert.equal(readFileSync(join(victim, "project", "keep.txt"), "utf8"), "hers", "nothing was deleted through the link");
    assert.equal(readFileSync(join(victim, "project", "deep", "keep.txt"), "utf8"), "hers");
    assert.equal(readFileSync(join(victim, "project", "source", `${TITLE} v1.mp4`), "utf8"), "HERS");
    assert.deepEqual(readdirSync(victim), ["project"], "and nothing was written there");
    const state = readState(w.dir);
    assert.deepEqual([state.state, state.why, state.lastRender?.why, state.rendering], ["failed", "own", "own", undefined]);
    assert.ok(lines.some((line) => /temp folder/.test(line) && /no longer/.test(line)), lines.join(" | "));
    // The next render starts clean: the link is taken away as a link, and what it led to is still whole.
    writeState(w.dir, { ...readState(w.dir), state: "ready", why: "" });
    const again = world({ scenario: "" });
    void again;
    assert.equal(readFileSync(join(victim, "project", "keep.txt"), "utf8"), "hers");
  });

  it("lets nothing under the profile take a write root itself away: neither the project (or the render's copy) nor the temp folder", () => {
    const FIXED = "/Users/sallie";
    const facts = factsOf(FIXED, { root: `${FIXED}/Dropbox/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
    const project = `${FIXED}/BRIMM Video Work/Pricing/${NAME}`;
    const tmp = `${FIXED}/BRIMM Video Work/.reel-kit/tmp/${SLUG}.render`;
    const lines = renderProfile({ checkout: `${FIXED}/Studio`, project, kit: kitDir(FIXED), rkHome: reelKitHome(FIXED), facts, tmp }).split("\n");
    const at = lines.findIndex((line) => line.startsWith("(deny file-write-unlink "));
    assert.ok(at > lines.findIndex((line) => line.startsWith("(allow file-write* ")), "after the writes it holds back");
    // Every root the profile lets it write (each in both of the Mac's spellings of a path), by the folder's own path alone.
    const roots = [...lines.find((line) => line.startsWith("(allow file-write* ")).matchAll(/\(subpath ("(?:[^"\\]|\\.)*")\)/g)].map((m) => m[1]);
    assert.ok(roots.includes(JSON.stringify(project)) && roots.includes(JSON.stringify(tmp)));
    assert.equal(lines[at], `(deny file-write-unlink ${roots.map((root) => `(literal ${root})`).join(" ")})`);
  });
});

describe("the tests' own sandbox-exec, left by a run that was cut off (LEFT-1c)", () => {
  it("takes its whole group with it once the run that started it is gone, so nothing a test started outlives it", { timeout: 60000 }, async () => {
    // It leads the group of every render and every call a test starts: a run cut off (a time limit, Control-C) left the render in flight
    // running for six hours and more, its npx waiting on an ask.
    const home = mkdtempSync(join(tmpdir(), "rk render-"));
    homes.push(home);
    const profile = join(home, "p.sb");
    writeFileSync(profile, "(version 1)\n");
    const parent = spawnSync(process.execPath, ["-e", `
      const { spawn } = require("node:child_process");
      const box = spawn(process.execPath, [${JSON.stringify(SANDBOX)}, "-f", ${JSON.stringify(profile)}, "/bin/sleep", "600"], { detached: true, stdio: "ignore" });
      box.unref();
      setTimeout(() => {
        process.stdout.write(String(box.pid));
        process.exit(0);
      }, 500);
    `], { encoding: "utf8" });
    const group = Number(parent.stdout);
    assert.ok(group > 1, parent.stderr);
    const members = () => spawnSync("/usr/bin/pgrep", ["-g", String(group)], { encoding: "utf8" }).stdout.trim();
    let left = members();
    for (let i = 0; i < 250 && left !== ""; i++) {
      await new Promise((r) => setTimeout(r, 20));
      left = members();
    }
    try {
      assert.equal(left, "", "the stand-in and the program it ran are gone once their parent is");
    } finally {
      try {
        process.kill(-group, "SIGKILL");
      } catch {
        // gone
      }
    }
  });
});

describe("a render is handed its sandbox program", () => {
  it("throws for a render that is handed none, before anything is marked or locked", async () => {
    const w = world();
    const before = readFileSync(join(w.dir, "studio.json"), "utf8");
    const { sandboxExec, ...without } = w.deps;
    assert.ok(sandboxExec);
    await assert.rejects(renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, without), /renderReelKit: the sandbox program is given by the caller/);
    await assert.rejects(renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...without, sandboxExec: "/usr/bin/sandbox-exec" }), /a test gives a stand-in/);
    assert.equal(readFileSync(join(w.dir, "studio.json"), "utf8"), before, "no rendering mark was made");
    assert.ok(!existsSync(macLock(w.home)));
    assert.deepEqual(w.reelKitRuns(), []);
  });
});

describe("what a render starts in a session of its own goes with it", () => {
  const wait = async (test, what) => {
    // Generous, for a loaded Mac: at least 30 seconds of looks.
    for (let i = 0; i < 3000 && !test(); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(test(), what);
  };
  const running = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  /** End one process of the test's own, by its pid alone. */
  const end = (pid) => {
    if (!Number.isInteger(pid) || pid <= 1) return;
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // gone already
    }
  };
  const browserOf = (w) => Number(readFileSync(join(w.home, "browser.pid"), "utf8"));

  it("a render that dies leaving a browser running leaves nothing running, and the Mac's record named the browser while it ran", async () => {
    const w = world({ scenario: "browser" });
    let browser = 0;
    try {
      const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, track: 50 });
      await wait(() => existsSync(join(w.home, "browser.pid")), "the render started its browser");
      browser = browserOf(w);
      const named = () => {
        try {
          return JSON.parse(readFileSync(macWorkerFile(w.home), "utf8")).hf.some((one) => one.pid === browser && typeof one.start === "string");
        } catch {
          return false;
        }
      };
      await wait(named, "the record names the browser, with when it started");
      const r = await rendering;
      assert.equal(r.ok, false);
      await wait(() => !running(browser), "the browser it left went with it");
      assert.ok(!existsSync(macWorkerFile(w.home)), "and its record is taken away");
    } finally {
      end(browser);
    }
  });

  /** A render's clock that starts counting only once `ready()` is true: the test, not the Mac's load, says when the limit may run
      (the render's `timer`, which by default counts from the start). */
  const clockFrom = (ready) => (ms, fn) => {
    let t = null;
    const look = setInterval(() => {
      if (!ready()) return;
      clearInterval(look);
      t = setTimeout(fn, ms);
    }, 10);
    return () => {
      clearInterval(look);
      clearTimeout(t);
    };
  };

  it("a render stopped at its time limit takes its browser with it", async () => {
    const w = world({ scenario: "browser hang" });
    let browser = 0;
    try {
      // Too slow a look to note anything: what is under the render is found when it is stopped. Its limit only starts once the stand-in
      // has started its browser, so a slow start on a busy Mac is never taken for the limit (V20).
      const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, limit: 300, grace: 200, track: 1 << 30, timer: clockFrom(() => existsSync(join(w.home, "browser.pid"))) });
      browser = browserOf(w);
      assert.equal(r.ok, false);
      assert.equal(readState(w.dir).lastRender?.why, "time", "it was the limit that stopped it");
      await wait(() => !running(browser), "the browser went with the render");
    } finally {
      end(browser);
    }
  });

  // W1 (V7): a render's program that ends while something it started still holds its output open. Its output is waited for a moment
  // (`settle`), then let go, so the render ends, its record is taken away and the Mac's lock let go; and what was left is killed.
  const holderOf = (w) => Number(readFileSync(join(w.home, "holder.pid"), "utf8"));
  const ends = async (w, rendering, holder) => {
    // A render that never ends fails here, and the test's own clean-up still runs.
    let late;
    const r = await Promise.race([rendering, new Promise((done) => (late = setTimeout(() => done("still rendering"), 60000)))]);
    clearTimeout(late);
    assert.notEqual(r, "still rendering", "the render ended");
    assert.equal(r.ok, false, "nothing was rendered");
    assert.ok(!existsSync(macWorkerFile(w.home)), "the Mac's record is taken away");
    assert.ok(!existsSync(macLock(w.home)), "and its lock let go");
    await wait(() => !running(holder()), "what held its output went with it");
  };

  it("a render whose program ends while a process in its own group holds its output ends, and leaves nothing running", async () => {
    const w = world({ scenario: "holder" });
    let holder = 0;
    try {
      // No limit comes into it: only the wait for its output once it has ended.
      const lines = [];
      const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, settle: 200, track: 50, log: (line) => lines.push(line) });
      await wait(() => existsSync(join(w.home, "holder.pid")), "the render started its holder");
      holder = holderOf(w);
      await ends(w, rendering, () => holder);
      // It is said, for Jason: something held the render's output after it ended.
      assert.ok(lines.some((line) => /still held its output after it ended/.test(line)), lines.join(" | "));
    } finally {
      end(holder);
    }
  });

  it("at its end, finds what a process still in its own group started in a session of its own, however many are in that group", async () => {
    // Seventy-one processes are left in the render's group, more than Studio notes groups for; one of them started a child in a
    // session of its own, which nothing noted while the render ran (no look was made). Only the look at the render's end can find it.
    const w = world({ scenario: "late-child" });
    const pidsOf = (name) => (existsSync(join(w.home, name)) ? readFileSync(join(w.home, name), "utf8").split("\n").map(Number).filter((pid) => pid > 1) : []);
    try {
      const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, settle: 300, track: 1 << 30 });
      assert.equal(r.ok, false);
      const [late] = pidsOf("late.pid");
      assert.ok(late > 1, "the child in a session of its own was started");
      await wait(() => !running(late), "what a process in the render's group started in a session of its own went with the render");
      await wait(() => pidsOf("members.pids").every((pid) => !running(pid)), "and so did everything in its own group");
    } finally {
      for (const pid of [...pidsOf("late.pid"), ...pidsOf("members.pids")]) end(pid);
    }
  });

  it("stops the render it has started when the Mac's record of it can't be written, and lets the Mac go", async () => {
    const w = world({ scenario: "browser hang" });
    // The record's place is taken by a folder that holds something: writing it fails, just after the render's program was started.
    w.hold(() => {
      mkdirSync(join(macWorkerFile(w.home), "in the way"), { recursive: true });
      return [];
    });
    // Every listing of processes the render asks for (its look at what it leaves, at its end) is counted.
    let listings = 0;
    const run = (program, args, options) => {
      if (program === "/bin/ps" && args.includes("-A")) listings++;
      return w.deps.run(program, args, options);
    };
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, run, limit: 60000, track: 1 << 30, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.failed });
    assert.ok(lines.some((line) => /could not be done/.test(line)), lines.join(" | "));
    assert.ok(listings >= 1, "its end was run: what it had started was looked for and stopped, not left running with no clock");
    // Nothing of it is left: no process whose command names this made-up Mac's render.
    const left = spawnSync("/bin/ps", ["-Ao", "pid=,command="], { encoding: "utf8" }).stdout.split("\n").filter((line) => line.includes(w.home) && /render\.py/.test(line));
    assert.deepEqual(left, []);
    assert.ok(!existsSync(macLock(w.home)), "and the Mac's lock is let go");
  });

  it("stops the render it has started when its record can't be written and its start can't be read, and lets the Mac go", async () => {
    const w = world();
    // As above, the record can't be written; and when the render started can't be read either (`ps` timed out on a loaded Mac), so
    // nothing checks its number by its start. It is the runner's own child that has not been seen to end: its number is still its own.
    w.hold(() => {
      mkdirSync(join(macWorkerFile(w.home), "in the way"), { recursive: true });
      return [];
    });
    // A sandbox stand-in that stays until it is stopped, with what it was given in its command: the render's copy and temp folder are
    // taken away at its end, and a render that read them only then would end by itself and prove nothing.
    const stays = join(w.home, "stays.mjs");
    writeFileSync(stays, "setInterval(() => {}, 1000);\n");
    const sandboxExec = join(w.home, "sandbox-exec that stays");
    writeFileSync(sandboxExec, `#!/bin/sh\nexec ${q(process.execPath)} ${q(stays)} "$@"\n`);
    chmodSync(sandboxExec, 0o755);
    const ours = () => spawnSync("/bin/ps", ["-Ao", "pid=,command="], { encoding: "utf8" }).stdout.split("\n").filter((line) => line.includes(w.home) && /render\.py/.test(line));
    try {
      const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, sandboxExec, startOf: () => null, limit: 60000, track: 1 << 30 });
      assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.failed });
      // Nothing of it is left: no process whose command names this made-up Mac's render (a moment for a killed one to be gone).
      // Each look runs `ps`, so the looks are few: five seconds at most.
      for (let i = 0; i < 50 && ours().length; i++) await new Promise((done) => setTimeout(done, 100));
      assert.deepEqual(ours(), [], "nothing of the render is left running");
      assert.ok(!existsSync(macLock(w.home)), "and the Mac's lock is let go");
    } finally {
      // The test's own processes, found by this made-up Mac's folder in their command.
      for (const line of ours()) end(Number(line.trim().split(/\s+/)[0]));
    }
  });

  it("a render whose program ends while a process in a session of its own holds its output ends, and leaves nothing running", async () => {
    const w = world({ scenario: "holder-session" });
    let holder = 0;
    try {
      const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, settle: 200, track: 50 });
      await wait(() => existsSync(join(w.home, "holder.pid")), "the render started its holder");
      holder = holderOf(w);
      // The render ends only once the Mac's record names its holder: it was noted while the render lived.
      const named = () => {
        try {
          return JSON.parse(readFileSync(macWorkerFile(w.home), "utf8")).hf.some((one) => one.pid === holder);
        } catch {
          return false;
        }
      };
      await wait(named, "the record names the holder");
      writeFileSync(join(w.home, "holder.go"), "");
      await ends(w, rendering, () => holder);
    } finally {
      end(holder);
    }
  });

  it("a render whose time runs out after its program ended kills what holds its output, and ends", async () => {
    const w = world({ scenario: "holder" });
    let holder = 0;
    let program = 0;
    try {
      // Its output is waited for far longer than the test runs: the limit, run once the render's own process has gone, is what ends it.
      const gone = () => {
        try {
          program ||= JSON.parse(readFileSync(macWorkerFile(w.home), "utf8")).pid;
        } catch {
          return false;
        }
        return Number.isInteger(program) && program > 1 && !running(program);
      };
      const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, settle: 10 * 60 * 1000, limit: 100, track: 50, timer: clockFrom(gone) });
      await wait(() => existsSync(join(w.home, "holder.pid")), "the render started its holder");
      holder = holderOf(w);
      await ends(w, rendering, () => holder);
    } finally {
      end(holder);
    }
  });

  it("names a HyperFrames call in the Mac's record while it runs, and stops it with the render at its time limit", async () => {
    const w = world();
    writeFileSync(join(w.home, "hf-wait"), "");
    let call = 0;
    try {
      const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, limit: 300, grace: 200, timer: clockFrom(() => existsSync(join(w.home, "hf.pid"))) });
      await wait(() => existsSync(join(w.home, "hf.pid")), "HyperFrames' render started");
      call = Number(readFileSync(join(w.home, "hf.pid"), "utf8"));
      // The call leads a process group of its own (the sandbox program Studio started, which runs HyperFrames): the record names that.
      const group = Number(spawnSync("/bin/ps", ["-o", "pgid=", "-p", String(call)], { encoding: "utf8" }).stdout.trim());
      assert.ok(group > 1 && group !== process.pid);
      const named = () => {
        try {
          const record = JSON.parse(readFileSync(macWorkerFile(w.home), "utf8"));
          return record.render === true && record.hf.some((one) => one.pid === group && typeof one.start === "string");
        } catch {
          return false;
        }
      };
      await wait(named, "the Mac's record names the call, with when it started");
      const r = await rendering;
      assert.equal(r.ok, false);
      assert.equal(readState(w.dir).lastRender?.why, "time");
      await wait(() => !running(call), "the call went with the render");
      assert.ok(!existsSync(macWorkerFile(w.home)));
      assert.ok(!existsSync(answersDirOf(reelKitHome(w.home), `${SLUG}.render`)));
    } finally {
      end(call);
    }
  });

  it("a run stopped by a signal stops the render, its HyperFrames calls and its broker, lets go of the Mac, and only then ends by that signal (LEFT-1a)", { timeout: 60000 }, async () => {
    // The render and each HyperFrames call run in sessions of their own: a runner that died of a plain kill left render.py's npx
    // waiting on its ask for six hours, and the call running, until the next Reel Kit job came.
    const w = world();
    writeFileSync(join(w.home, "hf-wait"), "");
    const signals = new EventEmitter();
    const ended = [];
    let call = 0;
    try {
      const endBy = (signal) => ended.push({ signal, record: existsSync(macWorkerFile(w.home)), lock: existsSync(macLock(w.home)), answers: existsSync(answersDirOf(reelKitHome(w.home), `${SLUG}.render`)) });
      const rendering = renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, grace: 200, settle: 200, track: 50, signals, endBy });
      await wait(() => existsSync(join(w.home, "hf.pid")), "HyperFrames' render started");
      call = Number(readFileSync(join(w.home, "hf.pid"), "utf8"));
      const render = JSON.parse(readFileSync(macWorkerFile(w.home), "utf8")).pid;
      assert.ok(running(render));
      for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) assert.equal(signals.listenerCount(signal), 1, signal);
      signals.emit("SIGTERM");
      const r = await rendering;
      assert.equal(r.ok, false);
      // A stop from outside (a restart, a log-out) is no broken render: it is recorded stopped, and she is told to say it again (LBS-N1).
      assert.equal(r.why, RENDER_SAY.stopped);
      assert.doesNotMatch(RENDER_SAY.stopped, /ask Jason/);
      assert.equal(readState(w.dir).lastRender.why, "stopped");
      assert.deepEqual(ended, [{ signal: "SIGTERM", record: false, lock: false, answers: false }], "the Mac let go of first, then the end");
      await wait(() => !running(call) && !running(render), "the call and the render went with it");
      for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) assert.equal(signals.listenerCount(signal), 0, signal);
      assert.equal(readState(w.dir).rendering, undefined);
      assert.deepEqual(renderTmps(w), []);
    } finally {
      end(call);
    }
  });

  it("a run that no signal stopped catches none after it and ends by none (LEFT-1a)", async () => {
    const w = world();
    const signals = new EventEmitter();
    const ended = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, signals, endBy: (signal) => ended.push(signal) });
    assert.equal(r.ok, true);
    assert.deepEqual(ended, []);
    for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) assert.equal(signals.listenerCount(signal), 0, signal);
  });
});

describe("a render that waits for the Mac (seam-1)", () => {
  it("gives up once one run has held the Mac longer than any job may, renders nothing, and says so, to her and in the log", async () => {
    const w = world();
    const lock = macLock(w.home);
    mkdirSync(dirname(lock), { recursive: true });
    const held = JSON.stringify({ pid: 424242, command: "reelkit edit", nonce: "n" });
    writeFileSync(lock, held);
    const said = [];
    const alive = (pid) => pid === 424242 || pid === process.pid;
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, alive, waitMost: 30, log: (line) => said.push(line) });
    assert.deepEqual([r.ok, r.why], [false, RENDER_SAY.waited]);
    assert.deepEqual(w.reelKitRuns(), [], "nothing ran");
    const state = readState(w.dir);
    assert.equal(state.rendering, undefined, "its mark comes off");
    assert.equal(state.lastRender.why, "waited");
    assert.equal(state.state, "ready", "the edit stays as it was, to render again");
    assert.equal(readFileSync(lock, "utf8"), held, "the lock is left to the run that holds it");
    assert.ok(said.some((line) => line.includes("reelkit edit") && line.includes(SLUG)), said.join("\n"));
  });
});

describe("Studio's look at the render's frames (4 Dec 2026; kept and flagged for her, Jason)", () => {
  const STRAY = { checked: true, frames: 30, stray: [{ frame: 1, at: 0.033 }, { frame: 4, at: 0.133 }] };
  const CLEAN = { checked: true, frames: 30, stray: [] };
  /** A look that answers `answers` in turn, noting each render it was given, whether it was there then, and what else it was given. */
  const looks = (answers) => {
    const seen = [];
    const frames = (file, opts) => {
      seen.push({ file, there: existsSync(file), opts });
      return answers[Math.min(seen.length, answers.length) - 1];
    };
    return { seen, frames };
  };
  const renderRuns = (w) => w.reelKitRuns().filter((run) => run.script === "render.py");

  it("looks at the render in its copy before it is kept, and records that it saw nothing", async () => {
    const w = world();
    const look = looks([CLEAN]);
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: look.frames });
    assert.deepEqual(r, { ok: true, file: join(w.dir, "renders", `${SLUG}-v1.mp4`), why: "", frames: [] });
    assert.equal(look.seen.length, 1);
    assert.equal(look.seen[0].file, join(cloneOf(w), "renders", `${SLUG}-v1.mp4`), "the render in its copy, before it came back");
    assert.equal(look.seen[0].there, true);
    const state = readState(w.dir);
    assert.equal(state.state, "rendered");
    assert.deepEqual(state.lastRender.frames, []);
    assert.equal(renderRuns(w).length, 1);
  });

  it("keeps a render with flagged frames as any other, renders it once only, and records the seconds for her to watch", async () => {
    const w = world();
    const look = looks([STRAY]);
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: look.frames, log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: true, file: join(w.dir, "renders", `${SLUG}-v1.mp4`), why: "", frames: [0.033, 0.133] });
    assert.equal(renderRuns(w).length, 1, "never rendered again by itself");
    assert.equal(look.seen.length, 1);
    const state = readState(w.dir);
    assert.equal(state.state, "rendered");
    assert.deepEqual(state.lastRender.frames, [0.033, 0.133]);
    assert.equal(state.lastRender.why, "");
    assert.equal(state.renders.length, 1);
    assert.deepEqual(readdirSync(join(w.dir, "renders")).sort(), [`${SLUG}-v1-phone.mp4`, `${SLUG}-v1.mp4`]);
    assert.equal(metas(w).length, 1);
    assert.ok(lines.some((line) => /flash/.test(line) && line.includes("0.033") && line.includes("0.133")), lines.join("\n"));
    assert.deepEqual(renderTmps(w), []);
  });

  it("lets her render a flagged edit again, as the next version, and only a flagged one", async () => {
    const w = world();
    await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: looks([STRAY]).frames });
    assert.equal(renderWhy(w.dir, readState(w.dir)), "", "flagged: she may render it again");
    // Later, as she asks again: its record is named for when it began.
    const again = await renderReelKit({ ...w.ctx, now: () => Date.UTC(2026, 10, 23, 16, 0, 0) }, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: looks([CLEAN]).frames });
    assert.deepEqual(again, { ok: true, file: join(w.dir, "renders", `${SLUG}-v2.mp4`), why: "", frames: [] });
    const state = readState(w.dir);
    assert.equal(state.state, "rendered");
    assert.deepEqual(state.lastRender.frames, []);
    assert.deepEqual(state.renders.map((one) => one.name), [`${SLUG}-v1`, `${SLUG}-v2`]);
    // Clean now: rendered already, as before.
    assert.equal(renderWhy(w.dir, state), RENDER_SAY.rendered);
    // Flagged, but changed in HyperFrames since: the app's, to export there.
    writeState(w.dir, { ...state, renders: state.renders.map((one) => ({ ...one, frames: [0.5] })) });
    assert.equal(renderWhy(w.dir, readState(w.dir)), "");
    writeFileSync(join(w.dir, "public", "index.html"), "<html>changed in the app</html>\n");
    assert.equal(renderWhy(w.dir, readState(w.dir)), RENDER_SAY.changed(NAME));
  });

  it("records the moments on the render it kept, and keeps them there when a render again of a flagged edit fails", async () => {
    const w = world();
    await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: looks([STRAY]).frames });
    assert.deepEqual(readState(w.dir).renders.map((one) => one.frames), [[0.033, 0.133]]);
    const stillFlagged = (why) => {
      const state = readState(w.dir);
      assert.equal(state.state, "rendered", why);
      assert.equal(state.lastRender.why, why);
      assert.deepEqual(flaggedSeconds(state), [0.033, 0.133], why);
      assert.equal(renderWhy(w.dir, state), "", `${why}: she may still render it again`);
    };
    // It waited hours for the Mac.
    const lock = macLock(w.home);
    writeFileSync(lock, JSON.stringify({ pid: 424242, command: "reelkit edit", nonce: "n" }));
    const alive = (pid) => pid === 424242 || pid === process.pid;
    assert.equal((await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, alive, waitMost: 30 })).why, RENDER_SAY.waited);
    stillFlagged("waited");
    rmSync(lock, { force: true });
    // It was stopped from outside while it rendered.
    const signals = new EventEmitter();
    const timer = (ms, fn) => {
      const t = setTimeout(fn, ms);
      const stop = setTimeout(() => signals.emit("SIGTERM"), 100);
      return () => (clearTimeout(t), clearTimeout(stop));
    };
    const stoppedRun = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, signals, timer, endBy: () => {}, frames: looks([CLEAN]).frames });
    assert.equal(stoppedRun.why, RENDER_SAY.stopped);
    stillFlagged("stopped");
    // Reel Kit's own checks failed it.
    const py = readFileSync(venvPython(w.home), "utf8");
    writeFileSync(venvPython(w.home), py.replace("REEL_KIT_STANDIN=''", "REEL_KIT_STANDIN='qa-fail'"));
    assert.equal((await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: looks([CLEAN]).frames })).why, RENDER_SAY.qaFailed);
    stillFlagged("qa");
    assert.equal(readState(w.dir).renders.length, 1, "v1 is still the one kept");
  });

  it("looks at nothing through a renders folder the render made a link, and keeps nothing", async () => {
    const w = world({ scenario: "renders-swap" });
    const look = looks([CLEAN]);
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: look.frames });
    assert.deepEqual(r, { ok: false, file: null, why: RENDER_SAY.oddRender });
    assert.equal(look.seen.length, 0, "never looked at through the link");
    assert.equal(readState(w.dir).lastRender.why, "odd");
    assert.deepEqual(readdirSync(join(w.dir, "renders")), []);
  });

  it("keeps a render it could not look at, saying so in the log and the record", async () => {
    const w = world();
    const lines = [];
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: () => ({ checked: false, why: "ffmpeg could not be run (ENOENT)" }), log: (line) => lines.push(line) });
    assert.deepEqual(r, { ok: true, file: join(w.dir, "renders", `${SLUG}-v1.mp4`), why: "", frames: [] });
    const last = readState(w.dir).lastRender;
    assert.equal(last.frames, undefined);
    assert.equal(last.framesUnread, "ffmpeg could not be run (ENOENT)");
    assert.equal(renderWhy(w.dir, readState(w.dir)), RENDER_SAY.rendered);
    assert.equal(renderRuns(w).length, 1);
    assert.ok(lines.some((line) => /could not be looked at/.test(line) && line.includes("ENOENT")), lines.join("\n"));
  });

  it("does not look when Reel Kit's own checks failed", async () => {
    const w = world({ scenario: "qa-fail" });
    const look = looks([STRAY]);
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: look.frames });
    assert.equal(r.why, RENDER_SAY.qaFailed);
    assert.equal(look.seen.length, 0);
    assert.equal(renderRuns(w).length, 1);
  });

  it("gives the look the edit's picture cuts and reframes, from its timeline.json as copied, before the render runs", async () => {
    const w = world();
    writeFileSync(join(w.dir, "timeline.json"), JSON.stringify({ fps: 30, picture_cuts: [1.5, 6.1], reframes: [2], shots: [] }));
    const look = looks([CLEAN]);
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, { ...w.deps, frames: look.frames });
    assert.equal(r.ok, true, r.why);
    assert.deepEqual(look.seen.map((one) => one.opts.cuts), [[1.5, 6.1, 2]]);
    // One that is a link, or not the timeline's shape, gives none.
    const v = world();
    symlinkSync(join(w.dir, "timeline.json"), join(v.dir, "timeline.json"));
    const none = looks([CLEAN]);
    await renderReelKit(v.ctx, { dir: v.dir, entry: v.entry }, { ...v.deps, frames: none.frames });
    assert.deepEqual(none.seen.map((one) => one.opts.cuts), [[]]);
  });

  it("says the moments to watch in her words, and nothing of the check's own", () => {
    assert.equal(RENDER_SAY.frames([0.033, 0.133]), "It is rendered, but there may be a flash of the wrong picture at 0:00: watch it there, and if you see a flash, ask to render it again.");
    assert.equal(RENDER_SAY.frames([0.033, 82.4]), "It is rendered, but there may be a flash of the wrong picture at 0:00 and 1:22: watch it there, and if you see a flash, ask to render it again.");
    assert.ok(!/stray|frame|ffmpeg|HyperFrames|Studio/.test(RENDER_SAY.frames([1])));
  });

  it("by default runs Reel Kit's own ffmpeg on the render, in the Python's sandbox, with nothing of the network", async () => {
    const w = world();
    // Reel Kit's ffmpeg, a stand-in: it says a 30-a-second video and gives five small gray frames, the second a stray.
    const ffmpeg = join(binDir(w.home), "ffmpeg");
    mkdirSync(dirname(ffmpeg), { recursive: true });
    const script = join(w.home, "ffmpeg.mjs");
    writeFileSync(script, `process.stderr.write("  Stream #0:0: Video: h264, yuv420p, 1080x1920, 30 fps, 30 tbr\\n");
const size = 32 * 56;
const out = Buffer.alloc(size * 5, 40);
out.fill(220, size, size * 2);
process.stdout.write(out);
`);
    writeFileSync(ffmpeg, `#!/bin/sh\nexec ${q(process.execPath)} ${q(script)} "$@"\n`);
    chmodSync(ffmpeg, 0o755);
    const { frames, ...deps } = w.deps;
    assert.ok(frames);
    const r = await renderReelKit(w.ctx, { dir: w.dir, entry: w.entry }, deps);
    assert.equal(r.ok, true, r.why);
    assert.deepEqual(readState(w.dir).lastRender.frames, [0.033]);
    const looked = w.sandboxRuns().filter((run) => run.args[2] === ffmpeg);
    assert.equal(looked.length, 1);
    const python = w.sandboxRuns().find((run) => run.args[2] === venvPython(w.home));
    assert.equal(looked[0].profile, python.profile, "the Python's own profile: no network at all");
    assert.ok(looked[0].args.includes("-nostdin") && looked[0].args.some((a) => a.endsWith(`/renders/${SLUG}-v1.mp4`)), looked[0].args.join(" "));
  });
});

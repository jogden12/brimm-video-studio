// Setting Reel Kit's programs up again without a person (reel-kit-install.js refreshReelKitPrograms): the update path's hook, run at the
// end of each app update, silent ones included, on a Mac whose Reel Kit is set up but whose npx is an old one. It writes tools/bin anew
// when nothing else is missing and nothing needs downloading, and otherwise leaves everything as it was and says why. Every program is a
// stand-in: `run` is a function here that answers ffmpeg's `-encoders` and writes down each call, and the programs it links to are
// empty files. No test downloads anything, opens a window or runs the real ffmpeg.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { PIN, binDir, cutoutHome, hfCli, kitDir, npxAsks, npxShim, reelKitHome, venvPython } from "../reel-kit.js";
import { REFRESH_WHY, cutoutReady, reelKitReady, installLockFile, installUnfinishedFile, refreshReelKitPrograms, workerLockOf } from "../reel-kit-install.js";
import { macLock } from "../reel-kit-worker.js";
import { markReady } from "./reel-kit-ready.js";

const roots = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** The npx an install before RK21's second run wrote: it takes no folder named with --in, so Reel Kit reads as not set up. */
const oldNpx = (home) => npxShim({ node: process.execPath, cli: hfCli(home), version: PIN.hyperframes.version }).replace(/^# With --in[\s\S]*?^fi\n/m, "");

/** A Mac whose Reel Kit was set up whole before the npx changed: the kit, Reel Kit's Python and its venv, `.setup-version`, the venv's
    `reel-kit.pth`, uv's Python stamped in tools/python, Studio's programs, and tools/bin with links and the old npx. */
function world({ ownFfmpeg = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rk-refresh-")));
  roots.push(root);
  const home = join(root, "home");
  mkdirSync(join(home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
  const rkh = reelKitHome(home);
  // Uv's Python, as the python stage stamps it.
  const pythonDir = join(rkh, "tools", "python");
  const interpreter = join(pythonDir, "cpython-3.12", "bin", "python3.12");
  mkdirSync(join(pythonDir, "cpython-3.12", "bin"), { recursive: true });
  writeFileSync(interpreter, "#!/bin/sh\n");
  writeFileSync(join(pythonDir, ".studio-pin.json"), `${JSON.stringify({ uv: PIN.uv.version, uvSha256: PIN.uv.sha256, python: PIN.python, interpreter: relative(pythonDir, interpreter) })}\n`);
  mkdirSync(join(rkh, ".venv", "bin"), { recursive: true });
  writeFileSync(venvPython(home), "#!/bin/sh\n");
  // Studio's own programs, as findPrograms gives them.
  const studio = join(root, "studio-programs");
  mkdirSync(studio);
  const programs = { node: process.execPath, ffmpeg: join(studio, "ffmpeg"), ffprobe: join(studio, "ffprobe") };
  for (const name of ["ffmpeg", "ffprobe"]) writeFileSync(programs[name], "#!/bin/sh\n");
  // tools/bin as an install before RK21 left it.
  const bin = binDir(home);
  mkdirSync(bin, { recursive: true });
  for (const [name, to] of Object.entries({ node: programs.node, ffmpeg: programs.ffmpeg, ffprobe: programs.ffprobe, python3: interpreter })) symlinkSync(to, join(bin, name));
  writeFileSync(join(bin, "npx"), oldNpx(home), { mode: 0o755 });
  chmodSync(join(bin, "npx"), 0o755);
  markReady(home);
  if (ownFfmpeg) {
    const dir = join(rkh, "tools", `ffmpeg-${PIN.ffmpeg.version}`);
    mkdirSync(dir, { recursive: true });
    for (const name of ["ffmpeg", "ffprobe"]) writeFileSync(join(dir, name), "#!/bin/sh\n", { mode: 0o755 });
    writeFileSync(join(dir, ".studio-pin.json"), `${JSON.stringify({ ffmpeg: PIN.ffmpeg.ffmpeg.sha256, ffprobe: PIN.ffmpeg.ffprobe.sha256 })}\n`);
  }
  return { root, home, rkh, bin, programs, interpreter };
}

/** A stand-in `run`: answers ffmpeg's `-encoders` with `encoders` (or never, for `hang`), and writes down every call. */
function runner({ vp9 = true, code = 0, hang = false } = {}) {
  const calls = [];
  const run = (program, args, opts = {}) => {
    calls.push({ program, args });
    if (hang) return new Promise(() => {});
    return Promise.resolve({ code, out: ` V....D libx264  H.264\n${vp9 ? " V....D libvpx-vp9  libvpx VP9\n" : ""}` });
  };
  return { run, calls };
}

/** What tools/bin holds: each entry's kind and, for a link, where it leads; for the npx, its text. */
function binOf(w) {
  const out = {};
  for (const name of readdirSync(w.bin).sort()) {
    const at = join(w.bin, name);
    out[name] = lstatSync(at).isSymbolicLink() ? `-> ${readlinkSync(at)}` : readFileSync(at, "utf8");
  }
  return out;
}
/** Every path under REEL_KIT_HOME but tools/bin (and its .new and .old), and under Application Support, as a sorted list. */
function rest(w) {
  const seen = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const at = join(dir, name);
      if ([w.bin, `${w.bin}.new`, `${w.bin}.old`].includes(at)) continue;
      seen.push(relative(w.root, at));
      if (lstatSync(at).isDirectory() && !lstatSync(at).isSymbolicLink()) walk(at);
    }
  };
  walk(w.rkh);
  const support = join(w.home, "Library", "Application Support");
  if (existsSync(support)) walk(support);
  return seen.sort();
}

describe("refreshReelKitPrograms, the update path's hook", () => {
  it("names the Mac's worker lock by the same path as the worker", () => {
    assert.equal(workerLockOf("/Users/x"), macLock("/Users/x"));
  });

  it("is fresh, and runs nothing, when no Reel Kit is set up", async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "rk-refresh-")));
    roots.push(root);
    const home = join(root, "home");
    mkdirSync(home);
    const r = runner();
    assert.deepEqual(await refreshReelKitPrograms(home, { programs: { node: process.execPath }, run: r.run }), { state: "fresh", why: REFRESH_WHY.noKit });
    assert.deepEqual(r.calls, []);
    assert.deepEqual(readdirSync(home), [], "nothing is made");
  });

  it("is fresh, and runs nothing, when the npx already asks Studio", async () => {
    const w = world();
    writeFileSync(join(w.bin, "npx"), npxShim({ node: process.execPath, cli: hfCli(w.home), version: PIN.hyperframes.version }), { mode: 0o755 });
    const before = binOf(w);
    const r = runner();
    assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run }), { state: "fresh", why: REFRESH_WHY.current });
    assert.deepEqual(r.calls, []);
    assert.deepEqual(binOf(w), before);
  });

  it("writes tools/bin anew under the Mac's worker lock, runs ffmpeg once, and the npx then asks", async () => {
    const w = world();
    const others = rest(w);
    const r = runner({ vp9: true });
    const got = await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run });
    assert.deepEqual(got, { state: "done", why: "" });
    assert.ok(npxAsks(w.home), "the npx asks Studio now");
    assert.equal(readFileSync(join(w.bin, "npx"), "utf8"), npxShim({ node: process.execPath, cli: hfCli(w.home), version: PIN.hyperframes.version }));
    assert.equal(lstatSync(join(w.bin, "npx")).mode & 0o777, 0o755);
    assert.deepEqual(Object.fromEntries(["node", "ffmpeg", "ffprobe", "python3"].map((n) => [n, readlinkSync(join(w.bin, n))])),
      { node: w.programs.node, ffmpeg: w.programs.ffmpeg, ffprobe: w.programs.ffprobe, python3: w.interpreter });
    // One run of Studio's ffmpeg, about its encoders, and nothing else; nothing set aside or half made is left.
    assert.deepEqual(r.calls, [{ program: w.programs.ffmpeg, args: ["-hide_banner", "-encoders"] }]);
    assert.ok(!existsSync(`${w.bin}.new`) && !existsSync(`${w.bin}.old`));
    // It wrote nothing but tools/bin: the rest of REEL_KIT_HOME and Application Support are as they were, the worker lock let go.
    assert.deepEqual(rest(w), others);
    assert.ok(!existsSync(macLock(w.home)), "the worker lock is let go");
  });

  it("leaves the cutout to a whole install: a Mac with none is refreshed, and still has none, and Reel Kit reads as set up", async () => {
    // The cutout is about 256 MB of downloads (its model and onnxruntime-node), and the update path downloads nothing: a Mac set up
    // before the cutout stage keeps its edits running, and has the cutout once its install is run again from a chat.
    const w = world();
    const r = runner({ vp9: true });
    assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run }), { state: "done", why: "" });
    assert.ok(!existsSync(cutoutHome(w.home)) && !existsSync(`${cutoutHome(w.home)}.new`));
    assert.equal(cutoutReady(w.home), false);
    assert.equal(reelKitReady(w.home), true, "an edit still runs: only the cutout is refused, in its own line");
    assert.deepEqual(r.calls.map((c) => c.program), [w.programs.ffmpeg]);
  });

  it("links Reel Kit's own ffmpeg when Studio's has no libvpx-vp9 and Reel Kit's is already there, stamped", async () => {
    const w = world({ ownFfmpeg: true });
    const r = runner({ vp9: false });
    assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run }), { state: "done", why: "" });
    const own = join(w.rkh, "tools", `ffmpeg-${PIN.ffmpeg.version}`);
    assert.equal(readlinkSync(join(w.bin, "ffmpeg")), join(own, "ffmpeg"));
    assert.equal(readlinkSync(join(w.bin, "ffprobe")), join(own, "ffprobe"));
    assert.equal(r.calls.length, 1, "nothing is unpacked or fetched");
  });

  it("is skipped, and downloads nothing, when Reel Kit's own ffmpeg would have to be fetched", async () => {
    for (const r of [runner({ vp9: false }), runner({ code: 1 })]) {
      const w = world();
      const before = binOf(w);
      assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run }), { state: "skipped", why: REFRESH_WHY.download });
      assert.deepEqual(binOf(w), before);
      assert.ok(!existsSync(join(w.rkh, "tools", `ffmpeg-${PIN.ffmpeg.version}`)) && !existsSync(join(w.rkh, "tools", `ffmpeg-${PIN.ffmpeg.version}.new`)));
      assert.ok(!existsSync(macLock(w.home)), "the worker lock is let go");
    }
  });

  it("is bounded in time: an ffmpeg that never answers is given up on, and nothing is changed", async () => {
    const w = world();
    const before = binOf(w);
    const r = runner({ hang: true });
    const started = Date.now();
    assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run, encodersMs: 200 }), { state: "skipped", why: REFRESH_WHY.download });
    assert.ok(Date.now() - started < 5000, "it gave up");
    assert.deepEqual(binOf(w), before);
    assert.ok(!existsSync(macLock(w.home)));
  });

  it("is skipped while an install runs or was left half way, and while a Reel Kit edit holds the Mac", async () => {
    const alive = (pid) => pid === 4242;
    {
      const w = world();
      mkdirSync(join(w.home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
      writeFileSync(installLockFile(w.home), JSON.stringify({ pid: 4242, command: "reelkit install" }));
      const r = runner();
      assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run, alive }), { state: "skipped", why: REFRESH_WHY.installing });
      assert.deepEqual(r.calls, []);
      assert.ok(!npxAsks(w.home));
    }
    {
      const w = world();
      mkdirSync(join(w.home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
      writeFileSync(installUnfinishedFile(w.home), "1.2.0\n");
      const r = runner();
      assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run, alive }), { state: "skipped", why: REFRESH_WHY.unfinished });
      assert.deepEqual(r.calls, []);
    }
    {
      const w = world();
      mkdirSync(join(w.home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
      const held = JSON.stringify({ pid: 4242, command: "reelkit edit", nonce: "n" });
      writeFileSync(macLock(w.home), held);
      const r = runner();
      assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run, alive }), { state: "skipped", why: REFRESH_WHY.busy });
      assert.deepEqual(r.calls, []);
      assert.equal(readFileSync(macLock(w.home), "utf8"), held, "the edit's lock is left as it was");
      assert.ok(!npxAsks(w.home));
    }
  });

  it("is skipped when anything but the npx is not set up: .setup-version, the venv's reel-kit.pth, Reel Kit's Python", async () => {
    const breaks = [
      (w) => writeFileSync(join(w.rkh, ".setup-version"), "1.1.0\n"),
      (w) => rmSync(join(w.rkh, ".setup-version")),
      (w) => writeFileSync(join(w.rkh, ".venv", "lib", `python${PIN.python.split(".").slice(0, 2).join(".")}`, "site-packages", "reel-kit.pth"), "/elsewhere\n"),
      (w) => rmSync(venvPython(w.home))
    ];
    for (const [i, broken] of breaks.entries()) {
      const w = world();
      broken(w);
      const before = binOf(w);
      const r = runner();
      assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run }), { state: "skipped", why: REFRESH_WHY.notSetUp }, `break ${i}`);
      assert.deepEqual(r.calls, [], `break ${i}`);
      assert.deepEqual(binOf(w), before, `break ${i}`);
    }
  });

  it("fails, putting tools/bin back as it was, when the stage fails", async () => {
    const w = world();
    // uv's Python is gone: the stage stops before it swaps anything in.
    rmSync(w.interpreter);
    const before = binOf(w);
    const r = runner();
    assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run }), { state: "failed", why: REFRESH_WHY.putBack });
    assert.deepEqual(binOf(w), before);
    assert.ok(!existsSync(`${w.bin}.new`) && !existsSync(`${w.bin}.old`));
    assert.ok(!existsSync(macLock(w.home)), "the worker lock is let go");
  });

  it("fails, putting tools/bin back, when the npx it wrote still doesn't ask", async () => {
    const w = world();
    const before = binOf(w);
    const r = runner();
    assert.deepEqual(await refreshReelKitPrograms(w.home, { programs: w.programs, run: r.run, asks: () => false }), { state: "failed", why: REFRESH_WHY.putBack });
    assert.deepEqual(binOf(w), before);
    assert.ok(!existsSync(`${w.bin}.new`) && !existsSync(`${w.bin}.old`));
  });

  it("never throws: no programs, a home that is not a folder", async () => {
    const w = world();
    const r = runner();
    const got = await refreshReelKitPrograms(w.home, { run: r.run });
    assert.equal(got.state, "failed");
    assert.equal(typeof got.why, "string");
    assert.ok(!npxAsks(w.home));
    assert.deepEqual(await refreshReelKitPrograms(join(w.root, "no such home"), { programs: w.programs, run: r.run }), { state: "fresh", why: REFRESH_WHY.noKit });
    assert.equal((await refreshReelKitPrograms(undefined, {})).state, "fresh");
  });
});

// The cutout set up with no one there (reel-kit-install.js setUpCutout): the install's cutout stage alone, a named spare for anything
// that runs with no one at the Mac (release 2's quiet step sets the cutout up as a stage of its own, not through it). It asks nothing
// and shows nothing, has a time limit, never throws, and leaves the cutout as it was when it fails, times out or is stopped; a part
// made before is never taken as installed, and the next run finishes.
// Nothing real is run or fetched: tar is a small node script run by /bin/sh, and `fetch` serves made-up bytes whose SHA-256 the
// test's own pin holds. On a Mac, /bin/cp -c clones each part kept into its place (reel-kit-stages.js placed).
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PIN, cutoutHome, cutoutLayout, kitDir } from "../reel-kit.js";
import { CUTOUT_MS, CUTOUT_WHY, REFRESH_WHY, cutoutDownloadBytes, cutoutReady, installUnfinishedFile, runCaptured, setUpCutout, workerLockOf } from "../reel-kit-install.js";
import { takeEpisodeLock } from "../detached.js";

const NODE = process.execPath;
const q = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;
const sha = (text) => createHash("sha256").update(Buffer.from(text)).digest("hex");
const roots = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A Mac with Reel Kit's kit in place and no cutout; a pin whose cutout downloads `fetch` serves; tar as a stand-in. `hang` names
    downloads that never end by themselves (only when their signal says stop), as a slow line does. */
function world({ hang = [] } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rk-cutout-setup-")));
  roots.push(root);
  const home = join(root, "home");
  mkdirSync(join(home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
  mkdirSync(join(kitDir(home), "pipeline"), { recursive: true });
  writeFileSync(join(kitDir(home), "pipeline", "new.py"), "# made up\n");
  const pin = JSON.parse(JSON.stringify(PIN));
  const served = new Map();
  const serve = (url, text) => (served.set(url, text), sha(text));
  pin.cutout.model = { ...pin.cutout.model, bytes: "a made-up cutout model".length, sha256: serve(pin.cutout.model.url, "a made-up cutout model") };
  pin.cutout.packages = pin.cutout.packages.map((p) => {
    const text = `npm tarball ${p.name} ${p.version}`;
    return { ...p, bytes: text.length, sha256: serve(p.url, text) };
  });
  const fetched = [];
  const fetch = (url, dest, { signal } = {}) => {
    fetched.push(url);
    if (hang.includes(url)) return new Promise((done) => signal?.addEventListener("abort", () => done({ code: null }), { once: true }));
    if (!served.has(url)) return Promise.resolve({ code: 22 });
    writeFileSync(dest, served.get(url));
    return Promise.resolve({ code: 0 });
  };
  const bin = join(root, "stand-ins");
  mkdirSync(bin);
  writeFileSync(join(bin, "tar.mjs"), `import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(bin, "tar.log"))}, JSON.stringify(args) + "\\n");
const npm = /^npm tarball (\\S+) (\\S+)$/.exec(readFileSync(args[1], "utf8"));
if (args[0] !== "-xzf" || !npm) process.exit(2);
const pkg = join(args[args.indexOf("-C") + 1], "package");
mkdirSync(join(pkg, "dist"), { recursive: true });
writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: npm[1], version: npm[2], main: "dist/index.js" }));
writeFileSync(join(pkg, "dist", "index.js"), "module.exports = {};\\n");
`);
  const tar = join(bin, "tar");
  writeFileSync(tar, `#!/bin/sh\nexec ${q(NODE)} ${q(join(bin, "tar.mjs"))} "$@"\n`);
  chmodSync(tar, 0o755);
  // Every program run, by its path, with how its input was given: none may read from a person.
  const ran = [];
  const run = (program, args, options) => {
    ran.push({ program, args });
    return runCaptured(program, args, options);
  };
  const dir = cutoutHome(home);
  /** Everything under REEL_KIT_HOME/tools whose name says it is half made or set aside. */
  const leftovers = () => (existsSync(join(dir, "..")) ? readdirSync(join(dir, "..")).filter((name) => /^cutout\.(new|old)$/.test(name)) : []);
  return { root, home, pin, fetch, fetched, tar, run, ran, dir, leftovers, set: (more = {}) => setUpCutout(home, { pin, tar, fetch, run, ...more }) };
}

describe("setUpCutout: the cutout set up with no one there", () => {
  it("downloads 256,093,792 bytes for the real pin, and gives itself thirty minutes", () => {
    assert.equal(cutoutDownloadBytes(), 175997641 + 80031905 + 64246);
    assert.equal(cutoutDownloadBytes(), 256093792);
    assert.equal(CUTOUT_MS, 30 * 60 * 1000);
    const w = world();
    assert.equal(cutoutDownloadBytes(w.pin), w.pin.cutout.model.bytes + w.pin.cutout.packages.reduce((n, p) => n + p.bytes, 0));
  });

  it("sets the cutout up, runs no program through `run` but the pinned tar, fetches nothing but the pin's addresses, and lets the Mac's worker lock go", async () => {
    const w = world();
    assert.deepEqual(await w.set(), { state: "done", why: "" });
    assert.equal(cutoutReady(w.home, w.pin), true);
    assert.deepEqual(w.fetched, [w.pin.cutout.model.url, ...w.pin.cutout.packages.map((p) => p.url)]);
    // Asks nothing and shows nothing: no program run through `run` but tar, each with nothing to read from (runCaptured gives none),
    // and no window. (On a Mac, placed starts /bin/cp -c itself, not through `run`, to clone each kept part: the head comment.)
    assert.deepEqual([...new Set(w.ran.map((r) => r.program))], [w.tar]);
    assert.ok(w.ran.every((r) => r.args[0] === "-xzf"));
    assert.deepEqual(w.leftovers(), []);
    assert.ok(!existsSync(workerLockOf(w.home)), "the worker lock is let go");
  });

  it("is fresh, and fetches nothing, when the cutout is already set up", async () => {
    const w = world();
    assert.equal((await w.set()).state, "done");
    const before = w.fetched.length;
    assert.deepEqual(await w.set(), { state: "fresh", why: CUTOUT_WHY.current });
    assert.equal(w.fetched.length, before);
  });

  it("is skipped, and changes nothing, with no Reel Kit set up, while an install runs or was left half way, or while a job holds the Mac", async () => {
    const none = world();
    rmSync(kitDir(none.home), { recursive: true });
    assert.deepEqual(await none.set(), { state: "skipped", why: CUTOUT_WHY.noKit });
    assert.deepEqual(none.fetched, []);

    const half = world();
    writeFileSync(installUnfinishedFile(half.home), "1.2.0\n");
    assert.deepEqual(await half.set(), { state: "skipped", why: CUTOUT_WHY.unfinished });
    assert.deepEqual(half.fetched, []);

    const busy = world();
    assert.ok(takeEpisodeLock(workerLockOf(busy.home), "reelkit --now start", () => true).taken);
    assert.deepEqual(await busy.set({ alive: () => true }), { state: "skipped", why: CUTOUT_WHY.busy });
    assert.deepEqual(busy.fetched, []);
    // A caller may hold the Mac's worker lock itself, and say so: then it runs under that lock, and leaves it held.
    assert.deepEqual(await busy.set({ alive: () => true, lockHeld: true }), { state: "done", why: "" });
    assert.ok(existsSync(workerLockOf(busy.home)), "the caller's lock is the caller's to let go");
  });

  it("stops at its time limit, leaves the cutout in use as it was, and nothing half made", async () => {
    const w = world();
    assert.equal((await w.set()).state, "done");
    const was = readFileSync(cutoutLayout(w.dir, w.pin).model, "utf8");
    // A new onnxruntime-node in the pin, whose download never ends by itself.
    const next = JSON.parse(JSON.stringify(w.pin));
    const url = next.cutout.packages[0].url.replace("1.21.1", "1.21.2");
    next.cutout.packages[0] = { ...next.cutout.packages[0], version: "1.21.2", url, sha256: sha("npm tarball onnxruntime-node 1.21.2") };
    const slow = world({ hang: [url] });
    const began = Date.now();
    const got = await setUpCutout(w.home, { pin: next, tar: w.tar, fetch: slow.fetch, run: w.run, timeoutMs: 300 });
    assert.deepEqual(got, { state: "failed", why: CUTOUT_WHY.timedOut });
    assert.ok(Date.now() - began < 5000, "it gave up at its limit");
    assert.equal(cutoutReady(w.home, w.pin), true, "the cutout in use is as it was");
    assert.equal(readFileSync(cutoutLayout(w.dir, w.pin).model, "utf8"), was);
    assert.deepEqual(w.leftovers(), []);
    assert.ok(!existsSync(workerLockOf(w.home)));
  });

  it("stops when it is told to, and leaves nothing: a Mac with no cutout still has none", async () => {
    const w = world({ hang: [PIN.cutout.packages[0].url] });
    const stop = new AbortController();
    const going = w.set({ signal: stop.signal });
    await new Promise((r) => setTimeout(r, 200));
    stop.abort();
    assert.deepEqual(await going, { state: "failed", why: CUTOUT_WHY.stopped });
    assert.ok(!existsSync(w.dir));
    assert.deepEqual(w.leftovers(), []);
    const already = new AbortController();
    already.abort();
    assert.deepEqual(await w.set({ signal: already.signal }), { state: "failed", why: CUTOUT_WHY.stopped });
  });

  it("never takes a part made before as installed, and the next run finishes cleanly", async () => {
    // A run killed while it built: a whole, stamped cutout in cutout.new, never swapped in.
    const built = world();
    assert.equal((await built.set()).state, "done");
    cpSync(built.dir, `${built.dir}.new`, { recursive: true });
    rmSync(built.dir, { recursive: true });
    assert.equal(cutoutReady(built.home, built.pin), false, "a cutout.new is never the cutout");
    assert.deepEqual(await built.set(), { state: "done", why: "" });
    assert.equal(cutoutReady(built.home, built.pin), true);
    assert.deepEqual(built.leftovers(), []);

    // A run killed in the middle of its swap: the cutout in use set aside as cutout.old, and nothing in its place yet.
    const swapped = world();
    assert.equal((await swapped.set()).state, "done");
    cpSync(swapped.dir, `${swapped.dir}.old`, { recursive: true });
    rmSync(swapped.dir, { recursive: true });
    assert.equal(cutoutReady(swapped.home, swapped.pin), false);
    assert.deepEqual(await swapped.set(), { state: "fresh", why: CUTOUT_WHY.current }, "the one set aside is put back, and it is whole");
    assert.equal(cutoutReady(swapped.home, swapped.pin), true);
    assert.deepEqual(swapped.leftovers(), []);

    // A run killed after its swap: the new cutout whole in place, the old one still set aside.
    const after = world();
    assert.equal((await after.set()).state, "done");
    cpSync(after.dir, `${after.dir}.old`, { recursive: true });
    assert.deepEqual(await after.set(), { state: "fresh", why: CUTOUT_WHY.current });
    assert.deepEqual(after.leftovers(), [], "the one set aside goes");

    // A model cut short, in a folder stamped as whole: never ready, and made again.
    const short = world();
    assert.equal((await short.set()).state, "done");
    writeFileSync(cutoutLayout(short.dir, short.pin).model, "a made-up");
    assert.equal(cutoutReady(short.home, short.pin), false);
    assert.deepEqual(await short.set(), { state: "done", why: "" });
    assert.equal(readFileSync(cutoutLayout(short.dir, short.pin).model, "utf8"), "a made-up cutout model");
  });

  it("fails in a fixed line and never throws: a download that isn't the pin's, a tar that fails, a fetch that throws, no home", async () => {
    const wrong = world();
    const fetch = (url, dest, options) => (url === wrong.pin.cutout.model.url ? (writeFileSync(dest, "not the model"), Promise.resolve({ code: 0 })) : wrong.fetch(url, dest, options));
    assert.deepEqual(await wrong.set({ fetch }), { state: "failed", why: CUTOUT_WHY.failed });
    assert.ok(!existsSync(wrong.dir));
    assert.deepEqual(wrong.leftovers(), []);

    const noTar = world();
    assert.deepEqual(await noTar.set({ tar: join(noTar.root, "no-tar") }), { state: "failed", why: CUTOUT_WHY.failed });
    assert.deepEqual(noTar.leftovers(), []);

    const throws = world();
    assert.deepEqual(await throws.set({ fetch: () => { throw new Error("a fault"); } }), { state: "failed", why: CUTOUT_WHY.failed });
    assert.deepEqual(throws.leftovers(), []);

    for (const home of [undefined, "", "relative/home"]) assert.deepEqual(await setUpCutout(home), { state: "skipped", why: CUTOUT_WHY.noKit });
    for (const line of Object.values(CUTOUT_WHY)) assert.ok(typeof line === "string" && !line.includes("\n") && !line.includes("/") && line.length < 200, line);
  });

  it("says that an install left half way is set right by itself on a laptop, by upkeep's quiet chore, and by the install run again from a chat on any Mac, as the update's refresh says it", () => {
    // The Mac Studio runs no upkeep, so there only a chat's install sets it right; a laptop's chore does so by itself while the shared
    // zip is in BRIMM Video (reel-kit-quiet.test.js: "sets right a Reel Kit install a chat's install left half way").
    for (const line of [CUTOUT_WHY.unfinished, REFRESH_WHY.unfinished]) {
      assert.match(line, /^A Reel Kit install was left half way: /);
      assert.match(line, /\ba laptop sets that right by itself while Reel Kit's zip is in BRIMM Video\b/);
      assert.match(line, /\bany Mac does when Reel Kit's install is run again from a chat\.$/);
      assert.doesNotMatch(line, /\bonly\b/);
      assert.ok(!line.includes("\n") && !line.includes("/") && line.length < 200, line);
    }
    assert.equal(CUTOUT_WHY.unfinished, REFRESH_WHY.unfinished);
  });
});

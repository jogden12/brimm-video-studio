// `reelkit install "<download>" [--yes]` and `reelkit status` (plan Task 6): her chat's way to take in a Reel Kit download she dragged in.
// edit.js is only the wiring (the command's body is reel-kit-commands.js); readDrop, installPlan and runInstall are the modules before it.
// Nothing real is run: the first half's detached start is written down (tests/episodes.js setup), and the detached half is run here, in
// this process, with a stand-in npm (a small node script, run by a /bin/sh line) and a fetch that serves nothing. Only node and /bin/sh run.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMMAND_NAMES, HELP, editMain } from "../edit.js";
import { UNSCOPED, gateFor } from "../gate.js";
import { PIN, binDir, folderFingerprint, kitDir, npxShim, pinFrom, reelKitHome, venvPython } from "../reel-kit.js";
import { INSTALL_WHY, STEP_IDS, sharedKitZip } from "../reel-kit-install.js";
import { EDIT_SAY, INSTALL_SAY, creditMarkFile, installLockFile, installResultFile, newPinOf } from "../reel-kit-commands.js";
import { workFolder } from "../settings.js";
import { takeEpisodeLock } from "../detached.js";
import { macLock, macWorkerFile, processStart } from "../reel-kit-worker.js";
import { isRunning } from "../run.js";
import { REEL_KIT_TRIES, readUpkeep, upkeepFile, writeUpkeep } from "../upkeep-record.js";
import { afterReelKit } from "../upkeep.js";
import { FOLDER, setup } from "./episodes.js";
import { episode } from "./phase4.js";
import { markReady } from "./reel-kit-ready.js";
import { ANSWERED, RAW } from "./workcopy-world.js";

const FIXTURE_KIT = fileURLToPath(new URL("./fixtures/reel-kit-1.2.0/kit", import.meta.url));
const NODE = process.execPath;
const q = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const INSTALLED = { mode: "installed", version: "1.4.2", build: 142, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "help@example.invalid", broken: false };
const NOT_YET = "Nothing is installed until Jason says yes.";
/** Nothing she reads holds a path, a flag or the name of a command. */
const PLAIN = /\/|--|\bnpx\b|\bnode\b|\bnpm\b|edit\.js|reelkit|\.json\b/;

const roots = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A Reel Kit download as the 1.2.0 one is laid out: a plugin folder with skills/reel-kit (the made-up kit) and its LICENSE beside
    skills/, in a Downloads folder of its own. `version` is written into the kit's VERSION. */
function download(t, { version = "1.2.0", name = `reel-kit-plugin-${version}`, hyperframes } = {}) {
  const at = join(t.dir, "Downloads", name);
  const kit = join(at, "skills", "reel-kit");
  mkdirSync(join(at, "skills"), { recursive: true });
  cpSync(FIXTURE_KIT, kit, { recursive: true });
  writeFileSync(join(kit, "VERSION"), `${version}\n`);
  if (hyperframes) writeFileSync(join(kit, "pipeline", "common.py"), readFileSync(join(kit, "pipeline", "common.py"), "utf8").replace("hyperframes@0.8.139", `hyperframes@${hyperframes}`));
  writeFileSync(join(at, "LICENSE"), "A made-up licence.\n");
  return { at, kit, fingerprint: folderFingerprint(kit) };
}

/** The pin of the version in use on the test's Mac: Studio's own, with the made-up 1.2.0 kit as the pinned one. */
function testPin(t) {
  const pin = JSON.parse(JSON.stringify(PIN));
  pin.fingerprint = download(t, { name: "pinned-kit" }).fingerprint;
  return pinFrom(JSON.stringify(pin));
}

/** A stand-in npm, as install.sh runs it: it puts a HyperFrames of the asked version, with the pin's integrity, where --prefix says. */
function npmStandIn(t) {
  const bin = join(t.dir, "stand-ins");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "npm.mjs"), `import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(bin, "npm.log"))}, JSON.stringify(args) + "\\n");
const prefix = args[args.indexOf("--prefix") + 1];
const pkg = join(prefix, "node_modules", "hyperframes");
mkdirSync(join(pkg, "bin"), { recursive: true });
writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "hyperframes", version: args.at(-1).replace("hyperframes@", "") }));
writeFileSync(join(prefix, "package-lock.json"), JSON.stringify({ packages: { "node_modules/hyperframes": { integrity: ${JSON.stringify(PIN.hyperframes.integrity)} } } }));
writeFileSync(join(pkg, "bin", "hyperframes.mjs"), "process.exit(0);\\n");
`);
  writeFileSync(join(bin, "npm"), `#!/bin/sh\nexec ${q(NODE)} ${q(join(bin, "npm.mjs"))} "$@"\n`);
  chmodSync(join(bin, "npm"), 0o755);
  return { npm: join(bin, "npm"), runs: () => (existsSync(join(bin, "npm.log")) ? readFileSync(join(bin, "npm.log"), "utf8").split("\n").filter(Boolean) : []) };
}

/** Run `reelkit <words…>` on the made-up Mac `t`: { code, said }. `build` is the Mac's build (dev mode unless given). */
async function reelkit(t, words, { build = { mode: "dev" }, reelKit = {}, env = {}, deps = {} } = {}) {
  const said = [];
  const code = await editMain(["reelkit", ...words], { ...t.ctx.deps, build, env, ...deps, reelKit: { pin: t.pin, ...reelKit }, say: (line) => said.push(line) });
  return { code, said };
}

/** The made-up Mac, with its test pin and a stand-in npm. */
function mac() {
  const t = setup();
  roots.push(t.dir);
  t.dir = realpathSync(t.dir);
  t.pin = testPin(t);
  t.npm = npmStandIn(t);
  t.programs = { node: NODE, npm: t.npm.npm, ffmpeg: "/nonexistent/ffmpeg", ffprobe: "/nonexistent/ffprobe", curl: "/nonexistent/curl" };
  // No download reaches the network: a fetch that serves nothing, and notes each ask.
  t.fetched = [];
  t.fetch = async (url) => {
    t.fetched.push(url);
    return { code: 22 };
  };
  return t;
}

/** Puts the npx a whole install leaves in Reel Kit's tools/bin: the one that asks Studio for HyperFrames inside a worker. */
function askingNpx(t) {
  mkdirSync(binDir(t.home), { recursive: true });
  writeFileSync(join(binDir(t.home), "npx"), npxShim({ node: NODE, cli: "/made/up/hyperframes.mjs", version: PIN.hyperframes.version }));
}

/** The detached half the first half started, run here: the argv after edit.js, with the stand-ins. */
async function runStarted(t, options = {}) {
  assert.equal(t.started.length, 1, "one detached run is started");
  const [cmd, args] = t.started.pop();
  assert.equal(cmd, NODE);
  assert.match(args[0], /tool\/edit\.js$/);
  assert.deepEqual(args.slice(1, 3), ["reelkit", "--now"]);
  return reelkit(t, args.slice(2), { reelKit: { programs: t.programs, fetch: t.fetch, keepAwake: () => {}, ...options.reelKit }, ...options });
}

/** Everything under a folder, by relative path: a file's SHA-256, a link's target, or "folder". {} when there is no folder. */
function snapshot(dir) {
  const seen = {};
  const walk = (at, rel) => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      const relPath = rel ? `${rel}/${name}` : name;
      const kind = lstatSync(path);
      if (kind.isSymbolicLink()) seen[relPath] = `-> ${readlinkSync(path)}`;
      else if (kind.isDirectory()) {
        seen[relPath] = "folder";
        walk(path, relPath);
      } else seen[relPath] = sha(readFileSync(path));
    }
  };
  if (existsSync(dir)) walk(dir, "");
  return seen;
}

describe("reelkit install", () => {
  it("prints the plan and installs nothing without --yes", async () => {
    const t = mac();
    const { at } = download(t);
    const home = snapshot(t.home);
    const r = await reelkit(t, ["install", at]);
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.equal(r.said.length, STEP_IDS.length + 1);
    assert.equal(r.said.at(-1), NOT_YET);
    assert.equal(r.said[0], "Reel Kit 1.2.0's files");
    assert.ok(r.said.includes("Reel Kit's own check"));
    assert.deepEqual(snapshot(t.home), home, "nothing is written in the home");
    assert.ok(!existsSync(workFolder(t.home)), "nothing is written in BRIMM Video Work");
    assert.deepEqual(t.started, [], "nothing is started");
    assert.deepEqual(t.npm.runs(), []);
  });

  it("takes away what a zip was unpacked into, without --yes and when it is refused", async () => {
    const t = mac();
    const zip = join(t.dir, "Downloads", "reel-kit.zip");
    mkdirSync(join(t.dir, "Downloads"), { recursive: true });
    writeFileSync(zip, Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60)]));
    const unzip = (from, into) => {
      mkdirSync(join(into, "reel-kit-plugin"), { recursive: true });
      cpSync(download(t, { name: "for-the-zip" }).at, join(into, "reel-kit-plugin"), { recursive: true });
    };
    const incoming = join(workFolder(t.home), ".toolchain", "incoming");
    const planned = await reelkit(t, ["install", zip], { reelKit: { unzip } });
    assert.equal(planned.said.at(-1), NOT_YET);
    assert.deepEqual(readdirSync(incoming), [], "the unpacked folder is taken away");
    const refused = await reelkit(t, ["install", zip], { build: INSTALLED, reelKit: { unzip } });
    assert.deepEqual(refused.said, [INSTALL_WHY.untested]);
    assert.deepEqual(readdirSync(incoming), [], "and so it is when the plan is refused");
  });

  it("on an installed Mac refuses a download that is not the pinned one, in one line", async () => {
    const t = mac();
    const { at } = download(t);
    for (const words of [["install", at], ["install", at, "--yes"]]) {
      const r = await reelkit(t, words, { build: INSTALLED });
      assert.deepEqual([r.code, r.said], [1, ["This Reel Kit hasn't been tested yet: ask Jason."]]);
    }
    assert.deepEqual(t.started, []);
    assert.ok(!existsSync(workFolder(t.home)));
  });

  it("refuses a path that isn't whole, and a download that isn't there, in one line each", async () => {
    const t = mac();
    const relative = await reelkit(t, ["install", "Downloads/reel-kit-plugin-1.2.0"]);
    assert.equal(relative.code, 1);
    assert.deepEqual(relative.said, [INSTALL_SAY.notWhole]);
    const gone = await reelkit(t, ["install", join(t.dir, "Downloads", "nothing here")]);
    assert.equal(gone.code, 1);
    assert.equal(gone.said.length, 1);
    const asked = await reelkit(t, ["install"]);
    assert.deepEqual([asked.code, asked.said], [2, [HELP]]);
    const more = await reelkit(t, ["install", join(t.dir, "a"), join(t.dir, "b")]);
    assert.deepEqual([more.code, more.said], [2, [HELP]]);
  });

  it("on the dev Mac installs a newer version beside the one in use and writes its pin", async () => {
    const t = mac();
    const { at, fingerprint } = download(t, { version: "1.3.0" });
    const planned = await reelkit(t, ["install", at]);
    assert.equal(planned.code, 0, planned.said.join("\n"));
    assert.ok(planned.said.includes("Python 3.12 for Reel Kit: kept for the version in use until this one is pinned"), planned.said.join("\n"));

    const started = await reelkit(t, ["install", at, "--yes"]);
    assert.equal(started.code, 0, started.said.join("\n"));
    assert.deepEqual(started.said, [INSTALL_SAY.started("1.3.0")]);
    const ran = await runStarted(t);
    assert.equal(ran.code, 0, ran.said.join("\n"));

    // Its KIT, and its own HyperFrames; nothing of the shared world.
    assert.equal(folderFingerprint(kitDir(t.home, "1.3.0")), fingerprint);
    assert.ok(!existsSync(reelKitHome(t.home)), "the venvs, tools and models are the version in use's, and are not touched");
    assert.equal(t.npm.runs().length, 1);
    assert.deepEqual(t.fetched, []);
    // Its pin, for Jason's pull request.
    const pinFile = join(workFolder(t.home), ".toolchain", "reel-kit-1.3.0.pin.json");
    const text = readFileSync(pinFile, "utf8");
    assert.ok(text.endsWith("}\n"));
    const pin = pinFrom(text);
    assert.equal(pin.version, "1.3.0");
    assert.equal(pin.fingerprint, fingerprint);
    assert.deepEqual(pin.hyperframes, t.pin.hyperframes);
    assert.deepEqual(pin.models, t.pin.models);
    assert.deepEqual(JSON.parse(text), newPinOf({ version: "1.3.0", fingerprint, hyperframes: "0.8.139", license: join(at, "LICENSE") }, t.pin));

    const status = await reelkit(t, ["status"]);
    assert.equal(status.code, 0);
    assert.ok(status.said.includes("Reel Kit 1.3.0 is installed beside 1.2.0. It is used once its pin is merged and its checks pass."), status.said.join("\n"));
    assert.ok(!existsSync(installLockFile(t.home)), "the lock is let go");
    assert.equal(JSON.parse(readFileSync(installResultFile(t.home), "utf8")).state, "done");
  });

  it("keeps using PIN.version after a newer one is installed beside it", async () => {
    const t = mac();
    const newer = download(t, { version: "1.3.0" });
    await reelkit(t, ["install", newer.at, "--yes"]);
    await runStarted(t);
    assert.ok(existsSync(kitDir(t.home, "1.3.0")));
    // The version in use is still the pin's: KIT is its folder, a download of it is planned whole, and the newer one is still only beside it.
    assert.equal(kitDir(t.home), join(workFolder(t.home), ".toolchain", "reel-kit-1.2.0"));
    const pinned = await reelkit(t, ["install", download(t).at]);
    assert.equal(pinned.code, 0, pinned.said.join("\n"));
    assert.ok(pinned.said.every((line) => !line.includes("kept for the version in use")), pinned.said.join("\n"));
    const again = await reelkit(t, ["install", download(t, { version: "1.3.0", name: "again" }).at]);
    assert.ok(again.said.includes("Reel Kit 1.3.0's files: here already"), again.said.join("\n"));
    assert.ok(again.said.includes("Reel Kit's own check: kept for the version in use until this one is pinned"), again.said.join("\n"));
  });

  it("refuses a newer version whose HyperFrames has no pin, in one line", async () => {
    const t = mac();
    const { at } = download(t, { version: "1.3.0", hyperframes: "0.9.1" });
    const r = await reelkit(t, ["install", at, "--yes"]);
    assert.deepEqual([r.code, r.said], [1, [INSTALL_WHY.hyperframes]]);
    assert.deepEqual(t.started, []);
  });

  it("runs one install at a time on this Mac, and says so", async () => {
    const t = mac();
    const { at } = download(t);
    mkdirSync(join(installLockFile(t.home), ".."), { recursive: true });
    assert.ok(takeEpisodeLock(installLockFile(t.home), "reelkit install", () => false).taken);
    // The lock above is this process's own, which is running.
    const r = await reelkit(t, ["install", at, "--yes"], { deps: { alive: () => true } });
    assert.deepEqual([r.code, r.said], [1, [INSTALL_SAY.already]]);
    assert.deepEqual(t.started, []);
    const status = await reelkit(t, ["status"], { deps: { alive: () => true } });
    assert.deepEqual(status.said, [INSTALL_SAY.atWork("", "")]);
    // The detached half finds the lock held, and writes nothing.
    const half = await reelkit(t, ["--now", "install", at], { deps: { alive: () => true }, reelKit: { programs: t.programs, fetch: t.fetch, keepAwake: () => {} } });
    assert.equal(half.code, 1);
    assert.ok(!existsSync(installResultFile(t.home)));
  });

  it("installs nothing while a Reel Kit job holds the Mac, and says so in one line", async () => {
    const t = mac();
    const { at } = download(t);
    mkdirSync(join(macLock(t.home), ".."), { recursive: true });
    const job = takeEpisodeLock(macLock(t.home), "reelkit edit", () => false);
    assert.ok(job.taken);
    // The lock above is this process's own, which is running.
    const r = await reelkit(t, ["install", at, "--yes"], { deps: { alive: () => true } });
    assert.deepEqual([r.code, r.said], [1, [INSTALL_SAY.busy]]);
    assert.deepEqual(t.started, []);
    for (const line of r.said) assert.doesNotMatch(line, PLAIN, line);
    // The detached half, had it been started, finds the Mac held too: nothing is installed, and status says why.
    const half = await reelkit(t, ["--now", "install", at], { deps: { alive: () => true }, reelKit: { programs: t.programs, fetch: t.fetch, keepAwake: () => {} } });
    assert.equal(half.code, 1);
    assert.ok(!existsSync(kitDir(t.home)));
    const status = await reelkit(t, ["status"], { deps: { alive: () => true } });
    assert.deepEqual(status.said, [INSTALL_SAY.failed("1.2.0"), INSTALL_SAY.busy]);
    // Its lock is let go: the Mac's is the job's still.
    assert.ok(!existsSync(installLockFile(t.home)));
    assert.equal(readFileSync(macLock(t.home), "utf8"), job.text);
  });

  it("stops what a dead runner left on the Mac, and takes its answers away, before it installs, as a job does (LEFT-1a)", { timeout: 60000 }, async () => {
    // A render whose runner died of a plain kill: its lock on the Mac, its group still running, named in the Mac's record, and its
    // answers left. The install takes the Mac's lock over: it must not change Reel Kit under what still runs on it.
    const t = mac();
    const { at } = download(t);
    mkdirSync(dirname(macLock(t.home)), { recursive: true });
    writeFileSync(macLock(t.home), JSON.stringify({ pid: 424242, command: "reelkit render", nonce: "n" }));
    const orphan = spawn("/bin/sleep", ["600"], { detached: true, stdio: "ignore" });
    try {
      writeFileSync(macWorkerFile(t.home), JSON.stringify({ pid: orphan.pid, start: processStart(orphan.pid), dir: join(t.home, "made up"), render: true, hf: [] }));
      const left = join(reelKitHome(t.home), "tools", "studio", "hf-answers", "abc123-reel-2-v1.render", "1");
      mkdirSync(left, { recursive: true });
      const alive = (pid) => pid !== 424242 && isRunning(pid);
      await reelkit(t, ["--now", "install", at], { deps: { alive }, reelKit: { programs: t.programs, fetch: t.fetch, keepAwake: () => {} } });
      for (let i = 0; i < 400 && isRunning(orphan.pid); i++) await new Promise((r) => setTimeout(r, 25));
      assert.ok(!isRunning(orphan.pid), "the dead runner's render was stopped");
      assert.ok(!existsSync(macWorkerFile(t.home)), "and its record taken away");
      assert.ok(!existsSync(dirname(left)), "its answers are taken away");
    } finally {
      try {
        process.kill(-orphan.pid, "SIGKILL");
      } catch {
        // gone
      }
    }
  });

  it("starts its detached half only for Studio, never for a chat", async () => {
    const t = mac();
    const { at } = download(t);
    const r = await reelkit(t, ["--now", "install", at], { env: { CLAUDECODE: "1" } });
    assert.equal(r.code, 2);
    assert.deepEqual(r.said, [HELP]);
    assert.ok(!existsSync(workFolder(t.home)));
  });

  it("says in status how a failed install ended, and its credit line once after READY", async () => {
    const t = mac();
    const none = await reelkit(t, ["status"]);
    assert.deepEqual([none.code, none.said], [0, [INSTALL_SAY.none]]);
    // A pinned install whose stand-in fetch serves nothing stops at its first download, and leaves the version in use as it was.
    await reelkit(t, ["install", download(t).at, "--yes"]);
    const ran = await runStarted(t);
    assert.equal(ran.code, 1);
    const failed = await reelkit(t, ["status"]);
    assert.equal(failed.code, 0);
    assert.ok(failed.said.includes(INSTALL_WHY.leftAsWas), failed.said.join("\n"));
    // A whole install's credit line is said once (with the npx that asks Studio in place, as a whole install leaves it).
    askingNpx(t);
    writeFileSync(installResultFile(t.home), JSON.stringify({ version: 1, state: "done", kit: "1.2.0", lines: ["Reel Kit's own check: done."], credit: "Reel Kit is part of a made-up course.", creditShown: false, leftOver: [] }));
    const first = await reelkit(t, ["status"]);
    assert.ok(first.said.includes("Reel Kit is part of a made-up course."), first.said.join("\n"));
    const second = await reelkit(t, ["status"]);
    assert.ok(!second.said.includes("Reel Kit is part of a made-up course."), second.said.join("\n"));
  });

  it("says Reel Kit needs setting up again, as a start does, while this Mac's npx is the old one that doesn't ask Studio", async () => {
    const t = mac();
    const done = { version: 1, state: "done", kit: "1.2.0", lines: ["Reel Kit's own check: done."], credit: "", creditShown: true, leftOver: [] };
    writeFileSync(installResultFile(t.home), JSON.stringify(done));
    // No npx at all, then one set up before RK21's option 1: it starts HyperFrames itself.
    const none = await reelkit(t, ["status"]);
    assert.deepEqual([none.code, none.said], [0, [INSTALL_SAY.again("1.2.0")]]);
    mkdirSync(binDir(t.home), { recursive: true });
    writeFileSync(join(binDir(t.home), "npx"), `#!/bin/sh\nexec /made/up/node /made/up/hyperframes.mjs "$@"\n`);
    const old = await reelkit(t, ["status"]);
    assert.deepEqual(old.said, [INSTALL_SAY.again("1.2.0")]);
    for (const line of old.said) assert.doesNotMatch(line, PLAIN, line);
    // The npx that asks Studio: set up.
    askingNpx(t);
    const now = await reelkit(t, ["status"]);
    assert.deepEqual(now.said, [INSTALL_SAY.done("1.2.0"), "Reel Kit's own check: done."]);
  });

  it("says how far the quiet set-up has got, and an edit asked meanwhile is told it is being set up", async () => {
    // The made-up episode, answered as a raw wide recording, on a Mac whose Reel Kit upkeep's quiet chore is setting up, a part at a
    // time: the chore writes no install result, only upkeep's record.
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    const record = (reelKit) => writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: { stage: "hyperframes", state: "done", done: 4, total: 11, failures: 0, at: "2026-12-05T14:00:00.000Z", build: 142, ...reelKit } });
    const status = async (build) => {
      const r = await reelkit(t, ["status"], build ? { build } : {});
      assert.equal(r.code, 0);
      return r.said;
    };
    const edit = () => reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);

    // No install's lock, Reel Kit not ready, and four of its eleven parts set up: the status says so, and an edit is told it is being
    // set up, with nothing started.
    record({});
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 4, 11)]);
    let r = await edit();
    assert.deepEqual([r.code, r.said, t.started], [1, [EDIT_SAY.settingUp], []]);
    // A part that failed, to be tried again, is still under way.
    record({ state: "failed", stage: "models", done: 6 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 6, 11)]);

    // Stale: a file it needs is no longer the one the pin names, so it waits for a newer build, and is never said to be under way.
    // Asked on the record's own build, 142, since a stale record is that build's only (review5 MG-2).
    record({ state: "stale", stage: "models", done: 6, total: 11 });
    assert.deepEqual(await status(INSTALLED), [INSTALL_SAY.stale(PIN.version)]);
    r = await edit();
    assert.deepEqual([r.code, r.said, t.started], [1, [EDIT_SAY.notSetUp], []]);

    // Whole, and set up by the chore: no install result, and Reel Kit ready. Upkeep's record keeps when the chore found it whole
    // (wholeAt), as afterReelKit writes it.
    mkdirSync(dirname(venvPython(t.home)), { recursive: true });
    writeFileSync(venvPython(t.home), "#!/bin/sh\n");
    markReady(t.home);
    record({ state: "fresh", stage: "", done: 11, total: 11, wholeAt: "2026-12-05T14:00:00.000Z" });
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);

    // A chat's install whose result is older than the chore's finding Reel Kit whole is not said as if it were still so: one that
    // failed on a download, one that died while at work, and one that ended without its cutout (CI-6) before the chore set the
    // cutout up, whose credit line is still said once. A result written after the chore's finding is said as before.
    const whole = Date.parse("2026-12-05T14:00:00.000Z");
    const chat = { version: 1, command: "reelkit install", kit: "1.2.0", started: whole - 7200000, pid: 4242 };
    const left = (result) => writeFileSync(installResultFile(t.home), JSON.stringify({ ...chat, ...result }));
    const failedChat = { state: "failed", ended: whole - 3600000, lines: [INSTALL_WHY.notFetched("Reel Kit's Python"), INSTALL_WHY.leftAsWas], credit: "", leftOver: [] };
    left(failedChat);
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    left({ state: "at work", step: "Reel Kit's Python" });
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    // Nor after a later run that did not look, on a new build (busy: its record keeps 11 of 11; on the record's own build such a run
    // leaves the record as it was), or whose bin failed with every part here: the record keeps when the chore last found Reel Kit whole.
    left(failedChat);
    for (const later of [{ state: "skipped", reason: "busy", stage: "" }, { state: "failed", reason: "failing", stage: "bin", failures: 1 }]) {
      record({ ...later, done: 11, total: 11, at: "2026-12-05T15:00:00.000Z", wholeAt: "2026-12-05T14:00:00.000Z" });
      assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)], later.state);
    }
    record({ state: "done", stage: "cutout", done: 11, total: 11, wholeAt: "2026-12-05T14:00:00.000Z" });
    left({ state: "done", ended: whole - 3600000, lines: ["Reel Kit's own check: done.", INSTALL_WHY.withoutCutout], credit: "Reel Kit is part of a made-up course.", creditShown: false, leftOver: [] });
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version), "Reel Kit is part of a made-up course."]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    left({ state: "failed", ended: whole + 3600000, lines: [INSTALL_SAY.busy], credit: "", leftOver: [] });
    assert.deepEqual(await status(), [INSTALL_SAY.failed("1.2.0"), INSTALL_SAY.busy]);
    rmSync(installResultFile(t.home));

    // No zip in BRIMM Video (nothing to set up: a total of 0), and Reel Kit not ready: as before.
    rmSync(venvPython(t.home));
    record({ state: "skipped", stage: "", done: 0, total: 0 });
    assert.deepEqual(await status(), [INSTALL_SAY.none]);
    r = await edit();
    assert.deepEqual([r.code, r.said, t.started], [1, [EDIT_SAY.notSetUp], []]);

    for (const line of [INSTALL_SAY.quiet(PIN.version, 4, 11), INSTALL_SAY.stale(PIN.version)]) assert.doesNotMatch(line, PLAIN, line);
  });

  it("says when the quiet set-up can't go on by itself, and an edit asked meanwhile is told to ask Jason", async () => {
    // The made-up episode on a Mac whose Reel Kit upkeep's quiet chore is setting up: what she hears comes from upkeep's record, as
    // upkeep writes it from each of the chore's answers (afterReelKit), a quiet run apart.
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got) => {
      now += 900000;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build: 142 }, now) });
    };
    const status = async () => {
      const r = await reelkit(t, ["status"]);
      assert.equal(r.code, 0);
      return r.said;
    };
    const edit = async () => {
      const r = await reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
      assert.deepEqual(t.started, []);
      return [r.code, r.said];
    };
    const v = PIN.version;

    // Too little free room before the first part (every quiet run then waits at the kit, 0 of 11): nothing is set up, so she hears that
    // Reel Kit needs more free room before it can be set up, and to ask Jason, never that it is set up part way; an edit is told Reel Kit
    // isn't set up.
    chore({ state: "waiting", reason: "room", stage: "kit", done: 0, total: 11 });
    assert.deepEqual(await status(), [`Reel Kit ${v} needs more free room on this Mac before it can be set up: ask Jason.`]);
    assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]]);

    // Room freed: seven parts of eleven set up, then a download cut by its time, then one stopped from outside: it goes on, so it is
    // being set up.
    chore({ state: "done", stage: "models", done: 7, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 7, 11)]);
    chore({ state: "waiting", reason: "slice", stage: "whisper", done: 7, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 7, 11)]);
    assert.deepEqual(await edit(), [1, [EDIT_SAY.settingUp]]);
    chore({ state: "waiting", reason: "stopped", stage: "whisper", done: 7, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 7, 11)]);

    // Then too little room for the next part: she hears how far it got, that it needs more free room, and to ask Jason; an edit is told
    // Reel Kit isn't set up, never that it is being set up.
    chore({ state: "done", stage: "whisper", done: 8, total: 11 });
    chore({ state: "waiting", reason: "room", stage: "bin", done: 8, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.room(v, 8, 11)]);
    assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]]);
    // A run that was busy, or came while the app was being updated, did not look: the record is still the wait's, so she still hears
    // that it needs more free room, and an edit is still told Reel Kit isn't set up.
    for (const got of [{ state: "skipped", reason: "busy" }, { state: "skipped", reason: "updating" }]) {
      chore(got);
      assert.deepEqual(await status(), [INSTALL_SAY.room(v, 8, 11)], got.reason);
      assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]], got.reason);
    }

    // Room freed, and on it goes; then Reel Kit's own check fails at every try. Under REEL_KIT_TRIES in a row it is still being set up;
    // at REEL_KIT_TRIES, she hears it couldn't be set up by itself, and to ask Jason, and so does an edit; a run that was busy meanwhile
    // did not look, and changes nothing.
    chore({ state: "done", stage: "bin", done: 9, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 9, 11)]);
    for (let tries = 1; tries < REEL_KIT_TRIES; tries++) {
      chore({ state: "failed", reason: "failing", stage: "final", done: 9, total: 11 });
      assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 9, 11)], `${tries}`);
      assert.deepEqual(await edit(), [1, [EDIT_SAY.settingUp]], `${tries}`);
    }
    chore({ state: "failed", reason: "failing", stage: "final", done: 9, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.stuck(v, 9, 11)]);
    assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]]);
    chore({ state: "skipped", reason: "busy" });
    assert.deepEqual(await status(), [INSTALL_SAY.stuck(v, 9, 11)]);

    // A run while the app was being updated did not look either: the record is the last look's, so it is still being set up.
    chore({ state: "done", stage: "final", done: 10, total: 11 });
    chore({ state: "skipped", reason: "updating" });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 10, 11)]);

    // Jason takes the zip away (the switch off), or puts one there that will not do: she hears Reel Kit isn't set up, and an edit is
    // told so, never that it is being set up.
    for (const got of [{ state: "skipped", reason: "noKit" }, { state: "failed", reason: "refused" }]) {
      chore({ state: "done", stage: "kit", done: 4, total: 11 });
      assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 4, 11)], got.reason);
      chore(got);
      assert.deepEqual(await status(), [INSTALL_SAY.none], got.reason);
      assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]], got.reason);
    }

    // With Reel Kit ready and only the cutout to come after its own check (10 of 11), a wait for room or a cutout that fails at every
    // try is still being set up: Reel Kit's edits run meanwhile.
    mkdirSync(dirname(venvPython(t.home)), { recursive: true });
    writeFileSync(venvPython(t.home), "#!/bin/sh\n");
    markReady(t.home);
    chore({ state: "waiting", reason: "room", stage: "cutout", done: 10, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 10, 11)]);
    for (let tries = 0; tries < REEL_KIT_TRIES; tries++) chore({ state: "failed", reason: "failing", stage: "cutout", done: 10, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(v, 10, 11)]);

    for (const line of [INSTALL_SAY.room(v, 0, 11), INSTALL_SAY.room(v, 8, 11), INSTALL_SAY.stuck(v, 9, 11)]) assert.doesNotMatch(line, PLAIN, line);
    assert.equal(INSTALL_SAY.room("1.2.0", 0, 11), "Reel Kit 1.2.0 needs more free room on this Mac before it can be set up: ask Jason.");
    assert.equal(INSTALL_SAY.room("1.2.0", 8, 11), "Reel Kit 1.2.0 is set up part way on this Mac (8 of 11 parts) and needs more free room on it to go on: ask Jason.");
    assert.equal(INSTALL_SAY.stuck("1.2.0", 9, 11), "Reel Kit 1.2.0 couldn't be set up by itself on this Mac (9 of 11 parts are done): ask Jason.");
  });

  it("counts a new build's failed tries afresh: its first failure is still being set up, not that it couldn't be set up by itself", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    // Upkeep's record as upkeep writes it from each of the chore's answers (afterReelKit), an hour apart, on the build given.
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got, build) => {
      now += 3600000;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build }, now) });
    };
    const status = async () => {
      const r = await reelkit(t, ["status"]);
      assert.equal(r.code, 0);
      return r.said;
    };
    const failed = { state: "failed", reason: "failing", stage: "final", done: 9, total: 11 };
    // Reel Kit's own check fails at every try on build 6: after REEL_KIT_TRIES in a row, she hears it couldn't be set up by itself.
    for (let tries = 0; tries < REEL_KIT_TRIES; tries++) chore(failed, 6);
    assert.deepEqual(await status(), [INSTALL_SAY.stuck(PIN.version, 9, 11)]);
    // Build 7 is tried at once and fails once: one failure in a row on it, so it is still being set up, and an edit is told so.
    chore(failed, 7);
    assert.equal(readUpkeep(t.home).reelKit.failures, 1);
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 9, 11)]);
    const r = await reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, t.started], [1, [EDIT_SAY.settingUp], []]);
  });

  it("says how far the quiet set-up has got after failures from before the chore looked, never that Reel Kit isn't set up, and after three, that it couldn't be set up by itself", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    // Upkeep's record as upkeep writes it from each of the chore's answers (afterReelKit), an hour apart, on one build.
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got) => {
      now += 3600000;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build: 142 }, now) });
    };
    const status = async () => {
      const r = await reelkit(t, ["status"]);
      assert.equal(r.code, 0);
      return r.said;
    };
    const edit = async () => {
      const r = await reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
      assert.deepEqual(t.started, []);
      return [r.code, r.said];
    };
    // Five parts of twelve set up.
    chore({ state: "done", stage: "mp", done: 5, total: 12 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 5, 12)]);
    // Then failures from before the chore looked (failed, failing, 0 of 0: QUIET_WHY.failed's fault before its locks, a fault in the
    // chore, or a stop of what a dead Reel Kit job left that threw), which learned nothing of how far it has got: under REEL_KIT_TRIES
    // in a row it is still being set up, 5 of 12, and an edit is told so.
    const early = { state: "failed", reason: "failing", stage: "", done: 0, total: 0 };
    for (let tries = 1; tries < REEL_KIT_TRIES; tries++) {
      chore(early);
      assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 5, 12)], `${tries}`);
      assert.deepEqual(await edit(), [1, [EDIT_SAY.settingUp]], `${tries}`);
    }
    // At REEL_KIT_TRIES in a row she hears, word for word, that it couldn't be set up by itself, how far it got, and to ask Jason; an
    // edit is told Reel Kit isn't set up.
    chore(early);
    assert.equal(readUpkeep(t.home).reelKit.failures, REEL_KIT_TRIES);
    assert.deepEqual(await status(), [INSTALL_SAY.stuck(PIN.version, 5, 12)]);
    assert.deepEqual(await status(), [`Reel Kit ${PIN.version} couldn't be set up by itself on this Mac (5 of 12 parts are done): ask Jason.`]);
    assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]]);
  });

  it("says Reel Kit couldn't be set up by itself after three failures before the chore's first part, never that it hasn't been set up from a download", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    // Upkeep's record as upkeep writes it from each of the chore's answers (afterReelKit), an hour apart, on this Mac's build, 142.
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got, build = 142) => {
      now += 3600000;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build }, now) });
    };
    const status = async () => {
      const r = await reelkit(t, ["status"], { build: INSTALLED });
      assert.equal(r.code, 0);
      return r.said;
    };
    const edit = async () => {
      const r = await reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"], { build: INSTALLED });
      assert.deepEqual(t.started, []);
      return [r.code, r.said];
    };
    const early = { state: "failed", reason: "failing", stage: "", done: 0, total: 0 };
    for (const before of [null, { state: "skipped", reason: "noKit" }]) {
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: null });
      if (before) chore(before);
      // Under REEL_KIT_TRIES failures in a row from before the chore looked, at 0 of 0: as today.
      for (let tries = 1; tries < REEL_KIT_TRIES; tries++) {
        chore(early);
        assert.deepEqual(await status(), [INSTALL_SAY.none], `${tries}`);
      }
      // At REEL_KIT_TRIES: failed, 0 of 0, three failures, held for a day. She hears, word for word, that it couldn't be set up by
      // itself, and to ask Jason; an edit is told Reel Kit isn't set up.
      chore(early);
      assert.deepEqual(readUpkeep(t.home).reelKit.failures, REEL_KIT_TRIES);
      assert.deepEqual(await status(), [INSTALL_SAY.stuck(PIN.version, 0, 0)]);
      assert.deepEqual(await status(), [`Reel Kit ${PIN.version} couldn't be set up by itself on this Mac: ask Jason.`]);
      assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]]);
    }
    // Such a record of another build than this Mac's is as today: the chore tries the new build at once.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: null });
    for (let tries = 1; tries <= REEL_KIT_TRIES; tries++) chore(early, 141);
    assert.deepEqual(await status(), [INSTALL_SAY.none]);
    // A zip in BRIMM Video that will not do, refused REEL_KIT_TRIES times in a row on this build (failed, refused, 0 of 0), needs Jason
    // too, as the release session ruled: under three, Reel Kit isn't set up; at three, the same stuck line, and an edit hears that Reel
    // Kit isn't set up.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: null });
    for (let tries = 1; tries < REEL_KIT_TRIES; tries++) {
      chore({ state: "failed", reason: "refused" });
      assert.deepEqual(await status(), [INSTALL_SAY.none], `refused ${tries}`);
    }
    chore({ state: "failed", reason: "refused" });
    assert.deepEqual([readUpkeep(t.home).reelKit.reason, readUpkeep(t.home).reelKit.failures], ["refused", REEL_KIT_TRIES]);
    assert.deepEqual(await status(), [`Reel Kit ${PIN.version} couldn't be set up by itself on this Mac: ask Jason.`]);
    assert.deepEqual(await edit(), [1, [EDIT_SAY.notSetUp]]);
    assert.equal(INSTALL_SAY.stuck("1.2.0", 0, 0), "Reel Kit 1.2.0 couldn't be set up by itself on this Mac: ask Jason.");
    assert.doesNotMatch(INSTALL_SAY.stuck("1.2.0", 0, 0), PLAIN);
  });

  it("says a ready Reel Kit is set up when only its cutout waits for a newer Studio, and a chat install newer than a stale record in its own words", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    // Upkeep's record as upkeep writes it from each of the chore's answers (afterReelKit), an hour apart, on one build.
    const HOUR = 3600000;
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got) => {
      now += HOUR;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, credit: "", ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build: 142 }, now) });
    };
    // Asked on the record's own build, as a laptop on that build asks it: a stale record is this build's (review5 MG-2).
    const status = async () => {
      const r = await reelkit(t, ["status"], { build: INSTALLED });
      assert.equal(r.code, 0);
      return r.said;
    };
    const ready = () => {
      mkdirSync(dirname(venvPython(t.home)), { recursive: true });
      writeFileSync(venvPython(t.home), "#!/bin/sh\n");
      markReady(t.home);
    };
    const CREDIT = "Reel Kit is part of a made-up course.";
    const v = PIN.version;

    // (a) Reel Kit ready; the final stage done at 10 of 11 with its credit line, then the cutout stale at 10 of 11 (the host serves other
    // bytes): the chore holds for the rest of the build. She hears that Reel Kit is set up, that only its cutout waits for a newer
    // Studio, and the record's credit line once; never that Reel Kit waits for a newer Studio and to ask Jason.
    ready();
    chore({ state: "done", stage: "final", done: 10, total: 11, credit: CREDIT });
    chore({ state: "stale", stage: "cutout", done: 10, total: 11 });
    assert.deepEqual([readUpkeep(t.home).reelKit.state, readUpkeep(t.home).reelKit.credit], ["stale", CREDIT]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(v), INSTALL_SAY.cutoutStale, CREDIT]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(v), INSTALL_SAY.cutoutStale]);

    // Not ready, a stage before the cutout stale, and no install result: as before, it waits for a newer Studio.
    rmSync(venvPython(t.home));
    chore({ state: "stale", stage: "models", done: 6, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.stale(v)]);

    // (b) Then a chat install, newer than the stale record, ended done: what it says, not the record's.
    const chat = { version: 1, command: "reelkit install", kit: "1.2.0", started: now + HOUR / 2, ended: now + HOUR, pid: 4242, credit: "", creditShown: true, leftOver: [] };
    const left = (result) => writeFileSync(installResultFile(t.home), JSON.stringify({ ...chat, ...result }));
    ready();
    left({ state: "done", lines: ["Reel Kit's own check: done."] });
    assert.deepEqual(await status(), [INSTALL_SAY.done("1.2.0"), "Reel Kit's own check: done."]);
    // (b') One that ended done without its cutout: this build's chore does not run again, so she hears that only the cutout waits for a
    // newer Studio, never that it is set up later, by itself.
    left({ state: "done", lines: ["Reel Kit's own check: done.", INSTALL_WHY.withoutCutout] });
    assert.deepEqual(await status(), [INSTALL_SAY.done("1.2.0"), "Reel Kit's own check: done.", INSTALL_SAY.cutoutStale]);
    // An install result older than the stale record, with Reel Kit not ready, is not said over it.
    rmSync(venvPython(t.home));
    left({ state: "failed", started: now - 2 * HOUR, ended: now - HOUR, lines: [INSTALL_WHY.leftAsWas] });
    assert.deepEqual(await status(), [INSTALL_SAY.stale(v)]);

    assert.equal(INSTALL_SAY.cutoutStale, "Only Reel Kit's cutout waits for a newer BRIMM Video Studio, so Reel Kit works without it for now.");
    assert.doesNotMatch(INSTALL_SAY.cutoutStale, PLAIN);
  });

  it("says a ready Reel Kit is set up when a part other than its cutout waits for a newer Studio, and the record's credit once", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    // Upkeep's record as upkeep writes it from each of the chore's answers (afterReelKit), an hour apart, on one build.
    const HOUR = 3600000;
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got) => {
      now += HOUR;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, credit: "", ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build: 142 }, now) });
    };
    // Asked on the record's own build, as a laptop on that build asks it: a stale record is this build's (review5 MG-2).
    const status = async () => {
      const r = await reelkit(t, ["status"], { build: INSTALLED });
      assert.equal(r.code, 0);
      return r.said;
    };
    const CREDIT = "Reel Kit is part of a made-up course.";
    const v = PIN.version;
    // Reel Kit ready (reelKitReady); the final stage done with its credit line, then the models stale, as quietMissing finds a model
    // wrong on a Mac that reelKitReady calls ready. She hears that Reel Kit is set up, that one part waits for a newer Studio, and the
    // record's credit line once; never that Reel Kit waits for a newer Studio and to ask Jason.
    mkdirSync(dirname(venvPython(t.home)), { recursive: true });
    writeFileSync(venvPython(t.home), "#!/bin/sh\n");
    markReady(t.home);
    chore({ state: "done", stage: "final", done: 11, total: 11, credit: CREDIT });
    chore({ state: "stale", stage: "models", done: 10, total: 11 });
    assert.equal(readUpkeep(t.home).reelKit.state, "stale");
    assert.deepEqual(await status(), [INSTALL_SAY.done(v), INSTALL_SAY.partStale, CREDIT]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(v), INSTALL_SAY.partStale]);
    // Not ready, the same stage stale: as before, it waits for a newer Studio.
    rmSync(venvPython(t.home));
    assert.deepEqual(await status(), [INSTALL_SAY.stale(v)]);

    assert.equal(INSTALL_SAY.partStale, "One part of Reel Kit waits for a newer BRIMM Video Studio, and Reel Kit works as it is for now.");
    assert.doesNotMatch(INSTALL_SAY.partStale, PLAIN);
  });

  // A stale record holds the chore only for the build that wrote it: a new build tries again (upkeep.js reelKitDue). Until its next
  // quiet run, status on the new build says what it said before the stale lines, never that something waits for a newer Studio
  // (review5 MG-2).
  it("says a stale record of another build as status said before its stale lines", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    // Upkeep's record as upkeep writes it from each of the chore's answers (afterReelKit), an hour apart, on build 141; status is
    // asked on build 142 (INSTALLED).
    const HOUR = 3600000;
    let now = Date.parse("2026-12-05T14:00:00.000Z");
    const chore = (got) => {
      now += HOUR;
      const answer = { stage: "", reason: "", done: 0, total: 0, code: null, credit: "", ...got };
      writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: afterReelKit(readUpkeep(t.home).reelKit, answer, { build: 141 }, now) });
    };
    const status = async () => {
      const r = await reelkit(t, ["status"], { build: INSTALLED });
      assert.equal(r.code, 0);
      return r.said;
    };
    const ready = () => {
      mkdirSync(dirname(venvPython(t.home)), { recursive: true });
      writeFileSync(venvPython(t.home), "#!/bin/sh\n");
      markReady(t.home);
    };
    const v = PIN.version;
    // Reel Kit ready, the cutout stale on build 141, no install result: set up, as before, and no word of a newer Studio.
    ready();
    chore({ state: "done", stage: "final", done: 10, total: 11 });
    chore({ state: "stale", stage: "cutout", done: 10, total: 11 });
    assert.deepEqual([readUpkeep(t.home).reelKit.state, readUpkeep(t.home).reelKit.build], ["stale", 141]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(v)]);
    // A part other than the cutout stale on build 141, Reel Kit ready: set up, as before.
    chore({ state: "stale", stage: "models", done: 10, total: 11 });
    assert.deepEqual(await status(), [INSTALL_SAY.done(v)]);
    // Not ready, no install result: not set up, as before, never that it waits for a newer Studio and to ask Jason.
    rmSync(venvPython(t.home));
    assert.deepEqual(await status(), [INSTALL_SAY.none]);
    // A chat install, newer than the record, that ended done without its cutout: its own lines, the cutout's as it is (set up later,
    // by itself, which the new build's chore does).
    const chat = { version: 1, command: "reelkit install", kit: "1.2.0", started: now + HOUR / 2, ended: now + HOUR, pid: 4242, credit: "", creditShown: true, leftOver: [] };
    const left = (result) => writeFileSync(installResultFile(t.home), JSON.stringify({ ...chat, ...result }));
    ready();
    left({ state: "done", lines: ["Reel Kit's own check: done.", INSTALL_WHY.withoutCutout] });
    assert.deepEqual(await status(), [INSTALL_SAY.done("1.2.0"), "Reel Kit's own check: done.", INSTALL_WHY.withoutCutout]);
    // One older than the record, with Reel Kit not ready: said in its own words, as before, not held under the record.
    rmSync(venvPython(t.home));
    left({ state: "failed", started: now - 2 * HOUR, ended: now - HOUR, lines: [INSTALL_WHY.leftAsWas] });
    assert.deepEqual(await status(), [INSTALL_SAY.failed("1.2.0"), INSTALL_WHY.leftAsWas]);
  });

  it("says a chat install that ended after the quiet set-up's last record in its own words, not the record's", async () => {
    const { t } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" } });
    roots.push(t.dir);
    t.pin = testPin(t);
    const T1 = Date.parse("2026-12-05T14:00:00.000Z");
    const HOUR = 3600000;
    const record = (reelKit) => writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: { stage: "models", state: "done", reason: "", done: 6, total: 11, failures: 0, at: new Date(T1).toISOString(), build: 142, wholeAt: null, credit: "", ...reelKit } });
    const status = async () => {
      const r = await reelkit(t, ["status"]);
      assert.equal(r.code, 0);
      return r.said;
    };
    const chat = { version: 1, command: "reelkit install", kit: "1.2.0", started: T1 + HOUR / 2, pid: 4242, credit: "", creditShown: true, leftOver: [] };
    const left = (result) => writeFileSync(installResultFile(t.home), JSON.stringify({ ...chat, ...result }));

    // The chore's record at T1: six of eleven parts, under way.
    record({});
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 6, 11)]);
    // A chat install set Reel Kit up whole at T2, after it: its own words, not that it is being set up, until the chore writes again.
    mkdirSync(dirname(venvPython(t.home)), { recursive: true });
    writeFileSync(venvPython(t.home), "#!/bin/sh\n");
    markReady(t.home);
    left({ state: "done", ended: T1 + HOUR, lines: ["Reel Kit's own check: done."] });
    assert.deepEqual(await status(), [INSTALL_SAY.done("1.2.0"), "Reel Kit's own check: done."]);
    // A record written after the install's result is the newer, and is said.
    record({ at: new Date(T1 + 2 * HOUR).toISOString(), stage: "cutout", state: "waiting", reason: "slice", done: 10 });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 10, 11)]);

    // So too for a record that can't go on by itself: a wait for room at T1, then a chat install that failed at T2 is said in its own
    // words, and an edit is told Reel Kit isn't set up.
    rmSync(venvPython(t.home));
    record({ state: "waiting", reason: "room", stage: "bin", done: 8 });
    left({ state: "failed", ended: T1 + HOUR, lines: [INSTALL_WHY.notFetched("Reel Kit's Python"), INSTALL_WHY.leftAsWas] });
    assert.deepEqual(await status(), [INSTALL_SAY.failed("1.2.0"), INSTALL_WHY.notFetched("Reel Kit's Python"), INSTALL_WHY.leftAsWas]);
    let r = await reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, t.started], [1, [EDIT_SAY.notSetUp], []]);
    // And for one that was going on: the failed install is what she hears, so an edit is told Reel Kit isn't set up, as status's words
    // ask her to drag the download in again, never that it is being set up.
    record({});
    assert.deepEqual(await status(), [INSTALL_SAY.failed("1.2.0"), INSTALL_WHY.notFetched("Reel Kit's Python"), INSTALL_WHY.leftAsWas]);
    r = await reelkit(t, ["start", FOLDER, "reel", "2", "--mode", "hifi", "--yes"]);
    assert.deepEqual([r.code, r.said, t.started], [1, [EDIT_SAY.notSetUp], []]);
    // A result with no time can't be put before or after the record: it is said, as wholeSince says one.
    left({ state: "failed", ended: undefined, started: undefined, lines: [INSTALL_SAY.busy] });
    assert.deepEqual(await status(), [INSTALL_SAY.failed("1.2.0"), INSTALL_SAY.busy]);
  });

  it("says, while upkeep's quiet chore holds Reel Kit's install lock, how far the chore has got, never an old chat install's version or step", async () => {
    const t = mac();
    const live = { deps: { alive: () => true } };
    const status = async () => {
      const r = await reelkit(t, ["status"], live);
      assert.equal(r.code, 0);
      return r.said;
    };
    // A chat install of another version, killed at its models step long ago, left its result at work.
    const step = "Reel Kit's tracking and depth models";
    mkdirSync(dirname(installResultFile(t.home)), { recursive: true });
    writeFileSync(installResultFile(t.home), JSON.stringify({ version: 1, command: "reelkit install", state: "at work", step, kit: "1.1.0", started: Date.parse("2026-12-01T10:00:00.000Z"), pid: 4242 }));
    // The chore holds the install lock for one of its stages (the lock is this process's own, which is running).
    const held = takeEpisodeLock(installLockFile(t.home), "reelkit quiet", () => false);
    assert.ok(held.taken);
    // Before its first record: Reel Kit at work, the version the pin names, and no step.
    assert.deepEqual(await status(), [INSTALL_SAY.atWork(PIN.version, "")]);
    // With its record under way: how far it has got.
    const at = "2026-12-05T14:00:00.000Z";
    const reelKit = { stage: "models", state: "done", reason: "", done: 6, total: 11, failures: 0, at, build: 142, wholeAt: null, credit: "" };
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 6, 11)]);
    // With its record whole and Reel Kit not ready (this Mac has none): at work, the version the pin names.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: { ...reelKit, stage: "", state: "fresh", done: 11, wholeAt: at } });
    assert.deepEqual(await status(), [INSTALL_SAY.atWork(PIN.version, "")]);
    // A chat install's own run keeps its result's version and step.
    rmSync(installLockFile(t.home));
    assert.ok(takeEpisodeLock(installLockFile(t.home), "reelkit install", () => false).taken);
    assert.deepEqual(await status(), [INSTALL_SAY.atWork("1.1.0", step)]);
    rmSync(installLockFile(t.home));
  });

  it("says Reel Kit is set up, never that it is being set up, while upkeep's quiet chore looks a ready Reel Kit over under its install lock", async () => {
    const t = mac();
    const live = { deps: { alive: () => true } };
    const status = async () => {
      const r = await reelkit(t, ["status"], live);
      assert.equal(r.code, 0);
      for (const line of r.said) assert.doesNotMatch(line, /being set up/, line);
      return r.said;
    };
    // Reel Kit set up whole, as a whole install leaves it.
    mkdirSync(dirname(venvPython(t.home)), { recursive: true });
    writeFileSync(venvPython(t.home), "#!/bin/sh\n");
    markReady(t.home);
    // The chore holds the install lock for its daily look at it (the lock is this process's own, which is running).
    mkdirSync(dirname(installLockFile(t.home)), { recursive: true });
    assert.ok(takeEpisodeLock(installLockFile(t.home), "reelkit quiet", () => false).taken);
    // With its record whole, and with no record yet: set up, the version the pin names.
    const at = "2026-12-05T14:00:00.000Z";
    const whole = { stage: "", state: "fresh", reason: "", done: 11, total: 11, failures: 0, at, build: 142, wholeAt: at, credit: "" };
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: whole });
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: null });
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    // With its record under way (the cutout still to come after Reel Kit's own check): how far it has got, as before.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: { ...whole, stage: "cutout", state: "done", done: 10, wholeAt: null } });
    const r = await reelkit(t, ["status"], live);
    assert.deepEqual(r.said, [INSTALL_SAY.quiet(PIN.version, 10, 11)]);
    rmSync(installLockFile(t.home));
  });

  it("says Reel Kit's credit line once on a Mac upkeep's quiet chore set up, and marks it in a file of Reel Kit's own", async () => {
    const t = mac();
    const CREDIT = "Reel Kit is part of a made-up course.";
    const status = async () => {
      const r = await reelkit(t, ["status"]);
      assert.equal(r.code, 0);
      return r.said;
    };
    // Set up by the chore: no install result, Reel Kit ready, and upkeep's record, whose final stage's check ended READY with Reel
    // Kit's credit line, then the cutout.
    mkdirSync(dirname(venvPython(t.home)), { recursive: true });
    writeFileSync(venvPython(t.home), "#!/bin/sh\n");
    markReady(t.home);
    const at = "2026-12-05T14:00:00.000Z";
    const reelKit = { stage: "cutout", state: "done", reason: "", done: 11, total: 11, failures: 0, at, build: 142, wholeAt: at, credit: CREDIT };
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit });
    const record = readFileSync(upkeepFile(t.home), "utf8");
    // The first status says it is set up, then the credit line; the second only that it is set up.
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version), CREDIT]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    // The mark is Reel Kit's own, beside the install result; upkeep's record, which only upkeep writes, is as it was.
    assert.equal(dirname(creditMarkFile(t.home)), dirname(installResultFile(t.home)));
    assert.deepEqual(JSON.parse(readFileSync(creditMarkFile(t.home), "utf8")), { version: 1, said: CREDIT });
    assert.equal(readFileSync(upkeepFile(t.home), "utf8"), record);
    // A later check's other line is said once too.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: { ...reelKit, credit: "Reel Kit is part of another course." } });
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version), "Reel Kit is part of another course."]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);

    // A chat install's done result older than the chore's finding Reel Kit whole, with the same line, not yet said: it is said once, not
    // twice. One whose line was shown already is not said again.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit });
    rmSync(creditMarkFile(t.home));
    const done = { version: 1, command: "reelkit install", state: "done", kit: "1.2.0", started: Date.parse(at) - 7200000, ended: Date.parse(at) - 3600000, lines: ["Reel Kit's own check: done."], credit: CREDIT, creditShown: false, leftOver: [] };
    writeFileSync(installResultFile(t.home), JSON.stringify(done));
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version), CREDIT]);
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
    rmSync(creditMarkFile(t.home));
    writeFileSync(installResultFile(t.home), JSON.stringify({ ...done, creditShown: true }));
    assert.deepEqual(await status(), [INSTALL_SAY.done(PIN.version)]);
  });

  it("never names a path or a command for her to type", async () => {
    const t = mac();
    const lines = [];
    const keep = (r) => lines.push(...r.said.filter((line) => line !== HELP));
    keep(await reelkit(t, ["status"]));
    keep(await reelkit(t, ["install", "Downloads/reel-kit"]));
    keep(await reelkit(t, ["install", join(t.dir, "Downloads", "gone")]));
    keep(await reelkit(t, ["install", download(t).at]));
    keep(await reelkit(t, ["install", download(t).at], { build: INSTALLED }));
    keep(await reelkit(t, ["install", download(t, { version: "1.3.0", name: "hf", hyperframes: "0.9.1" }).at]));
    const newer = download(t, { version: "1.3.0" });
    keep(await reelkit(t, ["install", newer.at]));
    keep(await reelkit(t, ["install", newer.at, "--yes"]));
    await runStarted(t);
    keep(await reelkit(t, ["status"]));
    await reelkit(t, ["install", download(t, { name: "fails" }).at, "--yes"]);
    await runStarted(t);
    keep(await reelkit(t, ["status"]));
    assert.ok(lines.length > 20);
    for (const line of lines) assert.doesNotMatch(line, PLAIN, line);
  });
});

describe("reelkit and the gate", () => {
  const UNANSWERED = { version: 3, kind: null, answer: { state: "needs your answer" }, label: "Video of 20 Oct" };
  const SESSION = { version: 3, kind: "session", answer: { state: "answered", private: "yes" }, label: "Session", session: { marked: "x", cleared: null } };
  it("lets install and status through as the commands that name no episode do, whatever record is about", () => {
    assert.ok(COMMAND_NAMES.includes("reelkit"));
    // `reelkit` itself names episodes now (plan Task 11): its setup's words are the ones that name none (gate.js namesNoEpisode).
    assert.ok(!UNSCOPED.includes("reelkit"));
    for (const record of [UNANSWERED, SESSION]) {
      assert.equal(gateFor("reelkit", record, {}, ["install", "/a/download"]), "");
      assert.equal(gateFor("reelkit", record, {}, ["--now", "install", "/a/download"]), "");
      assert.equal(gateFor("reelkit", record, {}, ["status"]), "");
    }
  });
  it("says its help for words it doesn't know, and names no episode", async () => {
    const t = mac();
    for (const words of [[], ["--now"], ["--now", "status"], ["begin", "Video of 20 Oct"], ["start", "--mode", "lofi"]]) {
      const r = await reelkit(t, words);
      assert.deepEqual([r.code, r.said], [2, [HELP]], words.join(" "));
    }
  });
});

describe("reelkit status on a Mac whose BRIMM Video holds the kit zip (release 3)", () => {
  it("says Reel Kit sets itself up, not none, on a Mac whose BRIMM Video holds the kit zip", async () => {
    const t = mac();
    const status = async () => (await reelkit(t, ["status"])).said;
    // No zip in BRIMM Video: as before.
    assert.deepEqual(await status(), [INSTALL_SAY.none]);
    // The shared zip there, nothing set up yet, and no record of the chore: it sets itself up while the Mac is quiet.
    const zip = sharedKitZip(t.root);
    mkdirSync(dirname(zip), { recursive: true });
    writeFileSync(zip, "a made-up zip");
    assert.deepEqual(await status(), [INSTALL_SAY.byItself(PIN.version)]);
    assert.ok(!INSTALL_SAY.byItself(PIN.version).includes("/"));
    assert.ok(INSTALL_SAY.byItself(PIN.version).includes(PIN.version));
    // A record of the chore under way is said as before.
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: { stage: "venv", state: "done", reason: "", done: 3, total: 11, failures: 0, at: new Date().toISOString(), build: 5, wholeAt: null, credit: "" } });
    assert.deepEqual(await status(), [INSTALL_SAY.quiet(PIN.version, 3, 11)]);
    writeUpkeep(t.home, { ...readUpkeep(t.home), reelKit: null });
    // An install result is said in its own words, as before.
    writeFileSync(installResultFile(t.home), `${JSON.stringify({ state: "failed", kit: "1.2.0", ended: Date.now(), lines: [INSTALL_SAY.busy], credit: "", leftOver: [] })}\n`);
    assert.deepEqual(await status(), [INSTALL_SAY.failed("1.2.0"), INSTALL_SAY.busy]);
    rmSync(installResultFile(t.home));
    // The zip taken away: none again.
    rmSync(zip);
    assert.deepEqual(await status(), [INSTALL_SAY.none]);
  });
});

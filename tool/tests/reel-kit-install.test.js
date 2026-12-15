// The install of a pinned Reel Kit beside Studio's toolchain (reel-kit-install.js; plan Task 5). Nothing real is run or fetched:
// every program is a stand-in (uv is tests/stand-ins/uv.mjs; npm, tar, unzip, ffmpeg, ffprobe and curl are small node scripts made
// here, each run by a /bin/sh line), the kit's setup.sh is a stand-in that only answers --check, and `fetch` serves made-up bytes
// whose SHA-256 the test's own pin holds. Only the test's node and /bin/sh run, and on a Mac /bin/cp -c, which clones a part that
// setUpCutout keeps into its place (reel-kit-stages.js placed). The made-up Mac's world is tests/reel-kit-world.js.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PIN, binDir, cutoutHome, cutoutLayout, folderFingerprint, hfDir, kitDir, npxShim, hfCli, reelKitHome } from "../reel-kit.js";
import { PIN as HF_PIN, lockDir } from "../hyperframes.js";
import { workFolder } from "../settings.js";
import { CUTOUT_WHY, INSTALL_WHY, STEP_IDS, curlFetch, cutoutReady, installLockFile, installPlan, installUnfinishedFile, reelKitReady, runInstall, setUpCutout, takeAwayScratch } from "../reel-kit-install.js";
import { CREDIT, NODE, leftovers, sha, standIn, world } from "./reel-kit-world.js";

const TOOL = fileURLToPath(new URL("..", import.meta.url));

/** Everything under a folder, by its relative path: a file's SHA-256, a link's target, or "folder". */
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
  walk(dir, "");
  return seen;
}

describe("installPlan", () => {
  it("plans every step, saying here already for what matches its pin", async () => {
    const w = world();
    const first = installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" });
    assert.equal(first.refused, "");
    assert.deepEqual(first.steps.map((s) => s.id), ["kit", "python", "venv", "mp", "hyperframes", "chrome", "gsap", "models", "whisper", "cutout", "bin", "check"]);
    assert.deepEqual(STEP_IDS, first.steps.map((s) => s.id));
    assert.ok(first.steps.every((s) => s.needed), JSON.stringify(first.steps));
    assert.ok(first.steps.every((s) => !/here already/.test(s.words) && !s.words.includes("/")), JSON.stringify(first.steps));
    assert.equal(first.steps[0].words, "Reel Kit 1.2.0's files");

    const done = await w.install(first);
    assert.equal(done.ok, true, done.lines.join("\n"));
    const again = installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" });
    for (const step of again.steps) {
      const always = step.id === "chrome" || step.id === "check";
      assert.equal(step.needed, always, step.id);
      assert.equal(step.words.endsWith(": here already"), !always, step.words);
    }
    assert.equal(again.steps[0].words, "Reel Kit 1.2.0's files: here already");

    // A second run fetches nothing and builds nothing: each stage finds its pin already there.
    const fetchedBefore = w.fetched.length;
    const uvBefore = w.uvRuns().length;
    const second = await w.install(again);
    assert.equal(second.ok, true, second.lines.join("\n"));
    assert.equal(w.fetched.length, fetchedBefore);
    assert.equal(w.uvRuns().length, uvBefore);
    assert.equal(w.npmRuns().length, 1);
    assert.ok(second.lines.includes("Reel Kit 1.2.0's files: here already."), second.lines.join("\n"));
  });

  // C11: Reel Kit's own check imports its pipeline, and Python leaves pipeline/__pycache__ in the kit.
  const pycache = (kit) => {
    mkdirSync(join(kit, "pipeline", "__pycache__"));
    writeFileSync(join(kit, "pipeline", "__pycache__", "common.cpython-312.pyc"), "bytecode Python wrote\n");
  };
  const kitStep = (w) => installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" }).steps.find((s) => s.id === "kit");

  it("says the kit's files are here already when Python has left its __pycache__ in the kit", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const kit = kitDir(w.home, "1.2.0");
    pycache(kit);
    const step = kitStep(w);
    assert.equal(step.needed, false, step.words);
    assert.equal(step.words, "Reel Kit 1.2.0's files: here already");
    // Only the plan's look leaves it out: the kit's fingerprint, which checks a download against its pin, still counts it.
    assert.notEqual(folderFingerprint(kit), w.drop.fingerprint);
  });

  it("plans no kit step after the install's own Python check has left pipeline/__pycache__, and a second run copies nothing", async () => {
    const w = world();
    writeFileSync(join(w.home, "setup-leaves-pycache"), "");
    assert.equal((await w.install()).ok, true);
    const cached = join(kitDir(w.home, "1.2.0"), "pipeline", "__pycache__", "common.cpython-312.pyc");
    assert.equal(lstatSync(cached).isFile(), true, "the check left its __pycache__");
    const again = installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" });
    assert.deepEqual(again.steps.filter((s) => s.needed).map((s) => s.id), ["chrome", "check"]);
    const kitFolder = statSync(kitDir(w.home, "1.2.0")).ino;
    const second = await w.install(again);
    assert.equal(second.ok, true, second.lines.join("\n"));
    assert.ok(second.lines.includes("Reel Kit 1.2.0's files: here already."), second.lines.join("\n"));
    // A copy is swapped in as a new folder: the same folder means the kit was not copied again.
    assert.equal(statSync(kitDir(w.home, "1.2.0")).ino, kitFolder);
  });

  it("says the kit's files are not here when a pinned file differs, with or without a __pycache__", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const kit = kitDir(w.home, "1.2.0");
    writeFileSync(join(kit, "pipeline", "common.py"), "# changed after the install\n");
    assert.equal(kitStep(w).needed, true);
    pycache(kit);
    assert.equal(kitStep(w).needed, true);
  });

  it("still refuses a link named __pycache__ in the kit", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const kit = kitDir(w.home, "1.2.0");
    const elsewhere = join(w.root, "elsewhere");
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, join(kit, "pipeline", "__pycache__"));
    assert.equal(kitStep(w).needed, true);
  });

  it("refuses an untested Reel Kit on an installed Mac", () => {
    const w = world();
    const plan = installPlan({ home: w.home, drop: { ...w.drop, fingerprint: `sha256-${"0".repeat(64)}` }, pin: w.pin, mode: "installed" });
    assert.equal(plan.refused, "This Reel Kit hasn't been tested yet: ask Jason.");
    assert.equal(plan.refused, INSTALL_WHY.untested);
    assert.deepEqual(plan.steps, []);
    assert.equal(installPlan({ home: w.home, drop: { ok: false, why: "That isn't Reel Kit." }, pin: w.pin, mode: "dev" }).refused, "That isn't Reel Kit.");
    assert.throws(() => installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "other" }), /mode/);
    assert.equal(installPlan({ home: w.home, drop: undefined, pin: w.pin, mode: "dev" }).refused, INSTALL_WHY.noDrop);
  });

  it("refuses a dev drop of the version in use that isn't the pinned one", () => {
    const w = world();
    const plan = installPlan({ home: w.home, drop: { ...w.drop, fingerprint: `sha256-${"2".repeat(64)}` }, pin: w.pin, mode: "dev" });
    assert.equal(plan.refused, INSTALL_WHY.sameVersion("1.2.0"));
    assert.equal(plan.refused, "That Reel Kit says it is 1.2.0, the version in use, but it isn't the same as the one Studio pins, so it wasn't taken in: ask Jason.");
    assert.deepEqual(plan.steps, []);
  });

  it("refuses a Reel Kit whose HyperFrames or GSAP the pin doesn't hold", () => {
    const w = world();
    assert.equal(installPlan({ home: w.home, drop: { ...w.drop, hyperframes: "0.8.140" }, pin: w.pin, mode: "dev" }).refused, INSTALL_WHY.hyperframes);
    assert.equal(installPlan({ home: w.home, drop: { ...w.drop, gsap: "3.16.0" }, pin: w.pin, mode: "dev" }).refused, INSTALL_WHY.gsap);
  });
});

describe("runInstall", () => {
  it("installs every piece where Reel Kit looks for it", async () => {
    const w = world();
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    const rkh = reelKitHome(w.home);
    const kit = kitDir(w.home, "1.2.0");
    assert.equal(folderFingerprint(kit), w.drop.fingerprint);
    assert.equal(readFileSync(join(workFolder(w.home), ".toolchain", "reel-kit-1.2.0.LICENSE"), "utf8"), "A made-up licence.\n");
    assert.ok(!existsSync(join(kit, "LICENSE")));
    for (const venv of [".venv", ".venv-mp"]) {
      assert.equal(readFileSync(join(rkh, venv, "lib", "python3.12", "site-packages", "reel-kit.pth"), "utf8"), `${join(kit, "pipeline")}\n`, venv);
      assert.match(readFileSync(join(rkh, venv, "pyvenv.cfg"), "utf8"), /relocatable = true/);
    }
    assert.equal(readFileSync(join(rkh, ".venv", "lib", "python3.12", "site-packages", "installed.txt"), "utf8").trim(), join(TOOL, w.pin.locks.main.file));
    assert.equal(readFileSync(join(rkh, ".venv-mp", "lib", "python3.12", "site-packages", "installed.txt"), "utf8").trim(), join(TOOL, w.pin.locks.mp.file));
    assert.ok(statSync(join(rkh, "tools", "uv", "uv")).isFile());
    assert.ok(statSync(join(hfDir(w.home), "node_modules", "hyperframes", "bin", "hyperframes.mjs")).isFile());
    for (const m of w.pin.models) assert.equal(sha(readFileSync(join(rkh, "models", m.name))), m.sources[0].sha256, m.name);

    // tools/bin: links to Studio's node, ffmpeg and ffprobe and uv's python3, and npx a real file of mode 0755 that serves the pin.
    const bin = binDir(w.home);
    assert.equal(readlinkSync(join(bin, "node")), NODE);
    assert.equal(readlinkSync(join(bin, "ffmpeg")), w.programs.ffmpeg);
    assert.equal(readlinkSync(join(bin, "ffprobe")), w.programs.ffprobe);
    assert.equal(readlinkSync(join(bin, "python3")), join(rkh, "tools", "python", "cpython-3.12.14-macos-aarch64-none", "bin", "python3.12"));
    assert.ok(lstatSync(join(bin, "npx")).isFile());
    assert.equal(lstatSync(join(bin, "npx")).mode & 0o777, 0o755);
    assert.equal(readFileSync(join(bin, "npx"), "utf8"), npxShim({ node: NODE, cli: hfCli(w.home), version: PIN.hyperframes.version }));

    // uv ran with the network only to fetch Python and the locked packages; python install never put a Python in ~/.local/bin.
    const runs = w.uvRuns();
    assert.deepEqual(runs.map((r) => r.args.slice(0, 2).join(" ")), ["python install", "python find", "venv --relocatable", "pip install", "venv --relocatable", "pip install"]);
    for (const r of runs) {
      assert.equal(r.env.UV_OFFLINE, undefined, r.args.join(" "));
      assert.equal(r.env.UV_PYTHON_PREFERENCE, "only-managed");
      assert.equal(r.env.UV_NO_CONFIG, "1");
      assert.equal(r.env.REEL_KIT_HOME, rkh);
    }
    assert.equal(runs[0].env.UV_PYTHON_INSTALL_BIN, "0");
    assert.deepEqual(runs[0].args, ["python", "install", "3.12.14"]);
    for (const r of runs.slice(2)) assert.equal(r.env.UV_PYTHON_DOWNLOADS, "never");

    // npm installed 0.8.139 beside Studio's own, from Studio's lock file for it with npm ci, with none of its scripts run; Chrome was
    // fetched with the network on.
    assert.deepEqual(JSON.parse(w.npmRuns()[0]), ["ci", "--prefix", `${hfDir(w.home)}.new`, "--ignore-scripts", "--no-fund", "--no-audit"]);
    for (const file of ["package.json", "package-lock.json"]) assert.equal(readFileSync(join(hfDir(w.home), file), "utf8"), readFileSync(join(lockDir(PIN.hyperframes.version), file), "utf8"), file);
    const hf = readFileSync(join(w.home, "hf-stand-in.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.deepEqual(hf[0], { args: ["browser", "ensure"], cli: hfCli(w.home), offline: [] });
    // The render test of setup --check ran HyperFrames through Studio's npx, with the network off.
    assert.deepEqual(hf[1], { args: ["--version"], cli: hfCli(w.home), offline: ["HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE"] });

    // Every fetch was of the pin, and nothing was left half made.
    const pinned = new Set([w.pin.uv.url, ...w.pin.models.flatMap((m) => m.sources.map((s) => s.url)), ...w.pin.whisper.files.map((f) => `https://huggingface.co/${w.pin.whisper.repo}/resolve/${w.pin.whisper.revision}/${f.path}`), w.pin.gsap.url,
      w.pin.cutout.model.url, ...w.pin.cutout.packages.map((p) => p.url)]);
    assert.ok(w.fetched.every((url) => pinned.has(url)), w.fetched.join("\n"));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("runs setup only with --check, and never pip", async () => {
    const w = world();
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.deepEqual(w.setupRuns(), ["--check"]);
    const pips = w.uvRuns().filter((r) => r.args.includes("pip"));
    assert.equal(pips.length, 2);
    for (const r of pips) {
      assert.deepEqual(r.args.slice(0, 2), ["pip", "install"]);
      for (const flag of ["--require-hashes", "--no-deps", "-r"]) assert.ok(r.args.includes(flag), `${flag}: ${r.args.join(" ")}`);
      assert.ok([w.pin.locks.main.file, w.pin.locks.mp.file].some((f) => r.args.at(-1) === join(TOOL, f)), r.args.join(" "));
    }
    // No Python was ever asked to run pip (the stand-in Pythons write each run to the uv log as "python ...").
    const log = readFileSync(join(w.bin, "uv.log"), "utf8");
    assert.doesNotMatch(log, /^python .*-m pip/m);
  });

  it("takes a download away whose sha256 is not the pin's, and stops", async () => {
    const w = world({ bad: { [PIN.uv.url]: "something else" } });
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.ok(done.lines.includes(INSTALL_WHY.notPinned("Reel Kit's Python installer")), done.lines.join("\n"));
    assert.ok(done.lines.includes(INSTALL_WHY.leftAsWas), done.lines.join("\n"));
    assert.deepEqual(w.fetched, [w.pin.uv.url]);
    assert.deepEqual(w.uvRuns(), []);
    assert.deepEqual(w.npmRuns(), []);
    const rkh = reelKitHome(w.home);
    assert.ok(!existsSync(join(rkh, "tools", "uv")) && !existsSync(join(rkh, "tools", "uv.new")));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.deepEqual(leftovers(workFolder(w.home)), []);

    // A model whose every source is wrong stops the install too, and only after each source was tried.
    const pose = PIN.models.find((m) => m.sources.length > 1);
    const m = world({ bad: Object.fromEntries(pose.sources.map((s) => [s.url, "not the model"])) });
    const got = await m.install();
    assert.equal(got.ok, false);
    assert.ok(got.lines.includes(INSTALL_WHY.notPinned("Reel Kit's tracking and depth models")), got.lines.join("\n"));
    assert.deepEqual(m.fetched.filter((u) => pose.sources.some((s) => s.url === u)), pose.sources.map((s) => s.url));
    assert.ok(!existsSync(join(reelKitHome(m.home), "models", pose.name)));
    assert.deepEqual(leftovers(workFolder(m.home)), []);
  });

  it("takes a whole part a quiet run left without asking the host, and leaves no part behind", async () => {
    const w = world();
    // What upkeep's chore keeps when a stage stops after uv's tarball came down whole: its part, with the pin's SHA-256.
    const part = join(reelKitHome(w.home), ".downloads", `${w.pin.uv.sha256}.part`);
    mkdirSync(dirname(part), { recursive: true });
    writeFileSync(part, "a made-up uv tarball");
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(!w.fetched.includes(w.pin.uv.url), w.fetched.join("\n"));
    assert.ok(statSync(join(reelKitHome(w.home), "tools", "uv", "uv")).isFile());
    assert.ok(!existsSync(part));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("installs Reel Kit's HyperFrames again, once, when its folder holds the pinned version but its lock file is not Studio's own", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const lock = join(hfDir(w.home), "package-lock.json");
    writeFileSync(lock, JSON.stringify(JSON.parse(readFileSync(lock, "utf8"))));
    const runs = w.npmRuns().length;
    const again = await w.install();
    assert.equal(again.ok, true, again.lines.join("\n"));
    assert.equal(w.npmRuns().length, runs + 1);
    assert.equal(readFileSync(lock, "utf8"), readFileSync(join(lockDir(PIN.hyperframes.version), "package-lock.json"), "utf8"));
    assert.equal((await w.install()).ok, true);
    assert.equal(w.npmRuns().length, runs + 1, "and only once");
  });

  it("refuses npm's HyperFrames when its integrity is not the pin's", async () => {
    const w = world({ integrity: `sha512-${"A".repeat(86)}==` });
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.ok(done.lines.includes(INSTALL_WHY.hyperframesWrong), done.lines.join("\n"));
    assert.ok(!existsSync(hfDir(w.home)) && !existsSync(`${hfDir(w.home)}.new`));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("leaves the version in use as it was when a stage fails", async () => {
    const w = world();
    // The version in use: 1.1.0's kit, and a main environment of its own.
    const old = kitDir(w.home, "1.1.0");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, "VERSION"), "1.1.0\n");
    const oldPrint = folderFingerprint(old);
    const rkh = reelKitHome(w.home);
    mkdirSync(join(rkh, ".venv", "bin"), { recursive: true });
    writeFileSync(join(rkh, ".venv", "made-by-1.1.0"), "yes\n");
    writeFileSync(join(rkh, ".setup-version"), "1.1.0\n");
    w.scenario({ fail: "pip install" });
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.ok(done.lines.includes(INSTALL_WHY.leftAsWas), done.lines.join("\n"));
    assert.equal(folderFingerprint(old), oldPrint);
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")), "no reel-kit-1.2.0 left half made");
    assert.ok(!existsSync(join(workFolder(w.home), ".toolchain", "reel-kit-1.2.0.LICENSE")));
    assert.equal(readFileSync(join(rkh, ".venv", "made-by-1.1.0"), "utf8"), "yes\n");
    assert.equal(readFileSync(join(rkh, ".setup-version"), "utf8"), "1.1.0\n");
    // The Python made before the failing stage is taken away again: nothing of this run stays.
    assert.ok(!existsSync(join(rkh, "tools", "python")) && !existsSync(join(rkh, "tools", "uv")));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("refuses a kit that changed while it was being copied", async () => {
    const w = world();
    // The download as it was read, then changed before the copy.
    writeFileSync(join(w.drop.kit, "pipeline", "common.py"), "# changed after it was read\n", { flag: "a" });
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.ok(done.lines.includes(INSTALL_WHY.kitChanged), done.lines.join("\n"));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("copies the kit without Finder's leftovers, which its fingerprint leaves out too", async () => {
    const w = world();
    writeFileSync(join(w.drop.kit, ".DS_Store"), "Finder");
    writeFileSync(join(w.drop.kit, "pipeline", "._common.py"), "AppleDouble");
    assert.equal(folderFingerprint(w.drop.kit), w.drop.fingerprint);
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(!existsSync(join(kitDir(w.home), ".DS_Store")));
    assert.ok(!existsSync(join(kitDir(w.home), "pipeline", "._common.py")));
    assert.ok(existsSync(join(kitDir(w.home), "pipeline", "common.py")));
  });

  it("writes .setup-version only after READY", async () => {
    const w = world();
    writeFileSync(join(w.home, "setup-not-ready"), "");
    const notReady = await w.install();
    assert.equal(notReady.ok, false);
    assert.ok(notReady.lines.includes(INSTALL_WHY.notReady), notReady.lines.join("\n"));
    assert.equal(notReady.credit, "");
    const marker = join(reelKitHome(w.home), ".setup-version");
    assert.ok(!existsSync(marker));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));

    rmSync(join(w.home, "setup-not-ready"));
    const ready = await w.install();
    assert.equal(ready.ok, true, ready.lines.join("\n"));
    assert.equal(readFileSync(marker, "utf8"), "1.2.0\n");
    assert.deepEqual(w.setupRuns(), ["--check", "--check"]);
  });

  it("passes Reel Kit's credit line on once", async () => {
    const w = world();
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.equal(done.credit, CREDIT);
    assert.ok(!done.lines.some((line) => line.includes("Reel Kit is part of")), done.lines.join("\n"));
  });

  it("links Reel Kit's own ffmpeg when Studio's has no libvpx-vp9", async () => {
    const w = world({ vp9: false });
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    const own = join(reelKitHome(w.home), "tools", "ffmpeg-9.0.2");
    assert.equal(readlinkSync(join(binDir(w.home), "ffmpeg")), join(own, "ffmpeg"));
    assert.equal(readlinkSync(join(binDir(w.home), "ffprobe")), join(own, "ffprobe"));
    for (const name of ["ffmpeg", "ffprobe"]) {
      assert.ok(lstatSync(join(own, name)).isFile());
      assert.equal(statSync(join(own, name)).mode & 0o777, 0o755);
      assert.ok(!existsSync(join(own, `${name}.zip`)));
    }
    assert.ok(w.fetched.includes(w.pin.ffmpeg.ffmpeg.url) && w.fetched.includes(w.pin.ffmpeg.ffprobe.url));

    const studio = world({ vp9: true });
    assert.equal((await studio.install()).ok, true);
    assert.equal(readlinkSync(join(binDir(studio.home), "ffmpeg")), studio.programs.ffmpeg);
    assert.ok(!studio.fetched.includes(studio.pin.ffmpeg.ffmpeg.url));
    assert.ok(!existsSync(join(reelKitHome(studio.home), "tools", "ffmpeg-9.0.2")));
  });

  it("copies Studio's GSAP when the versions match, and fetches the pinned one when they don't", async () => {
    const same = world({ gsapVersion: HF_PIN.gsap.version });
    assert.equal((await same.install()).ok, true);
    const copied = readFileSync(join(reelKitHome(same.home), "vendor", "gsap.min.js"));
    assert.ok(copied.equals(readFileSync(join(TOOL, "vendor", "gsap.min.js"))));
    assert.ok(!same.fetched.includes(same.pin.gsap.url));

    const other = world({ gsapVersion: "3.15.0" });
    assert.equal((await other.install()).ok, true);
    const fetched = readFileSync(join(reelKitHome(other.home), "vendor", "gsap.min.js"), "utf8");
    assert.match(fetched.slice(0, 400), /GSAP 3\.15\.0/);
    assert.equal(sha(fetched), other.pin.gsap.sha256);
    assert.ok(other.fetched.includes(other.pin.gsap.url));
  });

  it("puts faster-whisper medium where local_files_only finds it", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const { revision, files } = w.pin.whisper;
    const repo = join(reelKitHome(w.home), "hf", "hub", "models--Systran--faster-whisper-medium");
    assert.equal(readFileSync(join(repo, "refs", "main"), "utf8"), revision);
    for (const f of files) {
      const link = join(repo, "snapshots", revision, f.path);
      assert.ok(lstatSync(link).isSymbolicLink(), f.path);
      assert.equal(readlinkSync(link), `../../blobs/${f.sha256}`);
      assert.equal(sha(readFileSync(link)), f.sha256);
      assert.ok(lstatSync(join(repo, "blobs", f.sha256)).isFile());
    }
    assert.deepEqual(readdirSync(join(repo, "snapshots")), [revision]);
    assert.deepEqual(readdirSync(join(repo, "blobs")).sort(), files.map((f) => f.sha256).sort());
  });

  it("lays the cutout out where HyperFrames looks under the cutout's home, from its pinned model and npm tarballs", async () => {
    const w = world();
    assert.equal(cutoutReady(w.home, w.pin), false);
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(done.lines.includes("Reel Kit's cutout model: done."), done.lines.join("\n"));
    const dir = cutoutHome(w.home);
    assert.equal(dir, join(reelKitHome(w.home), "tools", "cutout"));
    const { model, modules } = cutoutLayout(dir, w.pin);
    assert.equal(readFileSync(model, "utf8"), "a made-up cutout model");
    for (const p of w.pin.cutout.packages) {
      const manifest = JSON.parse(readFileSync(join(modules, p.name, "package.json"), "utf8"));
      assert.deepEqual([manifest.name, manifest.version], [p.name, p.version]);
      assert.ok(lstatSync(join(modules, p.name)).isDirectory() && !lstatSync(join(modules, p.name)).isSymbolicLink());
    }
    // Each tarball was unpacked by the pinned tar into a folder of the stage's own, and nothing it was unpacked from is left: only the
    // two places HyperFrames reads, and Studio's note of the pin.
    const npmTars = w.tarRuns().filter((args) => /\.tgz$/.test(args[1]));
    assert.deepEqual(npmTars.map((args) => [args[0], basename(args[1]), args[2]]), w.pin.cutout.packages.map((p) => ["-xzf", `${p.name}-${p.version}.tgz`, "-C"]));
    assert.deepEqual(Object.keys(snapshot(dir)).filter((rel) => !rel.startsWith(".cache/hyperframes/optional/onnxruntime-node@1.21.1/node_modules/")).sort(), [
      ".cache", ".cache/hyperframes", ".cache/hyperframes/background-removal", ".cache/hyperframes/background-removal/models", ".cache/hyperframes/background-removal/models/u2net_human_seg.onnx",
      ".cache/hyperframes/optional", ".cache/hyperframes/optional/onnxruntime-node@1.21.1", ".cache/hyperframes/optional/onnxruntime-node@1.21.1/node_modules", ".studio-pin.json"
    ]);
    assert.equal(cutoutReady(w.home, w.pin), true);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
    // Here already the next time, and fetched no more.
    const again = installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" });
    assert.equal(again.steps.find((step) => step.id === "cutout").words, "Reel Kit's cutout model: here already");
  });

  it("knows the cutout is ready only when its model's SHA-256, each package and its note are the pin's", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const dir = cutoutHome(w.home);
    const { model, modules } = cutoutLayout(dir, w.pin);
    const kept = readFileSync(model);
    writeFileSync(model, "a made-up cutout modeL");
    assert.equal(cutoutReady(w.home, w.pin), false, "a model of the same size with other bytes");
    writeFileSync(model, kept);
    assert.equal(cutoutReady(w.home, w.pin), true);
    const manifest = join(modules, "onnxruntime-common", "package.json");
    const text = readFileSync(manifest, "utf8");
    writeFileSync(manifest, text.replace('"1.21.1"', '"1.21.0"'));
    assert.equal(cutoutReady(w.home, w.pin), false, "a package of another version");
    writeFileSync(manifest, text);
    const note = join(dir, ".studio-pin.json");
    const pinNote = readFileSync(note, "utf8");
    writeFileSync(note, "{}\n");
    assert.equal(cutoutReady(w.home, w.pin), false, "a note of another pin");
    writeFileSync(note, pinNote);
    // A link in the cutout's place is not the cutout, however good what it leads to.
    renameSync(dir, `${dir}-elsewhere`);
    symlinkSync(`${dir}-elsewhere`, dir);
    assert.equal(cutoutReady(w.home, w.pin), false, "a link");
    rmSync(dir);
    assert.equal(cutoutReady(w.home, w.pin), false, "none there");
    assert.equal(cutoutReady(w.home), false, "the real pin's, on a made-up Mac");
  });

  it("takes a cutout download away whose SHA-256 is not the pin's, and leaves the cutout in use as it was", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const before = snapshot(cutoutHome(w.home));
    // A new onnxruntime-node in the pin, and what comes down for it is something else.
    const [node] = w.pin.cutout.packages;
    const url = node.url.replace("1.21.1", "1.21.2");
    const next = JSON.parse(JSON.stringify(w.pin));
    next.cutout.packages[0] = { ...node, version: "1.21.2", url, sha256: sha(Buffer.from("npm tarball onnxruntime-node 1.21.2")) };
    const fetch = async (at, dest) => (at === url ? (writeFileSync(dest, "not the tarball"), { code: 0 }) : w.fetch(at, dest));
    const done = await runInstall({ home: w.home, drop: w.drop, plan: installPlan({ home: w.home, drop: w.drop, pin: next, mode: "dev" }), programs: w.programs, fetch });
    // A cutout that fails alone no longer undoes the install (CI-6): the rest is kept, and the cutout in use stays as it was.
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(done.lines.includes(INSTALL_WHY.notPinned("Reel Kit's cutout model")), done.lines.join("\n"));
    assert.ok(done.lines.includes(INSTALL_WHY.withoutCutout), done.lines.join("\n"));
    assert.ok(!done.lines.includes(INSTALL_WHY.leftAsWas), done.lines.join("\n"));
    assert.deepEqual(snapshot(cutoutHome(w.home)), before);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("keeps the model the cutout in use holds, by its SHA-256, when only its runtime changed: never downloaded twice", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const [, common] = w.pin.cutout.packages;
    const url = common.url.replace("1.21.1", "1.21.9");
    const next = JSON.parse(JSON.stringify(w.pin));
    const text = "npm tarball onnxruntime-common 1.21.9";
    next.cutout.packages[1] = { ...common, version: "1.21.9", url, sha256: sha(Buffer.from(text)) };
    const fetched = [];
    const fetch = async (at, dest) => {
      fetched.push(at);
      return at === url ? (writeFileSync(dest, text), { code: 0 }) : w.fetch(at, dest);
    };
    const done = await runInstall({ home: w.home, drop: w.drop, plan: installPlan({ home: w.home, drop: w.drop, pin: next, mode: "dev" }), programs: w.programs, fetch });
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.deepEqual(fetched, [w.pin.cutout.packages[0].url, url]);
    const { model, modules } = cutoutLayout(cutoutHome(w.home), next);
    assert.equal(readFileSync(model, "utf8"), "a made-up cutout model");
    assert.equal(JSON.parse(readFileSync(join(modules, "onnxruntime-common", "package.json"), "utf8")).version, "1.21.9");
    assert.equal(cutoutReady(w.home, next), true);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("keeps no tarball that unpacks to another package than the pin names", async () => {
    const w = world();
    const [node] = w.pin.cutout.packages;
    // Its SHA-256 is the pin's, but what it holds is another package: nothing of it is kept.
    const text = "npm tarball onnxruntime-web 1.21.1";
    w.pin.cutout.packages[0] = { ...node, sha256: sha(Buffer.from(text)) };
    const fetch = async (at, dest) => (at === node.url ? (writeFileSync(dest, text), { code: 0 }) : w.fetch(at, dest));
    const done = await runInstall({ home: w.home, drop: w.drop, plan: installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" }), programs: w.programs, fetch });
    assert.equal(done.ok, true, done.lines.join("\n"));
    const at = done.lines.indexOf(INSTALL_WHY.failed("Reel Kit's cutout model"));
    assert.ok(at >= 0, done.lines.join("\n"));
    assert.equal(done.lines[at + 1], INSTALL_WHY.withoutCutout);
    assert.ok(!existsSync(cutoutHome(w.home)));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("a first install whose cutout alone fails keeps everything else, ends set up without it, and says so", async () => {
    const w = world();
    const cutoutFails = async (url, dest) => (url === w.pin.cutout.model.url ? { code: 7 } : w.fetch(url, dest));
    const done = await w.install(undefined, { fetch: cutoutFails });
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.equal(INSTALL_WHY.withoutCutout, "Reel Kit's cutout couldn't be set up, so Reel Kit works without it for now; it is set up later, by itself, while the Mac is quiet.");
    const at = done.lines.indexOf(INSTALL_WHY.notFetched("Reel Kit's cutout model"));
    assert.ok(at >= 0, done.lines.join("\n"));
    assert.equal(done.lines[at + 1], INSTALL_WHY.withoutCutout);
    // The programs and the check ran after it, and Reel Kit is set up.
    assert.ok(done.lines.includes("The programs Reel Kit runs: done."), done.lines.join("\n"));
    assert.ok(done.lines.includes("Reel Kit's own check: done."), done.lines.join("\n"));
    assert.equal(done.credit, CREDIT);
    const rkh = reelKitHome(w.home);
    assert.equal(readFileSync(join(rkh, ".setup-version"), "utf8"), "1.2.0\n");
    assert.equal(folderFingerprint(kitDir(w.home, "1.2.0")), w.drop.fingerprint);
    for (const path of [join(rkh, "tools", "uv", "uv"), join(rkh, "tools", "python"), join(rkh, ".venv", "bin", "python"), join(rkh, ".venv-mp", "bin", "python"), hfCli(w.home), join(rkh, "vendor", "gsap.min.js"),
      ...w.pin.models.map((m) => join(rkh, "models", m.name)), join(rkh, "hf", "hub", "models--Systran--faster-whisper-medium", "refs", "main"), join(binDir(w.home), "npx")]) assert.ok(existsSync(path), path);
    assert.equal(reelKitReady(w.home), true);
    assert.ok(!existsSync(cutoutHome(w.home)) && !existsSync(`${cutoutHome(w.home)}.new`));
    assert.equal(cutoutReady(w.home, w.pin), false);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
    assert.ok(!existsSync(installUnfinishedFile(w.home)));

    // The models failing instead undoes the whole install, as before.
    const m = world();
    const models = new Set(m.pin.models.flatMap((model) => model.sources.map((s) => s.url)));
    const failed = await m.install(undefined, { fetch: async (url, dest) => (models.has(url) ? { code: 7 } : m.fetch(url, dest)) });
    assert.equal(failed.ok, false);
    assert.ok(failed.lines.includes(INSTALL_WHY.notFetched("Reel Kit's tracking and depth models")), failed.lines.join("\n"));
    assert.ok(failed.lines.includes(INSTALL_WHY.leftAsWas), failed.lines.join("\n"));
    assert.ok(!failed.lines.includes(INSTALL_WHY.withoutCutout), failed.lines.join("\n"));
    assert.ok(!existsSync(kitDir(m.home, "1.2.0")));
    assert.ok(!existsSync(join(reelKitHome(m.home), "tools", "python")));
    assert.ok(!existsSync(join(reelKitHome(m.home), ".setup-version")));
    assert.deepEqual(leftovers(workFolder(m.home)), []);
  });

  it("a whole install takes away the parts of downloads it no longer needs, but the cutout's when the cutout alone failed", async () => {
    // A model's first source cut part way: its part is kept as any cut download's is, and the model's second source is taken. Once
    // the install is whole, nothing needs that part: it goes, and .downloads with it.
    const w = world();
    const pose = w.pin.models.find((m) => m.sources.length > 1);
    const cut = (urls, fetch) => async (url, dest, options) => (urls.includes(url) ? (writeFileSync(dest, "the first bytes"), { code: 28 }) : fetch(url, dest, options));
    const done = await w.install(undefined, { fetch: cut([pose.sources[0].url], w.fetch) });
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(w.fetched.includes(pose.sources[1].url), w.fetched.join("\n"));
    assert.equal(existsSync(join(reelKitHome(w.home), ".downloads")), false);
    assert.deepEqual(leftovers(workFolder(w.home)), []);

    // The cutout's model cut part way too, beside a part of one of its packages a quiet run left: the cutout alone fails (CI-6), and
    // the cutout's parts stay, for upkeep's quiet chore to go on from; the model's cut part goes.
    const c = world();
    const downloads = join(reelKitHome(c.home), ".downloads");
    const [node] = c.pin.cutout.packages;
    mkdirSync(downloads, { recursive: true });
    writeFileSync(join(downloads, `${node.sha256}.part`), "the first bytes of a tarball");
    const cpose = c.pin.models.find((m) => m.sources.length > 1);
    const ci6 = await c.install(undefined, { fetch: cut([cpose.sources[0].url, c.pin.cutout.model.url], c.fetch) });
    assert.equal(ci6.ok, true, ci6.lines.join("\n"));
    assert.equal(ci6.lines[ci6.lines.indexOf(INSTALL_WHY.notFetched("Reel Kit's cutout model")) + 1], INSTALL_WHY.withoutCutout, ci6.lines.join("\n"));
    assert.deepEqual(readdirSync(downloads).sort(), [`${c.pin.cutout.model.sha256}.part`, `${node.sha256}.part`].sort());
    assert.equal(readFileSync(join(downloads, `${c.pin.cutout.model.sha256}.part`), "utf8"), "the first bytes");
    assert.equal(readFileSync(join(downloads, `${node.sha256}.part`), "utf8"), "the first bytes of a tarball");

    // An install beside the version in use (a dev Mac's next version) leaves .downloads as it is: its parts are the version in use's.
    const next = JSON.parse(JSON.stringify(c.pin));
    next.version = "1.3.0";
    const besideDrop = { ...c.drop, version: "1.3.0" };
    const plan = installPlan({ home: c.home, drop: besideDrop, pin: c.pin, next, mode: "dev" });
    assert.equal(plan.beside, true, plan.refused);
    const beside = await runInstall({ home: c.home, drop: besideDrop, plan, programs: c.programs, fetch: c.fetch });
    assert.equal(beside.ok, true, beside.lines.join("\n"));
    assert.deepEqual(readdirSync(downloads).sort(), [`${c.pin.cutout.model.sha256}.part`, `${node.sha256}.part`].sort());
  });

  it("a tar that fails says it could not unpack, not to check the internet", async () => {
    // uv's tar ends 1.
    const w = world();
    const tar = standIn(w.bin, "tar-fails", "process.exit(1);\n");
    const done = await w.install(undefined, { programs: { ...w.programs, tar } });
    assert.equal(done.ok, false);
    const words = "Python 3.12 for Reel Kit";
    assert.equal(INSTALL_WHY.unpacked(words), "Python 3.12 for Reel Kit couldn't be unpacked on this Mac. Check that it has room, then try again.");
    assert.ok(done.lines.includes(INSTALL_WHY.unpacked(words)), done.lines.join("\n"));
    assert.ok(!done.lines.includes(INSTALL_WHY.failed(words)), done.lines.join("\n"));
    assert.ok(!done.lines.some((line) => /internet/.test(line)), done.lines.join("\n"));
    assert.deepEqual(leftovers(workFolder(w.home)), []);

    // The cutout's packages' tar, and the unpacking of Reel Kit's own ffmpeg, say it the same way.
    const c = world();
    const npmTar = standIn(c.bin, "tar-fails-npm", `import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
if (/^npm tarball /.test(readFileSync(args[1], "utf8"))) process.exit(1);
const { spawnSync } = await import("node:child_process");
process.exit(spawnSync(${JSON.stringify(c.programs.tar)}, args, { stdio: "inherit" }).status ?? 1);
`);
    const cut = await c.install(undefined, { programs: { ...c.programs, tar: npmTar } });
    assert.equal(cut.ok, true, cut.lines.join("\n"));
    assert.equal(cut.lines[cut.lines.indexOf(INSTALL_WHY.unpacked("Reel Kit's cutout model")) + 1], INSTALL_WHY.withoutCutout, cut.lines.join("\n"));
    const f = world({ vp9: false });
    const unzip = standIn(f.bin, "unzip-fails", "process.exit(1);\n");
    const own = await f.install(undefined, { programs: { ...f.programs, unzip } });
    assert.equal(own.ok, false);
    assert.ok(own.lines.includes(INSTALL_WHY.unpacked("The programs Reel Kit runs")), own.lines.join("\n"));
    assert.ok(!own.lines.includes(INSTALL_WHY.failed("The programs Reel Kit runs")), own.lines.join("\n"));
  });

  it("removes the drop's scratch folder when it ends, only inside the toolchain's incoming", async () => {
    const w = world();
    const incoming = join(workFolder(w.home), ".toolchain", "incoming", "0123456789abcdef");
    mkdirSync(incoming, { recursive: true });
    writeFileSync(join(incoming, "unpacked"), "");
    w.scenario({ fail: "venv" });
    const failed = await runInstall({ home: w.home, drop: { ...w.drop, scratch: incoming }, plan: installPlan({ home: w.home, drop: w.drop, pin: w.pin, mode: "dev" }), programs: w.programs, fetch: w.fetch });
    assert.equal(failed.ok, false);
    assert.ok(!existsSync(incoming));

    const elsewhere = join(w.root, "not-incoming");
    mkdirSync(elsewhere);
    takeAwayScratch(w.home, { scratch: elsewhere });
    assert.ok(existsSync(elsewhere));
  });

  it("stops when asked, and leaves what was in use", async () => {
    const w = world();
    const stop = new AbortController();
    stop.abort();
    const done = await w.install(undefined, { signal: stop.signal });
    assert.equal(done.ok, false);
    assert.ok(done.lines.includes(INSTALL_WHY.stopped), done.lines.join("\n"));
    assert.ok(!existsSync(kitDir(w.home, "1.2.0")));
  });
});

describe("beside the version in use, and after a killed run", () => {
  // A dev pin's own HyperFrames is one Studio has a lock file for (tool/hyperframes-lock): 0.8.208, Studio's own, here.
  it("installs a dev pin's own HyperFrames in a folder of its own, and serves it through npx", async () => {
    const w = world({ hfVersion: "0.8.208" });
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(statSync(hfCli(w.home, "0.8.208")).isFile());
    assert.ok(!existsSync(hfDir(w.home)), "nothing written into the hyperframes-0.8.139 folder");
    assert.deepEqual(JSON.parse(w.npmRuns()[0]).slice(2, 3), [`${hfDir(w.home, "0.8.208")}.new`]);
    assert.equal(readFileSync(join(hfDir(w.home, "0.8.208"), "package-lock.json"), "utf8"), readFileSync(join(lockDir("0.8.208"), "package-lock.json"), "utf8"));
    assert.equal(readFileSync(join(binDir(w.home), "npx"), "utf8"), npxShim({ node: NODE, cli: hfCli(w.home, "0.8.208"), version: "0.8.208" }));
    const hf = readFileSync(join(w.home, "hf-stand-in.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.deepEqual(hf.map((r) => [r.args[0], r.cli]), [["browser", hfCli(w.home, "0.8.208")], ["--version", hfCli(w.home, "0.8.208")]]);
  });

  it("refuses a pin whose HyperFrames Studio has no lock file for, before npm is asked for anything", async () => {
    const w = world({ hfVersion: "0.8.150" });
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.ok(done.lines.includes(INSTALL_WHY.hyperframesLock), done.lines.join("\n"));
    assert.deepEqual(w.npmRuns(), []);
    assert.ok(!existsSync(hfDir(w.home, "0.8.150")) && !existsSync(`${hfDir(w.home, "0.8.150")}.new`));
  });

  it("installs another version beside the one in use, leaving the shared world and 1.2.0 as they were, and runs no check", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    const rkh = reelKitHome(w.home);
    const shared = snapshot(rkh);
    const kit120 = folderFingerprint(kitDir(w.home, "1.2.0"));
    const hf139 = snapshot(hfDir(w.home));
    const counts = { setup: w.setupRuns().length, fetched: w.fetched.length, uv: w.uvRuns().length };

    // A 1.2.1 download, with the pin written from it (a newer HyperFrames among its values: one Studio has a lock file for, 0.8.208).
    const download = join(w.root, "download-1.2.1");
    const kit = join(download, "skills", "reel-kit");
    cpSync(w.drop.kit, kit, { recursive: true });
    writeFileSync(join(kit, "VERSION"), "1.2.1\n");
    writeFileSync(join(download, "LICENSE"), "A made-up licence, 1.2.1.\n");
    const drop = { ...w.drop, kit, version: "1.2.1", fingerprint: folderFingerprint(kit), hyperframes: "0.8.208", license: join(download, "LICENSE") };
    const next = { ...w.pin, version: "1.2.1", fingerprint: drop.fingerprint, hyperframes: { version: "0.8.208", integrity: JSON.parse(readFileSync(join(lockDir("0.8.208"), "package-lock.json"), "utf8")).packages["node_modules/hyperframes"].integrity } };
    assert.equal(installPlan({ home: w.home, drop, pin: w.pin, mode: "dev" }).refused, INSTALL_WHY.noPinYet);

    const plan = installPlan({ home: w.home, drop, pin: w.pin, next, mode: "dev" });
    assert.equal(plan.refused, "");
    assert.equal(plan.beside, true);
    assert.deepEqual(plan.steps.filter((s) => s.needed).map((s) => s.id), ["kit", "hyperframes"]);
    assert.equal(plan.steps.find((s) => s.id === "python").words, "Python 3.12 for Reel Kit: kept for the version in use until this one is pinned");
    assert.equal(plan.steps.find((s) => s.id === "check").words, INSTALL_WHY.kept("Reel Kit's own check"));

    const done = await runInstall({ home: w.home, drop, plan, programs: w.programs, fetch: w.fetch });
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.ok(done.lines.includes("Reel Kit's Python packages: kept for the version in use until this one is pinned."), done.lines.join("\n"));
    assert.equal(done.credit, "");
    assert.equal(folderFingerprint(kitDir(w.home, "1.2.1")), drop.fingerprint);
    assert.equal(readFileSync(join(workFolder(w.home), ".toolchain", "reel-kit-1.2.1.LICENSE"), "utf8"), "A made-up licence, 1.2.1.\n");
    assert.ok(statSync(hfCli(w.home, "0.8.208")).isFile());
    // The version in use, its HyperFrames and everything shared are as they were; nothing was fetched, and no check ran.
    assert.deepEqual(snapshot(rkh), shared);
    assert.equal(readFileSync(join(rkh, ".setup-version"), "utf8"), "1.2.0\n");
    assert.equal(folderFingerprint(kitDir(w.home, "1.2.0")), kit120);
    assert.deepEqual(snapshot(hfDir(w.home)), hf139);
    assert.deepEqual({ setup: w.setupRuns().length, fetched: w.fetched.length, uv: w.uvRuns().length }, counts);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  /** What a run killed after two swaps leaves: the new .venv and .setup-version in place, the ones in use set aside, a .new half made. */
  const killed = (w) => {
    const rkh = reelKitHome(w.home);
    mkdirSync(join(rkh, ".venv.old"), { recursive: true });
    writeFileSync(join(rkh, ".venv.old", "made-by"), "in use\n");
    mkdirSync(join(rkh, ".venv"));
    writeFileSync(join(rkh, ".venv", "made-by"), "the killed run\n");
    writeFileSync(join(rkh, ".setup-version.old"), "1.1.0\n");
    writeFileSync(join(rkh, ".setup-version"), "1.2.0\n");
    mkdirSync(join(rkh, "tools", "uv.new"), { recursive: true });
    return rkh;
  };

  it("puts back what a killed run set aside when it never committed", async () => {
    const w = world({ bad: { [PIN.uv.url]: "stops the run at Python" } });
    const rkh = killed(w);
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.equal(readFileSync(join(rkh, ".venv", "made-by"), "utf8"), "in use\n");
    assert.equal(readFileSync(join(rkh, ".setup-version"), "utf8"), "1.1.0\n");
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("keeps what a killed run swapped in once it had committed, and takes its marker away", async () => {
    const w = world({ bad: { [PIN.uv.url]: "stops the run at Python" } });
    const rkh = killed(w);
    const marker = join(workFolder(w.home), ".toolchain", "reel-kit-install.committed");
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, "committed\n");
    const done = await w.install();
    assert.equal(done.ok, false);
    assert.equal(readFileSync(join(rkh, ".venv", "made-by"), "utf8"), "the killed run\n");
    assert.equal(readFileSync(join(rkh, ".setup-version"), "utf8"), "1.2.0\n");
    assert.ok(!existsSync(marker));
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });

  it("leaves no commit marker after a whole install", async () => {
    const w = world();
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.deepEqual(done.leftOver, []);
    assert.ok(!existsSync(join(workFolder(w.home), ".toolchain", "reel-kit-install.committed")));
  });

  it("says plainly that there's nothing to set up when it is given no drop or plan", async () => {
    const w = world();
    const done = await runInstall({ home: w.home, drop: w.drop, plan: undefined, programs: w.programs, fetch: w.fetch });
    assert.deepEqual(done.lines, [INSTALL_WHY.noDrop]);
  });
});

describe("reelKitReady: whether jobs may run on this Mac's Reel Kit", () => {
  it("is ready after a whole install, and not while the pin's version, the venv's kit, or an install says otherwise", async () => {
    const w = world();
    assert.equal(reelKitReady(w.home), false, "nothing installed");
    assert.equal((await w.install()).ok, true);
    assert.equal(reelKitReady(w.home), true);
    const rkh = reelKitHome(w.home);
    // A kit of the pin's version beside a venv and a check of the old one (a pin bumped, the shared world not yet set up again).
    writeFileSync(join(rkh, ".setup-version"), "1.1.0\n");
    assert.equal(reelKitReady(w.home), false, "the check was of another version");
    writeFileSync(join(rkh, ".setup-version"), `${PIN.version}\n`);
    const pth = join(rkh, ".venv", "lib", "python3.12", "site-packages", "reel-kit.pth");
    writeFileSync(pth, `${join(kitDir(w.home, "1.1.0"), "pipeline")}\n`);
    assert.equal(reelKitReady(w.home), false, "the venv names another kit's pipeline");
    writeFileSync(pth, `${join(kitDir(w.home), "pipeline")}\n`);
    assert.equal(reelKitReady(w.home), true);
    // An npx as a Reel Kit set up before Studio ran HyperFrames for the worker left it: it would start HyperFrames itself, inside the
    // worker's sandbox, where its Chrome can't run. Not ready until the install writes it anew.
    const npx = join(binDir(w.home), "npx");
    const asking = readFileSync(npx, "utf8");
    writeFileSync(npx, `#!/bin/sh\nif [ "$1" = "-y" ]; then\n  shift 2\n  exec node cli "$@"\nfi\nexit 1\n`);
    assert.equal(reelKitReady(w.home), false, "its npx does not ask Studio");
    writeFileSync(npx, asking);
    assert.equal(reelKitReady(w.home), true);
    // An install running holds it: its lock, held by a live run.
    mkdirSync(dirname(installLockFile(w.home)), { recursive: true });
    writeFileSync(installLockFile(w.home), JSON.stringify({ pid: process.pid, command: "reelkit install" }));
    assert.equal(reelKitReady(w.home), false, "an install is running");
    assert.equal(reelKitReady(w.home, { alive: () => false }), true, "a lock its run left is no install");
    rmSync(installLockFile(w.home));
  });
  it("is not ready while an install is half way, nor after one that was killed there", async () => {
    const w = world();
    assert.equal((await w.install()).ok, true);
    assert.equal(reelKitReady(w.home), true);
    // A second install, held at the models' download: kit and venvs are there, the check is not run yet.
    let seen = null;
    const fetch = async (url, dest) => {
      if (seen === null && w.pin.models.some((m) => m.sources.some((s) => s.url === url))) seen = reelKitReady(w.home);
      return w.fetch(url, dest);
    };
    rmSync(join(reelKitHome(w.home), "models"), { recursive: true });
    const done = await w.install(undefined, { fetch });
    assert.equal(done.ok, true, done.lines.join("\n"));
    assert.equal(seen, false, "half way, it is not ready");
    assert.equal(reelKitReady(w.home), true, "once whole, it is");
    // One killed half way leaves its mark, and nothing runs until an install ends.
    writeFileSync(installUnfinishedFile(w.home), "killed\n");
    assert.equal(reelKitReady(w.home), false);
    assert.equal((await w.install()).ok, true);
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
    // A failed one put back whole takes its mark away too.
    writeFileSync(join(w.home, "setup-not-ready"), "");
    assert.equal((await w.install()).ok, false);
    assert.ok(!existsSync(installUnfinishedFile(w.home)));
    assert.equal(reelKitReady(w.home), true);
  });
});

describe("curlFetch", () => {
  it("fetches with curl -q -fsSL over https alone, redirects too, with a stall limit, a size limit when the pin gives one, resuming when asked", async () => {
    const w = world();
    const dest = join(w.root, "got");
    const fetch = curlFetch({ curl: w.programs.curl, home: w.home });
    const url = "https://example.invalid/a";
    const r = await fetch(url, dest);
    assert.equal(r.code, 0);
    assert.equal(readFileSync(dest, "utf8"), "curl got https://example.invalid/a");
    assert.equal(dirname(dest), w.root);
    assert.equal((await fetch(url, dest, { bytes: 22 })).code, 0);
    assert.equal((await fetch(url, dest, { resume: true })).code, 0);
    assert.equal((await fetch(url, dest, { bytes: 22, resume: true, signal: new AbortController().signal })).code, 0);
    // -q first, so that no ~/.curlrc is read; a download moving less than 1 KB a second for two minutes ends; a file larger than the
    // pin says is refused; and -C - goes on from what is there.
    const plain = ["-q", "-fsSL", "--proto", "=https", "--proto-redir", "=https", "--connect-timeout", "60", "--speed-limit", "1024", "--speed-time", "120"];
    const runs = readFileSync(join(w.bin, "curl.log"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
    assert.deepEqual(runs, [
      [...plain, "-o", dest, url],
      [...plain, "--max-filesize", "22", "-o", dest, url],
      [...plain, "-C", "-", "-o", dest, url],
      [...plain, "--max-filesize", "22", "-C", "-", "-o", dest, url]
    ]);
  });
});

describe("setUpCutout: the cutout's whole downloads kept until the cutout is whole", () => {
  it("keeps the part of a download that came down whole when its time limit cuts the next, and the next run fetches only the rest", async () => {
    const w = world();
    const done = await w.install();
    assert.equal(done.ok, true, done.lines.join("\n"));
    // A Mac with no cutout: its model comes down whole, then the time limit ends onnxruntime-node's download part way.
    rmSync(cutoutHome(w.home), { recursive: true });
    const [node] = w.pin.cutout.packages;
    const tarball = Buffer.from(`npm tarball ${node.name} ${node.version}`);
    const slow = (url, dest, options = {}) => {
      if (url !== node.url) return w.fetch(url, dest, options);
      writeFileSync(dest, tarball.subarray(0, 5));
      return new Promise((ended) => options.signal.addEventListener("abort", () => ended({ code: null }), { once: true }));
    };
    assert.deepEqual(await setUpCutout(w.home, { pin: w.pin, tar: w.programs.tar, fetch: slow, timeoutMs: 300 }), { state: "failed", why: CUTOUT_WHY.timedOut });
    const partOf = (sha256) => join(reelKitHome(w.home), ".downloads", `${sha256}.part`);
    assert.equal(sha(readFileSync(partOf(w.pin.cutout.model.sha256))), w.pin.cutout.model.sha256);
    // The next run asks the host nothing for the model, and leaves no part once the cutout is whole.
    const asked = [];
    const rest = (url, dest, options) => (asked.push(url), w.fetch(url, dest, options));
    assert.deepEqual(await setUpCutout(w.home, { pin: w.pin, tar: w.programs.tar, fetch: rest }), { state: "done", why: "" });
    assert.deepEqual(asked, w.pin.cutout.packages.map((p) => p.url));
    assert.equal(cutoutReady(w.home, w.pin), true);
    assert.deepEqual(leftovers(workFolder(w.home)), []);
  });
});

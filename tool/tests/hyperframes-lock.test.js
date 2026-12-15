// Studio's own lock files for each HyperFrames it installs (Jason, 2026-12-15: "pin everything HyperFrames downloads with lock files
// of Studio's own"). tool/hyperframes-lock/<version>/ holds a package.json and a package-lock.json, taken from the Mac Studio's working
// installs, and every Mac installs that version from them with npm ci, none of the package's own scripts run: so every one of
// HyperFrames' parts is pinned by its integrity string, not only the top package. A toolchain folder whose lock file is not Studio's
// own is installed again, once. Nothing here runs npm or reaches the network: npm is a stand-in, and every folder is a test's own.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PIN, lockDir, toolchainDiffers, toolchainDir, toolchainHolds } from "../hyperframes.js";
import { PIN as REEL_KIT_PIN } from "../reel-kit.js";
import { npmArgs, stageCli } from "../setup/install.js";
import { toolchainIn } from "./toolchain-world.js";

const lockOf = (version) => JSON.parse(readFileSync(join(lockDir(version), "package-lock.json"), "utf8"));
const manifestOf = (version) => JSON.parse(readFileSync(join(lockDir(version), "package.json"), "utf8"));

describe("Studio's lock files, one folder for each HyperFrames a pin names", () => {
  for (const [whose, pin] of [["Studio's own", PIN], ["Reel Kit's", REEL_KIT_PIN.hyperframes]]) {
    it(`holds ${whose} HyperFrames ${pin.version}: a package.json asking for exactly that version, and a lock file that gives it the pin's integrity string`, () => {
      assert.ok(lockDir(pin.version).endsWith(join("tool", "hyperframes-lock", pin.version)), lockDir(pin.version));
      assert.deepEqual(manifestOf(pin.version), { dependencies: { hyperframes: pin.version } });
      const lock = lockOf(pin.version);
      assert.equal(lock.lockfileVersion, 3);
      assert.deepEqual(lock.packages[""].dependencies, { hyperframes: pin.version });
      assert.equal(lock.packages["node_modules/hyperframes"].version, pin.version);
      assert.equal(lock.packages["node_modules/hyperframes"].integrity, pin.integrity);
    });
    it(`pins every part of ${whose} HyperFrames ${pin.version}: each from npm's registry with a sha512 integrity string, none linked or taken from a folder`, () => {
      const parts = Object.entries(lockOf(pin.version).packages).filter(([path]) => path !== "");
      assert.ok(parts.length > 100, `${parts.length} parts`);
      for (const [path, part] of parts) {
        assert.ok(path.startsWith("node_modules/"), path);
        assert.equal(part.link, undefined, path);
        assert.match(part.resolved, /^https:\/\/registry\.npmjs\.org\//, path);
        assert.match(part.integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/, path);
      }
    });
  }
  it("names no folder for what is not a version, so that no folder outside tool/hyperframes-lock is read for one", () => {
    for (const version of ["", "../0.8.208", "0.8", "latest", "0.8.208/..", null, 5]) assert.throws(() => lockDir(version), String(version));
  });
});

describe("toolchainHolds and toolchainDiffers: a toolchain whose lock file is not Studio's own is not the pin", () => {
  it("reads lock: true only when the folder's lock file is Studio's own, byte for byte", () => {
    const m = toolchainIn();
    assert.equal(toolchainHolds(m.home).lock, true);
    assert.equal(toolchainDiffers(toolchainHolds(m.home)), "");
    m.done();
  });
  it("reads lock: false for a lock file npm install left, with the pin's integrity string for the top package but its own parts", () => {
    for (const [what, lock] of [
      ["another lock file, with the pin's integrity string", JSON.stringify(lockOf(PIN.version))],
      ["Studio's own, one part changed", readFileSync(join(lockDir(PIN.version), "package-lock.json"), "utf8").replace(/"version": "\d+\.\d+\.\d+"/, '"version": "9.9.9"')],
      ["no lock file", null]
    ]) {
      const m = toolchainIn({ lock });
      const held = toolchainHolds(m.home);
      assert.equal(held.lock, false, what);
      assert.equal(toolchainDiffers(held), `version ${PIN.version}, but not as the pin has it`, what);
      m.done();
    }
  });
});

describe("stageCli installs from Studio's lock files with npm ci", () => {
  /** A made-up home with a tools folder, and a `run` that records the toolchain folder as npm found it. */
  function mac() {
    const home = mkdtempSync(join(tmpdir(), "brimm-lock-"));
    const calls = [];
    const run = async (program, args) => {
      const dir = toolchainDir(home);
      const read = (file) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8") : null);
      calls.push({ program, args, manifest: read("package.json"), lock: read("package-lock.json") });
      return { code: 0 };
    };
    return { home, tools: join(home, "tools"), calls, run, done: () => rmSync(home, { recursive: true, force: true }) };
  }
  it("asks npm for ci in the toolchain folder, none of the package's scripts run, and never names a version for npm to choose", () => {
    assert.deepEqual(npmArgs("/h"), ["ci", "--prefix", toolchainDir("/h"), "--ignore-scripts", "--no-fund", "--no-audit"]);
  });
  it("puts Studio's package.json and lock file in the folder before npm runs, over whatever lock file was there", async () => {
    const m = mac();
    mkdirSync(toolchainDir(m.home), { recursive: true });
    writeFileSync(join(toolchainDir(m.home), "package-lock.json"), "{}");
    let looked = 0;
    const differs = () => (looked++ === 0 ? `version ${PIN.version}, but not as the pin has it` : "");
    assert.equal(await stageCli({ home: m.home, tools: m.tools, progress: () => {}, run: m.run, differs }), "done");
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].manifest, readFileSync(join(lockDir(PIN.version), "package.json"), "utf8"));
    assert.equal(m.calls[0].lock, readFileSync(join(lockDir(PIN.version), "package-lock.json"), "utf8"));
    m.done();
  });
  it("installs again a folder that holds the pinned version but not Studio's lock file, and leaves one that holds both", async () => {
    const again = toolchainIn({ lock: JSON.stringify(lockOf(PIN.version)) });
    let ran = 0;
    const run = async () => {
      ran++;
      writeFileSync(join(toolchainDir(again.home), "package-lock.json"), readFileSync(join(lockDir(PIN.version), "package-lock.json")));
      return { code: 0 };
    };
    assert.equal(await stageCli({ home: again.home, tools: "/tools", progress: () => {}, run }), "done");
    assert.equal(ran, 1);
    again.done();
    const kept = toolchainIn();
    assert.equal(await stageCli({ home: kept.home, tools: "/tools", progress: () => {}, run: async () => assert.fail("npm ran") }), "skipped");
    kept.done();
  });
});

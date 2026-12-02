// Studio Check's status, written twice (health.js): on this Mac beside its settings, and into BRIMM Video's .studio-status by
// Dropbox's safe writer, but only when it holds to the schema, BRIMM Video is there, and its folder is not in the drop folder. Then
// studioCheck, which runs the checks and writes, and `node health.js run [--print]`. Every program is a stand-in (health-world.js).
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildOf } from "../build.js";
import { DEV_CHECK, command, readHighestBuild, runHealth, studioCheck, writeStatus } from "../health.js";
import { localStatusFile, statusFault } from "../health-status.js";
import { writeSetUp } from "../set-up.js";
import { runsFolder } from "../settings.js";
import { writeStudio } from "../studio.js";
import { WHOLE } from "./app-copy.js";
import { healthWorld } from "./health-world.js";

const TOOL = dirname(dirname(fileURLToPath(import.meta.url)));
const now = Date.UTC(2026, 11, 5, 14, 3);
const sharedOf = (w) => join(w.root, ".studio-status", "studio-test.json");

let w;
let status;
beforeEach(async () => {
  w = healthWorld();
  writeStudio(w.home, { checkout: w.checkout, node: w.node });
  writeSetUp(w.home, WHOLE);
  status = await runHealth({ home: w.home, app: w.app, tools: w.tools, build: buildOf(w.checkout), now, deps: w.deps });
  assert.equal(statusFault(status), "");
});
afterEach(() => w.done());

describe("writeStatus", () => {
  it("writes both copies, the same text, when BRIMM Video is there", async () => {
    assert.deepEqual(writeStatus(status, { home: w.home, now }), { local: true, shared: "written" });
    const text = JSON.stringify(status, null, 2) + "\n";
    assert.equal(readFileSync(localStatusFile(w.home), "utf8"), text);
    assert.equal(readFileSync(sharedOf(w), "utf8"), text);
    assert.deepEqual(readdirSync(runsFolder(w.home)), []);
    assert.deepEqual(readdirSync(dirname(localStatusFile(w.home))).filter((name) => name.endsWith(".tmp")), []);
  });

  it("leaves the shared copy alone when only the hour changed and it is less than a day old", () => {
    writeStatus(status, { home: w.home, now });
    const later = { ...status, written: "2026-12-05T20" };
    assert.deepEqual(writeStatus(later, { home: w.home, now: now + 6 * 3600000 }), { local: true, shared: "unchanged" });
    assert.equal(JSON.parse(readFileSync(sharedOf(w), "utf8")).written, status.written);
    assert.equal(JSON.parse(readFileSync(localStatusFile(w.home), "utf8")).written, "2026-12-05T20");
  });

  it("writes it again on any change, and after a day", () => {
    writeStatus(status, { home: w.home, now });
    const low = { ...status, checks: { ...status.checks, disk: "fail:low" } };
    assert.deepEqual(writeStatus(low, { home: w.home, now: now + 3600000 }), { local: true, shared: "written" });
    assert.equal(JSON.parse(readFileSync(sharedOf(w), "utf8")).checks.disk, "fail:low");
    writeStatus(status, { home: w.home, now });
    const dayOn = { ...status, written: "2026-12-06T14" };
    assert.deepEqual(writeStatus(dayOn, { home: w.home, now: now + 24 * 3600000 }), { local: true, shared: "written" });
    assert.equal(JSON.parse(readFileSync(sharedOf(w), "utf8")).written, "2026-12-06T14");
  });

  it("writes only the local copy, and makes nothing, when BRIMM Video's folder is gone", () => {
    rmSync(w.root, { recursive: true });
    assert.deepEqual(writeStatus(status, { home: w.home, now }), { local: true, shared: "no-root" });
    assert.equal(existsSync(w.root), false);
    assert.equal(existsSync(localStatusFile(w.home)), true);
  });

  it("refuses a status folder inside the drop folder", () => {
    assert.deepEqual(writeStatus(status, { home: w.home, now, settings: { ...w.settings, dropPath: w.root } }), { local: true, shared: "in-drop" });
    assert.equal(existsSync(join(w.root, ".studio-status")), false);
  });

  it("writes a status that does not hold to the schema nowhere, and leaves both copies as they were", () => {
    const bads = [{ ...status, app: { ...status.app, commit: "unknown" } }, { ...status, app: { ...status.app, version: "1.4.2 (local)" } }, { ...status, checks: { ...status.checks, disk: "fail:Jane Roe" } }];
    for (const bad of bads) {
      assert.deepEqual(writeStatus(bad, { home: w.home, now }), { local: false, shared: "refused" });
      assert.equal(existsSync(join(w.root, ".studio-status")), false);
      assert.equal(existsSync(localStatusFile(w.home)), false);
    }
    writeStatus(status, { home: w.home, now });
    const text = JSON.stringify(status, null, 2) + "\n";
    for (const bad of bads) {
      assert.deepEqual(writeStatus(bad, { home: w.home, now: now + 2 * 24 * 3600000 }), { local: false, shared: "refused" });
      assert.equal(readFileSync(localStatusFile(w.home), "utf8"), text);
      assert.equal(readFileSync(sharedOf(w), "utf8"), text);
    }
    assert.equal(readFileSync(localStatusFile(w.home), "utf8").includes("Jane Roe"), false);
  });

  it("writes the shared copy again when the hour it holds is still to come", () => {
    writeStatus(status, { home: w.home, now });
    writeFileSync(sharedOf(w), JSON.stringify({ ...status, written: "2026-12-07T02" }, null, 2) + "\n");
    assert.deepEqual(writeStatus(status, { home: w.home, now }), { local: true, shared: "written" });
    assert.equal(JSON.parse(readFileSync(sharedOf(w), "utf8")).written, status.written);
  });

  it("never reads a shared copy Dropbox has not brought down: it writes the status without comparing", () => {
    writeStatus(status, { home: w.home, now });
    const asked = [];
    let read = false;
    const deps = { isWhole: (file) => (asked.push(file), false), readFile: () => { read = true; throw new Error("a read of a placeholder"); } };
    assert.deepEqual(writeStatus(status, { home: w.home, now, deps }), { local: true, shared: "written" });
    assert.deepEqual(asked, [sharedOf(w)]);
    assert.equal(read, false);
  });

  it("says failed, and still writes locally, when the shared write throws", () => {
    assert.deepEqual(writeStatus(status, { home: w.home, now, writer: () => { throw new Error("EXDEV"); } }), { local: true, shared: "failed" });
    assert.equal(existsSync(localStatusFile(w.home)), true);
  });
});

describe("Studio Check on a made-up Mac with clients' names everywhere", () => {
  it("puts none of them, no path and no email in either copy", async () => {
    const w = healthWorld({ clients: true });
    try {
      writeStudio(w.home, { checkout: w.checkout, node: w.node });
      const status = await studioCheck({ home: w.home, app: w.app, tools: w.tools, build: buildOf(w.checkout), now, deps: w.deps });
      assert.equal(status.checks.access, "fail:refused");
      for (const text of [readFileSync(localStatusFile(w.home), "utf8"), readFileSync(sharedOf(w), "utf8")])
        for (const word of ["Jane", "Roe", "jane.roe", "@", "intake", w.home, w.app, w.root, "/"]) assert.equal(text.includes(word), false, word);
    } finally {
      w.done();
    }
  });
});

describe("studioCheck", () => {
  it("checks, writes and keeps the highest build on an installed copy", async () => {
    const got = await studioCheck({ home: w.home, app: w.app, tools: w.tools, build: buildOf(w.checkout), now, deps: w.deps });
    assert.deepEqual(got, status);
    assert.equal(existsSync(sharedOf(w)), true);
    assert.equal(readHighestBuild(w.home), 142);
  });

  it("gives null and writes nothing for a copy that is not installed, a broken build, or settings that cannot be read", async () => {
    const build = buildOf(w.checkout);
    assert.equal(await studioCheck({ home: w.home, app: w.app, build: { mode: "dev" }, now, deps: w.deps }), null);
    assert.equal(await studioCheck({ home: w.home, app: w.app, build: { ...build, broken: true }, now, deps: w.deps }), null);
    rmSync(join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json"));
    assert.equal(await studioCheck({ home: w.home, app: w.app, build, now, deps: w.deps }), null);
    assert.equal(existsSync(localStatusFile(w.home)), false);
    assert.equal(existsSync(join(w.root, ".studio-status")), false);
    assert.equal(readHighestBuild(w.home), null);
  });
});

describe("node health.js run", () => {
  it("on a checkout, says so and writes nothing", () => {
    const home = mkdtempSync(join(tmpdir(), "brimm-health-cli-"));
    try {
      const r = spawnSync(process.execPath, [join(TOOL, "health.js"), "run"], { encoding: "utf8", env: { ...process.env, BRIMM_VIDEO_HOME: home } });
      assert.deepEqual([r.status, r.stdout], [0, DEV_CHECK + "\n"]);
      assert.deepEqual(readdirSync(home), []);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("says why a home it is given cannot be its home, and ends with 2", () => {
    const r = spawnSync(process.execPath, [join(TOOL, "health.js"), "run"], { encoding: "utf8", env: { ...process.env, BRIMM_VIDEO_HOME: "not/whole" } });
    assert.deepEqual([r.status, r.stdout, r.stderr], [2, "", "BRIMM_VIDEO_HOME must be a whole path: not/whole.\n"]);
  });

  it("--print gives the status and writes nothing; run writes and says what became of the shared copy", async () => {
    const printed = await command(["run", "--print"], { home: w.home, checkout: w.checkout, now, deps: w.deps });
    assert.equal(printed.status, 0);
    assert.equal(statusFault(JSON.parse(printed.text)), "");
    assert.equal(printed.text, JSON.stringify(status, null, 2) + "\n");
    assert.equal(existsSync(localStatusFile(w.home)), false);
    assert.equal(readHighestBuild(w.home), null);
    const ran = await command(["run"], { home: w.home, checkout: w.checkout, now, deps: w.deps });
    assert.equal(ran.status, 0);
    assert.equal(ran.text, JSON.stringify(status, null, 2) + "\nShared copy: written.\n");
    assert.equal(existsSync(localStatusFile(w.home)), true);
    assert.equal(readHighestBuild(w.home), 142);
    const again = await command(["run"], { home: w.home, checkout: w.checkout, now, deps: w.deps });
    assert.equal(again.text.endsWith("\nShared copy: not changed since it was last written.\n"), true);
  });

  it("says why the shared copy was not written", async () => {
    rmSync(w.root, { recursive: true });
    const ran = await command(["run"], { home: w.home, checkout: w.checkout, now, deps: w.deps });
    assert.equal(ran.text.endsWith("\nShared copy: not written, since BRIMM Video's folder is not there.\n"), true);
  });

  it("says so, and writes nothing, when the settings cannot be read", async () => {
    rmSync(join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json"));
    assert.deepEqual(await command(["run"], { home: w.home, checkout: w.checkout, now, deps: w.deps }), { text: "This Mac's BRIMM Video settings cannot be read, so Studio Check wrote nothing.\n", status: 1 });
    assert.equal(existsSync(localStatusFile(w.home)), false);
  });

  it("says so, and writes nothing, when this copy's build file cannot be read", async () => {
    writeFileSync(join(w.checkout, "build.json"), "{");
    assert.deepEqual(await command(["run"], { home: w.home, checkout: w.checkout, now, deps: w.deps }), { text: "BRIMM Video Studio's own build file cannot be read on this Mac, so Studio Check wrote nothing. Open BRIMM Video Studio and choose Repair.\n", status: 1 });
    assert.equal(existsSync(localStatusFile(w.home)), false);
  });

  it("refuses other words", async () => assert.deepEqual(await command(["check"], { home: w.home, checkout: w.checkout }), { fault: "Usage: node health.js run [--print]" }));
});

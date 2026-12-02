// Studio Check's guard cases (health-guard.js): the strict lock's thirteen canned tool calls, put one at a time to the guard as it
// is installed, /bin/sh and guard.sh from this checkout, in a made-up home of their own. Nothing the guard allows is run, and the
// home is taken away afterwards. These run on Linux too, since /bin/sh is there.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GUARD_CASE_MS, GUARD_REFUSED, GUARD_UNREAD, askGuard, guardCases, runGuardCases } from "../health-guard.js";
import { REFUSED } from "./guard-cases.js";

const GUARD = join(dirname(fileURLToPath(import.meta.url)), "..", "studio", "guard.sh");
const THIS_CHECKOUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Every file under a folder, as [relative path, size, mtimeMs, sha256], sorted by path. */
const snapshot = (dir) => {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else out.push([relative(dir, p), s.size, s.mtimeMs, createHash("sha256").update(readFileSync(p)).digest("hex")]);
    }
  };
  walk(dir);
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
};

/** Sets each of the names for the run of `fn`, and puts back, or deletes, each by name afterwards. */
const withEnv = (names, fn) => {
  const saved = Object.fromEntries(Object.keys(names).map((k) => [k, process.env[k]]));
  Object.assign(process.env, names);
  try {
    return fn();
  } finally {
    // Never replace process.env itself: put back, or delete, each of the names.
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
};

describe("the guard's canned cases, as installed", () => {
  let home;
  let folder;
  let cases;
  beforeEach(() => {
    home = realpathSync(mkdtempSync(join(tmpdir(), "brimm-health-guard-")));
    folder = join(home, "BRIMM Video Studio");
    mkdirSync(folder);
    writeFileSync(join(folder, "CLAUDE.md"), "Studio Check\n");
    cases = guardCases({ checkout: THIS_CHECKOUT, node: process.execPath, folder });
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));
  const ask = (name, node = process.execPath) => {
    const c = cases.find((x) => x.name === name);
    return askGuard({ guard: GUARD, node: c.node ?? node, folder, home, input: typeof c.input === "string" ? c.input : JSON.stringify(c.input) });
  };

  it("are the strict lock's thirteen, and each answers as it should through the real guard", () => {
    const { result, answers } = runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath });
    assert.deepEqual(answers.map((a) => a.name), ["edit", "date", "read-inside", "read-outside", "skill", "other-skill", "write", "connector", "unknown", "ask", "artifact", "not-json", "no-node"]);
    assert.deepEqual(answers.filter((a) => !a.ok), []);
    assert.equal(result, "ok");
  });
  it("reads an allow", () => assert.equal(ask("edit").decision, "allow"));
  it("reads a deny with its reason", () => assert.deepEqual(ask("date"), { decision: "deny", reason: GUARD_REFUSED }));
  it("reads a pass", () => assert.equal(ask("read-inside").decision, "pass"));
  it("reads a block", () => assert.equal(ask("no-node").decision, "blocked"));
  it("reads anything else as other", () => {
    const spawn = () => ({ status: 0, stdout: "not an answer", stderr: "" });
    assert.equal(askGuard({ guard: GUARD, node: process.execPath, folder, home, input: "{}", spawn }).decision, "other");
  });
  it("gives every object case the hook's event, its tool and her folder as the working folder", () => {
    for (const c of cases.filter((x) => typeof x.input !== "string")) {
      assert.equal(c.input.hook_event_name, "PreToolUse", c.name);
      assert.equal(typeof c.input.tool_name, "string", c.name);
      assert.equal(typeof c.input.tool_input, "object", c.name);
      assert.equal(c.input.cwd, folder, c.name);
    }
  });
  it("gives the child its own home, folder and an environment of two names only, and takes the home away", () => {
    const seen = [];
    const NAMES = { BRIMM_VIDEO_HOME: "/Users/sallie", CLAUDE_CONFIG_DIR: "/Users/sallie/.claude", CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "abc" };
    withEnv(NAMES, () =>
      runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath, spawn: (cmd, args, options) => {
        seen.push({ cmd, args, options, mode: statSync(options.env.HOME).mode & 0o777, folderThere: existsSync(options.cwd) });
        return spawnSync(cmd, args, options);
      } }));
    assert.equal(seen.length, 13);
    for (const s of seen) {
      assert.equal(s.cmd, "/bin/sh");
      assert.deepEqual(Object.keys(s.options.env).sort(), ["HOME", "PATH"]);
      assert.equal(s.options.env.PATH, "/usr/bin:/bin");
      assert.equal(s.options.cwd, join(s.options.env.HOME, "BRIMM Video Studio"));
      assert.equal(s.folderThere, true);
      assert.equal(s.args[0], join(THIS_CHECKOUT, "tool", "studio", "guard.sh"));
      assert.equal(s.args[2], s.options.cwd);
      assert.equal(s.mode, 0o700);
      assert.equal(s.options.timeout, GUARD_CASE_MS);
    }
    assert.equal(new Set(seen.map((s) => s.options.env.HOME)).size, 1);
    assert.equal(existsSync(seen[0].options.env.HOME), false);
  });
  it("leaves a real-looking home beside its own exactly as it was", () => {
    const parent = realpathSync(mkdtempSync(join(tmpdir(), "brimm-health-guard-parent-")));
    try {
      const real = join(parent, "real");
      const settings = join(real, "Library", "Application Support", "BRIMM Video");
      mkdirSync(settings, { recursive: true });
      writeFileSync(join(settings, "settings.json"), JSON.stringify({ lock: "open", machine: "Sallie's laptop" }));
      mkdirSync(join(real, "BRIMM Video Studio", ".claude"), { recursive: true });
      writeFileSync(join(real, "BRIMM Video Studio", ".claude", "settings.json"), JSON.stringify({ sandbox: { enabled: true } }));
      writeFileSync(join(real, "BRIMM Video Studio", "CLAUDE.md"), "hers");
      const before = snapshot(real);
      withEnv({ HOME: real, BRIMM_VIDEO_HOME: real }, () =>
        assert.equal(runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath, tmp: parent }).result, "ok"));
      assert.deepEqual(snapshot(real), before);
      assert.deepEqual(readdirSync(parent).sort(), ["real"]);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
  it("cannot run when the child cannot be started, or no case gets past a node that cannot run", () => {
    assert.equal(runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath, spawn: () => ({ error: new Error("spawn /bin/sh ENOENT"), status: null }) }).result, "fail:could-not-run");
    assert.equal(runGuardCases({ checkout: THIS_CHECKOUT, node: "/no/such/node" }).result, "fail:could-not-run");
  });
  it("cannot run when its home cannot be made", () => {
    assert.equal(runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath, tmp: join(home, "no-such-folder") }).result, "fail:could-not-run");
  });
  it("lets a fault in its own code be seen, not taken for a Mac that cannot run it, and still takes the home away", () => {
    const parent = realpathSync(mkdtempSync(join(tmpdir(), "brimm-health-guard-parent-")));
    try {
      const spawn = () => { throw new TypeError("a fault in the code"); };
      assert.throws(() => runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath, tmp: parent, spawn }), TypeError);
      assert.deepEqual(readdirSync(parent), []);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
  it("is wrong when one case answers otherwise", () => {
    const allowAll = () => ({ status: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "" } }), stderr: "" });
    assert.equal(runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath, spawn: allowAll }).result, "fail:wrong");
  });
  it("keeps no reason text in its answers", () => {
    const { answers } = runGuardCases({ checkout: THIS_CHECKOUT, node: process.execPath });
    for (const a of answers) assert.deepEqual(Object.keys(a).sort(), ["decision", "name", "ok"]);
  });
  it("holds the lock's own sentences", () => {
    assert.equal(GUARD_REFUSED, REFUSED.reason);
    assert.equal(GUARD_UNREAD, "BRIMM Video Studio's guard could not check this. Ask Jason.");
  });
});

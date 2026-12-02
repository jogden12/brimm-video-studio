// The final render's network probe (spikes/2026-12-02-render-no-network/netprobe.mjs), in a dry run: a made-up home, the stand-in for
// sandbox-exec (tests/stand-ins/sandbox-exec.mjs, which writes down each profile and runs the rest unsandboxed) and a stand-in for Reel
// Kit's Python that prints what a run would. No test runs the real sandbox-exec, the real Python, or opens a connection: the by-hand
// step on the Reel Kit By-Hand Checks page runs the probe for real on the Mac Studio.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROME_NEEDS } from "../reel-kit-profile.js";
import { renderProfiles } from "../reel-kit-render.js";
import { kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { settingsFileOf, workerTmp } from "../reel-kit-worker.js";
import { factsOf, readSettings } from "../settings.js";

const PROBE = fileURLToPath(new URL("../../spikes/2026-12-02-render-no-network/netprobe.mjs", import.meta.url));
const SANDBOX = fileURLToPath(new URL("./stand-ins/sandbox-exec.mjs", import.meta.url));
const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

/** A made-up Mac: its settings, Reel Kit's kit folder, a stand-in sandbox-exec, and a stand-in Python that prints, for each port it is
    given, a line per address as the probe's own Python prints one. Its first run is under the render's Python profile, its second
    under HyperFrames' (the probe runs them in that order): `first` and `second` say what each prints for a port (by default, blocked
    under the first, and under the second connected for 8000 and nothing listening for any other). */
function world({ first = () => "blocked", second = (port) => (port === "8000" ? "connected" : "refused") } = {}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "rk netprobe-")));
  homes.push(home);
  assert.notEqual(home, realpathSync(homedir()));
  const settings = join(home, "Library", "Application Support", "BRIMM Video", "settings.json");
  mkdirSync(dirname(settings), { recursive: true });
  writeFileSync(settings, `${JSON.stringify({ version: 1, machine: "Dry", root: join(home, "Dropbox", "BRIMM Video"), checkout: CHECKOUT, import: "light", readings: true, handoffVersion: 2, drop: "Drop", app: "hyperframes" })}\n`);
  mkdirSync(join(kitDir(home), "pipeline"), { recursive: true });
  const sandboxExec = join(home, "sandbox-exec");
  writeFileSync(sandboxExec, `#!/bin/sh\nSANDBOX_EXEC_LOG='${join(home, "sandbox-exec.log")}' exec '${process.execPath}' '${SANDBOX}' "$@"\n`);
  chmodSync(sandboxExec, 0o755);
  const answers = { first: {}, second: {} };
  for (const port of ["8000", "8787", "9999"]) {
    answers.first[port] = first(port);
    answers.second[port] = second(port);
  }
  mkdirSync(dirname(venvPython(home)), { recursive: true });
  writeFileSync(join(home, "python-answers.json"), JSON.stringify(answers));
  writeFileSync(venvPython(home), `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const count = ${JSON.stringify(join(home, "python-count"))};
const n = existsSync(count) ? Number(readFileSync(count, "utf8")) + 1 : 1;
writeFileSync(count, String(n));
appendFileSync(${JSON.stringify(join(home, "python.log"))}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), env: process.env }) + "\\n");
const answers = JSON.parse(readFileSync(${JSON.stringify(join(home, "python-answers.json"))}, "utf8"))[n === 1 ? "first" : "second"];
for (const port of process.argv.slice(5)) for (const host of ["127.0.0.1", "::1"]) process.stdout.write(host + " " + port + " " + answers[port] + "\\n");
`);
  chmodSync(venvPython(home), 0o755);
  return { home, sandboxExec };
}

const probe = (env, args = []) => spawnSync(process.execPath, [PROBE, ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } });
const lines = (path) => (existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

describe("the final render's network probe", () => {
  it("runs Reel Kit's Python under the render's own Python profile, then under HyperFrames' as the control, and passes when only the control connects", () => {
    const w = world();
    const r = probe({ NETPROBE_HOME: w.home, NETPROBE_SANDBOX_EXEC: w.sandboxExec });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^netprobe: dry run, sandbox program .*sandbox-exec, home /m);
    assert.match(r.stdout, /^PASS: /m);
    assert.match(r.stdout, /127\.0\.0\.1:8000 blocked by the sandbox/);
    assert.match(r.stdout, /127\.0\.0\.1:8787 blocked by the sandbox/);
    assert.match(r.stdout, /127\.0\.0\.1:8000 connected \(nothing was sent\)/);
    // Two runs through the sandbox: the Python's profile first (no network: none of CHROME_NEEDS), then HyperFrames'.
    const [py, control, ...more] = lines(join(w.home, "sandbox-exec.log"));
    assert.deepEqual(more, []);
    assert.equal(py.args[0], "-f");
    assert.deepEqual(py.args.slice(2, 5), [venvPython(w.home), "-I", "-c"]);
    assert.deepEqual(py.args.slice(6), ["8000", "8787"], "the two ports, by default");
    assert.deepEqual(control.args.slice(2), py.args.slice(2), "the same Python, the same words");
    const pyLines = py.profile.split("\n");
    const hfLines = control.profile.split("\n");
    assert.deepEqual(pyLines, hfLines.filter((line) => !CHROME_NEEDS.includes(line)));
    for (const line of CHROME_NEEDS) assert.ok(hfLines.includes(line), line);
    // They are the render's own profiles, made by the render's own function for a copy of the same shape in a temp folder of the probe's.
    const tmp = workerTmp(w.home, "netprobe.render");
    const facts = factsOf(w.home, readSettings(w.home).settings, {});
    const made = renderProfiles({ checkout: CHECKOUT, home: w.home, copy: join(tmp, "project"), dir: join(tmp, "edit"), tmp, facts, node: process.execPath });
    assert.equal(py.profile, made.python);
    assert.equal(control.profile, made.hf);
    // The Python sends nothing: its words open a connection and close it.
    const code = py.args[5];
    assert.match(code, /connect\(/);
    assert.doesNotMatch(code, /send|write\(|urllib|http/);
    // It runs in the copy, in the render's own environment.
    const [ran] = lines(join(w.home, "python.log"));
    assert.equal(ran.cwd, join(realpathSync(join(reelKitHome(w.home), "tmp")), "netprobe.render", "project"));
    assert.equal(ran.env.REEL_KIT_HOME, reelKitHome(w.home));
    assert.equal(ran.env.TMPDIR, tmp);
    // Nothing is left: its temp folder and both profiles are taken away.
    assert.ok(!existsSync(tmp));
    assert.ok(!existsSync(join(dirname(settingsFileOf(w.home, "x")), "netprobe.render.sb")));
    assert.ok(!existsSync(join(dirname(settingsFileOf(w.home, "x")), "netprobe.render-hf.sb")));
  });

  it("takes the ports it is given", () => {
    const w = world();
    const r = probe({ NETPROBE_HOME: w.home, NETPROBE_SANDBOX_EXEC: w.sandboxExec }, ["8000", "9999"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(lines(join(w.home, "sandbox-exec.log"))[0].args.slice(6), ["8000", "9999"]);
    assert.equal(probe({ NETPROBE_HOME: w.home, NETPROBE_SANDBOX_EXEC: w.sandboxExec }, ["80; rm"]).status, 2);
    assert.equal(probe({ NETPROBE_HOME: w.home, NETPROBE_SANDBOX_EXEC: w.sandboxExec }, ["70000"]).status, 2);
  });

  it("fails when the render's Python reaches anything, or is refused for any other reason than the sandbox", () => {
    for (const first of [(port) => (port === "8787" ? "connected" : "blocked"), () => "refused", () => "timeout"]) {
      const w = world({ first });
      const r = probe({ NETPROBE_HOME: w.home, NETPROBE_SANDBOX_EXEC: w.sandboxExec });
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stdout, /^FAIL: /m);
    }
  });

  it("fails when the control reaches nothing: then the probe can't tell the sandbox from a server that is down", () => {
    const w = world({ second: () => "refused" });
    const r = probe({ NETPROBE_HOME: w.home, NETPROBE_SANDBOX_EXEC: w.sandboxExec });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /^FAIL: .*control/m);
  });

  it("never runs a stand-in for the sandbox against the real home", () => {
    const w = world();
    const r = probe({ NETPROBE_SANDBOX_EXEC: w.sandboxExec });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /NETPROBE_HOME/);
    const real = probe({ NETPROBE_HOME: homedir(), NETPROBE_SANDBOX_EXEC: w.sandboxExec });
    assert.equal(real.status, 2);
    assert.deepEqual(lines(join(w.home, "sandbox-exec.log")), []);
  });
});

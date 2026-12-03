// Upkeep's and the take-over's programs pass the signals launchd sends on to node (review 2, completeness-1). A child of Foundation's
// Process sits in a process group of its own, so launchd's TERM at a log-out or a boot-out reaches the Swift program alone: unless it
// is passed on, node is left running and never runs its handler (upkeep.js's letGoOnSignals, which stops Reel Kit's chore and lets
// its locks go). Each test compiles the app's whole program from Sources/ (the plain half of SparkleUpdater.swift, without Sparkle),
// puts it in a made-up app whose node is a shell script that traps the signal, starts it with --upkeep or --take-over, as launchd
// does, sends the signal to the Swift program once node's trap is set, and reads how node and the program ended. HOME is a made-up
// folder; nothing here touches launchd or the real home.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODULES, noChecker } from "./studio-app-check.js";

const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));

/** The longest the program's compile may take, in milliseconds. */
const COMPILE_LIMIT = 180000;

let made = null;

/** The app's whole program, compiled once from every Sources/ file into a binary named by a hash of them, and its path. */
function programPath() {
  if (made) return made;
  const names = readdirSync(SOURCES).filter((name) => name.endsWith(".swift")).sort();
  const hash = createHash("sha256");
  for (const name of names) {
    hash.update(name);
    hash.update("\0");
    hash.update(readFileSync(join(SOURCES, name)));
    hash.update("\0");
  }
  const binary = join(tmpdir(), `brimm-studio-program-${hash.digest("hex").slice(0, 16)}`);
  if (!existsSync(binary)) {
    mkdirSync(MODULES, { recursive: true });
    // Made under a name of its own and renamed, so that test files running at the same time never run a half-written binary.
    const temp = `${binary}.${process.pid}.${Date.now()}.tmp`;
    const flags = ["-Onone", "-swift-version", "5", "-target", "arm64-apple-macos13.0", "-module-cache-path", MODULES, "-o", temp];
    const ran = spawnSync("/usr/bin/swiftc", [...flags, ...names.map((name) => join(SOURCES, name))], { encoding: "utf8", timeout: COMPILE_LIMIT });
    if (ran.status !== 0) {
      rmSync(temp, { force: true });
      throw new Error(`the app's program did not compile (status ${ran.status}):\n${`${ran.stderr ?? ""}`.trim().split("\n").slice(-20).join("\n")}`);
    }
    renameSync(temp, binary);
  }
  made = binary;
  return made;
}

/** The folders this file has made, each removed when the file ends. */
const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/**
 * A made-up app with the compiled program in Contents/MacOS, and a node that is a shell script: it writes its process number into
 * `pid`, adds a line to `starts` each time it is started, traps `name` (writing "got <name>" into `got` and ending with `code`), says
 * it is `ready` and then waits. Its tool folder holds empty upkeep.js and take-over.js, which only name the scripts.
 */
function makeApp(name, code) {
  const folder = mkdtempSync(join(tmpdir(), "brimm-studio-pass-on-"));
  folders.push(folder);
  const app = join(folder, "BRIMM Video Studio.app");
  const macos = join(app, "Contents", "MacOS");
  const bin = join(app, "Contents", "Resources", "node", "bin");
  const tool = join(app, "Contents", "Resources", "Studio", "tool");
  const home = join(folder, "home");
  for (const dir of [macos, bin, tool, home]) mkdirSync(dir, { recursive: true });
  copyFileSync(programPath(), join(macos, "BRIMM Video Studio"));
  chmodSync(join(macos, "BRIMM Video Studio"), 0o755);
  for (const script of ["upkeep.js", "take-over.js"]) writeFileSync(join(tool, script), "");
  const at = (file) => join(folder, file);
  writeFileSync(
    join(bin, "node"),
    [
      "#!/bin/sh",
      `printf '%s\\n' "$$" > '${at("pid")}'`,
      `printf '%s\\n' "$*" >> '${at("starts")}'`,
      `trap 'printf "got ${name}\\n" >> "${at("got")}"; exit ${code}' ${name}`,
      `: > '${at("ready")}'`,
      "while :; do sleep 0.1; done",
      ""
    ].join("\n")
  );
  chmodSync(join(bin, "node"), 0o755);
  return { program: join(macos, "BRIMM Video Studio"), home, pid: at("pid"), starts: at("starts"), got: at("got"), ready: at("ready") };
}

/** Whether process `pid` is still there. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Waits until `test()` is true, checking every 20 milliseconds, for at most `limit` milliseconds. */
async function until(test, limit = 10000) {
  const end = Date.now() + limit;
  while (!test()) {
    if (Date.now() > end) throw new Error("waited too long");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** Starts the program with `words` on a node that traps `name` and ends with `code`, sends `name` to the program once node's trap is
    set, and gives how the program ended, what node got, node's process number and the lines node was started with. */
async function signalled(words, name, code) {
  const made = makeApp(name, code);
  const child = spawn(made.program, words, { stdio: ["ignore", "ignore", "pipe"], env: { HOME: made.home, PATH: "/usr/bin:/bin" } });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const ended = new Promise((resolve) => child.on("exit", (code, signal) => resolve({ code, signal })));
  let node = null;
  let timer;
  try {
    await until(() => existsSync(made.ready));
    node = Number(readFileSync(made.pid, "utf8"));
    child.kill(`SIG${name}`);
    const end = await Promise.race([ended, new Promise((resolve) => (timer = setTimeout(() => resolve(null), 10000)))]);
    // node is given a moment to be gone, whatever the program did.
    await until(() => !alive(node), 3000).catch(() => {});
    const got = existsSync(made.got) ? readFileSync(made.got, "utf8") : "";
    return { end, stderr, got, node, starts: readFileSync(made.starts, "utf8").replace(/\n$/, "").split("\n") };
  } finally {
    clearTimeout(timer);
    // Nothing of the test is left running, whatever happened above.
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    if (node && alive(node)) process.kill(node, "SIGKILL");
  }
}

// The first test may wait for the compile, which has its own 180-second limit.
before(() => {
  if (!noChecker) programPath();
}, { timeout: 200000 });

describe("upkeep's and the take-over's programs pass signals on to node", { skip: noChecker }, () => {
  it("a TERM sent to upkeep's program reaches node's handler, and the program ends with node's 143, starting nothing more", async () => {
    const { end, stderr, got, node, starts } = await signalled(["--upkeep"], "TERM", 143);
    assert.equal(got, "got TERM\n", stderr);
    assert.deepEqual(end, { code: 143, signal: null }, stderr);
    assert.equal(alive(node), false);
    assert.equal(starts.length, 1);
    assert.match(starts[0], /upkeep\.js$/);
  });

  it("a HUP sent to upkeep's program reaches node's handler, and the program ends with node's 129", async () => {
    const { end, stderr, got, node } = await signalled(["--upkeep"], "HUP", 129);
    assert.equal(got, "got HUP\n", stderr);
    assert.deepEqual(end, { code: 129, signal: null }, stderr);
    assert.equal(alive(node), false);
  });

  it("a TERM sent to the take-over's program reaches node's handler, and the program ends with node's 143, starting no other phase", async () => {
    const { end, stderr, got, node, starts } = await signalled(["--take-over"], "TERM", 143);
    assert.equal(got, "got TERM\n", stderr);
    assert.deepEqual(end, { code: 143, signal: null }, stderr);
    assert.equal(alive(node), false);
    assert.equal(starts.length, 1);
    assert.match(starts[0], /take-over\.js may --holder \d+$/);
  });

  it("a HUP sent to the take-over's program reaches node's handler, and the program ends with node's 129", async () => {
    const { end, stderr, got, node } = await signalled(["--take-over"], "HUP", 129);
    assert.equal(got, "got HUP\n", stderr);
    assert.deepEqual(end, { code: 129, signal: null }, stderr);
    assert.equal(alive(node), false);
  });
});

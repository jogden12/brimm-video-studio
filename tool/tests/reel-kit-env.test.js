// Reel Kit's quiet environment and the npx that serves only the pinned HyperFrames (reel-kit.js; plan Task 4, Decision 1).
// The shim is run by /bin/sh from a temp bin, with a stand-in "cli" that prints its arguments: no real npx, no network.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HF_ANSWERS, HF_ASK, reelKitBase, reelKitEnv, npxShim, reelKitHome, PIN } from "../reel-kit.js";

const HOME = "/Users/someone";
const base = { HOME, LANG: "en_GB.UTF-8", ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "u", CLAUDE_CODE_SESSION_ID: "s", CODEX_THREAD_ID: "t", HTTPS_PROXY: "p", http_proxy: "p", ALL_PROXY: "p" };
const env = () => reelKitEnv({ home: HOME, node: "/opt/node/bin/node", base });
const V = PIN.hyperframes.version;

describe("reelKitBase (RK7-11)", () => {
  // What the worker's and the final render's environments are made from: Studio's home, and the Mac user's name, by which claude looks
  // its sign-in up in the Keychain (USER; RK7's first edit stopped "Not logged in" without it). The name comes from the run's own
  // environment, else the Mac's word for it.
  const who = () => ({ username: "macuser" });
  it("takes USER and LOGNAME from the run's environment, and nothing else of it", () => {
    const env = { USER: "sallie", LOGNAME: "sallie", HOME: "/elsewhere", LANG: "C", ANTHROPIC_API_KEY: "k", CLAUDE_CODE_SESSION_ID: "s" };
    assert.deepEqual(reelKitBase({ home: HOME, env, who }), { HOME, USER: "sallie", LOGNAME: "sallie" });
  });
  it("gives the Mac's word for the user where the run's environment has none, or an empty one", () => {
    assert.deepEqual(reelKitBase({ home: HOME, env: {}, who }), { HOME, USER: "macuser", LOGNAME: "macuser" });
    assert.deepEqual(reelKitBase({ home: HOME, env: { USER: "", LOGNAME: "" }, who }), { HOME, USER: "macuser", LOGNAME: "macuser" });
    assert.deepEqual(reelKitBase({ home: HOME, env: { USER: "sallie" }, who }), { HOME, USER: "sallie", LOGNAME: "macuser" });
  });
  it("leaves the name out when neither can say it", () => {
    const none = () => {
      throw new Error("no such user");
    };
    assert.deepEqual(reelKitBase({ home: HOME, env: {}, who: none }), { HOME });
    assert.deepEqual(reelKitBase({ home: HOME, env: {}, who: () => ({ username: "" }) }), { HOME });
  });
  it("reads this process's environment and this Mac's user by default", () => {
    const got = reelKitBase({ home: HOME });
    assert.equal(got.HOME, HOME);
    assert.equal(typeof got.USER, "string");
    assert.notEqual(got.USER, "");
  });
});

describe("reelKitEnv", () => {
  it("always sets REEL_KIT_HOME to BRIMM Video Work's .reel-kit", () => {
    const e = env();
    assert.equal(e.REEL_KIT_HOME, reelKitHome(HOME));
    assert.equal(e.REEL_KIT_HOME, `${HOME}/BRIMM Video Work/.reel-kit`);
    assert.equal(e.HF_HOME, `${HOME}/BRIMM Video Work/.reel-kit/hf`);
    assert.equal(e.PATH, `${HOME}/BRIMM Video Work/.reel-kit/tools/bin:/usr/bin:/bin`);
    assert.equal(e.HOME, HOME);
    assert.equal(e.LANG, "en_GB.UTF-8");
    assert.equal(reelKitEnv({ home: HOME, node: "/n/node", base: { HOME } }).LANG, "en_US.UTF-8");
  });
  it("turns the network sources off and HyperFrames' own calls home off", () => {
    const e = env();
    for (const k of ["HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE", "PYTHONNOUSERSITE"]) assert.equal(e[k], "1", k);
    for (const k of ["HYPERFRAMES_NO_TELEMETRY", "HYPERFRAMES_SKIP_SKILLS", "HYPERFRAMES_NO_UPDATE_CHECK", "HYPERFRAMES_NO_AUTO_INSTALL", "HYPERFRAMES_NO_OPTIONAL_INSTALL"]) assert.equal(e[k], "1", k);
  });
  it("passes nothing of Anthropic's and no proxy from the base", () => {
    const keys = Object.keys(env());
    assert.deepEqual(keys.filter((k) => /ANTHROPIC|CLAUDE|CODEX|GROK|PROXY/i.test(k)), []);
    assert.equal(base.HOME, HOME);
  });
  it("throws on a relative HOME or node", () => {
    assert.throws(() => reelKitEnv({ home: "rel", node: "/n/node", base: { HOME: "rel" } }), /HOME/);
    assert.throws(() => reelKitEnv({ home: HOME, node: "node", base }), /node/);
    assert.throws(() => reelKitEnv({ home: HOME, node: "/n/node", base: {} }), /HOME/);
  });
});

describe("npxShim", () => {
  const dir = mkdtempSync(join(tmpdir(), "rk-npx-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "bin"));
  const cli = join(dir, "it's cli.mjs");
  writeFileSync(cli, "console.log(JSON.stringify(process.argv.slice(2)));\n");
  const shim = join(dir, "bin", "npx");
  writeFileSync(shim, npxShim({ node: process.execPath, cli, version: V }));
  chmodSync(shim, 0o755);
  const run = (...args) => spawnSync("/bin/sh", [shim, ...args], { env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin` }, encoding: "utf8" });

  it("runs the pinned cli for npx -y hyperframes@<pin> with the network off", () => {
    const r = run("-y", `hyperframes@${V}`, "--version");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), ["--version"]);
    assert.deepEqual(JSON.parse(run("-y", `hyperframes@${V}`, "render", "a b", "$x").stdout), ["render", "a b", "$x"]);
  });
  it("refuses npx -y hyperframes@latest and npx anything-else", () => {
    const cases = [["-y", "hyperframes@latest"], ["-y", `hyperframes@${V}x`], ["-y", `hyperframes@${V}0`], ["--yes", `hyperframes@${V}`], [`hyperframes@${V}`],
      ["-y", "other@1"], [], ["x", "-y", `hyperframes@${V}`], ["-y"]];
    for (const args of cases) {
      const r = run(...args);
      assert.equal(r.status, 1, JSON.stringify(args));
      assert.equal(r.stdout, "");
      assert.equal(r.stderr, `This npx runs only HyperFrames ${V}.\n`);
    }
  });
  it("quotes both paths", () => {
    assert.match(npxShim({ node: "/a b/node", cli: "/c'd/x.mjs", version: V }), /exec '\/a b\/node' '\/c'\\''d\/x\.mjs' "\$@"/);
  });
});

// RK21, option 1 (Jason, 2026-12-01: "A: Studio runs every call"): inside Studio's Reel Kit worker the npx starts nothing itself. It leaves
// Studio a request in the run's temp folder and waits for Studio's answer, so HyperFrames' Chrome is never started inside the worker's
// sandbox, by the worker's own commands or by Reel Kit's Python (storyboard.py, fxclip.py), which find this same npx first on PATH.
describe("npxShim inside Studio's Reel Kit worker", () => {
  const dir = mkdtempSync(join(tmpdir(), "rk npx ask-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const ran = join(dir, "the cli ran");
  const cli = join(dir, "cli.mjs");
  writeFileSync(cli, `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(ran)}, "ran");\n`);
  const shim = join(dir, "npx");
  writeFileSync(shim, npxShim({ node: process.execPath, cli, version: V }));
  chmodSync(shim, 0o755);
  const where = join(dir, "the project", "public");
  mkdirSync(where, { recursive: true });
  let n = 0;
  /** A run's two folders: where the worker's npx leaves its requests (in its temp folder), and where Studio leaves its answers. */
  const folders = () => {
    const ask = join(dir, `ask ${++n}`);
    const answers = join(dir, `answers ${n}`);
    mkdirSync(ask);
    mkdirSync(answers);
    return { ask, answers, env: { PATH: "/usr/bin:/bin", [HF_ASK]: ask, [HF_ANSWERS]: answers } };
  };
  const asked = (ask) => readdirSync(ask).filter((name) => name.endsWith(".ask"));
  const until = async (test) => {
    for (let i = 0; i < 500 && !test(); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(test(), "it happened in time");
  };
  /** Start the npx as the worker would, and say how it ended once it has. */
  const start = (f, args) => {
    const child = spawn("/bin/sh", [shim, "-y", `hyperframes@${V}`, ...args], { cwd: where, env: f.env });
    const got = { out: "", err: "", code: null, pid: child.pid };
    child.stdout.on("data", (d) => (got.out += d));
    child.stderr.on("data", (d) => (got.err += d));
    got.ended = new Promise((done) => child.on("close", (code) => done((got.code = code))));
    return got;
  };
  const answer = (f, id, { out = "", err = "", code = "0" }) => {
    mkdirSync(join(f.answers, id));
    writeFileSync(join(f.answers, id, "out"), out);
    writeFileSync(join(f.answers, id, "err"), err);
    writeFileSync(join(f.answers, id, "code"), code);
  };

  it("starts nothing itself: it leaves Studio its folder and its words, and waits", async () => {
    const f = folders();
    const run = start(f, ["snapshot", "--at", "0.500,1.250", "a b", "$x", ""]);
    await until(() => asked(f.ask).length === 1);
    const [name] = asked(f.ask);
    assert.match(name, /^[A-Za-z0-9]{12}\.ask$/);
    // Its folder, its own pid (Studio stops the call once the npx is gone), then its words, a line each.
    assert.equal(readFileSync(join(f.ask, name), "utf8"), `${realpathSync(where)}\n${run.pid}\nsnapshot\n--at\n0.500,1.250\na b\n$x\n\n`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(run.code, null, "it waits for Studio");
    assert.ok(!existsSync(ran), "HyperFrames was not started");
    answer(f, name.slice(0, -4), { out: "9 layout samples\n", err: "a warning\n", code: "7" });
    assert.equal(await run.ended, 7);
    assert.equal(run.out, "9 layout samples\n");
    assert.equal(run.err, "a warning\n");
    assert.ok(!existsSync(ran), "HyperFrames was never started by the npx");
    assert.deepEqual(readdirSync(f.ask), [name], "nothing else is left in the folder");
  });

  it("goes into the folder named with --in itself and asks from there, whatever folder it was started in", async () => {
    const f = folders();
    // As the worker and its helper agents run it: their shell is in the project's own folder, and never leaves it.
    const child = spawn("/bin/sh", [shim, "--in", where, "-y", `hyperframes@${V}`, "check"], { cwd: join(dir, "the project"), env: f.env });
    const ended = new Promise((done) => child.on("close", done));
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    await until(() => asked(f.ask).length === 1);
    const [name] = asked(f.ask);
    // The request names the folder it went into, by its real path, and the words after the two it serves: never --in itself.
    assert.equal(readFileSync(join(f.ask, name), "utf8"), `${realpathSync(where)}\n${child.pid}\ncheck\n`);
    answer(f, name.slice(0, -4), { out: "9 layout samples\n", code: "0" });
    assert.equal(await ended, 0);
    assert.equal(out, "9 layout samples\n");
    assert.ok(!existsSync(ran), "HyperFrames was never started by the npx");
  });

  it("asks nothing when the folder named with --in can't be gone into, or none is named; and takes --in only as its first word", async () => {
    const f = folders();
    const from = join(dir, "the project");
    for (const words of [["--in", join(dir, "no such folder"), "-y", `hyperframes@${V}`, "check"], ["--in"], ["--in", where], ["--in", where, "check"]]) {
      const got = spawnSync("/bin/sh", [shim, ...words], { cwd: from, env: f.env, encoding: "utf8" });
      assert.equal(got.status, 1, words.join(" "));
      assert.equal(got.stdout, "", words.join(" "));
      assert.equal(got.stderr.trim().split("\n").length, 1, got.stderr);
    }
    assert.deepEqual(asked(f.ask), [], "no request was left");
    // After the two words it serves, --in is a word like any other: the request holds it, from the folder the npx was started in,
    // and Studio's table refuses those words.
    const late = spawn("/bin/sh", [shim, "-y", `hyperframes@${V}`, "--in", where, "check"], { cwd: from, env: f.env });
    const ended = new Promise((done) => late.on("close", done));
    await until(() => asked(f.ask).length === 1);
    const [name] = asked(f.ask);
    assert.equal(readFileSync(join(f.ask, name), "utf8"), `${realpathSync(from)}\n${late.pid}\n--in\n${where}\ncheck\n`);
    answer(f, name.slice(0, -4), { err: "refused\n", code: "126" });
    assert.equal(await ended, 126);
    assert.ok(!existsSync(ran));
  });

  it("ends as Studio's answer says, and 1 for a code that is not a number", async () => {
    const f = folders();
    const ok = start(f, ["check"]);
    await until(() => asked(f.ask).length === 1);
    answer(f, asked(f.ask)[0].slice(0, -4), { out: "fine\n" });
    assert.equal(await ok.ended, 0);
    const g = folders();
    const odd = start(g, ["check"]);
    await until(() => asked(g.ask).length === 1);
    answer(g, asked(g.ask)[0].slice(0, -4), { code: "0; rm -rf x" });
    assert.equal(await odd.ended, 1);
  });

  it("stops waiting when Studio's folder for answers has gone: the run is over", async () => {
    const f = folders();
    const run = start(f, ["check"]);
    await until(() => asked(f.ask).length === 1);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(run.code, null, "it waits while the folder is there");
    rmSync(f.answers, { recursive: true });
    assert.equal(await run.ended, 125);
    assert.match(run.err, /Studio/);
    assert.ok(!existsSync(ran));
  });

  it("waits longer than a worker's whole job may run, and no longer", () => {
    const text = npxShim({ node: "/n/node", cli: "/c/x.mjs", version: V });
    const looks = Number(/-gt (\d+) \]/.exec(text)?.[1]);
    assert.ok(looks * 0.2 > 4 * 3600, "five looks a second, for more than the four hours a job may take");
    assert.ok(looks * 0.2 <= 8 * 3600);
  });

  it("asks nothing for a word with a new line in it", async () => {
    const f = folders();
    const run = start(f, ["snapshot", "one\ntwo"]);
    assert.equal(await run.ended, 1);
    assert.deepEqual(readdirSync(f.ask), []);
    assert.match(run.err, /new line/);
    assert.ok(!existsSync(ran));
  });

  it("leaves no request, and nothing half made, when any word's write fails, not only the last's", async () => {
    // The stand-in for a failed write: /bin/sh on a Mac is bash, which takes a function from its environment, so `printf` here fails
    // for the word FAIL alone and writes every other as the builtin does. A middle word's write failing while the last's works is
    // the case a loop of writes hides: the request would be sent without that word.
    const failing = { "BASH_FUNC_printf%%": '() { case " $* " in *" FAIL "*) return 1;; esac; builtin printf "$@"; }' };
    const probe = spawnSync("/bin/sh", ["-c", 'printf "%s\\n" a FAIL b'], { env: { PATH: "/usr/bin:/bin", ...failing }, encoding: "utf8" });
    if (probe.status === 0) return void assert.ok(true, "this Mac's /bin/sh takes no function from its environment: the stand-in can't be used");
    const f = folders();
    const run = start({ ...f, env: { ...f.env, ...failing } }, ["render", "FAIL", "-o", "c1.mp4"]);
    // Had it left a request, it would wait for an answer: the run is ended for it, so that the test says what went wrong.
    await until(() => run.code !== null || asked(f.ask).length > 0);
    const left = asked(f.ask);
    if (run.code === null) rmSync(f.answers, { recursive: true });
    assert.deepEqual(left, [], "the request was left without one of its words");
    assert.equal(await run.ended, 1);
    assert.match(run.err, /couldn't be left/);
    assert.deepEqual(readdirSync(f.ask), [], "no request, and no new.* left behind");
    assert.ok(!existsSync(ran));
  });

  it("says so, and starts nothing, when Studio's folder for requests is not there", async () => {
    const f = folders();
    rmSync(f.ask, { recursive: true });
    const run = start(f, ["check"]);
    assert.equal(await run.ended, 1);
    assert.match(run.err, /Studio/);
    assert.ok(!existsSync(ran));
  });

  it("still refuses anything but the pinned HyperFrames, asking nothing", () => {
    const f = folders();
    const r = spawnSync("/bin/sh", [shim, "-y", "hyperframes@latest", "check"], { cwd: where, env: f.env, encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.equal(r.stderr, `This npx runs only HyperFrames ${V}.\n`);
    assert.deepEqual(readdirSync(f.ask), []);
  });

  it("runs the pinned cli itself only where Studio named no folders: Studio's own render, already in its profile", () => {
    const f = folders();
    const r = spawnSync("/bin/sh", [shim, "-y", `hyperframes@${V}`, "check"], { cwd: where, env: { PATH: "/usr/bin:/bin", [HF_ASK]: f.ask }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(ran), "with only one of the two named, it is not inside a worker");
    assert.deepEqual(readdirSync(f.ask), []);
  });
});

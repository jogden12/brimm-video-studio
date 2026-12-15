// RK21's by-hand harness (spikes/2026-12-01-rk21-second-run/rk21.mjs), run as a child process in a dry run: a made-up home (RK21_HOME),
// a stand-in sandbox-exec (RK21_SANDBOX_EXEC: tests/stand-ins/sandbox-exec.mjs through a small sh wrapper) and a stand-in claude
// (RK21_CLAUDE: a script this test writes, which logs its arguments, its settings file and its prompt). No test runs the real claude,
// the real HyperFrames or /usr/bin/sandbox-exec, and none uses the real home: the refusals below are made before anything is touched.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { PIN, binDir, hfCli, kitDir, npxShim, reelKitHome, venvPython } from "../reel-kit.js";
import { answersDirOf } from "../reel-kit-hf.js";
import { pageProfile } from "../reel-kit-profile.js";
import { CLAUDE_TMP_MOST, hfProfileFile, macLock, macWorkerFile, processStart, settingsFileOf, workerTmp } from "../reel-kit-worker.js";
import { factsOf, workFolder } from "../settings.js";
import { studioFolder } from "../studio.js";

const HARNESS = fileURLToPath(new URL("../../spikes/2026-12-01-rk21-second-run/rk21.mjs", import.meta.url));
const SANDBOX = fileURLToPath(new URL("./stand-ins/sandbox-exec.mjs", import.meta.url));
const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

/** End one process of the test's own. Never pid 1 or below: 0 and below would be this run's whole process group. */
const kill = (pid, signal = "SIGKILL") => {
  if (!Number.isInteger(pid) || pid <= 1) return;
  try {
    process.kill(pid, signal);
  } catch {
    // gone already
  }
};
const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (test, what = "it happened in time", rounds = 1500) => {
  for (let i = 0; i < rounds && !test(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(test(), what);
};

/** A made-up Mac for a dry run: its settings, Reel Kit's npx (npxShim), a stand-in HyperFrames at hfCli, the kit's folder, the test
    project `<work>/RK21 spike/blank` with public/, a stand-in sandbox-exec and a stand-in claude. */
function world() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "rk21 harness-")));
  homes.push(home);
  assert.notEqual(home, realpathSync(homedir()));
  const settings = join(home, "Library", "Application Support", "BRIMM Video", "settings.json");
  mkdirSync(dirname(settings), { recursive: true });
  const root = join(home, "Dropbox", "BRIMM Video");
  writeFileSync(settings, `${JSON.stringify({ version: 1, machine: "Dry", root, checkout: CHECKOUT, import: "light", readings: true, handoffVersion: 2, drop: "Drop", app: "hyperframes" })}\n`);
  mkdirSync(join(root, "Drop", "Dry", "inside"), { recursive: true });
  mkdirSync(join(root, "inside"), { recursive: true });
  mkdirSync(join(studioFolder(home), "inside"), { recursive: true });
  mkdirSync(join(kitDir(home), "pipeline"), { recursive: true });
  const cli = hfCli(home);
  mkdirSync(dirname(cli), { recursive: true });
  // The stand-in HyperFrames: a file `stand-in-wait` in its folder makes it write its pid and stay, SIGTERM ignored.
  writeFileSync(cli, `import { existsSync, writeFileSync } from "node:fs";
if (existsSync("stand-in-wait")) {
  writeFileSync("pid.txt", String(process.pid));
  process.on("SIGTERM", () => {});
  setInterval(() => {}, 1000);
} else process.stdout.write("9 layout samples\\n");
`);
  mkdirSync(binDir(home), { recursive: true });
  writeFileSync(join(binDir(home), "npx"), npxShim({ node: process.execPath, cli, version: PIN.hyperframes.version }));
  chmodSync(join(binDir(home), "npx"), 0o755);
  const project = join(workFolder(home), "RK21 spike", "blank");
  mkdirSync(join(project, "public"), { recursive: true });
  writeFileSync(join(project, "public", "index.html"), "<!doctype html><title>blank</title>\n");
  const sandboxLog = join(home, "sandbox-exec.log");
  const sandboxExec = join(home, "sandbox-exec");
  writeFileSync(sandboxExec, `#!/bin/sh\nSANDBOX_EXEC_LOG='${sandboxLog}' exec '${process.execPath}' '${SANDBOX}' "$@"\n`);
  chmodSync(sandboxExec, 0o755);
  const claudeLog = join(home, "claude.log");
  const claudeScript = join(home, "claude-stand-in.mjs");
  writeFileSync(claudeScript, `import { appendFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
const at = args.indexOf("--settings");
let settings = null;
try { settings = JSON.parse(readFileSync(args[at + 1], "utf8")); } catch {}
const prompt = readFileSync(0, "utf8");
const env = { TMPDIR: process.env.TMPDIR, CLAUDE_CODE_TMPDIR: process.env.CLAUDE_CODE_TMPDIR, USER: process.env.USER, LOGNAME: process.env.LOGNAME, LANG: process.env.LANG };
appendFileSync(${JSON.stringify(claudeLog)}, JSON.stringify({ args, settings, prompt, cwd: process.cwd(), env }) + "\\n");
process.stdout.write("stand-in claude ran\\n");
`);
  const claude = join(home, "claude");
  writeFileSync(claude, `#!/bin/sh\nexec '${process.execPath}' '${claudeScript}' "$@"\n`);
  chmodSync(claude, 0o755);
  const env = { RK21_HOME: home, RK21_SANDBOX_EXEC: sandboxExec, RK21_CLAUDE: claude };
  const claudeRuns = () => (existsSync(claudeLog) ? readFileSync(claudeLog, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { home, root, project, cli, sandboxExec, claude, env, claudeRuns };
}

/** The environment a run of the harness gets: a plain one, no RK21_* of the test's own and no CLAUDE_CODE_TMPDIR (a chat's own, when
    the tests run in one: this Mac's facts then name /tmp, as in Jason's Terminal), then `more`. */
const envOf = (more = {}) => {
  const base = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("RK21_") && name !== "CLAUDE_CODE_TMPDIR"));
  return { ...base, ...more };
};
const run = (args, more = {}, input = "") => spawnSync(process.execPath, [HARNESS, ...args], { env: envOf(more), input, encoding: "utf8", timeout: 60000 });
const firstLine = (text) => String(text).split("\n")[0];

describe("RK21's harness: stand-ins only with a made-up home (D1)", () => {
  for (const [name, command] of [["RK21_SANDBOX_EXEC", "serve"], ["RK21_CLAUDE", "worker"], ["RK21_CLAUDE", "probe"]]) {
    it(`refuses ${name} without RK21_HOME, before anything (${command})`, () => {
      const ran = run([command, "/nowhere/at all", "/bin/echo", "hi"], { [name]: "/nowhere/stand-in" });
      assert.equal(ran.status, 2, ran.stderr);
      assert.equal(ran.stdout, "");
      assert.match(ran.stderr, /RK21_HOME/);
    });
    it(`refuses ${name} with RK21_HOME set to the real home (${command})`, () => {
      const ran = run([command, "/nowhere/at all", "/bin/echo", "hi"], { [name]: "/nowhere/stand-in", RK21_HOME: homedir() });
      assert.equal(ran.status, 2, ran.stderr);
      assert.equal(ran.stdout, "");
      assert.match(ran.stderr, /real home/);
    });
  }
  it("refuses a dry run of worker or probe without RK21_CLAUDE: the real claude is never started against a made-up home", () => {
    const w = world();
    for (const command of ["worker", "probe"]) {
      const ran = run([command, w.project, "/bin/echo", "hi"], { RK21_HOME: w.home, RK21_SANDBOX_EXEC: w.sandboxExec }, "hello\n");
      assert.equal(ran.status, 2, ran.stderr);
      assert.match(ran.stderr, /RK21_CLAUDE/);
    }
    assert.deepEqual(w.claudeRuns(), []);
  });
  it("says first, for each command, the mode, the program it uses and the home", () => {
    const w = world();
    const prepare = run(["prepare", w.project], w.env);
    assert.equal(prepare.status, 0, prepare.stderr);
    assert.match(firstLine(prepare.stdout), /dry run/);
    assert.ok(firstLine(prepare.stdout).includes(w.home));
    const worker = run(["worker", w.project], w.env, "hello\n");
    assert.equal(worker.status, 0, worker.stderr);
    assert.match(firstLine(worker.stdout), /dry run/);
    assert.ok(firstLine(worker.stdout).includes(w.claude) && firstLine(worker.stdout).includes(w.home));
    const probe = run(["probe", w.project, "/bin/echo", "hi"], w.env);
    assert.equal(probe.status, 0, probe.stderr);
    assert.ok(firstLine(probe.stdout).includes(w.claude) && firstLine(probe.stdout).includes(w.home));
    const ask = run(["ask", w.project, "public", "check"], w.env);
    assert.match(firstLine(ask.stdout), /dry run/);
    assert.ok(firstLine(ask.stdout).includes(w.home));
  });
});

describe("RK21's harness: only a project in the work folder (D2)", () => {
  it("refuses a project outside the work folder, in BRIMM Video's folder, in the drop folder, in her folder, or reached through a link", () => {
    const w = world();
    const link = join(workFolder(w.home), "RK21 spike", "link");
    symlinkSync(join(w.root, "inside"), link);
    const outside = join(w.home, "Elsewhere");
    mkdirSync(outside);
    for (const [project, said] of [[outside, /work folder/], [join(w.root, "inside"), /BRIMM Video's folder|work folder/], [join(w.root, "Drop", "Dry", "inside"), /drop folder|BRIMM Video's folder|work folder/],
      [join(studioFolder(w.home), "inside"), /her folder|work folder/], [link, /BRIMM Video's folder/], [join(workFolder(w.home), "not there"), /not there/]]) {
      const ran = run(["prepare", project], w.env);
      assert.notEqual(ran.status, 0, `${project}: ${ran.stdout}`);
      assert.match(ran.stderr, said, project);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
    }
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false);
  });
  it("refuses BRIMM Video's folder when it lies inside the work folder too", () => {
    const w = world();
    const settings = join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json");
    const s = JSON.parse(readFileSync(settings, "utf8"));
    const root = join(workFolder(w.home), "Shared");
    mkdirSync(join(root, "p"), { recursive: true });
    writeFileSync(settings, `${JSON.stringify({ ...s, root })}\n`);
    const ran = run(["prepare", join(root, "p")], w.env);
    assert.notEqual(ran.status, 0);
    assert.match(ran.stderr, /BRIMM Video's folder/);
  });
  it("refuses a project in the work folder's own places (.reel-kit, .toolchain, .runs), one that is no folder, and one with no public/index.html (V29)", () => {
    const w = world();
    const work = workFolder(w.home);
    const noPage = join(work, "RK21 spike", "no page");
    mkdirSync(join(noPage, "public"), { recursive: true });
    for (const at of [join(reelKitHome(w.home), "tools"), join(work, ".toolchain", "x"), join(work, ".runs", "x")]) {
      mkdirSync(join(at, "public"), { recursive: true });
      writeFileSync(join(at, "public", "index.html"), "<!doctype html>\n");
    }
    for (const [project, said] of [[join(reelKitHome(w.home), "tools"), /\.reel-kit/], [join(work, ".toolchain", "x"), /\.toolchain/], [join(work, ".runs", "x"), /\.runs/],
      [join(w.project, "public", "index.html"), /not a folder/], [noPage, /public\/index\.html/]]) {
      const ran = run(["prepare", project], w.env);
      assert.notEqual(ran.status, 0, `${project}: ${ran.stdout}`);
      assert.match(ran.stderr, said, project);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
    }
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false);
  });
});

/** Whether the disk under `path` takes another case of a name for the same one (APFS as macOS sets it up), so that a test of case
    variants means something there. */
const caseBlind = (path) => {
  const other = path.replace(/[a-z]/g, (c) => c.toUpperCase());
  return other !== path && existsSync(other) && realpathSync.native(other) === realpathSync.native(path);
};
/** The same path with one name's case changed: `name` (a name in it) in capitals. */
const recased = (path, name) => path.replace(name, name.toUpperCase());

describe("RK21's harness: the same folder in another case is the same folder (V12, V29)", () => {
  it("refuses RK21_HOME as the real home spelt in another case", (t) => {
    const w = world();
    if (!caseBlind(w.home)) return t.skip("this disk tells cases apart");
    // homedir() follows HOME: here the made-up home stands for the real one, and RK21_HOME is it in capitals.
    const ran = run(["serve", "/nowhere/at all"], { HOME: w.home, RK21_HOME: w.home.toUpperCase(), RK21_SANDBOX_EXEC: w.sandboxExec });
    assert.equal(ran.status, 2, ran.stdout + ran.stderr);
    assert.equal(ran.stdout, "");
    assert.match(ran.stderr, /real home/);
  });
  it("refuses a project in the drop folder spelt in another case, and in .reel-kit spelt in another case", (t) => {
    const w = world();
    if (!caseBlind(w.home)) return t.skip("this disk tells cases apart");
    const settings = join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json");
    const s = JSON.parse(readFileSync(settings, "utf8"));
    const drop = join(workFolder(w.home), "Drop");
    mkdirSync(join(drop, "x", "public"), { recursive: true });
    writeFileSync(join(drop, "x", "public", "index.html"), "<!doctype html>\n");
    writeFileSync(settings, `${JSON.stringify({ ...s, dropPath: drop })}\n`);
    const tools = join(reelKitHome(w.home), "tools");
    mkdirSync(join(tools, "public"), { recursive: true });
    writeFileSync(join(tools, "public", "index.html"), "<!doctype html>\n");
    for (const [project, said] of [[join(workFolder(w.home), "drop", "x"), /drop folder/], [join(workFolder(w.home), ".REEL-KIT", "tools"), /\.reel-kit/]]) {
      const ran = run(["prepare", project], w.env);
      assert.notEqual(ran.status, 0, `${project}: ${ran.stdout}`);
      assert.match(ran.stderr, said, project);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
    }
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false);
  });
  it("takes the test project spelt in another case as the test project", (t) => {
    const w = world();
    if (!caseBlind(w.home)) return t.skip("this disk tells cases apart");
    const ran = run(["probe", recased(w.project, "RK21 spike"), "/bin/echo", "hi"], w.env);
    assert.equal(ran.status, 0, ran.stdout + ran.stderr);
    const [call] = w.claudeRuns();
    assert.equal(call.cwd, w.project, "it is run in the project as the disk spells it");
  });
});

/** The same folder through the Data volume, where this Mac spells it so too (APFS's firmlinks: /System/Volumes/Data/private/var is
    /private/var, and realpath keeps whichever was typed); null where it does not. */
const throughData = (path) => {
  const other = `/System/Volumes/Data${path}`;
  try {
    const [a, b] = [statSync(other), statSync(path)];
    return a.dev === b.dev && a.ino === b.ino && realpathSync.native(other) !== realpathSync.native(path) ? other : null;
  } catch {
    return null;
  }
};

describe("RK21's harness: the real home is the real home however it is reached (the third list's R5)", () => {
  // In each test homedir() follows HOME: the made-up home `w.home` stands for the real one.
  it("refuses RK21_HOME as the real home spelt through the Data volume, and its project spelt so with it", (t) => {
    const w = world();
    const data = throughData(w.home);
    if (data === null) return t.skip("no Data volume spells this folder another way here");
    for (const [command, project] of [["serve", "/nowhere/at all"], ["prepare", `/System/Volumes/Data${w.project}`]]) {
      const ran = run([command, project], { HOME: w.home, RK21_HOME: data, RK21_SANDBOX_EXEC: w.sandboxExec });
      assert.equal(ran.status, 2, `${command}: ${ran.stdout}${ran.stderr}`);
      assert.equal(ran.stdout, "", command);
      assert.match(ran.stderr, /real home/, command);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
    }
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false, "nothing is written in the home that stands for the real one");
    assert.equal(existsSync(workerTmp(w.home, "rk21")), false);
  });

  it("refuses a made-up home that keeps the real home's work folder, or BRIMM Video's own folder there, through a link; and one inside the real work folder", () => {
    const w = world();
    const kept = join("Library", "Application Support", "BRIMM Video");
    /** A second made-up home, with settings of its own unless `settings` is false. */
    const another = (home, settings = true) => {
      mkdirSync(join(home, "Library", "Application Support"), { recursive: true });
      if (settings) {
        mkdirSync(join(home, kept));
        copyFileSync(join(w.home, kept, "settings.json"), join(home, kept, "settings.json"));
      }
      return home;
    };
    const temp = () => {
      const home = realpathSync(mkdtempSync(join(tmpdir(), "rk21 other-")));
      homes.push(home);
      return home;
    };
    // Its work folder is a link to the real one: the test project in it is the real home's.
    const linkedWork = another(temp());
    symlinkSync(workFolder(w.home), workFolder(linkedWork));
    // Its BRIMM Video folder (the settings, the Mac's lock and record, the worker's settings) is a link to the real one.
    const linkedKept = another(temp(), false);
    symlinkSync(join(w.home, kept), join(linkedKept, kept));
    // It lies in the real work folder.
    const inside = another(join(workFolder(w.home), "RK21 spike", "a home"));
    for (const [home, command, project] of [[linkedWork, "prepare", join(workFolder(linkedWork), "RK21 spike", "blank")], [linkedKept, "serve", "/nowhere/at all"], [inside, "serve", "/nowhere/at all"]]) {
      const ran = run([command, project], { HOME: w.home, RK21_HOME: home, RK21_SANDBOX_EXEC: w.sandboxExec });
      assert.equal(ran.status, 2, `${home}: ${ran.stdout}${ran.stderr}`);
      assert.equal(ran.stdout, "", home);
      assert.match(ran.stderr, /real home/, home);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
    }
    assert.equal(existsSync(workerTmp(w.home, "rk21")), false, "the real home's temp folder was never made fresh");
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false);
    assert.equal(existsSync(settingsFileOf(linkedWork, "rk21")), false);
    // A made-up home that keeps nothing of the real one runs as before, whatever the real home is.
    const fine = run(["prepare", w.project], { ...w.env, HOME: another(temp()) });
    assert.equal(fine.status, 0, fine.stderr);
    assert.match(firstLine(fine.stdout), /dry run/);
  });

  it("refuses the real home spelt through the Data volume by the home itself, also when it holds no work folder and no settings yet", (t) => {
    const bare = realpathSync(mkdtempSync(join(tmpdir(), "rk21 bare-")));
    homes.push(bare);
    const data = throughData(bare);
    if (data === null) return t.skip("no Data volume spells this folder another way here");
    const ran = run(["serve", "/nowhere/at all"], { HOME: bare, RK21_HOME: data, RK21_SANDBOX_EXEC: "/nowhere/stand-in" });
    assert.equal(ran.status, 2, ran.stdout + ran.stderr);
    assert.equal(ran.stdout, "");
    assert.match(ran.stderr, /RK21_HOME is the real home/);
    assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
  });

  it("refuses a made-up home that reaches any place of its own through a link, however deep, and one whose work folder holds the real home", () => {
    const w = world();
    const kept = join("Library", "Application Support", "BRIMM Video");
    // What a real serve would have in the real home: its requests' folder, with a request in it.
    const marker = join(workerTmp(w.home, "rk21"), "hf-ask", "a request");
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, "a live serve's\n");
    mkdirSync(dirname(settingsFileOf(w.home, "rk21")), { recursive: true });
    const temp = () => {
      const home = realpathSync(mkdtempSync(join(tmpdir(), "rk21 other-")));
      homes.push(home);
      mkdirSync(join(home, kept), { recursive: true });
      copyFileSync(join(w.home, kept, "settings.json"), join(home, kept, "settings.json"));
      return home;
    };
    /** In a new made-up home, the place `of(home)` made a link to the same place of the home that stands for the real one. */
    const linked = (of) => {
      const home = temp();
      mkdirSync(dirname(of(home)), { recursive: true });
      symlinkSync(of(w.home), of(home));
      return home;
    };
    // The folder of the toolchain that holds HyperFrames (.toolchain/<its name>), one level below the toolchain's own.
    const hfFolder = (home) => {
      const toolchain = dirname(kitDir(home));
      return join(toolchain, relative(toolchain, hfCli(home)).split(sep)[0]);
    };
    const cases = [
      ["the worker's settings folder", linked((home) => dirname(settingsFileOf(home, "rk21"))), w.home],
      ["Reel Kit's temp folders", linked((home) => dirname(workerTmp(home, "rk21"))), w.home],
      ["HyperFrames' folder in the toolchain", linked(hfFolder), w.home],
      ["Reel Kit's npx", linked((home) => join(binDir(home), "npx")), w.home]
    ];
    // A link that leads to a folder of the real home outside its work folder and its BRIMM Video folder: no other rule sees it.
    const precious = join(w.home, "Documents", "rk21", "precious");
    mkdirSync(dirname(precious), { recursive: true });
    writeFileSync(precious, "keep\n");
    const outside = temp();
    mkdirSync(join(workFolder(outside), "RK21 spike", "blank", "public"), { recursive: true });
    writeFileSync(join(workFolder(outside), "RK21 spike", "blank", "public", "index.html"), "<!doctype html>\n");
    mkdirSync(reelKitHome(outside), { recursive: true });
    symlinkSync(join(w.home, "Documents"), join(reelKitHome(outside), "tmp"));
    cases.push(["Reel Kit's temp folders, led to a folder of the real home that is in neither of its places", outside, w.home]);
    // Its work folder is a link to the real home itself: the real work folder lies in it.
    const overHome = temp();
    symlinkSync(w.home, workFolder(overHome));
    cases.push(["a work folder that is the real home", overHome, w.home]);
    // No link at all: the home that stands for the real one lies in the made-up home's work folder.
    const outer = temp();
    const inner = join(workFolder(outer), "RK21 spike", "the real home");
    mkdirSync(workFolder(inner), { recursive: true });
    cases.push(["a work folder that holds the real home", outer, inner]);
    for (const [what, home, real] of cases) {
      for (const [command, project] of [["prepare", join(workFolder(home), "RK21 spike", "blank")], ["serve", "/nowhere/at all"]]) {
        const ran = run([command, project], { HOME: real, RK21_HOME: home, RK21_SANDBOX_EXEC: w.sandboxExec });
        assert.equal(ran.status, 2, `${what}, ${command}: ${ran.stdout}${ran.stderr}`);
        assert.equal(ran.stdout, "", `${what}, ${command}`);
        assert.match(ran.stderr, /real home/, `${what}, ${command}`);
        assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
      }
    }
    assert.equal(readFileSync(marker, "utf8"), "a live serve's\n", "the real home's temp folder is as it was");
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false, "and nothing was written beside its settings");
    assert.equal(readFileSync(precious, "utf8"), "keep\n", "nor anything taken away where a link led");
    const said = run(["prepare", join(workFolder(outside), "RK21 spike", "blank")], { HOME: w.home, RK21_HOME: outside, RK21_SANDBOX_EXEC: w.sandboxExec });
    assert.match(said.stderr, /is a link/);
  });

  it("takes Reel Kit's Python as the link an install makes of it, into the made-up home's own Reel Kit folder and nowhere else", () => {
    const w = world();
    const python = venvPython(w.home);
    // As Reel Kit's install leaves it: the venv's python a link to the Python kept beside it.
    const kept = join(reelKitHome(w.home), "tools", "python", "cpython", "bin", "python3.12");
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(kept, "#!/bin/sh\n");
    mkdirSync(dirname(python), { recursive: true });
    symlinkSync(kept, python);
    for (const command of ["prepare", "look"]) {
      const ran = run([command, w.project], w.env);
      assert.equal(ran.status, 0, `${command}: ${ran.stdout}${ran.stderr}`);
      assert.match(firstLine(ran.stdout), /dry run/);
    }
    // Led anywhere else, it is not this home's own.
    const elsewhere = join(w.home, "elsewhere", "python3");
    mkdirSync(dirname(elsewhere), { recursive: true });
    writeFileSync(elsewhere, "#!/bin/sh\n");
    rmSync(python);
    symlinkSync(elsewhere, python);
    const out = run(["prepare", w.project], w.env);
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.equal(out.stdout, "");
    assert.match(out.stderr, /real home/);
    assert.equal(out.stderr.trim().split("\n").length, 1, out.stderr);
    // Nor is one that leads nowhere: what it would lead to is not this home's own either.
    rmSync(python);
    symlinkSync(join(w.home, "nowhere", "python3"), python);
    const nowhere = run(["prepare", w.project], w.env);
    assert.equal(nowhere.status, 2, nowhere.stdout + nowhere.stderr);
    assert.match(nowhere.stderr, /real home/);
    assert.equal(nowhere.stderr.trim().split("\n").length, 1, nowhere.stderr);
    // And the venv's own folders are never links.
    rmSync(python);
    rmSync(dirname(python), { recursive: true });
    symlinkSync(dirname(kept), dirname(python));
    const folder = run(["prepare", w.project], w.env);
    assert.equal(folder.status, 2, folder.stdout + folder.stderr);
    assert.match(folder.stderr, /is a link/);
  });

  it("holds a project to the disk's own spelling of the work folder, and judges where it lies by the folders themselves", (t) => {
    const w = world();
    const data = throughData(w.home);
    if (data === null) return t.skip("no Data volume spells this folder another way here");
    // The test project through the Data volume, the home not: the same folder, and still refused. The worker's settings and
    // Studio's profile would name it by a spelling the sandbox does not go by.
    const spelt = run(["prepare", `/System/Volumes/Data${w.project}`], w.env);
    assert.equal(spelt.status, 2, spelt.stdout + spelt.stderr);
    assert.match(spelt.stderr, /spelling/);
    assert.equal(spelt.stderr.trim().split("\n").length, 1, spelt.stderr);
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false);
    // Both through the Data volume, and the project in the drop folder, which the settings spell the plain way: the drop
    // folder all the same, by what the folders are.
    const settings = join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json");
    const drop = join(workFolder(w.home), "Drop");
    mkdirSync(join(drop, "x", "public"), { recursive: true });
    writeFileSync(join(drop, "x", "public", "index.html"), "<!doctype html>\n");
    writeFileSync(settings, `${JSON.stringify({ ...JSON.parse(readFileSync(settings, "utf8")), dropPath: drop })}\n`);
    const dropped = run(["prepare", `/System/Volumes/Data${join(drop, "x")}`], { ...w.env, RK21_HOME: data });
    assert.notEqual(dropped.status, 0, dropped.stdout);
    assert.match(dropped.stderr, /drop folder/);
    assert.equal(dropped.stderr.trim().split("\n").length, 1, dropped.stderr);
    assert.equal(existsSync(settingsFileOf(w.home, "rk21")), false);
    // And a made-up home spelt through the Data volume, with its project spelt so too, is a dry run like any other.
    const fine = run(["prepare", `/System/Volumes/Data${w.project}`], { ...w.env, RK21_HOME: data });
    assert.equal(fine.status, 0, fine.stderr);
  });
});

describe("RK21's harness: prepare says every place a run leaves something (D3)", () => {
  it("prints each place", () => {
    const w = world();
    const ran = run(["prepare", w.project], w.env);
    assert.equal(ran.status, 0, ran.stderr);
    const rk = reelKitHome(w.home);
    for (const place of [settingsFileOf(w.home, "rk21"), hfProfileFile(w.home, "rk21"), join(dirname(settingsFileOf(w.home, "rk21")), "rk21.probe.json"),
      workerTmp(w.home, "rk21"), join(workerTmp(w.home, "rk21"), "hf-ask"), answersDirOf(rk, "rk21"), join(w.project, "snapshots"), join(w.project, ".transcode-cache"),
      join(w.home, ".claude", "projects", w.project.replace(/[/ ]/g, "-")), join(w.home, ".claude", "shell-snapshots"), join(w.home, ".claude", "session-env"),
      join(w.home, ".claude", "sessions"), join(w.home, ".claude", "file-history"), join(w.home, ".claude", "debug"), join(w.home, ".claude.json")]) {
      assert.ok(ran.stdout.includes(place), `${place} in:\n${ran.stdout}`);
    }
  });
});

describe("RK21's harness: a temp folder that can't be made fresh (V27)", () => {
  for (const command of ["prepare", "serve"]) {
    it(`${command} says so in one plain line, with no stack, and ends 1`, () => {
      const w = world();
      // What an earlier run left in the temp folder can't be taken away: here, its parent takes no changes.
      const tmp = workerTmp(w.home, "rk21");
      mkdirSync(tmp, { recursive: true });
      writeFileSync(join(tmp, "left over"), "x");
      chmodSync(dirname(tmp), 0o555);
      let ran;
      try {
        ran = run([command, w.project], w.env);
      } finally {
        chmodSync(dirname(tmp), 0o755);
      }
      assert.equal(ran.status, 1, ran.stdout + ran.stderr);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
      assert.ok(ran.stderr.includes(tmp), ran.stderr);
      assert.match(ran.stderr, /could not be made fresh/);
      assert.ok(!/^\s+at /m.test(ran.stderr), ran.stderr);
      assert.ok(!ran.stdout.includes("Serving."), ran.stdout);
    });
  }
});

describe("RK21's harness: probe, the worker's sandbox without its guard (D4)", () => {
  it("writes its own settings (the worker's sandbox as it is, no hooks, Bash alone) and asks claude to run the one command", () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    assert.equal(run(["worker", w.project], w.env, "hello\n").status, 0);
    const workerFile = settingsFileOf(w.home, "rk21");
    const before = readFileSync(workerFile, "utf8");
    const ran = run(["probe", w.project, "/bin/echo", "hello world"], w.env);
    assert.equal(ran.status, 0, ran.stderr);
    assert.match(firstLine(ran.stdout), /probe/i);
    assert.match(firstLine(ran.stdout), /guard is off/i);
    assert.equal(readFileSync(workerFile, "utf8"), before, "the worker's own settings are never written over");
    const probeFile = join(dirname(workerFile), "rk21.probe.json");
    const probe = JSON.parse(readFileSync(probeFile, "utf8"));
    const worker = JSON.parse(before);
    // The worker's sandbox, each run with a short folder of its own for Claude Code's temp files (RK7-7).
    const [workerRun, call] = w.claudeRuns();
    const own = (sandbox, made) => JSON.parse(JSON.stringify(sandbox).split(made).join("<its own>"));
    assert.deepEqual(own(probe.sandbox, call.env.CLAUDE_CODE_TMPDIR), own(worker.sandbox, workerRun.env.CLAUDE_CODE_TMPDIR));
    assert.equal("hooks" in probe, false);
    assert.equal(probe.permissions.defaultMode, "dontAsk");
    assert.deepEqual(probe.permissions.allow, ["Bash"]);
    assert.equal(probe.permissions.disableBypassPermissionsMode, "disable");
    assert.equal(probe.permissions.disableAutoMode, "disable");
    assert.ok(!probe.permissions.deny.includes("Bash"));
    for (const tool of ["Read", "Edit", "Write", "Glob", "Grep", "Agent", "WebFetch", "mcp__*"]) assert.ok(probe.permissions.deny.includes(tool), tool);
    assert.equal(call.cwd, w.project);
    assert.deepEqual(call.settings, probe);
    assert.equal(call.args[call.args.indexOf("--settings") + 1], probeFile);
    assert.ok(call.args.includes("-p"));
    const denied = call.args.slice(call.args.indexOf("--disallowedTools") + 1);
    assert.ok(!denied.includes("Bash"));
    for (const tool of ["Read", "Edit", "Write", "Glob", "Grep", "Agent", "WebFetch"]) assert.ok(denied.includes(tool), tool);
    // Every rule the worker is denied (its Edit() rules for Studio's own names among them, which Claude Code merges into the sandbox)
    // is the probe's too, in its settings: its sandbox is the worker's own (V11). Its command line, as the worker's, gives the bare tool
    // names alone, since Claude Code parts a rule with a path in it at its spaces, commas and first ")" (RK7-3).
    assert.ok(worker.permissions.deny.some((rule) => rule.startsWith("Edit(")), "the worker has Edit() rules to compare");
    for (const rule of worker.permissions.deny) {
      const its = rule.split(workerRun.env.CLAUDE_CODE_TMPDIR).join(call.env.CLAUDE_CODE_TMPDIR);
      assert.ok(probe.permissions.deny.includes(its), `settings: ${rule}`);
      assert.equal(denied.includes(its), !/[\s,()]/.test(its), `command line: ${rule}`);
    }
    for (const rule of denied) assert.doesNotMatch(rule, /[\s,()]/, rule);
    const lines = call.prompt.trim().split("\n");
    assert.equal(lines.length, 2);
    assert.match(lines[0], /Bash/);
    assert.equal(lines[1], "/bin/echo 'hello world'");
  });
  it("refuses any project but <work folder>/RK21 spike/<one name>, and starts nothing", () => {
    const w = world();
    const other = join(workFolder(w.home), "Pricing", "blank");
    mkdirSync(join(other, "public"), { recursive: true });
    for (const project of [other, join(workFolder(w.home), "RK21 spike"), join(w.project, "public")]) {
      const ran = run(["probe", project, "/bin/echo", "hi"], w.env);
      assert.notEqual(ran.status, 0, project);
      assert.match(ran.stderr, /RK21 spike/);
      assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
    }
    assert.deepEqual(w.claudeRuns(), []);
    assert.equal(existsSync(join(dirname(settingsFileOf(w.home, "rk21")), "rk21.probe.json")), false);
  });
});

describe("RK21's harness: serve and ask, with stand-ins", () => {
  /** Start `serve` and wait for its "Serving." line. */
  const serving = async (w) => {
    const child = spawn(process.execPath, [HARNESS, "serve", w.project], { env: envOf(w.env), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const closed = new Promise((done) => child.on("close", (code, signal) => done({ code, signal })));
    await until(() => out.includes("Serving.") || child.exitCode !== null, "serve started");
    assert.ok(out.includes("Serving."), `${out}\n${err}`);
    return { child, closed, out: () => out, err: () => err };
  };

  it("holds the Mac's worker lock while it serves, and refuses in one line while a job holds it", async () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    const lock = macLock(w.home);
    const s = await serving(w);
    try {
      const held = JSON.parse(readFileSync(lock, "utf8"));
      assert.deepEqual([held.pid, held.command], [s.child.pid, "rk21 serve"], "a job started now waits for it");
      // A second serve is refused while the first holds the Mac.
      const second = run(["serve", w.project], w.env);
      assert.equal(second.status, 1);
      assert.match(second.stderr, /holds this Mac/);
      assert.equal(second.stderr.trim().split("\n").length, 1, second.stderr);
      assert.doesNotMatch(second.stdout, /Serving\./);
      assert.ok(existsSync(answersDirOf(reelKitHome(w.home), "rk21")), "and the first's answers are as they were");
    } finally {
      s.child.kill("SIGINT");
      await s.closed;
    }
    assert.ok(!existsSync(lock), "the lock is let go at a clean stop");
  });

  it("refuses prepare in one line while a serve holds the Mac, and the serve goes on answering (the third list's R7)", async () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    assert.ok(!existsSync(macLock(w.home)), "prepare leaves no lock behind");
    const s = await serving(w);
    try {
      const again = run(["prepare", w.project], w.env);
      assert.equal(again.status, 1, again.stdout + again.stderr);
      assert.match(again.stderr, /holds this Mac/);
      assert.equal(again.stderr.trim().split("\n").length, 1, again.stderr);
      assert.doesNotMatch(again.stdout, /The worker's settings/);
      // The serve's requests' folder is the one it made: an ask is answered as before.
      const ask = run(["ask", w.project, "public", "check"], w.env);
      assert.match(ask.stdout, /9 layout samples/);
      assert.equal(ask.status, 0, ask.stderr);
      assert.doesNotMatch(s.out(), /no longer/);
      assert.equal(JSON.parse(readFileSync(macLock(w.home), "utf8")).pid, s.child.pid, "the lock is still the serve's");
    } finally {
      s.child.kill("SIGINT");
      await s.closed;
    }
    // Once nothing holds the Mac it runs again.
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    assert.ok(!existsSync(macLock(w.home)));
  });

  it("stops what an earlier serve that died left running, and keeps a record of what it runs for the next to stop", async () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    // What a serve that was killed outright left: a HyperFrames call still running, named in the Mac's worker record.
    const left = spawn("/bin/sleep", ["120"], { stdio: "ignore", detached: true });
    left.unref();
    const record = macWorkerFile(w.home);
    try {
      mkdirSync(dirname(record), { recursive: true });
      writeFileSync(record, JSON.stringify({ pid: 999999, start: "Mon Jan  1 00:00:00 2001", dir: w.project, hf: [{ pid: left.pid, start: processStart(left.pid) }] }));
      const s = await serving(w);
      try {
        await until(() => !alive(left.pid), "the call an earlier serve left is stopped before this one serves");
        // A call of its own, in flight: the record names it, so that a job after a killed serve can stop it.
        writeFileSync(join(w.project, "public", "stand-in-wait"), "");
        const asking = spawn(process.execPath, [HARNESS, "ask", w.project, "public", "check"], { env: envOf(w.env), stdio: "ignore" });
        try {
          await until(() => existsSync(join(w.project, "public", "pid.txt")), "the call is running");
          await until(() => {
            try {
              const now = JSON.parse(readFileSync(record, "utf8"));
              return now.pid === s.child.pid && Array.isArray(now.hf) && now.hf.length > 0;
            } catch {
              return false;
            }
          }, "the record names the serve and its call");
        } finally {
          kill(asking.pid);
        }
      } finally {
        s.child.kill("SIGINT");
        await s.closed;
      }
      assert.ok(!existsSync(record), "a clean stop takes its record away");
    } finally {
      kill(left.pid);
    }
  });

  it("stops nothing a record names that no dry serve of this made-up home left: a record copied or linked in from the real home", () => {
    // The home that stands for the real one, with a worker of its own at work: its record names it and its project.
    const real = world();
    const worker = spawn("/bin/sleep", ["120"], { stdio: "ignore", detached: true });
    worker.unref();
    try {
      mkdirSync(dirname(macWorkerFile(real.home)), { recursive: true });
      writeFileSync(macWorkerFile(real.home), JSON.stringify({ pid: worker.pid, start: processStart(worker.pid), dir: real.project, at: "2026-12-02T10:00:00.000Z" }));
      for (const [how, bring] of [["copied", copyFileSync], ["linked", linkSync], ["with no project in it", (from, to) => writeFileSync(to, JSON.stringify({ pid: worker.pid, start: processStart(worker.pid) }))]]) {
        const made = world();
        assert.equal(run(["prepare", made.project], { ...made.env, HOME: real.home }).status, 0, how);
        bring(macWorkerFile(real.home), macWorkerFile(made.home));
        const ran = run(["serve", made.project], { ...made.env, HOME: real.home });
        assert.equal(ran.status, 2, `${how}: ${ran.stdout}${ran.stderr}`);
        assert.equal(ran.stderr.trim().split("\n").length, 1, ran.stderr);
        assert.doesNotMatch(ran.stdout, /Serving\.|was stopped/, how);
        assert.ok(alive(worker.pid), `${how}: the real home's worker is left alone`);
        assert.ok(existsSync(macWorkerFile(made.home)), `${how}: the record is left for a person to look at`);
        assert.ok(!existsSync(macLock(made.home)), `${how}: and the lock is let go`);
      }
    } finally {
      kill(worker.pid);
    }
  });

  it("answers an ask through the stand-in sandbox and ends cleanly on SIGINT: the answers' folder gone, exit 0", async () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    const s = await serving(w);
    try {
      assert.match(firstLine(s.out()), /dry run/);
      assert.ok(firstLine(s.out()).includes(w.sandboxExec));
      const answers = answersDirOf(reelKitHome(w.home), "rk21");
      assert.ok(existsSync(answers));
      const ask = run(["ask", w.project, "public", "check"], w.env);
      assert.match(ask.stdout, /9 layout samples/);
      assert.match(ask.stdout, /Ended 0\./);
      assert.equal(ask.status, 0, ask.stderr);
      kill(s.child.pid, "SIGINT");
      const end = await s.closed;
      assert.deepEqual(end, { code: 0, signal: null }, s.err());
      assert.equal(existsSync(answers), false);
    } finally {
      kill(s.child.pid);
    }
  });

  it("a second Control-C (or a SIGHUP) while it stops waits for the stop: the call ended and the answers' folder gone", { timeout: 60000 }, async () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    writeFileSync(join(w.project, "public", "stand-in-wait"), "");
    const s = await serving(w);
    const ask = spawn(process.execPath, [HARNESS, "ask", w.project, "public", "check"], { env: envOf(w.env), stdio: "ignore" });
    const askClosed = new Promise((done) => ask.on("close", done));
    const pidFile = join(w.project, "public", "pid.txt");
    let call = null;
    try {
      await until(() => existsSync(pidFile) && readFileSync(pidFile, "utf8") !== "", "the call started");
      call = Number(readFileSync(pidFile, "utf8"));
      // Back to back, so that the second is there while the first stop has only begun.
      kill(s.child.pid, "SIGINT");
      kill(s.child.pid, "SIGINT");
      kill(s.child.pid, "SIGHUP");
      const end = await s.closed;
      assert.deepEqual(end, { code: 0, signal: null }, s.err());
      assert.equal(existsSync(answersDirOf(reelKitHome(w.home), "rk21")), false);
      assert.equal(alive(call), false);
      await askClosed;
    } finally {
      kill(s.child.pid);
      kill(ask.pid);
      kill(call);
    }
  });

  it("stops cleanly on SIGHUP alone (the Terminal tab closed)", async () => {
    const w = world();
    assert.equal(run(["prepare", w.project], w.env).status, 0);
    const s = await serving(w);
    try {
      kill(s.child.pid, "SIGHUP");
      const end = await s.closed;
      assert.deepEqual(end, { code: 0, signal: null }, s.err());
      assert.equal(existsSync(answersDirOf(reelKitHome(w.home), "rk21")), false);
    } finally {
      kill(s.child.pid);
    }
  });
});

describe("RK21's harness: look, the look a job makes over its project (A6)", () => {
  it("takes away Claude Code's own empty .claude/.cc-writes, sets aside what is planted, and says what it found", () => {
    const w = world();
    // As the real claude leaves a folder it was started in, here two of them; and one of Studio's own names, planted.
    for (const at of ["", "public"]) mkdirSync(join(w.project, at, ".claude", ".cc-writes"), { recursive: true, mode: 0o700 });
    writeFileSync(join(w.project, "public", "CLAUDE.md"), "planted\n");
    const first = run(["look", w.project], w.env);
    assert.equal(firstLine(first.stdout), `rk21 look: dry run, home ${w.home}`);
    assert.equal(first.status, 1, first.stdout + first.stderr);
    assert.match(first.stdout, /Taken away as Claude Code's own.*: \.claude, public\/\.claude/);
    assert.match(first.stdout, /Found under Studio's own names: public\/CLAUDE\.md/);
    assert.match(first.stdout, /still in the project: none/);
    assert.ok(!existsSync(join(w.project, ".claude")) && !existsSync(join(w.project, "public", ".claude")));
    assert.ok(!existsSync(join(w.project, "public", "CLAUDE.md")), "the planted file was set aside");
    // A second look finds nothing, and says a job would go on.
    const second = run(["look", w.project], w.env);
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.match(second.stdout, /Found under Studio's own names: none/);
    // It needs no Reel Kit set up again: it runs before the install too.
    rmSync(join(binDir(w.home), "npx"));
    assert.equal(run(["look", w.project], w.env).status, 0);
    // Only the test project: a real edit's folder in the work folder is refused, and nothing in it is moved.
    const real = join(workFolder(w.home), "Pricing", "Pricing, Reel 2 Reel Kit v1");
    mkdirSync(join(real, "public"), { recursive: true });
    writeFileSync(join(real, "public", "CLAUDE.md"), "Studio's own notes for the app\n");
    const refused = run(["look", real], w.env);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /The look runs only on the test project/);
    assert.equal(readFileSync(join(real, "public", "CLAUDE.md"), "utf8"), "Studio's own notes for the app\n");
  });
});

describe("RK21's harness: page, the local storyboard page as a real edit gets it", () => {
  /** The made-up Mac with Reel Kit's page program and its Python stood in for: the stand-in writes down how it was run, says it is
      up as serve.py does, and stays until it is stopped. */
  function paged() {
    const w = world();
    const serve = join(kitDir(w.home), "storyboard", "serve.py");
    mkdirSync(dirname(serve), { recursive: true });
    writeFileSync(serve, "# made up\n");
    const log = join(w.home, "page.log");
    const script = join(w.home, "python-stand-in.mjs");
    writeFileSync(script, `import { appendFileSync } from "node:fs";
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ pid: process.pid, args: process.argv.slice(2), cwd: process.cwd(), env: process.env }) + "\\n");
process.stdout.write("Storyboard: http://127.0.0.1:8765/   (notes -> made up)\\n");
setInterval(() => {}, 1000);
`);
    mkdirSync(dirname(venvPython(w.home)), { recursive: true });
    writeFileSync(venvPython(w.home), `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`);
    chmodSync(venvPython(w.home), 0o755);
    mkdirSync(join(w.project, "storyboard", "frames"), { recursive: true });
    writeFileSync(join(w.project, "storyboard", "index.html"), "<!doctype html><title>blank</title>\n");
    writeFileSync(join(w.project, "storyboard", "frames", "f001.jpg"), "a frame");
    const pageRuns = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
    const sandboxRuns = () => {
      const file = join(w.home, "sandbox-exec.log");
      return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    };
    return { ...w, serve, pageRuns, sandboxRuns };
  }

  it("starts serve.py through the sandbox program with the page's own profile, in the foreground, until it is stopped", async () => {
    const w = paged();
    const child = spawn(process.execPath, [HARNESS, "page", w.project], { env: envOf(w.env), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const closed = new Promise((done) => child.on("close", (code, signal) => done({ code, signal })));
    try {
      await until(() => out.includes("Storyboard: http://127.0.0.1:8765/") || child.exitCode !== null, "the page said it is up");
      assert.ok(out.includes("Storyboard: http://127.0.0.1:8765/"), `${out}\n${err}`);
      assert.equal(firstLine(out), `rk21 page: dry run, sandbox program ${w.sandboxExec}, home ${w.home}`);
      // The very command a real edit gets: the sandbox program, the profile, Reel Kit's Python, its page program, the project.
      const profileFile = join(dirname(settingsFileOf(w.home, "rk21")), "rk21.page.sb");
      const [ran] = w.sandboxRuns();
      const board = realpathSync.native(join(w.project, "storyboard"));
      const guard = join(CHECKOUT, "tool", "reel-kit", "serve-guard.py");
      assert.deepEqual(ran.args, ["-f", profileFile, venvPython(w.home), "-I", guard, w.serve, board, "--port", "8765"]);
      // And the very profile: the one pageProfile gives for the same inputs, as reelkit storyboard … local writes it.
      const settings = JSON.parse(readFileSync(join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json"), "utf8"));
      const expected = pageProfile({
        checkout: CHECKOUT, kit: kitDir(w.home), rkHome: reelKitHome(w.home), facts: factsOf(w.home, settings, {}),
        storyboard: realpathSync.native(join(w.project, "storyboard")), programs: [venvPython(w.home), realpathSync(venvPython(w.home))], scripts: [guard, realpathSync(guard)], port: 8765
      });
      assert.equal(ran.profile, expected);
      assert.equal(readFileSync(profileFile, "utf8"), expected);
      const [page] = w.pageRuns();
      assert.deepEqual(page.args, ["-I", guard, w.serve, board, "--port", "8765"]);
      assert.equal(page.env.HF_HUB_OFFLINE, "1", "Reel Kit's quiet environment");
      assert.equal(page.env.HOME, w.home);
    } finally {
      child.kill("SIGINT");
      await closed;
    }
    assert.match(out, /stopping the page/);
    await until(() => !alive(w.pageRuns()[0].pid), "the page's program went with it");
  });

  it("refuses any project but the test project, one with no storyboard, and a storyboard that holds a link", () => {
    const w = paged();
    const other = join(workFolder(w.home), "Pricing", "Pricing, Reel 2 Reel Kit v1");
    mkdirSync(join(other, "public"), { recursive: true });
    writeFileSync(join(other, "public", "index.html"), "<!doctype html>\n");
    mkdirSync(join(other, "storyboard"), { recursive: true });
    writeFileSync(join(other, "storyboard", "index.html"), "<!doctype html>\n");
    const real = run(["page", other], w.env);
    assert.equal(real.status, 2);
    assert.match(real.stderr, /The page runs only on the test project/);
    // No storyboard to serve.
    rmSync(join(w.project, "storyboard"), { recursive: true });
    const none = run(["page", w.project], w.env);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /no storyboard\/index\.html/);
    // A link in the storyboard: nothing is started.
    mkdirSync(join(w.project, "storyboard"));
    writeFileSync(join(w.project, "storyboard", "index.html"), "<!doctype html>\n");
    symlinkSync(join(w.home, "Library"), join(w.project, "storyboard", "k"));
    const linked = run(["page", w.project], w.env);
    assert.equal(linked.status, 1);
    assert.match(linked.stderr, /The page is not started/);
    assert.deepEqual(w.sandboxRuns(), []);
    assert.deepEqual(w.pageRuns(), []);
  });
});

describe("RK21's harness: worker and probe give claude the worker's short temp folder (RK7-7, TR-2)", () => {
  // The job runner gives Claude Code a fresh folder short enough that it keeps its temp files there (freshClaudeTmp): with a long one it
  // falls back to /private/tmp/claude-<uid>, which every Claude Code on the Mac shares. A check through the harness must test that.
  for (const command of ["worker", "probe"]) {
    it(`${command}: makes it fresh in this Mac's own claude-<uid> folder, names it in the settings and the environment, and takes it away`, () => {
      const w = world();
      assert.equal(run(["prepare", w.project], w.env).status, 0);
      const ran = command === "worker" ? run(["worker", w.project], w.env, "hello\n") : run(["probe", w.project, "/bin/echo", "hi"], w.env);
      assert.equal(ran.status, 0, ran.stderr);
      const call = w.claudeRuns().at(-1);
      const made = call.env.CLAUDE_CODE_TMPDIR;
      const shared = join(realpathSync("/tmp"), `claude-${process.getuid()}`);
      assert.equal(dirname(made), shared, made);
      assert.ok(Buffer.byteLength(join(made, `claude-${process.getuid()}`)) <= CLAUDE_TMP_MOST, made);
      assert.equal(call.env.TMPDIR, workerTmp(w.home, "rk21"));
      assert.ok(call.settings.sandbox.filesystem.allowWrite.includes(made), JSON.stringify(call.settings.sandbox.filesystem.allowWrite));
      assert.ok(!call.settings.sandbox.filesystem.allowWrite.includes(shared));
      assert.equal(existsSync(made), false, "taken away when the run ended");
    });
  }
  it("prepare lists that folder among the places a run leaves, and the run's temp folder as holding none of claude's own files (R3-7)", () => {
    // With the short folder given, Claude Code keeps its temp files there, not in the run's temp folder (the header's list says so too).
    const w = world();
    const prepare = run(["prepare", w.project], w.env);
    assert.equal(prepare.status, 0, prepare.stderr);
    const listed = prepare.stdout.slice(prepare.stdout.indexOf("Every place a run leaves something:"));
    const shared = join(realpathSync("/tmp"), `claude-${process.getuid()}`);
    assert.ok(listed.includes(`Claude Code's temp:     ${shared}/r…   (one for each worker or probe run, made fresh, taken away when it ends)`), listed);
    assert.doesNotMatch(listed, /claude's own temp files/);
  });
});

describe("RK21's harness gives the worker the job runner's own base (RK7-11)", () => {
  it("makes it as the product does: the Mac user's name from its environment, or the Mac's word for it, and Reel Kit's own LANG", () => {
    // The harness once built the worker's base itself, with USER, LOGNAME and the shell's LANG, so its worker's claude found its sign-in
    // while the real runs, which gave no USER, could not (RK7's first edit: "Not logged in"). Now both are reel-kit.js reelKitBase's.
    const me = userInfo().username;
    for (const [more, user, logname] of [[{ USER: "sallie", LOGNAME: "sallie" }, "sallie", "sallie"], [{ USER: "", LOGNAME: "" }, me, me]]) {
      const w = world();
      const ran = run(["worker", w.project], { ...w.env, ...more, LANG: "C" }, "hello\n");
      assert.equal(ran.status, 0, ran.stderr);
      const [one] = w.claudeRuns();
      assert.deepEqual([one.env.USER, one.env.LOGNAME, one.env.LANG], [user, logname, "en_US.UTF-8"], JSON.stringify(more));
    }
  });
});

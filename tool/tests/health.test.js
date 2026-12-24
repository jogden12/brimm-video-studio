// Studio Check's own checks of this Mac (health.js): the copy, its notarization and place, the import's job, her folder, Claude Code,
// the import's access, BRIMM Video's folder, the free disk and the update, and the whole status runHealth gives. Every program is a
// stand-in (health-world.js), so this runs on Linux too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { noteState, readAccess, writeAccess } from "../access.js";
import { buildOf } from "../build.js";
import { noteTried } from "../chat-selftest.js";
import { AGENT_LABEL } from "../busy.js";
import { currentDesign, designFolder } from "../design-store.js";
import {
  FREE_FLOOR, PROGRAMS, accessCheck, appPaths, claudeAppVersion, claudeCheck, copyCheck, designChecks, diskCheck, folderCheck, highestBuildFile,
  jobCheck, notarizedCheck, noteHighestBuild, placeCheck, readHighestBuild, rootCheck, runHealth, updateCheck, seatCheck } from "../health.js";
import { ADVISORY, CHECKS, statusFault, writeLastRun } from "../health-status.js";
import { upkeepAgentFile } from "../health-upkeep.js";
import { writeUpkeep } from "../upkeep-record.js";
import { afterFinish } from "../upkeep.js";
import { writeSetUp } from "../set-up.js";
import { factsFor } from "../loosened.js";
import { episodesFolder, readSettings, writeSettings } from "../settings.js";
import { studioFolder, writeStudio } from "../studio.js";
import { WHOLE } from "./app-copy.js";
import { DESIGN_FIXTURE } from "./designs.js";
import { healthWorld } from "./health-world.js";

/** HyperFrames' caches as a Mac's app leaves them (kit-check.test.js): a home each, against the design fixture's bytes. */
const KIT_TREES = fileURLToPath(new URL("./fixtures/kit/", import.meta.url));
/** The design fixture with its accent taken out: a design file that fails Studio's check. */
const NO_ACCENT = readFileSync(DESIGN_FIXTURE, "utf8").split("\n").filter((line) => line !== '  accent: "#B9A6D8"').join("\n");

/** Runs `fn` with a new made-up Mac, and takes the Mac away afterwards whatever happens. */
const withWorld = (fn, opts) => {
  const w = healthWorld(opts);
  try {
    return fn(w);
  } finally {
    w.done();
  }
};

/** The same, for a test whose body awaits. */
const withWorldAsync = async (fn, opts) => {
  const w = healthWorld(opts);
  try {
    return await fn(w);
  } finally {
    w.done();
  }
};

/** Writes `value` as JSON to `file`, making its folder. */
const writeJson = (file, value) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2));
};

/** Changes her folder's .claude/settings.json, in folder `f`, by `change`. */
const edit = (f, change) => {
  const file = join(f, ".claude", "settings.json");
  writeJson(file, change(JSON.parse(readFileSync(file, "utf8"))));
};

/** Every file and folder under `dir`, with each file's bytes, so that two looks can be compared. */
const snapshot = (dir) => {
  const seen = {};
  const walk = (at) => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      const stat = lstatSync(path);
      if (stat.isDirectory()) {
        seen[path] = "folder";
        walk(path);
      } else seen[path] = stat.isSymbolicLink() ? "link" : readFileSync(path, "latin1");
    }
  };
  walk(dir);
  return seen;
};

/** An error with only a code, as a look at a folder meets. */
const coded = (code) => Object.assign(new Error(), { code });

describe("the names Studio Check uses", () => {
  it("the programs, the floor and where the parts of a copy are", () => {
    assert.deepEqual(PROGRAMS, { codesign: "/usr/bin/codesign", spctl: "/usr/sbin/spctl", plutil: "/usr/bin/plutil", launchctl: "/bin/launchctl" });
    assert.equal(FREE_FLOOR, 10_000_000_000);
    const app = "/Applications/BRIMM Video Studio.app";
    const tools = join(app, "Contents", "Resources", "node", "bin");
    assert.deepEqual(appPaths(app), { checkout: join(app, "Contents", "Resources", "Studio"), tools, node: join(tools, "node"), exe: join(app, "Contents", "MacOS", "BRIMM Video Studio") });
  });
});

describe("copy", () => {
  it("copy: the deep check, and only whether it found something", () => withWorld((w) => {
    let asked;
    const given = { app: w.app, tools: w.tools, checkout: w.checkout };
    assert.equal(copyCheck({ ...given, deps: { copyFault: (o) => ((asked = o), "") } }), "ok");
    assert.equal(asked.deep, true);
    assert.equal(asked.programs.codesign, "/usr/bin/codesign");
    assert.equal(asked.app, w.app);
    assert.equal(asked.tools, w.tools);
    assert.equal(asked.checkout, w.checkout);
    assert.equal(copyCheck({ ...given, deps: { copyFault: () => "the signature does not verify" } }), "fail:damaged");
  }));

  it("copy: a deep check that throws is damaged, and keeps nothing of what it said", () => withWorld((w) => {
    const deps = { copyFault: () => { throw new Error(`ENOENT: ${w.app}/Contents/Info.plist`); } };
    assert.equal(copyCheck({ app: w.app, tools: w.tools, checkout: w.checkout, deps }), "fail:damaged");
  }));
});

describe("notarized", () => {
  it("notarized: spctl must say Notarized Developer ID", () => withWorld((w) => {
    const asked = [];
    const deps = { ...w.deps, run: (cmd, args, opts) => (asked.push({ cmd, args, opts }), w.deps.run(cmd, args, opts)) };
    assert.equal(notarizedCheck({ app: w.app, deps }), "ok");
    assert.equal(asked[0].cmd, "/usr/sbin/spctl");
    assert.deepEqual(asked[0].args, ["-a", "-t", "exec", "-vv", w.app]);
    assert.equal(asked[0].opts.timeout, 60000);
    w.says.spctl = { status: 0, stdout: "source=Notarized Developer ID\n", stderr: "" };
    assert.equal(notarizedCheck({ app: w.app, deps }), "ok");
    w.says.spctl = { status: 0, stdout: "", stderr: `${w.app}: accepted\nsource=Developer ID\n` };
    assert.equal(notarizedCheck({ app: w.app, deps }), "fail:rejected");
    w.says.spctl = { status: 3, stdout: "", stderr: `${w.app}: rejected\nsource=Notarized Developer ID\n` };
    assert.equal(notarizedCheck({ app: w.app, deps }), "fail:rejected");
  }));

  it("notarized says why it failed: spctl took too long, could not run, or found no notarization ticket (Jason, 16 Dec 2026)", () =>
    withWorld((w) => {
      const timedOut = Object.assign(new Error("spawnSync /usr/sbin/spctl ETIMEDOUT"), { code: "ETIMEDOUT" });
      w.says.spctl = { status: null, signal: "SIGTERM", stdout: "", stderr: "", error: timedOut };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "fail:timeout");
      const missing = Object.assign(new Error("spawnSync /usr/sbin/spctl ENOENT"), { code: "ENOENT" });
      w.says.spctl = { status: null, signal: null, stdout: "", stderr: "", error: missing };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "fail:could-not-run");
      w.says.spctl = { status: null, signal: "SIGKILL", stdout: "", stderr: "" };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "fail:could-not-run");
      assert.equal(notarizedCheck({ app: w.app, deps: { ...w.deps, run: () => undefined } }), "fail:could-not-run");
      assert.equal(notarizedCheck({ app: w.app, deps: { ...w.deps, run: () => { throw new Error("EAGAIN"); } } }), "fail:could-not-run");
      w.says.spctl = { status: 3, stdout: "", stderr: `${w.app}: rejected\nsource=Unnotarized Developer ID\n` };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "fail:unnotarized");
      w.says.spctl = { status: 0, stdout: "", stderr: `${w.app}: accepted\nsource=Unnotarized Developer ID\n` };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "fail:unnotarized");
      w.says.spctl = { status: 3, stdout: "", stderr: `${w.app}: rejected\nsource=no usable signature\n` };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "fail:rejected");
      w.says.spctl = { status: 0, stdout: "", stderr: `${w.app}: accepted\nsource=Notarized Developer ID\n` };
      assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "ok");
    }));
});

describe("place", () => {
  it("place: an Applications folder, not a holding place", () => {
    assert.equal(placeCheck({ app: "/Applications/BRIMM Video Studio.app", realHome: "/Users/s" }), "ok");
    assert.equal(placeCheck({ app: "/Users/s/Applications/BRIMM Video Studio.app", realHome: "/Users/s" }), "ok");
    assert.equal(placeCheck({ app: "/private/var/folders/x/T/AppTranslocation/1A2B/d/BRIMM Video Studio.app", realHome: "/Users/s" }), "fail:translocated");
    assert.equal(placeCheck({ app: "/Users/s/Downloads/BRIMM Video Studio.app", realHome: "/Users/s" }), "fail:elsewhere");
  });

  it("the made-up Mac's copy is in its home's Applications folder", () => withWorld((w) => {
    assert.equal(placeCheck({ app: w.app, realHome: w.realHome }), "ok");
  }));
});

describe("job", () => {
  /** plutil's answer with the job changed by `change`. */
  const jobSays = (w, change) => {
    const job = JSON.parse(w.says.plutil.stdout);
    change(job);
    w.says.plutil = { status: 0, stdout: JSON.stringify(job), stderr: "" };
  };

  it("job: the import's agent names this copy and this Mac's drop folder, and is loaded", () => withWorld((w) => {
    const asked = [];
    const deps = { ...w.deps, run: (cmd, args, opts) => (asked.push({ cmd, args, opts }), w.deps.run(cmd, args, opts)) };
    const given = { app: w.app, home: w.home, realHome: w.realHome, settings: w.settings, deps };
    const file = join(w.realHome, "Library", "LaunchAgents", `${AGENT_LABEL}.plist`);
    assert.equal(jobCheck(given), "ok");
    assert.deepEqual(asked.map((one) => one.cmd), ["/usr/bin/plutil", "/bin/launchctl"]);
    assert.deepEqual(asked[0].args, ["-convert", "json", "-o", "-", "--", file]);
    assert.equal(asked[0].opts.timeout, 10000);
    assert.deepEqual(asked[1].args, ["print", "gui/501/com.thebrimm.unedited"]);
    assert.equal(asked[1].opts.timeout, 10000);

    const plutil = w.says.plutil;
    w.says.plutil = { status: 1, stdout: "", stderr: "Property List error" };
    assert.equal(jobCheck(given), "fail:missing");
    w.says.plutil = { status: 0, stdout: "[1, 2]", stderr: "" };
    assert.equal(jobCheck(given), "fail:missing");
    w.says.plutil = { status: 0, stdout: "not json", stderr: "" };
    assert.equal(jobCheck(given), "fail:missing");
    w.says.plutil = plutil;

    jobSays(w, (job) => (job.ProgramArguments[0] = join(w.dir, "Old", "BRIMM Video Studio.app", "Contents", "MacOS", "BRIMM Video Studio")));
    assert.equal(jobCheck(given), "fail:program");
    w.says.plutil = plutil;
    jobSays(w, (job) => (job.ProgramArguments[1] = "--watch"));
    assert.equal(jobCheck(given), "fail:program");
    w.says.plutil = plutil;
    jobSays(w, (job) => delete job.ProgramArguments);
    assert.equal(jobCheck(given), "fail:program");
    w.says.plutil = plutil;
    jobSays(w, (job) => (job.WatchPaths = []));
    assert.equal(jobCheck(given), "fail:watch");
    w.says.plutil = plutil;

    w.says.launchctl = { status: 113, stdout: "", stderr: "Could not find service" };
    assert.equal(jobCheck(given), "fail:not-loaded");
  }));

  it("takes what a caller's deps leave out from the defaults", () => withWorld((w) => {
    const asked = [];
    const deps = { run: (cmd, args, opts) => (asked.push({ cmd, args }), w.deps.run(cmd, args, opts)) };
    assert.equal(jobCheck({ app: w.app, home: w.home, realHome: w.realHome, settings: w.settings, deps }), "ok");
    assert.deepEqual(asked[1].args, ["print", `gui/${process.getuid()}/com.thebrimm.unedited`]);
  }));

  it("no plist file is missing, and plutil is not asked", () => withWorld((w) => {
    rmSync(join(w.realHome, "Library", "LaunchAgents", `${AGENT_LABEL}.plist`));
    const asked = [];
    const deps = { ...w.deps, run: (cmd, args, opts) => (asked.push(cmd), w.deps.run(cmd, args, opts)) };
    assert.equal(jobCheck({ app: w.app, home: w.home, realHome: w.realHome, settings: w.settings, deps }), "fail:missing");
    assert.deepEqual(asked, []);
  }));
});

describe("claude", () => {
  it("claude: there, new enough and signed in, with its version and no email", () => withWorld((w) => {
    const given = { realHome: w.realHome, tools: w.tools, deps: w.deps };
    const ok = claudeCheck(given);
    assert.deepEqual(ok, { result: "ok", version: "2.1.296" });
    assert.ok(!JSON.stringify(ok).toLowerCase().includes("jane"));
    w.says.claude["--version"] = { status: 0, stdout: "2.0.0 (Claude Code)\n", stderr: "" };
    assert.deepEqual(claudeCheck(given), { result: "fail:old", version: "2.0.0" });
    w.says.claude["--version"] = { status: 0, stdout: "2.1.296 (Claude Code)\n", stderr: "" };
    w.says.claude["auth status --json"] = { status: 1, stdout: JSON.stringify({ loggedIn: false, email: "jane.roe@example.invalid" }), stderr: "" };
    const out = claudeCheck(given);
    assert.deepEqual(out, { result: "fail:signed-out", version: "2.1.296" });
    assert.ok(!JSON.stringify(out).toLowerCase().includes("jane"));
    rmSync(join(w.home, ".local", "bin", "claude"));
    assert.deepEqual(claudeCheck(given), { result: "fail:missing", version: null });
  }));

  it("gives chat when this version's test of her chat failed with this build, and only then", () => withWorld((w) => {
    const given = { realHome: w.realHome, tools: w.tools, home: w.home, build: "b142", deps: w.deps };
    assert.equal(claudeCheck(given).result, "ok", "a Mac whose chat was never opened");
    noteTried(w.home, { claude: "2.1.296", build: "b142", result: "failed", code: "settings" });
    assert.equal(claudeCheck(given).result, "ok", "one failure is tried again");
    noteTried(w.home, { claude: "2.1.296", build: "b142", result: "failed", code: "settings" });
    assert.deepEqual(claudeCheck(given), { result: "fail:chat", version: "2.1.296" });
    for (const other of [{ build: "b143" }, { build: null }, { build: undefined }, { home: undefined }]) assert.equal(claudeCheck({ ...given, ...other }).result, "ok", JSON.stringify(other));
    w.says.claude["auth status --json"] = { status: 1, stdout: JSON.stringify({ loggedIn: false }), stderr: "" };
    assert.equal(claudeCheck(given).result, "fail:signed-out");
    delete w.says.claude["auth status --json"];
  }));

  it("says the seat is another plan than Team, and nothing of which, of who or of where", () => {
    assert.equal(seatCheck({ signedIn: true, plan: "team" }), "ok");
    for (const plan of ["max", "pro", "enterprise", "free"]) assert.equal(seatCheck({ signedIn: true, plan }), "fail:other", plan);
    for (const state of [{ signedIn: true, plan: null }, { signedIn: true, plan: "" }, { signedIn: false, plan: "team" }, { signedIn: false, plan: null }]) {
      assert.equal(seatCheck(state), "skipped:unknown", JSON.stringify(state));
    }
  });

  it("holds the seat in the status, asking claude who is signed in once for both", () => withWorldAsync(async (w) => {
    writeSetUp(w.home, WHOLE);
    const asked = [];
    const deps = { ...w.deps, run: (cmd, args, opts) => (asked.push((args ?? []).join(" ")), w.deps.run(cmd, args, opts)) };
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps });
    w.says.claude["auth status --json"] = { status: 0, stdout: JSON.stringify({ loggedIn: true, subscriptionType: "max", email: "jane.roe@example.invalid", orgName: "Made Up Org" }), stderr: "" };
    const status = await run();
    assert.equal(statusFault(status), "");
    assert.equal(status.checks.seat, "fail:other");
    assert.equal(status.checks.claude, "ok");
    for (const word of ["max", "jane", "made up org"]) assert.ok(!JSON.stringify(status).toLowerCase().includes(word), word);
    assert.equal(asked.filter((args) => args === "auth status --json").length, 1);
    w.says.claude["auth status --json"] = { status: 0, stdout: JSON.stringify({ loggedIn: true, subscriptionType: "team" }), stderr: "" };
    assert.equal((await run()).checks.seat, "ok");
    w.says.claude["auth status --json"] = { status: 1, stdout: JSON.stringify({ loggedIn: false }), stderr: "" };
    assert.equal((await run()).checks.seat, "skipped:unknown");
  }));

  it("Studio Check asks it for the copy it looks at", () => withWorldAsync(async (w) => {
    writeSetUp(w.home, WHOLE);
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: w.deps });
    for (let i = 0; i < 2; i += 1) noteTried(w.home, { claude: "2.1.296", build: "b142", result: "failed", code: "settings" });
    const status = await run();
    assert.equal(status.checks.claude, "fail:chat");
    assert.equal(statusFault(status), "");
    noteTried(w.home, { claude: "2.1.296", build: "b142", result: "passed" });
    assert.equal((await run()).checks.claude, "ok");
  }));

  it("with a client about, nothing of what Claude Code prints is kept", () => withWorld((w) => {
    const out = JSON.stringify(claudeCheck({ realHome: w.realHome, tools: w.tools, deps: w.deps }));
    assert.equal(out, JSON.stringify({ result: "ok", version: "2.1.296" }));
    assert.ok(!out.toLowerCase().includes("jane"));
    assert.ok(!out.includes(w.home));
  }, { clients: true }));
});

describe("access", () => {
  it("access: only each place's state", () => withWorld((w) => {
    const given = { home: w.home, settings: w.settings };
    assert.equal(accessCheck(given), "ok");
    noteState("downloads", join(w.home, "Downloads"), coded("EIO"), { home: w.home });
    assert.equal(accessCheck(given), "fail:error");
    noteState("episodes", episodesFolder(w.root), coded("EACCES"), { home: w.home });
    assert.equal(accessCheck(given), "fail:locked");
    noteState("drop", w.settings.dropPath, coded("EPERM"), { home: w.home });
    assert.equal(accessCheck(given), "fail:refused");
    noteState("drop", w.settings.dropPath, null, { home: w.home });
    assert.equal(accessCheck(given), "fail:locked");
    noteState("episodes", episodesFolder(w.root), coded("ENOENT"), { home: w.home });
    assert.equal(accessCheck(given), "fail:missing");
    const note = readAccess(w.home);
    note.places = { drop: { state: "weird" } };
    writeAccess(w.home, note);
    assert.equal(accessCheck(given), "ok");
    note.places = { drop: { state: "refused" } };
    writeAccess(w.home, note);
    rmSync(w.root, { recursive: true });
    assert.equal(accessCheck(given), "skipped:no-root");
  }));

  it("with a client about, the result is a state alone", () => withWorld((w) => {
    assert.equal(accessCheck({ home: w.home, settings: w.settings }), "fail:refused");
  }, { clients: true }));
});

describe("root", () => {
  it("root: BRIMM Video and its Episodes are there", () => withWorld((w) => {
    assert.equal(rootCheck({ settings: w.settings }), "ok");
    rmSync(episodesFolder(w.root), { recursive: true });
    assert.equal(rootCheck({ settings: w.settings }), "fail:gone");
    rmSync(w.root, { recursive: true });
    assert.equal(rootCheck({ settings: w.settings }), "fail:gone");
  }));
});

describe("disk", () => {
  it("disk: at least 10 GB free", () => withWorld((w) => {
    assert.equal(diskCheck({ home: w.home, deps: { free: () => 10_000_000_000 } }), "ok");
    assert.equal(diskCheck({ home: w.home, deps: { free: () => 9_999_999_999 } }), "fail:low");
    assert.equal(diskCheck({ home: w.home, deps: { free: () => { throw new Error("EIO"); } } }), "fail:low");
  }));

  it("the free space is asked of the home", () => withWorld((w) => {
    let asked;
    assert.equal(diskCheck({ home: w.home, deps: { free: (path) => ((asked = path), 50_000_000_000) } }), "ok");
    assert.equal(asked, w.home);
  }));
});

describe("the made-up Mac", () => {
  it("is healthy by every check of this file", () => withWorld((w) => {
    assert.equal(copyCheck({ app: w.app, tools: w.tools, checkout: w.checkout, deps: w.deps }), "ok");
    assert.equal(notarizedCheck({ app: w.app, deps: w.deps }), "ok");
    assert.equal(placeCheck({ app: w.app, realHome: w.realHome }), "ok");
    assert.equal(jobCheck({ app: w.app, home: w.home, realHome: w.realHome, settings: w.settings, deps: w.deps }), "ok");
    assert.equal(claudeCheck({ realHome: w.realHome, tools: w.tools, deps: w.deps }).result, "ok");
    assert.equal(accessCheck({ home: w.home, settings: w.settings }), "ok");
    assert.equal(rootCheck({ settings: w.settings }), "ok");
    assert.equal(diskCheck({ home: w.home, deps: w.deps }), "ok");
    assert.equal(w.node, appPaths(w.app).node);
    assert.equal(w.tools, appPaths(w.app).tools);
    assert.equal(w.checkout, appPaths(w.app).checkout);
  }));
});

describe("folder: her folder's four files, byte for byte, and what would loosen the lock", () => {
  const given = (w) => ({ home: w.home, checkout: w.checkout, node: w.node, deps: w.deps });

  it("passes as the installer writes it, and is skipped when there is no folder", () => withWorld((w) => {
    assert.equal(folderCheck(given(w)), "skipped:no-folder");
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    assert.equal(folderCheck(given(w)), "ok");
  }));

  it("names the first thing that differs, in the lock's order", () => {
    const cases = [
      [(w, f) => rmSync(join(f, ".claude", "skills", "brimm-edit", "SKILL.md")), "fail:missing"],
      [(w, f) => writeFileSync(join(f, ".claude", "settings.json"), "{"), "fail:settings"],
      [(w, f) => edit(f, (s) => ({ ...s, disableAllHooks: true })), "fail:hooks"],
      [(w, f) => edit(f, (s) => ({ ...s, hooks: { PostToolUse: s.hooks.PostToolUse } })), "fail:guard"],
      [(w, f) => edit(f, (s) => ({ ...s, permissions: { ...s.permissions, disableBypassPermissionsMode: undefined } })), "fail:bypass"],
      [(w, f) => edit(f, (s) => ({ ...s, permissions: { ...s.permissions, disableAutoMode: "enable" } })), "fail:auto"],
      [(w, f) => writeFileSync(join(f, ".claude", "settings.local.json"), "{}"), "fail:local"],
      [(w) => writeJson(join(w.home, ".claude", "settings.json"), { disableAllHooks: true }), "fail:user-hooks"],
      [(w) => writeJson(join(w.dir, "managed", "managed-settings.json"), { allowManagedHooksOnly: true }), "fail:managed-hooks"],
      [(w) => writeJson(join(w.dir, "managed", "managed-settings.json"), { disableAllHooks: true }), "fail:managed-hooks"],
      [(w, f) => edit(f, (s) => ({ ...s, env: {} })), "fail:settings"],
      [(w, f) => appendFileSync(join(f, ".claude", "skills", "brimm-edit", "SKILL.md"), "x"), "fail:skill"],
      [(w, f) => appendFileSync(join(f, "CLAUDE.md"), "x"), "fail:claude-md"],
      [(w, f) => appendFileSync(join(f, ".claude", "skills", "brimm-edit", "script.md"), "x"), "fail:script"]
    ];
    for (const [change, code] of cases) {
      withWorld((w) => {
        writeStudio(w.home, { checkout: w.checkout, node: w.node });
        const f = realpathSync(studioFolder(w.home));
        change(w, f);
        assert.equal(folderCheck(given(w)), code, String(change));
      });
    }
  });

  it("compares with the lock in effect on this Mac, as the installer chooses it (effectiveLock)", () => withWorld((w) => {
    writeSettings(w.home, { lock: "open", studioNode: w.node, proxyPort: 50123 });
    const settings = readSettings(w.home).settings;
    // A Claude Code the open lock was checked on is named, so the lock in effect here is open, as settings.js studio writes it.
    const loosened = { ...w.deps.loosened, minimum: "2.1.0", tmp: w.dir, uid: 501 };
    writeStudio(w.home, { checkout: w.checkout, node: w.node, lock: "open", facts: factsFor(w.home, settings, loosened) });
    assert.equal(folderCheck({ ...given(w), deps: { ...w.deps, loosened } }), "ok");
    // With none named (OPEN_LOCK_CLAUDE is null) the lock in effect is strict, and the folder written open is not what it writes.
    assert.notEqual(folderCheck(given(w)), "ok");
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    assert.equal(folderCheck(given(w)), "ok");
    assert.notEqual(folderCheck({ ...given(w), deps: { ...w.deps, loosened } }), "ok");
  }));

  it("expects the app's own node in the hook", () => withWorld((w) => {
    writeStudio(w.home, { checkout: w.checkout, node: "/opt/homebrew/bin/node" });
    assert.equal(folderCheck(given(w)), "fail:settings");
  }));
});

describe("update: finished, ended well, never gone back", () => {
  it("is ok after a finish, and names what is wrong otherwise", () => withWorld((w) => {
    writeSetUp(w.home, WHOLE);
    assert.equal(updateCheck({ home: w.home, build: buildOf(w.checkout) }), "ok");
    writeLastRun(w.home, "install");
    assert.equal(updateCheck({ home: w.home, build: buildOf(w.checkout) }), "fail:install");
    writeLastRun(w.home, "ok");
    writeSetUp(w.home, { build: 141, version: "1.4.1" });
    assert.equal(updateCheck({ home: w.home, build: buildOf(w.checkout) }), "fail:unfinished");
    noteHighestBuild(w.home, 150);
    assert.equal(updateCheck({ home: w.home, build: buildOf(w.checkout) }), "fail:older");
  }));

  it("a finish's own failure stops counting once the build is finished, by upkeep's next try, the window or a Repair", () => withWorld((w) => {
    const build = buildOf(w.checkout);
    const t = Date.UTC(2026, 11, 5, 15, 0);
    const empty = { version: 1, finish: null, outcome: null, looked: null };
    // Upkeep's finish failed three times, and the finish was held; then the window's own update finished the build.
    let record = empty;
    for (let i = 0; i < 3; i++) record = afterFinish(record, build, { code: "download" }, true, t + i * 900000);
    assert.equal(record.outcome.code, "download");
    writeUpkeep(w.home, record);
    writeSetUp(w.home, WHOLE);
    writeLastRun(w.home, "ok");
    assert.equal(updateCheck({ home: w.home, build }), "ok");
    // One failure, and the same.
    writeUpkeep(w.home, afterFinish(empty, build, { code: "install" }, true, t));
    assert.equal(updateCheck({ home: w.home, build }), "ok");
    // A finish that said updated but left set-up.json unwritten, and the same.
    writeUpkeep(w.home, afterFinish(empty, build, { outcome: "updated" }, true, t));
    assert.equal(updateCheck({ home: w.home, build }), "ok");
    // What the updater recorded for this build after the finish's failure is still reported.
    writeUpkeep(w.home, { ...record, outcome: { code: "needs-person", build: build.build, at: new Date(t + 3600000).toISOString() } });
    assert.equal(updateCheck({ home: w.home, build }), "fail:needs-person");
    // And while the finish is still to be done, the Mac is unfinished.
    writeUpkeep(w.home, record);
    writeSetUp(w.home, { ...WHOLE, build: 141, version: "1.4.1" });
    assert.equal(updateCheck({ home: w.home, build }), "fail:unfinished");
  }));

  it("keeps the highest build this Mac has run, and never lowers it", () => withWorld((w) => {
    assert.equal(readHighestBuild(w.home), null);
    noteHighestBuild(w.home, 142);
    noteHighestBuild(w.home, 7);
    assert.equal(readHighestBuild(w.home), 142);
    assert.equal(readFileSync(highestBuildFile(w.home), "utf8"), '{"version":1,"build":142}\n');
    assert.equal(highestBuildFile(w.home), join(w.home, "Library", "Application Support", "BRIMM Video", "highest-build.json"));
    writeFileSync(highestBuildFile(w.home), '{"version":1,"build":"many"}\n');
    assert.equal(readHighestBuild(w.home), null);
  }));
});

describe("the Claude app's own Claude Code", () => {
  it("is the highest version folder that holds the app's copy, digits and dots only", () => withWorld((w) => {
    const versions = join(w.home, "Library", "Application Support", "Claude", "claude-code");
    const place = (version, hex) => {
      const exe = join(versions, version, hex, "claude.app", "Contents", "MacOS", "claude");
      mkdirSync(dirname(exe), { recursive: true });
      writeFileSync(exe, "");
    };
    place("2.1.300", "0123456789ab");
    place("2.1.312", "a1b2c3d4e5f6");
    place("2.1.99", "0123456789ab");
    place("9.9.9", "notahexname");
    place("evil;rm", "0123456789ab");
    // A folder where the program should be is not the program.
    mkdirSync(join(versions, "9.9.10", "0123456789ab", "claude.app", "Contents", "MacOS", "claude"), { recursive: true });
    assert.equal(claudeAppVersion(w.home), "2.1.312");
    assert.equal(claudeAppVersion(join(w.dir, "nobody")), null);
  }));
});

describe("runHealth", () => {
  it("gives a status that passes statusFault, every check ok, with the build, both Claude Codes and the hour", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const now = Date.UTC(2026, 11, 5, 14, 3);
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), now, tools: w.tools, deps: w.deps });
    assert.equal(statusFault(status), "");
    assert.deepEqual({ ...status, checks: undefined }, { schema: 1, machine: "Studio Test", written: "2026-12-05T14", macos: "27.0.1", app: { version: "1.4.2", build: 142, commit: "0123456" }, setUp: 142, updates: "proven", claudeCode: "2.1.296", claudeApp: "2.1.312", checks: undefined });
    assert.deepEqual(Object.entries(status.checks), [...CHECKS.map((c) => [c, "ok"]), ["design", "ok"], ["kit", "skipped:unknown"], ["seat", "fail:other"]]);
  }));

  it("gives design ok and kit skipped:unknown, after the thirteen, on a Mac with a good design file and no HyperFrames caches", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    assert.equal(existsSync(w.design), true);
    assert.equal(existsSync(join(w.home, "Library", "Application Support", "HyperFrames")), false);
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: w.deps });
    assert.equal(status.checks.design, "ok");
    assert.equal(status.checks.kit, "skipped:unknown");
    assert.deepEqual(Object.keys(status.checks), [...CHECKS, ...ADVISORY]);
    assert.equal(statusFault(status), "");
    assert.deepEqual(designChecks({ home: w.home, settings: w.settings }), { design: "ok", kit: "skipped:unknown" });
  }));

  it("gives the design file unread when it cannot be reached and bad when it fails Studio's check, though a last good copy stands in, and then compares no kit", () => withWorldAsync(async (w) => {
    cpSync(join(KIT_TREES, "behind"), w.home, { recursive: true });
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: w.deps });
    const advisory = (status) => [status.checks.design, status.checks.kit];
    assert.deepEqual(advisory(await run()), ["ok", "fail:behind"]);
    // This Mac keeps a last good copy, as a chat or a new project does; the status still tells of the file itself.
    assert.equal(currentDesign({ settings: w.settings, home: w.home }).source, "file");
    assert.equal(existsSync(join(designFolder(w.home), "DESIGN.md")), true);
    rmSync(w.design);
    const unread = await run();
    assert.deepEqual(advisory(unread), ["fail:unread", "skipped:unknown"]);
    assert.equal(statusFault(unread), "");
    writeFileSync(w.design, NO_ACCENT);
    const bad = await run();
    assert.deepEqual(advisory(bad), ["fail:bad", "skipped:unknown"]);
    assert.equal(statusFault(bad), "");
    // A file half synced: its front matter does not close.
    writeFileSync(w.design, readFileSync(DESIGN_FIXTURE, "utf8").split("\n").slice(0, 20).join("\n"));
    assert.deepEqual(advisory(await run()), ["fail:bad", "skipped:unknown"]);
    // A folder where the file should be cannot be read as one.
    rmSync(w.design);
    mkdirSync(w.design);
    assert.deepEqual(advisory(await run()), ["fail:unread", "skipped:unknown"]);
  }));

  it("gives the kit fail:behind when HyperFrames' caches hold an older design file, ok when in step, and skipped:unknown when none is known", async () => {
    for (const [tree, kit] of [["behind", "fail:behind"], ["in-step", "ok"], ["context-stale-media-current", "ok"], ["none", "skipped:unknown"]]) {
      await withWorldAsync(async (w) => {
        cpSync(join(KIT_TREES, tree), w.home, { recursive: true });
        const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: w.deps });
        assert.deepEqual([status.checks.design, status.checks.kit], ["ok", kit], tree);
        assert.equal(statusFault(status), "", tree);
      });
    }
  });

  it("reads HyperFrames' caches in Studio's own home, as the chat's line does, and not in the real home of a by-hand check", () => withWorldAsync(async (w) => {
    const real = join(w.dir, "the real home");
    mkdirSync(real, { recursive: true });
    cpSync(join(KIT_TREES, "behind"), real, { recursive: true });
    const deps = { ...w.deps, env: { BRIMM_VIDEO_HOME: w.home, HOME: real } };
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps });
    assert.equal((await run()).checks.kit, "skipped:unknown");
    cpSync(join(KIT_TREES, "behind"), w.home, { recursive: true });
    assert.equal((await run()).checks.kit, "fail:behind");
  }));

  it("reads the design file through a node:fs that only reads: each way to write, make, cut short or add to a file is refused", () => withWorldAsync(async (w) => {
    const probe = join(w.home, "probe.txt");
    const tried = [];
    const design = (given) => {
      const { fs } = given;
      const writes = {
        writeFileSync: () => fs.writeFileSync(probe, "x"),
        appendFileSync: () => fs.appendFileSync(probe, "x"),
        mkdirSync: () => fs.mkdirSync(join(w.home, "probe folder")),
        copyFileSync: () => fs.copyFileSync(w.design, probe),
        linkSync: () => fs.linkSync(w.design, probe),
        mkdtempSync: () => fs.mkdtempSync(join(w.home, "probe-")),
        "openSync w": () => fs.openSync(probe, "w"),
        "openSync a": () => fs.openSync(probe, "a"),
        "openSync r+": () => fs.openSync(w.design, "r+"),
        "openSync O_CREAT": () => fs.openSync(probe, fs.constants.O_RDONLY | fs.constants.O_CREAT),
        "openSync O_RDWR": () => fs.openSync(w.design, fs.constants.O_RDWR),
        "readFileSync a+": () => fs.readFileSync(probe, { flag: "a+" })
      };
      for (const [name, write] of Object.entries(writes)) {
        try {
          write();
          tried.push(`${name} went through`);
        } catch {
          // Refused, as it should be.
        }
      }
      return currentDesign(given);
    };
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: { ...w.deps, design } });
    assert.deepEqual(tried, []);
    assert.equal(existsSync(probe), false);
    assert.equal(existsSync(join(w.home, "probe folder")), false);
    assert.deepEqual(readdirSync(w.home).filter((name) => name.startsWith("probe")), []);
    assert.equal(status.checks.design, "ok");
  }));

  it("is never stopped by the advisory checks: a read of the design file that throws gives fail:unread and skipped:unknown", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const thrown = () => { throw new Error("Studio's built-in copy of DESIGN-2026.md fails its own check"); };
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: { ...w.deps, design: thrown } });
    assert.deepEqual(Object.entries(status.checks), [...CHECKS.map((c) => [c, "ok"]), ["design", "fail:unread"], ["kit", "skipped:unknown"], ["seat", "fail:other"]]);
    assert.equal(statusFault(status), "");
  }));

  it("the update check fails with what upkeep recorded for this build", async () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const build = buildOf(w.checkout);
    const at = "2026-12-05T14:03:00.000Z";
    const empty = { version: 1, finish: null, outcome: null, looked: null };
    const run = () => runHealth({ home: w.home, app: w.app, build, tools: w.tools, deps: w.deps });
    for (const code of ["needs-person", "timeout", "not-installed"]) {
      writeUpkeep(w.home, { ...empty, outcome: { code, build: build.build, at } });
      const status = await run();
      assert.equal(status.checks.update, `fail:${code}`);
      assert.equal(statusFault(status), "");
    }
    writeUpkeep(w.home, { ...empty, outcome: { code: "ok", build: build.build, at } });
    assert.equal((await run()).checks.update, "ok");
    writeUpkeep(w.home, { ...empty, outcome: { code: "timeout", build: build.build - 1, at } });
    assert.equal((await run()).checks.update, "ok");
    // The last run comes first.
    writeLastRun(w.home, "install");
    writeUpkeep(w.home, { ...empty, outcome: { code: "timeout", build: build.build, at } });
    assert.equal((await run()).checks.update, "fail:install");
  }));

  it("a made-up Mac whose upkeep agent is right has upkeep ok, and one without it has fail:missing", async () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const asked = [];
    const deps = { ...w.deps, run: (cmd, args, opts) => (asked.push({ cmd, args, opts }), w.deps.run(cmd, args, opts)) };
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps });
    const file = upkeepAgentFile(w.realHome);
    assert.equal((await run()).checks.upkeep, "ok");
    const plutil = asked.find((one) => one.cmd === PROGRAMS.plutil && one.args.at(-1) === file);
    assert.deepEqual(plutil?.args, ["-convert", "json", "-o", "-", "--", file]);
    assert.equal(plutil.opts.timeout, 10000);
    const launchctl = asked.find((one) => one.cmd === PROGRAMS.launchctl && one.args[1] === "gui/501/com.thebrimm.upkeep");
    assert.deepEqual(launchctl?.args, ["print", "gui/501/com.thebrimm.upkeep"]);
    assert.equal(launchctl.opts.timeout, 10000);

    // The upkeep agent's file holds another copy's program: program. The job is not loaded: not-loaded. The file is gone: missing.
    const right = w.says.upkeepPlist;
    const agent = JSON.parse(right.stdout);
    agent.ProgramArguments = [join(w.dir, "Old", "BRIMM Video Studio.app", "Contents", "MacOS", "BRIMM Video Studio"), "--upkeep"];
    w.says.upkeepPlist = { status: 0, stdout: JSON.stringify(agent), stderr: "" };
    assert.equal((await run()).checks.upkeep, "fail:program");
    w.says.upkeepPlist = { status: 1, stdout: "", stderr: "Property List error" };
    assert.equal((await run()).checks.upkeep, "fail:program");
    w.says.upkeepPlist = right;
    const launchd = w.deps.run;
    const unloaded = { ...w.deps, run: (cmd, args, opts) => (cmd === PROGRAMS.launchctl && args[1].endsWith("/com.thebrimm.upkeep") ? { status: 113, stdout: "", stderr: "Could not find service" } : launchd(cmd, args, opts)) };
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: unloaded });
    assert.equal(status.checks.upkeep, "fail:not-loaded");
    assert.equal(status.checks.job, "ok");
    rmSync(file);
    assert.equal((await run()).checks.upkeep, "fail:missing");
  }));

  it("gives folder missing when Claude Code is here and new enough but her folder is not, signed in or signed out", () => withWorldAsync(async (w) => {
    writeSetUp(w.home, WHOLE);
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: w.deps });
    const signedIn = await run();
    assert.equal(signedIn.checks.claude, "ok");
    assert.equal(signedIn.checks.folder, "fail:missing");
    assert.equal(statusFault(signedIn), "");
    w.says.claude["auth status --json"] = { status: 1, stdout: JSON.stringify({ loggedIn: false }), stderr: "" };
    const signedOut = await run();
    assert.equal(signedOut.checks.claude, "fail:signed-out");
    assert.equal(signedOut.checks.folder, "fail:missing");
  }));

  it("keeps folder skipped when Claude Code is missing or too old, as the installer then leaves her folder unwritten", () => withWorldAsync(async (w) => {
    writeSetUp(w.home, WHOLE);
    const run = () => runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), tools: w.tools, deps: w.deps });
    w.says.claude["--version"] = { status: 0, stdout: "2.0.0 (Claude Code)\n", stderr: "" };
    const old = await run();
    assert.equal(old.checks.claude, "fail:old");
    assert.equal(old.checks.folder, "skipped:no-folder");
    rmSync(join(w.home, ".local", "bin", "claude"));
    const missing = await run();
    assert.equal(missing.checks.claude, "fail:missing");
    assert.equal(missing.checks.folder, "skipped:no-folder");
  }));

  it("passes the guard and the pipeline this copy's own checkout, node and tools", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    let guarded;
    let piped;
    const deps = { ...w.deps, guard: async (g) => ((guarded = g), "ok"), pipeline: async (p) => ((piped = p), "skipped:busy") };
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps });
    assert.deepEqual(guarded, { checkout: w.checkout, node: join(w.tools, "node") });
    assert.deepEqual(piped, { home: w.home, tools: w.tools });
    assert.equal(status.checks.pipeline, "skipped:busy");
  }));

  it("takes the real path of an app given through a link, as the installer wrote her folder", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const link = join(w.dir, "linked.app");
    symlinkSync(w.app, link);
    let guarded;
    const status = await runHealth({ home: w.home, app: link, build: buildOf(w.checkout), deps: { ...w.deps, guard: async (g) => ((guarded = g), "ok") } });
    assert.equal(status.checks.folder, "ok");
    assert.equal(status.checks.job, "ok");
    assert.deepEqual(guarded, { checkout: w.checkout, node: join(w.tools, "node") });
  }));

  it("takes the real path of tools given through a link, and gives them to the guard and the pipeline", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const link = join(w.dir, "linked-tools");
    symlinkSync(w.tools, link);
    let guarded;
    let piped;
    const deps = { ...w.deps, guard: async (g) => ((guarded = g), "ok"), pipeline: async (p) => ((piped = p), "ok") };
    await runHealth({ home: w.home, app: w.app, tools: link, build: buildOf(w.checkout), deps });
    assert.deepEqual(guarded, { checkout: w.checkout, node: join(w.tools, "node") });
    assert.deepEqual(piped, { home: w.home, tools: w.tools });
  }));

  it("gives a guard or a pipeline that throws its could-not-run, and still a whole status", () => withWorldAsync(async (w) => {
    const thrown = async () => { throw new TypeError("a fault in the code"); };
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps: { ...w.deps, guard: thrown, pipeline: thrown } });
    assert.equal(status.checks.guard, "fail:could-not-run");
    assert.equal(status.checks.pipeline, "fail:could-not-run");
    assert.equal(statusFault(status), "");
  }));

  it("takes copy as checked when the engine has just checked it, and runs no codesign", () => withWorldAsync(async (w) => {
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), copyChecked: true, deps: { ...w.deps, copyFault: () => { throw new Error("codesign ran"); } } });
    assert.equal(status.checks.copy, "ok");
    const fresh = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps: { ...w.deps, copyFault: () => "the signature does not verify" } });
    assert.equal(fresh.checks.copy, "fail:damaged");
  }));

  it("writes nothing", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    const before = snapshot(w.home);
    await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps: w.deps });
    assert.deepEqual(snapshot(w.home), before);
  }));

  // A chat or a new project keeps this Mac's last good copy of the design file when the file passes (design-store.js); Studio Check
  // reads the file and the kit's caches and keeps nothing, and HyperFrames' folder is only ever read.
  it("writes nothing with a good design file and a kit behind: no last good copy, no record of what was told, the caches as they were", () => withWorldAsync(async (w) => {
    writeStudio(w.home, { checkout: w.checkout, node: w.node });
    writeSetUp(w.home, WHOLE);
    cpSync(join(KIT_TREES, "behind"), w.home, { recursive: true });
    const before = snapshot(w.home);
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps: w.deps });
    assert.equal(status.checks.kit, "fail:behind");
    assert.deepEqual(snapshot(w.home), before);
    assert.equal(existsSync(designFolder(w.home)), false);
  }));

  it("keeps a macOS version that is not digits and dots out", () => withWorldAsync(async (w) => {
    const status = await runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps: { ...w.deps, macos: () => "27.0.1 (Build 25A)", claudeApp: () => "2.1.312; rm" } });
    assert.equal(status.macos, null);
    assert.equal(status.claudeApp, null);
    assert.equal(statusFault(status), "");
  }));

  it("throws when this Mac's settings cannot be read", () => withWorldAsync(async (w) => {
    rmSync(join(w.home, "Library", "Application Support", "BRIMM Video", "settings.json"));
    await assert.rejects(runHealth({ home: w.home, app: w.app, build: buildOf(w.checkout), deps: w.deps }), { message: "This Mac's BRIMM Video settings cannot be read." });
  }));
});

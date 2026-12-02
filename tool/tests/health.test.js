// Studio Check's own checks of this Mac (health.js): the copy, its notarization and place, the import's job, Claude Code, the
// import's access, BRIMM Video's folder and the free disk. Every program is a stand-in (health-world.js), so this runs on Linux too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { noteState, readAccess, writeAccess } from "../access.js";
import { AGENT_LABEL } from "../busy.js";
import { FREE_FLOOR, PROGRAMS, accessCheck, appPaths, claudeCheck, copyCheck, diskCheck, jobCheck, notarizedCheck, placeCheck, rootCheck } from "../health.js";
import { episodesFolder } from "../settings.js";
import { healthWorld } from "./health-world.js";

/** Runs `fn` with a new made-up Mac, and takes the Mac away afterwards whatever happens. */
const withWorld = (fn, opts) => {
  const w = healthWorld(opts);
  try {
    return fn(w);
  } finally {
    w.done();
  }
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
    w.says.spctl = { status: null, stdout: "", stderr: "", error: new Error("spawnSync /usr/sbin/spctl ETIMEDOUT") };
    assert.equal(notarizedCheck({ app: w.app, deps }), "fail:rejected");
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
    assert.equal(jobCheck({ app: w.app, home: w.home, realHome: w.realHome, settings: w.settings, deps: w.deps }), "ok");
    assert.equal(rootCheck({ settings: w.settings }), "ok");
    assert.equal(diskCheck({ home: w.home, deps: w.deps }), "ok");
    assert.equal(w.node, appPaths(w.app).node);
    assert.equal(w.tools, appPaths(w.app).tools);
    assert.equal(w.checkout, appPaths(w.app).checkout);
  }));
});

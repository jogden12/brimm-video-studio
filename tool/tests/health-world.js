// A made-up installed Mac for Studio Check's tests (health.js): an app's copy in the home's Applications folder, the Mac's settings,
// BRIMM Video with its Episodes, the import's launch agent as a file, a Claude Code that may be run, and stand-ins for every program
// and slow check, each answering from `says`. No test reaches this computer's own home, programs, keychain or launchd.
// Not a test: node --test runs only *.test.js.
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { appCopy, xml } from "./app-copy.js";
import { noteState } from "../access.js";
import { AGENT_LABEL } from "../busy.js";
import { PROGRAMS, appPaths } from "../health.js";
import { upkeepAgentFile, upkeepExpected } from "../health-upkeep.js";
import { episodesFolder, readSettings, writeSettings } from "../settings.js";
import { putDesign } from "./designs.js";

/** A made-up installed Mac, built on appCopy, so its build is WHOLE's (build 142, short 0123456).
    - `home` is the Studio's home and the real one (`realHome`) as well; `app` is in its Applications folder.
    - `settings` are what the tool reads from the settings it wrote: machine "Studio Test", BRIMM Video at `root`, a drop folder of
      its own in the work folder, and this copy's checkout.
    - `design` is the design file, DESIGN-2026.md as the fixture holds it, where the settings find it: beside BRIMM Video in The BRIMM
      DB, as each Mac's Dropbox holds it. The home has no HyperFrames folder, so no kit's copy of it is known.
    - `says` holds each stand-in's answer, as spawnSync gives one ({ status, stdout, stderr }, or one with `error`), keyed by
      program: spctl, plutil, launchctl, and claude by its arguments ("--version", "auth status --json"). plutil answers by the file
      it is given: `plutil` for the import's agent, `upkeepPlist` for the upkeep agent. A test changes them.
    - `deps` are the checks' stand-ins: `run` answers from `says` by the program it is given; the others give a healthy Mac.
    With `clients`, a client's name is about: an episode folder and a video in the drop folder name her, the import's note has a
    refused look at a folder named for her, and every stand-in's output names her and the home's path, so a test sees any leak. */
export function healthWorld({ clients = false } = {}) {
  const copy = appCopy({ under: join("home", "Applications") });
  const { dir, app, tools, checkout } = copy;
  const home = join(dir, "home");
  const realHome = home;
  const root = join(home, "Library", "CloudStorage", "Dropbox", "The BRIMM DB", "BRIMM Video");
  const dropPath = join(home, "BRIMM Video Work", "Drop");
  mkdirSync(episodesFolder(root), { recursive: true });
  mkdirSync(dropPath, { recursive: true });
  const design = putDesign(root);
  writeSettings(home, { machine: "Studio Test", root, dropPath, exportsPath: join(home, "Exports"), checkout });
  const { settings } = readSettings(home);
  const { exe, node } = appPaths(app);

  // Claude Code, where claudeAt finds it: a file that may be run. What it says comes from `says`, through `run`.
  const claude = join(home, ".local", "bin", "claude");
  mkdirSync(dirname(claude), { recursive: true });
  writeFileSync(claude, "#!/bin/sh\nexit 0\n");
  chmodSync(claude, 0o755);

  // The import's launch agent, as a file; plutil's stand-in gives it as JSON.
  const job = { Label: AGENT_LABEL, ProgramArguments: [exe, "--agent"], WatchPaths: [dropPath], RunAtLoad: true };
  const agents = join(realHome, "Library", "LaunchAgents");
  mkdirSync(agents, { recursive: true });
  writeFileSync(join(agents, `${AGENT_LABEL}.plist`), [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">`,
    `<plist version="1.0">`,
    `<dict>`,
    `  <key>Label</key><string>${xml(AGENT_LABEL)}</string>`,
    `  <key>ProgramArguments</key><array><string>${xml(exe)}</string><string>--agent</string></array>`,
    `  <key>WatchPaths</key><array><string>${xml(dropPath)}</string></array>`,
    `  <key>RunAtLoad</key><true/>`,
    `</dict>`,
    `</plist>`,
    ""
  ].join("\n"));

  // The upkeep agent, as an empty file that is there; plutil's stand-in gives it as install.sh writes it for this copy.
  const upkeep = {
    ...upkeepExpected(app),
    AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"],
    EnvironmentVariables: { PATH: `${tools}:/usr/bin:/bin` },
    StandardOutPath: join(realHome, "Library", "Logs", "brimm-video-upkeep.log"),
    StandardErrorPath: join(realHome, "Library", "Logs", "brimm-video-upkeep.log")
  };
  writeFileSync(upkeepAgentFile(realHome), "");

  // Her name and the home's path, in every stand-in's output when `clients` is given.
  const leak = clients ? `Jane Roe ${home}\n` : "";
  if (clients) {
    mkdirSync(join(episodesFolder(root), "2026-11-01 Jane Roe pricing (Studio Test)"), { recursive: true });
    writeFileSync(join(dropPath, "Jane Roe intake.mov"), "video");
    noteState("drop", join(dropPath, "Jane Roe"), Object.assign(new Error(), { code: "EPERM" }), { home });
  }
  const auth = { loggedIn: true, authMethod: "claude.ai", email: "jane.roe@example.invalid", subscriptionType: "max", ...(clients ? { name: "Jane Roe", home } : {}) };
  const says = {
    spctl: { status: 0, stdout: leak, stderr: `${app}: accepted\nsource=Notarized Developer ID\n${leak}` },
    plutil: { status: 0, stdout: JSON.stringify(clients ? { ...job, Comment: leak } : job), stderr: leak },
    upkeepPlist: { status: 0, stdout: JSON.stringify(clients ? { ...upkeep, Comment: leak } : upkeep), stderr: leak },
    launchctl: { status: 0, stdout: `${AGENT_LABEL} = {\n\tstate = running\n}\n${leak}`, stderr: leak },
    claude: {
      "--version": { status: 0, stdout: `2.1.296 (Claude Code)\n${leak}`, stderr: leak },
      "auth status --json": { status: 0, stdout: JSON.stringify(auth), stderr: leak }
    }
  };

  /** What spawnSync gives for a program that is not there. */
  const notThere = (cmd) => ({ status: null, stdout: "", stderr: "", error: Object.assign(new Error(`spawnSync ${cmd} ENOENT`), { code: "ENOENT" }) });
  const run = (cmd, args = []) => {
    const answer =
      cmd === PROGRAMS.spctl ? says.spctl
      : cmd === PROGRAMS.plutil ? (args.at(-1) === upkeepAgentFile(realHome) ? says.upkeepPlist : says.plutil)
      : cmd === PROGRAMS.launchctl ? says.launchctl
      : basename(cmd) === "claude" ? says.claude[args.join(" ")]
      : undefined;
    return answer ? { ...answer } : notThere(cmd);
  };

  const deps = {
    run,
    copyFault: () => "",
    guard: async () => "ok",
    pipeline: async () => "ok",
    free: () => 50_000_000_000,
    macos: () => "27.0.1",
    claudeApp: () => "2.1.312",
    uid: 501,
    env: {},
    loosened: { env: {}, managedDir: join(dir, "managed"), managedPrefs: join(dir, "prefs"), plutil: () => ({ status: 1, stdout: "" }), user: "studio-test" }
  };

  return { dir, home, realHome, root, design, app, tools, checkout, node, settings, deps, says, done: copy.done };
}

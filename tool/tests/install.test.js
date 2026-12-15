// The installer, asked only what it would do. Every test here runs it with --print, which changes nothing: no test installs,
// loads or removes anything, and the installer is never run without it. It is given a home folder made for the test, and
// stand-ins for launchctl, brew, curl and npm come first on its PATH, so a test can see that none of them was run.
// The tests need a Mac, which has zsh and plutil. Anywhere else they skip themselves and say why.
// The few lines that take a launch agent away are also run alone, in zsh, never the installer whole: in a folder made for
// the test, with a stand-in for launchctl first on the PATH, so the Mac's own launchd is never asked anything.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PIN, childEnv, cliPath, toolchainDir } from "../hyperframes.js";
import { STUDIO_LOCK } from "./toolchain-world.js";
import { HELPERS } from "../helpers.js";
import { writeAccess } from "../access.js";
import { hasFilters, hasHwaccel } from "../workcopy.js";
import { DEV_REFUSAL, settingsFile, writeSettings } from "../settings.js";
import { DAMAGED, HDR_LISTS, TOOLS_PROGRAMS, WHOLE, appCopy, xml } from "./app-copy.js";

const INSTALL = fileURLToPath(new URL("../install.sh", import.meta.url));
const HERE = dirname(INSTALL);
const notAMac = process.platform !== "darwin" ? "the installer is for a Mac, and so is plutil, which reads what it would write" : false;
/** For a test that runs a few of the installer's lines alone: they need zsh, as the installer does, and nothing of a Mac. */
const noZsh = existsSync("/bin/zsh") ? false : "the installer is a zsh script, and there is no /bin/zsh here to run its lines with";
const PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin";
const MODEL = "Library/Application Support/BRIMM Transcribe/ggml-large-v3-turbo.bin";
/** The pin of the transcriber's model, which the installer and the engine both read. */
const PINNED = JSON.parse(readFileSync(join(HERE, "whisper-model.pin.json"), "utf8"));
/** The installer's text, for the tests that read it or run some of its lines alone. */
const text = readFileSync(INSTALL, "utf8");
/** Each of these, as install.sh has it: a line that gives a name its value, or a function, whole. */
const valueOf = (name) => {
  const found = new RegExp(`\\n(${name}="[^"\\n]*")\\n`).exec(text);
  assert.ok(found, `${name}=, in install.sh`);
  return found[1];
};
const functionOf = (name) => {
  const at = text.indexOf(`\n${name}() {`);
  assert.ok(at >= 0, `${name}(), in install.sh`);
  const end = text.indexOf("\n", at + 1);
  return text.slice(at + 1, text.slice(at + 1, end).endsWith("}") ? end + 1 : text.indexOf("\n}\n", at) + 3);
};
/** What Claude Code prints for `claude auth status --json` when it is signed in: its email is never to be shown. */
const SIGNED_IN = '{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max","email":"sallie@example.com","orgName":"The BRIMM"}';
/** Stand-ins for the programs that say what the Mac has: Xcode's command line tools there or not, and the Mac's macOS. */
const XCODE_HERE = '[ "$1" = "-p" ] && echo /Library/Developer/CommandLineTools\n';
const XCODE_MISSING = 'echo "xcode-select: error: unable to get active developer directory" >&2\nexit 2\n';
const MACOS = (version) => `[ "$1" = "-productVersion" ] && echo ${version}\n`;
/** A PATH for a launch agent of folders on no Mac, so that this Mac's own Claude Code is not found. */
const NOWHERE_ELSE = "/nowhere/bin:/nowhere/else/bin";
/** The two lines for one of the two Macs (--machine) about the Chrome the HyperFrames command line renders with and its doctor check,
    said right after the lines about the command line itself. `kept` is the folder the command line keeps that Chrome in: its own
    copy, in the home folder's cache (the pinned package's CACHE_DIR, which the H0 render test also found by hand). */
const CHROME = (kept) => `  Its Chrome:  found, or fetched from storage.googleapis.com when it is not there, by the command line's own browser ensure, once the command line is in place: the Chrome Headless Shell it renders with, its own copy, kept in ${kept} (a Chrome you use is left alone). If it cannot be had, the setup stops there, before this Mac's drop folder, its settings and its launch agent are touched`;
const DOCTOR = "  Its doctor check:  the command line's own doctor, run last, right after its Chrome. Its words are shown for Jason to read on each Mac, the installer reads none of them, and it does not stop the setup. It may say that a newer version of the command line is out: that is expected, since the pin moves only by a pull request. Nothing it suggests is installed here";

/** Ask the installer what it would do. Gives back how it ended, what it printed, each launch agent it showed, as plutil reads
    it, and what was changed: `left` is what is in the home folder afterwards, and `ran` the programs it ran that change
    something. A plist that plutil cannot read fails the test there and then. */
const ask = (...args) => askOn({}, ...args);

/** The same, of a Mac that has launch agents already: `installed` holds the text of each one's file, by its label. `kept` is
    what those files hold afterwards. `programs` names stand-ins to put in the home folder first, each by its path from
    there, such as ".local/bin/claude": a file that can be run and does nothing. `files` names plain files to put there, such
    as the transcriber's model, each by its path from there, or as [path, text] when it must hold something. `agentPath` is
    the PATH the installer is told to give a launch agent, in place of its own, or a function of the home folder made for the
    test that gives it: folders on no Mac, or in that home folder, for a test that looks for Claude Code itself.
    Every run is given a stand-in for Claude Code, named in BRIMM_CLAUDE, which the installer takes before any folder it looks
    in, so that no test finds or runs the Claude Code of the Mac it runs on. For one of the two Macs (--machine) the installer
    asks it whether it is signed in, and its version: `claude` is what the stand-in prints for `auth status --json`, by
    default signed in, with an email the installer must never print, and `claudeVersion` what it prints for --version.
    With `claude: null` there is no stand-in, and `agentPath` must be given too, so that the installer looks only in folders
    on no Mac and in the home folder made for the test. `ffmpegSays` puts a
    stand-in for ffmpeg first on its PATH too, so that no test runs this Mac's own: { hwaccels, filters, version } are what it prints for
    -hwaccels, -filters and -version, and any other call it is given is written into `ran`, which a --print never makes; the calls it
    is given are kept, as what `asked` says of them, one to a line. `onPath` names more stand-ins to put first on
    its PATH, each with the shell text it runs, such as "xcode-select" or "sw_vers". With
    `bare`, the Mac has no Homebrew: there is no stand-in brew, and the installer looks for programs on PATH alone, which
    holds the stand-ins and /usr/bin and /bin. `install` is the installer to ask, this checkout's unless a test gives a copy's.
    Every run is given a temp folder of its own (TMPDIR), empty unless `temp` names files to put there, each as [name, text]: an
    import of a folder that is not for episodes keeps its lock in the temp folder, where busy.js looks, and no test reads this
    computer's real one. */
function askOn(installed, ...args) {
  return askWith({ installed }, ...args);
}
function askWith({ installed = {}, programs = [], files = [], temp = [], launchd, agentPath = "", claude = SIGNED_IN, claudeVersion = "2.1.296 (Claude Code)", versionExit = 0, onPath = {}, ffmpegSays, settings, bare = false, install = INSTALL }, ...args) {
  // The one rule of this file: nothing is run without --print.
  assert.ok(args.includes("--print"), "the installer is only ever asked what it would do");
  // And no test reaches this Mac's own Claude Code: a run with no stand-in for it looks only where no Mac has one.
  assert.ok(claude !== null || agentPath, "with claude: null, give agentPath too");
  const dir = mkdtempSync(join(tmpdir(), "brimm-install-"));
  try {
    const home = join(dir, "home");
    const bin = join(dir, "bin");
    const tmp = join(dir, "tmp");
    mkdirSync(home);
    mkdirSync(bin);
    mkdirSync(tmp);
    for (const [name, text] of temp) writeFileSync(join(tmp, name), text);
    // An argument may be a function of the home folder made for the test, which has no name until now: a folder in it.
    args = args.map((arg) => (typeof arg === "function" ? arg(home) : arg));
    const fileOf = (label) => join(home, "Library", "LaunchAgents", `${label}.plist`);
    for (const [label, text] of Object.entries(installed)) {
      mkdirSync(dirname(fileOf(label)), { recursive: true });
      writeFileSync(fileOf(label), text);
    }
    for (const program of programs) {
      mkdirSync(dirname(join(home, program)), { recursive: true });
      writeFileSync(join(home, program), "#!/bin/sh\nexit 0\n");
      chmodSync(join(home, program), 0o755);
    }
    for (const file of files) {
      const [path, text] = Array.isArray(file) ? file : [file, "made for the test"];
      mkdirSync(dirname(join(home, path)), { recursive: true });
      writeFileSync(join(home, path), text);
    }
    // npm too: it installs the HyperFrames command line, which only a real run does, so a --print that ran it would show in `ran`.
    for (const name of ["launchctl", ...(bare ? [] : ["brew"]), "curl", "npm"]) {
      writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${join(dir, "ran")}"\n`);
      chmodSync(join(bin, name), 0o755);
    }
    // launchctl answers `print` as launchd does, from the text a test gives (or with 113, as for a job that is not loaded), and writes
    // down what it was asked in `launchd-asked`, not in `ran`: asking is not a change. Any other call is written into `ran`.
    if (launchd !== undefined) writeFileSync(join(dir, "launchd-says"), launchd);
    writeFileSync(join(bin, "launchctl"), `#!/bin/sh\ncase "$1" in\n  print)\n    echo "$*" >> "${join(dir, "launchd-asked")}"\n    [ -f "${join(dir, "launchd-says")}" ] || exit 113\n    cat "${join(dir, "launchd-says")}"\n    exit 0 ;;\nesac\necho "launchctl $*" >> "${join(dir, "ran")}"\n`);
    // The stand-in for Claude Code answers what --print asks, signed out as the real one is, with exit 1, and writes any
    // other call into `ran`, so that a --print that updated it or signed it in would show. So does xcode-select's, for any
    // call but -p.
    const ran = join(dir, "ran");
    const signedOut = claude !== null && claude.includes('"loggedIn":false');
    // The stand-in for ffmpeg keeps each call it is given, prints the lists --print asks it for, which change nothing, and writes any
    // other call into `ran`.
    const ffmpegStand = ffmpegSays ? { ffmpeg: `echo "$*" >> "${join(dir, "ffmpeg-asked")}"\ncase "$*" in\n  *-hwaccels*) printf '%s' '${ffmpegSays.hwaccels}' ;;\n  *-filters*) printf '%s' '${ffmpegSays.filters}' ;;\n  *-version*) echo '${ffmpegSays.version ?? "ffmpeg version 9.0.2 Copyright (c) 2000-2026 the FFmpeg developers"}' ;;\n  *) echo "ffmpeg $*" >> "${ran}" ;;\nesac\n` } : {};
    const stands = { ...onPath, ...ffmpegStand, ...(claude !== null ? { "claude-stand-in": `case "$*" in\n  "auth status --json") printf '%s' '${claude}'; exit ${signedOut ? 1 : 0} ;;\n  --version) echo '${claudeVersion}'; exit ${versionExit} ;;\n  *) echo "claude $*" >> "${ran}" ;;\nesac\n` } : {}) };
    for (const [name, script] of Object.entries(stands)) {
      const logged = name === "xcode-select" ? `[ "$1" = "-p" ] || echo "xcode-select $*" >> "${ran}"\n` : "";
      writeFileSync(join(bin, name), `#!/bin/sh\n${logged}${script}`);
      chmodSync(join(bin, name), 0o755);
    }
    // This Mac's settings, when a test gives them: --print reads them and must write nothing from them.
    if (settings) {
      mkdirSync(join(home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
      writeFileSync(join(home, "Library", "Application Support", "BRIMM Video", "settings.json"), JSON.stringify({ version: 1, ...settings }));
    }
    const env = {
      // The node that runs these tests is on the PATH of the installer, whatever PATH the tests were started with: with --machine it
      // reads this Mac's settings with node, before anything is changed. `bare` is a Mac with no Homebrew and no node.
      HOME: home, TMPDIR: tmp, PATH: bare ? `${bin}:/usr/bin:/bin` : `${bin}:${process.env.PATH}:${dirname(process.execPath)}`, ...(agentPath ? { BRIMM_AGENT_PATH: typeof agentPath === "function" ? agentPath(home) : agentPath } : {}),
      ...(stands["claude-stand-in"] ? { BRIMM_CLAUDE: join(bin, "claude-stand-in") } : {}), ...(bare ? { BRIMM_HOMEBREW_DIRS: "" } : {})
    };
    const r = spawnSync("/bin/zsh", [install, ...args], { encoding: "utf8", input: "", env });
    const agents = (r.stdout.match(/<\?xml[\s\S]*?<\/plist>\n/g) || []).map((text, i) => {
      const file = join(dir, `agent-${i}.plist`);
      writeFileSync(file, text);
      const lint = spawnSync("/usr/bin/plutil", ["-lint", file], { encoding: "utf8" });
      assert.equal(lint.status, 0, lint.stdout + lint.stderr);
      return { text, ...JSON.parse(spawnSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", file], { encoding: "utf8" }).stdout) };
    });
    const kept = Object.fromEntries(Object.keys(installed).map((label) => [label, readFileSync(fileOf(label), "utf8")]));
    return { status: r.status, out: r.stdout, err: r.stderr, agents, home, left: readdirSync(home, { recursive: true }).sort(), kept, ran: existsSync(join(dir, "ran")) ? readFileSync(join(dir, "ran"), "utf8") : "", asked: existsSync(join(dir, "ffmpeg-asked")) ? readFileSync(join(dir, "ffmpeg-asked"), "utf8") : "", launchdAsked: existsSync(join(dir, "launchd-asked")) ? readFileSync(join(dir, "launchd-asked"), "utf8") : "" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** What a launch agent holds, without its own text. */
const held = ({ text, ...agent }) => agent;
/** The launch agent the Mac is given: it runs unedited.js with node, once for all the folders, whenever one of them changes and
    when it is loaded, and writes what the tool says into its own log. `option` is what unedited.js is told before the
    folders, such as --rules-only. */
const agent = (r, folders, option = []) => ({
  Label: "com.thebrimm.unedited",
  ProgramArguments: [r.agents[0].ProgramArguments[0], join(HERE, "unedited.js"), ...option, ...folders.flatMap((folder) => ["--watch", folder])],
  WatchPaths: folders,
  RunAtLoad: true,
  EnvironmentVariables: { PATH },
  StandardOutPath: join(r.home, "Library/Logs/brimm-video.log"),
  StandardErrorPath: join(r.home, "Library/Logs/brimm-video.log")
});
const changedNothing = (r) => {
  assert.deepEqual([r.left, r.ran], [[], ""]);
  assert.match(r.out, /\nNothing was changed\.\n$/);
};
/** What the installer said, without the two paths that are this Mac's own: the folder the tool is in, and the home folder made
    for the test. The tool may be checked out in a folder of any name, such as one named for a branch, and a word that must
    not be said is not to be found in that name. */
const said = (r) => r.out.replaceAll(HERE, "<the tool's folder>").replaceAll(r.home, "<home>");

/** The transcript tool's launch agent as its own installer writes it, watching these folders. This installer only reads it. */
const transcriptAgent = (folders) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.thebrimm.transcribe</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/node</string>
    <string>/Users/someone/Claude Code/BRIMM operations/transcribe/transcribe.js</string>
${folders.map((folder) => `    <string>--watch</string>\n    <string>${xml(folder)}</string>`).join("\n")}
  </array>
  <key>WatchPaths</key>
  <array>
${folders.map((folder) => `    <string>${xml(folder)}</string>`).join("\n")}
  </array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`;

/** The folders the transcript tool's launch agent watches in the tests that give this Mac one, and what is then in the home
    folder made for the test: that agent's file and nothing more. */
const WATCHED = ["/Volumes/Work/Main", "/Volumes/Work/Main/Zoom Video Transfer", "/Volumes/Work/R&D <raw> \"takes\""];
const LEFT = ["Library", "Library/LaunchAgents", "Library/LaunchAgents/com.thebrimm.transcribe.plist"];

describe("the installer, asked what it would do", { skip: notAMac }, () => {
  it("shows one launch agent, com.thebrimm.unedited: unedited.js on every folder named, whenever one of them changes, with a log of its own", () => {
    const r = ask("--print", "/Volumes/Work/Unedited video", "/Volumes/Work/More of it");
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.agents.map(held), [agent(r, ["/Volumes/Work/Unedited video", "/Volumes/Work/More of it"])]);
    assert.match(r.agents[0].ProgramArguments[0], /\/node$/);
    assert.ok(existsSync(r.agents[0].ProgramArguments[1]));
    // swift, which finds the faces for a Reel's crop, is in /usr/bin.
    assert.ok(r.agents[0].EnvironmentVariables.PATH.split(":").includes("/usr/bin"));
    assert.ok(r.out.includes(`This is what the Mac would be given, at ${r.home}/Library/LaunchAgents/com.thebrimm.unedited.plist:`), r.out);
    assert.ok(r.out.includes("  Folder to watch for unedited video:  /Volumes/Work/Unedited video\n  Folder to watch for unedited video:  /Volumes/Work/More of it\n"), r.out);
    assert.ok(r.out.includes(`  Log:  ${r.home}/Library/Logs/brimm-video.log\n`), r.out);
    // It says whether swift is on this Mac, and installs nothing for it.
    assert.match(r.out, /\n {2}Swift, to find the speaker's face: {2}(here already|not here, so a Reel is cropped at the centre of the picture\. To get it: xcode-select --install)\n/);
    // Of the transcript tool it gives nothing and says nothing: that tool's installer is in brimm-operations.
    assert.doesNotMatch(said(r), /com\.thebrimm\.transcribe|BRIMM Transcripts|brimm-transcribe\.log|transcribe\.js|for transcripts/);
    // Without --app there is no upkeep agent to show.
    assert.ok(!r.out.includes("for its upkeep"), r.out);
    changedNothing(r);
  });
  it("refuses a line that names no folder, and says how to name one", () => {
    for (const args of [["--print"], ["--print", "--rules-only"], ["--yes", "--print"]]) {
      const r = ask(...args);
      assert.deepEqual([r.status, r.out, r.agents], [2, 'Name the folder to watch for unedited video: ./install.sh "<folder>"\n', []], args.join(" "));
      assert.deepEqual([r.left, r.ran], [[], ""]);
    }
  });
  it("refuses --unedited, which it does not know: every folder named is for unedited video", () => {
    const r = ask("--print", "--unedited", "/Volumes/Work/Unedited video");
    assert.deepEqual([r.status, r.out, r.agents], [2, "Not an option this script knows: --unedited\n", []]);
    assert.deepEqual([r.left, r.ran], [[], ""]);
  });
  it("says whether Claude Code is on this Mac, and what is then sent to Claude. It installs nothing for it", () => {
    const r = ask("--print", "/Volumes/Work/Unedited video");
    assert.equal(r.status, 0, r.err);
    const found = /\n {2}Claude Code, to read a video once its person has said what it is: {2}here already, at (\/\S+)\n {2}Sent to Claude: {2}nothing when a video is dropped, since this Mac's import is the light one\. Claude reads a video only once its person has said what it is, on the Claude account signed in on this Mac, and never a session's file name\. The video and its sound never leave it\. To send nothing: --rules-only\n/.exec(r.out);
    assert.ok(found, r.out);
    // The one found is the stand-in that BRIMM_CLAUDE names, never this Mac's own.
    assert.match(found[1], /\/brimm-install-[^/]+\/bin\/claude-stand-in$/);
    changedNothing(r);
    // The agent is told nothing about Claude: unedited.js asks whenever Claude Code is there.
    assert.deepEqual(r.agents.map(held), [agent(r, ["/Volumes/Work/Unedited video"])]);
  });
  // The Mac a test runs on may have Claude Code where Homebrew puts programs, and that one would be found first. So these
  // tests, which have no stand-in for it, give the launch agent a PATH of folders that are on no Mac or in the home folder
  // made for the test, which is then the one place left to look.
  const NOWHERE = "/nowhere/bin:/nowhere/else/bin";
  it("looks for Claude Code where the launch agent's own PATH leads, and not where this shell's does", () => {
    const r = askWith({ claude: null, programs: ["agent-bin/claude"], agentPath: (home) => join(home, "agent-bin"), onPath: { claude: "exit 0\n" } }, "--print", "/Volumes/Work/Unedited video");
    assert.equal(r.status, 0, r.err);
    const found = /\n {2}Claude Code, to read a video once its person has said what it is: {2}here already, at (\/\S+\/claude)\n/.exec(r.out);
    assert.ok(found, r.out);
    assert.equal(found[1], `${r.home}/agent-bin/claude`);
    assert.equal(r.agents[0].EnvironmentVariables.PATH, `${r.home}/agent-bin`);
  });
  it("finds Claude Code in the home folder's own .local/bin, where the launch agent's PATH does not lead and unedited.js looks all the same", () => {
    const r = askWith({ claude: null, programs: [".local/bin/claude"], agentPath: NOWHERE }, "--print", "/Volumes/Work/Unedited video");
    assert.equal(r.status, 0, r.err);
    const found = /\n {2}Claude Code, to read a video once its person has said what it is: {2}here already, at (\/\S+\/claude)\n/.exec(r.out);
    assert.ok(found, r.out);
    assert.equal(found[1], `${r.home}/.local/bin/claude`);
    assert.deepEqual([r.left, r.ran], [[".local", ".local/bin", ".local/bin/claude"], ""]);
  });
  it("says Claude Code is not here when it is nowhere the launch agent will look, and that each plan is then the rules' alone", () => {
    const r = askWith({ claude: null, agentPath: NOWHERE, onPath: { claude: "exit 0\n" } }, "--print", "/Volumes/Work/Unedited video");
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.includes("\n  Claude Code, to read a video once its person has said what it is:  not here, so nothing leaves this Mac. To have Claude read it: install Claude Code and sign in to it on this Mac\n"), r.out);
    assert.doesNotMatch(r.out, /here already, at|Sent to Claude/);
    // The launch agent is given the PATH that was looked along.
    assert.equal(r.agents[0].EnvironmentVariables.PATH, NOWHERE);
    changedNothing(r);
  });
  it("has the launch agent run unedited.js with --rules-only when that is asked for, wherever in the line, and says that Claude is not asked", () => {
    const lines = [
      ["--print", "/Volumes/Work/Unedited video", "--rules-only"],
      ["--rules-only", "/Volumes/Work/Unedited video", "--print"],
      ["--print", "--rules-only", "/Volumes/Work/Unedited video"]
    ];
    for (const args of lines) {
      const r = ask(...args);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(r.agents.map(held), [agent(r, ["/Volumes/Work/Unedited video"], ["--rules-only"])], args.join(" "));
      assert.ok(r.out.includes("\n  Claude, to read a video once its person has said what it is:  not asked (--rules-only: no reading is made in folder mode, and with --machine readings are off), so nothing leaves this Mac\n"), r.out);
      assert.doesNotMatch(r.out, /Claude Code, to read|Sent to Claude/);
      changedNothing(r);
    }
  });
  it("writes a folder's name so that the Mac reads it back as it was given, whatever characters are in it", () => {
    const r = ask("--print", "/Volumes/Work/R&D <raw> \"takes\"");
    assert.deepEqual(r.agents[0].WatchPaths, ["/Volumes/Work/R&D <raw> \"takes\""]);
    assert.deepEqual(r.agents[0].ProgramArguments.slice(2), ["--watch", "/Volumes/Work/R&D <raw> \"takes\""]);
  });
  it("says whether the transcriber's model is here, where the transcript tool keeps it, and offers the download when it is not here or is not the pin's", () => {
    const missing = ask("--print", "/Volumes/Work/Unedited video");
    assert.ok(missing.out.includes(`\n  Model:  to download, about 1.6 GB, to ${missing.home}/${MODEL}, from ${PINNED.url}, and kept only when its SHA-256 is the pin's, ${PINNED.sha256} (tool/whisper-model.pin.json)\n`), missing.out);
    changedNothing(missing);
    // The harness's stand-in is not the pinned model.
    const here = askWith({ files: [MODEL] }, "--print", "/Volumes/Work/Unedited video");
    assert.equal(here.status, 0, here.err);
    assert.ok(here.out.includes(`\n  Model:  here, but its SHA-256 is not the pin's, so the pinned one is downloaded, about 1.6 GB, from ${PINNED.url}, and replaces it only when its SHA-256 is the pin's, ${PINNED.sha256} (tool/whisper-model.pin.json)\n`), here.out);
    assert.doesNotMatch(here.out, /to download/);
    assert.equal(here.ran, "");
    // With no node on this Mac yet, a model that is here cannot be checked, and that is said.
    const blind = askWith({ files: [MODEL], bare: true }, "--print", "/Volumes/Work/Unedited video");
    assert.equal(blind.status, 0, blind.err);
    assert.ok(blind.out.includes("\n  Model:  here; its SHA-256 is checked against the pin's once node is installed\n"), blind.out);
  });
  // The transcript tool's launch agent goes on watching its folders, and whichever tool looked first in a folder would file the
  // video away. So a folder it watches is refused here, and its file is only ever read.
  it("refuses a folder that the transcript tool's launch agent on this Mac watches already, and leaves that agent as it is", () => {
    const installed = { "com.thebrimm.transcribe": transcriptAgent(WATCHED) };
    for (const args of [["--print", "/Volumes/Work/Main/Zoom Video Transfer"], ["/Volumes/Work/Unedited video", "/Volumes/Work/Main", "--print"], ["--print", "/Volumes/Work/R&D <raw> \"takes\"", "--rules-only"]]) {
      const r = askOn(installed, ...args);
      const folder = args.find((arg) => WATCHED.includes(arg));
      assert.deepEqual([r.status, r.agents], [2, []], args.join(" "));
      assert.equal(r.out, `A folder is for transcripts or for unedited video, and not for both: ${folder} is watched for transcripts already, by com.thebrimm.transcribe. Take it off the transcript tool's list first, or name another folder.\n`);
      assert.deepEqual([r.left, r.kept, r.ran], [LEFT, installed, ""]);
    }
    // A folder that agent does not watch is taken, and the agent is left as it is.
    const other = askOn(installed, "--print", "/Volumes/Work/Main/Unedited Video Transfer");
    assert.deepEqual([other.status, other.agents.map((a) => a.WatchPaths), other.left, other.kept, other.ran], [0, [["/Volumes/Work/Main/Unedited Video Transfer"]], LEFT, installed, ""]);
  });
  it("refuses a folder the transcript tool watches however either names it: through a link, by its real path, or with a slash at the end (L1c, X4)", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-watched-")));
    try {
      const transfer = join(dir, "Main", "Zoom Video Transfer");
      mkdirSync(transfer, { recursive: true });
      symlinkSync(join(dir, "Main"), join(dir, "Link"));
      const viaLink = join(dir, "Link", "Zoom Video Transfer");
      const installed = { "com.thebrimm.transcribe": transcriptAgent([viaLink]) };
      for (const named of [viaLink, transfer, `${transfer}/`]) {
        const r = askOn(installed, "--print", named);
        assert.deepEqual([r.status, r.agents], [2, []], named);
        assert.equal(r.out, `A folder is for transcripts or for unedited video, and not for both: ${transfer} is watched for transcripts already, by com.thebrimm.transcribe. Take it off the transcript tool's list first, or name another folder.\n`, named);
        assert.deepEqual([r.left, r.kept, r.ran], [LEFT, installed, ""]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("goes by the line alone when the transcript tool's launch agent's file cannot be read, or names no folder", () => {
    for (const text of ["not a launch agent", '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>com.thebrimm.transcribe</string></dict></plist>\n']) {
      const r = askOn({ "com.thebrimm.transcribe": text }, "--print", "/Volumes/Work/Main");
      assert.deepEqual([r.status, r.agents.map((a) => a.Label), r.kept, r.ran], [0, ["com.thebrimm.unedited"], { "com.thebrimm.transcribe": text }, ""], r.out + r.err);
    }
  });
});

describe("the installer, asked what it would do to stop the watching", { skip: notAMac }, () => {
  it("names its own launch agents alone, the setup's check of Claude among them, and stops them not when it is only asked, wherever --print is and whatever folder is named", () => {
    for (const args of [["--remove", "--print"], ["--print", "--remove"], ["--print", "--remove", "/Volumes/Work/Unedited video"]]) {
      const r = ask(...args);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(r.agents, []);
      assert.equal(r.out, `This is what would be stopped:\n  com.thebrimm.unedited, and its file ${r.home}/Library/LaunchAgents/com.thebrimm.unedited.plist\n  com.thebrimm.upkeep, and its file ${r.home}/Library/LaunchAgents/com.thebrimm.upkeep.plist\n  com.thebrimm.claude-check, if a setup left it behind\n\nNothing was changed.\n`, args.join(" "));
      changedNothing(r);
    }
  });
  it("names the setup's check of Claude by its file when a setup left it behind, and leaves it as it is", () => {
    const installed = { "com.thebrimm.claude-check": "made by an earlier setup" };
    const r = askOn(installed, "--remove", "--print");
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.includes(`\n  com.thebrimm.claude-check, and its file ${r.home}/Library/LaunchAgents/com.thebrimm.claude-check.plist, which a setup left behind\n`), r.out);
    assert.doesNotMatch(r.out, /if a setup left it behind/);
    assert.deepEqual([r.kept, r.ran], [installed, ""]);
  });
  it("is never refused, and leaves the transcript tool's launch agent as it is, whatever it watches", () => {
    const installed = { "com.thebrimm.transcribe": transcriptAgent(WATCHED) };
    const r = askOn(installed, "--print", "--remove", "/Volumes/Work/Main");
    assert.equal(r.status, 0, r.err);
    assert.deepEqual([r.left, r.kept, r.ran], [LEFT, installed, ""]);
    assert.doesNotMatch(r.out, /com\.thebrimm\.transcribe/);
  });
});

describe("the installer's own text", () => {
  const text = readFileSync(INSTALL, "utf8");
  it("reads as zsh from its first line to its last", { skip: notAMac }, () => {
    const r = spawnSync("/bin/zsh", ["-n", INSTALL], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  });
  it("says in its help how to have a folder watched for unedited video", { skip: notAMac }, () => {
    const r = ask("--print", "--help");
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /^Sets the unedited-video tool up on this Mac/);
    assert.match(r.out, /\n {2}\.\/install\.sh "\/path\/to\/folder" +watch that folder for unedited video/);
    assert.doesNotMatch(r.out, /set -euo pipefail|--unedited/);
    assert.deepEqual([r.left, r.ran], [[], ""]);
  });
  it("says in its help how to keep Claude from being asked, and what leaves the Mac when it is asked, down to its last line", { skip: notAMac }, () => {
    const r = ask("--print", "--help");
    assert.match(r.out, /\n {2}\.\/install\.sh "\/path\/to\/folder" --rules-only\n/);
    const help = r.out.replace(/\s+/g, " ");
    assert.ok(help.includes("No video and no sound ever leaves the Mac. The import is always the light one: nothing is sent to Claude when a video is dropped. Claude reads a video only once its person has said what it is, and never a session's file name; what is sent then is the words of the transcript with their times, the rules' plan, and the video's file name and length (never a session's), through Claude Code, on the Claude account signed in on this Mac. With --machine, --rules-only turns the readings off, so nothing leaves the Mac; in folder mode no reading is made."), r.out);
    // The help is the comment the file opens with, whole: it ends where the script begins.
    assert.ok(text.includes(`\n# ${r.out.trimEnd().split("\n").pop()}\nset -euo pipefail\n`), r.out);
  });
  // The lines that give the Mac its launch agent are only run when it sets the Mac up, which no test does. So they are read
  // here, not run. What --print shows and what the Mac is given come from the one writer.
  it("gives the Mac the very launch agent that --print shows, by the one writer, and has plutil check the file before it is loaded", () => {
    const print = text.slice(text.indexOf('if [[ "$print" == "yes" ]]; then', text.indexOf("\nbrew=")));
    const shown = print.slice(0, print.indexOf("\nfi\n"));
    const given = text.slice(text.lastIndexOf('\nwrite_whole "$AGENT_FILE"'));
    assert.match(shown, /\n {2}agent "\$\{node:-\/opt\/homebrew\/bin\/node\}"\n/);
    assert.match(given, /^\nwrite_whole "\$AGENT_FILE" agent "\$node"\nlaunchctl bootout "gui\/\$\(id -u\)\/\$LABEL" 2>\/dev\/null \|\| true\nlaunchctl bootstrap "gui\/\$\(id -u\)" "\$AGENT_FILE"\n/);
    // Nowhere else is a launch agent's file written or an agent loaded, and the writer is the one place the agent is made. Its file
    // and upkeep's are each written whole, by write_whole (whose lines are run alone below), and never in place.
    const count = (what) => text.split(what).length - 1;
    assert.deepEqual([count('> "$AGENT_FILE"'), count('launchctl bootstrap "gui/$(id -u)" "$AGENT_FILE"'), count('\n  agent "'), count('\nagent "')], [0, 1, 1, 0]);
    assert.equal(count('write_whole "'), 2);
    // The two other agents are the one-shot check of Claude, loaded once and taken away (below), and, with --app, the upkeep agent.
    assert.equal(count("launchctl bootstrap"), 3);
    // The upkeep agent's file is written in one place and loaded in one place: right after the import's agent, and only with --app.
    // Without it any upkeep agent is taken away; with --from-upkeep (upkeep's own update) its file is written and the job is left loaded.
    assert.deepEqual([count('> "$UPKEEP_FILE"'), count('launchctl bootstrap "gui/$(id -u)" "$UPKEEP_FILE"')], [0, 1]);
    const importLoaded = 'launchctl bootstrap "gui/$(id -u)" "$AGENT_FILE"\n';
    const upkeep = text.slice(text.indexOf(importLoaded) + importLoaded.length - 1);
    assert.match(upkeep, /^\nif \[\[ -n "\$app_exe" \]\]; then\n {2}write_whole "\$UPKEEP_FILE" upkeep_agent\n {2}if \[\[ -z "\$from_upkeep" \]\]; then\n {4}launchctl bootout "gui\/\$\(id -u\)\/\$UPKEEP_LABEL" 2>\/dev\/null \|\| true\n {4}launchctl bootstrap "gui\/\$\(id -u\)" "\$UPKEEP_FILE"\n {2}fi\nelse\n {2}drop_upkeep\nfi\n/);
    assert.ok(text.indexOf("\n  write_whole \"$UPKEEP_FILE\"") < text.indexOf("# The check of Claude"), "the upkeep agent comes before the check of Claude");
    assert.match(text, /\nUPKEEP_LABEL="com\.thebrimm\.upkeep"\n/);
    assert.match(text, /\nUPKEEP_FILE="\$HOME\/Library\/LaunchAgents\/\$UPKEEP_LABEL\.plist"\n/);
    assert.match(text, /\nUPKEEP_LOG="\$HOME\/Library\/Logs\/brimm-video-upkeep\.log"\n/);
    assert.match(text, /\nLABEL="com\.thebrimm\.unedited"\n/);
    assert.match(text, /\nAGENT_FILE="\$HOME\/Library\/LaunchAgents\/\$LABEL\.plist"\n/);
    assert.match(text, /\nLOG="\$HOME\/Library\/Logs\/brimm-video\.log"\n/);
  });
  // A job's file is written whole, so that a setup stopped part way never leaves one cut off, which launchd would not load at the
  // next log-in. write_whole's lines are run here alone, in zsh, as the installer runs them, with a home folder made for the test and
  // the Mac's own plutil. Each writer notes, as it starts to write, what LaunchAgents and BRIMM Video's own folder hold, and the inode
  // of each file in the latter.
  const jobName = "com.thebrimm.unedited.plist";
  const jobOld = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict><key>Label</key><string>com.thebrimm.unedited</string></dict>\n</plist>\n';
  const jobWriters = [
    "noted() {",
    '  local -a agents=( "$HOME"/Library/LaunchAgents/*(DN:t) ) temps=( "$HOME/Library/Application Support/BRIMM Video"/*(DN:t) ) inodes=()',
    "  local temp",
    '  for temp in "$HOME/Library/Application Support/BRIMM Video"/*(DN); do inodes+=( "$(stat -f %i "$temp")" ); done',
    '  print -r -- "$$|${(j:,:)agents}|${(j:,:)temps}|${(j:,:)inodes}" >> "$NOTED"',
    "}",
    // A whole plist, made of its words.
    "whole() {",
    "  noted",
    "  print -r -- '<?xml version=\"1.0\" encoding=\"UTF-8\"?>'",
    "  print -r -- '<plist version=\"1.0\">'",
    '  print -r -- "<dict><key>Label</key><string>$1</string><key>Words</key><string>$2</string></dict>"',
    "  print -r -- '</plist>'",
    "}",
    // Half a plist, and then a failure.
    "half() {",
    "  noted",
    "  print -r -- '<?xml version=\"1.0\" encoding=\"UTF-8\"?>'",
    "  print -r -- '<plist version=\"1.0\">'",
    '  print -r -- "<dict><key>Label</key><string>$1</string>"',
    "  return 1",
    "}",
    // A whole plist, and then a failure.
    "failing() {",
    '  whole "$@"',
    "  return 1",
    "}",
    // Text that plutil refuses, and no failure.
    "refused() {",
    "  noted",
    '  print -r -- "Not a property list, for $1."',
    "}",
    ""
  ].join("\n");
  /** write_whole run alone with `writer` over the old job file, in a home folder of its own, with `umask` and, when `locked`, a
      LaunchAgents folder that cannot be written to. What it said; what the writer noted (this run's process number, what LaunchAgents
      and BRIMM Video's own folder held, and the inodes in the latter); the job file's text, inode and mode after, and its inode
      before; and what both folders hold after. */
  const writeJob = (writer, { umask = "022", locked = false } = {}) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-whole-")));
    const agents = join(dir, "home", "Library", "LaunchAgents");
    try {
      const home = join(dir, "home");
      // BRIMM Video's own folder is not there yet: write_whole makes it.
      const folder = join(home, "Library", "Application Support", "BRIMM Video");
      mkdirSync(agents, { recursive: true });
      writeFileSync(join(agents, jobName), jobOld);
      const before = statSync(join(agents, jobName), { bigint: true }).ino;
      if (locked) chmodSync(agents, 0o555);
      const script = `set -euo pipefail\numask ${umask}\n${functionOf("write_whole")}${jobWriters}write_whole "$HOME/Library/LaunchAgents/${jobName}" ${writer} com.thebrimm.unedited "two words"\nprint -r -- "went on"\n`;
      const r = spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { HOME: home, PATH: "/usr/bin:/bin", NOTED: join(dir, "noted") } });
      const [pid, during, temps, inodes] = readFileSync(join(dir, "noted"), "utf8").trimEnd().split("|");
      const after = statSync(join(agents, jobName), { bigint: true });
      return {
        r, pid, during, temps, inodes,
        before: String(before),
        ino: String(after.ino),
        mode: Number(after.mode) & 0o777,
        file: readFileSync(join(agents, jobName), "utf8"),
        agents: readdirSync(agents),
        left: readdirSync(folder)
      };
    } finally {
      if (locked) chmodSync(agents, 0o755);
      rmSync(dir, { recursive: true, force: true });
    }
  };
  /** Asserts that write_whole, run as `kept` says, failed and changed nothing: the old file as it was, the very file it was, no temp
      file left, nothing else in LaunchAgents, and the run ended there, as the setup does. */
  const keptOld = (kept, why) => {
    assert.notEqual(kept.r.status, 0, why);
    assert.equal(kept.r.stdout, "", why);
    assert.equal(kept.file, jobOld, why);
    assert.equal(kept.ino, kept.before, `${why}: the old file is the very file it was`);
    assert.deepEqual([kept.during, kept.temps, kept.agents, kept.left], [jobName, `.${jobName}.${kept.pid}.new`, [jobName], []], why);
  };
  it("writes a job's file whole: a writer that fails leaves the old file, and nothing is made in LaunchAgents", { skip: notAMac }, () => {
    // A writer that prints a whole plist of its words: the file holds it, and no temp file is left. While it wrote, LaunchAgents held
    // only the old file, and the temp file was in BRIMM Video's own folder, made for it, named for the job's file and this run. The
    // job's file is now that temp file itself, renamed over the old one, never the old file written again or a copy.
    const made = writeJob("whole");
    assert.deepEqual([made.r.status, made.r.stdout, made.r.stderr], [0, "went on\n", ""]);
    assert.equal(made.file, '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict><key>Label</key><string>com.thebrimm.unedited</string><key>Words</key><string>two words</string></dict>\n</plist>\n');
    assert.deepEqual([made.during, made.temps, made.agents, made.left], [jobName, `.${jobName}.${made.pid}.new`, [jobName], []]);
    assert.equal(made.ino, made.inodes, "the job's file is the temp file, renamed into place");
    assert.notEqual(made.ino, made.before, "the job's file is not the old file written again");
    // A writer that prints half a plist and fails, one that prints a whole plist and then fails, and one that prints text plutil
    // refuses: each leaves the old file.
    for (const writer of ["half", "failing", "refused"]) keptOld(writeJob(writer), writer);
  });
  // launchd will not load a job file that others may write to, and the installer is run with whatever umask its caller has.
  it("writes a job's file with mode 644, whatever the umask", { skip: notAMac }, () => {
    for (const umask of ["022", "002", "000", "077"]) {
      const made = writeJob("whole", { umask });
      assert.equal(made.r.status, 0, umask);
      assert.equal(made.mode.toString(8), "644", `with umask ${umask}`);
    }
  });
  it("a job's file that LaunchAgents will not let be renamed over leaves the old file, and no temp file", {
    skip: notAMac || (process.getuid() === 0 && "root can write to a folder whatever its mode")
  }, () => {
    keptOld(writeJob("whole", { locked: true }), "a refused rename");
  });
  // The line of what macOS answered the import is printed by a real setup only, after the check of Claude, and never fails it.
  it("ends a Mac's real setup with the line access.js says of what macOS answered, outside the check, and never fails on it", { skip: notAMac }, () => {
    const call = 'node "$HERE/access.js" --setup-line';
    const afterCheck = text.indexOf('\n  say "From the background job: ');
    const done = text.indexOf('\nif [[ -n "$machine" ]]; then\n  say ""\n  say "Done. Drop a video in:"');
    const at = text.indexOf(call.replace("node ", '"$node" '));
    assert.ok(at > afterCheck && at < done, "after the check block, before Done");
    const block = text.slice(text.lastIndexOf("\nfi\n", at), done);
    assert.match(block, /\n\n(?:#[^\n]*\n)*if \[\[ -n "\$machine" && -n "\$node" \]\]; then\n {2}"\$node" "\$HERE\/access\.js" --setup-line 2>\/dev\/null \|\| true\nfi\n/);
    const check = text.slice(text.indexOf("# The check of Claude"), afterCheck);
    assert.ok(!check.includes("access.js"), "not inside the check block");
  });

  // The check of Claude from the background job's own context is only made when the installer sets a Mac up, which no test
  // does. So its lines are read here, and its launch agent is written by its own writer and read by plutil.
  it("ends a Mac's setup with one real call to Claude from a launch agent's context, then takes that agent away", { skip: notAMac }, () => {
    const check = text.slice(text.indexOf("# The check of Claude"), text.indexOf("\nif [[ -n \"$machine\" ]]; then\n  say \"\"\n  say \"Done. Drop a video in:\""));
    // It is given the time, three minutes on, after which it asks Claude nothing: so one that a kill -9 or a power cut left
    // behind, which launchd runs at every login, asks nothing at the next.
    for (const step of ['check_agent "$node" "$(( $(date +%s) + 180 ))" > "$CHECK_FILE"', 'plutil -lint "$CHECK_FILE" >/dev/null', 'launchctl bootout "gui/$(id -u)/$CHECK_LABEL" 2>/dev/null || true', 'launchctl bootstrap "gui/$(id -u)" "$CHECK_FILE"', "\n  drop_check\n"])
      assert.ok(check.includes(step), `${step}\n---\n${check}`);
    // The agent is taken away (drop_check, below) after it is loaded.
    assert.ok(check.indexOf('launchctl bootstrap "gui/$(id -u)" "$CHECK_FILE"') < check.indexOf("\n  drop_check\n"));
    // With --rules-only, Claude is never asked, not even once here.
    assert.match(check, /\nif \[\[ -n "\$machine" && -z "\$rules_only" \]\] && claude="\$\(find_claude\)"; then\n/);
    // Its launch agent: unedited.js --check-claude, once, at load, with the main agent's PATH, writing into a log of its own.
    const writer = text.slice(text.indexOf("check_agent() {"), text.indexOf("\n}\n", text.indexOf("check_agent() {")) + 3);
    const xml = text.slice(text.indexOf("xml() {"), text.indexOf("\n", text.indexOf("xml() {")) + 1);
    const dir = mkdtempSync(join(tmpdir(), "brimm-check-agent-"));
    const file = join(dir, "check.plist");
    const r = spawnSync("/bin/zsh", ["-c", `${xml}${writer}${functionOf("agent_program")}${functionOf("agent_bundle")}\napp_exe=""; app_id=""\nLABEL=x; CHECK_LABEL=com.thebrimm.claude-check; HERE="/the tool"; AGENT_PATH=/opt/homebrew/bin:/usr/bin; CHECK_LOG="/home/Library/Logs/brimm-video-claude-check.log"\ncheck_agent /opt/homebrew/bin/node 1800000180 > "${file}"`], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(spawnSync("/usr/bin/plutil", ["-lint", file], { encoding: "utf8" }).status, 0);
    assert.deepEqual(JSON.parse(spawnSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", file], { encoding: "utf8" }).stdout), {
      Label: "com.thebrimm.claude-check",
      ProgramArguments: ["/opt/homebrew/bin/node", "/the tool/unedited.js", "--check-claude", "--until", "1800000180"],
      RunAtLoad: true,
      EnvironmentVariables: { PATH: "/opt/homebrew/bin:/usr/bin" },
      StandardOutPath: "/home/Library/Logs/brimm-video-claude-check.log",
      StandardErrorPath: "/home/Library/Logs/brimm-video-claude-check.log"
    });
    rmSync(dir, { recursive: true, force: true });
  });
  // The check's launch agent runs at load, so one left behind would ask Claude at every login. The check takes it away once
  // Claude has answered or 90 seconds have gone, and traps take it away however else the setup ends.
  it("takes the check agent away however the install ends, by one function, and stops the setup there on a Ctrl-C or a kill", () => {
    // The one function that takes it away: it stops the agent, if it is loaded, and deletes its file.
    assert.match(text, /\ndrop_check\(\) \{\n {2}launchctl bootout "gui\/\$\(id -u\)\/\$CHECK_LABEL" 2>\/dev\/null \|\| true\n {2}rm -f "\$CHECK_FILE"\n\}\n/);
    // The traps are set inside the check's block, before the agent's file is written: on EXIT, for a failure, and on INT and
    // TERM, which then end the setup with the codes a shell gives for them. Without that exit, zsh would go back to the wait.
    assert.match(text, /\n {2}trap drop_check EXIT\n {2}trap 'drop_check; exit 130' INT\n {2}trap 'drop_check; exit 143' TERM\n {2}check_agent "\$node"/);
    // Once the wait is over, the check takes the agent away itself, and only then lifts the traps.
    assert.match(text, /\n {2}done\n {2}drop_check\n {2}trap - EXIT INT TERM\n {2}say "From the background job: /);
  });
  /** A folder made for one test, with a stand-in for launchctl that only writes down how it was called. */
  const standIn = () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-launchctl-"));
    mkdirSync(join(dir, "bin"));
    writeFileSync(join(dir, "bin", "launchctl"), `#!/bin/sh\necho "launchctl $*" >> "${join(dir, "ran")}"\n`);
    chmodSync(join(dir, "bin", "launchctl"), 0o755);
    return {
      dir,
      /** Runs the script in zsh, with the stand-in first on the PATH and the folder as the home folder. */
      run: (script) => {
        // Every launchctl named is the stand-in, found on the PATH: none is named by its path.
        assert.doesNotMatch(script, /\/launchctl\b/);
        return spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { HOME: join(dir, "home"), PATH: `${join(dir, "bin")}:/usr/bin:/bin` } });
      },
      calls: () => (existsSync(join(dir, "ran")) ? readFileSync(join(dir, "ran"), "utf8").trimEnd().split("\n") : []),
      done: () => rmSync(dir, { recursive: true, force: true })
    };
  };
  // The traps are run here, alone, in zsh, as the installer would run them, with the agent's file in a folder made for the test.
  it("stops there, with the check agent taken away, when the setup is stopped by Ctrl-C or a kill, or fails, during the check", { skip: noZsh }, () => {
    const traps = (/\n {2}(trap drop_check EXIT\n {2}trap [^\n]* INT\n {2}trap [^\n]* TERM)\n/.exec(text) || [])[1];
    assert.ok(traps, "the traps on EXIT, INT and TERM");
    for (const [how, end, code] of [["Ctrl-C", "kill -INT $$", 130], ["a kill", "kill -TERM $$", 143], ["a failure", "false", 1]]) {
      const s = standIn();
      try {
        const file = join(s.dir, "com.thebrimm.claude-check.plist");
        // The wait polls the log in a subshell, $(…), as here: that must not run the trap and take the agent away early.
        const poll = `answered="$(print -r -- polled)"\nprint -r -- "$answered, the file $([[ -e "$CHECK_FILE" ]] && print -r -- here || print -r -- gone)" >&2`;
        const r = s.run(`set -euo pipefail\nCHECK_LABEL="com.thebrimm.claude-check"\nCHECK_FILE="${file}"\n${functionOf("drop_check")}${traps}\nprint made > "$CHECK_FILE"\n${poll}\n${end}\nprint -r -- "went on"\n`);
        assert.equal(r.stderr, "polled, the file here\n", how);
        // It ends there, as a shell ends on that signal or that failure, and goes on to nothing more.
        assert.deepEqual([r.status, r.stdout], [code, ""], `${how}: ${r.stdout}${r.stderr}`);
        assert.equal(existsSync(file), false, how);
        const calls = s.calls();
        assert.ok(calls.length > 0 && calls.every((call) => call === `launchctl bootout gui/${process.getuid()}/com.thebrimm.claude-check`), `${how}: ${calls.join(" | ")}`);
      } finally {
        s.done();
      }
    }
  });
  it("says, before the wait, that it is asking Claude", () => {
    const line = 'say "Asking Claude once from the background job (up to 90 seconds)…"';
    assert.ok(text.includes(line));
    assert.ok(text.indexOf(line) < text.indexOf("for (( waited = 0; waited < 90; waited++ )); do"));
  });
  // A check agent an earlier setup left behind, by an installer from before the traps or by a kill -9, runs at every login.
  it("takes away, at the start of every setup that goes ahead, a check agent an earlier setup left behind, whether or not this one makes a check", () => {
    const ahead = text.indexOf('read -q "go?Go ahead? [y/N] "');
    const installing = text.indexOf('if [[ ${#need[@]} -gt 0 ]]; then "$brew" install "${need[@]}"; fi');
    // At the left edge, so inside no if: a setup with --rules-only, or with no Claude Code, runs it too.
    const dropped = text.indexOf("\ndrop_check\n");
    assert.ok(ahead > 0 && ahead < dropped && dropped < installing, `${ahead} < ${dropped} < ${installing}`);
  });
  it("--remove takes away the setup's check of Claude too, before it ends", () => {
    const stop = text.slice(text.indexOf('if [[ "$mode" == "remove" ]]'), text.indexOf("\nbrew="));
    assert.match(stop, /\n {4}exit 0\n {2}fi\n {2}launchctl bootout "gui\/\$\(id -u\)\/\$LABEL" 2>\/dev\/null \|\| true\n {2}rm -f "\$AGENT_FILE"\n {2}drop_upkeep\n(?: {2}#[^\n]*\n)* {2}drop_check\n {2}say "Stopped watching for unedited video\.[^"\n]*"\n {2}exit 0\nfi\n/);
  });
  // The lines --remove runs without --print are run here, alone: never the installer, which is only ever run with --print.
  it("--remove, its own lines run alone, stops its three launch agents and deletes their files, and leaves the transcript tool's", { skip: noZsh }, () => {
    const s = standIn();
    try {
      const agents = join(s.dir, "home", "Library", "LaunchAgents");
      mkdirSync(agents, { recursive: true });
      for (const label of ["com.thebrimm.unedited", "com.thebrimm.upkeep", "com.thebrimm.claude-check", "com.thebrimm.transcribe"]) writeFileSync(join(agents, `${label}.plist`), "made for the test");
      const at = text.indexOf('\nif [[ "$mode" == "remove" ]]; then\n');
      assert.ok(at >= 0, "the remove mode, in install.sh");
      const block = text.slice(at + 1, text.indexOf("\nfi\n", at) + 4);
      const names = ["LABEL", "AGENT_FILE", "UPKEEP_LABEL", "UPKEEP_FILE", "CHECK_LABEL", "CHECK_FILE"].map(valueOf).join("\n");
      const r = s.run(`set -euo pipefail\n${names}\n${functionOf("say")}${functionOf("drop_upkeep")}${functionOf("drop_check")}mode="remove"\nprint="no"\n${block}print -r -- "went on"\n`);
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, "Stopped watching for unedited video. The folders, the model, the programs and the transcript tool's own launch agent are still here.\n", ""]);
      assert.deepEqual(readdirSync(agents), ["com.thebrimm.transcribe.plist"]);
      assert.deepEqual(s.calls(), ["com.thebrimm.unedited", "com.thebrimm.upkeep", "com.thebrimm.claude-check"].map((label) => `launchctl bootout gui/${process.getuid()}/${label}`));
    } finally {
      s.done();
    }
  });
  // The lines it ends with are only said once it has set the Mac up, which no test does. So they are read here, not run.
  it("ends by saying what the folder for unedited video gives: the transcript, the plan and the rough cut's captions, and no video", () => {
    const closing = text.slice(text.lastIndexOf('\nsay "Done. Put an unedited video in:"'));
    assert.match(closing, /\nsay "Done\. Put an unedited video in:"\n/);
    for (const named of ["<name>.cut-plan.txt", "<name>.rough-cut.srt"]) assert.ok(closing.includes(named), named);
    for (const gone of ["rough-cut.mp4", "vertical", "fcpxml", "Final Cut", "edit-notes", "reel-1"]) assert.ok(!closing.includes(gone), gone);
    assert.ok(closing.replace(/"\n *say "/g, " ").includes("No video is made, and Claude is not asked."), closing);
  });
  it("for one of the two Macs, makes Episodes, marks the drop folder and writes the settings through settings.js, and ends by saying where to drop a video", () => {
    const made = text.slice(text.indexOf('if [[ -n "$machine" ]]; then\n  mkdir -p'), text.indexOf('write_whole "$AGENT_FILE" agent "$node"'));
    assert.ok(made.includes('mkdir -p "$root/Episodes" "$root/References"\n  [[ -n "$local_drop" ]] || mkdir -p "$root/Episodes/.importing"'), made);
    assert.ok(!text.includes("From Final Cut"), "no folder for Final Cut's work is made or named");
    // A library's backups stay on Final Cut's default (B4, the lead's ruling), so no folder is made for them. The one line that names
    // them says what the open lock keeps from Claude, Final Cut's backups among it.
    const backups = text.split("\n").filter((line) => /backup/i.test(line));
    assert.equal(backups.length, 1, backups.join("\n"));
    assert.ok(backups[0].trim().startsWith('say "  Kept from Claude in her folder:  '), backups[0]);
    assert.ok(made.includes('"$node" "$HERE/settings.js" marker "$drop" "$machine"'), made);
    // It is told the settings of the switch that the installer was told (--drop, --import, --handoff, and --rules-only as readings
    // off), and checks the old drop folder again itself.
    assert.ok(made.includes('  if ! "$node" "$HERE/settings.js" write --machine "$machine" --root "$root" --checkout "$CHECKOUT" "${switch_args[@]}"; then\n'), made);
    assert.ok(made.includes('\n  fi\n  if [[ -z "$studio_why" ]]; then "$node" "$HERE/settings.js" studio --node "$node"; fi\n'), made);
    // Her folder for Claude is written only when Claude Code is new enough for its guard, and the install says so at the end
    // when it is not, and ends with 1.
    const end = text.slice(text.lastIndexOf('say "Done. Drop a video in:"'));
    assert.match(end, /\n {2}if \[\[ -n "\$studio_why" \]\]; then\n {4}say "Her folder for Claude was not written: \$studio_why\."\n {4}exit 1\n {2}fi\n {2}exit 0\n/);
    const closing = text.slice(text.lastIndexOf("launchctl bootstrap"));
    assert.match(closing, /\nif \[\[ -n "\$machine" \]\]; then\n {2}say ""\n {2}say "Done\. Drop a video in:"\n {2}say " {2}\$drop"\n/);
  });
  // The step that installs the pinned HyperFrames command line fetches from the network, so it is only run when a Mac is set up for
  // real, on Jason's yes, which no test does. Its lines are read here, not run. (What it looks at, whether the command line is here
  // already, is also what --print says, and is asked there, above.)
  it("installs the pinned HyperFrames command line only for a Mac set up with --machine, and only when it is not here already: after node is in place, before anything of the Mac is written, from Studio's lock file with npm ci, with none of its scripts run and telemetry off (its lines, read, not run)", () => {
    const install = 'ci --prefix "$TOOLCHAIN" --ignore-scripts --no-fund --no-audit';
    const copy = 'cp -X "$HYPERFRAMES_LOCK/package.json" "$HYPERFRAMES_LOCK/package-lock.json" "$TOOLCHAIN/"';
    // What the installer does, without the comments that say what it does not.
    const code = text.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
    assert.equal(code.split(" ci --prefix ").length - 1, 1, "npm is asked once");
    assert.equal(code.split(" install --prefix ").length - 1, 0, "and never to install a version it chooses the parts of itself");
    assert.equal(code.split("npx").length - 1, 0, "and never through npx, which runs whatever hyperframes it finds first");
    const guard = 'if [[ -n "$machine" ]] && ! toolchain_here "$TOOLCHAIN" "$node"; then\n';
    const start = text.indexOf(guard);
    assert.ok(start > 0, "the step runs for --machine, when the command line is not here already");
    const step = text.slice(start, text.indexOf("\nfi\n", start) + 4);
    const asked = step.split("\n").find((line) => line.includes(install));
    assert.ok(asked, `${install}\n---\n${step}`);
    // npm is told the folder, to run no script of the package's, to fetch exactly the pinned version; and the command line's
    // telemetry is off, and node's folder leads npm's PATH, so that the node it runs is the one that was checked.
    assert.match(asked, /^ {2}if ! env PATH="\$\{node:h\}:\$PATH" HYPERFRAMES_NO_TELEMETRY=1 "\$npm" ci --prefix /, asked);
    // The folder is made first, and Studio's package.json and lock file put in it, over any lock file there, for npm ci to install
    // from; a copy that fails, like a failed install, takes the folder away again and stops there.
    assert.ok(step.indexOf('mkdir -p "$TOOLCHAIN"') < step.indexOf(copy) && step.indexOf(copy) < step.indexOf(install), step);
    assert.ok(step.includes(`  if ! ${copy}; then\n    drop_toolchain\n`), step);
    assert.ok(step.includes(`${asked}\n    drop_toolchain\n`), step);
    // What npm fetched is checked against the pin before anything else is done with it: the same look as the summary's, and a
    // mismatch takes the folder away and stops the setup, before the Mac's drop folder, settings and launch agent are touched.
    const checkAt = step.indexOf('  if ! toolchain_here "$TOOLCHAIN" "$node"; then\n');
    assert.ok(checkAt > step.indexOf(install), step);
    assert.match(step.slice(checkAt), /^ {2}if ! toolchain_here "\$TOOLCHAIN" "\$node"; then\n(?: {4}[^\n]*\n)* {4}drop_toolchain\n(?: {4}[^\n]*\n)* {4}exit 1\n {2}fi\n/);
    assert.equal(step.split("exit 1").length - 1, 4, "npm missing, the lock file not copied, npm failed, and the download not the pin's each stop the setup");
    // After node is in place, and before the second look at the settings, the folders, the marker and the settings.
    for (const later of ['if ! settings_plan "$node"; then', 'mkdir -p "${folders[@]}"', '"$node" "$HERE/settings.js" marker "$drop" "$machine"', '"$node" "$HERE/settings.js" write ']) {
      assert.ok(start > text.indexOf('if node_old "$node" say; then\n  exit 1\nfi') && start < text.indexOf(later), later);
    }
    // The check reads the version installed and the lock file's entry for the command line, with node, and gives back only what is
    // shaped as a version and an integrity string are: nothing else a lock file holds is ever repeated.
    const holds = functionOf("toolchain_holds");
    for (const read of ['"node_modules/hyperframes/package.json"', '"package-lock.json"', 'read("package-lock.json")?.packages?.["node_modules/hyperframes"]', "locked?.integrity", "/^sha512-[A-Za-z0-9+\\/]{86}==$/"]) assert.ok(holds.includes(read), `${read}\n---\n${holds}`);
    // And whether the folder's lock file is Studio's own, byte for byte: only "same" or nothing is said of it.
    assert.ok(holds.includes('(same(process.argv[1] + "/package-lock.json", process.argv[2] + "/package-lock.json") ? "same" : "")'), holds);
    assert.match(functionOf("toolchain_here"), /"\$\{held\[3\]-\}" == same/);
    // The folder is taken away by one function, which removes the folder of the pinned version under .toolchain and nothing else.
    assert.equal(code.split("rm -rf").length - 1, 1, "rm -rf, once");
    assert.match(functionOf("drop_toolchain"), /^drop_toolchain\(\) \{\n(?: {2}#[^\n]*\n)* {2}\[\[ "\$TOOLCHAIN" == "\$WORK\/\.toolchain\/hyperframes-"\[0-9\]\* \]\] \|\| return 0\n {2}rm -rf "\$TOOLCHAIN"\n\}\n$/);
    // The pin is read from its two top-level lines alone: GSAP's, nested in the pin file, are indented further.
    assert.ok(text.includes(`HYPERFRAMES_VERSION="$(sed -n 's/^  "version": "\\([^"]*\\)",\\{0,1\\}$/\\1/p' "$HERE/hyperframes.pin.json" 2>/dev/null || true)"`), "the sed of the pin's version");
    assert.ok(text.includes(`HYPERFRAMES_INTEGRITY="$(sed -n 's/^  "integrity": "\\([^"]*\\)",\\{0,1\\}$/\\1/p' "$HERE/hyperframes.pin.json" 2>/dev/null || true)"`), "the sed of the pin's integrity string");
    assert.ok(text.includes('\nTOOLCHAIN="$WORK/.toolchain/hyperframes-$HYPERFRAMES_VERSION"\n'), "the folder is hyperframes.js's toolchainDir");
    assert.ok(text.includes('\nHYPERFRAMES_LOCK="$HERE/hyperframes-lock/$HYPERFRAMES_VERSION"\n'), "Studio's lock files are hyperframes.js's lockDir");
  });
  it("says in its help that --machine also installs the HyperFrames command line the pin names, with npm and none of its scripts, unless it is here already, and stops if the download is not the pin's", { skip: notAMac }, () => {
    const r = ask("--print", "--help");
    assert.equal(r.status, 0, r.err);
    const help = r.out.replace(/\s+/g, " ");
    for (const said of [
      "With --machine it also installs the HyperFrames command line that tool/hyperframes.pin.json pins, with npm ci from Studio's own lock file for that version, tool/hyperframes-lock/<version>/package-lock.json, and none of the package's own scripts, into ~/BRIMM Video Work/.toolchain/hyperframes-<version>, unless that folder holds it already with that lock file",
      "It stops, and takes that folder away again, if any part's integrity string is not the lock file's, or the command line's is not the pin's."
    ]) assert.ok(help.includes(said), `${said}\n---\n${r.out}`);
    assert.deepEqual([r.left, r.ran], [[], ""]);
  });
  it("says in its help that --machine then has the command line find or fetch the Chrome it renders with and run its doctor check, and that a Chrome that cannot be had stops the setup and the check never does", { skip: notAMac }, () => {
    const r = ask("--print", "--help");
    assert.equal(r.status, 0, r.err);
    const help = r.out.replace(/\s+/g, " ");
    for (const said of [
      "It then has that command line find or fetch the Chrome it renders with, with its own browser ensure, into ~/.cache/hyperframes/chrome, and stops, before the Mac's drop folder, its settings and its launch agent are touched, if it cannot be had.",
      "Last it runs the command line's own doctor, whose words are shown for Jason and which does not stop the setup."
    ]) assert.ok(help.includes(said), `${said}\n---\n${r.out}`);
    assert.deepEqual([r.left, r.ran], [[], ""]);
  });
  // The Chrome the command line renders with is found or fetched, and its doctor check run, on a real setup only (on Jason's yes), which no
  // test does. So the lines of that step are read here, not run.
  it("has the pinned command line find or fetch its Chrome and then run its doctor check only for a Mac set up with --machine, once the command line is in place and checked: a Chrome that cannot be had stops the setup before anything of the Mac is written, and the check never does (its lines, read, not run)", () => {
    // What the installer does, without the comments that say what it does not.
    const code = text.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
    // The command line is run by one function, and asked for its Chrome and its check and nothing else: no other command is run through it.
    const runs = code.split("\n").filter((line) => /\brun_hyperframes\b/.test(line) && !line.startsWith("run_hyperframes() {"));
    assert.equal(runs.length, 2, runs.join("\n"));
    assert.ok(runs[0].includes("run_hyperframes browser ensure") && runs[1].includes("run_hyperframes doctor"), runs.join("\n"));
    // What each prints goes to the terminal as it comes: nothing is captured, piped or redirected, and none of doctor's words is read.
    for (const run of runs) assert.doesNotMatch(run.replaceAll("||", ""), /[|>]|\$\(/, run);
    // The step is the block that asks for the Chrome: it is for --machine alone.
    const asked = text.indexOf("\n  if ! run_hyperframes browser ensure; then\n");
    assert.ok(asked > 0, "the Chrome is asked for, and a refusal is looked at");
    const start = text.lastIndexOf('\nif [[ -n "$machine" ]]; then\n', asked) + 1;
    assert.ok(start > 0 && !text.slice(start, asked).includes("\nfi\n"), "the --machine guard is the step's own: no other block ends between it and the Chrome");
    const block = text.slice(start, text.indexOf("\nfi\n", asked) + 4);
    assert.ok(block.includes("run_hyperframes doctor"), "and the check is in the same block");
    // It comes once the command line is in place and checked, installed now or here already: after the step that installs it, and after
    // node is in place; and before anything of the Mac is written, or the model fetched.
    const toolchainStep = text.indexOf('if [[ -n "$machine" ]] && ! toolchain_here "$TOOLCHAIN" "$node"; then\n');
    assert.ok(toolchainStep > 0 && start > text.indexOf("\nfi\n", toolchainStep) + 4, "after the step that installs the command line");
    assert.ok(start > text.indexOf('if node_old "$node" say; then\n  exit 1\nfi'), "after node is in place");
    for (const later of ['if [[ ! -f "$MODEL" || "$model_has" != "$MODEL_SHA256" ]]; then', 'if ! settings_plan "$node"; then', 'mkdir -p "${folders[@]}"', '"$node" "$HERE/settings.js" marker "$drop" "$machine"', '"$node" "$HERE/settings.js" write ', 'write_whole "$AGENT_FILE" agent "$node"']) {
      assert.ok(start < text.indexOf(later), later);
    }
    // The Chrome first, then the check, and the check is the step's last.
    assert.ok(block.indexOf("run_hyperframes browser ensure") < block.indexOf("run_hyperframes doctor"), block);
    // A Chrome that cannot be had stops the setup there, with the words that say what was kept and that nothing of the Mac was touched.
    const refused = block.slice(block.indexOf("  if ! run_hyperframes browser ensure; then\n"), block.indexOf("\n  fi\n", asked - start) + 6);
    assert.match(refused, /^ {2}if ! run_hyperframes browser ensure; then\n(?: {4}[^\n]*\n)* {4}exit 1\n {2}fi\n$/, refused);
    for (const said of [
      "could not find or fetch its Chrome (what it said is above).",
      "The command line $HYPERFRAMES_VERSION stays in $TOOLCHAIN: it is installed, and was checked against the pin.",
      "Stopped before this Mac's drop folder, its settings and its launch agent were touched: they are as they were. What this run installed first stays.",
      "then run this again"
    ]) assert.ok(refused.includes(said), `${said}\n---\n${refused}`);
    assert.equal(block.split("exit").length - 1, 1, "the Chrome stops the setup, and nothing else in the step does");
    // The check never stops it: its status is looked at, and said when it is not 0, and the setup goes on.
    const checked = block.slice(block.indexOf("  doctor_status=0\n"));
    assert.ok(checked.startsWith("  doctor_status=0\n  run_hyperframes doctor || doctor_status=$?\n"), checked);
    assert.ok(!checked.includes("exit"), checked);
    assert.ok(checked.includes('say "doctor ended with status $doctor_status (what it said is above). That does not stop the setup."'), checked);
  });
  it("runs the command line by node and the toolchain's program, each by its absolute path and never through npx, with the variables hyperframes.js gives it that never change (read from childEnv, so that the two cannot drift)", () => {
    const fn = functionOf("run_hyperframes");
    // The program is hyperframes.js's cliPath: in the toolchain, which is in the work folder under the home folder, so its path is
    // absolute. The installer's three lines, expanded, give the very path cliPath gives for a home folder named $HOME.
    const line = (name) => (new RegExp(`\\n${name}="([^"\\n]*)"\\n`).exec(text) || [])[1];
    assert.ok(line("HYPERFRAMES_PROGRAM") && line("TOOLCHAIN") && line("WORK"), "the program, the toolchain and the work folder, in install.sh");
    const expanded = line("HYPERFRAMES_PROGRAM").replace("$TOOLCHAIN", line("TOOLCHAIN")).replace("$WORK", line("WORK")).replace("$HYPERFRAMES_VERSION", PIN.version);
    assert.equal(expanded, cliPath("$HOME"));
    assert.ok(expanded.startsWith("$HOME/"), "under the home folder, so it is absolute");
    // The run: node, then the program, then the arguments as they were given, each quoted whole (the folder has a space in its name).
    assert.ok(fn.includes('"$node" "$HYPERFRAMES_PROGRAM" "$@"'), fn);
    assert.doesNotMatch(fn, /npx/, "never through npx, which would run whatever hyperframes it found first");
    // The variables childEnv gives the command line that are the same whoever the Mac and node are: told apart by asking it twice.
    const asked = (home, lang, node) => childEnv({ base: { HOME: home, LANG: lang }, node });
    const one = asked("/Users/one", "en_US.UTF-8", "/opt/homebrew/bin/node");
    const two = asked("/Users/two", "fr_FR.UTF-8", "/usr/local/bin/node");
    const fixed = Object.entries(one).filter(([name, value]) => two[name] === value);
    assert.ok(fixed.some(([name, value]) => name === "HYPERFRAMES_NO_TELEMETRY" && value === "1"), `telemetry off is among them: ${JSON.stringify(fixed)}`);
    // The command line's own update check, its background install of a newer version and its install of a missing optional package are
    // off too: nothing is installed on a Mac without Jason's yes, and the installer's own runs of the command line are no exception.
    for (const name of ["HYPERFRAMES_NO_UPDATE_CHECK", "HYPERFRAMES_NO_AUTO_INSTALL", "HYPERFRAMES_NO_OPTIONAL_INSTALL"]) {
      assert.ok(fixed.some(([fixedName, value]) => fixedName === name && value === "1"), `${name} is among them: ${JSON.stringify(fixed)}`);
    }
    assert.ok(fixed.length >= 5, JSON.stringify(fixed));
    // Every one is given to the run, as the same value; and node's folder leads the PATH, as childEnv has it, so that it is the node checked.
    for (const [name, value] of fixed) assert.ok(fn.includes(` ${name}=${value} `), `${name}=${value}\n---\n${fn}`);
    assert.ok(fn.includes('env PATH="${node:h}:$PATH" '), fn);
    assert.deepEqual(one.PATH.split(":").slice(0, 1), ["/opt/homebrew/bin"], "childEnv has node's folder first too");
    // It is defined once, and the Chrome's run and the check's go through it alone (the test above).
    assert.equal(text.split("run_hyperframes() {").length - 1, 1, "defined once");
  });
  // The function alone, in zsh, with a stand-in for node that writes down how it was run: no test runs the step, and none runs the pinned
  // command line, whose program here is a path that holds nothing. What this sees is what a read of the text cannot: that a program in a
  // folder with a space in its name (BRIMM Video Work) reaches node whole, that the variables and the PATH arrive, and that node's exit
  // status is the function's, whichever it is.
  it("hands node the program by its whole path, with the variables that never change and node's folder first on the PATH, and gives back node's exit status (the function alone, with a stand-in for node)", { skip: noZsh }, () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-run-hyperframes-")));
    try {
      mkdirSync(join(dir, "bin"));
      mkdirSync(join(dir, "home"));
      const log = join(dir, "log");
      // It ends with 3 for doctor and 0 for anything else, and writes down its arguments one to a line and the few variables.
      writeFileSync(join(dir, "bin", "node"), `#!/bin/sh\n{\n  for a in "$@"; do printf 'arg:%s\\n' "$a"; done\n  printf 'telemetry:%s\\nskills:%s\\nupdates:%s\\nautoinstall:%s\\noptionalinstall:%s\\npath:%s\\nhome:%s\\n' "$HYPERFRAMES_NO_TELEMETRY" "$HYPERFRAMES_SKIP_SKILLS" "$HYPERFRAMES_NO_UPDATE_CHECK" "$HYPERFRAMES_NO_AUTO_INSTALL" "$HYPERFRAMES_NO_OPTIONAL_INSTALL" "$PATH" "$HOME"\n} >> "$STAND_IN_LOG"\ncase "$*" in *" doctor") exit 3 ;; esac\nexit 0\n`);
      chmodSync(join(dir, "bin", "node"), 0o755);
      const program = join(dir, "BRIMM Video Work", ".toolchain", `hyperframes-${PIN.version}`, "node_modules", "hyperframes", "bin", "hyperframes.mjs");
      const script = `set -euo pipefail\nnode=${JSON.stringify(join(dir, "bin", "node"))}\nHYPERFRAMES_PROGRAM=${JSON.stringify(program)}\n${functionOf("run_hyperframes")}run_hyperframes browser ensure\nprint -r -- "ensure: $?"\nended=0\nrun_hyperframes doctor || ended=$?\nprint -r -- "doctor: $ended"\n`;
      // The PATH it is started with holds neither the stand-in's folder nor Homebrew's, so that the stand-in's folder on the PATH it sees
      // can only be the function's doing.
      const r = spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { HOME: join(dir, "home"), PATH: "/usr/bin:/bin", STAND_IN_LOG: log } });
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, "ensure: 0\ndoctor: 3\n", ""]);
      const said = readFileSync(log, "utf8").trimEnd().split("\n");
      const run = (command) => [`arg:${program}`, ...command.map((word) => `arg:${word}`), "telemetry:1", "skills:1", "updates:1", "autoinstall:1", "optionalinstall:1"];
      // Two runs, each handed the program whole and then the arguments, with all five variables (telemetry, the skills download, the
      // update check, the background install and the install of a missing optional package off), and node's folder first on the PATH.
      const paths = said.filter((line) => line.startsWith("path:"));
      assert.equal(paths.length, 2, said.join("\n"));
      for (const path of paths) assert.equal(path, `path:${join(dir, "bin")}:/usr/bin:/bin`);
      assert.deepEqual(said.filter((line) => !line.startsWith("path:")), [...run(["browser", "ensure"]), `home:${join(dir, "home")}`, ...run(["doctor"]), `home:${join(dir, "home")}`]);
      // The program is not run by the stand-in or by anything else, and nothing is made but the log.
      assert.deepEqual(readdirSync(dir).sort(), ["bin", "home", "log"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("names the lock-down check by a title that is a step of the setup guide it sends Jason to, and so does the README", () => {
    const TITLE = "Check that her Claude folder only runs BRIMM Video";
    const guide = readFileSync(new URL("../../docs/setup/sallies-laptop.md", import.meta.url), "utf8");
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    assert.ok(text.includes(`the setup guide's \\"${TITLE}\\", in the Code tab`), "install.sh");
    assert.ok(text.includes("the setup guide (docs/setup/sallies-laptop.md)"), "install.sh");
    assert.ok(readme.includes(`the setup guide's lock-down check, "${TITLE}"`), "README.md");
    // A step of the guide is a numbered line that opens with its title in bold, so a person sent there finds it by that name.
    const steps = [...guide.slice(guide.indexOf("\n## Steps\n")).matchAll(/^\d+\. \*\*([^*]+):\*\*/gm)].map((m) => m[1]);
    assert.ok(steps.includes(TITLE), `no step of docs/setup/sallies-laptop.md is titled "${TITLE}":\n${steps.join("\n")}`);
  });
  it("names the lock-down checks by titles that are steps of the setup guide, for both locks", () => {
    const guide = readFileSync(new URL("../../docs/setup/sallies-laptop.md", import.meta.url), "utf8");
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const STRICT = "Check that her Claude folder only runs BRIMM Video";
    const OPEN = "Check her Claude folder's open lock";
    // The steps: each a numbered line that opens with its title in bold, numbered 1, 2, 3 and on with no gap. Those whose title ends in a
    // colon are the ones the pattern above finds by their titles.
    const steps = guide.slice(guide.indexOf("\n## Steps\n"), guide.indexOf("\n## If something goes wrong\n"));
    const numbers = [...steps.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]));
    assert.deepEqual(numbers, numbers.map((n, i) => i + 1), numbers.join(" "));
    const numberOf = Object.fromEntries([...steps.matchAll(/^(\d+)\. \*\*([^*]+):\*\*/gm)].map((m) => [m[2], Number(m[1])]));
    assert.deepEqual([numberOf[STRICT], numberOf[OPEN]], [9, 10], JSON.stringify(numberOf));
    for (const title of [STRICT, OPEN]) {
      assert.ok(text.includes(`the setup guide's \\"${title}\\", in the Code tab`), `install.sh: ${title}`);
      assert.ok(readme.includes(`"${title}"`), `README.md: ${title}`);
    }
    // The steps after the open-lock check moved on by one, and so did every reference to them.
    assert.equal(numberOf["The first real run"], 11, JSON.stringify(numberOf));
    assert.ok(guide.includes("step 11 is then the first check that 12.3 opens brimm-video's timelines"), "morning check 1");
    assert.ok(guide.includes("8. **A first run:** step 11, with your own test recordings, never her episodes."), "Switching her laptop, item 8");
    assert.doesNotMatch(guide, /\bstep 10 is then|\*\*A first run:\*\* step 10\b|ask it again after step 10\b/);
    // Each "step 9's check again" names the open lock's too.
    const again = [...guide.matchAll(/step 9's check again[^.;:]*/g)].map((m) => m[0]);
    assert.ok(again.length >= 4, again.join("\n"));
    for (const said of again) assert.ok(said.includes("or step 10's, on an open-lock laptop"), said);
  });
  it("has the setup guide's open-lock check name every refusal, every hidden name and every card-free step the design lists", () => {
    const guide = readFileSync(new URL("../../docs/setup/sallies-laptop.md", import.meta.url), "utf8");
    const step = guide.split("\n").find((l) => /^\d+\. \*\*Check her Claude folder's open lock:\*\*/.test(l));
    assert.ok(step, "no step is titled Check her Claude folder's open lock");
    for (const words of ["trust", "`behind`", "`cat`", "`node -e`", "`python3`", "/System/Volumes/Data", "letter case", "`grep -r`", "`rg`", "`find`", "`mdfind`", "`osascript", "`curl`", "`nice`", "`env -u SANDBOX_RUNTIME`", "http://127.0.0.1/", "`printenv`", "HTTP_PROXY", "memory", "side-session-notes", "teachings", "words file",
      "Episodes/0000 Lock check (test)/", "removed afterwards", "never her episodes", "the deploy key", "named owner's check", "no approval card", "every mode the menu offers"]) assert.ok(step.includes(words), words);
    // It opens nothing that the design keeps for later phases, and runs no git pull of its own.
    assert.doesNotMatch(step, /`picture |OpenRouter key|`[^`]*\bgit\b[^`]*\bpull`/);
  });
  it("has the setup guide give Jason the open lock's steps alone, and Sallie hers, and says what each new line of behind means", () => {
    const guide = readFileSync(new URL("../../docs/setup/sallies-laptop.md", import.meta.url), "utf8");
    const section = (heading) => {
      const at = guide.indexOf(`\n## ${heading}`);
      assert.ok(at >= 0, heading);
      const end = guide.indexOf("\n## ", at + 1);
      return guide.slice(at, end < 0 ? undefined : end);
    };
    const jason = section("The open lock (for Jason alone)");
    for (const words of ["Finder's and QuickTime's recent", "memory/", "skills and plugins", "frontend-design", "node tool/settings.js studio --node <node> --zoom", "--lock open", "--web open", "OPEN_LOCK_CLAUDE", 'pull as under "Jason has a newer brimm-video", above', "--user-deny"]) assert.ok(jason.includes(words), words);
    const sallie = section("The open lock (for Sallie)");
    for (const words of ["Zoom recording into her drop folder rather than copy it", "delete Zoom's original", "add this folder", "No sandbox", "`/sandbox`", "`/memory`"]) assert.ok(sallie.includes(words), words);
    const wrong = section("If something goes wrong");
    for (const words of ["sandbox", "Edit(", "additionalDirectories", "--add-dir", "flag", "SessionStart", "plugin", "hooks:", "the workshop holds", "No sandbox", "memory", "looks like a secret", "proxy port", "Claude Code has not trusted this folder yet", "Read deny rule", "This chat holds a session's words", "brimm-video was run inside Claude Code's sandbox", "`/sandbox exclude`", 'choose the one-time "Yes" only']) assert.ok(wrong.includes(words), words);
  });
  // A check agent a setup cut short left behind asks Claude at every login, and nothing on screen says so. So after a real
  // setup, the guide (for her laptop) and the README (for either Mac) have its file looked for, by install.sh's own name for
  // it, and say how to take that one agent away alone: --remove would stop the import's own agent too.
  it("has the setup guide and the README look for a check agent left behind after a real setup, and take that one alone away", () => {
    const guide = readFileSync(new URL("../../docs/setup/sallies-laptop.md", import.meta.url), "utf8");
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const label = (/\nCHECK_LABEL="([^"\n]+)"\n/.exec(text) || [])[1];
    assert.equal(label, "com.thebrimm.claude-check");
    assert.match(text, /\nCHECK_FILE="\$HOME\/Library\/LaunchAgents\/\$CHECK_LABEL\.plist"\n/);
    const file = `~/Library/LaunchAgents/${label}.plist`;
    const look = `\`ls ${file}\``;
    const alone = `\`launchctl bootout gui/$(id -u)/${label}; rm ${file}\``;
    // The guide's step that runs the installer for real: it checks the line the check ends with, then looks for the file.
    const step = guide.split("\n").find((line) => /^\d+\. \*\*/.test(line) && line.includes(`./install.sh --print --machine "Sallie's laptop"`));
    assert.ok(step, "the guide's step that runs the installer");
    assert.ok(text.includes('say "From the background job: '), "install.sh");
    for (const said of ['"From the background job:"', look, "No such file or directory", alone, "not `./install.sh --remove`"])
      assert.ok(step.includes(said), `${said}\n---\n${step}`);
    assert.ok(step.indexOf("without `--print`") < step.indexOf(look), step);
    const setting = readme.split("\n").find((line) => line.startsWith("**Setting a Mac up.**"));
    assert.ok(setting, "README's Setting a Mac up");
    for (const said of [look, alone, "not `--remove`"]) assert.ok(setting.includes(said), `${said}\n---\n${setting}`);
  });
  // A Mac set up with an installer from before the traps can have a check agent that a Ctrl-C left, with no time to stop
  // at, so it asks Claude at every login. A newer brimm-video reaches a Mac by a git pull, which runs no setup and so takes
  // no such agent away. So every git pull in the setup guide, and the README, look for its file after the pull too, and say
  // how to take that one agent away alone.
  it("has every git pull of a newer brimm-video in the setup guide, and the README, look for a check agent left behind, and take that one alone away", () => {
    const guide = readFileSync(new URL("../../docs/setup/sallies-laptop.md", import.meta.url), "utf8");
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const label = "com.thebrimm.claude-check";
    const file = `~/Library/LaunchAgents/${label}.plist`;
    const look = `\`ls ${file}\``;
    const alone = `\`launchctl bootout gui/$(id -u)/${label}; rm ${file}\``;
    // A line pulls when a command in it, between backticks, is a git pull: the Mac Studio's step and the update below.
    const pulls = guide.split("\n").filter((line) => /`[^`]*\bgit\b[^`]*\bpull`/.test(line));
    assert.ok(pulls.length >= 2, pulls.join("\n"));
    assert.ok(pulls.some((line) => line.startsWith('- "Jason has a newer brimm-video"')), pulls.join("\n"));
    for (const line of pulls) {
      for (const said of [look, "No such file or directory", alone, "not `./install.sh --remove`"])
        assert.ok(line.includes(said), `${said}\n---\n${line}`);
      assert.ok(line.indexOf("pull`") < line.indexOf(look), line);
    }
    const setting = readme.split("\n").find((line) => line.startsWith("**Setting a Mac up.**"));
    assert.ok(setting.includes("after a `git pull` of a newer brimm-video"), setting);
    assert.ok(setting.indexOf("after a `git pull` of a newer brimm-video") < setting.indexOf(look), setting);
  });
  it("gives the launch agent the one PATH, and looks for Claude Code along that same PATH", () => {
    // It is this PATH unless another is named in BRIMM_AGENT_PATH, as a test names one.
    assert.match(text, /\nAGENT_PATH="\$\{BRIMM_AGENT_PATH:-\/opt\/homebrew\/bin:\/usr\/local\/bin:\/usr\/bin:\/bin\}"\n/);
    assert.equal(text.split('<dict><key>PATH</key><string>$(xml "$AGENT_PATH")</string></dict>').length - 1, 3);
    assert.match(text, /\n {2}for dir in \$\{\(s\.:\.\)AGENT_PATH\} "\$HOME\/\.local\/bin"; do\n/);
  });
  it("stops its own launch agents when it is asked to stop the watching, and never writes, loads or stops the transcript tool's", () => {
    const stop = text.slice(text.indexOf('if [[ "$mode" == "remove" ]]'), text.indexOf("\nbrew="));
    assert.match(stop, /\n {2}launchctl bootout "gui\/\$\(id -u\)\/\$LABEL" 2>\/dev\/null \|\| true\n {2}rm -f "\$AGENT_FILE"\n/);
    // The transcript tool's agent is named once, and its file is only read, by plutil.
    assert.match(text, /\nTRANSCRIBE_LABEL="com\.thebrimm\.transcribe"\n/);
    const naming = text.split("\n").filter((line) => /TRANSCRIBE_LABEL|com\.thebrimm\.transcribe/.test(line) && !line.startsWith("#"));
    assert.ok(naming.length >= 2, naming.join("\n"));
    for (const line of naming) assert.doesNotMatch(line, /launchctl|rm |> ?"/, line);
    // plutil reads a launch agent's file in two places, both in watched(); two reads are of the app's Info.plist (--app), and its
    // other reads are of what Claude Code says of its sign-in. None reads what settings.js says: that is read as lines.
    const reads = text.split("\n").filter((line) => line.includes("plutil -extract"));
    assert.deepEqual(reads.map((line) => (line.includes('"$file"') ? "agent" : line.includes('"$app/Contents/Info.plist"') ? "app" : / -o - - /.test(line) ? "Claude" : line)), ["agent", "agent", "app", "app", "Claude", "Claude"]);
  });
});

describe("the installer for one of the two Macs (--machine), asked what it would do", { skip: notAMac }, () => {
  /** A folder made for one test that stands for The BRIMM DB in Dropbox, with BRIMM Video in it, and what it holds. */
  function dropbox() {
    // The folder by its real path, as the installer reads it: on a Mac the temp folder is a link into /private.
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    return { dir, root, held: () => readdirSync(dir, { recursive: true }).sort(), done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  it("shows what it would make for this Mac, in Dropbox and on its own disk, and changes nothing", () => {
    const d = dropbox();
    const before = d.held();
    const r = ask("--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    const out = said(r);
    for (const line of [
      "  This Mac:  Mac Studio",
      `  BRIMM Video:  ${d.root}`,
      `  Its drop folder, to make in Dropbox and watch:  ${d.root}/Unedited Video/Mac Studio`,
      `  Its marker there, ${d.root}/Unedited Video/Mac Studio/.brimm-watched-by, saying:  Mac Studio`,
      `  Episodes, to make in Dropbox:  ${d.root}/Episodes`,
      `  The import status files, to make in Dropbox:  ${d.root}/Episodes/.importing`,
      `  The reference folder, to make in Dropbox:  ${d.root}/References`
    ]) assert.ok(out.includes(`\n${line}\n`), `${line}\n---\n${out}`);
    // Final Cut is no part of Studio: no line names it, and no folder for its work is named.
    assert.doesNotMatch(out.split("\n  Kept from Claude")[0], /Final Cut/);
    assert.ok(!out.includes("On this Mac:"), out);
    assert.ok(out.includes(`  This Mac's settings, in <home>/Library/Application Support/BRIMM Video/settings.json:\n{\n  "version": 1,\n  "machine": "Mac Studio",\n  "root": "${d.root}",\n  "checkout": "${dirname(HERE)}"\n}\n`), out);
    changedNothing(r);
    assert.deepEqual(d.held(), before);
    d.done();
  });
  it("has the launch agent watch this Mac's drop folder alone", () => {
    const d = dropbox();
    const r = ask("--print", "--machine", "Sallie's laptop", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.deepEqual(r.agents.map(held), [agent(r, [`${d.root}/Unedited Video/Sallie's laptop`])]);
    d.done();
  });
  it("tells, for her laptop, the tools it finds and the steps by hand, and never prints her email", () => {
    const d = dropbox();
    const r = askWith({ onPath: { "xcode-select": XCODE_HERE, sw_vers: MACOS("27.0.1") } }, "--print", "--machine", "Sallie's laptop", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    const out = said(r);
    for (const line of [
      "  Xcode's command line tools (git, swift):  here already",
      "  Homebrew:  here already",
      "  macOS:  27.0.1",
      "  Claude Code, signed in:  yes (max)",
      "  Claude Code's version:  2.1.296 (her folder's guard needs 2.1.295 or later)",
      "  Sallie's folder for Claude:  ~/BRIMM Video Studio (its CLAUDE.md, its settings that allow only edit.js, its skill, and Pictures/)",
      "  The Claude app's Code tab:  runs its own copy of Claude Code, updated with the app, so the setup guide's \"Check that her Claude folder only runs BRIMM Video\", in the Code tab, is what proves her folder is locked down there",
      "  At the end:  one real call to Claude from the background job (a launch agent of its own, com.thebrimm.claude-check, taken away when it answers or after 90 seconds), to prove that the sign-in her readings use is seen there (the import itself never asks Claude)",
      "  By hand afterwards:  the setup guide (docs/setup/sallies-laptop.md)"
    ]) assert.ok(out.includes(`\n${line}\n`), `${line}\n---\n${out}`);
    // The checks come after the line about swift, in this order: macOS, then the HyperFrames command line, its download's check,
    // its Chrome and its doctor check.
    const at = (line) => out.indexOf(`\n  ${line}`);
    const order = ["Swift", "Xcode's", "Homebrew:", "macOS:", "HyperFrames toolchain:", "Its download is checked:", "Its Chrome:", "Its doctor check:", "Claude Code, signed in:", "Claude Code's version:", "Sallie's folder", "The Claude app's Code tab:", "At the end:", "By hand afterwards:"].map(at);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), out);
    assert.ok(!order.includes(-1), out);
    assert.doesNotMatch(r.out, /sallie@example\.com|The BRIMM"|orgName/);
    // The lock-down check is named by its title, which stays when the guide's steps are numbered again.
    assert.doesNotMatch(readFileSync(INSTALL, "utf8"), /\bstep \d/i);
    changedNothing(r);
    d.done();
  });
  /** What a listing of a home folder that holds only these files says: each file and every folder above it. */
  const listing = (files) => [...new Set(files.flatMap(([path]) => path.split("/").map((_, i, parts) => parts.slice(0, i + 1).join("/"))))].sort();
  /** The files of a folder that holds the command line, as npm leaves them, but for what the options change or take away. */
  const holding = ({ version = PIN.version, integrity = PIN.integrity, lock = true, program = true } = {}) => [
    [`${toolchainDir("")}/node_modules/hyperframes/package.json`, JSON.stringify({ name: "hyperframes", version })],
    ...(program ? [[`${toolchainDir("")}/node_modules/hyperframes/bin/hyperframes.mjs`, "// made for the test\n"]] : []),
    ...(lock ? [[`${toolchainDir("")}/package-lock.json`, integrity === PIN.integrity ? STUDIO_LOCK : lockWith(integrity)]] : [])
  ];
  /** Studio's lock file with the command line's own integrity string changed, or taken out (null). */
  const lockWith = (integrity) => {
    const lock = JSON.parse(STUDIO_LOCK);
    if (integrity === null) delete lock.packages["node_modules/hyperframes"].integrity;
    else lock.packages["node_modules/hyperframes"].integrity = integrity;
    return JSON.stringify(lock, null, 2);
  };
  // HyperFrames is where she edits. Its command line, the version tool/hyperframes.pin.json pins, is
  // kept in a folder of its own for that version (hyperframes.js, toolchainDir). The installer says what it would put there and how
  // the download is checked, and installs nothing: the step itself runs only on Jason's yes, and no test runs it.
  it("names the step that installs the pinned HyperFrames command line, with its version, its folder and Studio's lock file, and says its download is checked against the lock file and the pin's integrity string. It changes nothing", () => {
    const d = dropbox();
    const r = ask("--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    // Where hyperframes.js keeps it: in the work folder, on the Mac's own disk, in a folder named for the version.
    const folder = toolchainDir(r.home);
    assert.equal(folder, `${r.home}/BRIMM Video Work/.toolchain/hyperframes-${PIN.version}`);
    for (const line of [
      `  HyperFrames toolchain:  version ${PIN.version} of its command line (not the app), to install in ${folder} from Studio's lock file, tool/hyperframes-lock/${PIN.version}/package-lock.json, with npm ci, none of the package's own scripts run`,
      `  Its download is checked:  every part against its integrity string in Studio's lock file, and the command line itself against the pin's, ${PIN.integrity}, in tool/hyperframes.pin.json. If any differs, the install stops, says so, and takes that folder away again`
    ]) assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
    // They are the pin's own version and string, and not GSAP's, which are nested in the pin file.
    assert.ok(!r.out.includes(PIN.gsap.version) && !r.out.includes(PIN.gsap.integrity), r.out);
    // Final Cut Pro is not looked for, and not named.
    assert.doesNotMatch(r.out, /Final Cut/);
    changedNothing(r);
    // A folder watched on its own, without --machine, is not given the command line, and says nothing of it.
    const plain = ask("--print", "/Volumes/Work/Unedited video");
    assert.equal(plain.status, 0, plain.err);
    assert.doesNotMatch(plain.out, /HyperFrames|toolchain/);
    changedNothing(plain);
    d.done();
  });
  // The command line renders with a Chrome of its own. Its `browser ensure` finds the pinned one in the cache folder the command line keeps
  // it in, or fetches it there once; its `doctor` is its check of the Mac. The installer says both, with where the Chrome is kept, once
  // the command line is in place, and runs neither: the steps themselves run only on Jason's yes, and no test runs them.
  it("names the step that has the command line find or fetch its Chrome, and where it keeps it, and its doctor check that follows, right after the lines about the command line. It changes nothing", () => {
    const d = dropbox();
    const r = ask("--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    // Where the command line keeps it: in the home folder's cache, on the Mac's own disk, and never in Dropbox or in BRIMM Video Work.
    const kept = `${r.home}/.cache/hyperframes/chrome`;
    for (const line of [CHROME(kept), DOCTOR]) assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
    // They come after the lines about the command line itself and before the ones about Claude Code.
    const at = (label) => r.out.indexOf(`\n  ${label}`);
    const order = ["HyperFrames toolchain:", "Its download is checked:", "Its Chrome:", "Its doctor check:", "Claude Code, signed in:"].map(at);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), r.out);
    assert.ok(!order.includes(-1), r.out);
    // Only said: the Chrome is not asked for and doctor is not run, so nothing is made, in the home folder or anywhere else.
    changedNothing(r);
    // A folder watched on its own, without --machine, is given neither, and says nothing of them.
    const plain = ask("--print", "/Volumes/Work/Unedited video");
    assert.equal(plain.status, 0, plain.err);
    assert.doesNotMatch(plain.out, /Chrome|doctor/);
    changedNothing(plain);
    d.done();
  });
  it("says the same of the Chrome and the check when the command line is here already, and when this Mac has no node to read it with, and runs nothing of it", () => {
    const d = dropbox();
    // A program that would leave a file in the home folder if node ran it: a print that ran the command line would show in what is left.
    const files = holding().map(([path, body]) => (path.endsWith("/bin/hyperframes.mjs") ? [path, 'import { writeFileSync } from "node:fs";\nwriteFileSync(`${process.env.HOME}/ran-by-the-command-line`, "ran");\n'] : [path, body]));
    for (const [what, options] of [["here already", { files }], ["here already, and no node", { files, bare: true }]]) {
      const r = askWith(options, "--print", "--machine", "Mac Studio", d.root);
      assert.equal(r.status, 0, `${what}: ${r.err}${r.out}`);
      // With node the lock file is read, and the command line is here already; without it nothing can be read, so it is to install.
      assert.match(r.out, options.bare ? /\n {2}HyperFrames toolchain: {2}[^\n]*to install in / : /\n {2}HyperFrames toolchain: {2}[^\n]*here already in /, what);
      for (const line of [CHROME(`${r.home}/.cache/hyperframes/chrome`), DOCTOR]) assert.ok(r.out.includes(`\n${line}\n`), `${what}\n${line}\n---\n${r.out}`);
      assert.deepEqual([r.left, r.ran], [listing(files), ""], what);
    }
    d.done();
  });
  // The working copy of an HDR video (tool/workcopy.js, an iPhone records HDR by default) is made by VideoToolbox: ffmpeg decodes it with
  // the videotoolbox hwaccel and sizes it and makes its colour BT.709 with the scale_vt filter. A Mac whose ffmpeg has neither refuses
  // every HDR video, so the installer says whether this Mac's has both. It only asks ffmpeg for the two lists the working copy reads,
  // which change nothing, and a stand-in for ffmpeg here answers them.
  describe("whether this Mac's ffmpeg can make an HDR video standard", () => {
    const VT = "Hardware acceleration methods:\nvideotoolbox\n";
    /** The filters ffmpeg lists, as ffmpeg 9.0.2 on the Mac Studio prints them (two characters of flags), with the ones given. */
    const FILTERS = (...names) => `Filters:\n  T.. = Timeline support\n  .S. = Slice threading\n  A = Audio input/output\n  V = Video input/output\n  ------\n TS colorspace        V->V       Convert between colorspaces.\n${names.map((name) => ` .. ${name.padEnd(17)} V->V       Scale Videotoolbox frames\n`).join("")} .S tonemap           V->V       Conversion to/from different dynamic ranges.\n`;
    const HDR = "  HDR video:  ";
    const CAN = (version = "ffmpeg version 9.0.2") => `${HDR}this Mac's ffmpeg (${version}) can make an HDR video standard, which an iPhone's clip is by default: it has the videotoolbox hwaccel and the scale_vt filter that the working copy needs for it`;
    const CANNOT = (missing, version = "ffmpeg version 9.0.2") => `${HDR}this Mac's ffmpeg (${version}) cannot make an HDR video standard, which an iPhone's clip is by default, so the working copy refuses every one: it has ${missing}. Jason: brew upgrade ffmpeg, which builds VideoToolbox in, or the clip is recorded in standard colour`;
    /** Ask for one of the two Macs, with a stand-in for ffmpeg that says what `ffmpegSays` says. */
    const withFfmpeg = (ffmpegSays) => {
      const d = dropbox();
      const r = askWith({ ffmpegSays }, "--print", "--machine", "Mac Studio", d.root);
      d.done();
      assert.equal(r.status, 0, r.err + r.out);
      return r;
    };
    it("says it can when ffmpeg lists the videotoolbox hwaccel and the scale_vt filter, with the version of ffmpeg, and changes nothing", () => {
      const r = withFfmpeg({ hwaccels: VT, filters: FILTERS("scale_vt") });
      assert.ok(r.out.includes(`\n${CAN()}\n`), r.out);
      // It asked ffmpeg for its two lists and its version, and for nothing that makes or changes anything.
      assert.deepEqual(r.asked.trim().split("\n"), ["-nostdin -hide_banner -hwaccels", "-nostdin -hide_banner -filters", "-nostdin -hide_banner -version"]);
      changedNothing(r);
    });
    it("says what is missing when it cannot: the hwaccel, the filter, or both, and that the working copy then refuses every HDR video", () => {
      for (const [says, missing] of [
        [{ hwaccels: VT, filters: FILTERS("scale_vaapi", "scale_cuda", "transpose_vt") }, "no scale_vt filter"],
        [{ hwaccels: "Hardware acceleration methods:\nvaapi\ncuda\n", filters: FILTERS("scale_vt") }, "no videotoolbox hwaccel"],
        [{ hwaccels: "Hardware acceleration methods:\n", filters: FILTERS() }, "no videotoolbox hwaccel and no scale_vt filter"]
      ]) {
        const r = withFfmpeg(says);
        assert.ok(r.out.includes(`\n${CANNOT(missing)}\n`), `${missing}\n---\n${r.out}`);
        assert.doesNotMatch(r.out, /can make an HDR video standard/);
        changedNothing(r);
      }
    });
    it("reads the lists as the working copy does, so the two cannot differ: the whole name of each, in either width of the column of flags", () => {
      const three = " .S. scale_vt          V->V       Scale Videotoolbox frames\n";
      const listings = [
        [VT, FILTERS("scale_vt")],
        [VT, `Filters:\n${three}`],
        [VT, FILTERS("scale_vaapi")],
        [VT, "Filters:\n .. fps               V->V       Applies scale_vt to nothing.\n"],
        [VT, "Filters:\n  T.. = Timeline support\n"],
        ["Hardware acceleration methods:\nvideotoolbox_x\n", FILTERS("scale_vt")],
        ["Hardware acceleration methods:\n  videotoolbox\n\n", FILTERS("scale_vt")],
        ["Hardware acceleration methods:\n", FILTERS("scale_vt")],
        ["", ""]
      ];
      for (const [hwaccels, filters] of listings) {
        const r = withFfmpeg({ hwaccels, filters });
        const can = hasFilters(filters, ["scale_vt"]) && hasHwaccel(hwaccels, "videotoolbox");
        assert.equal(r.out.includes("can make an HDR video standard"), can, JSON.stringify({ hwaccels, filters }));
        assert.equal(r.out.includes("cannot make an HDR video standard"), !can, JSON.stringify({ hwaccels, filters }));
      }
    });
    it("says it is looked at once ffmpeg is installed, when ffmpeg is not here", () => {
      const d = dropbox();
      const r = askWith({ bare: true }, "--print", "--machine", "Mac Studio", d.root);
      d.done();
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(r.out.includes(`\n${HDR}ffmpeg is not here yet, so whether it can make an HDR video standard is looked at once it is installed: the working copy refuses an HDR video on a Mac whose ffmpeg cannot\n`), r.out);
      assert.doesNotMatch(r.out, /can make an HDR video standard\b.*videotoolbox/);
    });
    it("comes after the line about the Mac's macOS, and before the HyperFrames command line's, and only for one of the two Macs", () => {
      const r = withFfmpeg({ hwaccels: VT, filters: FILTERS("scale_vt") });
      const at = (line) => r.out.indexOf(`\n  ${line}`);
      const order = ["Homebrew:", "macOS:", "HDR video:", "HyperFrames toolchain:"].map(at);
      assert.deepEqual(order, [...order].sort((a, b) => a - b), r.out);
      assert.ok(!order.includes(-1), r.out);
      assert.match(r.out, /\n {2}macOS: {2}[^\n]*\n {2}HDR video:/);
      // A folder watched on its own, without --machine, says nothing of it, and asks ffmpeg nothing.
      const plain = askWith({ ffmpegSays: { hwaccels: VT, filters: FILTERS("scale_vt") } }, "--print", "/Volumes/Work/Unedited video");
      assert.equal(plain.status, 0, plain.err);
      assert.doesNotMatch(plain.out, /HDR video/);
      assert.equal(plain.asked, "");
      changedNothing(plain);
    });
    it("leaves ffmpeg's own words out of what it says, and the lists with them: only whether each is there", () => {
      const r = withFfmpeg({ hwaccels: VT, filters: FILTERS("scale_vt") });
      assert.doesNotMatch(r.out, /Scale Videotoolbox frames|Timeline support|Conversion to\/from|Hardware acceleration methods/);
    });
  });
  it("says the HyperFrames command line is here already, and leaves it, only when its folder holds the pinned version and its lock file is Studio's own: the pinned version with another lock file is installed again, once, and anything less is to install", () => {
    const d = dropbox();
    const dir = toolchainDir("");
    const line = (how) => `  HyperFrames toolchain:  version ${PIN.version} of its command line (not the app), ${how}`;
    const LOCK = `tool/hyperframes-lock/${PIN.version}/package-lock.json`;
    const ALREADY = (folder) => line(`here already in ${folder}, and its lock file there is Studio's own, ${LOCK}, so it is left as it is`);
    const AGAIN = (folder) => line(`here in ${folder}, but its lock file there is not Studio's own, ${LOCK}, so it is installed again, once, from Studio's lock file with npm ci, none of the package's own scripts run`);
    const TO_INSTALL = (folder) => line(`to install in ${folder} from Studio's lock file, ${LOCK}, with npm ci, none of the package's own scripts run`);
    const checked = "\n  Its download is checked:  every part against its integrity string in Studio's lock file, and the command line itself against the pin's, ";
    const right = holding();
    const r = askWith({ files: right }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.ok(r.out.includes(`\n${ALREADY(toolchainDir(r.home))}\n`), r.out);
    // It has nothing to download, so it checks nothing and installs nothing, and leaves the folder as it was.
    assert.doesNotMatch(r.out, /to install in|installed again|Its download is checked/);
    assert.deepEqual([r.left, r.ran], [listing(right), ""]);
    const WRONG = `sha512-${"A".repeat(86)}==`;
    for (const [what, files, how] of [
      ["another integrity string in the lock file", holding({ integrity: WRONG }), AGAIN],
      ["none in the lock file", holding({ integrity: null }), AGAIN],
      ["none in the lock file's entry for it", [...holding({ lock: false }), [`${dir}/package-lock.json`, JSON.stringify({ lockfileVersion: 3, packages: { "node_modules/hyperframes": { version: PIN.version } } })]], AGAIN],
      ["a lock file npm install left, with the pin's integrity string", [...holding({ lock: false }), [`${dir}/package-lock.json`, JSON.stringify({ lockfileVersion: 3, packages: { "": {}, "node_modules/hyperframes": { version: PIN.version, integrity: PIN.integrity } } })]], AGAIN],
      ["Studio's own lock file, written out again in another shape", [...holding({ lock: false }), [`${dir}/package-lock.json`, JSON.stringify(JSON.parse(STUDIO_LOCK))]], AGAIN],
      ["a string that holds an escape, which is never repeated", holding({ integrity: `\u001b[31m${PIN.integrity}` }), AGAIN],
      ["another version installed", holding({ version: "0.8.207" }), TO_INSTALL],
      ["no lock file", holding({ lock: false }), AGAIN],
      ["no program", holding({ program: false }), TO_INSTALL],
      ["a lock file that is not JSON", [...holding({ lock: false }), [`${dir}/package-lock.json`, "not JSON"]], AGAIN]
    ]) {
      const s = askWith({ files }, "--print", "--machine", "Mac Studio", d.root);
      assert.equal(s.status, 0, `${what}: ${s.err}${s.out}`);
      const folder = toolchainDir(s.home);
      assert.ok(s.out.includes(`\n${how(folder)}${checked}${PIN.integrity}, in tool/hyperframes.pin.json.`), `${what}\n---\n${s.out}`);
      assert.doesNotMatch(s.out, /here already in|\u001b/, what);
      // Only said: what is there is read, and none of it is changed.
      assert.deepEqual([s.left, s.ran], [listing(files), ""], what);
    }
    // A Mac with no node cannot read the lock file, so it says the command line is to install there, whatever the folder holds.
    const bare = askWith({ bare: true, files: right }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(bare.status, 0, bare.err + bare.out);
    assert.ok(bare.out.includes(`\n${TO_INSTALL(toolchainDir(bare.home))}\n`), bare.out);
    d.done();
  });
  // The pin is read from tool/hyperframes.pin.json by sed, as the Claude Code version the open lock was checked on is read from
  // studio.js, so that a Mac with no node yet can say what it would install. A pin read as nothing would name no folder and no version,
  // and npm would be asked for hyperframes@, which is whichever is newest: so the installer refuses first, as it does for settings.
  it("refuses, before it changes anything, a pin it cannot read a version and the registry's integrity string from, rather than ask npm for whichever version is newest", () => {
    const d = dropbox();
    const copy = realpathSync(mkdtempSync(join(tmpdir(), "brimm-checkout-")));
    const tool = join(copy, "BRIMM video", "tool");
    cpSync(HERE, tool, { recursive: true, filter: (src) => src !== join(HERE, "tests") });
    const pin = join(tool, "hyperframes.pin.json");
    const WHY = "The pin of the HyperFrames command line, tool/hyperframes.pin.json, does not hold a version like 0.8.208 and the registry's integrity string for it, so the installer changed nothing.\n\nNothing was changed.\n";
    const pinned = (more) => JSON.stringify({ version: PIN.version, integrity: PIN.integrity, ...more }, null, 2);
    try {
      for (const [what, text] of [
        ["no pin file", null],
        ["an empty one", ""],
        ["one that is not JSON", "version 0.8.208"],
        ["only GSAP's version and string, nested in it", JSON.stringify({ gsap: PIN.gsap }, null, 2)],
        ["a version that is a name", pinned({ version: "latest" })],
        ["a version with a range in it", pinned({ version: "^0.8.208" })],
        ["a string cut short", pinned({ integrity: PIN.integrity.slice(0, 40) })],
        ["a string that is not sha512's", pinned({ integrity: PIN.integrity.replace("sha512-", "sha1-") })]
      ]) {
        if (text === null) rmSync(pin, { force: true });
        else writeFileSync(pin, text);
        const r = askWith({ install: join(tool, "install.sh") }, "--print", "--machine", "Mac Studio", d.root);
        assert.deepEqual([r.status, r.out], [2, WHY], what);
        assert.deepEqual([r.left, r.ran], [[], ""], what);
      }
      // The pin put back as it is, the same copy of the installer goes ahead.
      writeFileSync(pin, readFileSync(join(HERE, "hyperframes.pin.json")));
      const fine = askWith({ install: join(tool, "install.sh") }, "--print", "--machine", "Mac Studio", d.root);
      assert.equal(fine.status, 0, fine.err + fine.out);
      assert.ok(fine.out.includes(`version ${PIN.version} of its command line`), fine.out);
    } finally {
      rmSync(copy, { recursive: true, force: true });
      d.done();
    }
  });
  // Studio's own lock files for the pinned version (tool/hyperframes-lock/<version>) are what npm ci installs from: without both, npm
  // would have nothing to install, so the installer refuses first, as it does for a pin it cannot read.
  it("refuses, before it changes anything, a checkout without Studio's package.json and lock file for the pinned version", () => {
    const d = dropbox();
    const copy = realpathSync(mkdtempSync(join(tmpdir(), "brimm-checkout-")));
    const tool = join(copy, "BRIMM video", "tool");
    cpSync(HERE, tool, { recursive: true, filter: (src) => src !== join(HERE, "tests") });
    const lock = join(tool, "hyperframes-lock", PIN.version);
    const WHY = `Studio's lock files for the HyperFrames command line, tool/hyperframes-lock/${PIN.version}/package.json and package-lock.json, are not both there, so the installer changed nothing.\n\nNothing was changed.\n`;
    try {
      for (const file of ["package-lock.json", "package.json"]) {
        const kept = readFileSync(join(lock, file));
        rmSync(join(lock, file));
        const r = askWith({ install: join(tool, "install.sh") }, "--print", "--machine", "Mac Studio", d.root);
        assert.deepEqual([r.status, r.out], [2, WHY], file);
        assert.deepEqual([r.left, r.ran], [[], ""], file);
        writeFileSync(join(lock, file), kept);
      }
      const fine = askWith({ install: join(tool, "install.sh") }, "--print", "--machine", "Mac Studio", d.root);
      assert.equal(fine.status, 0, fine.err + fine.out);
    } finally {
      rmSync(copy, { recursive: true, force: true });
      d.done();
    }
  });
  // The Code tab runs the Claude app's own copy of Claude Code, not the Terminal's, and the app keeps each copy in a folder named
  // for its version, running the newest (2026-10-25, on the Mac Studio). The installer says which that is, and whether her folder's
  // guard can rest on it; only the Terminal's decides whether her folder is written, and /status in the Code tab proves it.
  it("says the newest copy of Claude Code the Claude app keeps, which its Code tab runs, and whether her folder's guard can rest on it", () => {
    const copy = (v) => `Library/Application Support/Claude/claude-code/${v}/a93ded4b1b47/claude.app/Contents/MacOS/claude`;
    const line = (rest) => `  The Claude app's own Claude Code:  ${rest}`;
    const cases = [
      [[], line("no copy found here (in ~/Library/Application Support/Claude/claude-code), so only /status in the Code tab can say its version")],
      [["2.1.304", "2.1.308", "2.1.40"], line("2.1.308, the newest copy the app keeps here (her folder's guard needs 2.1.295 or later; /status in the Code tab says which copy runs)")],
      [["2.1.200", "notes"], line("2.1.200, the newest copy the app keeps here, older than the 2.1.295 her folder's guard needs: on it the guard could let a call through. In the app, choose Claude > Check for Updates, then check /status in the Code tab")]
    ];
    for (const [versions, expected] of cases) {
      const d = dropbox();
      const r = askWith({ files: versions.map(copy), onPath: { "xcode-select": XCODE_HERE, sw_vers: MACOS("27.0.1") } }, "--print", "--machine", "Sallie's laptop", d.root);
      assert.equal(r.status, 0, r.err + r.out);
      const out = said(r);
      assert.ok(out.includes(`\n${expected}\n`), `${expected}\n---\n${out}`);
      assert.ok(out.indexOf("\n  The Claude app's Code tab:") < out.indexOf("\n  The Claude app's own Claude Code:"), out);
      // Her folder is written, or not, by the Terminal's version alone, as before: this line only says.
      assert.ok(out.includes("\n  Claude Code's version:  2.1.296 (her folder's guard needs 2.1.295 or later)\n"), out);
      assert.match(r.out, /\nNothing was changed\.\n$/);
      d.done();
    }
  });
  it("with --rules-only, asks Claude nothing at the end of the setup either, so nothing leaves this Mac", () => {
    const d = dropbox();
    const r = askWith({ onPath: { "xcode-select": XCODE_HERE, sw_vers: MACOS("27.0.1") } }, "--print", "--machine", "Sallie's laptop", "--rules-only", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.doesNotMatch(r.out, /\n {2}At the end:/);
    assert.ok(r.out.includes("\n  Claude, to read a video once its person has said what it is:  not asked (--rules-only: no reading is made in folder mode, and with --machine readings are off), so nothing leaves this Mac\n"), r.out);
    // Her folder for Claude is still written, so Claude Code's sign-in and version are still told.
    assert.ok(r.out.includes("\n  Claude Code's version:  2.1.296 (her folder's guard needs 2.1.295 or later)\n"), r.out);
    changedNothing(r);
    d.done();
  });
  it("names a check agent an earlier setup left behind, which it takes away first, with --rules-only and with no Claude Code too, and changes nothing", () => {
    const d = dropbox();
    const installed = { "com.thebrimm.claude-check": "made by an earlier setup" };
    const LEFT_LINE = (r) => `\n  Left behind by an earlier setup:  its check of Claude, com.thebrimm.claude-check, at ${r.home}/Library/LaunchAgents/com.thebrimm.claude-check.plist. launchd runs it at every login, so this setup takes it away first\n`;
    for (const [how, given, more] of [["a setup that makes the check", {}, []], ["--rules-only", {}, ["--rules-only"]], ["no Claude Code", { claude: null, agentPath: NOWHERE_ELSE }, []]]) {
      const r = askWith({ installed, ...given }, "--print", "--machine", "Sallie's laptop", ...more, d.root);
      assert.equal(r.status, 0, `${how}: ${r.err}${r.out}`);
      assert.ok(r.out.includes(LEFT_LINE(r)), `${how}\n---\n${r.out}`);
      assert.deepEqual([r.kept, r.ran], [installed, ""], how);
      // And when there is none, it says nothing of one.
      const none = askWith(given, "--print", "--machine", "Sallie's laptop", ...more, d.root);
      assert.doesNotMatch(none.out, /Left behind/, how);
    }
    d.done();
  });
  it("says how to get Homebrew, Xcode's tools and Claude's sign-in when they are missing, and says nothing of Final Cut or of a macOS it needs", () => {
    const d = dropbox();
    const r = askWith({ bare: true, claude: '{"loggedIn":false}', onPath: { "xcode-select": XCODE_MISSING, sw_vers: MACOS("26.5") } }, "--print", "--machine", "Sallie's laptop", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    for (const line of [
      "  Xcode's command line tools (git, swift):  not here. Jason runs: xcode-select --install",
      '  Homebrew:  not here. In Terminal, Sallie runs this (it asks for her password, which she types herself): /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
      "  macOS:  26.5",
      "  Claude Code, signed in:  no. In Terminal, run: claude auth login (Sallie signs in to her own Claude account in the browser; signing in to the Claude app does not sign in this command), then run this again.",
      "  Programs to install with Homebrew:  ffmpeg whisper-cpp node"
    ]) assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
    assert.doesNotMatch(r.out, /Final Cut|App Store/);
    changedNothing(r);
    d.done();
  });
  it("says when Claude Code is older than her folder's guard needs, or its version cannot be read, or it is not here: the install then does not write her folder", () => {
    const d = dropbox();
    for (const [given, line] of [
      [{ claudeVersion: "2.1.290 (Claude Code)" }, "  Claude Code's version:  2.1.290, older than the 2.1.295 her folder's guard needs: on it the guard could let a call through. In Terminal: claude update, then run this again. Until then the install does not write her folder for Claude."],
      [{ claudeVersion: "2.0.9" }, "  Claude Code's version:  2.0.9, older than the 2.1.295 her folder's guard needs: on it the guard could let a call through. In Terminal: claude update, then run this again. Until then the install does not write her folder for Claude."],
      [{ claudeVersion: "unknown" }, "  Claude Code's version:  could not be read (claude --version), so the install does not write her folder for Claude."],
      [{ claude: null, agentPath: NOWHERE_ELSE }, "  Claude Code's version:  not here, so the install does not write her folder for Claude until it is."]
    ]) {
      const r = askWith({ onPath: { "xcode-select": XCODE_HERE }, ...given }, "--print", "--machine", "Sallie's laptop", d.root);
      assert.equal(r.status, 0, r.out);
      assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
      // It says what to run, and runs none of it.
      assert.equal(r.ran, "", line);
    }
    const newer = askWith({ claudeVersion: "2.2.0 (Claude Code)" }, "--print", "--machine", "Sallie's laptop", d.root);
    assert.ok(newer.out.includes("\n  Claude Code's version:  2.2.0 (her folder's guard needs 2.1.295 or later)\n"), newer.out);
    d.done();
  });
  it("goes on to the end when a check fails: macOS and Claude Code's version each unreadable, and Xcode's tools missing", () => {
    const d = dropbox();
    const r = askWith({ onPath: { "xcode-select": XCODE_MISSING, sw_vers: "exit 1\n" }, claudeVersion: "", versionExit: 3, claude: '{"loggedIn":false}' }, "--print", "--machine", "Sallie's laptop", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    for (const line of [
      "  Xcode's command line tools (git, swift):  not here. Jason runs: xcode-select --install",
      "  macOS:  could not be read",
      "  Claude Code, signed in:  no. In Terminal, run: claude auth login (Sallie signs in to her own Claude account in the browser; signing in to the Claude app does not sign in this command), then run this again.",
      "  Claude Code's version:  could not be read (claude --version), so the install does not write her folder for Claude."
    ]) assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
    changedNothing(r);
    d.done();
  });
  it("writes nothing from this Mac's settings when it only prints, her folder for Claude among them", () => {
    const d = dropbox();
    const r = askWith({ settings: { machine: "Sallie's laptop", root: d.root, checkout: dirname(HERE) } }, "--print", "--machine", "Sallie's laptop", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.deepEqual(r.left.filter((n) => n.startsWith("BRIMM Video Studio")), []);
    assert.equal(r.ran, "");
    d.done();
  });
  it("says when Claude Code's answer about its sign-in cannot be read", () => {
    const d = dropbox();
    const r = askWith({ claude: "not JSON", onPath: { "xcode-select": XCODE_HERE } }, "--print", "--machine", "Sallie's laptop", d.root);
    assert.ok(r.out.includes("\n  Claude Code, signed in:  could not be checked (claude auth status said nothing that could be read)\n"), r.out);
    d.done();
  });
  it("says which Claude model reads each plan", () => {
    const d = dropbox();
    const r = askWith({ programs: [".local/bin/claude"] }, "--print", "--machine", "Mac Studio", d.root);
    assert.ok(r.out.includes("\n  Claude model, named in unedited.js:  claude-opus-5-5\n"), r.out);
    d.done();
  });
  it("refuses a drop folder another Mac's marker names", () => {
    const d = dropbox();
    const drop = join(d.root, "Unedited Video", "Mac Studio");
    mkdirSync(drop, { recursive: true });
    writeFileSync(join(drop, ".brimm-watched-by"), "Sallie's laptop\n");
    const r = ask("--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 2);
    assert.match(r.out, /^The folder .*\/Unedited Video\/Mac Studio is watched by Sallie's laptop already\. A drop folder is watched by one Mac only\.\n$/);
    const mine = ask("--print", "--machine", "Sallie's laptop", d.root);
    assert.equal(mine.status, 0, mine.out);
    d.done();
  });
  it("refuses BRIMM Video inside a folder the transcript tool watches, which would be woken by every change", () => {
    const d = dropbox();
    const r = askOn({ "com.thebrimm.transcribe": transcriptAgent([join(d.dir, "The BRIMM DB")]) }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 2);
    assert.match(r.out, /^BRIMM Video must not be inside a folder the transcript tool watches: .* is inside .*The BRIMM DB, which com\.thebrimm\.transcribe watches\. Put it beside BRIMM VIDEO Transfer\.\n$/);
    d.done();
  });
  it("refuses a name a Mac cannot have, and a folder that is not BRIMM Video", () => {
    const d = dropbox();
    for (const [args, why] of [
      [["--machine", "Mac: Studio", d.root], "A Mac's name cannot hold any of / \\ : * ? \" < > |, a control character, or a space or a dot at its start, and can be 40 characters long at most: Mac: Studio"],
      [["--machine", " Mac Studio", d.root], "A Mac's name cannot hold any of / \\ : * ? \" < > |, a control character, or a space or a dot at its start, and can be 40 characters long at most:  Mac Studio"],
      [["--machine", "", d.root], "Name this Mac: --machine \"Mac Studio\" or --machine \"Sallie's laptop\"."],
      [["--machine", "Mac Studio", d.dir], `The folder for --machine is BRIMM Video, in The BRIMM DB in Dropbox, and this is not: ${d.dir}`]
    ]) {
      const r = ask("--print", ...args);
      assert.deepEqual([r.status, r.out], [2, `${why}\n`], args.join(" "));
    }
    d.done();
  });
  it("says how it is used when --machine has no folder, or more than one", () => {
    const d = dropbox();
    for (const args of [["--machine", "Mac Studio"], ["--machine", "Mac Studio", d.root, d.root + " 2"]]) {
      const r = ask("--print", ...args);
      assert.deepEqual([r.status, r.out], [2, 'With --machine, name the one folder BRIMM Video: ./install.sh --machine "Mac Studio" "<path to BRIMM Video>"\n'], args.join(" "));
    }
    d.done();
  });
});

describe("what the final review found in the installer", { skip: notAMac }, () => {
  it("refuses an option where the Mac's name should be, so --machine --print is never taken for a name", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    const r = ask("--machine", "--print", root);
    assert.deepEqual([r.status, r.out], [2, "Name this Mac after --machine, as --machine \"Mac Studio\": --print is an option, not a name.\n"]);
    assert.deepEqual([r.left, r.ran], [[], ""]);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("the drop folder kept on the Mac (--machine)", { skip: notAMac }, () => {
  it("7b. says to mark the drop folder Make available offline in Finder, once, so a video from another device comes down at once", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    const r = ask("--print", "--machine", "Mac Studio", root);
    assert.ok(r.out.includes(`\n  Once, in Finder:  Control-click ${root}/Unedited Video/Mac Studio and choose Make available offline, so that a video dropped there from another device is brought down at once\n`), r.out);
    const text = readFileSync(INSTALL, "utf8");
    const closing = text.slice(text.lastIndexOf("launchctl bootstrap"));
    assert.ok(closing.includes('say "Once, in Finder: Control-click that folder and choose Make available offline, so that a video dropped there from'), closing);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("the drop folder the installer switches (--machine, --drop), asked what it would do", { skip: notAMac }, () => {
  const ADVICE = "Deal with each first (for example, try a failed import again with retry, or take the video out of the old folder), then run this again.";
  /** A folder made for one test that stands for BRIMM Video in Dropbox. `old` and `drop` make this Mac's folders in it. */
  function box() {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    const folder = (parent, machine = "Mac Studio") => {
      mkdirSync(join(root, parent, machine), { recursive: true });
      return join(root, parent, machine);
    };
    const status = (video, more = {}, machine = "Mac Studio") => {
      mkdirSync(join(root, "Episodes", ".importing"), { recursive: true });
      writeFileSync(join(root, "Episodes", ".importing", `${video} (${machine}) 1.json`), JSON.stringify({ version: 1, machine, pid: 4242, video, bytes: 5, seconds: 120, step: "Making the rough cut", at: "2026-10-23T09:00:00-04:00", ...more }));
    };
    return { dir, root, folder, status, held: () => readdirSync(dir, { recursive: true }).sort(), mine: (more = {}) => ({ machine: "Mac Studio", root, checkout: dirname(HERE), ...more }), done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  /** The settings the installer shows, as it says it would write them. */
  const shown = (r) => JSON.parse(/settings\.json:\n(\{[\s\S]*?\n\})\n/.exec(r.out)[1]);
  /** What is in the home folder of a Mac that was given settings, and nothing more. */
  const SETTINGS_LEFT = ["Library", "Library/Application Support", "Library/Application Support/BRIMM Video", "Library/Application Support/BRIMM Video/settings.json"];
  /** The run was refused by these lines, ended with 2, and changed nothing: the home folder holds the settings it was given, if any. */
  const refusedWith = (r, lines, given = false) => {
    assert.deepEqual([r.status, r.out], [2, `${lines.join("\n")}\n\nNothing was changed.\n`], r.out);
    assert.deepEqual([r.agents, r.left, r.ran], [[], given ? SETTINGS_LEFT : [], ""]);
  };

  it("--drop Drop shows Drop/<this Mac> as the folder it would make, mark and watch, writes drop in the settings, and says the old one is left as it is", () => {
    const d = box();
    const old = d.folder("Unedited Video");
    const before = d.held();
    const r = ask("--print", "--machine", "Mac Studio", "--drop", "Drop", "--handoff", "2", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    const out = said(r);
    for (const line of [
      `  Its drop folder, to make in Dropbox and watch:  ${d.root}/Drop/Mac Studio`,
      `  Its marker there, ${d.root}/Drop/Mac Studio/.brimm-watched-by, saying:  Mac Studio`,
      // What the check found, and what Jason does: he checks it is still empty before he deletes it, as the closing line says.
      `  The old drop folder:  ${old}, no longer watched once this is done, and left as it is. The check found no video in it now. Jason checks it is still empty, then deletes it by hand, so that no video is dropped there by habit: a video there is never imported`,
      `  Once, in Finder:  Control-click ${d.root}/Drop/Mac Studio and choose Make available offline, so that a video dropped there from another device is brought down at once`
    ]) assert.ok(out.includes(`\n${line}\n`), `${line}\n---\n${out}`);
    assert.deepEqual(shown(r), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), handoffVersion: 2, drop: "Drop" });
    assert.deepEqual(r.agents.map(held), [agent(r, [`${d.root}/Drop/Mac Studio`])]);
    changedNothing(r);
    assert.deepEqual(d.held(), before);
    d.done();
  });
  // The import is always the light one: the installer says so whatever the settings say, and ends by saying to ask Claude what is waiting.
  const LIGHT_SENT = "  Sent to Claude:  nothing when a video is dropped, since this Mac's import is the light one. Claude reads a video only once its person has said what it is, on the Claude account signed in on this Mac, and never a session's file name. The video and its sound never leave it. To send nothing: --rules-only";
  it("says, whatever the settings say of the import, that nothing is sent to Claude when a video is dropped", () => {
    const d = box();
    for (const [settings, args] of [[undefined, []], [undefined, ["--import", "light"]], [d.mine({ import: "light" }), []], [d.mine({ import: "full" }), []], [d.mine(), []]]) {
      const r = askWith({ settings }, "--print", "--machine", "Mac Studio", ...args, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(r.out.includes(`\n${LIGHT_SENT}\n`), r.out);
      assert.doesNotMatch(r.out, /file name and length/);
    }
    d.done();
  });
  it("ends by saying to ask Claude what is waiting, always: its closing lines, read, not run", () => {
    const text = readFileSync(INSTALL, "utf8");
    const closing = text.slice(text.lastIndexOf('say "Done. Drop a video in:"'));
    assert.ok(closing.includes('say "in Claude, say \\"what\'s waiting?\\". What the tool did is in $LOG"'), closing);
    assert.ok(!closing.includes("light_import") && !closing.includes('\\"open\\"'), closing);
    // The help says so too.
    const help = text.slice(0, text.indexOf("set -euo pipefail")).replace(/\n# ?/g, " ").replace(/\s+/g, " ");
    assert.ok(help.includes("The import is always the light one: nothing is sent to Claude when a video is dropped. Claude reads a video only once its person has said what it is, and never a session's file name;"), help);
  });
  it("says at its end that the old folder, the one settings.js checked, is no longer watched, and that Jason checks it is still empty, then deletes it: its closing lines, read, not run", () => {
    const text = readFileSync(INSTALL, "utf8");
    const closing = text.slice(text.lastIndexOf('say "Done. Drop a video in:"'));
    const said = closing.replace(/"\n +say "/g, " ");
    assert.ok(said.includes('if [[ -n "$old_folder" && -d "$old_folder" ]]; then'), said);
    assert.ok(said.includes('say "The old drop folder, $old_folder, is no longer watched. Jason checks it is still empty, then deletes it by hand, so that no video is dropped there by habit: a video there is never imported."'), said);
    assert.ok(!text.includes("once it is empty"), "no word of waiting for it to be empty: the switch is refused while it is not");
  });
  it("names as the old drop folder the one the settings name, of their Mac in their BRIMM Video, when it is told another Mac or another BRIMM Video", () => {
    // The old folder is the one settings.js checked, the file's: never the told Mac's folder, which may be the other Mac's, live.
    const d = box();
    const mine = d.folder("Unedited Video");
    writeFileSync(join(mine, ".brimm-watched-by"), "Mac Studio\n");
    const theirs = d.folder("Unedited Video", "Sallie's laptop");
    writeFileSync(join(theirs, "Her talk.mov"), "video");
    const OLD = (folder) => `  The old drop folder:  ${folder}, no longer watched once this is done, and left as it is. The check found no video in it now. Jason checks it is still empty, then deletes it by hand, so that no video is dropped there by habit: a video there is never imported\n`;
    const other = askWith({ settings: d.mine() }, "--print", "--machine", "Sallie's laptop", "--drop", "Drop", d.root);
    assert.equal(other.status, 0, other.err + other.out);
    assert.ok(other.out.includes(`\n${OLD(mine)}`), other.out);
    assert.doesNotMatch(other.out, /The old drop folder: {2}[^\n]*Sallie's laptop/);
    // Only BRIMM Video told anew, the drop folder named the same: the folder left behind is named all the same.
    const moved = join(d.dir, "Moved", "BRIMM Video");
    mkdirSync(moved, { recursive: true });
    const root = askWith({ settings: d.mine() }, "--print", "--machine", "Mac Studio", moved);
    assert.equal(root.status, 0, root.err + root.out);
    assert.ok(root.out.includes(`\n${OLD(mine)}`), root.out);
    assert.ok(root.out.includes(`\n  Its drop folder, to make in Dropbox and watch:  ${moved}/Unedited Video/Mac Studio\n`), root.out);
    d.done();
  });
  it("says nothing of an old folder when the drop folder is not switched, or the old folder is not there", () => {
    const d = box();
    for (const [args, settings] of [[[], undefined], [["--drop", "Drop"], undefined], [[], d.mine({ drop: "Drop" })], [["--drop", "Drop"], d.mine({ drop: "Drop" })]]) {
      const r = askWith({ settings }, "--print", "--machine", "Mac Studio", ...args, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.doesNotMatch(r.out, /The old drop folder/, args.join(" "));
    }
    // Switched back, the folder it came from is the old one, and is left as it is.
    d.folder("Drop");
    const back = askWith({ settings: d.mine({ drop: "Drop" }) }, "--print", "--machine", "Mac Studio", "--drop", "Unedited Video", d.root);
    assert.equal(back.status, 0, back.err + back.out);
    assert.ok(back.out.includes(`\n  Its drop folder, to make in Dropbox and watch:  ${d.root}/Unedited Video/Mac Studio\n`), back.out);
    assert.ok(back.out.includes(`\n  The old drop folder:  ${d.root}/Drop/Mac Studio, no longer watched once this is done`), back.out);
    d.done();
  });
  it("keeps a Mac on Drop when it is run again without --drop: the plist, the summary and the settings all name Drop/<this Mac>", () => {
    const d = box();
    const r = askWith({ settings: d.mine({ drop: "Drop", later: { x: 1 } }) }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.deepEqual(r.agents.map(held), [agent(r, [`${d.root}/Drop/Mac Studio`])]);
    assert.ok(r.out.includes(`\n  Its drop folder, to make in Dropbox and watch:  ${d.root}/Drop/Mac Studio\n`), r.out);
    assert.ok(r.out.includes(`\n  Its marker there, ${d.root}/Drop/Mac Studio/.brimm-watched-by, saying:  Mac Studio\n`), r.out);
    assert.deepEqual(shown(r), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), drop: "Drop", later: { x: 1 } });
    // Nothing is changed: the home folder holds the settings it was given, as they were.
    assert.deepEqual([r.left, r.ran], [SETTINGS_LEFT, ""]);
    assert.match(r.out, /\nNothing was changed\.\n$/);
    d.done();
  });
  it("shows every setting it keeps, and writes what it is told over them: --import light, --handoff, --drop, and --rules-only as readings off", () => {
    const d = box();
    const kept = d.mine({ import: "full", readings: true, handoffVersion: 1, drop: "Unedited Video", later: { x: 1 } });
    const r = askWith({ settings: kept }, "--print", "--machine", "Mac Studio", "--import", "light", "--handoff", "2", "--rules-only", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.deepEqual(shown(r), { ...kept, version: 1, import: "light", readings: false, handoffVersion: 2 });
    // Not told, they stay as the file has them, readings on included: no --rules-only never writes readings on.
    const quiet = askWith({ settings: d.mine({ readings: false }) }, "--print", "--machine", "Mac Studio", d.root);
    assert.deepEqual(shown(quiet), { ...d.mine({ readings: false }), version: 1 });
    const on = askWith({ settings: d.mine({ readings: true, import: "full" }) }, "--print", "--machine", "Mac Studio", d.root);
    assert.deepEqual(shown(on), { ...d.mine({ readings: true, import: "full" }), version: 1 });
    d.done();
  });
  it("writes readings off, with --rules-only, for a Mac that has no settings yet, with and without node here", () => {
    const d = box();
    const withNode = ask("--print", "--machine", "Mac Studio", "--rules-only", d.root);
    assert.deepEqual(shown(withNode), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), readings: false });
    const bare = askWith({ bare: true }, "--print", "--machine", "Mac Studio", "--rules-only", d.root);
    assert.equal(bare.status, 0, bare.err + bare.out);
    assert.deepEqual(shown(bare), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), readings: false });
    d.done();
  });
  it("takes the light import, now that her chat's question is built: --print shows \"import\": \"light\" in the settings it would write, and changes nothing", () => {
    const d = box();
    for (const settings of [undefined, d.mine(), d.mine({ import: "full" })]) {
      const r = askWith({ settings }, "--print", "--machine", "Mac Studio", "--import", "light", d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(r.out.includes('\n  "import": "light"'), r.out);
      assert.deepEqual(shown(r), { ...(settings || d.mine()), version: 1, import: "light" });
      assert.deepEqual([r.left, r.ran], [settings ? SETTINGS_LEFT : [], ""]);
      assert.match(r.out, /\nNothing was changed\.\n$/);
    }
    // With the switch of the drop folder and the hand-off told beside it, as the switch to the light import is made.
    const all = ask("--print", "--machine", "Mac Studio", "--drop", "Drop", "--import", "light", "--handoff", "2", d.root);
    assert.equal(all.status, 0, all.err + all.out);
    assert.deepEqual(shown(all), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), drop: "Drop", import: "light", handoffVersion: 2 });
    changedNothing(all);
    d.done();
  });
  it("refuses a value that will not do, and settings in the file that will not do, by settings.js's words", () => {
    const d = box();
    refusedWith(ask("--print", "--machine", "Mac Studio", "--drop", "Elsewhere", d.root), ['Not written: --drop takes Drop or "Unedited Video".']);
    refusedWith(ask("--print", "--machine", "Mac Studio", d.root, "--handoff", "3"), ["Not written: --handoff takes 1 or 2."]);
    refusedWith(askWith({ settings: d.mine({ import: "ligth" }) }, "--print", "--machine", "Mac Studio", d.root), ['This Mac\'s settings could not be written (the import must be "full" or "light"). Jason puts that setting right by hand, or runs install.sh --machine on it, which writes this Mac\'s name, BRIMM Video and the checkout every time, the import, the hand-off version and the drop folder when told --import, --handoff or --drop, and readings off with --rules-only.'], true);
    // What it is told mends that one.
    const mended = askWith({ settings: d.mine({ import: "ligth" }) }, "--print", "--machine", "Mac Studio", "--import", "light", d.root);
    assert.equal(mended.status, 0, mended.out);
    assert.equal(shown(mended).import, "light");
    d.done();
  });
  it("refuses to switch while the old folder holds a video, naming it by what it is and its size, whatever the import, and says what to do", () => {
    const d = box();
    const old = d.folder("Unedited Video");
    writeFileSync(join(old, "Talk.mov"), "video");
    writeFileSync(join(old, ".brimm-watched-by"), "Mac Studio\n");
    const before = d.held();
    refusedWith(ask("--print", "--machine", "Mac Studio", "--drop", "Drop", d.root), [
      "Not written: the drop folder would change from Unedited Video to Drop, and work is not finished in the old one:",
      `  A video of 5 bytes: waits in ${old}.`,
      ADVICE
    ]);
    assert.deepEqual(d.held(), before);
    // It says nothing of the switch, and is not refused, when no switch is asked for.
    assert.equal(ask("--print", "--machine", "Mac Studio", d.root).status, 0);
    d.done();
  });
  it("refuses to switch while an import of this Mac failed or its late check found a problem, counting each, or by its label, and never by the status file's name", () => {
    const d = box();
    d.status("Budget.mov", { failed: "the sound could not be read for Budget.mov" });
    d.status("Talk.mov", { problem: "Talk.rough-cut.mp4 is short" });
    d.status("Light.mov", { failed: "ffprobe", label: "Video of 22 Oct, 10:40 (Mac Studio)" });
    d.status("Theirs.mov", { failed: "the sound could not be read" }, "Sallie's laptop");
    const r = ask("--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.equal(r.status, 2, r.out);
    const gone = ", and its video is not in the old folder now: only its status file, in " + `${d.root}/Episodes/.importing` + ", holds this, and a person takes it away by hand";
    assert.equal(r.out, [
      "Not written: the drop folder would change from Unedited Video to Drop, and work is not finished in the old one:",
      `  Video of 22 Oct, 10:40 (Mac Studio): its import failed${gone}.`,
      `  1 import failed${gone}.`,
      ADVICE,
      "  1 late check found a problem, and its video is not in the old folder now.",
      "A late check needs its video: where the video is no longer in the old folder, the check cannot be made again, and Jason looks at it.",
      "",
      "Nothing was changed.",
      ""
    ].join("\n"));
    assert.doesNotMatch(r.out, /\(Mac Studio\) 1\.json|Theirs|Light\.mov|sound could not/);
    d.done();
  });
  it("under the light import, names a waiting video by its label when it has one, and by what it is and its size when it has none: no part of a client's file name is shown", () => {
    const d = box();
    const old = d.folder("Unedited Video");
    writeFileSync(join(old, "Coaching call Jane Doe.mp4"), "12345");
    writeFileSync(join(old, "Sales call Jane Doe's firm.mov"), "12345");
    const light = d.mine({ import: "light" });
    const counted = askWith({ settings: light }, "--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.equal(counted.status, 2, counted.out);
    // Two alike are both said, so that each is one to take out.
    assert.ok(counted.out.includes(`\n  A video of 5 bytes: waits in ${old}.\n  A video of 5 bytes: waits in ${old}.\n`), counted.out);
    d.status("Coaching call Jane Doe.mp4", { bytes: 5, label: "Video of 22 Oct, 10:40 (Mac Studio)" });
    const labelled = askWith({ settings: light }, "--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.ok(labelled.out.includes(`\n  Video of 22 Oct, 10:40 (Mac Studio): waits in ${old}.\n  A video of 5 bytes: waits in ${old}.\n`), labelled.out);
    for (const r of [counted, labelled]) assert.doesNotMatch(r.out, /Jane|Doe|Coaching|Sales call/);
    d.done();
  });
  it("is not stopped by videos in the new folder, and looks at the old one only when the folder changes", () => {
    const d = box();
    writeFileSync(join(d.folder("Drop"), "Early.mov"), "video");
    const r = ask("--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.equal(r.status, 0, r.out);
    // Already on Drop: a stray video in the old folder is no hindrance to a run that keeps Drop.
    writeFileSync(join(d.folder("Unedited Video"), "Stray.mov"), "video");
    const again = askWith({ settings: d.mine({ drop: "Drop" }) }, "--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.equal(again.status, 0, again.out);
    d.done();
  });
  it("refuses --drop, --import and --handoff without --machine, and with no value after them, before anything else", () => {
    const d = box();
    for (const option of ["--drop", "--import", "--handoff", "--drop-folder", "--exports-folder"]) {
      const without = ask("--print", option, "Drop", "/Volumes/Work/Unedited video");
      assert.deepEqual([without.status, without.out], [2, '--drop, --drop-folder, --exports-folder, --switch-back, --switch-local, --import and --handoff are for one of the two Macs, set up with --machine: ./install.sh --machine "Mac Studio" --drop Drop "<path to BRIMM Video>"\n'], option);
      assert.deepEqual([without.agents, without.left, without.ran], [[], [], ""]);
    }
    for (const [args, said] of [
      [["--machine", "Mac Studio", d.root, "--drop"], 'Say which folder after --drop, as --drop Drop or --drop "Unedited Video".'],
      [["--machine", "Mac Studio", "--import", "--print", d.root], "Say which import after --import, as --import light."],
      [["--machine", "Mac Studio", d.root, "--handoff"], "Say which version after --handoff, as --handoff 1 or --handoff 2."],
      [["--machine", "Mac Studio", d.root, "--drop-folder"], 'Say which folder after --drop-folder, as --drop-folder "<path>".'],
      [["--machine", "Mac Studio", d.root, "--exports-folder"], 'Say which folder after --exports-folder, as --exports-folder "<path>".']
    ]) {
      const r = ask("--print", ...args);
      assert.deepEqual([r.status, r.out, r.left, r.ran], [2, `${said}\n`, [], ""], args.join(" "));
    }
    d.done();
  });
  it("refuses plainly, before any change, when node is not here and it is told --drop, --import or --handoff, or this Mac has settings", () => {
    const d = box();
    const WHY = "Node is not on this Mac, and the installer needs it to read and check this Mac's settings before it changes anything. Install it with Homebrew (brew install node; Homebrew is at https://brew.sh), then run this again.";
    for (const [args, settings] of [[["--drop", "Drop"], undefined], [["--import", "light"], undefined], [["--handoff", "2"], undefined], [[], d.mine()]]) {
      const r = askWith({ bare: true, settings }, "--print", "--machine", "Mac Studio", ...args, d.root);
      assert.deepEqual([r.status, r.out], [2, `${WHY}\n\nNothing was changed.\n`], args.join(" "));
      assert.deepEqual([r.left, r.ran], [settings ? ["Library", "Library/Application Support", "Library/Application Support/BRIMM Video", "Library/Application Support/BRIMM Video/settings.json"] : [], ""]);
    }
    // With no settings and none of those options, a Mac with no node is set up as it always was: Homebrew installs node first.
    const fresh = askWith({ bare: true }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(fresh.status, 0, fresh.out);
    assert.ok(fresh.out.includes("\n  Programs to install with Homebrew:  ffmpeg whisper-cpp node\n"), fresh.out);
    d.done();
  });
  it("shows no account's email when it shows the settings, those of the teachings from sessions among them, and says nothing of one anywhere else", () => {
    const d = box();
    const teachings = { on: true, at: "2026-10-22T20:00:00-04:00", accounts: { cli: "jason@example.com", app: "sallie@example.com" } };
    const r = askWith({ settings: d.mine({ drop: "Drop", sessionTeachings: teachings }) }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.out + r.err);
    assert.deepEqual(shown(r).sessionTeachings, { on: true, at: teachings.at, accounts: { cli: "(not shown)", app: "(not shown)" } });
    assert.doesNotMatch(r.out + r.err, /jason@|sallie@|example\.com/);
    d.done();
  });
  it("keeps a Mac on its drop folder whatever else its settings hold: a field that JSON writes as an escape does not make it fall back to Unedited Video", () => {
    const d = box();
    // The installer read the drop folder back out of the JSON with plutil, which could not read this one, and fell back quietly:
    // the settings it printed said Drop, and the launch agent it showed watched Unedited Video.
    const r = askWith({ settings: d.mine({ drop: "Drop", later: "\u0000" }) }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.out + r.err);
    assert.deepEqual(shown(r), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), drop: "Drop", later: "\u0000" });
    assert.deepEqual(r.agents.map(held), [agent(r, [`${d.root}/Drop/Mac Studio`])]);
    assert.ok(r.out.includes(`\n  Its drop folder, to make in Dropbox and watch:  ${d.root}/Drop/Mac Studio\n`), r.out);
    assert.doesNotMatch(r.out, /The old drop folder/);
    d.done();
  });
  it("refuses, and changes nothing, when what settings.js said of the drop folder cannot be read: it never falls back to Unedited Video", () => {
    const d = box();
    const said = (lines) => `printf '%s\\n' ${lines.map((l) => `'${l}'`).join(" ")}\n`;
    const answers = (lines) => `if [ "$2" = plan ]; then ${said(lines)}exit 0; fi\nexec "${process.execPath}" "$@"\n`;
    const cannot = (lines) => ["The installer could not read what settings.js said of the import and the drop folder, so it changed nothing. It said:", ...lines, "", "Nothing was changed.", ""].join("\n");
    // Each case between the first and the last is what settings.js says whole but for the one fault named above it, so that each is
    // refused for its own: a case with a second fault would stay refused were the installer's check of the first taken out.
    for (const lines of [
      ["{", '  "version": 1', "}"],
      // A drop folder that is not Drop, Unedited Video or a whole path.
      ["{", '  "version": 1', "}", "The import will be: light", "The drop folder is now: Unedited Video", "The drop folder will be: Elsewhere", "The exports folder will be: /x/Downloads"],
      // No line for the exports folder.
      ["{", '  "version": 1', "}", "The import will be: light", "The drop folder is now: Unedited Video", "The drop folder will be: Drop"],
      // The full import, which is gone (Phase 2, F4).
      ["{", '  "version": 1', "}", "The import will be: full", "The drop folder is now: Unedited Video", "The drop folder will be: Drop", "The exports folder will be: /x/Downloads"],
      // An exports folder that is not a whole path.
      ["{", '  "version": 1', "}", "The import will be: light", "The drop folder is now: Unedited Video", "The drop folder will be: Drop", "The exports folder will be: Downloads"],
      // The old drop folder's line before the Files and Folders line. The drop folder is a whole path, which may need that access.
      ["{", '  "version": 1', "}", "The import will be: light", "The drop folder is now: Unedited Video", "The drop folder will be: /x/Drop", "The exports folder will be: /x/Downloads", "The old drop folder: /x/old", "The drop folder needs Files and Folders access"],
      // A cloud folder said of the drop folder Drop, in BRIMM Video, which is no folder of this Mac's own.
      ["{", '  "version": 1', "}", "The import will be: light", "The drop folder is now: Unedited Video", "The drop folder will be: Drop", "The exports folder will be: /x/Downloads", "The drop folder is in a cloud folder: Dropbox"],
      // The drop folder as it will be before the one it is now.
      ["{", '  "version": 1', "}", "The import will be: light", "The drop folder will be: Drop", "The drop folder is now: Unedited Video", "The exports folder will be: /x/Downloads"],
      // No line for the import.
      ["{", '  "version": 1', "}", "The drop folder is now: Unedited Video", "The drop folder will be: Drop", "The exports folder will be: /x/Downloads"],
      // An import that is neither light nor full.
      ["{", '  "version": 1', "}", "The import will be: heavy", "The drop folder is now: Unedited Video", "The drop folder will be: Drop", "The exports folder will be: /x/Downloads"],
      ["nothing of the kind"]
    ]) {
      const r = askWith({ onPath: { node: answers(lines) } }, "--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
      assert.deepEqual([r.status, r.out], [2, cannot(lines)], lines.join(" | "));
      assert.deepEqual([r.agents, r.left, r.ran], [[], [], ""]);
    }
    // What it says whole is read: its own four lines, and the settings above them are what is shown.
    const good = askWith({ onPath: { node: answers(["{", '  "version": 1', "}", "The import will be: light", "The drop folder is now: Unedited Video", "The drop folder will be: Drop", "The exports folder will be: /x/Downloads"]) } }, "--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.equal(good.status, 0, good.out);
    assert.deepEqual(shown(good), { version: 1 });
    assert.ok(good.out.includes(`\n  Its drop folder, to make in Dropbox and watch:  ${d.root}/Drop/Mac Studio\n`), good.out);
    d.done();
  });
  it("takes the settings from what settings.js says, and not from what node says of itself on its standard error: a warning is shown and changes nothing", () => {
    const d = box();
    // A node that says something on the way, as a runtime warning would, and then runs as the real one does.
    const noisy = `echo "(node:1) Warning: made for the test" >&2\nexec "${process.execPath}" "$@"\n`;
    const r = askWith({ onPath: { node: noisy }, settings: d.mine({ drop: "Drop" }) }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.out + r.err);
    assert.ok(r.out.includes("(node:1) Warning: made for the test"), r.out);
    assert.deepEqual(shown(r), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), drop: "Drop" });
    assert.deepEqual(r.agents.map(held), [agent(r, [`${d.root}/Drop/Mac Studio`])]);
    d.done();
  });
  /** A node that says it is `version` and says no more: `-e` is the installer's own check of it, which fails for an old one. */
  const NODE_OF = (version) => `case "$1" in\n  --version) echo v${version} ;;\n  -e) exit ${Number(version.split(".")[0]) >= 22 ? 0 : 1} ;;\nesac\n`;
  const OLD_NODE = "Node here is v20.1.0, and the tool needs 22 or later. Run: brew upgrade node";
  it("treats a node older than 22 as no node when the settings are to be read and checked: refused before any change, with the node's own words", () => {
    const d = box();
    for (const [args, settings] of [[["--drop", "Drop"], undefined], [["--import", "light"], undefined], [["--handoff", "2"], undefined], [[], d.mine()]]) {
      const r = askWith({ onPath: { node: NODE_OF("20.1.0") }, settings }, "--print", "--machine", "Mac Studio", ...args, d.root);
      assert.deepEqual([r.status, r.out], [2, `${OLD_NODE}\n\nNothing was changed.\n`], args.join(" "));
      assert.deepEqual([r.left, r.ran, r.agents], [settings ? SETTINGS_LEFT : [], "", []]);
    }
    d.done();
  });
  it("goes on as it always did with a node older than 22 when there are no settings to read and no option of the switch: the print shows the plan whole", () => {
    const d = box();
    const r = askWith({ onPath: { node: NODE_OF("20.1.0") } }, "--print", "--machine", "Mac Studio", d.root);
    assert.equal(r.status, 0, r.out + r.err);
    assert.deepEqual(shown(r), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE) });
    assert.deepEqual(r.agents.map(held), [agent(r, [`${d.root}/Unedited Video/Mac Studio`])]);
    // The agent is shown with the node found, old as it is: that one is looked at again when the Mac is set up for real.
    assert.ok(r.agents[0].ProgramArguments[0].startsWith(dirname(r.home)), r.agents[0].ProgramArguments[0]);
    assert.match(r.out, /\nNothing was changed\.\n$/);
    assert.doesNotMatch(r.out, /Node here is/);
    d.done();
  });
  it("writes the check of node's version once, and the real run's refusal of an old node uses it, where it was", () => {
    const text = readFileSync(INSTALL, "utf8");
    assert.equal(text.split("process.versions.node.split").length - 1, 1, "the check of node's version, once");
    assert.equal(text.split("the tool needs 22 or later").length - 1, 1, "and what is said of it, once");
    // The real run says it, with exit 1, after the programs are installed, as it did.
    assert.ok(text.indexOf('if node_old "$node" say; then\n  exit 1\nfi') > text.indexOf('if [[ ${#need[@]} -gt 0 ]]; then "$brew" install "${need[@]}"; fi'), "the real run's refusal");
  });
  it("tells an old node from a new one, and says so only when asked: its own lines run alone in zsh", { skip: noZsh }, () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-node-"));
    try {
      const fn = (() => {
        const t = readFileSync(INSTALL, "utf8");
        const at = t.indexOf("\nnode_old() {");
        assert.ok(at >= 0, "node_old(), in install.sh");
        return t.slice(at + 1, t.indexOf("\n}\n", at) + 3);
      })();
      const say = 'say() { print -r -- "$@"; }\n';
      const nodeAt = (name, version) => {
        writeFileSync(join(dir, name), `#!/bin/sh\n${NODE_OF(version)}`);
        chmodSync(join(dir, name), 0o755);
        return join(dir, name);
      };
      const run = (script) => spawnSync("/bin/zsh", ["-c", `set -euo pipefail\n${say}${fn}${script}`], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
      const old = nodeAt("old", "20.1.0");
      const fresh = nodeAt("new", "22.3.0");
      assert.deepEqual(((r) => [r.status, r.stdout])(run(`node_old "${old}" && print old\nprint -r -- went on`)), [0, "old\nwent on\n"]);
      assert.deepEqual(((r) => [r.status, r.stdout])(run(`node_old "${fresh}" && print old\nprint -r -- went on`)), [0, "went on\n"]);
      assert.deepEqual(((r) => [r.status, r.stdout])(run(`node_old "${old}" say && print old`)), [0, `${OLD_NODE}\nold\n`]);
      assert.deepEqual(((r) => [r.status, r.stdout])(run(`node_old "${fresh}" say && print old\nprint -r -- went on`)), [0, "went on\n"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("still refuses a drop folder another Mac's marker names, in the folder the settings name", () => {
    const d = box();
    const drop = d.folder("Drop");
    writeFileSync(join(drop, ".brimm-watched-by"), "Sallie's laptop\n");
    const r = ask("--print", "--machine", "Mac Studio", "--drop", "Drop", d.root);
    assert.deepEqual([r.status, r.out], [2, `The folder ${drop} is watched by Sallie's laptop already. A drop folder is watched by one Mac only.\n`]);
    d.done();
  });
  it("asks settings.js before it says anything or changes anything, and has write told the same options, in the real run", () => {
    const text = readFileSync(INSTALL, "utf8");
    // The check is made where the Mac's own folders are worked out, before the summary.
    // It is asked by one function, with the node to ask, and asked again in the real run (below).
    assert.ok(text.includes('"$1" "$HERE/settings.js" plan --machine "$machine" --root "$root" --checkout "$CHECKOUT" "${switch_args[@]}"'), "plan, in install.sh");
    assert.equal(text.split('"$HERE/settings.js" plan ').length - 1, 1, "asked in one place");
    const planAt = text.indexOf('settings_plan "$settings_node"');
    assert.ok(planAt > 0, "the first check");
    assert.ok(planAt < text.indexOf('say "The unedited-video tool"'), "the check is made before the summary");
    assert.ok(planAt < text.indexOf('drop="$root/$drop_name/$machine"'), "and before the drop folder is worked out");
    // Nothing is changed before it: the first change, the removal of a left-behind check, comes after "Go ahead".
    assert.ok(planAt < text.indexOf('read -q "go?Go ahead? [y/N] "'), "and before the question");
    // The real run's write is told what the check was, and so checks the old folder again; the marker is made first, as it was.
    const writeAt = text.indexOf('if ! "$node" "$HERE/settings.js" write --machine "$machine" --root "$root" --checkout "$CHECKOUT" "${switch_args[@]}"; then');
    assert.ok(writeAt > text.indexOf('"$node" "$HERE/settings.js" marker "$drop" "$machine"'), "the write, after the marker");
    assert.ok(text.includes('[[ -z "$rules_only" ]] || switch_args+=(--readings off)'), "--rules-only is written as readings off");
  });
  it("prints every line of its help that shows a way to run it at the same indent, two spaces, as the first ones: none at the left edge", () => {
    const r = ask("--print", "--help");
    const shown = r.out.split("\n").filter((line) => /^ *\.\/install\.sh/.test(line));
    assert.ok(shown.length >= 8, r.out);
    for (const line of shown) assert.ok(line.startsWith("  ./install.sh"), `${line}\n---\n${r.out}`);
    // The text that goes with each is set in the same column as theirs.
    const columns = new Set(r.out.split("\n").filter((line) => /^ {20,}\S/.test(line)).map((line) => /^ */.exec(line)[0].length));
    assert.deepEqual([...columns], [35], r.out);
  });
  it("refuses --drop, --import and --handoff with --remove, which changes no settings, plainly and before anything else", () => {
    const d = box();
    for (const args of [["--drop", "Drop"], ["--import", "light"], ["--handoff", "2"], ["--drop-folder", "/x"], ["--switch-back"], ["--machine", "Mac Studio", "--drop", "Drop", d.root]]) {
      const r = ask("--print", "--remove", ...args);
      assert.deepEqual([r.status, r.out], [2, "--remove stops the watching and changes no settings, so it does not take --drop, --drop-folder, --exports-folder, --switch-back, --switch-local, --import or --handoff.\n"], args.join(" "));
      assert.deepEqual([r.agents, r.left, r.ran], [[], [], ""]);
    }
    // --remove alone is as it was.
    assert.equal(ask("--print", "--remove").status, 0);
    d.done();
  });
  /** Lines of install.sh, from the first that is found to the end of the second, whole. */
  const piece = (from, to) => {
    const text = readFileSync(INSTALL, "utf8");
    const at = text.indexOf(from);
    assert.ok(at >= 0, `${from}, in install.sh`);
    const end = text.indexOf(to, at);
    assert.ok(end >= 0, `${to}, in install.sh`);
    return text.slice(at, end + to.length);
  };
  it("asks settings.js again in the real run, right before the folders and the marker are made, after the question, the programs and the model", () => {
    const text = readFileSync(INSTALL, "utf8");
    const again = text.indexOf('if ! settings_plan "$node"; then');
    assert.ok(again > 0, "the second check");
    assert.ok(again > text.indexOf('read -q "go?Go ahead? [y/N] "'), "after the question");
    assert.ok(again > text.indexOf('curl -L --fail --progress-bar -o "$MODEL.part" "$MODEL_URL"'), "after the model is fetched");
    assert.ok(again < text.indexOf('mkdir -p "${folders[@]}" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"'), "before the folders are made");
    assert.ok(again < text.indexOf('"$node" "$HERE/settings.js" marker "$drop" "$machine"'), "and before the marker");
  });
  it("stops, and says what was and was not touched, when the second check refuses: its own lines run alone in zsh", { skip: noZsh }, () => {
    const block = piece('# Things can change while', '\n  fi\nfi\n');
    const r = spawnSync("/bin/zsh", ["-c", `set -euo pipefail\nsay() { print -r -- "$@"; }\nsettings_plan() { planned="Not written: the drop folder would change from Unedited Video to Drop, and work is not finished in the old one:\n  Talk.mov: waits in /x."; return 1; }\nmachine="Mac Studio"\nnode=/x/node\n${block}\nprint -r -- went on`], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
    assert.deepEqual([r.status, r.stdout, r.stderr], [1, [
      "",
      "Not written: the drop folder would change from Unedited Video to Drop, and work is not finished in the old one:",
      "  Talk.mov: waits in /x.",
      "",
      "Stopped before this Mac's drop folder, its settings and its launch agent were touched: they are as they were. What this run installed or downloaded first stays. Deal with what is said above, then run this again.",
      ""
    ].join("\n"), ""]);
    // When it agrees, it says nothing and goes on.
    const fine = spawnSync("/bin/zsh", ["-c", `set -euo pipefail\nsay() { print -r -- "$@"; }\nsettings_plan() { return 0; }\nmachine="Mac Studio"\nnode=/x/node\n${block}\nprint -r -- went on`], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
    assert.deepEqual([fine.status, fine.stdout], [0, "went on\n"]);
  });
  it("says plainly what it made, and that the settings and the launch agent are as they were, when write refuses after the marker: its own lines run alone in zsh", { skip: noZsh }, () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-write-"));
    try {
      const calls = join(dir, "calls");
      // A node that writes down how it was called, and refuses a write, as settings.js does when a video has come into the old folder.
      writeFileSync(join(dir, "node"), `#!/bin/sh\necho "$2" >> "${calls}"\nif [ "$2" = write ]; then echo "Not written: the drop folder would change from Unedited Video to Drop, and work is not finished in the old one:"; exit 1; fi\n`);
      chmodSync(join(dir, "node"), 0o755);
      const block = piece('if [[ -n "$machine" ]]; then\n  mkdir -p "$root/Episodes" "$root/References"', '\nfi\n');
      const script = `set -euo pipefail\nsay() { print -r -- "$@"; }\nnode="${dir}/node"\nHERE=settings\nmachine="Mac Studio"\nlocal_drop=""\nroot="${dir}/BRIMM Video"\nWORK="${dir}/Work"\ndrop="${dir}/BRIMM Video/Drop/Mac Studio"\nCHECKOUT=/x\nswitch_args=(--drop Drop)\nstudio_why=""\nmkdir -p "$drop"\n${block}\nprint -r -- went on`;
      const r = spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
      assert.deepEqual([r.status, r.stdout, r.stderr], [1, [
        "Not written: the drop folder would change from Unedited Video to Drop, and work is not finished in the old one:",
        "",
        `The settings were not written, so they and the launch agent are as they were. This run did make ${dir}/BRIMM Video/Drop/Mac Studio and its marker, and the folders for Episodes and its status files and for the reference pictures, which a later run uses. Deal with what is said above, then run this again.`,
        ""
      ].join("\n"), ""]);
      // The marker was asked for, then the write, and nothing after it: her folder for Claude is not written.
      assert.deepEqual(readFileSync(calls, "utf8").trim().split("\n"), ["marker", "write"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("says plainly, for a drop folder on this Mac, that the status files were not made in Dropbox, when write refuses after the marker: its own lines run alone in zsh (L9)", { skip: noZsh }, () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-write-local-"));
    try {
      writeFileSync(join(dir, "node"), `#!/bin/sh\nif [ "$2" = write ]; then echo "Not written: the drop folder is not for the settings."; exit 1; fi\n`);
      chmodSync(join(dir, "node"), 0o755);
      const block = piece('if [[ -n "$machine" ]]; then\n  mkdir -p "$root/Episodes" "$root/References"', '\nfi\n');
      const script = `set -euo pipefail\nsay() { print -r -- "$@"; }\nnode="${dir}/node"\nHERE=settings\nmachine="Mac Studio"\nlocal_drop=yes\nroot="${dir}/BRIMM Video"\nWORK="${dir}/Work"\ndrop="${dir}/Work/Drop"\nCHECKOUT=/x\nswitch_args=()\nstudio_why=""\nmkdir -p "$drop"\n${block}\nprint -r -- went on`;
      const r = spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
      assert.equal(r.status, 1, r.stderr + r.stdout);
      assert.ok(r.stdout.includes(`The settings were not written, so they and the launch agent are as they were. This run did make ${dir}/Work/Drop and its marker, and the folders for Episodes and for the reference pictures, which a later run uses. Deal with what is said above, then run this again.\n`), r.stdout);
      assert.ok(!/status files/.test(r.stdout), r.stdout);
      assert.equal(existsSync(join(dir, "BRIMM Video", "Episodes", ".importing")), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("words its header so that every import is light is said of all the options, and its closing lines tell a picked folder's import in its own words, the old three for a folder in Dropbox: read, not run (L9)", () => {
    const text = readFileSync(INSTALL, "utf8");
    const help = text.slice(0, text.indexOf("set -euo pipefail")).replace(/\n# ?/g, " ").replace(/\s+/g, " ");
    assert.ok(help.includes("or with --switch-local the default, Drop in BRIMM Video Work. Whatever the settings say of the import, every import is light."), help);
    assert.ok(!help.includes("It takes the light import"), help);
    const closing = text.slice(text.lastIndexOf('say "Done. Drop a video in:"'));
    assert.ok(closing.includes('  if [[ -n "$local_drop" ]]; then\n    say "It is imported on this Mac: its files are kept in a folder of its own in BRIMM Video Work, and its record is written in"\n    say "$root/Episodes, in a folder named for the day, the video and this Mac. The video is taken out of the drop folder once the"\n    say "record is written, and Studio checks the record in Dropbox by itself about 15 minutes later. Then,"\n  else\n'), closing);
    assert.ok(closing.includes('    say "It is imported into $root/Episodes, in a folder of its own named for the day, the video and this Mac. Its files are"\n    say "copied into Dropbox and checked again 15 minutes later, and only then is the video taken out of the drop folder. Then,"\n  fi\n'), closing);
  });
  it("tells, in the README, how to have Claude asked again: without --rules-only for a folder, and with --machine, where readings stay off, node settings.js set --readings on", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const line = readme.split("\n").find((l) => l.startsWith("Add `--rules-only` to that line"));
    assert.ok(line, "README's --rules-only paragraph");
    assert.ok(line.includes("The import never asks Claude, with it or without"), line);
    assert.ok(line.includes("To have Claude asked again to read a video, run the line again without `--rules-only`, and turn the readings on"), line);
    assert.ok(line.includes("with `--machine`, `--rules-only` wrote `readings: false` into this Mac's settings, and a run without it leaves that as it is: turn the readings on with `node settings.js set --readings on`"), line);
  });
  it("says in its help what the three options do, and that a switch is refused while the old folder holds work", () => {
    const r = ask("--print", "--help");
    const help = r.out.replace(/\s+/g, " ");
    for (const said of ["--drop Drop", '--drop "Unedited Video"', "--import light", "--handoff 2", "BRIMM Video/Drop/<this Mac>", "no longer watched", "left as it is", "refused", "--rules-only also writes readings off"]) assert.ok(help.includes(said), `${said}\n---\n${r.out}`);
    assert.ok(help.includes("The switch is refused while it holds a video; Jason checks it is still empty, then deletes it by hand, so that none is dropped there by habit."), r.out);
  });
});

/** A copy of this checkout's tool, in a folder made for the test, with OPEN_LOCK_CLAUDE set to `version` in its studio.js, as the commit
    that names it after the checks by hand will: the installer there reads it by sed, as it reads this checkout's null. Its tests are
    not copied. Gives its install.sh, and done(). */
function checkoutWithOpenLock(version) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-checkout-")));
  const tool = join(dir, "BRIMM video", "tool");
  cpSync(HERE, tool, { recursive: true, filter: (src) => src !== join(HERE, "tests") });
  const studio = join(tool, "studio.js");
  const text = readFileSync(studio, "utf8");
  assert.ok(text.includes("\nexport const OPEN_LOCK_CLAUDE = null;\n"), "studio.js names no Claude Code for the open lock");
  writeFileSync(studio, text.replace("\nexport const OPEN_LOCK_CLAUDE = null;\n", `\nexport const OPEN_LOCK_CLAUDE = "${version}";\n`));
  return { install: join(tool, "install.sh"), done: () => rmSync(dir, { recursive: true, force: true }) };
}

describe("the installer and her folder's lock (the open lock, K1), asked what it would do", { skip: notAMac }, () => {
  let copy;
  before(() => {
    copy = checkoutWithOpenLock("2.1.308");
  });
  after(() => copy.done());
  /** The installer `install` asked what it would do for her laptop, this Mac's settings being `settings` (none when not given), its
      Claude Code `version`, the files `files` in its home, and `more` options told. */
  const askLaptop = ({ install = INSTALL, settings, version = "2.1.308", files = [], more = [] } = {}) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    try {
      return askWith({ install, settings: settings && { machine: "Sallie's laptop", root, checkout: dirname(dirname(install)), ...settings }, claudeVersion: `${version} (Claude Code)`, files, onPath: { "xcode-select": XCODE_HERE, sw_vers: MACOS("27.0.1") } }, "--print", "--machine", "Sallie's laptop", ...more, root);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  /** The app's own copy of Claude Code `version`, by its path from the home folder. */
  const appCopy = (version) => `Library/Application Support/Claude/claude-code/${version}/a93ded4b1b47/claude.app/Contents/MacOS/claude`;
  const has = (r, line) => assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
  const STRICT = "  Her folder's lock:  strict (Claude runs only brimm-video's commands there)";
  const OPEN = "  Her folder's lock:  open: Claude may help with anything but the never list, and its commands run in Claude Code's sandbox with no network";
  const WAITS = "  The open lock:  waits for the checks by hand in the Code tab (no Claude Code version is named for it yet), so her folder keeps the strict lock";
  const STRICT_FOLDER = "  Sallie's folder for Claude:  ~/BRIMM Video Studio (its CLAUDE.md, its settings that allow only edit.js, its skill, and Pictures/)";
  const USER_ADDED = "  Her user settings, ~/.claude/settings.json:  the Read deny rules for the places above, added (every Claude Code session on this Mac takes them; they hold Claude's file tools, not a script)";
  const USER_LEFT = "  Her user settings:  left as they are (--user-deny adds deny rules for the places above)";

  it("says which lock her folder gets, and that the open lock waits for the checks by hand while no version is named for it", () => {
    // This checkout names none: settings that say open get the strict lock, and the installer says why.
    for (const [settings, said, unsaid] of [[undefined, [STRICT], [WAITS, OPEN]], [{ lock: "strict" }, [STRICT], [WAITS, OPEN]], [{ lock: "open" }, [STRICT, WAITS], [OPEN]]]) {
      const r = askLaptop({ settings });
      assert.equal(r.status, 0, r.err + r.out);
      for (const line of [STRICT_FOLDER, ...said]) has(r, line);
      for (const line of unsaid) assert.ok(!r.out.includes(line), `${line}\n---\n${r.out}`);
      assert.ok(r.out.indexOf(STRICT_FOLDER) < r.out.indexOf(STRICT) && r.out.indexOf(STRICT) < r.out.indexOf("\n  The Claude app's Code tab:"), r.out);
      assert.match(r.out, /\nNothing was changed\.\n$/);
    }
    // A checkout that names one: open when this Mac's settings say so, and only then.
    for (const [settings, line] of [[undefined, STRICT], [{ lock: "strict" }, STRICT], [{ lock: "open" }, OPEN]]) {
      const r = askLaptop({ install: copy.install, settings });
      assert.equal(r.status, 0, r.err + r.out);
      has(r, line);
      assert.ok(!r.out.includes(WAITS), r.out);
    }
  });
  it("for an open lock, names the workshop, the places kept from Claude in Finder's words, the web tools held and the proxy port", () => {
    const r = askLaptop({ install: copy.install, settings: { lock: "open" } });
    assert.equal(r.status, 0, r.err + r.out);
    const lines = [
      "  Sallie's folder for Claude:  ~/BRIMM Video Studio (its CLAUDE.md, its settings, its skill, and Pictures/)",
      OPEN,
      "  The workshop, where Claude's commands write:  ~/BRIMM Video Workshop",
      "  Kept from Claude in her folder:  BRIMM Video (all but Assets), BRIMM VIDEO Transfer, Zoom's recordings (~/Documents/Zoom), Final Cut's backups, BRIMM Video Work, brimm-video's own settings, Claude's and the Claude app's own files, Dropbox's own files, brimm-video's logs, and the folders that hold secrets",
      "  The web tools:  held (until node tool/settings.js studio --web open, on Jason's yes)",
      "  Her folder's proxy port:  picked when her folder is written",
      USER_LEFT,
      "  The Claude app's Code tab:  runs its own copy of Claude Code, updated with the app, so the setup guide's \"Check her Claude folder's open lock\", in the Code tab, is what proves her folder is locked down there"
    ];
    for (const line of lines) has(r, line);
    const at = lines.map((line) => r.out.indexOf(`\n${line}\n`));
    assert.deepEqual(at, [...at].sort((a, b) => a - b), r.out);
    assert.ok(!r.out.includes(STRICT_FOLDER) && !r.out.includes("Check that her Claude folder only runs BRIMM Video"), r.out);
    // This Mac's settings name where Zoom keeps its recordings, the port, and the web tools opened.
    const told = askLaptop({ install: copy.install, settings: { lock: "open", web: "open", zoomFolder: "/Volumes/Recordings/Zoom", proxyPort: 47123 } });
    assert.equal(told.status, 0, told.err + told.out);
    assert.ok(told.out.includes(", Zoom's recordings (/Volumes/Recordings/Zoom), "), told.out);
    has(told, "  The web tools:  open");
    has(told, "  Her folder's proxy port:  47123, which nothing on this Mac may listen on");
    // None of it is said of the strict lock.
    for (const strict of [askLaptop({ settings: { lock: "open", proxyPort: 47123 } }), askLaptop({ install: copy.install })]) assert.doesNotMatch(strict.out, /Workshop|Kept from Claude|The web tools|proxy port|Her user settings/);
  });
  it("does not write her folder when Claude Code is older than the version the open lock was checked on", () => {
    const old = askLaptop({ install: copy.install, settings: { lock: "open" }, version: "2.1.300" });
    assert.equal(old.status, 0, old.err + old.out);
    has(old, "  Claude Code's version:  2.1.300, older than the 2.1.308 her folder's open lock was checked on. In Terminal: claude update, then run this again. Until then the install does not write her folder for Claude.");
    const fine = askLaptop({ install: copy.install, settings: { lock: "open" }, files: [appCopy("2.1.308")] });
    has(fine, "  Claude Code's version:  2.1.308 (her folder's guard needs 2.1.295 or later, and its open lock was checked on 2.1.308)");
    has(fine, "  The Claude app's own Claude Code:  2.1.308, the newest copy the app keeps here (her folder's guard needs 2.1.295 or later; /status in the Code tab says which copy runs)");
    // The Claude app's own copy, which the Code tab runs, older than that too.
    const app = askLaptop({ install: copy.install, settings: { lock: "open" }, files: [appCopy("2.1.300")] });
    has(app, "  The Claude app's own Claude Code:  2.1.300, the newest copy the app keeps here, older than the 2.1.308 her folder's open lock was checked on. In the app, choose Claude > Check for Updates, then run this again. Until then the install does not write her folder for Claude.");
    // With the strict lock, only the guard's version counts, as before.
    const strict = askLaptop({ install: copy.install, version: "2.1.300", files: [appCopy("2.1.300")] });
    has(strict, "  Claude Code's version:  2.1.300 (her folder's guard needs 2.1.295 or later)");
    has(strict, "  The Claude app's own Claude Code:  2.1.300, the newest copy the app keeps here (her folder's guard needs 2.1.295 or later; /status in the Code tab says which copy runs)");
    // The real run then writes no folder, and says why at its end, as for the guard's version.
    const text = readFileSync(INSTALL, "utf8");
    for (const why of [
      'studio_why="Claude Code here is $claude_version, older than the $OPEN_LOCK_CLAUDE her folder\'s open lock was checked on. In Terminal: claude update, then run this again"',
      'studio_why="${studio_why:-The Claude app\'s own Claude Code is $app_newest, older than the $OPEN_LOCK_CLAUDE her folder\'s open lock was checked on. In the app, choose Claude > Check for Updates, then run this again}"'
    ]) assert.ok(text.includes(why), why);
    // It reads the version the open lock was checked on from studio.js, as it reads the Claude model from unedited.js.
    assert.ok(text.includes(`OPEN_LOCK_CLAUDE="$(sed -n 's/^export const OPEN_LOCK_CLAUDE = "\\([0-9][0-9.]*\\)";$/\\1/p' "$HERE/studio.js")"`), "the sed of OPEN_LOCK_CLAUDE");
  });
  it("names her user settings' deny rules, and adds them only with --user-deny", () => {
    const r = askLaptop({ install: copy.install, settings: { lock: "open" }, more: ["--user-deny"] });
    assert.equal(r.status, 0, r.err + r.out);
    has(r, USER_ADDED);
    assert.ok(!r.out.includes(USER_LEFT), r.out);
    assert.ok(r.out.indexOf("\n  Her folder's proxy port:") < r.out.indexOf(`\n${USER_ADDED}\n`), r.out);
    assert.deepEqual(r.left.filter((name) => name.startsWith(".claude")), []);
    assert.equal(r.ran, "");
    assert.match(r.out, /\nNothing was changed\.\n$/);
    // The real run adds them through settings.js, once her folder's settings are written, and only when told.
    const text = readFileSync(INSTALL, "utf8");
    const runs = text.split("\n").filter((line) => line.includes('"$HERE/settings.js" user-deny'));
    assert.equal(runs.length, 1, runs.join("\n"));
    // Earlier note (e): and only when her folder was written, never when studio_why says it was not, since the deny rules are those
    // of the places her open folder keeps from Claude.
    assert.ok(runs[0].includes('[[ -n "$user_deny" && -z "$studio_why" ]]'), runs[0]);
    assert.ok(text.indexOf(runs[0]) > text.indexOf('if [[ -z "$studio_why" ]]; then "$node" "$HERE/settings.js" studio --node "$node"; fi'), "after her folder");
    // Refused, changing nothing, where her folder gets the strict lock: the rules are the open lock's places.
    for (const [install, settings] of [[INSTALL, { lock: "open" }], [copy.install, undefined]]) {
      const s = askLaptop({ install, settings, more: ["--user-deny"] });
      assert.equal(s.status, 2, s.out);
      assert.ok(s.out.includes("--user-deny adds deny rules for the places her folder's open lock keeps from Claude, and her folder gets the strict lock on this Mac, so it is not taken here.\n\nNothing was changed.\n"), s.out);
      assert.equal(s.ran, "");
    }
    // It is for one of the two Macs, and --remove takes none.
    const lone = ask("--print", "--user-deny", "/tmp/folder");
    assert.equal(lone.status, 2);
    assert.ok(lone.out.includes("--user-deny is for one of the two Macs, set up with --machine"), lone.out);
    const removing = ask("--print", "--remove", "--user-deny");
    assert.equal(removing.status, 2);
    assert.ok(removing.out.includes("--remove stops the watching and changes no settings, so it does not take --user-deny."), removing.out);
  });
});

describe("a drop folder of this Mac's own, asked what the installer would do (--drop-folder, --switch-local, --exports-folder; Phase 3, L1)", { skip: notAMac }, () => {
  /** BRIMM Video in a made-up Dropbox, in a folder of its own apart from the test's home folder. */
  function box() {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-local-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    return { dir, root, mine: (more = {}) => ({ machine: "Mac Studio", root, checkout: dirname(HERE), ...more }), done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  const BASE = ["--print", "--machine", "Mac Studio", "--import", "light", "--handoff", "2"];
  const shown = (r) => JSON.parse(/settings\.json:\n(\{[\s\S]*?\n\})\n/.exec(r.out)[1]);
  const SYNCING = (name) => `Warning: this drop folder is in ${name}. ${name === "iCloud Drive, if it keeps Desktop & Documents" ? "If it does, every video dropped there goes up to it" : "Every video dropped there goes up to that cloud"}, a client or group session's recording too. A video still syncing there can be imported late, or twice. A folder on this Mac is safer.`;
  const ACCESS = "  Files and Folders:  macOS may ask whether node may read this folder, and again after node is updated: choose Allow each time (in System Settings, Privacy & Security, Files and Folders, if it was refused); it may ask the same of the app her chat runs in, the first time she asks what's waiting";
  const lineOf = (r, line) => r.out.includes(`\n${line}\n`);

  it("--switch-local watches Drop in BRIMM Video Work, shows where it looks for exports, offers no offline step and makes no status folder in Dropbox", () => {
    const d = box();
    const r = ask(...BASE, "--switch-local", d.root);
    assert.equal(r.status, 0, r.err + r.out);
    const mine = `${r.home}/BRIMM Video Work/Drop`;
    assert.ok(lineOf(r, `  Its drop folder, on this Mac:  ${mine}`), r.out);
    assert.ok(lineOf(r, `  Its marker there, ${mine}/.brimm-watched-by, saying:  Mac Studio`), r.out);
    assert.ok(lineOf(r, `  Exports from HyperFrames, looked for in:  ${r.home}/Downloads`), r.out);
    assert.doesNotMatch(r.out, /Make available offline/);
    assert.doesNotMatch(r.out, /\.importing/);
    assert.doesNotMatch(r.out, /Warning:/);
    assert.doesNotMatch(r.out, /Files and Folders/);
    assert.deepEqual(r.agents.map(held), [agent(r, [mine])]);
    assert.deepEqual(shown(r), { version: 1, machine: "Mac Studio", root: d.root, checkout: dirname(HERE), import: "light", handoffVersion: 2, dropPath: mine });
    changedNothing(r);
    d.done();
  });
  it("B1-F20 without Xcode's command line tools, a Mac with a drop folder of its own is told its recordings stay on it, and a Mac on Drop is told the old line", () => {
    const d = box();
    const onPath = { "xcode-select": XCODE_MISSING, sw_vers: MACOS("26.5") };
    const local = askWith({ onPath }, ...BASE, "--switch-local", d.root);
    assert.equal(local.status, 0, local.err + local.out);
    assert.ok(lineOf(local, "  Swift, to find the speaker's face:  not here, so a Reel is cropped at the centre of the picture. Without it Studio cannot tell when Dropbox has uploaded a recording's copy in Original files, so the recordings stay on this Mac. To get it: xcode-select --install"), local.out);
    const plain = askWith({ onPath }, "--print", "--machine", "Mac Studio", "--import", "light", "--handoff", "2", "--drop", "Drop", d.root);
    assert.equal(plain.status, 0, plain.err + plain.out);
    assert.ok(lineOf(plain, "  Swift, to find the speaker's face:  not here, so a Reel is cropped at the centre of the picture. To get it: xcode-select --install"), plain.out);
    d.done();
  });
  it("--drop-folder in Dropbox shows it as the folder watched, warns it is in Dropbox, says macOS may ask whether node may read it, and keeps the offline step (L1c, X3)", () => {
    const d = box();
    const r = askWith({ files: ["Library/CloudStorage/Dropbox-X/.keep"] }, ...BASE, "--drop-folder", (home) => `${home}/Library/CloudStorage/Dropbox-X/In`, d.root);
    assert.equal(r.status, 0, r.err + r.out);
    const mine = `${r.home}/Library/CloudStorage/Dropbox-X/In`;
    assert.ok(lineOf(r, `  Its drop folder, on this Mac:  ${mine}`), r.out);
    assert.ok(lineOf(r, SYNCING("Dropbox")), r.out);
    assert.ok(lineOf(r, ACCESS), r.out);
    assert.ok(r.out.indexOf(SYNCING("Dropbox")) < r.out.indexOf(ACCESS), r.out);
    assert.ok(lineOf(r, `  Once, in Finder:  Control-click ${mine} and choose Make available offline, so that a video dropped there from another device is brought down at once`), r.out);
    assert.ok(lineOf(r, `  Exports from HyperFrames, looked for in:  ${r.home}/Downloads`), r.out);
    assert.deepEqual(r.agents.map(held), [agent(r, [mine])]);
    assert.equal(shown(r).dropPath, mine);
    assert.deepEqual([r.ran, r.left.includes("Library/CloudStorage/Dropbox-X/In")], ["", false]);
    assert.match(r.out, /\nNothing was changed\.\n$/);
    d.done();
  });
  it("--drop-folder under Desktop asks about Files and Folders and warns that iCloud Drive may keep it", () => {
    const d = box();
    const r = askWith({ files: ["Desktop/.keep"] }, ...BASE, "--drop-folder", (home) => `${home}/Desktop/Drop`, d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.ok(lineOf(r, `  Its drop folder, on this Mac:  ${r.home}/Desktop/Drop`), r.out);
    assert.ok(lineOf(r, ACCESS), r.out);
    assert.ok(lineOf(r, SYNCING("iCloud Drive, if it keeps Desktop & Documents")), r.out);
    assert.doesNotMatch(r.out, /Make available offline/);
    assert.match(r.out, /\nNothing was changed\.\n$/);
    d.done();
  });
  const marked = (mac, at) => `the exports folder cannot be a drop folder, and ${mac} has marked ${at} as its own (its marker, .brimm-watched-by, stays there when that Mac moves to another drop folder)`;
  const markedAbove = (mac, at) => `the exports folder cannot be inside a drop folder, and ${mac} has marked ${at}, which holds it, as its own (its marker, .brimm-watched-by, stays there when that Mac moves to another drop folder)`;
  const refused = (r, why) => {
    assert.deepEqual([r.status, r.out], [2, `Not written: ${why}.\n\nNothing was changed.\n`], r.out + r.err);
    assert.deepEqual([r.agents, r.ran], [[], ""]);
  };
  it("--drop-folder in iCloud Drive or in another cloud folder warns, and says macOS may ask whether node may read it (L1c, X3)", () => {
    const d = box();
    for (const [folder, name] of [["Library/CloudStorage/GoogleDrive-X/My Drive", "a cloud folder"], ["Library/CloudStorage/OneDrive-Personal", "a cloud folder"], ["Library/Mobile Documents/com~apple~CloudDocs", "iCloud Drive"]]) {
      const r = askWith({ files: [`${folder}/.keep`] }, ...BASE, "--drop-folder", (home) => `${home}/${folder}/Drop`, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(lineOf(r, `  Its drop folder, on this Mac:  ${r.home}/${folder}/Drop`), r.out);
      assert.ok(lineOf(r, SYNCING(name)), r.out);
      assert.ok(lineOf(r, ACCESS), r.out);
      assert.ok(r.out.indexOf(SYNCING(name)) < r.out.indexOf(ACCESS), r.out);
      assert.doesNotMatch(r.out, /Make available offline/);
      assert.deepEqual([r.ran, r.left.includes(`${folder}/Drop`)], ["", false]);
      assert.match(r.out, /\nNothing was changed\.\n$/);
    }
    d.done();
  });
  it("refuses a picked folder that holds a video already, in settings.js's words, before anything is changed; one that holds none is taken (L1c, X1)", () => {
    const d = box();
    const r = askWith({ files: [["Desktop/Family birthday.mov", "video"], ["Desktop/voice memo.m4a", "sound"], ["Desktop/notes.txt", "notes"]] }, ...BASE, "--drop-folder", (home) => `${home}/Desktop`, d.root);
    assert.deepEqual([r.status, r.out], [2, "Not written: the drop folder holds 2 videos already, which would be imported as soon as the folder is watched. Pick a new, empty folder instead, or take the videos out first.\n\nNothing was changed.\n"]);
    assert.deepEqual([r.agents, r.ran], [[], ""]);
    assert.ok(["Desktop/Family birthday.mov", "Desktop/voice memo.m4a", "Desktop/notes.txt"].every((f) => r.left.includes(f)), r.left.join());
    const arriving = askWith({ files: [["Desktop/Clip.mov.download", "video"]] }, ...BASE, "--drop-folder", (home) => `${home}/Desktop`, d.root);
    assert.equal(arriving.status, 2, arriving.out);
    assert.match(arriving.out, /^Not written: the drop folder holds a video already,/);
    const ok = askWith({ files: ["Desktop/Drop/.DS_Store", "Desktop/Drop/notes.txt"] }, ...BASE, "--drop-folder", (home) => `${home}/Desktop/Drop`, d.root);
    assert.equal(ok.status, 0, ok.err + ok.out);
    assert.deepEqual(ok.agents.map(held), [agent(ok, [`${ok.home}/Desktop/Drop`])]);
    d.done();
  });
  it("refuses a folder another Mac has marked, or that the transcript tool lists, in its own line, whatever the folder holds, and leaves its recordings where they are (L1c, X1)", () => {
    const d = box();
    const jasons = join(d.dir, "The BRIMM DB", "Jason drop");
    mkdirSync(jasons);
    writeFileSync(join(jasons, ".brimm-watched-by"), "Jason's MacBook\n");
    for (const f of ["Talk one.mov", "Talk two.mov"]) writeFileSync(join(jasons, f), "v");
    const r = askWith({ settings: { ...d.mine({ import: "light", drop: "Drop", handoffVersion: 2 }), machine: "Sallie's laptop" } }, "--print", "--machine", "Sallie's laptop", "--import", "light", "--handoff", "2", "--drop-folder", jasons, d.root);
    assert.deepEqual([r.status, r.out], [2, `The folder ${jasons} is watched by Jason's MacBook already. A drop folder is watched by one Mac only.\n`]);
    assert.deepEqual([r.agents, r.ran], [[], ""]);
    assert.deepEqual(readdirSync(jasons).sort(), [".brimm-watched-by", "Talk one.mov", "Talk two.mov"]);
    const listed = join(d.dir, "Other", "BRIMM Transcripts");
    mkdirSync(listed, { recursive: true });
    writeFileSync(join(listed, "Board call.m4a"), "v");
    const given = { installed: { "com.thebrimm.transcribe": transcriptAgent([listed]) } };
    const t = askWith(given, ...BASE, "--drop-folder", listed, d.root);
    assert.deepEqual([t.status, t.out], [2, `A folder is for transcripts or for unedited video, and not for both: ${listed} is watched for transcripts already, by com.thebrimm.transcribe. Take it off the transcript tool's list first, or name another folder.\n`]);
    assert.deepEqual([t.agents, t.ran], [[], ""]);
    assert.deepEqual(readdirSync(listed), ["Board call.m4a"]);
    // The agent's file turned off is not read by this line (settings.js counts what the folder holds, and refuses on that).
    const off = askWith({ files: [["Library/LaunchAgents/com.thebrimm.transcribe.plist.off", transcriptAgent([listed])]] }, ...BASE, "--drop-folder", listed, d.root);
    assert.deepEqual([off.status, off.out.startsWith("Not written: the drop folder holds a video already,")], [2, true], off.out);
    d.done();
  });
  it("names again the drop folder this Mac watches now while a video waits in it, and keeps it while only the exports folder changes (L1c, X1)", () => {
    const d = box();
    const own = join(d.dir, "Own", "Drop");
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, "Talk.mov"), "v");
    for (const args of [["--drop-folder", own], ["--exports-folder", join(d.dir, "Exports")]]) {
      const r = askWith({ settings: d.mine({ import: "light", dropPath: own }) }, ...BASE, ...args, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(lineOf(r, `  Its drop folder, on this Mac:  ${own}`), r.out);
      assert.deepEqual(r.agents.map(held), [agent(r, [own])]);
      assert.deepEqual(readdirSync(own), ["Talk.mov"]);
    }
    d.done();
  });
  it("refuses an exports folder that is the drop folder or nested with it, one of BRIMM Video's own folders, Work, the transcript tool's, her chat's or Zoom's, or a drop folder a Mac has marked, in settings.js's words, before anything is changed (L1c, X2 and finding 8)", () => {
    const d = box();
    const hers = join(d.root, "Drop", "Sallie's laptop");
    mkdirSync(hers, { recursive: true });
    writeFileSync(join(hers, ".brimm-watched-by"), "Sallie's laptop\n");
    const jasons = join(d.dir, "Shared", "In");
    mkdirSync(jasons, { recursive: true });
    writeFileSync(join(jasons, ".brimm-watched-by"), "Jason's MacBook\n");
    const macbook = join(d.dir, "The BRIMM DB", "BRIMM VIDEO MacBook");
    mkdirSync(macbook);
    const transfer = join(d.dir, "The BRIMM DB", "BRIMM VIDEO Transfer");
    const cannot = (what) => `the exports folder cannot be ${what}, or inside it`;
    const NESTED = "the drop folder cannot be the exports folder, or inside it, or hold it";
    for (const [args, why] of [
      [["--exports-folder", hers], cannot("Drop in BRIMM Video")],
      [["--switch-local", "--exports-folder", join(d.root, "Episodes")], cannot("Episodes in BRIMM Video")],
      [["--exports-folder", join(d.root, "Unedited Video", "Mac Studio")], NESTED],
      [["--drop", "Drop", "--exports-folder", join(d.root, "Drop", "Mac Studio")], NESTED],
      [["--drop-folder", (home) => `${home}/Desktop/Drop`, "--exports-folder", (home) => `${home}/BRIMM Video Work/Drop`], cannot("Drop in BRIMM Video Work")],
      [["--drop-folder", (home) => `${home}/Desktop/Drop`, "--exports-folder", (home) => `${home}/BRIMM Video Work`], cannot("BRIMM Video Work")],
      [["--switch-local", "--exports-folder", join(transfer, "Zoom Video Transfer")], cannot("BRIMM VIDEO Transfer")],
      [["--switch-local", "--exports-folder", macbook], cannot("BRIMM VIDEO MacBook")],
      [["--switch-local", "--exports-folder", (home) => `${home}/BRIMM Video Studio`], cannot("BRIMM Video Studio")],
      [["--switch-local", "--exports-folder", (home) => `${home}/Documents/Zoom`], cannot("Zoom's recordings")],
      [["--switch-local", "--exports-folder", jasons], marked("Jason's MacBook", jasons)],
      [["--switch-local", "--exports-folder", join(jasons, "HF")], markedAbove("Jason's MacBook", jasons)]
    ]) refused(askWith({ files: ["Desktop/.keep"] }, ...BASE, ...args, d.root), why);
    const listed = join(d.dir, "Other", "BRIMM Transcripts");
    const turnedOff = askWith({ files: [["Library/LaunchAgents/com.thebrimm.transcribe.plist.off", transcriptAgent([listed])]] }, ...BASE, "--switch-local", "--exports-folder", join(listed, "HF"), d.root);
    refused(turnedOff, "the exports folder cannot be a folder the transcript tool watches, or inside it");
    d.done();
  });
  it("refuses BRIMM VIDEO Transfer, Zoom Video Transfer in it and BRIMM VIDEO MacBook, beside BRIMM Video, as the drop folder, empty, whether the transcript tool's launch agent lists it or is not there (L1c, finding 8)", () => {
    const d = box();
    const transfer = join(d.dir, "The BRIMM DB", "BRIMM VIDEO Transfer");
    mkdirSync(join(transfer, "Zoom Video Transfer"), { recursive: true });
    const macbook = join(d.dir, "The BRIMM DB", "BRIMM VIDEO MacBook");
    mkdirSync(macbook);
    const listing = transcriptAgent([transfer, join(transfer, "Zoom Video Transfer"), macbook]);
    for (const given of [{}, { installed: { "com.thebrimm.transcribe": listing } }]) {
      for (const pick of [transfer, join(transfer, "Zoom Video Transfer")]) refused(askWith(given, ...BASE, "--drop-folder", pick, d.root), "the drop folder cannot be BRIMM VIDEO Transfer, or inside it, or hold it");
      refused(askWith(given, ...BASE, "--drop-folder", macbook, d.root), "the drop folder cannot be BRIMM VIDEO MacBook, or inside it, or hold it");
    }
    assert.deepEqual(readdirSync(transfer), ["Zoom Video Transfer"]);
    d.done();
  });
  it("refuses a drop folder the transcript tool watches, however either names it: through a link, with a slash at the end, or in other letter case; and one named by way of .. in settings.js's words (L1c, X4)", () => {
    const d = box();
    const real = join(d.dir, "Other", "BRIMM Transcripts");
    mkdirSync(real, { recursive: true });
    symlinkSync(join(d.dir, "Other"), join(d.dir, "Link"));
    const viaLink = join(d.dir, "Link", "BRIMM Transcripts");
    for (const listed of [real, viaLink]) {
      const installed = { "com.thebrimm.transcribe": transcriptAgent([listed]) };
      for (const pick of [real, viaLink, `${real}/`, join(d.dir, "Other", "brimm transcripts")]) {
        const r = askOn(installed, ...BASE, "--drop-folder", pick, d.root);
        assert.deepEqual([r.status, r.out], [2, `A folder is for transcripts or for unedited video, and not for both: ${pick} is watched for transcripts already, by com.thebrimm.transcribe. Take it off the transcript tool's list first, or name another folder.\n`], `${listed} ${pick}`);
        assert.deepEqual([r.agents, r.left, r.kept, r.ran], [[], LEFT, installed, ""]);
      }
      refused(askOn(installed, ...BASE, "--drop-folder", `${d.dir}/Other/x/../BRIMM Transcripts`, d.root), "the drop folder must be named by a whole path with no . or .. in it");
    }
    assert.equal(askWith({}, ...BASE, "--drop-folder", join(d.dir, "Other", "BRIMM Drop"), d.root).status, 0);
    d.done();
  });
  it("refuses a pick spelt through a folder that is not there and .., in settings.js's words, where install.sh's marker line could not see another Mac's marker (L1c, X1)", () => {
    const d = box();
    const jasons = join(d.dir, "In");
    mkdirSync(jasons);
    writeFileSync(join(jasons, ".brimm-watched-by"), "Jason's MacBook\n");
    writeFileSync(join(jasons, "Talk.mov"), "v");
    refused(askWith({ files: ["Desktop/.keep"] }, ...BASE, "--drop-folder", `${d.dir}/Nowhere/../In`, d.root), "the drop folder must be named by a whole path with no . or .. in it");
    assert.equal(existsSync(join(d.dir, "Nowhere")), false);
    const plain = askWith({ files: ["Desktop/.keep"] }, ...BASE, "--drop-folder", jasons, d.root);
    assert.deepEqual([plain.status, plain.out], [2, `The folder ${jasons} is watched by Jason's MacBook already. A drop folder is watched by one Mac only.\n`]);
    d.done();
  });
  it("names the exports folder it refuses when the run named none (L1c, X2)", () => {
    const d = box();
    const shared = join(d.dir, "Shared");
    mkdirSync(shared);
    writeFileSync(join(shared, ".brimm-watched-by"), "Jason's MacBook\n");
    const settings = d.mine({ import: "light", drop: "Drop", handoffVersion: 2, exportsPath: shared });
    const r = askWith({ settings }, ...BASE, d.root);
    assert.deepEqual([r.status, r.out], [2, `Not written: ${marked("Jason's MacBook", shared)}.\nThe exports folder is ${shared}, kept from before: name another with --exports-folder.\n\nNothing was changed.\n`]);
    assert.deepEqual([r.agents, r.ran], [[], ""]);
    const mended = askWith({ settings }, ...BASE, "--exports-folder", join(d.dir, "Exports"), d.root);
    assert.equal(mended.status, 0, mended.err + mended.out);
    assert.ok(lineOf(mended, `  Exports from HyperFrames, looked for in:  ${d.dir}/Exports`), mended.out);
    d.done();
  });
  it("takes each MacBook's move: Sallie's laptop with the transcript tool turned off, Jason's MacBook set up fresh with BRIMM VIDEO MacBook in the .plist, and a Mac that keeps its drop folder in Dropbox, each with exports in Dropbox or Downloads; and the letter-case re-pick (L1c)", () => {
    const d = box();
    const transfer = join(d.dir, "The BRIMM DB", "BRIMM VIDEO Transfer");
    mkdirSync(join(transfer, "Zoom Video Transfer"), { recursive: true });
    const macbook = join(d.dir, "The BRIMM DB", "BRIMM VIDEO MacBook");
    mkdirSync(macbook);
    const hers = join(d.root, "Drop", "Sallie's laptop");
    mkdirSync(hers, { recursive: true });
    writeFileSync(join(hers, ".brimm-watched-by"), "Sallie's laptop\n");
    const shared = join(d.dir, "The BRIMM DB", "HyperFrames exports");
    mkdirSync(shared);
    const off = ["Library/LaunchAgents/com.thebrimm.transcribe.plist.off", transcriptAgent([transfer, join(transfer, "Zoom Video Transfer")])];
    const laptop = { ...d.mine({ import: "light", drop: "Drop", handoffVersion: 2 }), machine: "Sallie's laptop" };
    const MB = ["--print", "--machine", "Sallie's laptop", "--import", "light", "--handoff", "2"];
    for (const args of [["--switch-local"], ["--drop-folder", (home) => `${home}/Desktop/Drop`]]) {
      for (const exports of [shared, (home) => `${home}/Downloads`]) {
        const r = askWith({ settings: laptop, files: [off, "Desktop/.keep", "Downloads/.keep"] }, ...MB, ...args, "--exports-folder", exports, d.root);
        assert.equal(r.status, 0, r.err + r.out);
        assert.ok(r.out.includes(`  The old drop folder:  ${hers}, no longer watched once this is done`), r.out);
      }
    }
    const j = askWith({ installed: { "com.thebrimm.transcribe": transcriptAgent([macbook]) }, files: ["Desktop/.keep"] }, "--print", "--machine", "Jason's MacBook", "--import", "light", "--handoff", "2", "--switch-local", "--exports-folder", shared, d.root);
    assert.equal(j.status, 0, j.err + j.out);
    assert.ok(lineOf(j, `  Its drop folder, on this Mac:  ${j.home}/BRIMM Video Work/Drop`), j.out);
    const k = askWith({ settings: laptop }, "--print", "--machine", "Sallie's laptop", "--import", "light", "--handoff", "2", "--drop", "Drop", "--exports-folder", shared, d.root);
    assert.equal(k.status, 0, k.err + k.out);
    const own = join(d.dir, "Own", "Drop");
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, "Talk.mov"), "v");
    const re = askWith({ settings: d.mine({ import: "light", dropPath: own }) }, ...BASE, "--drop-folder", join(d.dir, "own", "drop"), d.root);
    if (existsSync(join(d.dir, "own", "drop"))) {
      assert.equal(re.status, 0, re.out);
      assert.doesNotMatch(re.out, /The old drop folder:/);
    }
    assert.deepEqual(readdirSync(own), ["Talk.mov"]);
    d.done();
  });
  it("takes the Mac Studio's switch at P3-3, with Downloads as the exports folder, its old drop folder in Dropbox marked, and the transcript tool watching BRIMM VIDEO Transfer (L1c)", () => {
    const d = box();
    const transfer = join(d.dir, "The BRIMM DB", "BRIMM VIDEO Transfer");
    mkdirSync(join(transfer, "Zoom Video Transfer"), { recursive: true });
    const old = join(d.root, "Drop", "Mac Studio");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, ".brimm-watched-by"), "Mac Studio\n");
    writeFileSync(join(old, ".DS_Store"), "x");
    const installed = { "com.thebrimm.transcribe": transcriptAgent([transfer, join(transfer, "Zoom Video Transfer")]) };
    for (const args of [["--switch-local"], ["--drop-folder", (home) => `${home}/BRIMM Video Work/Drop`]]) {
      const r = askWith({ installed, settings: d.mine({ import: "light", drop: "Drop", handoffVersion: 2 }), files: ["BRIMM Video Studio/CLAUDE.md", "Downloads/.keep"] }, ...BASE, ...args, "--exports-folder", (home) => `${home}/Downloads`, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(lineOf(r, `  Its drop folder, on this Mac:  ${r.home}/BRIMM Video Work/Drop`), r.out);
      assert.ok(lineOf(r, `  Exports from HyperFrames, looked for in:  ${r.home}/Downloads`), r.out);
      assert.ok(r.out.includes(`  The old drop folder:  ${old}, no longer watched once this is done`), r.out);
      assert.doesNotMatch(r.out, /Warning:|Files and Folders|Make available offline/);
      assert.equal(r.kept["com.thebrimm.transcribe"], installed["com.thebrimm.transcribe"]);
      assert.match(r.out, /\nNothing was changed\.\n$/);
    }
    d.done();
  });
  it("says in its help which folders --drop-folder and --exports-folder refuse, that a cloud drop folder takes every video up, and that macOS may ask again after node is updated, never that it asks once (L1c)", () => {
    const help = ask("--print", "--help").out.replace(/^#\s+/gm, "").replace(/\s+/g, " ");
    for (const clause of [
      "It is refused when it is, is inside or holds a folder of BRIMM Video, BRIMM VIDEO Transfer, BRIMM VIDEO MacBook, BRIMM Video Work (but for Drop in it), her chat's folders, Zoom's, Downloads or the exports folder; when it holds a video already, which would be imported at once, or cannot be read, unless it is the folder this Mac watches now; when another Mac has marked it, or the transcript tool's launch agent lists it;",
      "A folder in Dropbox, iCloud Drive or another cloud folder is allowed with a warning: every video dropped there goes up to that cloud.",
      "For a folder in a cloud folder, under Desktop or Documents, or on another disk, macOS may ask whether node may read it, and again after node is updated.",
      "and not Episodes, References, Drop or Unedited Video in BRIMM Video, BRIMM Video Work, BRIMM VIDEO Transfer, BRIMM VIDEO MacBook, a folder the transcript tool watches, her chat's folders, Zoom's, Studio's settings folder, or a drop folder a Mac has marked as its own, nor a folder inside one."
    ]) assert.ok(help.includes(clause), `${clause}\n---\n${help}`);
    assert.doesNotMatch(help, /asks once/);
  });
  it("refuses a drop folder it must not watch, with settings.js's plain words, before anything is changed", () => {
    const d = box();
    for (const [pick, why] of [
      [() => d.root, "the drop folder cannot be BRIMM Video, or inside it, or hold it"],
      [() => join(d.root, "Drop", "Mac Studio"), "the drop folder cannot be Drop in BRIMM Video, or inside it, or hold it"],
      [() => join(d.root, "Episodes", "x"), "the drop folder cannot be Episodes in BRIMM Video, or inside it, or hold it"],
      [() => join(d.root, "Assets"), "the drop folder cannot be BRIMM Video, or inside it, or hold it"],
      [() => join(d.root, "Assets", "In"), "the drop folder cannot be BRIMM Video, or inside it, or hold it"],
      [() => join(d.root, "Inbox"), "the drop folder cannot be BRIMM Video, or inside it, or hold it"],
      [(home) => `${home}/Downloads`, "the drop folder cannot be Downloads, or inside it, or hold it"],
      [(home) => `${home}/BRIMM Video Work`, "the drop folder cannot be BRIMM Video Work, or inside it but for Drop, or hold it"],
      [(home) => `${home}/BRIMM Video Studio/Drop`, "the drop folder cannot be BRIMM Video Studio, or inside it, or hold it"],
      [() => "Desktop/Drop", "the drop folder must be a whole path"],
      [(home) => `${home}/Nowhere/Drop`, "the folder that is to hold the drop folder is not there"]
    ]) {
      const r = askWith({ files: ["Desktop/.keep"] }, ...BASE, "--drop-folder", pick, d.root);
      assert.deepEqual([r.status, r.out], [2, `Not written: ${why}.\n\nNothing was changed.\n`], why);
      assert.deepEqual([r.agents, r.ran], [[], ""]);
    }
    // The exports folder is refused too, as the drop folder.
    const same = askWith({ files: ["Desktop/.keep"] }, ...BASE, "--drop-folder", (home) => `${home}/Desktop/Drop`, "--exports-folder", (home) => `${home}/Desktop`, d.root);
    assert.deepEqual([same.status, same.out], [2, "Not written: the drop folder cannot be the exports folder, or inside it, or hold it.\n\nNothing was changed.\n"]);
    d.done();
  });
  it("refuses an exports folder that is, is inside or holds a drop folder in Dropbox, before anything is changed: the import would take every export (L1b fix 2)", () => {
    const d = box();
    for (const exports of [join(d.root, "Drop", "Mac Studio"), join(d.root, "Drop", "Mac Studio", "Exports"), join(d.root, "Drop")]) {
      const r = askWith({ settings: d.mine({ import: "light", drop: "Drop" }) }, ...BASE, "--exports-folder", exports, d.root);
      assert.deepEqual([r.status, r.out], [2, "Not written: the drop folder cannot be the exports folder, or inside it, or hold it.\n\nNothing was changed.\n"], exports);
      assert.deepEqual([r.agents, r.ran], [[], ""], exports);
    }
    d.done();
  });
  it("switches a Mac whose file says the full import, or has no import, to a drop folder of its own without --import light, and keeps what the file says (L1b fix 2)", () => {
    const d = box();
    const TOLD = ["--print", "--machine", "Mac Studio", "--handoff", "2"];
    for (const setting of ["full", undefined]) {
      const settings = d.mine({ drop: "Drop", ...(setting ? { import: setting } : {}) });
      const local = askWith({ settings }, ...TOLD, "--switch-local", d.root);
      assert.equal(local.status, 0, local.err + local.out);
      assert.ok(lineOf(local, `  Its drop folder, on this Mac:  ${local.home}/BRIMM Video Work/Drop`), local.out);
      assert.deepEqual([shown(local).dropPath, shown(local).import], [`${local.home}/BRIMM Video Work/Drop`, setting], String(setting));
      assert.deepEqual(local.agents.map(held), [agent(local, [`${local.home}/BRIMM Video Work/Drop`])]);
      const picked = askWith({ settings }, ...TOLD, "--drop-folder", (home) => `${home}/BRIMM Video Work/Drop`, "--exports-folder", (home) => `${home}/Movies/Exports`, d.root);
      assert.equal(picked.status, 0, picked.err + picked.out);
      assert.ok(lineOf(picked, `  Exports from HyperFrames, looked for in:  ${picked.home}/Movies/Exports`), picked.out);
      assert.deepEqual([shown(picked).dropPath, shown(picked).exportsPath, shown(picked).import], [`${picked.home}/BRIMM Video Work/Drop`, `${picked.home}/Movies/Exports`, setting], String(setting));
      assert.deepEqual(picked.agents.map(held), [agent(picked, [`${picked.home}/BRIMM Video Work/Drop`])]);
      for (const r of [local, picked]) {
        assert.equal(r.ran, "", String(setting));
        assert.match(r.out, /\nNothing was changed\.\n$/);
      }
    }
    d.done();
  });
  it("refuses --drop Drop on a Mac with a drop folder of its own unless --switch-back is given too, and goes back with it", () => {
    const d = box();
    const own = join(d.dir, "Own", "Drop");
    const settings = d.mine({ import: "light", dropPath: own });
    const refused = askWith({ settings }, ...BASE, "--drop", "Drop", d.root);
    assert.deepEqual([refused.status, refused.out], [2, `Not written: this Mac's drop folder is ${own}, on this Mac. To go back to a drop folder in Dropbox, give --switch-back as well.\n\nNothing was changed.\n`]);
    const back = askWith({ settings }, ...BASE, "--drop", "Drop", "--switch-back", d.root);
    assert.equal(back.status, 0, back.err + back.out);
    assert.ok(lineOf(back, `  Its drop folder, to make in Dropbox and watch:  ${d.root}/Drop/Mac Studio`), back.out);
    assert.doesNotMatch(back.out, /on this Mac:/);
    assert.equal(Object.hasOwn(shown(back), "dropPath"), false);
    assert.deepEqual(back.agents.map(held), [agent(back, [`${d.root}/Drop/Mac Studio`])]);
    // A run with no drop option keeps the folder the settings name.
    const kept = askWith({ settings }, ...BASE, d.root);
    assert.equal(kept.status, 0, kept.err + kept.out);
    assert.ok(lineOf(kept, `  Its drop folder, on this Mac:  ${own}`), kept.out);
    d.done();
  });
  it("refuses --switch-local with another way of naming the drop folder, and --drop-folder with --drop, before anything is changed", () => {
    const d = box();
    for (const args of [["--switch-local", "--drop", "Drop"], ["--switch-local", "--drop-folder", "/x/Drop"], ["--switch-local", "--switch-back"]]) {
      const r = ask(...BASE, ...args, d.root);
      assert.deepEqual([r.status, r.out], [2, "--switch-local picks the default drop folder on this Mac, so it does not go with --drop, --drop-folder or --switch-back.\n"], args.join(" "));
      assert.deepEqual([r.agents, r.left, r.ran], [[], [], ""]);
    }
    const both = askWith({ files: ["Desktop/.keep"] }, ...BASE, "--drop-folder", (home) => `${home}/Desktop/Drop`, "--drop", "Drop", d.root);
    assert.deepEqual([both.status, both.out], [2, "Not written: name the drop folder by --drop-folder or by --drop, not both.\n\nNothing was changed.\n"]);
    d.done();
  });
  it("shows an exports folder in Dropbox, with no warning, and keeps Downloads when it is not told one", () => {
    const d = box();
    const r = ask(...BASE, "--exports-folder", (home) => `${home}/Library/CloudStorage/Dropbox-X/HyperFrames exports`, d.root);
    assert.equal(r.status, 0, r.err + r.out);
    assert.ok(lineOf(r, `  Exports from HyperFrames, looked for in:  ${r.home}/Library/CloudStorage/Dropbox-X/HyperFrames exports`), r.out);
    assert.doesNotMatch(r.out, /Warning:/);
    assert.equal(shown(r).exportsPath, `${r.home}/Library/CloudStorage/Dropbox-X/HyperFrames exports`);
    const plain = ask(...BASE, d.root);
    assert.ok(lineOf(plain, `  Exports from HyperFrames, looked for in:  ${plain.home}/Downloads`), plain.out);
    assert.ok(lineOf(plain, `  The import status files, to make in Dropbox:  ${d.root}/Episodes/.importing`), plain.out);
    assert.ok(lineOf(plain, `  Once, in Finder:  Control-click ${d.root}/Unedited Video/Mac Studio and choose Make available offline, so that a video dropped there from another device is brought down at once`), plain.out);
    d.done();
  });
  it("makes the picked folder, and no status folder in Dropbox for it, in its real lines, and warns again at the end: read, not run", () => {
    const text = readFileSync(INSTALL, "utf8");
    assert.ok(text.includes('[[ -n "$local_drop" ]] || mkdir -p "$root/Episodes/.importing"'));
    const closing = text.slice(text.lastIndexOf('say "Done. Drop a video in:"'));
    assert.ok(closing.includes('if [[ -z "$local_drop" || "$cloud_name" == Dropbox ]]; then\n    say "Once, in Finder: Control-click that folder and choose Make available offline'), closing);
    assert.ok(closing.includes('[[ -z "$cloud_name" ]] || say "Warning: this drop folder is in $cloud_name.'), closing);
    assert.ok(closing.includes('[[ -z "$cloud_name" ]] || say "Warning: this drop folder is in $cloud_name. $cloud_up A video still syncing there can be imported late, or twice. A folder on this Mac is safer."'), closing);
    assert.ok(text.includes('cloud_up="Every video dropped there goes up to that cloud, a client or group session\'s recording too."') && text.includes('cloud_up="If it does, every video dropped there goes up to it, a client or group session\'s recording too."'), "cloud_up");
  });
});

describe("the full import is gone (Phase 2, F4)", { skip: notAMac }, () => {
  it("--import full prints that the full import is gone, changes nothing and ends 2, on a Mac set up with --machine or not", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    for (const args of [["--machine", "Mac Studio", "--import", "full", root], ["--import", "full", "/Volumes/Work/Unedited video"], ["--machine", "Mac Studio", "--drop", "Drop", "--import", "full", root], ["--machine", "Mac Studio", "--drop", "Drop", "--switch-back", "--import", "full", root]]) {
      const r = ask("--print", ...args);
      assert.deepEqual([r.status, r.out], [2, "The full import is gone: this Mac imports lightly.\n"], args.join(" "));
      assert.deepEqual([r.agents, r.left, r.ran], [[], [], ""]);
    }
    // --import light is as it was.
    assert.equal(ask("--print", "--machine", "Mac Studio", "--import", "light", root).status, 0);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("the transcriber's model, pinned (Studio app phase 4)", { skip: notAMac }, () => {
  const sha = (words) => createHash("sha256").update(words).digest("hex");
  const WHY = "The pin of the transcriber's model, tool/whisper-model.pin.json, does not hold its address on Hugging Face at one revision and its SHA-256, so the installer changed nothing.";
  /** A copy of the tool, without its tests, in a folder made for the test, as the pin test for the command line makes it. */
  const copyOfTheTool = () => {
    const copy = realpathSync(mkdtempSync(join(tmpdir(), "brimm-checkout-")));
    const tool = join(copy, "BRIMM video", "tool");
    cpSync(HERE, tool, { recursive: true, filter: (src) => src !== join(HERE, "tests") });
    return { copy, tool, install: join(tool, "install.sh"), pin: join(tool, "whisper-model.pin.json") };
  };
  const dropboxRoot = () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    return { root, done: () => rmSync(dir, { recursive: true, force: true }) };
  };
  it("pins the model at one revision of Hugging Face's whisper.cpp, by its SHA-256, under the name run.js and the installer give it", () => {
    assert.deepEqual(Object.keys(PINNED).sort(), ["sha256", "url"]);
    assert.match(PINNED.url, /^https:\/\/huggingface\.co\/ggerganov\/whisper\.cpp\/resolve\/[0-9a-f]{40}\/ggml-large-v3-turbo\.bin$/);
    assert.match(PINNED.sha256, /^[0-9a-f]{64}$/);
    const name = /const MODEL_NAME = "([^"]+)";/.exec(readFileSync(join(HERE, "run.js"), "utf8"))?.[1];
    assert.equal(basename(PINNED.url), name);
    assert.equal(basename(PINNED.url), basename(MODEL));
    assert.doesNotMatch(text, /resolve\/main/);
  });
  /** Nothing was changed: the home folder holds only the model the test put there, and nothing was run. */
  const unchanged = (r) => {
    assert.deepEqual([r.left, r.ran], [["Library", "Library/Application Support", "Library/Application Support/BRIMM Transcribe", `${MODEL}`], ""]);
    assert.match(r.out, /\nNothing was changed\.\n$/);
  };
  it("checks a model already here against the pin: here already when its SHA-256 is the pin's, downloaded again when it is not", () => {
    const { copy, install, pin } = copyOfTheTool();
    try {
      writeFileSync(pin, JSON.stringify({ url: PINNED.url, sha256: sha("the model, made for the test") }, null, 2) + "\n");
      const right = askWith({ install, files: [[MODEL, "the model, made for the test"]] }, "--print", "/Volumes/Work/Unedited video");
      assert.equal(right.status, 0, right.err);
      assert.ok(right.out.includes("\n  Model:  here already, and its SHA-256 is the pin's\n"), right.out);
      unchanged(right);
      const wrong = askWith({ install, files: [[MODEL, "another model"]] }, "--print", "/Volumes/Work/Unedited video");
      assert.equal(wrong.status, 0, wrong.err);
      assert.ok(wrong.out.includes(`\n  Model:  here, but its SHA-256 is not the pin's, so the pinned one is downloaded, about 1.6 GB, from ${PINNED.url}, and replaces it only when its SHA-256 is the pin's, ${sha("the model, made for the test")} (tool/whisper-model.pin.json)\n`), wrong.out);
      unchanged(wrong);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
  it("refuses, before it changes anything, a pin it cannot read an address at one revision and a SHA-256 from, whether or not the model is here", () => {
    const { copy, install, pin } = copyOfTheTool();
    const d = dropboxRoot();
    const pinned = (more) => JSON.stringify({ url: PINNED.url, sha256: PINNED.sha256, ...more }, null, 2) + "\n";
    try {
      for (const [what, text] of [
        ["no pin file", null],
        ["an empty one", ""],
        ["one that is not JSON", "url and sha"],
        ["an address at main", pinned({ url: PINNED.url.replace(/resolve\/[0-9a-f]{40}\//, "resolve/main/") })],
        ["an address on another host", pinned({ url: PINNED.url.replace("huggingface.co", "huggingface.co.example.invalid") })],
        ["an address with http", pinned({ url: PINNED.url.replace("https:", "http:") })],
        ["a SHA-256 cut short", pinned({ sha256: PINNED.sha256.slice(0, 63) })],
        ["a SHA-256 in capitals", pinned({ sha256: PINNED.sha256.toUpperCase() })],
        ["a SHA-256 alone", JSON.stringify({ sha256: PINNED.sha256 }, null, 2) + "\n"]
      ]) {
        if (text === null) rmSync(pin, { force: true });
        else writeFileSync(pin, text);
        for (const args of [["--print", "/Volumes/Work/Unedited video"], ["--print", "--machine", "Mac Studio", d.root]]) {
          for (const files of [[], [MODEL]]) {
            const r = askWith({ install, files }, ...args);
            assert.deepEqual([r.status, r.out], [2, WHY + "\n\nNothing was changed.\n"], what + " " + args.join(" "));
            assert.deepEqual([r.left, r.ran], [files.length ? ["Library", "Library/Application Support", "Library/Application Support/BRIMM Transcribe", MODEL] : [], ""], what);
          }
        }
      }
    } finally {
      rmSync(copy, { recursive: true, force: true });
      d.done();
    }
  });
  it("tells the model's SHA-256 as node reads it (the function alone, in zsh)", { skip: noZsh }, () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-sha-"));
    try {
      const file = join(dir, "model.bin");
      writeFileSync(file, "made for the test\n");
      const script = (path) => `node="${process.execPath}"\n${functionOf("model_sha256")}model_sha256 "${path}"`;
      const r = spawnSync("/bin/zsh", ["-c", script(file)], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
      assert.deepEqual([r.status, r.stdout], [0, sha("made for the test\n") + "\n"], r.stderr);
      const gone = spawnSync("/bin/zsh", ["-c", script(join(dir, "missing.bin"))], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
      assert.equal(gone.stdout, "");
      assert.notEqual(gone.status, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("keeps a download only when its SHA-256 is the pin's: a page that is not the model, or a cut-short file, is taken away and said (its own lines, run alone in zsh)", { skip: noZsh }, () => {
    // From the line that reads the model's SHA-256 when the summary read none, which is so here (model_has is empty), to the closing fi.
    const from = '\n[[ ! -f "$MODEL" || -n "$model_has" ]] || model_has="$(model_sha256 "$MODEL" || true)"\nif [[ ! -f "$MODEL" || "$model_has" != "$MODEL_SHA256" ]]; then\n';
    const at = text.indexOf(from);
    assert.ok(at >= 0, "the download's block, in install.sh");
    const block = text.slice(at + 1, text.indexOf("\nfi\n", at) + 4);
    const WIFI = "<html><body>Sign in to the Wi-Fi</body></html>";
    const MODEL_WORDS = "the model, made for the test";
    const run = ({ gives, sha256, here, curlExit }) => {
      const dir = mkdtempSync(join(tmpdir(), "brimm-download-"));
      try {
        mkdirSync(join(dir, "bin"));
        writeFileSync(join(dir, "bin", "curl"), '#!/bin/sh\necho "$*" > "$ASKED"\nwhile [ "$1" != "-o" ]; do shift; done\nprintf %s "$GIVES" > "$2"\n[ -z "${CURL_EXIT:-}" ] || exit "$CURL_EXIT"\n');
        chmodSync(join(dir, "bin", "curl"), 0o755);
        const modelDir = join(dir, "models");
        const model = join(modelDir, "ggml-large-v3-turbo.bin");
        if (here !== undefined) {
          mkdirSync(modelDir);
          writeFileSync(model, here);
        }
        const script = `set -euo pipefail\nMODEL_DIR="${modelDir}"\nMODEL="$MODEL_DIR/ggml-large-v3-turbo.bin"\nMODEL_URL="${PINNED.url}"\nMODEL_SHA256="${sha256}"\nnode="${process.execPath}"\nmodel_has=""\n${functionOf("say")}${functionOf("model_sha256")}${block}\nprint -r -- "went on"\n`;
        const r = spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin`, GIVES: gives, ASKED: join(dir, "curl-asked"), ...(curlExit ? { CURL_EXIT: String(curlExit) } : {}) } });
        const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);
        return { status: r.status, out: r.stdout, err: r.stderr, model: read(model), part: existsSync(`${model}.part`), asked: read(join(dir, "curl-asked")), modelPath: model };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };
    // Not here: a page that is not the model is not kept.
    let r = run({ gives: WIFI, sha256: PINNED.sha256 });
    assert.equal(r.status, 1, r.err);
    assert.ok(r.out.includes("It was not kept. Run this again."), r.out);
    assert.ok(r.out.includes(`its SHA-256 is ${sha(WIFI)}, and the pin's is ${PINNED.sha256}`), r.out);
    assert.deepEqual([r.model, r.part], [null, false]);
    assert.equal(r.asked.trim(), `-L --fail --progress-bar -o ${r.modelPath}.part ${PINNED.url}`);
    // Not here: the model, whole, is kept and the run goes on.
    r = run({ gives: MODEL_WORDS, sha256: sha(MODEL_WORDS) });
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.endsWith("went on\n"), r.out);
    assert.deepEqual([r.model, r.part], [MODEL_WORDS, false]);
    // Here, but not the pin's: a bad download leaves it as it was, and a good one replaces it.
    r = run({ gives: WIFI, sha256: PINNED.sha256, here: "another model" });
    assert.equal(r.status, 1, r.err);
    assert.deepEqual([r.model, r.part], ["another model", false]);
    r = run({ gives: MODEL_WORDS, sha256: sha(MODEL_WORDS), here: "another model" });
    assert.equal(r.status, 0, r.err);
    assert.deepEqual([r.model, r.part], [MODEL_WORDS, false]);
    // Curl itself fails part-way (its exit 18): the part is taken away, the installer says so and ends 1, and a model that was here is left as it was.
    for (const here of [undefined, "another model"]) {
      r = run({ gives: MODEL_WORDS.slice(0, 7), sha256: sha(MODEL_WORDS), here, curlExit: 18 });
      assert.equal(r.status, 1, r.err);
      assert.ok(r.out.includes("The model could not be downloaded whole"), r.out);
      assert.ok(!r.out.includes("went on"), r.out);
      assert.deepEqual([r.model, r.part], [here ?? null, false]);
    }
    // Here and the pin's: nothing is asked of curl.
    r = run({ gives: MODEL_WORDS, sha256: sha(MODEL_WORDS), here: MODEL_WORDS });
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, "went on\n");
    assert.deepEqual([r.model, r.part, r.asked], [MODEL_WORDS, false, null]);
  });
  it("reads the model's SHA-256 once: what the summary read is kept for the download's decision, and it is read there only when there is no answer yet (their own lines, run alone in zsh)", { skip: noZsh }, () => {
    // The summary's lines about the model, and the download's, each from its first line to its closing fi.
    const summaryAt = text.indexOf("\n# A model that is here is checked against the pin");
    assert.ok(summaryAt >= 0, "the summary's lines about the model, in install.sh");
    const summary = text.slice(summaryAt + 1, text.indexOf("\nfi\n", summaryAt) + 4);
    assert.ok(summary.includes('say "  Model:  here already, and its SHA-256 is the pin\'s"'), summary);
    const made = text.indexOf('\n  mkdir -p "$MODEL_DIR"\n');
    assert.ok(made >= 0, "the download's block, in install.sh");
    const download = text.slice(text.lastIndexOf("\n\n", made) + 2, text.indexOf("\nfi\n", made) + 4);
    const MODEL_WORDS = "the model, made for the test";
    const HERE_ALREADY = "  Model:  here already, and its SHA-256 is the pin's\n";
    const NOT_THE_PINS = (model) => `  Model:  here, but its SHA-256 is not the pin's, so the pinned one is downloaded, about 1.6 GB, from ${PINNED.url}, and replaces it only when its SHA-256 is the pin's, ${sha(MODEL_WORDS)} (tool/whisper-model.pin.json)\n`;
    const ONCE_NODE = "  Model:  here; its SHA-256 is checked against the pin's once node is installed\n";
    const DOWNLOADING = "Downloading the model. This is done once.\n";
    // `first` is the node the summary has and `later` the one found again after Homebrew: "counting" is this node, which writes down
    // each file it is asked to read; "none" is no node; "broken" writes the file down and reads nothing.
    const run = ({ here, first = "counting", later = "counting" }) => {
      const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-once-")));
      try {
        mkdirSync(join(dir, "bin"));
        const read = join(dir, "read");
        const stand = (name, last) => {
          writeFileSync(join(dir, "bin", name), `#!/bin/sh\nfor a; do file="$a"; done\necho "$file" >> "${read}"\n${last}\n`);
          chmodSync(join(dir, "bin", name), 0o755);
          return join(dir, "bin", name);
        };
        const nodes = { counting: stand("counting", `exec "${process.execPath}" "$@"`), broken: stand("broken", "exit 1"), none: "" };
        writeFileSync(join(dir, "bin", "curl"), '#!/bin/sh\necho "$*" > "$ASKED"\nwhile [ "$1" != "-o" ]; do shift; done\nprintf %s "$GIVES" > "$2"\n');
        chmodSync(join(dir, "bin", "curl"), 0o755);
        const modelDir = join(dir, "models");
        const model = join(modelDir, "ggml-large-v3-turbo.bin");
        if (here !== undefined) {
          mkdirSync(modelDir);
          writeFileSync(model, here);
        }
        const script = `set -euo pipefail\nMODEL_DIR="${modelDir}"\nMODEL="$MODEL_DIR/ggml-large-v3-turbo.bin"\nMODEL_URL="${PINNED.url}"\nMODEL_SHA256="${sha(MODEL_WORDS)}"\n${functionOf("say")}${functionOf("model_sha256")}node="${nodes[first]}"\n${summary}node="${nodes[later]}"\n${download}print -r -- "went on"\n`;
        const r = spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin`, GIVES: MODEL_WORDS, ASKED: join(dir, "curl-asked") } });
        const names = existsSync(read) ? readFileSync(read, "utf8").split("\n").filter(Boolean).map((file) => (file === model ? "the model" : file === `${model}.part` ? "the download" : file)) : [];
        return { status: r.status, out: r.stdout.replaceAll(model, "<model>"), err: r.stderr, read: names, model: existsSync(model) ? readFileSync(model, "utf8") : null, fetched: existsSync(join(dir, "curl-asked")) };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };
    // Here and the pin's: read once, for the summary, and never again.
    let r = run({ here: MODEL_WORDS });
    assert.deepEqual([r.status, r.out, r.read, r.fetched], [0, `${HERE_ALREADY}went on\n`, ["the model"], false], r.err);
    // Here, but not the pin's: read once, and the answer the summary gave is the one the download goes by. The download is read too.
    r = run({ here: "another model" });
    assert.deepEqual([r.status, r.out, r.read, r.model], [0, `${NOT_THE_PINS()}${DOWNLOADING}went on\n`, ["the model", "the download"], MODEL_WORDS], r.err);
    // Here, with no node until Homebrew installs one: the summary reads nothing, so it is read once node is found again.
    r = run({ here: MODEL_WORDS, first: "none" });
    assert.deepEqual([r.status, r.out, r.read, r.fetched], [0, `${ONCE_NODE}went on\n`, ["the model"], false], r.err);
    r = run({ here: "another model", first: "none" });
    assert.deepEqual([r.status, r.out, r.read, r.model], [0, `${ONCE_NODE}${DOWNLOADING}went on\n`, ["the model", "the download"], MODEL_WORDS], r.err);
    // Here, and the first reading said nothing: there is no answer to keep, so it is read again by the node found again.
    r = run({ here: MODEL_WORDS, first: "broken" });
    assert.deepEqual([r.status, r.out, r.read, r.fetched], [0, `${NOT_THE_PINS()}went on\n`, ["the model", "the model"], false], r.err);
    // Not here: nothing to read until it is downloaded.
    r = run({});
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.startsWith("  Model:  to download, about 1.6 GB, to <model>, from ") && r.out.endsWith(`\n${DOWNLOADING}went on\n`), r.out);
    assert.deepEqual([r.read, r.model], [["the download"], MODEL_WORDS]);
  });
  it("says in its help that the model is downloaded at the pinned revision, and kept only when its SHA-256 is the pin's", () => {
    const r = ask("--print", "--help");
    assert.ok(r.out.replace(/\s+/g, " ").includes("downloads the transcriber's model once (about 1.6 GB) when it is not here, at the revision tool/whisper-model.pin.json pins, and keeps it only when its SHA-256 is the pin's,"), r.out);
  });
});

describe("BRIMM Video Studio's own copy of Studio (--tools; Studio app phase 4), asked what it would do", { skip: notAMac }, () => {
  let copy;
  before(() => {
    copy = appCopy();
  });
  after(() => copy.done());
  /** A folder made for one test that stands for The BRIMM DB in Dropbox, with BRIMM Video in it, as the --machine tests make it. */
  function dropbox() {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    return { dir, root, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  const ALSO = "\n\nNothing was changed.\n";
  const APPS_COPY_LINE = "This is BRIMM Video Studio's own copy of Studio (it has a build.json beside tool/), so it is set up only with the app's own programs, never Homebrew's. Open BRIMM Video Studio and choose Repair.";
  const GIT_CHECKOUT_LINE = "--tools and --app are for BRIMM Video Studio's own copy of Studio, which has a build.json beside tool/. This is a git checkout, which is set up with Homebrew's programs: run this again without them.";
  const HELPERS_LINE = (tools) => `  Studio's helpers, compiled:  in ${tools}: ${HELPERS.map((h) => `brimm-${h}`).join(", ")}`;
  it("names BRIMM Video Studio, as macOS does, in the line a setup ends on: access.js --setup-line, run from the app's own copy (review finding 1)", () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "brimm-home-")));
    try {
      const node = `${copy.tools}/node`;
      const ok = (folder) => ({ state: "ok", code: "", at: 1, since: 1, folder, node, okNode: node });
      writeAccess(home, { version: 1, looking: null, told: {}, places: { drop: ok(join(home, "Drop")), episodes: ok(join(home, "Episodes")) } });
      const r = spawnSync(node, [join(copy.tool, "access.js"), "--setup-line"], { env: { ...process.env, BRIMM_VIDEO_HOME: home }, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, "  Files and Folders, at the end:  BRIMM Video Studio may look in the drop folder and in Dropbox.\n");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it("takes every program from the folder after --tools on a Mac with no Homebrew, and runs the background job with node from there", () => {
    const d = dropbox();
    try {
      const drop = `${d.root}/Unedited Video/Mac Studio`;
      const r = askWith({ bare: true, install: copy.install }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.deepEqual(r.agents[0].ProgramArguments, [`${copy.tools}/node`, `${copy.tool}/unedited.js`, "--watch", drop]);
      assert.equal(r.agents[0].EnvironmentVariables.PATH, `${copy.tools}:/usr/bin:/bin`);
      assert.ok(!("AssociatedBundleIdentifiers" in r.agents[0]));
      for (const line of [
        HELPERS_LINE(copy.tools),
        `  Programs, BRIMM Video Studio's own:  in ${copy.tools}: node ${process.version}, npm, ffmpeg, ffprobe, whisper-cli`,
        "  By hand afterwards:  the Getting Started guide, which BRIMM Video Studio opens when the setup is done"
      ]) assert.ok(r.out.includes(`\n${line}\n`), `${line}\n---\n${r.out}`);
      assert.ok(r.out.includes(`"checkout": "${copy.checkout}"`), r.out);
      assert.doesNotMatch(r.out, /Homebrew|brew |Xcode|xcode-select|Swift/);
      changedNothing(r);
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  it("takes the app's programs over Homebrew's and the PATH's", () => {
    const d = dropbox();
    try {
      const r = askWith({ install: copy.install, ffmpegSays: { hwaccels: "Hardware acceleration methods:\n", filters: "Filters:\n", version: "ffmpeg version 1.0 from the PATH" } }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.equal(r.asked, "");
      assert.equal(r.agents[0].ProgramArguments[0], `${copy.tools}/node`);
      assert.ok(r.out.includes("this Mac's ffmpeg (ffmpeg version 9.0.2) can make an HDR video standard"), r.out);
      assert.ok(!r.out.includes("from the PATH"), r.out);
    } finally {
      d.done();
    }
  });
  it("says the app's ffmpeg may be damaged, and never names brew, when it lacks what an HDR video needs", () => {
    const bad = appCopy({ lists: { ...HDR_LISTS, hwaccels: "Hardware acceleration methods:\n" } });
    const d = dropbox();
    try {
      const r = askWith({ bare: true, install: bad.install }, "--print", "--machine", "Mac Studio", "--tools", bad.tools, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(r.out.includes(`\n  HDR video:  this Mac's ffmpeg (ffmpeg version 9.0.2) cannot make an HDR video standard, which an iPhone's clip is by default, so the working copy refuses every one: it has no videotoolbox hwaccel. ${DAMAGED}\n`), r.out);
      assert.doesNotMatch(r.out, /brew/);
    } finally {
      d.done();
      bad.done();
    }
  });
  it("refuses a program or a helper missing from the folder, naming each, before anything is changed", () => {
    const d = dropbox();
    const ask1 = () => askWith({ bare: true, install: copy.install }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, d.root);
    const away = (names, then) => {
      for (const name of names) renameSync(join(copy.tools, name), join(copy.tools, `${name}.away`));
      try {
        return then();
      } finally {
        for (const name of names) renameSync(join(copy.tools, `${name}.away`), join(copy.tools, name));
      }
    };
    try {
      for (const name of [...TOOLS_PROGRAMS, ...HELPERS.map((h) => `brimm-${h}`)]) {
        const r = away([name], ask1);
        assert.deepEqual([r.status, r.out], [2, `BRIMM Video Studio's own programs are not all in ${copy.tools}. Missing: ${name}. ${DAMAGED}${ALSO}`], name);
        assert.deepEqual([r.left, r.ran], [[], ""], name);
      }
      const two = away(["ffprobe", "brimm-faces"], ask1);
      assert.deepEqual([two.status, two.out], [2, `BRIMM Video Studio's own programs are not all in ${copy.tools}. Missing: ffprobe, brimm-faces. ${DAMAGED}${ALSO}`]);
      assert.deepEqual([two.left, two.ran], [[], ""]);
      // A file that cannot be run counts as missing.
      chmodSync(join(copy.tools, "whisper-cli"), 0o644);
      try {
        const r = ask1();
        assert.deepEqual([r.status, r.out], [2, `BRIMM Video Studio's own programs are not all in ${copy.tools}. Missing: whisper-cli. ${DAMAGED}${ALSO}`]);
      } finally {
        chmodSync(join(copy.tools, "whisper-cli"), 0o755);
      }
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  it("refuses a folder after --tools that is not a folder", () => {
    const d = dropbox();
    try {
      const gone = join(copy.dir, "no such folder");
      const r = askWith({ bare: true, install: copy.install }, "--print", "--machine", "Mac Studio", "--tools", gone, d.root);
      assert.deepEqual([r.status, r.out], [2, `The folder after --tools is not a folder: ${gone}. ${DAMAGED}${ALSO}`]);
      assert.deepEqual([r.left, r.ran], [[], ""]);
    } finally {
      d.done();
    }
  });
  it("refuses a node older than 22 in the folder", () => {
    const old = appCopy({ oldNode: true });
    const d = dropbox();
    try {
      const r = askWith({ bare: true, install: old.install }, "--print", "--machine", "Mac Studio", "--tools", old.tools, d.root);
      assert.deepEqual([r.status, r.out], [2, `BRIMM Video Studio's own node, in ${old.tools}, is v20.11.0, and Studio needs 22 or later. ${DAMAGED}${ALSO}`]);
      assert.deepEqual([r.left, r.ran], [[], ""]);
    } finally {
      d.done();
      old.done();
    }
  });
  it("refuses a node that cannot be run at all, in words that do not name a version", () => {
    const dead = appCopy({ deadNode: true });
    const d = dropbox();
    try {
      const r = askWith({ bare: true, install: dead.install }, "--print", "--machine", "Mac Studio", "--tools", dead.tools, d.root);
      assert.deepEqual([r.status, r.out], [2, `BRIMM Video Studio's own node, in ${dead.tools}, cannot be run. ${DAMAGED}${ALSO}`]);
      assert.deepEqual([r.left, r.ran], [[], ""]);
    } finally {
      d.done();
      dead.done();
    }
  });
  it("refuses --tools from a git checkout, and the app's own copy without --tools, before anything is changed", () => {
    const d = dropbox();
    try {
      const git = ask("--print", "--machine", "Mac Studio", "--tools", copy.tools, d.root);
      assert.deepEqual([git.status, git.out], [2, GIT_CHECKOUT_LINE + ALSO]);
      assert.deepEqual([git.left, git.ran], [[], ""]);
      const same = (r) => {
        assert.deepEqual([r.status, r.out], [2, APPS_COPY_LINE + ALSO]);
        assert.deepEqual([r.left, r.ran], [[], ""]);
      };
      same(askWith({ install: copy.install }, "--print", "--machine", "Mac Studio", d.root));
      same(askWith({ install: copy.install }, "--print", "/Volumes/Work/Unedited video"));
      // A build file that is a folder, or a link to nowhere, is there all the same.
      const file = join(copy.checkout, "build.json");
      const kept = readFileSync(file, "utf8");
      rmSync(file);
      try {
        mkdirSync(file);
        same(askWith({ install: copy.install }, "--print", "--machine", "Mac Studio", d.root));
        rmSync(file, { recursive: true });
        symlinkSync(join(copy.dir, "nowhere.json"), file);
        same(askWith({ install: copy.install }, "--print", "--machine", "Mac Studio", d.root));
      } finally {
        rmSync(file, { recursive: true, force: true });
        writeFileSync(file, kept);
      }
    } finally {
      d.done();
    }
  });
  it("refuses --tools and --app where they do not belong, plainly and before anything else", () => {
    const d = dropbox();
    const SET = '--machine "<this Mac>" --tools "<bin>" --app "<BRIMM Video Studio.app>" "<path to BRIMM Video>"';
    try {
      for (const [args, line] of [
        [["--machine", "Mac Studio", d.root, "--tools"], 'Say which folder after --tools, as --tools "<path>".'],
        [["--tools", "--machine", "Mac Studio", d.root], 'Say which folder after --tools, as --tools "<path>".'],
        [["--machine", "Mac Studio", d.root, "--app"], 'Say which app after --app, as --app "<path>".'],
        [["--remove", "--tools", "/x"], "--remove stops the watching and changes no settings, so it does not take --tools or --app."],
        [["--remove", "--app", "/x"], "--remove stops the watching and changes no settings, so it does not take --tools or --app."],
        [["--machine", "Mac Studio", "--app", "/x", d.root], `--app goes with --tools, the folder of the app's own programs: ./install.sh ${SET}`],
        [["--tools", "/x", "/Volumes/Work/Unedited video"], `--tools and --app are for a Mac set up with --machine, as BRIMM Video Studio sets one up: ./install.sh ${SET}`]
      ]) {
        const r = ask("--print", ...args);
        assert.deepEqual([r.status, r.out], [2, line + "\n"], args.join(" "));
        assert.deepEqual([r.left, r.ran], [[], ""], args.join(" "));
      }
    } finally {
      d.done();
    }
  });
  it("never looks for brew with --tools: its lines, read", () => {
    assert.equal(text.split('"$brew" install').length - 1, 1);
    assert.equal(text.split('brew=""').length - 1, 1);
    assert.equal(text.split('brew="$(find_program brew || true)"').length - 1, 1);
    assert.ok(text.includes('\nbrew=""\n[[ -n "$tools" ]] || brew="$(find_program brew || true)"\n'));
  });
  it("says in its help how BRIMM Video Studio sets a Mac up with --tools", () => {
    const r = ask("--print", "--help");
    assert.ok(r.out.replace(/\s+/g, " ").includes("set this Mac up as BRIMM Video Studio does, from the app's own copy of Studio, which has a build.json beside tool/ and is never set up without --tools (and a git checkout never with it). Every program is the app's own, in <bin>: node, npm, ffmpeg, ffprobe, whisper-cli and Studio's compiled helpers. Homebrew is never looked for or run, and Xcode's tools are not needed."), r.out);
  });
});

describe("BRIMM Video Studio's background job through the app (--app; Studio app phase 4), asked what it would do", { skip: notAMac }, () => {
  let copy;
  let other;
  before(() => {
    copy = appCopy();
    other = appCopy();
  });
  after(() => {
    copy.done();
    other.done();
  });
  function dropbox() {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    return { dir, root, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  const ALSO = "\n\nNothing was changed.\n";
  const askApp = (c, ...more) => askWith({ bare: true, install: c.install }, "--print", "--machine", "Mac Studio", "--tools", c.tools, "--app", c.app, ...more);
  const NOT_WHOLE = (app, reason) => `The app after --app is not a whole BRIMM Video Studio (${app}): ${reason} ${DAMAGED}${ALSO}`;
  it("runs the background job as the app's own program with --agent, and names the app to macOS", () => {
    const d = dropbox();
    try {
      const drop = `${d.root}/Unedited Video/Mac Studio`;
      const r = askApp(copy, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      const log = join(r.home, "Library/Logs/brimm-video.log");
      assert.deepEqual(held(r.agents[0]), {
        Label: "com.thebrimm.unedited",
        ProgramArguments: [`${copy.app}/Contents/MacOS/BRIMM Video Studio`, "--agent", "--watch", drop],
        AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"],
        WatchPaths: [drop],
        RunAtLoad: true,
        EnvironmentVariables: { PATH: `${copy.tools}:/usr/bin:/bin` },
        StandardOutPath: log,
        StandardErrorPath: log
      });
      changedNothing(r);
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  it("gives the Mac its upkeep agent: the app's program with --upkeep every fifteen minutes, again after a 75, in the log-in session", () => {
    const d = dropbox();
    try {
      const r = askApp(copy, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      const log = join(r.home, "Library/Logs/brimm-video-upkeep.log");
      assert.equal(r.agents.length, 2, r.out);
      assert.deepEqual(held(r.agents[1]), {
        Label: "com.thebrimm.upkeep",
        ProgramArguments: [`${copy.app}/Contents/MacOS/BRIMM Video Studio`, "--upkeep"],
        AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"],
        StartInterval: 900,
        KeepAlive: { SuccessfulExit: false },
        ThrottleInterval: 30,
        LimitLoadToSessionType: "Aqua",
        EnvironmentVariables: { PATH: `${copy.tools}:/usr/bin:/bin` },
        StandardOutPath: log,
        StandardErrorPath: log
      });
      assert.ok(r.out.includes(`\nThis is what the Mac would be given for its upkeep, at ${r.home}/Library/LaunchAgents/com.thebrimm.upkeep.plist:\n`), r.out);
      changedNothing(r);
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  it("takes --from-upkeep with --app, and refuses it without", () => {
    const d = dropbox();
    try {
      const r = askApp(copy, "--from-upkeep", d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.equal(r.agents.length, 2, r.out);
      changedNothing(r);
      const refused = "--from-upkeep is for BRIMM Video Studio's own update, which gives --app too.\n";
      for (const without of [
        ask("--print", "--from-upkeep", "/Volumes/Work/Main"),
        askWith({ bare: true, install: copy.install }, "--print", "--machine", "Mac Studio", "--from-upkeep", d.root),
        askWith({ bare: true, install: copy.install }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, "--from-upkeep", d.root)
      ]) {
        assert.deepEqual([without.status, without.out], [2, refused]);
        assert.deepEqual([without.left, without.ran], [[], ""]);
      }
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  it("a run without --app takes any upkeep agent away (its lines, read)", () => {
    const at = text.indexOf('\nif [[ -n "$app_exe" ]]; then\n  write_whole "$UPKEEP_FILE" upkeep_agent\n');
    assert.ok(at >= 0, "the upkeep agent's lines, in install.sh");
    const block = text.slice(at + 1, text.indexOf("\nfi\n", at) + 4);
    assert.ok(block.endsWith("\nelse\n  drop_upkeep\nfi\n"), block);
  });
  it("passes --rules-only on after --agent", () => {
    const d = dropbox();
    try {
      const r = askApp(copy, "--rules-only", d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.deepEqual(r.agents[0].ProgramArguments, [`${copy.app}/Contents/MacOS/BRIMM Video Studio`, "--agent", "--rules-only", "--watch", `${d.root}/Unedited Video/Mac Studio`]);
    } finally {
      d.done();
    }
  });
  it("runs the check of Claude through the app too (its writer, run alone)", { skip: noZsh }, () => {
    const writer = text.slice(text.indexOf("check_agent() {"), text.indexOf("\n}\n", text.indexOf("check_agent() {")) + 3);
    const xmlFn = text.slice(text.indexOf("xml() {"), text.indexOf("\n", text.indexOf("xml() {")) + 1);
    const dir = mkdtempSync(join(tmpdir(), "brimm-check-agent-"));
    const file = join(dir, "check.plist");
    const exe = "/Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio";
    try {
      const r = spawnSync("/bin/zsh", ["-c", `${xmlFn}${writer}${functionOf("agent_program")}${functionOf("agent_bundle")}\napp_exe="${exe}"; app_id=com.thebrimm.video-studio\nLABEL=x; CHECK_LABEL=com.thebrimm.claude-check; HERE="/the tool"; AGENT_PATH=/opt/homebrew/bin:/usr/bin; CHECK_LOG="/home/Library/Logs/brimm-video-claude-check.log"\ncheck_agent /opt/homebrew/bin/node 1800000180 > "${file}"`], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(spawnSync("/usr/bin/plutil", ["-lint", file], { encoding: "utf8" }).status, 0);
      assert.deepEqual(JSON.parse(spawnSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", file], { encoding: "utf8" }).stdout), {
        Label: "com.thebrimm.claude-check",
        ProgramArguments: [exe, "--agent", "--check-claude", "--until", "1800000180"],
        AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"],
        RunAtLoad: true,
        EnvironmentVariables: { PATH: "/opt/homebrew/bin:/usr/bin" },
        StandardOutPath: "/home/Library/Logs/brimm-video-claude-check.log",
        StandardErrorPath: "/home/Library/Logs/brimm-video-claude-check.log"
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("an app in a folder whose name has spaces, & and < > is named exactly", () => {
    const odd = appCopy({ under: "R&D <apps>" });
    const d = dropbox();
    try {
      const r = askApp(odd, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.equal(r.agents[0].ProgramArguments[0], `${odd.app}/Contents/MacOS/BRIMM Video Studio`);
      assert.equal(r.agents[0].EnvironmentVariables.PATH, `${odd.tools}:/usr/bin:/bin`);
      assert.deepEqual(r.agents[0].WatchPaths, [`${d.root}/Unedited Video/Mac Studio`]);
    } finally {
      d.done();
      odd.done();
    }
  });
  it("refuses an app that is not whole, or that does not hold the programs and this installer, before anything is changed", () => {
    const d = dropbox();
    const same = (r, line) => {
      assert.deepEqual([r.status, r.out], [2, line], line);
      assert.deepEqual([r.left, r.ran], [[], ""], line);
    };
    const plist = join(copy.app, "Contents", "Info.plist");
    const exe = join(copy.app, "Contents", "MacOS", "BRIMM Video Studio");
    const kept = readFileSync(plist, "utf8");
    try {
      same(askApp({ install: copy.install, tools: copy.tools, app: copy.tools }, d.root), NOT_WHOLE(copy.tools, "it is not a folder whose name ends in .app."));
      try {
        writeFileSync(plist, kept.replace(/\s*<key>CFBundleIdentifier<\/key><string>[^<]*<\/string>/, ""));
        same(askApp(copy, d.root), NOT_WHOLE(copy.app, "its Contents/Info.plist does not name its identifier and its program."));
        writeFileSync(plist, kept.replace("<string>BRIMM Video Studio</string>\n  <key>CFBundleName", "<string>../x</string>\n  <key>CFBundleName"));
        same(askApp(copy, d.root), NOT_WHOLE(copy.app, "its Contents/Info.plist does not name its identifier and its program."));
      } finally {
        writeFileSync(plist, kept);
      }
      chmodSync(exe, 0o644);
      try {
        same(askApp(copy, d.root), NOT_WHOLE(copy.app, "its program, Contents/MacOS/BRIMM Video Studio, is not there or cannot be run."));
      } finally {
        chmodSync(exe, 0o755);
      }
      same(askWith({ bare: true, install: copy.install }, "--print", "--machine", "Mac Studio", "--tools", other.tools, "--app", copy.app, d.root), NOT_WHOLE(copy.app, `the programs after --tools, ${other.tools}, are not inside it.`));
      same(askWith({ bare: true, install: other.install }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, "--app", copy.app, d.root), NOT_WHOLE(copy.app, `this installer, ${other.tool}/install.sh, is not inside it.`));
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  it('the app\'s copy refuses a Mac marked "mode": "dev": exit 2, and nothing changes', () => {
    const d = dropbox();
    try {
      // The Mac's settings name a git checkout, not the copy, and carry the mark: the copy's plan refuses, before the installer
      // changes anything, and the settings file given is all that is left in the home.
      const r = askWith({ bare: true, install: copy.install, settings: { machine: "Mac Studio", root: d.root, checkout: "/Users/jason/Claude Code/brimm-video-studio", mode: "dev" } }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, "--app", copy.app, d.root);
      assert.deepEqual([r.status, r.out], [2, `${DEV_REFUSAL}\n\nNothing was changed.\n`], r.err + r.out);
      assert.deepEqual([r.left, r.ran, r.agents], [["Library", "Library/Application Support", "Library/Application Support/BRIMM Video", "Library/Application Support/BRIMM Video/settings.json"], "", []]);
      assert.equal(copy.ran(), "");
    } finally {
      d.done();
    }
  });
  // The two laptops the old installer set up on 8 November, as git checkouts, which the app is about to take over: their settings
  // as the tool wrote them (version 1, and no mode), each naming a clone made in the test's own folder and a drop folder of the
  // Mac's own outside BRIMM Video. Sallie's still holds the older drop setting beside it, the strict lock her folder was written
  // with, and the teachings from sessions turned on, with made-up accounts.
  const LAPTOPS = {
    "Jason's MacBook": {},
    "Sallie's laptop": {
      drop: "Drop",
      lock: "strict",
      sessionTeachings: { on: true, at: "2026-11-08T10:15:00-07:00", accounts: { cli: "cli@example.invalid", app: "app@example.invalid" } }
    }
  };
  const SETTINGS_PATHS = ["Library", "Library/Application Support", "Library/Application Support/BRIMM Video", "Library/Application Support/BRIMM Video/settings.json"];
  /** A laptop's settings, written by writeSettings into a home made inside the test's folder: the fields given, the file's text,
      and that home. */
  function laptop(d, machine) {
    const checkout = join(d.dir, "Studio clone");
    mkdirSync(join(checkout, ".git"), { recursive: true });
    const dropPath = join(d.dir, "Drop");
    mkdirSync(dropPath, { recursive: true });
    const home = join(d.dir, "home");
    const fields = { machine, root: d.root, dropPath, import: "light", handoffVersion: 2, checkout, ...LAPTOPS[machine] };
    const file = writeSettings(home, fields);
    return { fields, home, text: readFileSync(file, "utf8"), given: JSON.parse(readFileSync(file, "utf8")) };
  }
  for (const machine of Object.keys(LAPTOPS)) {
    describe(machine, () => {
      it("the app's copy plans a takeover of a Mac a git checkout set up: exit 0, and nothing changes", () => {
        const d = dropbox();
        try {
          const l = laptop(d, machine);
          assert.equal(l.given.version, 1);
          assert.equal(l.given.mode, undefined);
          const r = askWith({ bare: true, install: copy.install, files: [[SETTINGS_PATHS[3], l.text]] }, "--print", "--machine", machine, "--tools", copy.tools, "--app", copy.app, d.root);
          assert.equal(r.status, 0, r.err + r.out);
          assert.match(r.out, /\n\nNothing was changed\.\n$/);
          // The settings it would write, as it prints them after "This Mac's settings, in ...:" up to the first line that is "}"
          // alone: every one given, with only the checkout the copy's, and the teachings' accounts shown as "(not shown)".
          const lines = r.out.split("\n");
          const from = lines.findIndex((line) => line.startsWith("  This Mac's settings, in "));
          assert.ok(from >= 0, r.out);
          const to = lines.indexOf("}", from);
          assert.ok(to > from, r.out);
          const shown = l.given.sessionTeachings ? { sessionTeachings: { ...l.given.sessionTeachings, accounts: { cli: "(not shown)", app: "(not shown)" } } } : {};
          assert.deepEqual(JSON.parse(lines.slice(from + 1, to + 1).join("\n")), { ...l.given, ...shown, checkout: copy.checkout });
          assert.ok(!r.out.includes("@example.invalid"), r.out);
          assert.ok(r.out.includes(l.fields.dropPath), r.out);
          assert.ok(!r.out.includes("Homebrew") && !r.out.includes("brew"), r.out);
          assert.equal(r.agents.length, 2, r.out);
          assert.equal(r.agents[1].Label, "com.thebrimm.upkeep", r.out);
          assert.ok(r.agents[0].ProgramArguments[0].startsWith(`${copy.app}/Contents/MacOS/`), r.agents[0].text);
          assert.equal(r.agents[0].ProgramArguments[1], "--agent");
          assert.deepEqual(r.agents[0].WatchPaths, [l.fields.dropPath]);
          assert.deepEqual([r.left, r.ran], [SETTINGS_PATHS, ""]);
          assert.equal(copy.ran(), "");
        } finally {
          d.done();
        }
      });
      it("the plan the app's copy makes for that Mac keeps every setting but the checkout", () => {
        const d = dropbox();
        try {
          const l = laptop(d, machine);
          // As install.sh's settings_plan asks it: the copy's node, the copy's settings.js, and the copy's Studio as the checkout.
          const r = spawnSync(join(copy.tools, "node"), [join(copy.tool, "settings.js"), "plan", "--machine", machine, "--root", d.root, "--checkout", copy.checkout], { encoding: "utf8", env: { HOME: l.home, PATH: "/usr/bin:/bin", TMPDIR: d.dir } });
          assert.equal(r.status, 0, r.stderr + r.stdout);
          const json = r.stdout.slice(0, r.stdout.indexOf("\nThe import will be: "));
          // The plan shows the accounts the teachings were turned on for as "(not shown)", never the accounts themselves.
          const shown = l.given.sessionTeachings ? { sessionTeachings: { ...l.given.sessionTeachings, accounts: { cli: "(not shown)", app: "(not shown)" } } } : {};
          assert.deepEqual(JSON.parse(json), { ...l.given, ...shown, checkout: copy.checkout });
          assert.ok(!r.stdout.includes("@example.invalid"), r.stdout);
          // And nothing was written: the file is as it was given.
          assert.equal(readFileSync(settingsFile(l.home), "utf8"), l.text);
        } finally {
          d.done();
        }
      });
    });
  }
  it("keeps dev mode's launch agent as it was: node and unedited.js, no AssociatedBundleIdentifiers, no blank line", () => {
    const r = ask("--print", "/Volumes/Work/Unedited video");
    assert.equal(r.status, 0, r.err + r.out);
    assert.ok(!r.agents[0].text.includes("AssociatedBundleIdentifiers"));
    assert.ok(!r.agents[0].text.includes("\n\n"));
    assert.deepEqual(r.agents[0].ProgramArguments.slice(1, 2), [join(HERE, "unedited.js")]);
  });
  it("says in its help that with --app the background job is the app's own program", () => {
    const r = ask("--print", "--help");
    assert.ok(r.out.replace(/\s+/g, " ").includes("With --app the background job is the app's own program, started with --agent, so that macOS names the app when it asks for access and in Login Items; without it, node from <bin>. It takes the other options of --machine"), r.out);
  });
});

describe("waiting for nothing at work (Studio app phase 4)", { skip: notAMac }, () => {
  let copy;
  before(() => {
    copy = appCopy();
  });
  after(() => copy.done());
  function dropbox() {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-db-")));
    const root = join(dir, "The BRIMM DB", "BRIMM Video");
    mkdirSync(root, { recursive: true });
    return { dir, root, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  const askApp = (extra, root) => askWith({ bare: true, install: copy.install, ...extra }, "--print", "--machine", "Mac Studio", "--tools", copy.tools, "--app", copy.app, root);
  const NOTHING = "  At work now:  nothing, so the background job can be stopped and started again";
  const UNTIL = "The real run stops before it touches this Mac's drop folder, its settings and its background job, until that is done";
  const label = "com.thebrimm.unedited";
  it("says nothing is at work when nothing is, and asks launchd once", () => {
    const d = dropbox();
    try {
      const r = askApp({}, d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.ok(r.out.includes(`\n${NOTHING}\n`), r.out);
      assert.equal(r.launchdAsked, `print gui/${process.getuid()}/${label}\n`);
      changedNothing(r);
    } finally {
      d.done();
    }
  });
  it("names what is at work: the background job launchd names, or an import's lock", () => {
    const d = dropbox();
    try {
      const job = askApp({ launchd: "\tpid = 4321\n" }, d.root);
      assert.equal(job.status, 0, job.err + job.out);
      assert.ok(job.out.includes(`\n  At work now:  The import is at work: its background job, ${label}, is running (process 4321). ${UNTIL}\n`), job.out);
      assert.equal(job.ran, "");
      assert.deepEqual(job.left, []);
      const lock = askApp({ files: [["BRIMM Video Work/.runs/brimm-transcribe-0123456789abcdef.lock", String(process.pid)]] }, d.root);
      assert.equal(lock.status, 0, lock.err + lock.out);
      const line = lock.out.split("\n").find((l) => l.startsWith("  At work now:  "));
      assert.ok(line && line.includes(String(process.pid)) && line.endsWith(` ${UNTIL}`), lock.out);
      assert.equal(lock.ran, "");
      assert.deepEqual(lock.left, ["BRIMM Video Work", "BRIMM Video Work/.runs", "BRIMM Video Work/.runs/brimm-transcribe-0123456789abcdef.lock"]);
    } finally {
      d.done();
    }
  });
  it("names an import of a folder that is not for episodes too, by its lock in the temp folder, which here is the test's own", () => {
    const d = dropbox();
    try {
      const lock = askApp({ temp: [["brimm-transcribe-fedcba9876543210.lock", String(process.pid)]] }, d.root);
      assert.equal(lock.status, 0, lock.err + lock.out);
      assert.ok(lock.out.includes(`\n  At work now:  An import is at work: it holds its lock (process ${process.pid}). ${UNTIL}\n`), lock.out);
      assert.equal(lock.ran, "");
      assert.deepEqual(lock.left, []);
    } finally {
      d.done();
    }
  });
  it("in dev mode asks launchd nothing and says no such line", () => {
    const d = dropbox();
    try {
      const r = ask("--print", "--machine", "Mac Studio", d.root);
      assert.equal(r.status, 0, r.err + r.out);
      assert.equal(r.launchdAsked, "");
      assert.doesNotMatch(r.out, /At work now/);
    } finally {
      d.done();
    }
  });
  it("stops the real run with 75 right before it touches the Mac, after the downloads (its lines, read, not run)", () => {
    assert.ok(text.includes("\nBUSY=75\n"));
    const model = text.indexOf('mv "$MODEL.part" "$MODEL"');
    const start = text.indexOf('\nif [[ -n "$tools" ]]; then\n', model);
    const block = text.slice(start, text.indexOf("\nfi\n", start));
    assert.ok(model > 0 && start > model);
    assert.ok(block.trimEnd().endsWith("exit $BUSY"), block);
    const at = (needle) => {
      const i = text.indexOf(needle);
      assert.ok(i >= 0, needle);
      return i;
    };
    assert.ok(start > at('curl -L --fail --progress-bar -o "$MODEL.part" "$MODEL_URL"') && start > at("run_hyperframes doctor"));
    for (const later of ['if ! settings_plan "$node"; then', 'mkdir -p "${folders[@]}"', 'write_whole "$AGENT_FILE" agent "$node"']) assert.ok(start < text.indexOf(later, start), later);
  });
  it("its own lines, run alone in zsh, stop while the background job runs, and go on when nothing is at work", { skip: noZsh }, () => {
    const model = text.indexOf('mv "$MODEL.part" "$MODEL"');
    const start = text.indexOf('\nif [[ -n "$tools" ]]; then\n', model);
    const block = text.slice(start + 1, text.indexOf("\nfi\n", start) + 4);
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "brimm-busy-")));
    try {
      mkdirSync(join(dir, "bin"));
      const run = (launchctl, node) => {
        writeFileSync(join(dir, "bin", "launchctl"), `#!/bin/sh\n${launchctl}\n`);
        chmodSync(join(dir, "bin", "launchctl"), 0o755);
        const script = `set -euo pipefail\nLABEL="${label}"\nHERE="${HERE}"\nnode="${node}"\ntools=/x\nBUSY=75\n${functionOf("say")}${functionOf("idle_why")}${block}print -r -- "went on"\n`;
        // busy.js looks in node's temp folder too: the test's own, never this computer's.
        return spawnSync("/bin/zsh", ["-c", script], { encoding: "utf8", env: { HOME: dir, BRIMM_VIDEO_HOME: dir, TMPDIR: join(dir, "tmp"), PATH: `${join(dir, "bin")}:/usr/bin:/bin` } });
      };
      const stopped = run("printf '\\tpid = 4321\\n'", process.execPath);
      assert.deepEqual([stopped.status, stopped.stdout], [75, "\nThe import is at work: its background job, com.thebrimm.unedited, is running (process 4321). Stopped before this Mac's drop folder, its settings and its launch agent were touched: they are as they were. What this run installed or downloaded first stays. Run this again once that is done.\n"], stopped.stderr);
      const idle = run("exit 113", process.execPath);
      assert.deepEqual([idle.status, idle.stdout], [0, "went on\n"], idle.stderr);
      const blind = run("exit 113", "/nowhere/node");
      assert.equal(blind.status, 75, blind.stderr);
      assert.ok(blind.stdout.startsWith("\nWhether anything is at work on this Mac could not be told. Stopped before"), blind.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("says in its help, and in the README, how BRIMM Video Studio sets a Mac up", () => {
    const help = ask("--print", "--help").out.replace(/\s+/g, " ");
    assert.ok(help.includes("A real run stops, with 75, before it touches this Mac's drop folder, its settings or its background job, while an import, an episode's command or a video being made ready for HyperFrames is at work"), help);
    const readme = readFileSync(join(HERE, "..", "README.md"), "utf8");
    const at = readme.indexOf("**Installed from the app.**");
    assert.ok(at >= 0);
    const paragraph = readme.slice(at, readme.indexOf("\n", at));
    for (const word of ["none of these programs is taken from the PATH or Homebrew", "with --app, that folder must be inside the app", "`--tools`", "`--app`", "`--agent`", "75", "`tool/busy.js`", "`tool/whisper-model.pin.json`"]) assert.ok(paragraph.includes(word), word);
  });
});

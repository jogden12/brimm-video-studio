// A made-up Mac for the setup engine's tests: one temp folder that holds an app's copy, a home, a BRIMM Video folder in a Dropbox
// folder, stand-ins for Claude Code and for the system programs the engine runs, and the words each says. No test reaches this
// computer's own home, programs or Applications folder, and no installer runs unless it is asked what it would do (printOnly).
// Not a test: node --test runs only *.test.js.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PassThrough, Writable } from "node:stream";
import { dirname, join } from "node:path";
import { WHOLE, appCopy } from "./app-copy.js";
import { readLastRun } from "../health-status.js";
import { readSetUp, writeSetUp } from "../set-up.js";
import { settingsFile, writeSettings } from "../settings.js";
import { LABELS } from "../setup/install.js";

export const notAMac = process.platform !== "darwin" ? "the installer is for a Mac, and so is plutil, which reads what it would write" : false;

/** A stand-in program: a shell script that is run. */
function standIn(file, script) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `#!/bin/sh\n${script}`);
  chmodSync(file, 0o755);
}

/** The words each stand-in for Claude Code says, as `claude` gives them: its version, and what it prints for
    `auth status --json`. Both signed-in and signed-out say an email address and an organisation, so that a test sees any leak of
    them. */
const CLAUDE = {
  "signed-in": { version: "2.1.296 (Claude Code)", status: JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "jane@example.invalid", orgName: "Example Org", subscriptionType: "max" }), exit: 0 },
  "signed-out": { version: "2.1.296 (Claude Code)", status: JSON.stringify({ loggedIn: false, email: "jane@example.invalid", orgName: "Example Org" }), exit: 1 },
  old: { version: "2.0.0 (Claude Code)", status: JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "jane@example.invalid", orgName: "Example Org", subscriptionType: "max" }), exit: 0 }
};

/** A whole made-up Mac in one temp folder.
    - `settings`: "none"; "takeover" (usable settings whose checkout is a git clone in the folder); "installed" (the checkout is
      this app's copy); "moved" (the checkout is another app's copy); "dev" (takeover's, marked as Jason's development Mac);
      "unusable" (a settings file that holds `{`).
    - `record`: with installed settings, the record of the build that set this Mac up (set-up.json): "this" is the app copy's own
      build (WHOLE's), "older" is build 141, version 1.4.1, and "none" writes no record. With other settings it writes nothing.
    - `apps`: any of "claude-app", "dropbox" and "hyperframes", each made as that app's folder in the home's Applications folder.
    - `dropbox`: whether there is a BRIMM Video folder (`root`) in Dropbox, with Drop, Unedited Video and one episode.
    - `claude`: "none", "signed-out", "old" or "signed-in": the Claude Code in ~/.local/bin. It says what dir/says/claude-version
      and dir/says/claude-status hold, and `auth login` prints dir/says/claude-login, reads a line and writes it into
      dir/claude-got.
    - `programs` are stand-ins in dir/bin. Each writes "<name> <arguments>" into `ran()`, prints dir/says/<name> when it is there
      and ends with the number in dir/exits/<name> when it is there. curl writes dir/says/curl's bytes to the file after --output.
      script refuses a socket for its stdin, as macOS script does (node's own pipes are sockets), and notes in `ran()` when
      its stdin is a pipe. It runs what follows /dev/null as a job of its own, in a group of its own, as real script puts claude in a session of
      its own, which a kill of script's group does not reach. The job reads script's own stdin through fd 3: a shell with no job
      control (dash, GitHub's Linux /bin/sh, which has no terminal there) gives a background job /dev/null for stdin, and
      shares script's group with it.
    - The installer (a list: the program and its first arguments) waits while dir/hold is there, and then writes the log that its
      own check of Claude writes, in one of two ways. With dir/says/check-log-new it does as install.sh does: it takes the log
      away and writes that file's text as a new log. With dir/says/check-log it appends that file's text to the log. */
export function mac({ settings = "none", record = "this", apps = [], dropbox = true, claude = "signed-in" } = {}) {
  const copy = appCopy({ under: "Copy" });
  const { dir, app, tools, checkout } = copy;
  const home = join(dir, "home");
  const bin = join(dir, "bin");
  const ranFile = join(dir, "ran");
  const root = join(home, "Library", "CloudStorage", "Dropbox", "The BRIMM DB", "BRIMM Video");
  mkdirSync(home, { recursive: true });
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(dir, "says"), { recursive: true });
  mkdirSync(join(dir, "exits"), { recursive: true });
  if (dropbox) {
    for (const name of ["Drop", "Unedited Video", join("Episodes", "2026-11-01 Client Jane (Old Mac)")]) mkdirSync(join(root, name), { recursive: true });
  }
  const names = { "claude-app": "Claude.app", dropbox: "Dropbox.app", hyperframes: "HyperFrames.app" };
  for (const id of apps) mkdirSync(join(home, "Applications", names[id]), { recursive: true });

  if (claude !== "none") {
    const says = CLAUDE[claude];
    writeFileSync(join(dir, "says", "claude-version"), `${says.version}\n`);
    writeFileSync(join(dir, "says", "claude-status"), says.status);
    writeFileSync(join(dir, "says", "claude-login"), "Opening the browser to sign in.\nPaste the code here if the browser does not open.\n");
    standIn(join(home, ".local", "bin", "claude"), [
      `case "$*" in`,
      `  --version) cat "${join(dir, "says", "claude-version")}" ;;`,
      `  "auth status --json") cat "${join(dir, "says", "claude-status")}"; [ "$(grep -c '"loggedIn":true' "${join(dir, "says", "claude-status")}")" = 1 ] && exit 0; exit 1 ;;`,
      `  "auth login") cat "${join(dir, "says", "claude-login")}"; read -r line; printf '%s\\n' "$line" > "${join(dir, "claude-got")}" ;;`,
      `  *) echo "claude $*" >> "${ranFile}" ;;`,
      `esac`,
      ""
    ].join("\n"));
  }

  // The system programs. Each one's first lines are the same: write down the call, print what the test has it say.
  const own = (name) => [`echo "${name} $*" >> "${ranFile}"`, `[ -f "${join(dir, "says", name)}" ] && cat "${join(dir, "says", name)}"`, `[ -f "${join(dir, "exits", name)}" ] && exit "$(cat "${join(dir, "exits", name)}")"`, "exit 0", ""].join("\n");
  const exitsOf = (name) => `[ -f "${join(dir, "exits", name)}" ] && exit "$(cat "${join(dir, "exits", name)}")"`;
  for (const name of ["launchctl", "scutil", "codesign"]) standIn(join(bin, name), own(name));
  standIn(join(bin, "curl"), [
    `echo "curl $*" >> "${ranFile}"`,
    `out=""; prev=""`,
    `for a in "$@"; do [ "$prev" = "--output" ] && out="$a"; prev="$a"; done`,
    `[ -n "$out" ] && [ -f "${join(dir, "says", "curl")}" ] && cat "${join(dir, "says", "curl")}" > "$out"`,
    exitsOf("curl"),
    "exit 0",
    ""
  ].join("\n"));
  standIn(join(bin, "script"), [
    `echo "script $*" >> "${ranFile}"`,
    `if [ -S /dev/stdin ]; then echo "script: tcgetattr/ioctl: Operation not supported on socket" >&2; exit 1; fi`,
    `if [ -p /dev/stdin ]; then echo "script-stdin pipe" >> "${ranFile}"; fi`,
    `while [ $# -gt 0 ] && [ "$1" != "/dev/null" ]; do shift; done`,
    `shift`,
    `exec 3<&0`,
    `set -m 2>/dev/null`,
    `"$@" <&3 3<&- &`,
    `child=$!`,
    `wait $child; code=$?`,
    exitsOf("script"),
    `exit $code`,
    ""
  ].join("\n"));
  standIn(join(bin, "installer"), [
    `echo "installer $*" >> "${ranFile}"`,
    `{ printf 'installer-args'; for a in "$@"; do printf '\\t%s' "$a"; done; printf '\\n'; } >> "${ranFile}"`,
    `while [ -f "${join(dir, "hold")}" ]; do sleep 0.1; done`,
    `log="${join(home, "Library", "Logs", "brimm-video-claude-check.log")}"`,
    `if [ -f "${join(dir, "says", "check-log-new")}" ]; then mkdir -p "\${log%/*}"; rm -f "$log"; cat "${join(dir, "says", "check-log-new")}" > "$log"; fi`,
    `if [ -f "${join(dir, "says", "check-log")}" ]; then mkdir -p "\${log%/*}"; cat "${join(dir, "says", "check-log")}" >> "$log"; fi`,
    `[ -f "${join(dir, "says", "installer")}" ] && cat "${join(dir, "says", "installer")}"`,
    exitsOf("installer"),
    "exit 0",
    ""
  ].join("\n"));
  const programs = { launchctl: join(bin, "launchctl"), scutil: join(bin, "scutil"), curl: join(bin, "curl"), codesign: join(bin, "codesign"), script: join(bin, "script"), installer: [join(bin, "installer")] };

  // This Mac's settings, written as the tool writes them, never typed.
  const fields = { machine: "Studio Test", root, dropPath: join(home, "BRIMM Video Work", "Drop"), exportsPath: join(home, "Exports") };
  const clone = () => {
    const folder = join(dir, "Studio clone");
    mkdirSync(join(folder, ".git"), { recursive: true });
    return folder;
  };
  if (settings === "takeover") writeSettings(home, { ...fields, checkout: clone() });
  else if (settings === "installed") writeSettings(home, { ...fields, checkout });
  else if (settings === "moved") writeSettings(home, { ...fields, checkout: join(dir, "Old", "BRIMM Video Studio.app", "Contents", "Resources", "Studio") });
  else if (settings === "dev") writeSettings(home, { ...fields, checkout: clone(), mode: "dev" });
  else if (settings === "unusable") {
    mkdirSync(dirname(settingsFile(home)), { recursive: true });
    writeFileSync(settingsFile(home), "{");
  } else if (settings !== "none") throw new Error(`no such kind of settings: ${settings}`);
  // The record of the build that set an installed Mac up, written as the engine writes it.
  if (!["this", "older", "none"].includes(record)) throw new Error(`no such record: ${record}`);
  if (settings === "installed" && record === "this") writeSetUp(home, { build: WHOLE.build, version: WHOLE.version });
  if (settings === "installed" && record === "older") writeSetUp(home, { build: 141, version: "1.4.1" });

  return { dir, home, root, app, tools, checkout, programs, ran: copy.ran, done: copy.done };
}

/** The installer's calls in what `ran()` holds, each as its arguments exactly as they were given, spaces and all. The stand-in
    writes each call twice: as a readable line, "installer <arguments>", and as an "installer-args" line with a tab before each
    argument, which is the one read here. */
export const installCalls = (ran) => ran.split("\n").filter((line) => line.startsWith("installer-args")).map((line) => line.split("\t").slice(1));

/** The text of this Mac's settings file, or null when there is none. */
export const settingsOf = (home) => (existsSync(settingsFile(home)) ? readFileSync(settingsFile(home), "utf8") : null);

/** An installer for `programs.installer` that reaches the real install.sh of the app's copy, and only to ask what it would do: a
    guard that passes its arguments on when --print is among them and --yes is not, and otherwise writes "refused <arguments>"
    into `ran()` and ends with 99. The stand-ins come first on its PATH, HOME is the made-up Mac's home whatever the caller has,
    and BRIMM_CLAUDE is the stand-in for Claude Code, as install.test.js's askWith has them. */
export function printOnly(m) {
  const guard = join(m.dir, "bin", "install-guard");
  standIn(guard, [
    `has_print=0; has_yes=0`,
    `for a in "$@"; do case "$a" in --print) has_print=1 ;; --yes) has_yes=1 ;; esac; done`,
    `if [ "$has_print" = 1 ] && [ "$has_yes" = 0 ]; then`,
    `  HOME="${m.home}" PATH="${join(m.dir, "bin")}:$PATH" BRIMM_CLAUDE="${join(m.home, ".local", "bin", "claude")}" exec /bin/zsh "${join(m.checkout, "tool", "install.sh")}" "$@"`,
    `fi`,
    `echo "refused $*" >> "${join(m.dir, "ran")}"`,
    `exit 99`,
    ""
  ].join("\n"));
  return [guard];
}

/** A stage that stands in for one of the engine's three: it says it is running and then done, and downloads, runs and writes
    nothing. */
const standInStage = (part) => async ({ progress }) => {
  for (const state of ["running", "done"]) progress({ part, label: LABELS[part], done: 0, total: null, state });
  return "done";
};

/** Runs the engine once, in this process, as the app's shell would start it, and gives { code, events, errors, checks, refreshes }:
    its exit code, each event it sent (the JSON lines of its output), each line it wrote for a developer, each call of Studio Check
    and each call of Reel Kit's update hook. Studio Check is a stand-in that notes what it was given, with the record of the build and
    the last run's code as they were when it was called, and gives {}; `studioCheck` replaces it, and is then not noted. Reel Kit's
    update hook (reel-kit-install.js refreshReelKitPrograms) is a stand-in too, so that the real one never runs: it notes the home
    and options it was given, the record of the build and the last run's code as they were, and how many calls of Studio Check came
    before it, and gives { state: "fresh", why: "" }; `refreshReelKitPrograms` replaces it, and is then not noted. `answers(event, input)` is called
    with every event; a line it gives back, as text or as an object, is sent to the engine, and `input` is the engine's stdin,
    which a test may end or break. engine.js is imported when this is first called, so that this file loads before the engine
    exists. The engine is given no real launchd to wait on, no sleeping, an Applications folder of the made-up Mac that holds
    nothing, and stand-ins for its three stages (Decided 37), of which `stages` replaces any it names. `wait` and `now` replace the
    engine's wait, which waits for nothing, and its clock, the real one. */
export async function drive(m, { run, answers = () => undefined, why = () => "", wait = async () => {}, now = () => new Date(), argv, look, stages = {}, studioCheck, refreshReelKitPrograms } = {}) {
  const { runSetup } = await import("../setup/engine.js");
  const input = new PassThrough();
  const events = [];
  const errors = [];
  const checks = [];
  const refreshes = [];
  studioCheck ??= async (given) => {
    checks.push({ ...given, setUp: readSetUp(given.home), lastRun: readLastRun(given.home) });
    return {};
  };
  refreshReelKitPrograms ??= async (home, options) => {
    refreshes.push({ home, options, setUp: readSetUp(home), lastRun: readLastRun(home), checksBefore: checks.length });
    return { state: "fresh", why: "" };
  };
  const lines = (into) => {
    let held = "";
    return new Writable({
      write(chunk, _encoding, done) {
        held += chunk.toString("utf8");
        const parts = held.split("\n");
        held = parts.pop();
        for (const line of parts) into(line);
        done();
      }
    });
  };
  const output = lines((line) => {
    if (line === "") return;
    const event = JSON.parse(line);
    events.push(event);
    const reply = answers(event, input);
    if (reply !== undefined && reply !== null && input.writable) input.write(`${typeof reply === "string" ? reply : JSON.stringify(reply)}\n`);
  });
  const stderr = lines((line) => errors.push(line));
  const own = { model: standInStage("model"), cli: standInStage("hyperframes"), chrome: standInStage("chrome"), ...stages };
  const given = { programs: m.programs, applications: join(m.dir, "Applications"), stages: own, studioCheck, refreshReelKitPrograms, ...(look ? { look } : {}) };
  const code = await runSetup({
    argv: argv ?? ["--run", run, "--app", m.app, "--tools", m.tools, "--protocol", "1"],
    input, output, errors: stderr, home: m.home, checkout: m.checkout,
    why, wait, now, ...given
  });
  input.end();
  return { code, events, errors, checks, refreshes };
}

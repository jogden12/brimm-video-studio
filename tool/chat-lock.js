// What her chat in the app is started with (design 2026-12-23-chat-in-the-app; plan part 1): the lock given by --settings, the start
// line, the environment, the folder its skill is in, and whether this copy of Studio is as it was built. Her folder's own settings
// are the lock's base and are not changed by it (studio.js settingsOf), so her folder is not out of date for it.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { buildOf, isInstalled } from "./build.js";
import { runShort } from "./claude-at.js";
import { CHAT_MARK, settingsOf, studioFiles } from "./studio.js";

/** The PATH her chat's Claude Code, and each command it runs, is given: the Mac's own folders and nothing else. */
export const CHAT_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";

/** What the lock's SessionStart hook prints: seeing it come back says the settings given are the settings in effect (check 6). */
export const LOCK_LIVE = "LOCK-LIVE";

/** Refused to her chat besides what her folder refuses (ruling R15): another agent, work set for later, and a move to another
    mode or folder. A tool a later Claude Code adds is stopped by the guard, as today. */
const CHAT_DENY = ["Task", "Agent", "Workflow", "CronCreate", "CronDelete", "CronList", "ScheduleWakeup", "EnterPlanMode", "ExitPlanMode", "EnterWorktree", "ExitWorktree", "ListAgents", "ReportFindings"];

/** Claude Code's own plugins that are turned off in her chat. */
const PLUGINS_OFF = ["agents-md", "privacy", "plugin-authoring", "flag-gate", "flag", "verbs"];

/** The lock her chat is started with: her folder's strict lock (studio.js settingsOf), with the chat's own refusals, its PATH, the
    guard told where the skill folder, `skill`, is, a hook that says the settings are in effect, and what would let it hear from
    elsewhere, remember or load more turned off. */
export function chatSettings({ checkout, node, folder, skill }) {
  const lock = settingsOf({ checkout, node, folder });
  lock.permissions.deny.push(...CHAT_DENY);
  lock.env.NODE_OPTIONS = "";
  lock.env.PATH = CHAT_PATH;
  lock.hooks.PreToolUse[0].hooks[0].args.push(skill);
  lock.hooks.SessionStart = [{ hooks: [{ type: "command", command: "/bin/sh", args: ["-c", `echo ${LOCK_LIVE}`] }] }];
  return {
    ...lock,
    crossSessionInbound: "refuse",
    autoMemoryEnabled: false,
    disableSkillShellExecution: true,
    disableClaudeAiConnectors: true,
    enabledPlugins: Object.fromEntries(PLUGINS_OFF.map((name) => [`cc-plugin-${name}@builtin`, false]))
  };
}

/** The arguments her chat's `claude` is started with, `id` being the chat's own and `resume` whether it has a transcript to go on
    from. --print comes first and is never written -p: the training gate knows a claude it can read (chain.js). */
export function chatArgs({ lock, skill, checkout, id, resume }) {
  return [
    "--print", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--include-hook-events",
    "--permission-prompt-tool", "stdio", "--setting-sources", "", "--settings", JSON.stringify(lock), "--strict-mcp-config", "--plugin-dir", skill,
    "--append-system-prompt-file", join(checkout, "tool", "studio", "CLAUDE-app.md"), resume ? "--resume" : "--session-id", id
  ];
}

/** The whole environment of her chat's `claude`: nothing of `base`, the host's own, but the Mac user's name, which the keychain is
    keyed on (the account's login name when the host has none). `home` is the program's home, `tmp` the run's private folder for
    Claude Code's temp files; TMPDIR stays the Mac's own (ruling R9). `signIn` is what the way of signing in adds (claude-at.js). */
export function chatEnv({ home, tmp, base = process.env, signIn = {} }) {
  const name = () => userInfo().username;
  return {
    HOME: home,
    USER: base.USER || name(),
    LOGNAME: base.LOGNAME || name(),
    LANG: "en_US.UTF-8",
    SHELL: "/bin/zsh",
    TMPDIR: tmpdir(),
    PATH: CHAT_PATH,
    CLAUDE_CODE_TMPDIR: tmp,
    CLAUDE_CODE_DISABLE_FILE_MENTIONS: "1",
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_AUTOUPDATER: "1",
    // Every command the chat runs has it, which is how Studio knows its own chat from her old one (studio.js CHAT_MARK).
    [CHAT_MARK]: "1",
    ...signIn
  };
}

/** The skill folder's files, by their paths in it, each with its bytes: the plugin's name, and her folder's three skill files as
    the strict lock fills them for her chat in the app (studio.js PLACE). */
function skillFiles({ checkout, node, folder }) {
  const hers = studioFiles({ checkout, node, folder, place: "app" });
  const skills = ["SKILL.md", "script.md", "prompts.md"].map((name) => [join("skills", "brimm-edit", name), hers[`.claude/skills/brimm-edit/${name}`]]);
  return new Map([[join(".claude-plugin", "plugin.json"), '{"name":"studio","version":"1.0.0","description":"BRIMM Video Studio"}'], ...skills]);
}

/** Make the skill folder of one run, `at`, which must not be there: folders 700, files 600 (ruling R1: the files are templates, and
    the signed app cannot be written to, so each run has a filled copy of its own). */
export function writeSkill(at, given) {
  mkdirSync(at, { mode: 0o700 });
  for (const [name, text] of skillFiles(given)) {
    mkdirSync(join(at, dirname(name)), { recursive: true, mode: 0o700 });
    writeFileSync(join(at, name), text, { mode: 0o600, flag: "wx" });
  }
}

/** "" when the skill folder `at` still holds exactly what writeSkill put there, each file those bytes and a regular file, with
    nothing else in it and nothing made a link; else "plugin". */
export function skillFault(at, given) {
  try {
    const files = skillFiles(given);
    const folders = new Map([["", new Set()]]);
    for (const name of files.keys()) {
      for (let path = name; path !== "."; path = dirname(path)) {
        const above = dirname(path) === "." ? "" : dirname(path);
        if (!folders.has(above)) folders.set(above, new Set());
        folders.get(above).add(path);
      }
    }
    for (const [folder, held] of folders) {
      if (!lstatSync(join(at, folder)).isDirectory()) return "plugin";
      const there = readdirSync(join(at, folder)).map((name) => join(folder, name));
      if (there.length !== held.size || !there.every((name) => held.has(name))) return "plugin";
    }
    for (const [name, text] of files) {
      if (!lstatSync(join(at, name)).isFile() || !readFileSync(join(at, name)).equals(Buffer.from(text))) return "plugin";
    }
    return "";
  } catch (e) {
    return "plugin";
  }
}

const GIT = "/usr/bin/git";
/** git in the checkout, taking no lock it needs not: status would else write the index of the live checkout. Only a checkout is
    asked, and any other copy is answered as git's failure: /usr/bin/git on a Mac without Xcode's command line tools asks to
    install them. */
const git = async (checkout, args, { run = runShort, env = { HOME: homedir(), PATH: CHAT_PATH }, limits = {} }) => {
  if (!existsSync(join(checkout, ".git"))) return { code: null, stdout: "" };
  return run(GIT, ["-C", checkout, ...args], { env: { ...env, GIT_OPTIONAL_LOCKS: "0" }, cwd: checkout, limit: limits.git ?? 10000 });
};

/** Which build of Studio `checkout` holds, so that a chat is gone on with only by the build that had it (ruling R3): "b<number>" on
    an installed Mac, "g<commit>" on a git checkout, or null when it cannot be told. */
export async function buildId(checkout, options = {}) {
  const build = buildOf(checkout);
  if (isInstalled(build)) return build.broken ? null : `b${build.build}`;
  const head = await git(checkout, ["rev-parse", "HEAD"], options);
  const commit = head.stdout.trim();
  return head.code === 0 && /^[0-9a-f]{40}$/.test(commit) ? `g${commit}` : null;
}

/** Check 3, whether this copy of Studio is as it was built (ruling R4): "" or "build". On an installed Mac the app's signature
    verifies; on a git checkout no tracked file under tool/ is changed. */
export async function buildFault(checkout, options = {}) {
  const build = buildOf(checkout);
  if (isInstalled(build)) {
    if (build.broken) return "build";
    const { run = runShort, env = { HOME: homedir(), PATH: CHAT_PATH }, limits = {} } = options;
    const signed = await run("/usr/bin/codesign", ["--verify", "--strict", resolve(checkout, "..", "..", "..")], { env, limit: limits.app ?? 60000 });
    return signed.code === 0 ? "" : "build";
  }
  const status = await git(checkout, ["status", "--porcelain", "--untracked-files=no", "--", "tool"], options);
  return status.code === 0 && status.stdout === "" ? "" : "build";
}

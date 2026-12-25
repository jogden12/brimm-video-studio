// Sallie's folder for Claude, ~/BRIMM Video Studio, on this Mac's own disk: her sessions in the Claude app run there. It
// holds a CLAUDE.md, the folder's settings for Claude Code, the brimm-edit skill (with script.md beside its SKILL.md: the route from a
// script she has to a plan, PR H4; and prompts.md: her prompt cards and what matches no row), Pictures/ for her own pictures and
// Scripts/ for her scripts. The
// settings let her session run brimm-video's edit.js and nothing else: they deny the editing and web tools, turn the Auto
// and Bypass modes off, and run a guard hook before every tool call, which also keeps reads inside the folder. The hook
// answers in every mode, which a mode alone does not: a mode picked in the Code tab overrides the folder's default. So the
// folder's mode is "default", not dontAsk: dontAsk denies AskUserQuestion, the card she answers what a video is on (spec
// 2026-10-22, section 7), and the guard refuses everything else in any mode. So the mode rests on the hook, and the
// settings say `disableAllHooks: false`, which keeps a "hooks off" in the settings they are shared with from turning it
// off. What a settings file in her folder, or the user's or the managed settings, can change of that is not for this file but for
// `behind` (loosened.js, lockLoosened): it runs at every session start, and refuses to go on, saying to ask Jason, when the session
// does not run in her folder itself (Claude Code reads these settings only from the session's own folder, but her CLAUDE.md and
// skill from the folders above it too, so a session in Pictures/ looks like hers and has no lock), when her folder has
// a .claude/settings.local.json, when its own .claude/settings.json no longer holds the lock (lockBroken, here), or when the user
// settings or the managed settings turn hooks off. Claude Code's own read block (blockReadsOutsideWorkingDirectories) is not used: it takes
// edit.js's path, outside the folder, for a read, and stops every brimm-video command (the review of PR 21, finding 1).
// `node settings.js studio --node "<node>"` writes the folder, as install.sh --machine does. The checkout's path and node's
// are written into the files here, in node, since a path may hold spaces and an apostrophe.
//
// That is the strict lock, and it stays as it is. The open lock (design 2026-10-26, section 7) is the other shape her folder can be
// written in (openSettingsOf): Claude Code's sandbox on, with edit.js the one command outside it and no network; the never list
// (never.js) and the gated places (places.js) denied, by their real paths in both spellings; sandboxed commands writing only in
// the workshop, ~/BRIMM Video Workshop, where Claude's own file tools do not act; the app's secrets taken from sandboxed commands;
// Claude Code's memory off; and, beside the guard, a hook after every card she answers (the receipt). It is written only where
// this Mac's settings say open and OPEN_LOCK_CLAUDE is set
// (settings.js effectiveLock), so while that is null every Mac keeps the strict lock. What it rests on that the by-hand round
// records is data here (studio/allow.json, environment.json, app-flags.json), and starts so that the open lock fails closed.
import { randomBytes } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sessionTmpOf } from "./claude-tmp.js";
import { neverDenyRules } from "./never.js";
import { NARROW, openingDecision } from "./storyboard-opening.js";
import { bothSpellings, gatedPlaces, readAllowed, realOf } from "./places.js";

/** Her folder for Claude, in the home folder. */
export const studioFolder = (home) => join(home, "BRIMM Video Studio");
/** The workshop, in the home folder, on this Mac's own disk: the one folder the sandbox lets commands write into under the open
    lock. Claude makes and reads files there with commands, never with its own file tools. */
export const workshopFolder = (home) => join(home, "BRIMM Video Workshop");

/** The Claude Code version the by-hand round in the Code tab passed the open lock on (R2). While it is null, the lock in effect is
    strict on every Mac whatever its settings say, and `settings.js studio --lock open` refuses. It is set, on Jason's yes, after
    that round. */
export const OPEN_LOCK_CLAUDE = null;

/** A data file in tool/studio/, as the object it holds. */
const data = (name) => JSON.parse(readFileSync(new URL(`./studio/${name}`, import.meta.url), "utf8"));
/** What her folder allows under the open lock on every Mac, each entry typed and exact (design section 2, "The allowlist is data");
    this Mac's settings may add to it (studioAllow). */
export const ALLOW_DEFAULT = data("allow.json");
/** The names in the Claude app's environment: `deny`, those taken from every sandboxed command (C27: the app's own, and the binary's
    own list of secrets), and `harmless`, those the guard lets be, which the by-hand round records. Names only, never values. */
export const ENVIRONMENT = data("environment.json");
/** The record of the flags the Claude app starts her chats with, which the by-hand round makes. Empty until then, so that every
    flag is outside it and every chat is loosened (R3). */
export const APP_FLAGS = data("app-flags.json");

/** A template in tool/studio/, with the checkout's path and node's put in, and any of `more` ({{KEY}} → its text) a lock gives it. */
const filled = (name, { checkout, node }, more = {}) =>
  Object.entries(more).reduce((text, [key, value]) => text.split(`{{${key}}}`).join(value), readFileSync(new URL(`./studio/${name}`, import.meta.url), "utf8").split("{{CHECKOUT}}").join(checkout).split("{{NODE}}").join(node));

/** prompts.md's rule 3, its last sentence, by the lock (the final review of the prompt guide, Important 2): the strict lock sends what is none
    of the rule's cases to the "elsewhere" line ("Studio is only for your videos"); the open lock, whose CLAUDE.md lets Claude help Sallie with
    anything else, says only that this folder can't do it. */
const ELSEWHERE = {
  strict: 'If it is none of these, run `prompts not "elsewhere"` and say its line as given, nothing more.',
  open: "If it is none of these, say plainly that this folder can't do that."
};

/** prompts.md's rule 1, its ending, by the lock: `prompts not` lists "elsewhere", whose line says Studio is only for her videos. The open lock's
    CLAUDE.md lets Claude help Sallie with anything else, so there rule 1 passes that key over and sends what it covers to CLAUDE.md; the strict
    lock's rule 1 is left as it was, with nothing added. */
const PASS_OVER = {
  strict: "",
  open: ' Pass over its "elsewhere" key: in this folder, help her with what isn\'t about her videos as CLAUDE.md says.'
};

/** What marks her chat in the app: "1" in the environment of its `claude` (chat-lock.js chatEnv), and so of every command it runs, and set
    nowhere else. */
export const CHAT_MARK = "BRIMM_STUDIO_CHAT";

/** What her skill says by where it runs (plan 2026-12-23-chat-in-the-app-3-move, Task 1): `claude`, her folder in the Claude app, is word for
    word what her skill said before her chat in the app, but for MOVE; `app`, her chat in the app, has no side panel, publish, comments or
    thumbs, and its pages open beside the chat. Each key stands in a template of tool/studio/ as {{KEY}}, the same under either lock. */
export const PLACE = Object.freeze({
  claude: Object.freeze({
    MOVE: " If a line starts \"You can talk to Claude in Studio now\", tell her that line as it is said.",
    ALLOWED: "the app she talks to Claude in",
    MARKED: "Once a session is marked, tell her: \"Never rate, report or share a chat about a session: a thumbs rating or a report keeps the chat, whatever the settings say.\" Then ask her:",
    NOTES: "Read the comments of the edit's page with ArtifactComments. The rest is in the rules for this row, below.",
    FIRST: "First do what \"My notes are in\" does.",
    BOARD: "its board published as a storyboard's is",
    DOWNLOAD: "A Reel Kit download dropped in the chat / \"How is the Reel Kit setup going?\" | `reelkit install \"<download>\"`: tell her its steps, and that nothing is installed until Jason says yes; never add a yes to it / ",
    SHOW: "First Read the file its For Claude line names, whole; then publish with the Artifact tool exactly the input that line gives, nothing added or changed. Never publish a page it did not print, and never share a page.",
    LOCAL: "If a publish fails, run `reelkit storyboard \"<episode>\" <edit> local`: Reel Kit's own page opens on this Mac. Tell her what it says.",
    PASS: "Pass each comment to `reelkit note \"<episode>\" <edit> <beat> \"<note>\"`, her words as written, its beat p and a number, or all for the whole page; then reply exactly `On it.` and resolve it. A comment \"Looks good\" on beat all is her go: run `reelkit go \"<episode>\" <edit>` for it, never a note. Then tell her what it says.",
    GUIDE: " say its first line as given, then Read the file its For Claude line names, whole, and publish with the Artifact tool exactly the input that line gives, nothing added or changed; never share the page. If the publish fails, run `prompts page local` and say its line.",
    HOW: " say its first two lines as given, then publish the page its For Claude line gives as for \"Show me the guide\", and ask the card it prints, word for word. If that publish fails, run `prompts how \"<step>\" local` with the same step, which opens the guide in her browser at that step, and say its line before the card."
  }),
  app: Object.freeze({
    MOVE: "",
    ALLOWED: "BRIMM Video Studio",
    MARKED: "Once a session is marked, ask her:",
    NOTES: "`reelkit note \"<episode>\" <edit> <beat> \"<note>\"` for each note she gives. The rest is in the rules for this row, below.",
    FIRST: "First pass on, as \"My notes are in\" does, any note she gave that isn't passed on yet.",
    BOARD: "its board opens beside the chat",
    DOWNLOAD: "A Reel Kit download / \"How is the Reel Kit setup going?\" | Tell her: \"Reel Kit sets itself up. If it hasn't, ask Jason.\" / ",
    SHOW: "Tell her what it says. The page opens beside the chat by itself: read and publish nothing.",
    LOCAL: "If she says \"open it in my browser\", run `reelkit storyboard \"<episode>\" <edit> local`: Reel Kit's own page opens on this Mac, and notes she leaves there are passed on already. Tell her what it says.",
    PASS: "Her notes come in this chat, not on the page. Pass each to `reelkit note \"<episode>\" <edit> <beat> \"<note>\"`, her words as written, its beat p and a number, or all for the whole page. If she hasn't said what they are, ask her: \"Which beat, and what should change?\" \"Looks good\" about the whole of it is her go: run `reelkit go \"<episode>\" <edit>` for it, never a note. Then tell her what it says.",
    GUIDE: " say its line as given. The page opens beside the chat by itself: read and publish nothing. If she says \"open it in my browser\", run `prompts page local` and say its line.",
    HOW: " say its first two lines as given, and ask the card it prints, word for word. If she says \"open it in my browser\", run `prompts how \"<step>\" local` with the same step, and say its line."
  })
});

/** The folder's settings for Claude Code. The hook runs in exec form, with no shell, so each path is one argument as it is,
    and a hook that cannot run blocks the call (onFailure, Claude Code 2.1.295 or later) rather than letting it through. It
    is given her folder, which reads must stay in. Hooks are said to be on (disableAllHooks false): the mode rests on it. Claude
    Code's /feedback command and its transcript-share survey are off (the two variables in `env`, as in each HyperFrames project's
    settings, hyperframes.js settingsFor): a session's words are a client's, and neither may offer them for sharing. Only this
    shape, the strict lock, writes them: the open lock (openSettingsOf) takes any `env` as a change (openBroken, "other"). */
export function settingsOf({ checkout, node, folder }) {
  return {
    permissions: {
      defaultMode: "default",
      allow: [`Bash("${node}" "${checkout}/tool/edit.js" *)`],
      deny: ["Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "mcp__*", "Monitor", "RemoteTrigger", "SendMessage"],
      disableBypassPermissionsMode: "disable",
      disableAutoMode: "disable"
    },
    env: { DISABLE_FEEDBACK_COMMAND: "1", CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1" },
    disableAllHooks: false,
    hooks: {
      PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "/bin/sh", args: [`${checkout}/tool/studio/guard.sh`, node, folder], onFailure: "block" }] }],
      // The storyboard link's hook (storyboard-opening.js recordPublished): a staged storyboard's first URL, from the publish's own result.
      PostToolUse: [{ matcher: "Artifact", hooks: [{ type: "command", command: "/bin/sh", args: [`${checkout}/tool/studio/published.sh`, node, folder] }] }]
    }
  };
}

/** The `Read()` deny rules of the gated places on the Mac `facts` describes (places.js), by their real paths in both spellings, each
    spelt with `//` as Claude Code takes an absolute path, and the rules for a .env file (R20): what her folder's open settings deny
    Claude's Read, and what `settings.js user-deny` adds to her user settings, so that every Claude Code session on this Mac takes
    them (question 5, R24). */
export function gatedReadRules(facts) {
  const read = (path, kind) => bothSpellings(path).map((p) => (kind === "file" ? `Read(/${p})` : `Read(/${p}/**)`));
  return [...gatedPlaces(facts).flatMap((place) => place.readRules.flatMap((rule) => read(rule, place.kind))), "Read(**/.env)", "Read(**/.env.*)"];
}

/** The folder's settings for Claude Code under the open lock, for the Mac `facts` describes (settings.js factsOf: its home,
    BRIMM Video, its uid, Claude Code's temp folder, Zoom's folder, the proxy port, the web tools and what it allows). Each path a
    rule names is a real path, in both spellings (places.js); `Read()` and `Edit()` rules spell an absolute path with `//`, the
    sandbox's own lists plainly. What it denies:
    - to Claude's own tools: the never list; Read of each gated place's read rules, and of a .env file in her folder (R20); Write
      and Edit in her folder, the checkout, BRIMM Video and every place only brimm-video writes, the app's data, LaunchAgents,
      ~/.claude and ~/.ssh. And, to every tool, the names a session started in the workshop would take as its own (a CLAUDE.md,
      CLAUDE.local.md, .mcp.json or .claude anywhere in it): an Edit() deny rule, which Claude Code merges into the sandbox's
      denyWrite, so that even a sandboxed command cannot write them;
    - to sandboxed commands: reading any gated place but Assets and the three places Bash needs (readAllowed), writing anywhere
      but the workshop, the network (with both proxy ports set to one nothing listens on, so no proxy login is made: C38), and the
      app's secret names.
    It allows edit.js (outside the sandbox: its one excluded command), and the web tools only once this Mac's settings open them.
    No allow rule names the workshop, and no Edit() or Read() deny rule names it whole (only the four names above): Claude Code
    merges an Edit() deny rule into the sandbox's denyWrite and a Read() one into its denyRead (C3), which would stop sandboxed
    commands making and reading files there, and commands are how a file is made or read in the workshop. The guard refuses
    Claude's own Write, Edit, Read, SendUserFile, Glob and Grep there (open-lock.js), and a call it let through would ask a card.
    No folder is added to the session. */
export function openSettingsOf({ checkout, node, folder, facts }) {
  const { home } = facts;
  const claudeHome = facts.claudeHome ?? home;
  const AS = join(home, "Library", "Application Support");
  const BV = realOf(facts.root);
  const W = realOf(workshopFolder(home));
  const places = gatedPlaces(facts);
  const both = (path) => bothSpellings(realOf(path));
  const edit = (path) => both(path).map((p) => `Edit(/${p}/**)`);
  const onlyBrimmVideo = [folder, checkout, BV, join(dirname(BV), "BRIMM VIDEO Transfer"), join(home, "BRIMM Video Work"), join(AS, "BRIMM Video"), join(AS, "BRIMM Video Words"), join(claudeHome, "Library", "Application Support", "Claude"), join(home, "Library", "LaunchAgents"), join(claudeHome, ".claude"), join(home, ".ssh"),
    // Under BRIMM_VIDEO_HOME the real home's too (places.js realHomeOnly).
    ...(claudeHome === home ? [] : [join(claudeHome, "BRIMM Video Work"), join(claudeHome, "Library", "Application Support", "BRIMM Video"), join(claudeHome, "Library", "Application Support", "BRIMM Video Words"), join(claudeHome, "Library", "LaunchAgents"), join(claudeHome, ".ssh")])];
  return {
    permissions: {
      defaultMode: "default",
      allow: [`Bash("${node}" "${checkout}/tool/edit.js" *)`, ...(facts.web === "open" ? ["WebFetch", "WebSearch"] : [])],
      deny: [
        ...neverDenyRules(facts.allow),
        ...gatedReadRules(facts),
        ...onlyBrimmVideo.flatMap(edit),
        ...bothSpellings(W).flatMap((w) => [".claude/**", "CLAUDE.md", "CLAUDE.local.md", ".mcp.json"].map((inner) => `Edit(/${w}/**/${inner})`))
      ],
      disableBypassPermissionsMode: "disable",
      disableAutoMode: "disable"
    },
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      excludedCommands: [`"${node}" "${checkout}/tool/edit.js" *`],
      network: { deniedDomains: ["*"], httpProxyPort: facts.port, socksProxyPort: facts.port },
      filesystem: {
        allowWrite: [W],
        denyWrite: [...both(folder), ...both(join(claudeHome, "Library", "Application Support", "Claude"))],
        denyRead: places.flatMap((place) => bothSpellings(place.path)),
        allowRead: readAllowed({ ...facts, folder })
      },
      credentials: { envVars: ENVIRONMENT.deny.map((name) => ({ name, mode: "deny" })) }
    },
    autoMemoryEnabled: false,
    autoDreamEnabled: false,
    disableSkillShellExecution: true,
    disableAllHooks: false,
    hooks: {
      PreToolUse: settingsOf({ checkout, node, folder }).hooks.PreToolUse,
      PostToolUse: [{ matcher: "AskUserQuestion", hooks: [{ type: "command", command: "/bin/sh", args: [`${checkout}/tool/studio/receipt.sh`, node, folder] }] }, ...settingsOf({ checkout, node, folder }).hooks.PostToolUse]
    }
  };
}

/** What is no longer so in her folder's settings, `settings` (the object read from its .claude/settings.json), that the lock rests on.
    With the strict lock (`lock` "strict"), against what settingsOf writes for `checkout` and `folder`: "hooks" (disableAllHooks is
    true: absent, as main's studio.js wrote the folder, or false, it turns no hook off), "guard" (no entry with the guard
    hook: the matcher, the kind of hook, /bin/sh, the guard script of this checkout and the folder it is given, and onFailure "block";
    node, args[1], is not looked at), "bypass" and "auto" (disableBypassPermissionsMode, disableAutoMode not "disable"). [] when all
    hold. `behind` refuses on any of them (loosened.js lockLoosened); every other difference from what is written is only "out of date".
    With the open lock, the whole of it is compared (openBroken, below). */
export function lockBroken(settings, { checkout, folder, lock = "strict", facts, node }) {
  if (lock === "open") return openBroken(settings, { checkout, folder, facts, node });
  const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const want = settingsOf({ checkout, node: "", folder });
  const entry = want.hooks.PreToolUse[0];
  const hook = entry.hooks[0];
  const broken = [];
  if (settings.disableAllHooks === true) broken.push("hooks");
  const entries = object(settings.hooks) && Array.isArray(settings.hooks.PreToolUse) ? settings.hooks.PreToolUse : [];
  const guarded = entries.some((e) => object(e) && e.matcher === entry.matcher && Array.isArray(e.hooks)
    && e.hooks.some((h) => object(h) && h.type === hook.type && h.command === hook.command && h.onFailure === hook.onFailure && Array.isArray(h.args) && h.args[0] === hook.args[0] && h.args[2] === hook.args[2]));
  if (!guarded) broken.push("guard");
  const permissions = object(settings.permissions) ? settings.permissions : {};
  if (permissions.disableBypassPermissionsMode !== want.permissions.disableBypassPermissionsMode) broken.push("bypass");
  if (permissions.disableAutoMode !== want.permissions.disableAutoMode) broken.push("auto");
  return broken;
}

/** What is changed in her folder's settings under the open lock (R17): the whole of `settings` is compared, as an object, with what
    openSettingsOf writes for this checkout, her folder, this Mac's facts and `node`, the node this Mac's settings recorded her folder
    was written with (studioNode), never the node the file names. Any difference is changed, not out of date, and each part that
    differs is named: "hooks", "guard", "bypass" and "auto" as for the strict lock (the guard's entry compared whole, its node among
    it); "sandbox" (the sandbox's settings, whole); "permissions" (allow, deny, the modes and anything added, such as a folder);
    "memory" (autoMemoryEnabled or autoDreamEnabled not false); "skill-shell" (disableSkillShellExecution not true); "receipt" (no
    entry with the receipt hook after a card); "published" (no entry with the storyboard link's hook after an Artifact call); "other-hooks" (a hook of any other event, such as SessionStart, or any hook beside the
    guard's and the receipt's); and "other" (any other key, such as env, statusLine, enabledPlugins or apiKeyHelper, or
    disableAllHooks not false). ["node"] alone when this Mac's settings name no node, so that nothing can be compared. */
function openBroken(settings, { checkout, folder, facts, node }) {
  if (!node) return ["node"];
  const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const s = object(settings) ? settings : {};
  const want = openSettingsOf({ checkout, node, folder, facts });
  const hooks = object(s.hooks) ? s.hooks : {};
  const entries = (event) => (Array.isArray(hooks[event]) ? hooks[event] : []);
  const holds = (event) => entries(event).some((entry) => isDeepStrictEqual(entry, want.hooks[event][0]));
  const count = (event) => entries(event).reduce((n, entry) => n + (object(entry) && Array.isArray(entry.hooks) ? entry.hooks.length : 1), 0);
  const permissions = object(s.permissions) ? s.permissions : {};
  const broken = [];
  if (s.disableAllHooks === true) broken.push("hooks");
  if (!holds("PreToolUse")) broken.push("guard");
  if (permissions.disableBypassPermissionsMode !== want.permissions.disableBypassPermissionsMode) broken.push("bypass");
  if (permissions.disableAutoMode !== want.permissions.disableAutoMode) broken.push("auto");
  if (!isDeepStrictEqual(s.sandbox, want.sandbox)) broken.push("sandbox");
  if (!isDeepStrictEqual(s.permissions, want.permissions)) broken.push("permissions");
  if (s.autoMemoryEnabled !== false || s.autoDreamEnabled !== false) broken.push("memory");
  if (s.disableSkillShellExecution !== true) broken.push("skill-shell");
  if (!holds("PostToolUse")) broken.push("receipt");
  if (!entries("PostToolUse").some((entry) => isDeepStrictEqual(entry, want.hooks.PostToolUse[1]))) broken.push("published");
  // A hook of another event, or more than the one each, is another hook; and so is any other difference in the hooks that the
  // guard's and the receipt's do not already name.
  const otherEvent = Object.keys(hooks).some((event) => !Object.hasOwn(want.hooks, event));
  const unnamed = !isDeepStrictEqual(s.hooks, want.hooks) && !broken.includes("guard") && !broken.includes("receipt") && !broken.includes("published");
  if (otherEvent || count("PreToolUse") > 1 || count("PostToolUse") > want.hooks.PostToolUse.length || unnamed) broken.push("other-hooks");
  if (Object.keys(s).some((key) => !Object.hasOwn(want, key)) || (s.disableAllHooks !== false && s.disableAllHooks !== true)) broken.push("other");
  return broken;
}

/** The files of her folder, `folder`, by their paths in it, each with its text: the checkout's path and node's put in. With the
    strict lock, today's; with the open lock, its settings (for the Mac `facts` describes), its own CLAUDE.md, and its own skill,
    which asks the card exactly as `episodes` prints it and reads a session's words from the file `edit.js` names. The strict lock's
    CLAUDE.md and skill are kept as they are, so that a Mac with the strict lock keeps today's folder. `place` says where the skill is
    read (PLACE): her folder in the Claude app ("claude"), or her chat in the app ("app"), whose rules are CLAUDE-app.md (chat-lock.js). */
export function studioFiles({ checkout, node, folder, lock = "strict", facts, place = "claude", moved = false }) {
  const open = lock === "open";
  if (!Object.hasOwn(PLACE, place)) throw new Error(`no such place for her skill: ${place}`);
  const here = PLACE[place];
  return {
    "CLAUDE.md": filled(open ? "CLAUDE-open.md" : "CLAUDE.md", { checkout, node }),
    ".claude/settings.json": JSON.stringify(open ? openSettingsOf({ checkout, node, folder, facts }) : settingsOf({ checkout, node, folder }), null, 2) + "\n",
    ".claude/skills/brimm-edit/SKILL.md": skillText({ checkout, node, lock, place, moved }),
    // The route from a script she has to a plan (PR H4): the skill's rows send Claude to read it, beside SKILL.md. The same file under either lock.
    ".claude/skills/brimm-edit/script.md": filled("script.md", { checkout, node }),
    // Her prompt guide (spec 2026-12-10-prompt-guide-design): help, the guide page and what matches no row. One row of the skill sends
    // Claude to read it, beside SKILL.md, as script.md is read. The same file under either lock, but rule 1's ending (PASS_OVER) and rule 3's
    // last sentence (ELSEWHERE).
    ".claude/skills/brimm-edit/prompts.md": filled("prompts.md", { checkout, node }, { ...here, ELSEWHERE: ELSEWHERE[open ? "open" : "strict"], PASS_OVER: PASS_OVER[open ? "open" : "strict"] })
  };
}

/** The text of SKILL.md: the lock's own template filled for `place`, or, when `moved` (chat-move.js: her chat is in the app now), the one
    that says so and does no more. */
const skillText = ({ checkout, node, lock, place, moved }) => filled(moved ? "SKILL-moved.md" : lock === "open" ? "SKILL-open.md" : "SKILL.md", { checkout, node }, PLACE[place]);

/** The node her folder's settings run the guard with, or null when the folder `folder` has no settings that name one. */
export function folderNode(folder) {
  try {
    return JSON.parse(readFileSync(join(folder, ".claude", "settings.json"), "utf8")).hooks.PreToolUse[0].hooks[0].args[1] || null;
  } catch (e) {
    return null;
  }
}

/** Writes her folder's SKILL.md alone, the one the lock and `moved` call for, whole then renamed, and only when it differs: the two
    weeks of the move end while Studio runs, with no one to run the installer. It makes no folder, and does nothing where her folder, its
    skill's folder or the node its settings name is not there. Gives back whether it wrote. */
export function writeHerSkill(home, { checkout, lock = "strict", moved = false }) {
  let folder;
  try {
    folder = realpathSync.native(studioFolder(home));
  } catch (e) {
    return false;
  }
  const node = folderNode(folder);
  if (!node || quotingFault({ checkout, node })) return false;
  const target = join(folder, ".claude", "skills", "brimm-edit", "SKILL.md");
  const text = skillText({ checkout, node, lock, place: "claude", moved });
  try {
    if (readFileSync(target, "utf8") === text) return false;
  } catch (e) {
    // One that cannot be read differs: writing it is what says why it cannot be.
  }
  return writeWhole(target, text);
}

/** `text` written to a name beside `target` and renamed into place, so a chat that starts meanwhile never reads half a file. The rename
    replaces the name itself: a link put there becomes a plain file, and what it led to is not written. False, with nothing left beside it,
    when the folder it goes in is not there; any other failure is thrown. */
function writeWhole(target, text) {
  const temp = join(dirname(target), `.${basename(target)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    writeFileSync(temp, text);
    renameSync(temp, target);
    return true;
  } catch (error) {
    rmSync(temp, { force: true });
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

/** Write her folder in `home`: its files, each written to a name beside it and renamed into place, so a chat that starts meanwhile
    never reads half a file, and Pictures/ and Scripts/. Nothing else in it is touched. The hook is given the folder as the disk spells it,
    which is the folder Claude Code runs in, even when it was made by hand in another case. With the open lock it also makes
    the workshop, readable by her alone. A node or a checkout that cannot go inside double quotes (quotable) makes it throw before
    it makes anything. Gives back the folder. */
export function writeStudio(home, { checkout, node, lock = "strict", facts, moved = false }) {
  const fault = quotingFault({ checkout, node });
  if (fault) throw new Error(fault);
  if (lock === "open") {
    mkdirSync(workshopFolder(home), { recursive: true, mode: 0o700 });
    chmodSync(workshopFolder(home), 0o700);
  }
  mkdirSync(studioFolder(home), { recursive: true });
  const folder = realpathSync.native(studioFolder(home));
  for (const [name, text] of Object.entries(studioFiles({ checkout, node, folder, lock, facts, moved }))) {
    const target = join(folder, name);
    mkdirSync(dirname(target), { recursive: true });
    // A file whose mode was changed by hand takes a new file's mode. Studio never puts one in her folder.
    writeWhole(target, text);
  }
  mkdirSync(join(folder, "Pictures"), { recursive: true });
  // The scripts she puts in her folder to have a plan made of: a Read inside her folder passes the guard, so Scripts/ needs no change to it.
  mkdirSync(join(folder, "Scripts"), { recursive: true });
  return folder;
}

/** Why the guard refuses a tool call, as Claude says it to her. */
export const REFUSED = "In this folder Claude runs only BRIMM Video Studio's own commands. Ask Jason for anything else.";

/** The tools the guard leaves to Claude Code's own rules: Claude's own bookkeeping, its list of what it is doing, its
    questions to her, and ToolSearch, which only loads a tool that then meets this guard. Read is left to them only inside
    her folder (readable, below); Glob and Grep, which search, are refused. */
const LEFT_TO_CLAUDE_CODE = new Set(["TodoWrite", "TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "ToolSearch", "AskUserQuestion"]);

/** A path with its links followed, as far as it is there: a file not there yet is its folder's real path with its own name.
    null when something on the way is there but cannot be followed, as a link to a place not there, or a loop: where it
    leads cannot be known, and Claude Code would ask about it. */
function real(path) {
  try {
    return realpathSync(path);
  } catch (e) {
    if (lstatSync(path, { throwIfNoEntry: false })) return null;
    const parent = dirname(path);
    if (parent === path) return path;
    const above = real(parent);
    return above === null ? null : join(above, path.slice(parent.length).replace(/^\//, ""));
  }
}

/** Whether `path` is the folder `dir` or inside it, once both have their links followed. */
const within = (path, dir) => {
  const p = real(path);
  const d = real(dir);
  return p !== null && d !== null && (p === d || p.startsWith(d.endsWith(sep) ? d : d + sep));
};

/** Whether a Read is one her session may make: of a file in her folder; of a long answer Claude Code saved for this
    session, in its own tool-results folder beside the session's transcript; or of what a command this session ran in the
    background printed, in its own tasks folder, <Claude Code's temp folder>/claude-<uid>/<the transcript's folder>/
    <session>/tasks, as when edit.js asks a question from the background. A path is taken from the session's folder, with ~
    as the home folder, and with its links followed, so neither .. nor a link leads out. `tmp` is the temp base of the session's
    own Claude Code, which the hook is run with (claude-tmp.js sessionTmpOf): under her chat in the app the chat's own short folder,
    so its tasks folder is in that folder, and nothing of the folder every session shares around it is read. */
function readable(input, folder, tmp, uid) {
  const given = input.tool_input && input.tool_input.file_path;
  if (typeof given !== "string" || !given || !folder) return false;
  const expanded = given === "~" || given.startsWith("~/") ? join(homedir(), given.slice(2)) : given;
  const path = resolve(input.cwd || folder, expanded);
  const session = typeof input.transcript_path === "string" && typeof input.session_id === "string" && input.session_id;
  const results = session ? join(dirname(input.transcript_path), input.session_id, "tool-results") : "";
  const tasks = session ? join(tmp, `claude-${uid}`, basename(dirname(input.transcript_path)), input.session_id, "tasks") : "";
  return within(path, folder) || Boolean(results && within(path, results)) || Boolean(tasks && within(path, tasks));
}

/** Whether `path` can stand inside double quotes in her folder's files, as the guard's spelling of node does, and in the
    `Bash(...)` allow rule and the sandbox's excluded command that carry it: a string, absolute, and none of these letters.
    Refused for what the shells read inside double quotes: ", $, a backtick and a backslash. Refused for what Claude Code reads
    first: > (it rewrites ">nul" to ">/dev/null" before the shell runs a command, even inside quotes) and <. Refused as wildcards
    and parse hazards in the allow rule and in excludedCommands: *, ?, [, ], ( and ). Refused as control characters: every one,
    U+0000 to U+001F and U+007F (WORD's double-quoted word refuses only a carriage return and a line feed, so this set is wider
    than WORD's). A space, !, &, ;, braces and letters outside ASCII are let through: Claude Code runs commands in a shell that does
    not expand history, and inside double quotes the rest are only themselves. */
export const quotable = (path) => typeof path === "string" && isAbsolute(path) && !/["$`\\<>*?[\]()\u0000-\u001f\u007f]/.test(path);

/** Whether `path` is a plain word, one the shells read letter for letter with no quotes: `/` and then only a plain word's letters
    (WORD's, with = allowed after the first). Such a path holds nothing the shells split or expand, and starting with / it cannot be
    an assignment, a =cmd, a ~ or a % job. editStart lets node through bare only so, and `behind` names a node bare only so. */
export const plainPath = (path) => /^\/[A-Za-z0-9_.,:+=@%/-]*$/.test(path);

/** `path` as one shell word for a command pasted into a terminal: bare when it is a plain path (plainPath), else in single quotes,
    each ' written as '\'' (end the quotes, a quoted ', start them again). Single quotes hold every other letter as it is. */
export const shellWord = (path) => (plainPath(path) ? path : `'${path.replace(/'/g, "'\\''")}'`);

/** Why her folder is not written for this node and checkout, or null when both can go inside double quotes. The node is looked at
    first. The text is one the settings command prints after "Not written: ". */
export function quotingFault({ checkout, node }) {
  if (!quotable(node)) return "the path to node holds a letter that cannot go inside double quotes (\", $, `, \\, >, <, *, ?, [, ], (, ) or a control character)";
  if (!quotable(checkout)) return "the path to the checkout of BRIMM Video Studio holds a letter that cannot go inside double quotes (\", $, `, \\, >, <, *, ?, [, ], (, ) or a control character)";
  return null;
}

/** Her skill, the one the guard lets her session use. */
const SKILL = "brimm-edit";

/** Her skill as her chat in the app has it, from a plugin folder made for the run (chat-lock.js writeSkill), and the three files
    beside one another in it, which are all the chat may read there. */
const PLUGIN_SKILL = `studio:${SKILL}`;
const PLUGIN_FILES = ["SKILL.md", "script.md", "prompts.md"];

/** For a Read of a path in the chat's skill folder, `skill`: whether it is one of the three skill files, the path asked taken from the
    session's folder with .. resolved, and still that very file with its links followed, so that neither a file nor a folder on the way
    made a link leads anywhere else (a file that is not there is not one). Null for a path that is not in the skill folder, or with no
    skill folder: the folder's own rules (readable) answer those. */
function skillRead(input, folder, skill) {
  const given = input.tool_input && input.tool_input.file_path;
  if (typeof given !== "string" || !given || typeof skill !== "string" || !isAbsolute(skill)) return null;
  const path = resolve(input.cwd || folder || "/", given);
  if (path !== join(skill) && !path.startsWith(join(skill, sep))) return null;
  const name = PLUGIN_FILES.find((file) => path === join(skill, "skills", SKILL, file));
  if (!name) return false;
  try {
    return realpathSync(path) === join(realpathSync(skill), "skills", SKILL, name);
  } catch (e) {
    return false;
  }
}

/** A text as a regular expression matches it, letter for letter. */
export const literally = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One word after edit.js: a plain word of letters, digits and _ . , : + = @ % / - (not starting with =); a word in double
    quotes holding no double quote, $, backtick, backslash or line break; or a word in single quotes holding no single quote
    or line break, for words with a $, a backtick, a backslash or a straight double quote. Nothing in any of them can run
    anything else. Inside single quotes zsh and bash take every letter as it is, a $, a backtick and a backslash among them;
    and a single quote cannot be put inside them, so the word ends at the next single quote, which must end the command or
    come before a space. One thing changes a quoted word on its way: after this guard has answered, Claude Code itself turns
    nul into /dev/null, a habit from Windows. It does so wherever nul, in any case, comes after one or more > (with an
    optional digit or & before them, as in 2>nul, >>nul and &>nul) and any spaces or tabs, and comes before any white space
    (a tab, a no-break space and U+3000 among them) or one of | & ; ). A nul just before the word's closing quote is left
    as it is, and so is the whole command when it holds a <, a $ or a backtick. The rule in Claude Code 2.1.296 and the
    app's 2.1.295 is /(\d?&?>+[ \t]*)nul(?=\s|$|[|&;)\n])/ with nul in any case. So the title Profit > nul margin, in
    either kind of quotes, reaches edit.js as Profit > /dev/null margin, still one word inside its quotes, and nothing else
    runs. The guard is given the command as written, before the rewrite. */
export const WORD = String.raw`(?:[A-Za-z0-9_.,:+@%/-][A-Za-z0-9_.,:+=@%/-]*|"[^"$` + "`" + String.raw`\\\r\n]*"|'[^'\r\n]*')`;

/** The start of an edit.js command, as a regular expression's source with no anchors: the node, then the checkout's edit.js in
    double quotes. Three spellings of the node: this Mac's node in double quotes (her skill's, and the only one when `quotedOnly`,
    which is the open lock's one spelling), the word node, and the path bare. The bare path is kept for a Mac whose folder still
    has today's skill (between a git pull and the folder's rewrite), and only for a plain path, one of a plain word's letters
    starting with /: such a word holds nothing the shells split or expand, while a path with a space bare would run only its first
    part. Null when the checkout or the node cannot go inside double quotes (quotable): then no command is let through, node the
    word included. */
export function editStart({ checkout, node }, { quotedOnly = false } = {}) {
  if (!quotable(checkout) || !quotable(node)) return null;
  const quoted = `"${literally(node)}"`;
  const starts = quotedOnly ? [quoted] : ["node", quoted, ...(plainPath(node) ? [literally(node)] : [])];
  return `(?:${starts.join("|")}) "${literally(checkout)}/tool/edit\\.js"`;
}

/** What the guard answers to a tool call Claude Code is about to make, `input` as the PreToolUse hook is given it:
    { decision, reason }. "allow" for brimm-video's edit.js run from the checkout, followed only by words one space apart (WORD),
    and for her skill. The node may be spelled three ways (editStart): this Mac's node in double quotes, the word node, or a plain
    path to node bare. Artifact and ArtifactComments are the narrow opening's (storyboard-opening.js openingDecision), asked first, its
    answer taken. "pass" for a tool left to Claude Code's own rules, which gives no answer, and for a read inside her
    folder, `folder`; and "deny" for everything else, any other read, any other skill and any tool added later among them. Her chat in
    the app also names `skill`, the folder its skill is in: "allow" for a read of the three skill files there (skillRead), since they
    are outside her folder, where Claude Code would ask and her chat grants no request, and "allow" for that skill. */
export function guardDecision(input, { checkout, node, folder = "", home, tmp = sessionTmpOf(), uid = process.getuid(), skill = "" }) {
  const name = input && input.tool_name;
  // The narrow opening answers first for its two tools (storyboard-opening.js): a storyboard Studio staged in her folder, its page and its
  // comments, and nothing else. The home is the folder above hers, as for the open guard (R25).
  if (NARROW.includes(name)) return openingDecision(input, { home: home ?? (folder ? dirname(folder) : ""), folder });
  if (LEFT_TO_CLAUDE_CODE.has(name)) return { decision: "pass", reason: "" };
  if (name === "Read") {
    const ofSkill = skillRead(input, folder, skill);
    if (ofSkill) return { decision: "allow", reason: "her skill" };
    return (ofSkill ?? readable(input, folder, tmp, uid)) ? { decision: "pass", reason: "" } : { decision: "deny", reason: REFUSED };
  }
  const asked = name === "Skill" && input.tool_input ? input.tool_input.skill : null;
  if (asked === SKILL || (asked === PLUGIN_SKILL && typeof skill === "string" && isAbsolute(skill))) return { decision: "allow", reason: "her skill" };
  if (name === "Bash") {
    const command = input.tool_input && input.tool_input.command;
    const start = editStart({ checkout, node });
    if (start && typeof command === "string" && new RegExp(`^${start}(?: ${WORD})*$`).test(command)) return { decision: "allow", reason: "BRIMM Video Studio's own command" };
  }
  return { decision: "deny", reason: REFUSED };
}

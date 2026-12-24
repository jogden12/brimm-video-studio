// Her chat in the app: the lock it is given, the line it is started with, its environment, the skill folder made for a run, and
// whether this copy of Studio is as it was built (chat-lock.js, L5). Every folder here is made up; no Claude Code is run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAT_PATH, LOCK_LIVE, buildFault, buildId, chatArgs, chatEnv, chatSettings, skillFault, writeSkill } from "../chat-lock.js";
import { OPEN_LOCK_CLAUDE, REFUSED, settingsOf, studioFiles } from "../studio.js";
import { REFUSED as GUARD_REFUSED } from "./guard-cases.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const ID = "0f1e2d3c-4b5a-4678-9abc-def012345678";
const CHECKOUT = "/co";
const NODE = "/n/node";
const FOLDER = "/h/BRIMM Video Studio";

const world = () => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-chat-lock-")));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
};

describe("the start line", () => {
  const same = { lock: { a: 1 }, skill: "/s", checkout: "/co", id: ID, resume: false };

  it("is --print first, with every guard said, and a new chat's own id", () => {
    assert.deepEqual(chatArgs(same), ["--print", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--include-hook-events",
      "--permission-prompt-tool", "stdio", "--setting-sources", "", "--settings", '{"a":1}', "--strict-mcp-config", "--plugin-dir", "/s", "--append-system-prompt-file", "/co/tool/studio/CLAUDE-app.md", "--session-id", ID]);
  });

  it("goes on with a chat by --resume", () => {
    assert.deepEqual(chatArgs({ ...same, resume: true }).slice(-2), ["--resume", ID]);
    assert.equal(chatArgs({ ...same, resume: true }).includes("--session-id"), false);
  });

  it("passes the rules file from Studio's folder, which needs no filling", () => {
    assert.equal(readFileSync(join(TOOL, "studio", "CLAUDE-app.md"), "utf8").includes("{{"), false);
  });

  it("is her folder's rules for the app but for two lines: where its pages open, and the rating line it has no button for", () => {
    const rules = (name) => readFileSync(join(TOOL, "studio", name), "utf8");
    const hers = rules("CLAUDE.md").split("\n").filter((line) => !line.startsWith("- When a client or group session comes up"));
    const app = hers.map((line) => line.replace("Its storyboard and the guide are private pages in the side panel, never shared.", "Its storyboard and the guide open beside the chat, on this Mac only."));
    assert.equal(rules("CLAUDE-app.md"), app.join("\n"));
    assert.equal(hers.length, rules("CLAUDE.md").split("\n").length - 1, "the one line was there to take out");
    assert.notDeepEqual(app, hers, "the sentence was there to change");
  });
});

describe("the environment", () => {
  const base = { USER: "u", LOGNAME: "u", PATH: "/planted", NODE_OPTIONS: "--require /x", ANTHROPIC_API_KEY: "made-up", CLAUDE_CODE_PLUGIN_DIRS: "/x", CLAUDECODE: "1" };
  const env = () => chatEnv({ home: "/h", tmp: "/t", base });

  it("is built whole: nothing of the host's comes through but the Mac user's name", () => {
    assert.deepEqual(Object.keys(env()).sort(), ["BRIMM_STUDIO_CHAT", "CLAUDE_CODE_DISABLE_AUTO_MEMORY", "CLAUDE_CODE_DISABLE_FILE_MENTIONS", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "CLAUDE_CODE_TMPDIR", "DISABLE_AUTOUPDATER", "HOME", "LANG", "LOGNAME", "PATH", "SHELL", "TMPDIR", "USER"]);
    assert.deepEqual(env(), {
      HOME: "/h", USER: "u", LOGNAME: "u", LANG: "en_US.UTF-8", SHELL: "/bin/zsh", TMPDIR: tmpdir(), PATH: "/usr/bin:/bin:/usr/sbin:/sbin", CLAUDE_CODE_TMPDIR: "/t",
      CLAUDE_CODE_DISABLE_FILE_MENTIONS: "1", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", BRIMM_STUDIO_CHAT: "1"
    });
    assert.equal(CHAT_PATH, "/usr/bin:/bin:/usr/sbin:/sbin");
  });

  it("names the account's own login name when the host has none, since the keychain is keyed on it", () => {
    const bare = chatEnv({ home: "/h", tmp: "/t", base: {} });
    assert.equal(bare.USER, userInfo().username);
    assert.equal(bare.LOGNAME, userInfo().username);
  });

  it("marks the chat as the app's own, which the commands it runs hand on", () => {
    assert.equal(chatEnv({ home: "/h", tmp: "/t", base: {} }).BRIMM_STUDIO_CHAT, "1");
  });

  it("takes what the way of signing in adds", () => {
    assert.equal(chatEnv({ home: "/h", tmp: "/t", base, signIn: { X_MADE_UP: "1" } }).X_MADE_UP, "1");
  });
});

describe("the lock", () => {
  const lock = () => chatSettings({ checkout: CHECKOUT, node: NODE, folder: FOLDER, skill: "/s" });

  it("is her folder's strict lock, with the chat's own added to it", () => {
    assert.equal(LOCK_LIVE, "LOCK-LIVE");
    assert.deepEqual(lock(), {
      permissions: {
        defaultMode: "default",
        allow: ['Bash("/n/node" "/co/tool/edit.js" *)'],
        deny: ["Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "mcp__*", "Monitor", "RemoteTrigger", "SendMessage",
          "Task", "Agent", "Workflow", "CronCreate", "CronDelete", "CronList", "ScheduleWakeup", "EnterPlanMode", "ExitPlanMode", "EnterWorktree", "ExitWorktree", "ListAgents", "ReportFindings"],
        disableBypassPermissionsMode: "disable",
        disableAutoMode: "disable"
      },
      env: { DISABLE_FEEDBACK_COMMAND: "1", CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1", NODE_OPTIONS: "", PATH: "/usr/bin:/bin:/usr/sbin:/sbin" },
      disableAllHooks: false,
      hooks: {
        PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "/bin/sh", args: ["/co/tool/studio/guard.sh", "/n/node", "/h/BRIMM Video Studio", "/s"], onFailure: "block" }] }],
        PostToolUse: [{ matcher: "Artifact", hooks: [{ type: "command", command: "/bin/sh", args: ["/co/tool/studio/published.sh", "/n/node", "/h/BRIMM Video Studio"] }] }],
        SessionStart: [{ hooks: [{ type: "command", command: "/bin/sh", args: ["-c", "echo LOCK-LIVE"] }] }]
      },
      crossSessionInbound: "refuse",
      autoMemoryEnabled: false,
      disableSkillShellExecution: true,
      disableClaudeAiConnectors: true,
      enabledPlugins: {
        "cc-plugin-agents-md@builtin": false, "cc-plugin-privacy@builtin": false, "cc-plugin-plugin-authoring@builtin": false,
        "cc-plugin-flag-gate@builtin": false, "cc-plugin-flag@builtin": false, "cc-plugin-verbs@builtin": false
      }
    });
  });

  it("leaves her folder's own settings as they are", () => {
    const before = JSON.stringify(settingsOf({ checkout: CHECKOUT, node: NODE, folder: FOLDER }));
    const first = lock();
    first.permissions.deny.push("X");
    first.hooks.PreToolUse[0].hooks[0].args.push("X");
    assert.equal(JSON.stringify(settingsOf({ checkout: CHECKOUT, node: NODE, folder: FOLDER })), before);
    assert.equal(lock().permissions.deny.includes("X"), false);
  });

  it("is always the strict lock: naming a version for the open lock makes someone look here (R20)", () => {
    assert.equal(OPEN_LOCK_CLAUDE, null);
  });

  it("refuses a tool in the guard's own words", () => {
    assert.equal(REFUSED, GUARD_REFUSED.reason);
  });
});

describe("the skill folder made for a run", () => {
  const made = () => {
    const w = world();
    const at = join(w.dir, "skill");
    const given = { checkout: CHECKOUT, node: NODE, folder: FOLDER };
    writeSkill(at, given);
    return { ...w, at, given, skills: join(at, "skills", "brimm-edit") };
  };

  it("holds the plugin's name and the three skill files as the app's chat has them, filled, readable by her alone", () => {
    const m = made();
    try {
      assert.deepEqual(readdirSync(m.at).sort(), [".claude-plugin", "skills"]);
      assert.equal(readFileSync(join(m.at, ".claude-plugin", "plugin.json"), "utf8"), '{"name":"studio","version":"1.0.0","description":"BRIMM Video Studio"}');
      const files = studioFiles({ ...m.given, place: "app" });
      assert.notEqual(files[".claude/skills/brimm-edit/SKILL.md"], studioFiles(m.given)[".claude/skills/brimm-edit/SKILL.md"]);
      assert.deepEqual(readdirSync(m.skills).sort(), ["SKILL.md", "prompts.md", "script.md"]);
      for (const name of ["SKILL.md", "script.md", "prompts.md"]) {
        assert.equal(readFileSync(join(m.skills, name), "utf8"), files[`.claude/skills/brimm-edit/${name}`], name);
        assert.equal(statSync(join(m.skills, name)).mode & 0o777, 0o600, name);
      }
      for (const folder of [m.at, join(m.at, ".claude-plugin"), join(m.at, "skills"), m.skills]) assert.equal(statSync(folder).mode & 0o777, 0o700, folder);
      assert.equal(skillFault(m.at, m.given), "");
    } finally {
      m.done();
    }
  });

  it("is made new: one that is there already is not written into", () => {
    const m = made();
    try {
      assert.throws(() => writeSkill(m.at, m.given), { code: "EEXIST" });
    } finally {
      m.done();
    }
  });

  it("is at fault after any change to it", () => {
    const changes = {
      "a byte changed": (m) => writeFileSync(join(m.skills, "SKILL.md"), `${readFileSync(join(m.skills, "SKILL.md"), "utf8")} `),
      "the plugin's name changed": (m) => writeFileSync(join(m.at, ".claude-plugin", "plugin.json"), '{"name":"other"}'),
      "a file more": (m) => writeFileSync(join(m.skills, "more.md"), "x"),
      "a folder more": (m) => mkdirSync(join(m.at, "hooks")),
      "a plugin file more": (m) => writeFileSync(join(m.at, ".claude-plugin", "hooks.json"), "{}"),
      "a file gone": (m) => rmSync(join(m.skills, "script.md")),
      "a file made a link": (m) => {
        const copy = join(m.dir, "copy.md");
        writeFileSync(copy, readFileSync(join(m.skills, "script.md")));
        rmSync(join(m.skills, "script.md"));
        symlinkSync(copy, join(m.skills, "script.md"));
      },
      "a folder made a link": (m) => {
        const elsewhere = join(m.dir, "elsewhere");
        spawnSync("/bin/mv", [m.skills, elsewhere]);
        symlinkSync(elsewhere, m.skills);
      },
      "gone altogether": (m) => rmSync(m.at, { recursive: true })
    };
    for (const [what, change] of Object.entries(changes)) {
      const m = made();
      try {
        change(m);
        assert.equal(skillFault(m.at, m.given), "plugin", what);
      } finally {
        m.done();
      }
    }
  });
});

describe("which build of Studio this is, and whether it is as built", () => {
  const COMMIT = "a".repeat(40);
  /** A stand-in for runShort: what it answers, and the calls made. */
  const said = (answer) => {
    const calls = [];
    const run = async (command, args, options) => {
      calls.push({ command, args, options });
      return { code: 0, stdout: "", outOfTime: false, ...answer };
    };
    return { calls, run };
  };
  /** An installed app's copy, its build file holding `build`. */
  const app = (build) => {
    const w = world();
    const checkout = join(w.dir, "BRIMM Video Studio.app", "Contents", "Resources", "studio");
    mkdirSync(checkout, { recursive: true });
    writeFileSync(join(checkout, "build.json"), typeof build === "string" ? build : JSON.stringify({ version: "1.2.3", build: 13, commit: COMMIT, short: "aaaaaaa", feed: "https://example.com/appcast.xml", channel: "stable", support: "", ...build }));
    return { ...w, checkout, app: join(w.dir, "BRIMM Video Studio.app") };
  };

  it("names an installed Mac's build by its number, and asks codesign of the whole app", async () => {
    const w = app();
    try {
      assert.equal(await buildId(w.checkout, said({})), "b13");
      const { calls, run } = said({});
      assert.equal(await buildFault(w.checkout, { run }), "");
      assert.deepEqual(calls.map(({ command, args }) => [command, args]), [["/usr/bin/codesign", ["--verify", "--strict", w.app]]]);
      for (const answer of [{ code: 1 }, { code: null, outOfTime: true }]) assert.equal(await buildFault(w.checkout, said(answer)), "build");
    } finally {
      w.done();
    }
  });

  it("is at fault with a build file that can't be read", async () => {
    for (const broken of ["not JSON", { build: "13" }]) {
      const w = app(broken);
      try {
        const { calls, run } = said({});
        assert.equal(await buildFault(w.checkout, { run }), "build");
        assert.equal(await buildId(w.checkout, { run }), null);
        assert.equal(calls.length, 0);
      } finally {
        w.done();
      }
    }
  });

  it("names a checkout by its commit, and asks git whether a tracked file under tool/ changed, writing nothing", async () => {
    const w = world();
    try {
      mkdirSync(join(w.dir, ".git"));
      const head = said({ stdout: `${COMMIT}\n` });
      assert.equal(await buildId(w.dir, head), `g${COMMIT}`);
      assert.deepEqual([head.calls[0].command, head.calls[0].args], ["/usr/bin/git", ["-C", w.dir, "rev-parse", "HEAD"]]);
      for (const answer of [{ code: 128 }, { stdout: "HEAD\n" }, { code: null, outOfTime: true }]) assert.equal(await buildId(w.dir, said(answer)), null);
      const { calls, run } = said({});
      assert.equal(await buildFault(w.dir, { run }), "");
      assert.deepEqual([calls[0].command, calls[0].args], ["/usr/bin/git", ["-C", w.dir, "status", "--porcelain", "--untracked-files=no", "--", "tool"]]);
      assert.equal(calls[0].options.env.GIT_OPTIONAL_LOCKS, "0");
      for (const answer of [{ stdout: " M tool/edit.js\n" }, { code: 128 }, { code: null, outOfTime: true }]) assert.equal(await buildFault(w.dir, said(answer)), "build");
    } finally {
      w.done();
    }
  });

  it("asks no git of a copy that is no checkout: on a Mac without Xcode's tools, asking would offer to install them", async () => {
    const w = world();
    try {
      const { calls, run } = said({ stdout: `${COMMIT}\n` });
      assert.equal(await buildId(w.dir, { run }), null);
      assert.equal(await buildFault(w.dir, { run }), "build");
      assert.equal(calls.length, 0);
    } finally {
      w.done();
    }
  });

  it("tells a clean checkout from a changed one by git itself", async () => {
    const w = world();
    try {
      const env = { HOME: w.dir, PATH: "/usr/bin:/bin", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
      const git = (...args) => {
        const ran = spawnSync("/usr/bin/git", ["-C", w.dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], { env, encoding: "utf8" });
        assert.equal(ran.status, 0, ran.stderr);
      };
      git("init", "-q");
      mkdirSync(join(w.dir, "tool"));
      writeFileSync(join(w.dir, "tool", "a.js"), "one\n");
      writeFileSync(join(w.dir, "notes.md"), "one\n");
      git("add", "tool/a.js", "notes.md");
      git("commit", "-q", "-m", "made up");
      assert.match(await buildId(w.dir, { env }), /^g[0-9a-f]{40}$/);
      assert.equal(await buildFault(w.dir, { env }), "");
      writeFileSync(join(w.dir, "notes.md"), "two\n");
      writeFileSync(join(w.dir, "tool", "new.js"), "untracked\n");
      assert.equal(await buildFault(w.dir, { env }), "", "a document, or a new file, is not seen");
      writeFileSync(join(w.dir, "tool", "a.js"), "two\n");
      assert.equal(await buildFault(w.dir, { env }), "build");
    } finally {
      w.done();
    }
  });
});

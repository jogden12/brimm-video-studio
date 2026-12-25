// Claude Code's temp base, CLAUDE_CODE_TMPDIR, as Studio's own commands read it (claude-tmp.js). The variable means two things. To the
// Claude Code that runs a command it is where that session keeps its own temp folder. To Studio it was also this Mac's base, under which
// is the folder every Claude Code session of the Mac user shares, <base>/claude-<uid>: the folder a Reel Kit worker's own short folder is
// made in, and the one her chat's commands and every worker's sandbox are kept from reading. From the Claude app's chat the two were one
// value. Her chat in the app gives its claude a short folder of its own inside that shared folder (ruling R10), every command the chat
// runs inherits it, and on 25 Dec 2026 the first edit started there made no worker: its folder was to be made inside the chat's own,
// longer than Claude Code keeps. So the two readings have a name each, and no other file reads the variable.
//
// Every folder here is made in a temp folder of the test's own: the Mac's own /private/tmp/claude-<uid> is never looked at.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as claudeTmp from "../claude-tmp.js";
import { CLAUDE_TMP_MOST, claudeTmpOf, freshClaudeTmp } from "../claude-tmp.js";
import { chatEnv } from "../chat-lock.js";
import { bashNeeds, gatedPlaces, realOf } from "../places.js";
import { factsOf } from "../settings.js";
import { appChat, withEnv } from "./app-chat-env.js";

const uid = process.getuid();
const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});
/** A temp base of the test's own, by its real path. */
const baseOf = () => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-claude-tmp-")));
  made.push(dir);
  return dir;
};
/** A made-up home with BRIMM Video in a made-up Dropbox, and this Mac's settings as far as its facts read them. */
const macOf = (dir) => {
  const home = join(dir, "home");
  mkdirSync(join(home, "Dropbox", "BRIMM Video"), { recursive: true });
  return { home, settings: { root: join(home, "Dropbox", "BRIMM Video"), machine: "Mac Studio" } };
};

describe("this Mac's base for Claude Code's shared temp folder (macTmpOf)", () => {
  it("is /tmp without the variable, and the variable as it is when the Mac sets one of its own: the path before her chat moved into the app", () => {
    assert.equal(claudeTmp.macTmpOf({}, uid), "/tmp");
    assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: "" }, uid), "/tmp");
    for (const own of ["/Volumes/Fast/tmp", "/private/tmp", "/tmp", "/private/var/folders/18/abc/T", "/Users/sallie/tmp/"]) assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: own }, uid), own);
  });

  it("is the base her chat's own folder was made in, never that folder: what chat-host.js makes, in the environment chat-lock.js gives", () => {
    const base = baseOf();
    const folder = freshClaudeTmp({ tmp: base, uid }, Infinity, "c");
    assert.equal(dirname(folder), join(base, `claude-${uid}`));
    assert.match(basename(folder), /^c[A-Za-z0-9]{6}$/);
    const env = chatEnv({ home: "/made-up-home", tmp: folder, base: {}, signIn: {} });
    assert.equal(env.CLAUDE_CODE_TMPDIR, folder);
    assert.equal(claudeTmp.macTmpOf(env, uid), base);
    // On a real Mac: the host's base is /private/tmp, and a worker's folder made from the chat fits where one from the Claude app's does.
    assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: "/private/tmp/claude-501/cjjwDYa" }, 501), "/private/tmp");
    assert.equal(claudeTmpOf({ tmp: claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: "/private/tmp/claude-501/cjjwDYa" }, 501), uid: 501 }), "/private/tmp/claude-501/rXXXXXX/claude-501");
    assert.ok(Buffer.byteLength(claudeTmpOf({ tmp: "/private/tmp/claude-501/cjjwDYa", uid: 501 })) > CLAUDE_TMP_MOST, "read as the Mac's base, the chat's own folder is the fault of 25 Dec 2026");
    // With or without a slash at its end.
    assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: `${folder}/` }, uid), base);
  });

  it("is the base a Reel Kit run's own folder was made in too: a command a worker runs is given that folder the same way", () => {
    const base = baseOf();
    const folder = freshClaudeTmp({ tmp: base, uid }, Infinity);
    assert.match(basename(folder), /^r[A-Za-z0-9]{6}$/);
    assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: folder }, uid), base);
  });

  it("knows every folder freshClaudeTmp makes, since that makes none whose name does not begin with one small letter", () => {
    const base = baseOf();
    for (const letter of ["c", "r", "s"]) assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: freshClaudeTmp({ tmp: base, uid }, Infinity, letter) }, uid), base, letter);
    const before = readdirSync(join(base, `claude-${uid}`)).length;
    for (const other of ["", "rk", "R", "1", "-", "r/", "../r", "é"]) assert.throws(() => freshClaudeTmp({ tmp: base, uid }, Infinity, other), /one small letter/, JSON.stringify(other));
    assert.equal(readdirSync(join(base, `claude-${uid}`)).length, before, "nothing was made for a name it would not know");
  });

  it("takes any other value as the Mac's own, as before: only a run's own folder in this user's shared folder is read through", () => {
    const base = baseOf();
    const shared = join(base, `claude-${uid}`);
    for (const other of [
      shared, join(shared, "cabc12"), join(shared, "cabc1234"), join(shared, "Cabc123"), join(shared, "9abc123"), join(shared, "cabc12-"), join(shared, "-Users-sallie-BRIMM-Video-Studio"),
      join(shared, "cabc123", "deeper"), join(shared, "cabc123", "session"), join(base, `claude-${uid + 1}`, "cabc123"), join(base, `claude-${uid}0`, "cabc123"), join(base, "claude-", "cabc123"),
      join(base, "claude", "cabc123"), join(base, "cabc123"),
      `claude-${uid}/cabc123`, `./claude-${uid}/cabc123`
    ]) assert.equal(claudeTmp.macTmpOf({ CLAUDE_CODE_TMPDIR: other }, uid), other, other);
  });
});

describe("the temp base of the Claude Code session a command runs in (sessionTmpOf)", () => {
  it("is the variable as it is, her chat's own folder too, and /tmp without one", () => {
    assert.equal(claudeTmp.sessionTmpOf({}), "/tmp");
    assert.equal(claudeTmp.sessionTmpOf({ CLAUDE_CODE_TMPDIR: "" }), "/tmp");
    for (const own of ["/Volumes/Fast/tmp", "/private/tmp/claude-501/cjjwDYa", "/private/tmp/claude-501/rABCDEF"]) assert.equal(claudeTmp.sessionTmpOf({ CLAUDE_CODE_TMPDIR: own }), own);
  });
});

describe("this Mac's facts, for a command her chat in the app runs (settings.js factsOf)", () => {
  it("hold the Mac's base, so the shared folder is the one gated and a worker's folder is made in it, short enough for Claude Code", async () => {
    const base = baseOf();
    const mac = macOf(base);
    const chat = appChat({ tmp: base, uid });
    // As the Reel Kit runner, the render and the local page ask for them: nothing given, so this process's own environment is read.
    const facts = await withEnv(chat.env, () => factsOf(mac.home, mac.settings, {}));
    assert.equal(facts.tmp, chat.base, "the base the chat's folder was made in, never the chat's own folder");
    assert.equal(facts.uid, uid);
    // The folder every Claude Code session shares is the gated one (places.js gatedPlaces), her chat's own folder inside it.
    const gated = gatedPlaces(facts).filter((place) => place.carve === "tmp").map((place) => place.path);
    assert.deepEqual(gated, [chat.shared]);
    assert.ok(chat.folder.startsWith(`${chat.shared}/`));
    assert.ok(bashNeeds({ ...facts, folder: join(mac.home, "BRIMM Video Studio") })[0].startsWith(`${chat.shared}/`));
    // A worker's own folder is made in the shared folder, beside the chat's, and is as short there as from the Claude app's chat.
    assert.equal(claudeTmpOf(facts), join(chat.shared, "rXXXXXX", `claude-${uid}`));
    assert.ok(Buffer.byteLength(claudeTmpOf(facts)) <= chat.most, claudeTmpOf(facts));
    const worker = freshClaudeTmp(facts, chat.most);
    assert.equal(dirname(worker), chat.shared);
    assert.ok(!worker.startsWith(`${chat.folder}/`));
    assert.deepEqual(readdirSync(chat.folder), [], "nothing is made in the chat's own folder");
    // The environment a caller gives is the one read, so a check or a test names its own.
    assert.equal(factsOf(mac.home, mac.settings, { env: chat.env }).tmp, chat.base);
    assert.equal(factsOf(mac.home, mac.settings, { env: {} }).tmp, realOf("/tmp"));
  });

  it("are as before from the Claude app's chat, the launch agent and Terminal: /tmp by its real path, a Mac's own base, or the one a test gives", async () => {
    const base = baseOf();
    const mac = macOf(base);
    assert.equal(await withEnv({ CLAUDE_CODE_TMPDIR: "" }, () => factsOf(mac.home, mac.settings, {}).tmp), realOf("/tmp"));
    assert.equal(await withEnv({ CLAUDE_CODE_TMPDIR: base }, () => factsOf(mac.home, mac.settings, {}).tmp), base);
    // A temp folder given wins over any environment, her chat's among them.
    const chat = appChat({ tmp: base, uid });
    const own = join(base, "a test's own");
    assert.equal(factsOf(mac.home, mac.settings, { tmp: own, uid: 502, env: chat.env }).tmp, own);
    assert.equal(await withEnv(chat.env, () => factsOf(mac.home, mac.settings, { tmp: own }).tmp), own);
  });
});

describe("only claude-tmp.js reads CLAUDE_CODE_TMPDIR", () => {
  /** tool/, the folder this test's folder is in. */
  const TOOL = fileURLToPath(new URL("..", import.meta.url));
  /** Every script under `dir` but the tests and what is not Studio's own code, as paths relative to tool/. */
  function scripts(dir = TOOL) {
    const found = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (relative(TOOL, path) !== "tests" && entry.name !== "node_modules" && !entry.name.startsWith(".")) found.push(...scripts(path));
      } else if (/\.(?:js|mjs|sh|zsh|swift|py)$/.test(entry.name)) found.push(relative(TOOL, path));
    }
    return found.sort();
  }
  /** A read of the variable: taken from an environment by its name, by a name in quotes, out of one by its shape, or in a shell. Giving a
      program one (`CLAUDE_CODE_TMPDIR: tmp`, as chat-lock.js and reel-kit-worker.js do) is no read. */
  const READS = [/\.\s*CLAUDE_CODE_TMPDIR\b/, /["'`]CLAUDE_CODE_TMPDIR["'`]/, /\{[^}]*\bCLAUDE_CODE_TMPDIR\b[^}]*\}\s*=/, /\$\{?CLAUDE_CODE_TMPDIR\b/];
  const reads = (line) => READS.some((r) => r.test(line));

  it("knows a read when it sees one, and not a program being given the variable or a line that only speaks of it", () => {
    for (const line of [
      'const tmp = process.env.CLAUDE_CODE_TMPDIR || "/tmp";', "tmp = env.CLAUDE_CODE_TMPDIR", "env?.CLAUDE_CODE_TMPDIR", 'env["CLAUDE_CODE_TMPDIR"]', "base['CLAUDE_CODE_TMPDIR']",
      "const { CLAUDE_CODE_TMPDIR } = process.env;", "const { HOME, CLAUDE_CODE_TMPDIR: tmp } = env;", 'const NAME = "CLAUDE_CODE_TMPDIR";', 'tmp="$CLAUDE_CODE_TMPDIR"', "cd ${CLAUDE_CODE_TMPDIR:-/tmp}",
      'ProcessInfo.processInfo.environment["CLAUDE_CODE_TMPDIR"]', 'os.environ.get("CLAUDE_CODE_TMPDIR")'
    ]) assert.ok(reads(line), line);
    for (const line of [
      "    CLAUDE_CODE_TMPDIR: tmp,", "    ...reelKitEnv({ home, node, base }), ...named, SHELL: \"/bin/zsh\", TMPDIR: tmp, CLAUDE_CODE_TMPDIR: claudeTmp ?? tmp,",
      "// A short, private folder for Claude Code's own temp files (CLAUDE_CODE_TMPDIR), for the Reel Kit worker", "    (CLAUDE_CODE_TMPDIR, or /tmp, by its real path), `uid` this Mac user's id",
      "/** The most bytes Claude Code lets its own temp folder have, `<CLAUDE_CODE_TMPDIR>/claude-<uid>`"
    ]) assert.ok(!reads(line), line);
  });

  it("reads it nowhere else in tool/: every other file asks claude-tmp.js for one of its two meanings by name", () => {
    const files = scripts();
    assert.ok(["claude-tmp.js", "settings.js", "studio.js", "chat-lock.js", "reel-kit-worker.js", join("studio", "guard.mjs"), join("studio", "guard.sh")].every((name) => files.includes(name)), files.join("\n"));
    const found = [];
    for (const file of files) {
      readFileSync(join(TOOL, file), "utf8").split("\n").forEach((line, i) => {
        if (reads(line)) found.push(`${file}:${i + 1}`);
      });
    }
    // One read in all: sessionTmpOf's, which macTmpOf reads a run's own folder through.
    assert.deepEqual(found.map((at) => at.split(":")[0]), ["claude-tmp.js"], found.join("\n"));
  });
});

// The one finder of Claude Code, and what is asked of the program before her chat starts it (claude-at.js, L5): its signature, its
// version and its sign-in; and the short private temp folder (claude-tmp.js). Every home here is made up, and no program of this Mac
// is run but a two-line shell stand-in written for the test.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { CHAT_CLAUDE, SIGNED_BY, claudeIn, programOf, runShort, signInOf, versionAtLeast } from "../claude-at.js";
import { CLAUDE_TMP_MOST, claudeTmpOf, freshClaudeTmp } from "../claude-tmp.js";
import { findPrograms } from "../unedited.js";
import { installerEnv } from "../setup/install.js";

/** The PATH her chat's claude is given (chat-lock.js CHAT_PATH, pinned there to these words). */
const CHAT_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";

const world = () => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-claude-at-")));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
};
/** A file that may be run, holding `text`. */
const exe = (file, text = "#!/bin/sh\nexit 0\n") => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  chmodSync(file, 0o755);
  return file;
};

describe("the one finder of Claude Code", () => {
  const at = (dirs, given) => claudeIn({ home: "/h", first: ["/n"], path: ["/usr/bin", "/bin"], brew: true, exists: (f) => dirs.includes(dirname(f)), ...given });
  const order = ["/n", "/usr/bin", "/bin", "/opt/homebrew/bin", "/usr/local/bin", "/h/.local/bin"];

  it("looks in node's folder, the PATH it is given, Homebrew's folders and the home's .local/bin, in that order", () => {
    order.forEach((dir, i) => assert.equal(at(order.slice(i)), `${dir}/claude`));
    assert.equal(at([]), null);
  });

  it("never looks in this Mac's Homebrew for a made-up home, though a test's HOME says otherwise", () => {
    assert.equal(at(["/opt/homebrew/bin"], { brew: undefined }), null);
    assert.equal(at(["/usr/local/bin"], { brew: undefined }), null);
  });

  it("takes only a regular file that may be run, when no look is given", () => {
    const w = world();
    try {
      const plain = join(w.dir, "a", "claude");
      mkdirSync(dirname(plain), { recursive: true });
      writeFileSync(plain, "x");
      chmodSync(plain, 0o644);
      mkdirSync(join(w.dir, "b", "claude"), { recursive: true });
      const good = exe(join(w.dir, "c", "claude"));
      assert.equal(claudeIn({ home: join(w.dir, "h"), first: [dirname(plain), join(w.dir, "b"), dirname(good)], brew: false }), good);
    } finally {
      w.done();
    }
  });

  it("finds for the host the program the training gate finds inside the chat", () => {
    for (const where of ["/n", "/opt/homebrew/bin", "/usr/local/bin", "/h/.local/bin"]) {
      const exists = (f) => f === `${where}/claude`;
      assert.equal(findPrograms({ bin: "/n", env: { HOME: "/h", PATH: CHAT_PATH }, exists, xcodeTools: () => false }).claude, claudeIn({ home: "/h", first: ["/n"], path: CHAT_PATH.split(":"), brew: true, exists }));
    }
  });
});

describe("a short program run", () => {
  it("gives the code and what was printed, and drops what was said on stderr", async () => {
    const w = world();
    try {
      const file = exe(join(w.dir, "p"), "#!/bin/sh\necho out\necho err >&2\nexit 3\n");
      assert.deepEqual(await runShort(file, [], { env: {}, cwd: w.dir, limit: 10000 }), { code: 3, stdout: "out\n", outOfTime: false });
    } finally {
      w.done();
    }
  });

  it("kills one that is out of time, and never rejects for one that can't be started", async () => {
    const w = world();
    try {
      const slow = exe(join(w.dir, "slow"), "#!/bin/sh\nexec /bin/sleep 30\n");
      const started = Date.now();
      const out = await runShort(slow, [], { env: {}, cwd: w.dir, limit: 200 });
      assert.ok(Date.now() - started < 10000);
      assert.deepEqual(out, { code: null, stdout: "", outOfTime: true });
      assert.deepEqual(await runShort(join(w.dir, "nothing"), [], { env: {}, cwd: w.dir, limit: 200 }), { code: null, stdout: "", outOfTime: false });
      assert.deepEqual(await runShort(slow, [], { env: {}, cwd: join(w.dir, "nowhere"), limit: 200 }), { code: null, stdout: "", outOfTime: false });
    } finally {
      w.done();
    }
  });
});

describe("the program, before it is started", () => {
  const made = () => {
    const w = world();
    const file = exe(join(w.dir, "versions", "2.1.354"));
    const link = join(w.dir, "claude");
    symlinkSync(file, link);
    return { ...w, file, link };
  };
  /** A stand-in for runShort: what each program is said to answer, and the calls made. */
  const asked = (answers) => {
    const calls = [];
    const run = async (command, args, options) => {
      calls.push({ command, args, options });
      const answer = answers[args.includes("--version") ? "version" : "sign"] || {};
      return { code: 0, stdout: "", outOfTime: false, ...answer };
    };
    return { calls, run };
  };

  it("is 2.1.354 or later, and signed by Anthropic", () => {
    assert.equal(CHAT_CLAUDE, "2.1.354");
    assert.equal(SIGNED_BY, 'anchor apple generic and certificate leaf[subject.OU] = "Q6L2SF6YDW"');
  });

  it("asks codesign with exactly check 1's arguments and the real path, and gives the version and a key", async () => {
    const m = made();
    try {
      const { calls, run } = asked({ version: { stdout: "2.1.354 (Claude Code)\n" } });
      const got = await programOf({ file: m.link, env: { PATH: "/usr/bin" }, run });
      assert.deepEqual(calls[0].command, "/usr/bin/codesign");
      assert.deepEqual(calls[0].args, ["--verify", "--strict", `-R=${SIGNED_BY}`, m.file]);
      assert.deepEqual(calls[1].command, m.link);
      assert.deepEqual(calls[1].args, ["--version"]);
      assert.deepEqual(calls[1].options.env, { PATH: "/usr/bin" });
      const st = statSync(m.file);
      assert.deepEqual(got, { version: "2.1.354", key: `${m.file}:${st.ino}:${st.size}:${st.mtimeMs}` });
    } finally {
      m.done();
    }
  });

  it("is unsigned when codesign says anything but 0, and its version is then never asked", async () => {
    const m = made();
    try {
      for (const sign of [{ code: 1 }, { code: 3 }, { code: null, outOfTime: true }]) {
        const { calls, run } = asked({ sign, version: { stdout: "2.1.354" } });
        assert.deepEqual(await programOf({ file: m.link, env: {}, run }), { code: "unsigned" });
        assert.equal(calls.length, 1);
      }
      assert.deepEqual(await programOf({ file: join(m.dir, "gone"), env: {}, run: asked({}).run }), { code: "unsigned" });
    } finally {
      m.done();
    }
  });

  it("is old below the floor, and when its version can't be read", async () => {
    const m = made();
    try {
      for (const version of [{ stdout: "2.1.353 (Claude Code)" }, { stdout: "no version" }, { code: 1, stdout: "2.1.999" }, { code: null, outOfTime: true }]) {
        assert.deepEqual(await programOf({ file: m.link, env: {}, run: asked({ version }).run }), { code: "old" });
      }
      for (const newer of ["2.1.355", "2.2.0", "3.0.1"]) assert.equal((await programOf({ file: m.link, env: {}, run: asked({ version: { stdout: newer } }).run })).version, newer);
    } finally {
      m.done();
    }
  });

  it("compares versions by their three numbers", () => {
    assert.equal(versionAtLeast("2.1.354", "2.1.354"), true);
    assert.equal(versionAtLeast("2.1.999", "2.2.0"), false);
    assert.equal(versionAtLeast(null, "2.1.354"), false);
  });
});

describe("the sign-in", () => {
  const said = (stdout, code = 0) => async () => ({ code, stdout, outOfTime: false });
  const status = (more) => JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "ZZCLIENTZZ@example.com", orgName: "ZZCLIENTZZ", ...more });
  const given = { claude: "/h/claude", env: { HOME: "/h" }, cwd: "/h" };

  it("is asked with no setting source, in the chat's own environment", async () => {
    const calls = [];
    const run = async (command, args, options) => {
      calls.push({ command, args, options });
      return { code: 0, stdout: status(), outOfTime: false };
    };
    await signInOf({ ...given, run });
    assert.deepEqual(calls[0].command, "/h/claude");
    assert.deepEqual(calls[0].args, ["--setting-sources", "", "auth", "status", "--json"]);
    assert.deepEqual(calls[0].options.env, { HOME: "/h" });
    assert.equal(calls[0].options.cwd, "/h");
  });

  it("passes only for a claude.ai sign-in, and keeps nothing else of what is said", async () => {
    assert.deepEqual(await signInOf({ ...given, run: said(status()) }), { ok: true, env: {} });
    assert.deepEqual(await signInOf({ ...given, run: said(status({ authMethod: "api_key" })) }), { ok: false, code: "sign-in" });
    assert.deepEqual(await signInOf({ ...given, run: said(status({ authMethod: undefined })) }), { ok: false, code: "sign-in" });
  });

  it("is signed out for anything that can't be read", async () => {
    for (const run of [said(status({ loggedIn: false })), said(status({ loggedIn: "yes" })), said("not JSON"), said("null"), said("", 1), said(status(), 1), async () => ({ code: null, stdout: "", outOfTime: true })]) {
      assert.deepEqual(await signInOf({ ...given, run }), { ok: false, code: "signed-out" });
    }
  });
});

describe("the short temp folder", () => {
  it("is made with the prefix it is asked for, this user's alone", () => {
    const w = world();
    try {
      const made = freshClaudeTmp({ tmp: w.dir, uid: process.getuid() }, Infinity, "c");
      assert.match(basename(made), /^c.{6}$/);
      assert.equal(dirname(made), join(w.dir, `claude-${process.getuid()}`));
      assert.equal(lstatSync(made).mode & 0o777, 0o700);
      assert.match(basename(freshClaudeTmp({ tmp: w.dir, uid: process.getuid() }, Infinity)), /^r.{6}$/);
      assert.equal(CLAUDE_TMP_MOST, 44);
      assert.ok(Buffer.byteLength(claudeTmpOf({ tmp: "/private/tmp", uid: 501 })) <= CLAUDE_TMP_MOST);
    } finally {
      w.done();
    }
  });
});

describe("the installer's environment", () => {
  it("names the claude Studio found, and nothing when it found none", () => {
    assert.equal(installerEnv("/h", {}, "/t/claude").BRIMM_CLAUDE, "/t/claude");
    assert.equal(Object.hasOwn(installerEnv("/h", {}), "BRIMM_CLAUDE"), false);
    assert.equal(Object.hasOwn(installerEnv("/h", {}, null), "BRIMM_CLAUDE"), false);
    assert.equal(Object.hasOwn(installerEnv("/h", { BRIMM_CLAUDE: "/planted" }), "BRIMM_CLAUDE"), false);
  });
});

// Jason's Dropbox word (dropbox-word.js): one file in BRIMM Video's .studio-checks that every Mac reads, given only by him (plan
// 2026-12-18-library-window-l3, Task 6). Each world is a made-up home and a made-up Dropbox in a folder of its own; nothing here
// touches the real Dropbox, the real settings or launchctl, and the write paths run in-process with stand-ins for the process table
// (no claude above) and for the kick, since a claude is above the suite whenever Claude runs it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { textWriter } from "../dropbox.js";
import { AGENT_LABEL, KICK_TIMEOUT_MS } from "../busy.js";
import { localStamp } from "../episode.js";
import { runsFolder, writeSettings } from "../settings.js";
import {
  WORD_AT, WORD_DAYS, WORD_SOON_DAYS, WORD_WORDS, bringWordDown, kickAgent, kickFor, readWordSync, wordCurrent, wordFile, wordMain, wordState, wordWhole
} from "../dropbox-word.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-18T10:00:00-05:00");
const WORDS = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const SETTINGS_TEXT = readFileSync(new URL("../settings.js", import.meta.url), "utf8");

/** `ps`'s table with no claude above this process (500), and with one (400 above it). */
const NO_CLAUDE = () => "  500     1 Fri Dec 18 09:00:00 2026 /bin/zsh -l\n";
const CLAUDE_ABOVE = () => "  500   400 Fri Dec 18 09:00:00 2026 node tool/dropbox-word.js give\n  400     1 Fri Dec 18 08:00:00 2026 /Users/someone/.local/bin/claude\n";

/** A made-up home whose settings name a made-up BRIMM Video folder, both in a folder of their own. */
function world() {
  const dir = mkdtempSync(join(tmpdir(), "brimm-word-"));
  const root = join(dir, "BRIMM Video");
  const home = join(dir, "home");
  mkdirSync(root, { recursive: true });
  writeSettings(home, { machine: "Mac Studio", root, checkout: "/checkout" });
  return { dir, root, home, checks: join(root, ".studio-checks"), done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** The word as `give` writes it, at `at` (a time in ms). */
const givenAt = (at) => ({ version: 1, given: true, aiOff: true, onlySallieAndJason: true, at: localStamp(new Date(at)) });
/** Put `word` in the world's .studio-checks under `name`, as Dropbox would bring it down. */
function put(t, word, name = "dropbox-word.json") {
  mkdirSync(t.checks, { recursive: true });
  writeFileSync(join(t.checks, name), typeof word === "string" ? word : JSON.stringify(word));
}
/** A day as the lines show it. */
const dayOf = (ms) => localStamp(new Date(ms)).slice(0, 10);
const fill = (line, marks) => Object.entries(marks).reduce((text, [mark, value]) => text.replace(`<${mark}>`, value), line);

/** wordMain run in-process in world `t`, with no claude above and the clock at NOW unless `extra` says otherwise. */
async function run(t, argv, extra = {}) {
  const said = [];
  const kicks = [];
  const reads = [];
  const code = await wordMain(argv, {
    home: t.home, env: {}, ps: NO_CLAUDE, pid: 500, now: () => NOW,
    say: (line) => said.push(line), kick: () => kicks.push("kick"),
    readThrough: async (path, opts) => reads.push([path, opts]),
    ...extra
  });
  return { code, said, kicks, reads };
}

describe("wordState: what the word is on this Mac", () => {
  const cases = [
    { name: "no file", put: null, state: "none", until: null },
    { name: "given today", put: givenAt(NOW), state: "ok", until: NOW + 90 * DAY },
    { name: "given 89 days ago", put: givenAt(NOW - 89 * DAY), state: "ok", until: NOW + DAY },
    { name: "given 90 days ago", put: givenAt(NOW - 90 * DAY), state: "lapsed", until: NOW },
    { name: "given with a time tomorrow", put: givenAt(NOW + DAY), state: "future", until: null },
    { name: "taken back", put: { version: 1, given: false, at: localStamp(new Date(NOW)) }, state: "none", until: null },
    { name: "given with no onlySallieAndJason", put: (() => { const w = givenAt(NOW); delete w.onlySallieAndJason; return w; })(), state: "none", until: null },
    { name: "given with aiOff not true", put: { ...givenAt(NOW), aiOff: "yes" }, state: "none", until: null },
    { name: "given with a time with no offset", put: { ...givenAt(NOW), at: "2026-12-18T10:00:00" }, state: "none", until: null },
    { name: "a file that is not JSON", put: "{ not json", state: "unread", until: null }
  ];
  for (const c of cases) {
    it(c.name, () => {
      const t = world();
      try {
        if (c.put !== null) put(t, c.put);
        const read = readWordSync(t.root);
        assert.deepEqual(wordState(read, NOW), { state: c.state, until: c.until });
        assert.equal(wordCurrent(read, NOW), c.state === "ok");
      } finally {
        t.done();
      }
    });
  }

  it("a file Dropbox has not brought down is unread, and never read", () => {
    const t = world();
    try {
      // A whole word in the file: were it read, it would be ok.
      put(t, givenAt(NOW));
      const looked = [];
      const read = readWordSync(t.root, { whole: (path) => (looked.push(path), false) });
      assert.deepEqual(read, { fault: "unread" });
      assert.deepEqual(looked, [wordFile(t.root)]);
      assert.deepEqual(wordState(read, NOW), { state: "unread", until: null });
      assert.equal(wordCurrent(read, NOW), false);
    } finally {
      t.done();
    }
  });

  it("a conflicted copy beside it is conflicted, whatever the word says", () => {
    const t = world();
    try {
      put(t, givenAt(NOW));
      put(t, givenAt(NOW), "dropbox-word (Jason's conflicted copy 2026-12-18).json");
      const read = readWordSync(t.root);
      assert.deepEqual(read, { fault: "conflicted" });
      assert.deepEqual(wordState(read, NOW), { state: "conflicted", until: null });
      assert.equal(wordCurrent(read, NOW), false);
    } finally {
      t.done();
    }
  });

  it("no BRIMM Video folder at all is none", () => {
    const t = world();
    try {
      rmSync(t.root, { recursive: true });
      assert.deepEqual(readWordSync(t.root), { fault: "none" });
    } finally {
      t.done();
    }
  });

  it("keeps the numbers and the file's place", () => {
    assert.equal(WORD_DAYS, 90);
    assert.equal(WORD_SOON_DAYS, 14);
    assert.equal(wordFile("/x/BRIMM Video"), "/x/BRIMM Video/.studio-checks/dropbox-word.json");
  });

  it("wordWhole takes the given shape alone", () => {
    assert.equal(wordWhole(givenAt(NOW)), true);
    assert.equal(wordWhole({ version: 1, given: false, at: localStamp(new Date(NOW)) }), false);
    assert.equal(wordWhole({ ...givenAt(NOW), version: 2 }), false);
    assert.equal(wordWhole({ ...givenAt(NOW), given: "true" }), false);
    assert.equal(wordWhole({ ...givenAt(NOW), at: "2026-13-45T99:00:00-05:00" }), false);
    assert.equal(wordWhole(null), false);
    assert.equal(wordWhole([]), false);
    assert.equal(wordWhole({ ...givenAt(NOW), extra: 1 }), false, "a key outside the given shape is refused");
  });
});

describe("bringWordDown", () => {
  it("brings a placeholder down once, and reads it after", async () => {
    const t = world();
    try {
      put(t, givenAt(NOW));
      let here = false;
      const reads = [];
      const whole = () => here;
      const readThrough = async (path, opts) => {
        reads.push([path, opts]);
        here = true;
      };
      assert.deepEqual(readWordSync(t.root, { whole }), { fault: "unread" });
      await bringWordDown(t.root, { readThrough, whole });
      assert.deepEqual(reads, [[wordFile(t.root), { quietMs: 20000 }]]);
      assert.deepEqual(wordState(readWordSync(t.root, { whole }), NOW), { state: "ok", until: NOW + 90 * DAY });
      // Whole now: it is not read through again.
      await bringWordDown(t.root, { readThrough, whole });
      assert.equal(reads.length, 1);
    } finally {
      t.done();
    }
  });

  it("passes over a read that fails, and the word then reads as unread", async () => {
    const t = world();
    try {
      put(t, givenAt(NOW));
      const whole = () => false;
      await bringWordDown(t.root, { readThrough: async () => { throw new Error("Dropbox sent nothing of it"); }, whole });
      assert.deepEqual(readWordSync(t.root, { whole }), { fault: "unread" });
    } finally {
      t.done();
    }
  });

  it("reads nothing through when there is no file", async () => {
    const t = world();
    try {
      const reads = [];
      await bringWordDown(t.root, { readThrough: async (path) => reads.push(path), whole: () => false });
      assert.deepEqual(reads, []);
    } finally {
      t.done();
    }
  });
});

describe("the words", () => {
  it("uses only words in the approval list", () => {
    const { wordWaiting, rootGone, ...jasons } = WORDS.dropbox;
    assert.deepEqual(Object.keys(WORD_WORDS).sort(), Object.keys(jasons).sort());
    for (const [key, line] of Object.entries(WORD_WORDS)) assert.equal(line, WORDS.dropbox[key], key);
  });

  it("checks at as settings.js checks a teachings time", () => {
    const literal = /typeof t\.at === "string" && \/(.+?)\/\.test\(t\.at\)/.exec(SETTINGS_TEXT);
    assert.ok(literal, "settings.js's teachingsWhole checks t.at by a pattern");
    assert.equal(WORD_AT.source, literal[1]);
  });

  it("kicks the import's own agent, never with -k, and as busy.js does", () => {
    const ran = [];
    kickAgent({ spawn: (program, args, opts) => ran.push([program, args, opts]), uid: 501 });
    assert.deepEqual(ran, [["/bin/launchctl", ["kickstart", `gui/501/${AGENT_LABEL}`], { stdio: "ignore", timeout: KICK_TIMEOUT_MS }]]);
  });

  it("passes no kick when BRIMM_VIDEO_HOME is set, and kickAgent otherwise", () => {
    const kicks = [];
    const spy = () => kicks.push("kick");
    assert.equal(kickFor({ BRIMM_VIDEO_HOME: "/x" }, spy), undefined);
    assert.deepEqual(kicks, []);
    const kick = kickFor({}, spy);
    assert.equal(typeof kick, "function");
    kick();
    assert.deepEqual(kicks, ["kick"]);
  });
});

describe("wordMain", () => {
  it("give without both flags says how, and writes nothing", async () => {
    const t = world();
    try {
      for (const argv of [["give"], ["give", "--ai-off"], ["give", "--only-sallie-and-jason"], ["give", "--ai-off", "--only-sallie-and-jason", "--more"], ["what"], []]) {
        const ran = await run(t, argv);
        assert.deepEqual([ran.code, ran.said, ran.kicks], [2, [WORD_WORDS.help], []], argv.join(" "));
      }
      assert.equal(existsSync(t.checks), false);
    } finally {
      t.done();
    }
  });

  it("give writes the word, says so, and kicks the import once", async () => {
    const t = world();
    try {
      const ran = await run(t, ["give", "--ai-off", "--only-sallie-and-jason"]);
      assert.equal(ran.code, 0);
      assert.deepEqual(JSON.parse(readFileSync(wordFile(t.root), "utf8")), givenAt(NOW));
      assert.deepEqual(ran.said, [fill(WORD_WORDS.given, { date: dayOf(NOW + 90 * DAY) }), WORD_WORDS.givenAfter]);
      assert.deepEqual(ran.kicks, ["kick"]);
      // The run's own work folder goes with it.
      assert.deepEqual(readdirSync(runsFolder(t.home)).filter((name) => name.startsWith("word-")), []);
    } finally {
      t.done();
    }
  });

  it("the flags may come in either order", async () => {
    const t = world();
    try {
      const ran = await run(t, ["give", "--only-sallie-and-jason", "--ai-off"]);
      assert.equal(ran.code, 0);
      assert.equal(wordWhole(JSON.parse(readFileSync(wordFile(t.root), "utf8"))), true);
    } finally {
      t.done();
    }
  });

  it("give again puts a new file in place of the old by replace, and leaves one", async () => {
    const t = world();
    try {
      const asked = [];
      const writer = (opts) => {
        const write = textWriter(opts);
        return (to, text, how) => {
          asked.push(how);
          return write(to, text, how);
        };
      };
      await run(t, ["give", "--ai-off", "--only-sallie-and-jason"], { writer });
      const again = await run(t, ["give", "--ai-off", "--only-sallie-and-jason"], { writer, now: () => NOW + DAY });
      assert.equal(again.code, 0);
      assert.deepEqual(asked, [{ replace: false }, { replace: true }]);
      assert.deepEqual(readdirSync(t.checks), ["dropbox-word.json"]);
      assert.deepEqual(JSON.parse(readFileSync(wordFile(t.root), "utf8")), givenAt(NOW + DAY));
    } finally {
      t.done();
    }
  });

  it("refuses under Claude by CLAUDECODE, and writes nothing", async () => {
    const t = world();
    try {
      for (const argv of [["give", "--ai-off", "--only-sallie-and-jason"], ["take-back"]]) {
        const ran = await run(t, argv, { env: { CLAUDECODE: "1" } });
        assert.deepEqual([ran.code, ran.said, ran.kicks], [2, [WORD_WORDS.notClaude], []]);
      }
      assert.equal(existsSync(t.checks), false);
    } finally {
      t.done();
    }
  });

  it("refuses with a claude above it, and writes nothing", async () => {
    const t = world();
    try {
      for (const argv of [["give", "--ai-off", "--only-sallie-and-jason"], ["take-back"]]) {
        const ran = await run(t, argv, { ps: CLAUDE_ABOVE });
        assert.deepEqual([ran.code, ran.said, ran.kicks], [2, [WORD_WORDS.notClaude], []]);
      }
      assert.equal(existsSync(t.checks), false);
    } finally {
      t.done();
    }
  });

  it("refuses when BRIMM Video's folder is gone, and makes none", async () => {
    const t = world();
    try {
      rmSync(t.root, { recursive: true });
      for (const argv of [["give", "--ai-off", "--only-sallie-and-jason"], ["take-back"]]) {
        const ran = await run(t, argv);
        assert.deepEqual([ran.code, ran.said, ran.kicks], [1, [WORD_WORDS.noRoot], []]);
      }
      assert.equal(existsSync(t.root), false);
    } finally {
      t.done();
    }
  });

  it("refuses when this Mac's settings can't be read", async () => {
    const t = world();
    try {
      const ran = await run({ ...t, home: join(t.dir, "no home") }, ["give", "--ai-off", "--only-sallie-and-jason"]);
      assert.deepEqual([ran.code, ran.said, ran.kicks], [1, [WORD_WORDS.noRoot], []]);
      assert.equal(existsSync(t.checks), false);
    } finally {
      t.done();
    }
  });

  it("a write that throws says so with its code, and ends 1", async () => {
    const t = world();
    try {
      const writer = () => () => {
        const e = new Error(`could not be put into ${t.root}`);
        e.code = "EACCES";
        throw e;
      };
      const ran = await run(t, ["give", "--ai-off", "--only-sallie-and-jason"], { writer });
      assert.deepEqual([ran.code, ran.said, ran.kicks], [1, [fill(WORD_WORDS.notWritten, { code: "EACCES" })], []]);
      assert.equal(existsSync(wordFile(t.root)), false);
    } finally {
      t.done();
    }
  });

  it("give that can't read its word back as current says why, kicks nothing, and ends 1", async () => {
    const t = world();
    try {
      // A conflicted copy beside the word, as Dropbox leaves one when two Macs wrote it before syncing.
      put(t, givenAt(NOW - DAY), "dropbox-word (Jason's conflicted copy 2026-12-08).json");
      const ran = await run(t, ["give", "--ai-off", "--only-sallie-and-jason"]);
      assert.equal(WORD_WORDS.conflicted, "Written, but a conflicted copy in BRIMM Video/.studio-checks keeps it from counting. Remove that copy and give it again.");
      assert.deepEqual([ran.code, ran.said, ran.kicks], [1, [WORD_WORDS.conflicted], []]);
      // The word was written; it is the conflicted copy that keeps it from being read.
      assert.deepEqual(JSON.parse(readFileSync(wordFile(t.root), "utf8")), givenAt(NOW));
      // And a word that is not whole on this Mac once written.
      const u = world();
      try {
        const again = await run(u, ["give", "--ai-off", "--only-sallie-and-jason"], { whole: () => false });
        assert.deepEqual([again.code, again.said, again.kicks], [1, [WORD_WORDS.unread], []]);
      } finally {
        u.done();
      }
    } finally {
      t.done();
    }
  });

  it("a kick that fails is passed over", async () => {
    const t = world();
    try {
      const ran = await run(t, ["give", "--ai-off", "--only-sallie-and-jason"], { kick: () => { throw new Error("launchctl is not there"); } });
      assert.equal(ran.code, 0);
      assert.equal(ran.said.length, 2);
    } finally {
      t.done();
    }
  });

  it("a work folder that can't be taken away is passed over: the word is written, and said", async () => {
    const t = world();
    let stuck;
    try {
      // The real writer, then a folder in the work folder that can't be emptied, so that taking the work folder away throws.
      const writer = (opts) => {
        const write = textWriter(opts);
        return (to, text, how) => {
          const done = write(to, text, how);
          stuck = join(opts.work, "stuck");
          mkdirSync(stuck, { recursive: true });
          writeFileSync(join(stuck, "left"), "");
          chmodSync(stuck, 0o555);
          return done;
        };
      };
      const ran = await run(t, ["give", "--ai-off", "--only-sallie-and-jason"], { writer });
      assert.deepEqual([ran.code, ran.said, ran.kicks], [
        0, [fill(WORD_WORDS.given, { date: dayOf(NOW + 90 * DAY) }), WORD_WORDS.givenAfter], ["kick"]
      ]);
      assert.equal(wordWhole(JSON.parse(readFileSync(wordFile(t.root), "utf8"))), true);
    } finally {
      if (stuck && existsSync(stuck)) chmodSync(stuck, 0o755);
      t.done();
    }
  });

  it("show after give says current, until its day", async () => {
    const t = world();
    try {
      await run(t, ["give", "--ai-off", "--only-sallie-and-jason"]);
      const ran = await run(t, ["show"]);
      assert.deepEqual([ran.code, ran.said, ran.kicks], [0, [fill(WORD_WORDS.current, { date: dayOf(NOW + 90 * DAY) })], []]);
    } finally {
      t.done();
    }
  });

  it("take-back writes the taken-back word, and show then says none", async () => {
    const t = world();
    try {
      await run(t, ["give", "--ai-off", "--only-sallie-and-jason"]);
      const back = await run(t, ["take-back"]);
      assert.deepEqual([back.code, back.said, back.kicks], [0, [WORD_WORDS.takenBack], []]);
      assert.deepEqual(JSON.parse(readFileSync(wordFile(t.root), "utf8")), { version: 1, given: false, at: localStamp(new Date(NOW)) });
      assert.deepEqual(readdirSync(t.checks), ["dropbox-word.json"]);
      const shown = await run(t, ["show"]);
      assert.deepEqual([shown.code, shown.said], [0, [WORD_WORDS.none]]);
    } finally {
      t.done();
    }
  });

  it("show says lapsed, none or unread, by the word's state, and is never refused", async () => {
    const t = world();
    try {
      const said = async (extra = {}) => (await run(t, ["show"], { env: { CLAUDECODE: "1" }, ps: CLAUDE_ABOVE, ...extra })).said;
      assert.deepEqual(await said(), [WORD_WORDS.none]);
      put(t, givenAt(NOW - 100 * DAY));
      assert.deepEqual(await said(), [fill(WORD_WORDS.lapsed, { date: dayOf(NOW - 10 * DAY) })]);
      // A time in the future, and a conflicted copy, each count as not given on this Mac (the plan's ruling F10).
      put(t, givenAt(NOW + DAY));
      assert.deepEqual(await said(), [WORD_WORDS.unread]);
      put(t, givenAt(NOW));
      put(t, givenAt(NOW), "dropbox-word (conflicted copy).json");
      assert.deepEqual(await said(), [WORD_WORDS.unread]);
    } finally {
      t.done();
    }
  });

  it("show brings a placeholder down first", async () => {
    const t = world();
    try {
      put(t, givenAt(NOW));
      let here = false;
      const ran = await run(t, ["show"], { whole: () => here, readThrough: async () => { here = true; } });
      assert.deepEqual(ran.said, [fill(WORD_WORDS.current, { date: dayOf(NOW + 90 * DAY) })]);
    } finally {
      t.done();
    }
  });

  it("show says unread when BRIMM Video's folder is gone", async () => {
    const t = world();
    try {
      rmSync(t.root, { recursive: true });
      const ran = await run(t, ["show"]);
      assert.deepEqual([ran.code, ran.said], [0, [WORD_WORDS.unread]]);
      assert.equal(existsSync(t.root), false);
    } finally {
      t.done();
    }
  });
});

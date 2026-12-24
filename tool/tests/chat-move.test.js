// The move of her chat from the Claude app into BRIMM Video Studio (L5, part 3): the two weeks after the app chat's first good reply, what
// the old chat says and refuses, and the skill her folder has meanwhile. Everything is in made-up homes under the temp folder.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CHAT_SHIPPED, MOVE_MS, MOVE_WORDS, isOldChat, moveFile, noteChatFailed, noteFailedReply, noteGoodChat, oldChat } from "../chat-move.js";
import { editMain } from "../edit.js";
import { folderCheck } from "../health.js";
import { dropFolderOf, readSettings, settingsMain, writeSettings } from "../settings.js";
import { writeSetUp } from "../set-up.js";
import { CHAT_MARK, folderNode, studioFiles, studioFolder, writeHerSkill, writeStudio } from "../studio.js";
import { listAll, setup } from "./episodes.js";
import { herWords } from "./skill-rows.js";

const DAY = 86400000;
const T0 = Date.parse("2026-12-28T15:00:00.000Z");
const NODE = "/opt/homebrew/bin/node";
const INSTALLED = { mode: "installed", version: "1.8.0", build: 180, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "help@example.invalid", broken: false };
const SKILL = join(".claude", "skills", "brimm-edit", "SKILL.md");

const madeHome = () => mkdtempSync(join(tmpdir(), "brimm-move-"));
const skillIn = (home) => readFileSync(join(studioFolder(home), SKILL), "utf8");
/** An installed Mac whose app shows her chat. */
const ON = { installed: true, keep: false, shipped: true };
const shortSkill = () => readFileSync(new URL("../studio/SKILL-moved.md", import.meta.url), "utf8");

describe("the two weeks after the app chat's first good reply", () => {
  const withHome = (run) => () => {
    const home = madeHome();
    const at = (days) => oldChat(home, { ...ON, now: T0 + days * DAY });
    try {
      run(home, at);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  };

  it("counts fourteen days from the first good chat, once", withHome((home, at) => {
    assert.equal(MOVE_MS, 14 * DAY);
    assert.deepEqual(at(0), { over: false, line: MOVE_WORDS.soon });
    noteGoodChat(home, T0);
    noteGoodChat(home, T0 + 5 * DAY);
    assert.deepEqual(at(13), { over: false, line: MOVE_WORDS.until.replace("<day>", "11 January") });
    assert.equal(oldChat(home, { ...ON, now: T0 + MOVE_MS - 1 }).over, false);
    assert.deepEqual(at(14), { over: true, line: "" });
  }));

  it("stays open where it must", withHome((home, at) => {
    noteGoodChat(home, T0);
    assert.deepEqual(oldChat(home, { ...ON, installed: false, now: T0 + 99 * DAY }), { over: false, line: "" });
    assert.deepEqual(oldChat(home, { ...ON, keep: true, now: T0 + 99 * DAY }), { over: false, line: "" });
    assert.deepEqual(at(-3), { over: false, line: MOVE_WORDS.soon }); // the clock was set back
    noteChatFailed(home, T0 + 20 * DAY);
    assert.deepEqual(at(20), { over: false, line: "" });
    noteGoodChat(home, T0 + 21 * DAY);
    assert.equal(at(21).over, true);
  }));

  it("writes the two dates and nothing else, for this Mac user alone, and a second note writes nothing", withHome((home) => {
    noteGoodChat(home, T0);
    assert.deepEqual(JSON.parse(readFileSync(moveFile(home), "utf8")), { version: 1, began: new Date(T0).toISOString(), failed: null });
    assert.equal(statSync(moveFile(home)).mode & 0o777, 0o600);
    assert.equal(moveFile(home), join(home, "Library", "Application Support", "BRIMM Video", "chat-move.json"));
    const first = [readFileSync(moveFile(home), "utf8"), statSync(moveFile(home)).ino];
    noteGoodChat(home, T0 + DAY);
    assert.deepEqual([readFileSync(moveFile(home), "utf8"), statSync(moveFile(home)).ino], first);
    noteChatFailed(home, T0 + 2 * DAY);
    const failed = readFileSync(moveFile(home), "utf8");
    assert.equal(JSON.parse(failed).failed, new Date(T0 + 2 * DAY).toISOString());
    noteChatFailed(home, T0 + 3 * DAY);
    assert.equal(readFileSync(moveFile(home), "utf8"), failed);
  }));

  it("keeps a failure that comes before the first good reply, and says nothing of Studio's chat while it stands", withHome((home, at) => {
    noteChatFailed(home, T0);
    assert.deepEqual(JSON.parse(readFileSync(moveFile(home), "utf8")), { version: 1, began: null, failed: new Date(T0).toISOString() });
    assert.deepEqual(at(0), { over: false, line: "" });
    assert.deepEqual(at(99), { over: false, line: "" });
    noteGoodChat(home, T0 + 3 * DAY);
    assert.deepEqual(JSON.parse(readFileSync(moveFile(home), "utf8")), { version: 1, began: new Date(T0 + 3 * DAY).toISOString(), failed: null });
    assert.match(at(3).line, /This chat works until/);
    assert.equal(at(16).over, false);
    assert.equal(at(17).over, true);
  }));

  it("counts a reply that could not be finished only when the one before it ended so too", withHome((home, at) => {
    assert.equal(noteFailedReply(home), false, "the first");
    assert.deepEqual(at(0), { over: false, line: MOVE_WORDS.soon }, "one alone changes nothing she is told");
    assert.equal(noteFailedReply(home), true, "the second in a row");
    assert.equal(noteFailedReply(home), true, "and the third");
    noteGoodChat(home, T0);
    assert.deepEqual(JSON.parse(readFileSync(moveFile(home), "utf8")), { version: 1, began: new Date(T0).toISOString(), failed: null });
    assert.equal(noteFailedReply(home), false, "a good reply between");
    noteChatFailed(home, T0 + DAY);
    assert.equal(noteFailedReply(home), true, "a failure of another kind between is no good reply");
    assert.equal(at(99).over, false);
  }));

  it("never throws where nothing can be written", withHome((home, at) => {
    // A folder where the file goes: nothing can be written there.
    mkdirSync(moveFile(home), { recursive: true });
    noteGoodChat(home, T0);
    noteChatFailed(home, T0);
    assert.equal(noteFailedReply(home), false);
    assert.equal(noteFailedReply(home), false);
    assert.equal(at(99).over, false);
  }));

  for (const text of ["", "{", '{"version":2}', '{"version":1,"began":"soon","failed":null}', "[]", "x".repeat(2000)]) {
    it(`takes ${JSON.stringify(text.slice(0, 20))} as no date, and writes it afresh at the next good reply`, withHome((home, at) => {
      mkdirSync(dirname(moveFile(home)), { recursive: true });
      writeFileSync(moveFile(home), text);
      assert.deepEqual(at(99), { over: false, line: MOVE_WORDS.soon });
      noteGoodChat(home, T0);
      assert.equal(at(14).over, true);
    }));
  }

  it("takes a date in a file of more than 1 KB as no date", withHome((home, at) => {
    mkdirSync(dirname(moveFile(home)), { recursive: true });
    writeFileSync(moveFile(home), JSON.stringify({ version: 1, began: new Date(T0).toISOString(), failed: null }) + " ".repeat(1100));
    assert.equal(at(99).over, false);
  }));

  it("never reads or writes through a link", withHome((home, at) => {
    const target = join(home, "elsewhere.json");
    const held = `${JSON.stringify({ version: 1, began: new Date(T0).toISOString(), failed: null })}\n`;
    writeFileSync(target, held);
    mkdirSync(dirname(moveFile(home)), { recursive: true });
    symlinkSync(target, moveFile(home));
    assert.equal(at(99).over, false);
    noteGoodChat(home, T0 + DAY);
    assert.equal(readFileSync(target, "utf8"), held);
    assert.equal(lstatSync(moveFile(home)).isSymbolicLink(), false);
  }));
});

describe("the old chat (ruling M3)", () => {
  it("is Claude Code, in her folder itself, without the app chat's mark, by real paths", () => {
    const home = madeHome();
    const folder = studioFolder(home);
    const inClaude = { CLAUDECODE: "1" };
    assert.equal(isOldChat({ home, env: inClaude, cwd: folder }), false, "she has no folder");
    mkdirSync(join(folder, "Pictures"), { recursive: true });
    assert.equal(isOldChat({ home, env: inClaude, cwd: folder }), true);
    assert.equal(isOldChat({ home, env: inClaude, cwd: realpathSync.native(folder) }), true);
    symlinkSync(folder, join(home, "link"));
    assert.equal(isOldChat({ home, env: inClaude, cwd: join(home, "link") }), true);
    assert.equal(isOldChat({ home, env: { ...inClaude, [CHAT_MARK]: "1" }, cwd: folder }), false);
    assert.equal(isOldChat({ home, env: {}, cwd: folder }), false);
    assert.equal(isOldChat({ home, env: inClaude, cwd: home }), false);
    assert.equal(isOldChat({ home, env: inClaude, cwd: join(folder, "Pictures") }), false);
    assert.equal(isOldChat({ home, env: inClaude, cwd: join(home, "gone") }), false);
    rmSync(home, { recursive: true, force: true });
  });
});

/** The made-up Mac of the episode tests, installed, with her folder written and the first good reply `days` before the clock's time. */
function moved(days, { build = INSTALLED } = {}) {
  const t = setup();
  writeStudio(t.home, { checkout: "/checkout", node: NODE });
  // An installed Mac this build has set up, so that `behind` has no unfinished update to tell of.
  if (build.mode === "installed") writeSetUp(t.home, build);
  noteGoodChat(t.home, t.now() - days * DAY);
  const run = async (argv, { env = { CLAUDECODE: "1" }, cwd = studioFolder(t.home) } = {}) => {
    const said = [];
    const code = await editMain(argv, { ...t.ctx.deps, build, env, cwd, chatShipped: true, say: (line) => said.push(line) });
    return { code, said };
  };
  return { ...t, run };
}
/** Every file of the made-up Mac's home with its bytes. */
const held = (home) => Object.fromEntries(listAll(home).map((name) => [name, readFileSync(join(home, name)).toString("base64")]));
const CHAT_USED = join("Library", "Application Support", "BRIMM Video", "chat-used.json");

describe("the old chat once the two weeks are over", () => {
  const COMMANDS = [["episodes"], ["behind"], ["library"], ["update"], ["guide", "--json"], ["prompts"]];

  it("says one line to every command and changes nothing but the note of a chat", async () => {
    const t = moved(15);
    for (const argv of COMMANDS) {
      const before = held(t.home);
      const r = await t.run(argv);
      assert.equal(r.code, 1, argv.join(" "));
      if (argv.includes("--json")) assert.deepEqual(r.said.map((line) => JSON.parse(line).words), [[MOVE_WORDS.moved]], argv.join(" "));
      else assert.deepEqual(r.said, [MOVE_WORDS.moved], argv.join(" "));
      const after = held(t.home);
      assert.ok(after[CHAT_USED], "a refused command is still a chat using Studio");
      delete before[CHAT_USED];
      delete after[CHAT_USED];
      assert.deepEqual(after, before, argv.join(" "));
    }
    const help = await t.run(["--help"]);
    assert.equal(help.code, 0);
    assert.ok(!help.said.includes(MOVE_WORDS.moved));
    t.done();
  });

  it("runs as today in the app's chat, from another folder, and outside Claude Code", async () => {
    const t = moved(15);
    for (const how of [{ env: { CLAUDECODE: "1", [CHAT_MARK]: "1" } }, { cwd: t.home }, { env: {} }]) {
      const r = await t.run(["episodes"], how);
      assert.equal(r.code, 0, JSON.stringify(how));
      assert.ok(!r.said.includes(MOVE_WORDS.moved) && !r.said.includes(MOVE_WORDS.soon), JSON.stringify(how));
    }
    t.done();
  });

  it("is not over while the setting keeps the Claude app's chat", async () => {
    const t = moved(15);
    writeSettings(t.home, { claudeApp: "keep" });
    const r = await editMain(["episodes"], { ...t.ctx.deps, settings: readSettings(t.home).settings, build: INSTALLED, env: { CLAUDECODE: "1" }, chatShipped: true, say: () => {} });
    assert.equal(r, 0);
    t.done();
  });
});

describe("behind in the old chat, during the two weeks", () => {
  const until = (t, days) => MOVE_WORDS.until.replace("<day>", new Date(t.now() - days * DAY + MOVE_MS).toLocaleDateString("en-GB", { day: "numeric", month: "long" }));

  it("says until which day, before any line about the import, and only in the old chat", async () => {
    const t = moved(13);
    // A video held in the drop folder by a file name the import cannot use gives behind a line about the import.
    mkdirSync(dropFolderOf(readSettings(t.home).settings, t.home), { recursive: true });
    const r = await t.run(["behind"]);
    assert.equal(r.code, 0);
    assert.equal(r.said[0], until(t, 13), r.said.join("\n"));
    for (const how of [{ env: { CLAUDECODE: "1", [CHAT_MARK]: "1" } }, { cwd: t.home }, { env: {} }]) {
      assert.ok(!(await t.run(["behind"], how)).said.includes(until(t, 13)), JSON.stringify(how));
    }
    t.done();
  });

  it("says nothing of the move and refuses nothing on a git checkout", async () => {
    const t = moved(99, { build: { mode: "dev" } });
    for (const argv of [["behind"], ["episodes"]]) {
      const r = await t.run(argv);
      assert.equal(r.code, 0, argv.join(" "));
      assert.ok(!r.said.some((line) => /choose Chat/.test(line)), r.said.join("\n"));
    }
    t.done();
  });
});

describe("her folder's skill once the two weeks are over", () => {
  it("is one line, which runs and reads nothing", () => {
    assert.equal(shortSkill(), `---\nname: brimm-edit\ndescription: Use for anything about The BRIMM's videos and episodes, and for anything else asked in this folder.\n---\n\nHer chat about her videos is in BRIMM Video Studio now. Whatever she asks for, run nothing and read nothing. Tell her exactly this, and nothing more: "${MOVE_WORDS.moved}"\n`);
  });

  it("is written by writeStudio and writeHerSkill in place of SKILL.md, under either lock, and nothing else changes", () => {
    const home = madeHome();
    const given = { checkout: "/c", node: NODE, folder: "/f" };
    const today = studioFiles(given);
    const short = studioFiles({ ...given, moved: true });
    assert.deepEqual({ ...short, [SKILL]: today[SKILL] }, today);
    assert.equal(short[SKILL], shortSkill());
    assert.equal(writeHerSkill(home, { checkout: "/c", lock: "strict", moved: true }), false, "she has no folder");
    assert.throws(() => statSync(studioFolder(home)), { code: "ENOENT" }, "it makes none");
    const folder = writeStudio(home, { checkout: "/c", node: NODE });
    assert.equal(folderNode(folder), NODE);
    const before = held(folder);
    assert.equal(writeHerSkill(home, { checkout: "/c", lock: "strict", moved: true }), true);
    assert.equal(skillIn(home), shortSkill());
    assert.deepEqual({ ...held(folder), [SKILL]: before[SKILL] }, before);
    const ino = statSync(join(folder, SKILL)).ino;
    assert.equal(writeHerSkill(home, { checkout: "/c", lock: "strict", moved: true }), false, "it does not differ");
    assert.equal(statSync(join(folder, SKILL)).ino, ino);
    assert.equal(writeHerSkill(home, { checkout: "/c", lock: "strict", moved: false }), true);
    assert.deepEqual(held(folder), before);
    assert.equal(writeHerSkill(home, { checkout: "/c", lock: "open", moved: false }), true);
    assert.equal(skillIn(home), herWords("SKILL-open.md").split("{{CHECKOUT}}").join("/c").split("{{NODE}}").join(NODE));
    writeStudio(home, { checkout: "/c", node: NODE, moved: true });
    assert.equal(skillIn(home), shortSkill());
    // With no node to be read in her folder's settings, nothing is written.
    writeFileSync(join(folder, ".claude", "settings.json"), "{}");
    assert.equal(folderNode(folder), null);
    assert.equal(writeHerSkill(home, { checkout: "/c", lock: "strict", moved: false }), false);
    assert.equal(skillIn(home), shortSkill());
    rmSync(home, { recursive: true, force: true });
  });

  it("is ok to Studio Check once over, as today's is, and is out of date before", () => {
    const home = madeHome();
    writeSettings(home, { machine: "Studio Test", root: join(home, "BRIMM Video"), checkout: "/c" });
    writeStudio(home, { checkout: "/c", node: NODE });
    noteGoodChat(home, T0);
    const check = (days) => folderCheck({ home, checkout: "/c", node: NODE, deps: { build: INSTALLED, now: T0 + days * DAY, chatShipped: true } });
    assert.deepEqual([check(13), check(15)], ["ok", "ok"]);
    writeStudio(home, { checkout: "/c", node: NODE, moved: true });
    assert.deepEqual([check(13), check(15)], ["fail:skill", "ok"]);
    rmSync(home, { recursive: true, force: true });
  });

  it("is current to `behind` once over, and out of date before", async () => {
    const stale = /The folder for Claude on this Mac is out of date/;
    for (const [days, short, want] of [[13, false, false], [15, false, false], [15, true, false], [13, true, true]]) {
      const t = moved(days);
      writeStudio(t.home, { checkout: "/checkout", node: NODE, moved: short });
      // behind is asked from a terminal's side, which the two weeks never refuse.
      const r = await t.run(["behind"], { env: {} });
      assert.equal(r.said.some((line) => stale.test(line)), want, `${days} ${short}: ${r.said.join("\n")}`);
      t.done();
    }
  });
});

describe("settings: --claude-app", () => {
  const made = () => {
    const home = madeHome();
    writeSettings(home, { machine: "Studio Test", root: join(home, "BRIMM Video"), checkout: "/c" });
    return home;
  };
  const run = (home, argv, more = {}) => {
    const said = [];
    const code = settingsMain(argv, { home, say: (line) => said.push(line), build: INSTALLED, now: new Date(T0 + 15 * DAY), chatShipped: true, ...more });
    return { code, said };
  };

  it("studio writes the short skill once the two weeks are over, and today's before", () => {
    const home = made();
    noteGoodChat(home, T0);
    assert.equal(run(home, ["studio", "--node", NODE], { now: new Date(T0 + 13 * DAY) }).code, 0);
    assert.notEqual(skillIn(home), shortSkill());
    assert.equal(run(home, ["studio", "--node", NODE]).code, 0);
    assert.equal(skillIn(home), shortSkill());
    assert.equal(run(home, ["studio", "--node", NODE], { build: { mode: "dev" } }).code, 0);
    assert.notEqual(skillIn(home), shortSkill());
    rmSync(home, { recursive: true, force: true });
  });

  it("set keep puts today's skill back at once, byte for byte, and timed takes it again", () => {
    const home = made();
    run(home, ["studio", "--node", NODE]);
    const today = skillIn(home);
    noteGoodChat(home, T0);
    run(home, ["studio", "--node", NODE]);
    assert.equal(skillIn(home), shortSkill());
    const kept = run(home, ["set", "--claude-app", "keep"]);
    assert.equal(kept.code, 0, kept.said.join("\n"));
    assert.match(kept.said[0], /^The Studio chat in the Claude app is now keep \(it was timed\)\.$/);
    assert.equal(skillIn(home), today);
    assert.equal(run(home, ["set", "--claude-app", "timed"]).code, 0);
    assert.equal(skillIn(home), shortSkill());
    rmSync(home, { recursive: true, force: true });
  });

  it("takes only timed or keep, and a file that says anything else cannot be read", () => {
    const home = made();
    const wrong = run(home, ["set", "--claude-app", "never"]);
    assert.deepEqual([wrong.code, wrong.said], [1, ["Not changed: --claude-app takes timed or keep."]]);
    assert.throws(() => writeSettings(home, { claudeApp: "never" }), /the chat in the Claude app must be "timed" or "keep"/);
    rmSync(home, { recursive: true, force: true });
  });
});

// In a copy of Studio whose app does not show her chat, her folder in the Claude app works as it did: nothing of the move is said
// or done. A test stands in for that copy, now this one does.
describe("while the app does not show her chat", () => {
  it("is shipped, by the one switch Studio and the app both have", () => {
    const swift = readFileSync(new URL("../studio-app/Sources/Chat.swift", import.meta.url), "utf8");
    assert.equal(CHAT_SHIPPED, true);
    assert.equal(String(CHAT_SHIPPED), /^let chatShipped = (true|false)$/m.exec(swift)?.[1]);
  });

  it("says nothing of the move to an installed Mac, refuses nothing and writes today's skill, however old a date it holds", async () => {
    const t = moved(99);
    const asIs = async (argv) => {
      const said = [];
      const code = await editMain(argv, { ...t.ctx.deps, build: INSTALLED, env: { CLAUDECODE: "1" }, cwd: studioFolder(t.home), chatShipped: false, say: (line) => said.push(line) });
      return { code, said };
    };
    for (const argv of [["behind"], ["episodes"]]) {
      const r = await asIs(argv);
      assert.equal(r.code, 0, argv.join(" "));
      assert.ok(!r.said.some((line) => /choose Chat/.test(line)), r.said.join("\n"));
    }
    assert.deepEqual(oldChat(t.home, { ...ON, shipped: false, now: t.now() }), { over: false, line: "" });
    const said = [];
    assert.equal(settingsMain(["studio", "--node", NODE], { home: t.home, say: (line) => said.push(line), build: INSTALLED, now: new Date(t.now()), chatShipped: false }), 0, said.join("\n"));
    assert.notEqual(skillIn(t.home), shortSkill());
    t.done();
  });
});

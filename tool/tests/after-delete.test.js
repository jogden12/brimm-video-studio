// After Delete from Dropbox… (plan L4c, Task 6): a command that would read, copy or show a deleted recording says so instead, the rest run as before,
// and a video whose recording is gone can still be marked a client or group session. Every folder is made up under the system's temp folder
// (episodes.js setup): nothing here touches Dropbox, the real home or a program.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { originalOf } from "../cloud.js";
import { editMain } from "../edit.js";
import { recordFile, recordText, layoutOf, shownName } from "../episode.js";
import { settleDeleted } from "../originals.js";
import { episodeFilesFolder } from "../settings.js";
import { WORDS } from "../library.js";
import { READING, clipWorld } from "./exports-world.js";
import { FILE, deleted, kept, marked } from "./deleted-world.js";
import { FOLDER, ID, reread, setup } from "./episodes.js";
import { finishRun, localExported } from "./local-world.js";
import { snapshotOf } from "./library-world.js";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const NAME = "Pricing talk";
const GONE = WORDS.recordingDeleted(NAME);
const BACK = WORDS.recordingBack(NAME);
const LABEL = "Video of 14 Oct, 09:00 (Mac Studio)";

/** The record's one Reel, for the commands that name one. */
const REELS = { reels: [{ n: 1, status: "candidate", title: "A", from: 1, to: 9, why: "A point." }] };
async function run(t, argv, over = {}) {
  const said = [];
  const code = await editMain(argv, { ...t.ctx.deps, ...over, say: (line) => said.push(line) });
  return { code, said };
}
/** This Mac set up for HyperFrames, with a pinned command line that is there: any file, since `run` is a stand-in. */
function appOn(t) {
  t.ctx.deps.settings = { ...t.ctx.settings, app: "hyperframes" };
  t.ctx.deps.app = { cli: join(TOOL, "edit.js"), node: process.execPath };
  t.ctx.deps.tools = { ...t.ctx.deps.tools, claude: "/stand-in/claude" };
}
/** Every file of the made-up root and home but the logs. */
const both = (t) => [snapshotOf(t.root), snapshotOf(t.home)];
const at = (name) => ["2026-10-14", name].join(" ");

/** The commands that would read, copy or show the recording, by what she says of the video. */
const COMMANDS = [["open", NAME], ["app", NAME], ["app", NAME, "reel", "1"], ["which", NAME], ["which", NAME, "--copy-only"], ["reelkit", "start", NAME, "main", "--mode", "lofi"], ["workcopy", "--now", NAME], ["reveal", NAME], ["reveal", NAME, "original"], ["ask", NAME]];

describe("a command that needs a deleted recording says so instead", () => {
  it("ends with 1, says the line, and writes, starts and opens nothing, with no copy on this Mac", async () => {
    for (const argv of COMMANDS) {
      const t = setup();
      const video = kept(t, REELS);
      deleted(t, video, { macCopy: false });
      const before = both(t);
      appOn(t);
      assert.deepEqual(await run(t, argv), { code: 1, said: [GONE] }, argv.join(" "));
      assert.deepEqual(both(t), before, argv.join(" "));
      assert.deepEqual([t.opened, t.started, t.calls], [[], [], []], argv.join(" "));
      t.done();
    }
  });
  it("says a file is there again when one is in Original files, for one that never left (a delete that stopped) as for one that came back", async () => {
    for (const argv of COMMANDS) {
      const t = setup();
      const video = kept(t, REELS);
      appOn(t);
      deleted(t, video, { macCopy: false });
      mkdirSync(dirname(video.original), { recursive: true });
      writeFileSync(video.original, "the recording, as it was made");
      assert.deepEqual(await run(t, argv), { code: 1, said: [BACK] }, argv.join(" "));
      assert.deepEqual([t.opened, t.started, t.calls], [[], [], []], argv.join(" "));
      assert.equal(existsSync(video.macCopy), false, `${argv.join(" ")}: the file that is back is not copied`);
      t.done();
    }
  });
  it("runs each as it did before while this Mac has its copy", async () => {
    // (The original itself is gone once she deletes it, so Show in Finder of it is not the same.)
    for (const argv of COMMANDS.filter((argv) => argv[0] !== "workcopy" && argv[2] !== "original")) {
      const answers = [];
      for (const gone of [false, true]) {
        const t = setup();
        const video = kept(t, REELS);
        appOn(t);
        if (gone) deleted(t, video);
        const r = await run(t, argv);
        answers.push({ code: r.code, said: r.said.map((line) => line.replaceAll(t.dir, "<dir>")), opened: t.opened.length, started: t.started.length });
        t.done();
      }
      assert.deepEqual(answers[1], answers[0], argv.join(" "));
      assert.equal(answers[0].said.some((line) => line === GONE || line === BACK), false, argv.join(" "));
    }
  });
  it("names a session by its label", async () => {
    const t = setup();
    const video = kept(t, { kind: "session", answer: { state: "answered", guess: null, seen: "", came: "zoom", by: "Sallie Ogden", on: "Mac Studio", at: "2026-10-14T08:00:00-05:00", private: "yes" }, session: { marked: "2026-10-14T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null }, title: "Session, 2026-10-14" });
    deleted(t, video, { macCopy: false });
    const r = await run(t, ["which", video.name]);
    assert.deepEqual(r, { code: 1, said: [WORDS.recordingDeleted(shownName(reread(video)))] });
    t.done();
  });
  it("says it in place of the question of a video's name, which `app` asks of one still called by its file's", async () => {
    const t = setup();
    const video = kept(t);
    appOn(t);
    deleted(t, video, { macCopy: false });
    const record = reread(video);
    const next = { ...record, rev: record.rev + 1, name: { text: "Talk about pricing", placeholder: true } };
    writeFileSync(recordFile(video.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
    assert.deepEqual(await run(t, ["app", video.name]), { code: 1, said: [WORDS.recordingDeleted("Talk about pricing")] });
    t.done();
  });
  it("refuses any answer of the kind but a session, before the dialog that clears a mark, and leaves the mark", async () => {
    const UNANSWERED = { kind: null, reading: undefined, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
    for (const word of ["raw", "finished", "clip"]) {
      const t = setup();
      const video = kept(t, UNANSWERED);
      deleted(t, video, { macCopy: false });
      const before = snapshotOf(t.root);
      assert.deepEqual(await run(t, ["kind", LABEL, word, "--private", "no"]), { code: 1, said: [WORDS.recordingDeleted(LABEL)] }, word);
      assert.deepEqual(snapshotOf(t.root), before, word);
      t.done();
    }
    const t = setup();
    const video = kept(t, { kind: "session", answer: { state: "answered", guess: null, seen: "", came: "zoom", by: "Sallie Ogden", on: "Mac Studio", at: "2026-10-14T08:00:00-05:00", private: "yes" }, session: { marked: "2026-10-14T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null }, title: "Session, 2026-10-14" });
    deleted(t, video, { macCopy: false });
    const asked = [];
    const before = snapshotOf(t.root);
    const r = await run(t, ["kind", video.name, "raw", "--private", "no", "--again", "--clear-session"], { dialog: (...a) => (asked.push(a), true) });
    assert.deepEqual(r, { code: 1, said: [WORDS.recordingDeleted(shownName(reread(video)))] });
    assert.deepEqual([asked, snapshotOf(t.root)], [[], before]);
    assert.equal(reread(video).session.cleared, null);
    t.done();
  });
  it("still takes the answer that it is a client or group session, of one not yet answered and of one answered otherwise", async () => {
    const UNANSWERED = { kind: null, reading: undefined, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } };
    for (const [what, over, said, flags] of [["unanswered", UNANSWERED, LABEL, []], ["answered raw", {}, NAME, ["--again"]]]) {
      const t = setup();
      const video = kept(t, over);
      deleted(t, video, { macCopy: false });
      const r = await run(t, ["kind", said, "session", "--private", "yes", ...flags]);
      assert.equal(r.code, 0, `${what}: ${r.said.join(" ")}`);
      const record = reread(video);
      assert.equal(record.kind, "session", what);
      assert.equal(record.answer.private, "yes", what);
      assert.equal(record.session.cleared, null, what);
      assert.ok(record.originalDeleted, `${what}: the mark stays`);
      t.done();
    }
  });
  it("neither asks about nor writes the hand-off as it is of a clip, and still spells it", async () => {
    const { t, found } = clipWorld({ answer: ["Ogdin"], app: true, over: { originalDeleted: { at: "2026-10-20T12:00:00-05:00" } } });
    rmSync(join(found.folder, found.record.video.file));
    const line = WORDS.recordingDeleted(found.record.name.text);
    for (const argv of [["finish", FOLDER], ["finish", FOLDER, "--as-it-is"]]) {
      assert.deepEqual(await run(t, argv), { code: 1, said: [line] }, argv.join(" "));
    }
    assert.equal(existsSync(join(found.folder, "final")), false);
    assert.equal((await run(t, ["spell", FOLDER, "add", "Ogdn", "Ogden"])).code, 0);
    t.done();
  });
  it("still makes a finished video's hand-off again with a spelling: it holds words alone", async () => {
    const { t, found } = clipWorld({ answer: [], over: { kind: "finished", reading: { ...READING, kind: "finished" }, originalDeleted: { at: "2026-10-20T12:00:00-05:00" } } });
    rmSync(join(found.folder, found.record.video.file));
    const r = await run(t, ["spell", FOLDER, "add", "Ogdin", "Ogden"]);
    assert.equal(r.code, 0, r.said.join(" "));
    assert.equal(reread(found).finished.revision, 1);
    t.done();
  });
  it("shows the video to post by the guide only while the recording can be had", async () => {
    const t = setup();
    const video = kept(t, { kind: "finished", finished: { revision: 1, at: "2026-10-20T13:00:00-05:00", on: "Mac Studio", handoff: "final/Pricing talk.brimm-ops.json", parts: {} }, offers: { spellings: [], answered: { reading: "2026-10-14T08:05:00-05:00", at: "2026-10-14T08:06:00-05:00", on: "Mac Studio", applied: [], left: [] } }, reading: { kind: "finished", model: "m", at: "2026-10-14T08:05:00-05:00", on: "Mac Studio", account: "a", outcome: "read" } });
    mkdirSync(join(video.folder, "final"), { recursive: true });
    writeFileSync(join(video.folder, "final", "Pricing talk.brimm-ops.json"), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 1, video: { id: video.id, kind: "finished", name: NAME }, main: { file: FILE } }));
    deleted(t, video, { macCopy: false });
    mkdirSync(join(t.home, "Library", "Application Support", "BRIMM Video"), { recursive: true });
    writeFileSync(join(t.home, "Library", "Application Support", "BRIMM Video", "guide.json"), JSON.stringify({ version: 1, handoffs: { [video.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} }));
    const r = await run(t, ["guide", NAME, "show"], { settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 } });
    assert.deepEqual(r, { code: 1, said: [WORDS.recordingDeleted("Pricing talk (dddd01)")] });
    assert.deepEqual([t.opened, t.calls], [[], []]);
    t.done();
  });
});

describe("what still runs for a video whose recording is deleted", () => {
  it("shows, names, archives, brings back and spells it as before", async () => {
    for (const argv of [["show", NAME, "transcript"], ["name", NAME, "Pricing talk two"], ["archive", NAME], ["spell", NAME, "add", "Ogdin", "Ogden"]]) {
      const answers = [];
      for (const gone of [false, true]) {
        const t = setup();
        const video = kept(t);
        if (gone) deleted(t, video);
        const r = await run(t, argv);
        answers.push({ code: r.code, said: r.said.map((line) => line.replaceAll(t.dir, "<dir>")) });
        t.done();
      }
      assert.deepEqual(answers[1], answers[0], argv.join(" "));
      if (argv[0] !== "show") assert.equal(answers[0].code, 0, `${argv.join(" ")}: ${answers[0].said.join(" ")}`);
    }
  });
  it("sends out a hand-off made of exports, with no copy of the recording, before and after the launch agent has settled it", async () => {
    // Deleted with no copy here; or with this Mac's copy moved to the Trash after, which leaves the record listing a file that is nowhere.
    for (const [trashed, settle] of [[false, false], [false, true], [true, false], [true, true]]) {
      let file = "";
      const w = await localExported("raw", { before: (w) => {
        file = reread(w.found).video.file;
        deleted(w.t, { id: ID, name: FOLDER, folder: w.found.folder, file }, { macCopy: trashed });
        if (trashed) rmSync(join(episodeFilesFolder(w.t.home, FOLDER), file));
        // The launch agent's run writes a new revision, so it has run before the finish is asked, or not at all.
        if (settle) settleDeleted({ episode: { root: w.t.root, machine: "Mac Studio", home: w.t.home }, clock: () => w.t.now() });
      } });
      assert.equal(await finishRun(w), 0, `trashed ${trashed}, settle ${settle}: ${w.t.said()}`);
      assert.equal(existsSync(join(w.found.folder, "final")), true);
      const listed = await run(w.t, ["episodes"]);
      assert.equal(listed.said.some((line) => line.includes(file) || /bringing|not whole/i.test(line)), false, listed.said.join("\n"));
      w.t.done();
    }
  });
  it("brings no recording over for it, where a record came back without the mark and lists both its files", async () => {
    const t = setup();
    const video = kept(t);
    deleted(t, video, { macCopy: false });
    const { originalDeleted, ...rest } = reread(video);
    const next = { ...rest, rev: rest.rev + 1, files: { ...rest.files, [FILE]: rest.video.bytes, [`Original files/${FILE}`]: rest.video.bytes } };
    writeFileSync(recordFile(video.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
    const read = [];
    await run(t, ["bring", "--now", video.name], { isWhole: existsSync, readAll: async (path) => read.push(basename(path)), keepAwake: () => {} });
    assert.equal(read.includes(FILE), false, read.join(" "));
    t.done();
  });
  it("says nothing of the recording's files where a record came back without the mark and lists the original again", async () => {
    const t = setup();
    const video = kept(t);
    deleted(t, video);
    const { originalDeleted, ...rest } = reread(video);
    const next = { ...rest, rev: rest.rev + 1, files: { ...rest.files, [`Original files/${FILE}`]: rest.video.bytes } };
    writeFileSync(recordFile(video.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
    const listed = await run(t, ["episodes"]);
    assert.equal(listed.said.some((line) => line.includes(FILE)), false, listed.said.join("\n"));
    const opened = await run(t, ["open", NAME]);
    assert.equal(opened.said.some((line) => line.includes("Original files")), false, opened.said.join("\n"));
    t.done();
  });
});

/** The library's rows as the window reads them. */
async function rows(t) {
  const { said } = await run(t, ["library"], { settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 } });
  return JSON.parse(said[0]).videos;
}

describe("the row, and a session", () => {
  it("has the same button and next line after a delete of a video not yet opened, and the guide says the same (afterrow)", async () => {
    const seen = [];
    for (const gone of [false, true]) {
      const t = setup();
      const video = kept(t);
      if (gone) deleted(t, video, { macCopy: false });
      const [row] = await rows(t);
      const guided = await run(t, ["guide", NAME], { settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 } });
      seen.push([row.stage, row.button, row.next, guided.said]);
      t.done();
    }
    assert.deepEqual(seen[1], seen[0]);
  });
  it("is gated once a video whose recording is gone is answered as a session", async () => {
    const t = setup();
    const video = kept(t);
    deleted(t, video, { macCopy: false });
    assert.equal((await run(t, ["kind", NAME, "session", "--private", "yes", "--again"])).code, 0);
    const [row] = await rows(t);
    assert.equal(row.session !== null && row.session !== undefined && row.session !== false, true, JSON.stringify(row));
    assert.match((await run(t, ["finish", video.name])).said.join(" "), /session/i);
    t.done();
  });
});

describe("what else reads or copies the recording", () => {
  it("is not read by Claude: the reading stops with the line", async () => {
    for (const back of [false, true]) {
      const t = setup();
      const video = kept(t);
      deleted(t, video, { macCopy: false });
      if (back) {
        mkdirSync(dirname(video.original), { recursive: true });
        writeFileSync(video.original, "the recording, as it was made");
      }
      const said = [];
      const asked = [];
      const code = await editMain(["read", "--now", video.name, "--kind", "raw", "--rev", String(reread(video).rev)], { ...t.ctx.deps, tools: { ...t.ctx.deps.tools, claude: "/stand-in/claude" }, run: async (...args) => (asked.push(args), { code: 0, stderr: "" }), say: (line) => said.push(line) });
      assert.equal(code, 1, said.join(" "));
      const result = JSON.parse(readFileSync(join(t.home, "BRIMM Video Work", video.name, "read.result.json"), "utf8"));
      assert.deepEqual(result.failed, [back ? BACK : GONE]);
      assert.deepEqual(asked, []);
      t.done();
    }
  });
  it("is no original to Download, Keep in the cloud only or Copy to, where a record came back listing it", async () => {
    const t = setup();
    const video = kept(t);
    const ctx = { home: t.home, lstat: (path) => lstatSync(path, { throwIfNoEntry: false }) };
    const record = reread(video);
    assert.equal(originalOf(ctx, { found: video, record }).bytes, record.video.bytes);
    deleted(t, video, { macCopy: false });
    mkdirSync(dirname(video.original), { recursive: true });
    writeFileSync(video.original, "the recording, as it was made");
    assert.deepEqual(originalOf(ctx, { found: video, record }), { code: "missing" });
    t.done();
  });
});

describe("the recording's place is asked of by each caller that says what a deleted one does", () => {
  it("has no new caller of recordingAt or recordingStat", () => {
    const counts = {};
    for (const name of readdirSync(TOOL).filter((name) => name.endsWith(".js")).sort()) {
      const found = readFileSync(join(TOOL, name), "utf8").split("\n").filter((line) => !line.startsWith("import ") && !/^\s*(\/\/|\*|\/\*\*)/.test(line) && !/^export function recording/.test(line)).join("\n").match(/\brecording(At|Stat)\(/g);
      if (found) counts[name] = found.length;
    }
    // Each says what it does for a deleted recording: refused before it is reached (app.js, app-reel.js, reel-kit-project.js, edit.js's commands),
    // asked first (reading.js, unedited.js by `ask`, copyout.js by cloud.js originalOf), or harmless (free.js, plan-project.js of a part).
    assert.deepEqual(counts, { "app-reel.js": 3, "app.js": 6, "copyout.js": 1, "edit.js": 14, "free.js": 1, "plan-project.js": 1, "reading.js": 2, "reel-kit-project.js": 2, "unedited.js": 2 });
  });
});

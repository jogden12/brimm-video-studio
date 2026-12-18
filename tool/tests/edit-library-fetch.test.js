// `edit.js library fetch <key>` (spec 2026-12-16, 5.2 "Online-only"; plan L1 Task 13): the library window brings one record Dropbox has not
// brought to this Mac yet down itself, through the reader (dropbox.js readThrough) with a 20-second quiet limit, reading only the record's
// files, writing nothing and saying nothing of the record. Each test has a made-up root and home of its own (episodes.js setup); the reader
// is a stand-in, so nothing here touches the real home, Dropbox or a program.
import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { markUpdating } from "../busy.js";
import { readThrough } from "../dropbox.js";
import { HELP, editMain } from "../edit.js";
import { recordFile } from "../episode.js";
import { WORDS } from "../library.js";
import { setup, episodeAs } from "./episodes.js";
import { manyVideos, snapshotOf } from "./library-world.js";
import { watched } from "./watched-fs.js";

const MAC = "Mac Studio";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: "2026-10-20T08:00:00-05:00", private: "yes" };
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: MAC, teachings: null, cleared: null };
/** A client's session, answered and marked, named for the client (ZZCLIENTZZ), as the import and her answer leave one. */
const SESSION = { kind: "session", answer: ANSWERED, label: "Session, 2026-12-18", name: { text: "ZZCLIENTZZ coming", placeholder: false }, session: MARK, imported: { on: MAC, at: "2026-12-18T10:00:00-05:00" } };
/** What a fetch that brought the record down replies, and what one that did not replies. */
const CAME = { ok: true, code: 0, words: [], ask: null };
const FAILED = { ok: false, code: 1, words: [WORDS.fetchFailed], ask: null };

/** This Mac's settings on the light import, as the library runs. */
const lightOf = (t) => ({ ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 });
/** `edit.js <words>` in the made-up world, with `over` laid on its deps: its code, what it said, and its one line read as JSON (null when not one). */
async function run(t, words, over = {}) {
  const said = [];
  const code = await editMain(words, { ...t.ctx.deps, settings: lightOf(t), ...over, say: (line) => said.push(line) });
  let reply = null;
  try {
    reply = said.length === 1 ? JSON.parse(said[0]) : null;
  } catch {
    reply = null;
  }
  return { code, said, reply };
}

/** A session of a client's whose record Dropbox has not brought whole to this Mac: its two numbered record files and a conflicted copy of the
    newest, none of them whole, and its recording beside them. Gives { folder, files, isWhole }: `files` the record files, `isWhole` the
    stand-in that says none of them is whole. */
function arriving(t) {
  const coming = episodeAs(t, { id: "e-20261218-c0c0c0", name: `2026-12-18 ZZCLIENTZZ coming (${MAC})`, record: SESSION });
  writeFileSync(recordFile(coming.folder, 2), JSON.stringify({ ...coming.record, rev: 2 }));
  const copy = join(coming.folder, "record", "0002 (Sallie's laptop's conflicted copy 2026-12-18).json");
  writeFileSync(copy, JSON.stringify({ ...coming.record, rev: 2 }));
  writeFileSync(join(coming.folder, "ZZCLIENTZZ coming.mov"), "a recording");
  const files = [recordFile(coming.folder, 1), recordFile(coming.folder, 2), copy];
  return { folder: coming.folder, files, isWhole: (path) => !files.includes(path) };
}

/** The key `library` gives the one row arriving from Dropbox, as the window has it when it runs `library fetch`. */
async function arrivingKeyOf(t, isWhole) {
  const { reply } = await run(t, ["library"], { isWhole });
  const rows = reply.videos.filter((v) => v.problem === "arriving");
  assert.equal(rows.length, 1);
  return rows[0].key;
}

/** A stand-in reader that brings each file down at once, and notes each call: { readAll, calls }. */
function bringing() {
  const calls = [];
  return { calls, readAll: async (path, options) => { calls.push({ path, options }); } };
}

/** A reader program that starts and then sends nothing, as one reading a placeholder Dropbox does not bring down: { spawn, runs, kills }. */
function silentReader() {
  const runs = [];
  const kills = [];
  const spawn = (cmd, args) => {
    runs.push({ cmd, args });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = (signal) => {
      kills.push(signal);
      setImmediate(() => child.emit("close", null));
    };
    return child;
  };
  return { spawn, runs, kills };
}

describe("library fetch", () => {
  it("brings the record down through the reader with a 20-second quiet limit", async () => {
    const t = setup(); manyVideos(t, 3);
    const { files, isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    const reader = bringing();
    const r = await run(t, ["library", "fetch", key, "--json"], { isWhole, readAll: reader.readAll });
    assert.deepEqual([r.code, r.reply], [0, CAME], r.said.join("\n"));
    // Each record file not yet whole, the conflicted copy among them, is read through, each with the 20-second limit (the spec's "quiet limit").
    assert.deepEqual(reader.calls.map((c) => c.path).sort(), [...files].sort());
    for (const call of reader.calls) assert.deepEqual(call.options, { quietMs: 20000 }, call.path);
    t.done();
  });

  it("reads through only the record files that are not whole yet", async () => {
    const t = setup(); manyVideos(t, 3);
    const { files, isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    // The first came down meanwhile: the folder is still arriving, by its others.
    const partly = (path) => path === files[0] || isWhole(path);
    const reader = bringing();
    const r = await run(t, ["library", "fetch", key, "--json"], { isWhole: partly, readAll: reader.readAll });
    assert.deepEqual([r.code, r.reply], [0, CAME]);
    assert.deepEqual(reader.calls.map((c) => c.path).sort(), files.slice(1).sort());
    t.done();
  });

  it("says the failed-read line when the reader sends nothing for the quiet limit", async () => {
    const t = setup(); manyVideos(t, 3);
    const { isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    // The real readThrough, given a reader program that sends nothing: only the quiet limit fetch gives it ends the read.
    const program = silentReader();
    const readAll = (path, options) => readThrough(path, { ...options, spawn: program.spawn, xcodeTools: () => true, bin: join(t.root, "no-bin") });
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const running = run(t, ["library", "fetch", key, "--json"], { isWhole, readAll });
      let ended = false;
      running.then(() => { ended = true; });
      // Until the reader is started, or the command ends without starting one.
      while (program.runs.length === 0 && !ended) await new Promise((done) => setImmediate(done));
      assert.equal(program.runs.length, 1, "the reader is started");
      mock.timers.tick(19999);
      for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done));
      assert.equal(ended, false, "still reading a millisecond before the limit");
      mock.timers.tick(1);
      const r = await running;
      assert.deepEqual([r.code, r.reply], [1, FAILED]);
      assert.equal(WORDS.fetchFailed, "Couldn't bring this from Dropbox yet");
      assert.deepEqual(program.kills, ["SIGKILL"]);
      // It gave up at the first file: nothing more is tried this time; the window tries again at its next look.
      assert.equal(program.runs.length, 1);
    } finally {
      mock.timers.reset();
    }
    t.done();
  });

  it("says the failed-read line, and nothing of why, when the reader cannot read it", async () => {
    const t = setup(); manyVideos(t, 3);
    const { folder, isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    const readAll = async (path) => { throw Object.assign(new Error(`Resource deadlock avoided: ${path} in ${folder}`), { code: "EDEADLK" }); };
    const r = await run(t, ["library", "fetch", key, "--json"], { isWhole, readAll });
    assert.deepEqual([r.code, r.reply], [1, FAILED]);
    t.done();
  });

  it("says the same for a key no longer listed: a folder brought down since, a made-up key and an answered video's", async () => {
    const t = setup(); manyVideos(t, 3);
    const { isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    const { reply } = await run(t, ["library"], { isWhole });
    const answered = reply.videos.find((v) => v.id && v.problem === null).key;
    const reader = bringing();
    for (const [what, words, over] of [
      ["brought down since", ["library", "fetch", key, "--json"], { isWhole: () => true }],
      ["made up", ["library", "fetch", "a-0000000000000000", "--json"], { isWhole }],
      ["an answered video's", ["library", "fetch", answered, "--json"], { isWhole }]
    ]) {
      const r = await run(t, words, { ...over, readAll: reader.readAll });
      assert.deepEqual([r.code, r.reply], [1, FAILED], what);
    }
    assert.deepEqual(reader.calls, [], "nothing is read for a key not listed");
    t.done();
  });

  it("opens no video file", async () => {
    const t = setup(); manyVideos(t, 3);
    const { files, isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    const episodes = join(t.root, "Episodes");
    const read = [];
    // A stand-in reader that fails the test for any path outside a record folder.
    const readAll = async (path, options) => {
      assert.ok(path.includes(`${sep}record${sep}`), `read ${path}`);
      read.push(path);
    };
    const { result: r, calls } = await watched(() => run(t, ["library", "fetch", key, "--json"], { isWhole, readAll }), { names: ["readFileSync", "openSync", "createReadStream"] });
    assert.deepEqual([r.code, r.reply], [0, CAME]);
    assert.deepEqual(read.sort(), [...files].sort());
    // Nothing of Episodes is opened by the command itself: the reader alone reads, and only the record's files.
    assert.deepEqual(calls.filter((call) => call.path.startsWith(episodes)), []);
    t.done();
  });

  it("changes no file", async () => {
    const t = setup(); manyVideos(t, 3);
    const { isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const reader = bringing();
    assert.deepEqual((await run(t, ["library", "fetch", key, "--json"], { isWhole, readAll: reader.readAll })).reply, CAME);
    const failing = async () => { throw new Error("Dropbox sent nothing of it for 20 seconds, so it was given up"); };
    assert.deepEqual((await run(t, ["library", "fetch", key, "--json"], { isWhole, readAll: failing })).reply, FAILED);
    assert.deepEqual((await run(t, ["library", "fetch", "a-0000000000000000", "--json"], { isWhole, readAll: reader.readAll })).reply, FAILED);
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    t.done();
  });

  it("never says ZZCLIENTZZ", async () => {
    const t = setup(); manyVideos(t, 3);
    const { folder, isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    const said = [];
    for (const readAll of [bringing().readAll, async (path) => { throw new Error(`${path} could not be read in ${folder}`); }, async () => { throw new Error(); }]) {
      for (const json of [["--json"], []]) said.push(...(await run(t, ["library", "fetch", key, ...json], { isWhole, readAll })).said);
    }
    assert.ok(said.length > 0);
    assert.equal(said.join("\n").includes("ZZCLIENTZZ"), false, said.join("\n"));
    t.done();
  });

  it("runs while an update is under way, as library does", async () => {
    const t = setup(); manyVideos(t, 3);
    const { isWhole } = arriving(t);
    const key = await arrivingKeyOf(t, isWhole);
    assert.equal(markUpdating({ home: t.home, now: t.now() }), true);
    const r = await run(t, ["library", "fetch", key, "--json"], { isWhole, readAll: bringing().readAll });
    assert.deepEqual([r.code, r.reply], [0, CAME]);
    t.done();
  });

  it("on a Mac with no settings says fetch's own reply, never the library's line", async () => {
    const t = setup();
    const home = join(t.dir, "not set up");
    mkdirSync(home, { recursive: true });
    const why = "This Mac is not set up for episodes yet. Jason runs install.sh --machine on it.";
    const plain = await run(t, ["library", "fetch", "a-0f3c9e21b7d4"], { home, settings: undefined });
    assert.deepEqual([plain.code, plain.said], [2, [why]]);
    const json = await run(t, ["library", "fetch", "a-0f3c9e21b7d4", "--json"], { home, settings: undefined });
    assert.deepEqual([json.code, json.reply], [2, { ok: false, code: 2, words: [why], ask: null }]);
    // `library` itself still says its own line.
    assert.deepEqual((await run(t, ["library"], { home, settings: undefined })).reply, { library: 1, error: { code: "settings", words: why } });
    t.done();
  });

  it("says the help, and ends with 2, without one key", async () => {
    const t = setup();
    assert.ok(HELP.includes("  node edit.js library fetch <key> "), "the help has library fetch");
    for (const words of [["library", "fetch"], ["library", "fetch", "a-1", "a-2"], ["library", "fetch", ""]]) {
      const r = await run(t, words);
      assert.deepEqual([r.code, r.said], [2, [HELP]], words.join(" "));
    }
    t.done();
  });
});

/** Folders made by hand in Episodes are listed by `library` but are never arriving: a folder with no record folder has no record to bring. */
describe("library fetch and a folder with no record", () => {
  it("finds no key in a folder with no record folder", async () => {
    const t = setup();
    const folder = join(t.root, "Episodes", "2026-12-12 Call (ZZCLIENTZZ)");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "ZZCLIENTZZ call.mov"), "a recording");
    const reader = bringing();
    const { reply } = await run(t, ["library"]);
    assert.equal(reply.videos.length, 1, "listed as a record that can't be read");
    for (const row of reply.videos) {
      const r = await run(t, ["library", "fetch", row.key, "--json"], { readAll: reader.readAll });
      assert.deepEqual(r.reply, FAILED, row.key);
    }
    assert.deepEqual(reader.calls, []);
    t.done();
  });
});

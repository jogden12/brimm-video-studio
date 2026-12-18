// `add.js look` (spec 2026-12-16-library-window-design 5.9, plan L2 Task 5): the sheet's lines for the videos dropped on the window, one line
// per kind of place, with no name of a file or a folder in any of them. Each test has a made-up home of its own (add-world.js); nothing here
// touches the real Downloads, Desktop, Dropbox, a drive, a drop folder, ps or ffprobe.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { join } from "node:path";
import { ADD_WORDS, addMain, look } from "../add.js";
import { dropKey } from "../drop-key.js";
import { recordFile } from "../episode.js";
import { editMain } from "../edit.js";
import { sizeText } from "../kinds.js";
import { realOf } from "../places.js";
import { addWorld } from "./add-world.js";
import { episodeAs } from "./episodes.js";
import { snapshotOf } from "./library-world.js";
import { watched } from "./watched-fs.js";

const MAC = "Mac Studio";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: "2026-10-20T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: MAC, account: "a", outcome: "read" });
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: MAC, teachings: null, cleared: null };
const MB = 1024 ** 2;
const GB = 1024 ** 3;

/** A Stats like `s`, of `size` bytes: the same methods, device and inode. */
const sized = (s, size) => Object.assign(Object.create(Object.getPrototypeOf(s)), s, { size });

/** The world's stat, giving each file in `sizes` (a Map of real path to bytes) the size it is said to have: a stand-in for a big video. */
const withSizes = (t, sizes) => {
  const stat = t.ctx.deps.stat;
  return (path, opts) => {
    const s = stat(path, opts);
    const real = realOf(path);
    return sizes.has(real) ? sized(s, sizes.get(real)) : s;
  };
};

/** An episode in the world's Episodes whose recording is `bytes` bytes and runs `seconds` seconds, `record` laid over an answered raw video. */
const episodeOf = (t, { id, day, record = {}, bytes, seconds }) =>
  episodeAs(t, {
    id,
    name: `2026-12-${day} Talk ${day} (${MAC})`,
    record: {
      kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text: `Talk ${day}`, placeholder: false },
      video: { file: `Talk ${day}.mov`, bytes, seconds, recorded: `2026-12-${day}`, recordedFrom: "video" },
      imported: { on: MAC, at: `2026-12-${day}T10:00:00-05:00` }, label: `Video of ${Number(day)} Dec, 10:00 (${MAC})`,
      ...record
    }
  });

/** addMain run in this process on the world of `t`, given `paths` on its one stdin line (or `line`, as given): its code, its stdout lines and
    what it wrote to stderr. `env` and `deps` lay others on the world's. */
async function lookOn(t, paths, opts = {}) {
  const { env = {}, deps = {}, line, argv = ["look"] } = opts;
  const home = Object.hasOwn(opts, "home") ? opts.home : t.home;
  const stdin = new PassThrough();
  const out = [];
  const stdout = { write: (chunk) => (out.push(String(chunk)), true) };
  const err = [];
  const realErr = process.stderr.write;
  const realError = console.error;
  process.stderr.write = (chunk) => (err.push(String(chunk)), true);
  console.error = (...args) => err.push(args.join(" "));
  try {
    stdin.end(`${line !== undefined ? line : JSON.stringify({ paths })}\n`);
    const code = await addMain(argv, { home, env: { ...t.ctx.env, ...env }, stdin, stdout, deps: { ...t.ctx.deps, ...deps } });
    return { code, out: out.join(""), lines: out.join("").split("\n").filter(Boolean), err: err.join("") };
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
}

/** The process table as ps gives it, with a claude above this process: the app's chat. */
const START = "Thu Dec 17 09:00:00 2026";
const claudeAboveTable = () =>
  [`    1     0 ${START} /sbin/launchd`, `  500     1 ${START} /usr/local/bin/claude --print`, `${String(process.pid).padStart(5)}   500 ${START} node add.js look`, ""].join("\n");

describe("look: the sheet's lines", () => {
  it("gives the sketch's three lines", () => {
    const t = addWorld();
    const downloads = t.put("downloads", "Talk.mov");
    const online = t.put("dropbox", "Editor cut.mov");
    const copy = t.put("dropbox", "Spring offer final.mov", 1200);
    const offer = episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 1200, seconds: 48, record: { name: { text: "Spring offer", placeholder: false } } });
    t.ctx.deps.stat = withSizes(t, new Map([[realOf(downloads), 310 * MB], [realOf(online), Math.round(4.2 * GB)]]));
    t.ctx.deps.isWhole = (path) => realOf(path) !== realOf(online);
    const got = look([downloads, online, copy], t.ctx);
    assert.equal(got.add, 1);
    assert.equal(got.videos, 3);
    assert.equal(got.copy, ADD_WORDS.copyNote);
    assert.deepEqual(got.items.map((item) => item && [item.key, item.name, item.bytes, item.seconds]), [
      [dropKey(statSync(downloads)), "a video of 310 MB", 310 * MB, 48],
      [dropKey(statSync(online)), "a video of 4.2 GB", Math.round(4.2 * GB), null],
      [dropKey(statSync(copy)), "a video of 1.2 KB", 1200, 48]
    ]);
    assert.deepEqual(got.lines, [
      { place: "downloads", words: "From Downloads", detail: "1 video · 0:48 · 310 MB", note: "", how: "move", fixed: false, move: ADD_WORDS.moveNote.downloads, items: [0], duplicate: null, refused: false },
      { place: "dropbox", words: "From Dropbox", detail: "1 video · 4.2 GB · length when it's here", note: "Files in Dropbox are always copied.", how: "copy", fixed: true, move: "", items: [1], duplicate: null, refused: false },
      { place: "dropbox", words: "From Dropbox", detail: "1 video", note: "Already in your library as “Spring offer”", how: "copy", fixed: true, move: "", items: [2], duplicate: { name: "Spring offer", show: offer.record.id }, refused: false }
    ]);
    // ffprobe read the length of each file whole on this Mac, never of the one Dropbox keeps online only.
    assert.deepEqual(t.probed.map(realOf).sort(), [realOf(downloads), realOf(copy)].sort());
    t.done();
  });

  it("groups the rest one line per place, in the order Downloads, Desktop, Dropbox, drive, other", () => {
    const t = addWorld();
    const paths = [t.put("elsewhere", "A.mov", 10), t.put("drive", "B.mov", 20), t.put("desktop", "C.mov", 30), t.put("downloads", "D.mov", 40), t.put("downloads", "E.mp4", 50)];
    t.seconds.set(realOf(paths[3]), 60);
    t.seconds.set(realOf(paths[4]), 30.4);
    const got = look(paths, t.ctx);
    assert.deepEqual(got.lines.map((line) => [line.place, line.words, line.items, line.how, line.fixed, line.move]), [
      ["downloads", "From Downloads", [3, 4], "move", false, ADD_WORDS.moveNote.downloads],
      ["desktop", "From the Desktop", [2], "move", false, ADD_WORDS.moveNote.desktop],
      ["drive", "From a drive", [1], "copy", false, ADD_WORDS.moveNote.drive],
      ["other", "From another folder", [0], "copy", false, ADD_WORDS.moveNote.other]
    ]);
    // Two videos of 90 bytes in all, running 1:30 in all.
    assert.equal(got.lines[0].detail, "2 videos · 1:30 · 90 bytes");
    t.done();
  });

  it("never says ZZCLIENTZZ", async () => {
    const t = addWorld();
    const paths = [
      t.put("elsewhere", join("ZZCLIENTZZ", "ZZCLIENTZZ talk.mov"), 101),
      t.put("desktop", join("ZZCLIENTZZ files", "ZZCLIENTZZ coaching.mov"), 202),
      t.put("downloads", "ZZCLIENTZZ notes.txt"),
      t.put("downloads", "GMT20261020-150000_Recording_ZZCLIENTZZ.mp4"),
      t.put("drop", "ZZCLIENTZZ waiting.mov"),
      t.put("dropbox", join("ZZCLIENTZZ shared", "ZZCLIENTZZ cut.mov"), 303)
    ];
    mkdirSync(join(t.places.desktop, "ZZCLIENTZZ folder"));
    paths.push(join(t.places.desktop, "ZZCLIENTZZ folder"));
    // A session the coaching file is a copy of, its own name a client's.
    episodeOf(t, { id: "e-20261202-a10002", day: "02", bytes: 202, seconds: 48, record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "", name: { text: "ZZCLIENTZZ coaching", placeholder: false }, session: MARK } });
    const got = look(paths, t.ctx);
    const said = JSON.stringify(got);
    assert.equal(said.includes("ZZCLIENTZZ"), false, said);
    assert.equal(said.includes("/"), false, said);
    assert.ok(got.lines.some((line) => line.duplicate), "the session's copy is a duplicate, named with no client's name");
    // And as add.js prints it.
    const ran = await lookOn(t, paths);
    assert.equal(ran.code, 0);
    assert.equal(ran.lines.length, 1);
    assert.equal(ran.out.includes("ZZCLIENTZZ"), false, ran.out);
    assert.equal(ran.err, "");
    assert.deepEqual(JSON.parse(ran.lines[0]), got);
    t.done();
  });

  it("names a duplicate as the library does", async () => {
    const t = addWorld();
    const ids = { session: "e-20261202-a10002", held: "e-20261204-a10004", unsure: "e-20261205-a10005", coming: "e-20261207-a10007" };
    episodeOf(t, { id: ids.held, day: "04", bytes: 404, seconds: 40 });
    episodeOf(t, { id: ids.session, day: "02", bytes: 202, seconds: 20, record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Session, 2026-12-02", name: { text: "ZZCLIENTZZ coaching", placeholder: false }, session: MARK, versionOf: ids.held } });
    episodeOf(t, { id: ids.unsure, day: "05", bytes: 505, seconds: 50 });
    // A folder still arriving from Dropbox: its record is not whole here, so an answered video may be a version of what it holds.
    const coming = episodeOf(t, { id: ids.coming, day: "07", bytes: 707, seconds: 70, record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Session, 2026-12-07", session: MARK } });
    const notWhole = recordFile(coming.folder, 1);
    const isWhole = (path) => path !== notWhole;
    const files = { session: t.put("downloads", "One.mov", 202), held: t.put("downloads", "Two.mov", 404), unsure: t.put("downloads", "Three.mov", 505) };
    t.seconds.set(realOf(files.session), 20);
    t.seconds.set(realOf(files.held), 40);
    t.seconds.set(realOf(files.unsure), 50);
    t.ctx.deps.isWhole = isWhole;
    const got = look([files.session, files.held, files.unsure], t.ctx);
    const said = [];
    const code = await editMain(["library"], { ...t.editCtx.deps, settings: { ...t.editCtx.settings, import: "light", handoffVersion: 2 }, isWhole, say: (line) => said.push(line) });
    assert.deepEqual([code, said.length], [0, 1], said.join("\n"));
    const rows = Object.fromEntries(JSON.parse(said[0]).videos.filter((v) => v.id).map((v) => [v.id, v]));
    for (const [what, at] of [["session", 0], ["held", 1], ["unsure", 2]]) {
      const line = got.lines.find((one) => one.items.includes(at));
      assert.ok(line && line.duplicate, what);
      assert.deepEqual(line.duplicate, { name: rows[ids[what]].name, show: rows[ids[what]].key }, what);
      assert.equal(line.note, ADD_WORDS.already(rows[ids[what]].name), what);
    }
    // Each is named by its label, as a gated row is: never by its own name.
    assert.deepEqual([0, 1, 2].map((at) => got.lines.find((one) => one.items.includes(at)).duplicate.name), ["Session, 2026-12-02", "Video of 4 Dec, 10:00 (Mac Studio)", "Video of 5 Dec, 10:00 (Mac Studio)"]);
    t.done();
  });

  it("says \"length when it's here\" only of a file that is not here yet: a whole file ffprobe can't read gives its count and size", () => {
    for (const [why, deps] of [["ffprobe can't read it", { run: () => ({ status: 1, stdout: "", stderr: "Invalid data found" }) }], ["no ffprobe", { ffprobe: null }]]) {
      const t = addWorld();
      const whole = t.put("downloads", "Talk.mov", 640);
      const [line] = look([whole], { ...t.ctx, deps: { ...t.ctx.deps, ...deps } }).lines;
      assert.equal(line.detail, [ADD_WORDS.count(1), sizeText(640)].join(" · "), why);
      // One not here yet, beside it, still gets the line: its length comes once it is.
      const coming = t.put("downloads", "Coming.mov", 360);
      const both = look([whole, coming], { ...t.ctx, deps: { ...t.ctx.deps, ...deps, isWhole: (path) => realOf(path) !== realOf(coming) } }).lines;
      assert.deepEqual(both.map((one) => one.detail), [[ADD_WORDS.count(2), sizeText(1000), ADD_WORDS.lengthLater].join(" · ")], why);
      t.done();
    }
  });

  it("names a duplicate a newer Studio wrote as the library does: by its folder's day and Mac alone", async () => {
    const t = addWorld();
    const id = "e-20261208-a10008";
    // An answered video whose record a newer Studio wrote: its label and its gating are in a layout this Studio cannot read.
    const newer = episodeOf(t, { id, day: "08", bytes: 808, seconds: 80, record: { name: { text: "ZZCLIENTZZ coaching", placeholder: false } } });
    const file = recordFile(newer.folder, 1);
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), version: 99 }, null, 2) + "\n");
    const dropped = t.put("downloads", "Clip.mov", 808);
    t.seconds.set(realOf(dropped), 80);
    const got = look([dropped], t.ctx);
    const said = [];
    const code = await editMain(["library"], { ...t.editCtx.deps, settings: { ...t.editCtx.settings, import: "light", handoffVersion: 2 }, isWhole: () => true, say: (line) => said.push(line) });
    assert.deepEqual([code, said.length], [0, 1], said.join("\n"));
    const row = JSON.parse(said[0]).videos.find((v) => v.id === id);
    assert.ok(row, said[0]);
    const [line] = got.lines;
    assert.ok(line.duplicate, JSON.stringify(got));
    assert.deepEqual(line.duplicate, { name: row.name, show: row.key });
    assert.equal(line.note, ADD_WORDS.already(row.name));
    assert.equal(JSON.stringify(got).includes("ZZCLIENTZZ"), false, JSON.stringify(got));
    t.done();
  });

  it("turns away a Zoom download, a non-video, a folder and a file already in the drop folder, before reading any length", () => {
    const t = addWorld();
    const zoom = t.put("downloads", "GMT20261020-150000_Recording_1920x1080.mp4");
    const notes = t.put("downloads", "Notes.txt");
    const folder = join(t.places.desktop, "Clips");
    mkdirSync(folder);
    const waiting = t.put("drop", "Talk.mov");
    const inWork = t.put(join(t.home, "BRIMM Video Work", "Some project"), "Render.mov");
    const inRoot = t.put(join(t.root, "Episodes", "2026-12-01 Talk (Mac Studio)"), "Talk.mov");
    const arriving = t.put("downloads", "Talk.mov.crdownload");
    const got = look([zoom, notes, folder, waiting, inWork, inRoot, arriving], t.ctx);
    assert.deepEqual(t.probed, [], "no length was read");
    // In the order of their places (the drop folder and the work folder are "another folder", BRIMM Video is in Dropbox), each in the order dropped.
    assert.deepEqual(got.lines.map((line) => [line.place, line.items, line.note, line.refused]), [
      ["downloads", [0], ADD_WORDS.zoom, true],
      ["downloads", [1], "Only videos can be added.", true],
      ["downloads", [6], "Only videos can be added.", true],
      ["desktop", [2], "Only videos can be added.", true],
      ["dropbox", [5], "This one is already in Studio's folders.", true],
      ["other", [3], "This one is already in Studio's folders.", true],
      ["other", [4], "This one is already in Studio's folders.", true]
    ]);
    const byItem = (i) => got.lines.find((line) => line.items.includes(i));
    assert.equal(byItem(0).note, ADD_WORDS.zoom);
    for (const i of [1, 2, 6]) assert.equal(byItem(i).note, "Only videos can be added.", String(i));
    for (const i of [3, 4, 5]) assert.equal(byItem(i).note, "This one is already in Studio's folders.", String(i));
    // A refused line carries every key (the ledger's F6): no detail, Copy fixed, no Move, no duplicate, and no controls.
    for (const line of got.lines) assert.deepEqual([line.refused, line.detail, line.how, line.fixed, line.move, line.duplicate, line.items.length], [true, "", "copy", true, "", null, 1]);
    assert.equal(byItem(2).words, "From the Desktop");
    assert.equal(byItem(0).words, "From Downloads");
    // The folder is no regular file, so it has no item; each file has one, with no length read.
    assert.equal(got.items[2], null);
    for (const i of [0, 1, 3, 4, 5, 6]) assert.equal(got.items[i].seconds, null, String(i));
    assert.equal(got.items[0].name, "a Zoom download of 64 bytes");
    // The title counts only videos that can be added (Jason, 18 Dec 2026): every one here is turned away, so none.
    assert.equal(got.videos, 0);
    t.done();
  });

  it("counts in the title only the videos that can be added, a duplicate among them, so the title and the button agree", () => {
    const t = addWorld();
    episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 1200, seconds: 48 });
    const talk = t.put("downloads", "Talk.mov");
    const copy = t.put("desktop", "Spring offer final.mov", 1200);
    const zoom = t.put("downloads", "GMT20261020-150000_Recording_1920x1080.mp4");
    const notes = t.put("downloads", "Notes.txt");
    const waiting = t.put("drop", "Waiting.mov");
    const gone = join(t.places.downloads, "Gone.mov");
    const got = look([talk, copy, zoom, notes, waiting, gone], t.ctx);
    assert.deepEqual(got.lines.map((line) => [line.items, Boolean(line.duplicate), line.refused]), [
      [[0], false, false],
      [[2], false, true],
      [[3], false, true],
      [[5], false, true],
      [[1], true, false],
      [[4], false, true]
    ]);
    // Talk.mov and the duplicate, which "Add it anyway" adds; not the Zoom download, the note, the one in the drop folder or the one gone.
    assert.equal(got.videos, 2);
    t.done();
  });

  it("says Studio can't read a video it can't look at", () => {
    const t = addWorld();
    const gone = join(t.places.downloads, "Gone.mov");
    const stat = t.ctx.deps.stat;
    const denied = t.put("desktop", "Denied.mov");
    t.ctx.deps.stat = (path, opts) => {
      if (realOf(path) === realOf(denied)) throw Object.assign(new Error(`EPERM: operation not permitted, stat '${path}'`), { code: "EPERM" });
      return stat(path, opts);
    };
    const got = look([gone, denied], t.ctx);
    assert.deepEqual(got.items, [null, null]);
    assert.deepEqual(got.lines.map((line) => [line.place, line.items, line.note, line.refused]), [
      ["downloads", [0], "Studio can't read this video.", true],
      ["desktop", [1], "Studio can't read this video.", true]
    ]);
    assert.deepEqual(t.probed, []);
    t.done();
  });

  it("walks Episodes once for all the files it is given, reading each record file once, and reads the links once for all its duplicates", async () => {
    const t = addWorld();
    for (let i = 1; i <= 4; i++) episodeOf(t, { id: `e-2026120${i}-a1000${i}`, day: `0${i}`, bytes: 100 * i, seconds: 10 * i });
    const episodes = join(t.root, "Episodes");
    const lookAt = async (named) => {
      const paths = named.map(([name, bytes, seconds]) => {
        const path = t.put("downloads", name, bytes);
        t.seconds.set(realOf(path), seconds);
        return path;
      });
      const { result, calls } = await watched(() => look(paths, t.ctx), { names: ["readdirSync", "readFileSync"] });
      const listed = calls.filter((c) => c.name === "readdirSync" && c.path === episodes).length;
      const reads = calls.filter((c) => c.name === "readFileSync" && c.path.startsWith(`${episodes}/`) && c.path.includes("/record/")).map((c) => c.path);
      return { result, listed, reads };
    };
    // Three files, none a copy: Episodes listed once, and each record file read once.
    const none = await lookAt([["Five.mov", 500, 50], ["Six.mov", 600, 60], ["Seven.mov", 700, 70]]);
    assert.deepEqual(none.result.lines.filter((one) => one.duplicate), []);
    assert.equal(none.listed, 1, "Episodes is listed once");
    assert.equal(new Set(none.reads).size, none.reads.length, `each record file is read once: ${none.reads.join("\n")}`);
    assert.equal(none.reads.length, 4);
    // Two copies: the one walk, and the links (finish.js linksOf) read once for both, each its own listing of Episodes.
    const two = await lookAt([["One.mov", 100, 10], ["Two.mov", 200, 20]]);
    assert.deepEqual(two.result.lines.filter((one) => one.duplicate).map((one) => one.items), [[0], [1]]);
    assert.equal(two.listed, 2, "Episodes is listed for the walk, and once for the links of every duplicate");
    t.done();
  });

  it("opens no video to look", async () => {
    const t = addWorld();
    const whole = t.put("downloads", "Talk.mov");
    const online = t.put("dropbox", "Cut.mov");
    const desk = t.put("desktop", "Other.mp4");
    t.ctx.deps.isWhole = (path) => realOf(path) !== realOf(online);
    const dropped = [whole, online, desk].map(realOf);
    const { calls } = await watched(() => look([whole, online, desk], t.ctx), { names: ["openSync", "readFileSync", "createReadStream"] });
    assert.deepEqual(calls.filter((call) => dropped.includes(realOf(call.path))), []);
    assert.deepEqual(t.probed.map(realOf).sort(), [realOf(whole), realOf(desk)].sort(), "no ffprobe of a file not whole");
    t.done();
  });

  it("changes no file", () => {
    const t = addWorld();
    episodeOf(t, { id: "e-20261206-a10006", day: "06", bytes: 64, seconds: 48 });
    const paths = [t.put("downloads", "Talk.mov"), t.put("dropbox", "Cut.mov", 99), t.put("drive", "Raw.mov", 77), t.put("downloads", "GMT20261020-150000_Recording.mp4")];
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    look(paths, t.ctx);
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    t.done();
  });

  it("gives one item for one file dropped twice", () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    const link = join(t.places.desktop, "Talk link.mov");
    symlinkSync(file, link);
    const got = look([file, link, file], t.ctx);
    assert.deepEqual(got.items.map((item) => item && item.key), [dropKey(statSync(file)), null, null]);
    assert.equal(got.lines.length, 1);
    assert.deepEqual(got.lines[0].items, [0]);
    assert.equal(got.lines[0].detail, "1 video · 0:48 · 64 bytes");
    assert.equal(got.videos, 1);
    assert.equal(t.probed.length, 1, "its length read once");
    t.done();
  });

  it("offers a drive's Move only where the Trash can take it", () => {
    const t = addWorld();
    const raw = t.put("drive", "Raw.mov");
    const can = look([raw], t.ctx).lines[0];
    assert.deepEqual([can.place, can.how, can.fixed, can.move, can.note], ["drive", "copy", false, ADD_WORDS.moveNote.drive, ""]);
    t.ctx.deps.canTrash = () => false;
    const cannot = look([raw], t.ctx).lines[0];
    assert.deepEqual([cannot.place, cannot.how, cannot.fixed, cannot.move, cannot.note], ["drive", "copy", true, "", ""]);
    t.done();
  });

  it("copies a dropped link only, on a line of its own beside its place's", () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    const other = t.put("elsewhere", "Other.mov", 99);
    const link = join(t.places.desktop, "Other link.mov");
    symlinkSync(other, link);
    const got = look([file, link], t.ctx);
    // The link leads to another folder: its line is that place's, Copy and fixed, with no Move offered.
    assert.deepEqual(got.lines.map((line) => [line.place, line.items, line.how, line.fixed, line.move, line.note]), [
      ["downloads", [0], "move", false, ADD_WORDS.moveNote.downloads, ""],
      ["other", [1], "copy", true, "", ""]
    ]);
    t.done();
  });
});

describe("addMain look: the line add.js prints", () => {
  it("prints the look as one line of JSON, and ends 0", async () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    const ran = await lookOn(t, [file]);
    assert.equal(ran.code, 0);
    assert.equal(ran.lines.length, 1);
    assert.ok(ran.out.startsWith('{"add":1,'), ran.out);
    assert.deepEqual(JSON.parse(ran.lines[0]), look([file], t.ctx));
    t.done();
  });

  it("says the drop folder can't be reached", async () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    rmSync(t.drop, { recursive: true });
    const ran = await lookOn(t, [file]);
    assert.equal(ran.code, 0);
    assert.deepEqual(ran.lines.map((line) => JSON.parse(line)), [{ add: 1, error: { code: "drop", words: "Couldn't look at these videos: your drop folder can't be reached." } }]);
    assert.deepEqual(look([file], t.ctx), { add: 1, error: { code: "drop", words: "Couldn't look at these videos: your drop folder can't be reached." } });
    t.done();
  });

  it("says the settings can't be read", async () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    rmSync(join(t.home, "Library", "Application Support", "BRIMM Video", "settings.json"));
    const ran = await lookOn(t, [file]);
    assert.equal(ran.code, 0);
    assert.deepEqual(ran.lines.map((line) => JSON.parse(line)), [{ add: 1, error: { code: "settings", words: "Couldn't look at these videos. Ask Jason." } }]);
    t.done();
  });

  it("says nothing of an error it did not expect", async () => {
    const t = addWorld();
    const file = t.put("downloads", "ZZCLIENTZZ talk.mov");
    const stat = () => {
      throw new Error("/x/ZZCLIENTZZ/Talk.mov");
    };
    const ran = await lookOn(t, [file], { deps: { stat } });
    assert.equal(ran.code, 0);
    assert.deepEqual(ran.lines.map((line) => JSON.parse(line)), [{ add: 1, error: { code: "internal", words: "Couldn't look at these videos. Ask Jason." } }]);
    assert.equal(ran.out.includes("ZZCLIENTZZ"), false);
    assert.equal(ran.err.includes("ZZCLIENTZZ"), false);
    assert.equal(ran.err, "");
    t.done();
  });

  it("takes a line that is not a request as an error of its own, naming nothing", async () => {
    const t = addWorld();
    for (const line of ["not JSON", JSON.stringify({ paths: "ZZCLIENTZZ.mov" }), JSON.stringify({ paths: [1] }), ""]) {
      const ran = await lookOn(t, [], { line });
      assert.equal(ran.code, 0, line);
      assert.deepEqual(ran.lines.map((one) => JSON.parse(one)), [{ add: 1, error: { code: "internal", words: "Couldn't look at these videos. Ask Jason." } }], line);
    }
    t.done();
  });

  it("refuses under Claude", async () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    const byEnv = await lookOn(t, [file], { env: { CLAUDECODE: "1" } });
    assert.deepEqual([byEnv.code, byEnv.out, byEnv.err], [2, "", ""]);
    // A command can take CLAUDECODE out of its own environment: a claude above it in the process chain is enough.
    const byChain = await lookOn(t, [file], { deps: { ps: claudeAboveTable } });
    assert.deepEqual([byChain.code, byChain.out, byChain.err], [2, "", ""]);
    t.done();
  });

  it("refuses a BRIMM_VIDEO_HOME that is not a whole path, naming nothing", async () => {
    const t = addWorld();
    const ran = await lookOn(t, [], { env: { BRIMM_VIDEO_HOME: "ZZCLIENTZZ/home" }, home: undefined });
    assert.equal(ran.code, 2);
    assert.equal(ran.out.includes("ZZCLIENTZZ"), false, ran.out);
    assert.deepEqual(ran.lines.map((one) => JSON.parse(one)), [{ add: 1, error: { code: "settings", words: "Couldn't look at these videos. Ask Jason." } }]);
    t.done();
  });

  it("is in no gate list and in no lock: only the app runs it", () => {
    const gate = readFileSync(new URL("../gate.js", import.meta.url), "utf8");
    assert.equal(/add\.js/.test(gate), false);
  });
});

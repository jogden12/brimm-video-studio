// The rules a video in the drop folder and the episodes in Episodes share (duplicates.js, plan L2 Task 0): one walk over Episodes, the one
// rule that holds an answered video as a session, and the record files of a folder. Each test has a made-up root and home of its own
// (episodes.js setup); nothing here touches the real home, Downloads or Dropbox.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { contextFor, episodeAtForTest } from "../edit.js";
import { recordFile } from "../episode.js";
import { linksOf } from "../finish.js";
import { MARK_MS, SAME_SECONDS, addAnywayFile, episodeFolders, episodeIndex, markOf, matchingEpisode, recordFilesIn, sessionHoldOf, spendMark, writeMark } from "../duplicates.js";
import { dropKey } from "../drop-key.js";
import { settingsFile } from "../settings.js";
import { watched } from "./watched-fs.js";
import { setup, episodeAs } from "./episodes.js";
import { idOf, manyVideos } from "./library-world.js";

/** The approval list of the library's lines, which Jason approves word for word. */
const WORDS = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));

const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Mac Studio", on: "Mac Studio", at: "2026-10-20T08:00:00-05:00", private: "no" };
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null };
/** A client session, answered and marked, as the import and her answer leave one. */
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 21 Oct, 10:00 (Mac Studio)", name: { text: "Session, 2026-10-21", placeholder: false }, session: MARK, imported: { on: "Mac Studio", at: "2026-10-21T10:00:00-05:00" } };
/** This Mac's ctx on the light import, as the library runs it; `over` lays other deps on it, as a stand-in isWhole. */
const ctxOf = (t, over = {}) => contextFor({ ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 }, ...over });

describe("episodeFolders: one walk over Episodes", () => {
  it("walks Episodes as holdingEpisode did", () => {
    const t = setup();
    const plain = episodeAs(t, { id: "e-20261021-b1b1b1", name: "2026-10-21 B plain (Mac Studio)", record: SESSION });
    const copied = episodeAs(t, { id: "e-20261021-c2c2c2", name: "2026-10-21 C copied (Mac Studio)", record: SESSION });
    // Dropbox kept a conflicted copy of its only record, and the record itself is gone: the folder reads past its copies.
    const copy = { ...copied.record, label: "A copy's label" };
    writeFileSync(join(copied.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-21).json"), JSON.stringify(copy));
    writeFileSync(join(copied.folder, "record", "0002 (Sallie's laptop's conflicted copy 2026-10-21).json"), JSON.stringify({ ...copied.record, rev: 2, label: "A newer copy" }));
    mkdirSync(join(t.root, "Episodes", ".importing"), { recursive: true });
    mkdirSync(join(t.root, "Episodes", ".2026-10-21 Hidden (Mac Studio)", "record"), { recursive: true });
    const skipped = episodeAs(t, { id: "e-20261021-a0a0a0", name: "2026-10-21 A skipped (Mac Studio)", record: SESSION });
    const walk = [...episodeFolders(t.root, { skip: new Set([skipped.name]) })];
    assert.deepEqual(walk.map((one) => one.name), [skipped.name, plain.name, copied.name]);
    assert.deepEqual(walk[0], { name: skipped.name, skipped: true });
    assert.equal(walk[1].folder, plain.folder);
    assert.equal(walk[1].read.record.id, plain.record.id);
    assert.equal(walk[1].past, null);
    assert.equal(walk[1].inForce.id, plain.record.id);
    assert.deepEqual(walk[1].records.map((r) => r.id), [plain.record.id]);
    // The conflicted folder: read past its copies, its record in force and every copy of a record that is shaped as one.
    assert.equal(walk[2].read.code, "CONFLICTED");
    assert.ok(walk[2].past);
    assert.equal(walk[2].inForce, walk[2].read.record || walk[2].past.record || null);
    assert.ok(walk[2].records.length >= 2, JSON.stringify(walk[2].records.map((r) => r.label)));
    assert.ok(walk[2].records.some((r) => r.label === "A copy's label"));
    // Without a skip, the skipped folder is read as any other.
    assert.equal([...episodeFolders(t.root)][0].inForce.id, skipped.record.id);
    t.done();
  });

  it("throws readdirSync's error when Episodes cannot be read, before any folder is walked", () => {
    const t = setup();
    assert.throws(() => episodeFolders(join(t.root, "nowhere")), { code: "ENOENT" });
    t.done();
  });
});

describe("sessionHoldOf: the one rule that holds an answered video as a session", () => {
  it("says held beside a session, and unsure while a folder is set aside, as episodeAt did", () => {
    const t = setup(); manyVideos(t, 3);   // the 2nd is read, the 3rd named: both answered
    const nameOf = (i) => `2026-10-${String(1 + i).padStart(2, "0")} Talk ${i + 1} (Mac Studio)`;
    // A session that is a version of the 3rd: the 3rd is held beside it once it is read.
    const coming = episodeAs(t, { id: "e-20261021-c4c4c4", name: "2026-10-21 Coming (Mac Studio)", record: { ...SESSION, versionOf: idOf(2) } });
    // A record a newer brimm-video wrote, answered: never held, never unsure.
    const newer = join(t.root, "Episodes", "2026-10-22 Newer (Mac Studio)");
    mkdirSync(join(newer, "record"), { recursive: true });
    writeFileSync(recordFile(newer, 1), JSON.stringify({ id: "e-20261022-0d0d0d", rev: 1, version: 99, kind: "raw", versionOf: idOf(2) }));
    const names = [coming.name, nameOf(1), nameOf(2), "2026-10-22 Newer (Mac Studio)"];
    const file = recordFile(coming.folder, 1);
    for (const arriving of [true, false]) {
      // While the session's record is arriving, its folder is set aside (edit.js arrivingIn); once it is whole, nothing is.
      const skip = new Set(arriving ? [coming.name] : []);
      const ctx = ctxOf(t, { isWhole: (path) => !arriving || path !== file });
      const seen = [];
      for (const one of episodeFolders(t.root, { skip })) {
        if (one.skipped || !names.includes(one.name)) continue;
        const { read, past, records, folder } = one;
        const newerRecord = read.newer ? read.record : past && past.newer ? past.record : null;
        const hold = sessionHoldOf({ records, newer: newerRecord, folder, linked: () => linksOf(t.root, { skip }) });
        const e = episodeAtForTest(ctx, one.name, null, { note: false, whole: true });
        assert.deepEqual([hold.held, hold.unsure], [e.held, e.unsure], `${one.name}, arriving ${arriving}`);
        seen.push([one.name, hold.held, hold.unsure]);
      }
      // What episodeAt says of this world, held here too, so that a change to both is seen.
      assert.deepEqual(seen, arriving
        ? [[nameOf(1), false, true], [nameOf(2), false, true], ["2026-10-22 Newer (Mac Studio)", false, false]]
        : [[nameOf(1), false, false], [nameOf(2), true, false], [coming.name, false, false], ["2026-10-22 Newer (Mac Studio)", false, false]]);
    }
    t.done();
  });

  it("works each out on first read, and reads the links only then", () => {
    let asked = 0;
    const records = [{ id: "e-20261021-aaaaaa", version: 5, kind: "raw" }];
    const hold = sessionHoldOf({ records, newer: null, folder: "/made/up", linked: () => (asked++, { sessionsBeside: () => [], skipped: false }) });
    assert.equal(asked, 0);
    assert.deepEqual([hold.held, hold.held, hold.unsure], [false, false, false]);
    assert.ok(asked >= 1);
    // A video not answered is gated, never held: the links are not read for it.
    const notAnswered = sessionHoldOf({ records: [{ id: "e-20261021-bbbbbb", version: 5 }], newer: null, folder: "/made/up", linked: () => { throw new Error("not asked"); } });
    assert.deepEqual([notAnswered.held, notAnswered.unsure], [false, false]);
  });
});

describe("recordFilesIn: the record files of a folder", () => {
  it("lists its numbered records and the conflicted copies of them, and none for a folder with no record folder", () => {
    const t = setup();
    const one = episodeAs(t, { id: "e-20261021-d1d1d1", name: "2026-10-21 One (Mac Studio)", record: SESSION });
    const copy = join(one.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-21).json");
    writeFileSync(copy, "{}");
    writeFileSync(join(one.folder, "record", "notes.txt"), "not a record");
    assert.deepEqual(recordFilesIn(one.folder).sort(), [recordFile(one.folder, 1), copy].sort());
    assert.deepEqual(recordFilesIn(join(t.root, "Episodes", "none")), []);
    t.done();
  });
});

describe("duplicates.js is a leaf", () => {
  it("imports only its leaves", () => {
    const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
    const from = (text) => [...text.matchAll(/\bfrom\s+"([^"]+)"/g)].map((m) => m[1]);
    const own = from(source("duplicates.js")).filter((at) => at.startsWith("./"));
    const leaves = ["./episode.js", "./dropbox.js", "./settings.js", "./gate.js", "./drop-key.js"];
    assert.deepEqual(own.filter((at) => !leaves.includes(at)), []);
    assert.deepEqual(from(source("drop-key.js")), ["node:crypto"]);
  });
});

/** A video as the import's record gives one: a file of `bytes` bytes that runs `seconds` seconds. */
const videoOf = (bytes, seconds, file = "Talk.mov") => ({ file, bytes, seconds, recorded: "2026-10-21", recordedFrom: "video" });

describe("matchingEpisode: a copy of a video already in Episodes", () => {
  it("matches a renamed copy by size and length", () => {
    const t = setup();
    const one = episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 Talk (Mac Studio)", record: { video: videoOf(1000, 48.2) } });
    episodeAs(t, { id: "e-20261021-b2b2b2", name: "2026-10-21 Other (Mac Studio)", record: { video: videoOf(2000, 48.2, "Other.mov") } });
    const found = matchingEpisode({ root: t.root, bytes: 1000, seconds: 48.25 });
    assert.equal(found.name, one.name);
    assert.equal(found.folder, one.folder);
    assert.equal(found.record.id, one.record.id);
    assert.deepEqual(found.twins, []);
    assert.equal(SAME_SECONDS, 0.1);
    // A length more than a tenth of a second off, or one byte more, is another video.
    assert.equal(matchingEpisode({ root: t.root, bytes: 1000, seconds: 48.4 }), null);
    assert.equal(matchingEpisode({ root: t.root, bytes: 1001, seconds: 48.2 }), null);
    t.done();
  });

  it("matches by size alone when the length is not known", () => {
    const t = setup();
    const one = episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 Talk (Mac Studio)", record: { video: videoOf(1000, 48.2) } });
    assert.equal(matchingEpisode({ root: t.root, bytes: 1000, seconds: null }).name, one.name);
    assert.equal(matchingEpisode({ root: t.root, bytes: 999, seconds: null }), null);
    t.done();
  });

  it("still matches one whose recording she deleted from Dropbox: the same file added again is in the library already (plan L4c)", () => {
    const t = setup();
    const one = episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 Talk (Mac Studio)", record: { video: videoOf(1000, 48.2), originalDeleted: { at: "2026-10-22T10:00:00-05:00" }, files: {} } });
    assert.equal(matchingEpisode({ root: t.root, bytes: 1000, seconds: 48.2 }).record.id, one.record.id);
    t.done();
  });

  it("never matches a plan", () => {
    const t = setup();
    episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 A plan (Mac Studio)", record: { video: null } });
    assert.equal(matchingEpisode({ root: t.root, bytes: 1, seconds: null }), null);
    assert.equal(matchingEpisode({ root: t.root, bytes: 1, seconds: 10 }), null);
    t.done();
  });

  it("gives null when there is no Episodes folder", () => {
    const t = setup();
    assert.equal(matchingEpisode({ root: join(t.dir, "nowhere"), bytes: 1000, seconds: null }), null);
    t.done();
  });

  it("reads no record that is not whole, and says unknown", async () => {
    const t = setup();
    episodeAs(t, { id: "e-20261021-b2b2b2", name: "2026-10-21 Other (Mac Studio)", record: { video: videoOf(2000, 30) } });
    const arriving = episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 ZZCLIENTZZ arriving (Mac Studio)", record: { video: videoOf(1000, 48.2) } });
    const asked = [];
    const whole = (path) => (asked.push(path), !path.startsWith(arriving.folder));
    const { result, calls } = await watched(() => matchingEpisode({ root: t.root, bytes: 1000, seconds: 48.2, whole }), { names: ["readFileSync", "openSync"] });
    assert.deepEqual(result, { unknown: true });
    assert.ok(asked.includes(recordFile(arriving.folder, 1)), "its record file is asked of");
    assert.deepEqual(calls.filter((c) => c.path.startsWith(arriving.folder)), []);
    assert.ok(calls.some((c) => c.path.startsWith(join(t.root, "Episodes", "2026-10-21 Other (Mac Studio)"))), "the whole folder is read");
    // A match elsewhere is still a match, and it names the folder set aside, as the library's pass does.
    const found = matchingEpisode({ root: t.root, bytes: 2000, seconds: 30, whole });
    assert.equal(found.name, "2026-10-21 Other (Mac Studio)");
    assert.deepEqual([...found.skip], [arriving.name]);
    // Once its record is whole, it is read and matched.
    assert.equal(matchingEpisode({ root: t.root, bytes: 1000, seconds: 48.2, whole: () => true }).name, arriving.name);
    t.done();
  });

  it("answers from one walk over Episodes as matchingEpisode does, for every size and length asked of it", async () => {
    const t = setup();
    episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 Talk (Mac Studio)", record: { video: videoOf(1000, 48.2) } });
    episodeAs(t, { id: "e-20261021-b2b2b2", name: "2026-10-21 Other (Mac Studio)", record: { video: videoOf(2000, 30, "Other.mov") } });
    const arriving = episodeAs(t, { id: "e-20261021-c3c3c3", name: "2026-10-21 Arriving (Mac Studio)", record: { video: videoOf(3000, 12) } });
    const asks = [[1000, 48.25], [1000, null], [2000, 30], [2000, 31], [3000, 12], [4000, null]];
    for (const whole of [() => true, (path) => !path.startsWith(arriving.folder)]) {
      // Episodes is listed once, and each record file read once, however many are asked.
      const { result: index, calls } = await watched(() => {
        const at = episodeIndex({ root: t.root, whole });
        return asks.map(([bytes, seconds]) => at(bytes, seconds));
      }, { names: ["readdirSync", "readFileSync"] });
      assert.deepEqual(index, asks.map(([bytes, seconds]) => matchingEpisode({ root: t.root, bytes, seconds, whole })));
      assert.equal(calls.filter((c) => c.name === "readdirSync" && c.path === join(t.root, "Episodes")).length, 1, "Episodes is listed once");
      const reads = calls.filter((c) => c.name === "readFileSync" && c.path.includes("/record/")).map((c) => c.path);
      assert.equal(new Set(reads).size, reads.length, `each record file is read once: ${reads.join(", ")}`);
    }
    // Episodes not there holds nothing; one that cannot be listed may hold anything.
    assert.equal(episodeIndex({ root: join(t.dir, "nowhere") })(1000, null), null);
    t.done();
  });

  it("names the gated copy first, and gives the twins", () => {
    const t = setup();
    const one = episodeAs(t, { id: "e-20261021-a1a1a1", name: "2026-10-21 A ZZCLIENTZZ (Mac Studio)", record: { video: videoOf(1000, 48.2) } });
    // Dropbox kept a conflicted copy of its record, in which she answered it a session.
    writeFileSync(join(one.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-21).json"), JSON.stringify({ ...one.record, ...SESSION, video: videoOf(1000, 48.2) }));
    // A copy of the whole folder made by hand: the same video, the same id.
    const hand = join(t.root, "Episodes", "2026-10-21 B hand copy (Mac Studio)");
    cpSync(one.folder, hand, { recursive: true });
    episodeAs(t, { id: "e-20261021-c3c3c3", name: "2026-10-21 C another (Mac Studio)", record: { video: videoOf(5000, 12) } });
    const found = matchingEpisode({ root: t.root, bytes: 1000, seconds: 48.2 });
    assert.equal(found.name, one.name);
    assert.equal(found.record.kind, "session");
    assert.equal(found.record.id, one.record.id);
    assert.deepEqual(found.twins, ["2026-10-21 B hand copy (Mac Studio)"]);
    // What the library's name for it needs: the folder's records (its record in force and the copy), and no newer brimm-video's.
    assert.ok(found.records.length >= 2);
    assert.ok(found.records.some((r) => r.kind === "session"));
    assert.equal(found.newer, null);
    assert.deepEqual([...found.skip], []);
    t.done();
  });

  it("keeps a mark for a day, by the file's device and inode, and spends it once", () => {
    const t = setup();
    const drop = join(t.dir, "Drop");
    mkdirSync(drop, { recursive: true });
    const file = join(drop, "ZZCLIENTZZ talk.mov");
    writeFileSync(file, "a video");
    const key = dropKey(statSync(file));
    const now = Date.parse("2026-12-17T10:00:00-05:00");
    assert.equal(MARK_MS, 86400000);
    assert.equal(addAnywayFile(t.home), join(dirname(settingsFile(t.home)), "add-anyway.json"));
    assert.equal(markOf(t.home, file, { now }), null, "no mark before one is written");
    writeMark(t.home, key, { now });
    assert.equal(markOf(t.home, file, { now: now + 3600000 }), key);
    // The same file under another name is the same file.
    const renamed = join(drop, "Talk 2.mov");
    renameSync(file, renamed);
    assert.equal(markOf(t.home, renamed, { now: now + 3600000 }), key);
    assert.equal(markOf(t.home, renamed, { now: now + 25 * 3600000 }), null, "a mark lapses after a day");
    // The file is written whole, and holds no path or name: only keys and times.
    const text = readFileSync(addAnywayFile(t.home), "utf8");
    assert.deepEqual(JSON.parse(text), { version: 1, marks: [{ key, at: now }] });
    for (const told of ["ZZCLIENTZZ", "talk", "Talk", drop, t.home]) assert.ok(!text.includes(told), `the marks file holds no "${told}"`);
    assert.ok(!existsSync(`${addAnywayFile(t.home)}.writing`));
    spendMark(t.home, key);
    assert.equal(markOf(t.home, renamed, { now: now + 3600000 }), null, "a mark is spent once");
    assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")), { version: 1, marks: [] });
    // A file that is not there has no mark.
    assert.equal(markOf(t.home, join(drop, "gone.mov"), { now }), null);
    t.done();
  });

  it("drops marks older than a day when it writes one", () => {
    const t = setup();
    const now = Date.parse("2026-12-17T10:00:00-05:00");
    writeMark(t.home, "aaaaaaaaaaaa", { now });
    writeMark(t.home, "bbbbbbbbbbbb", { now: now + 2 * 3600000 });
    writeMark(t.home, "cccccccccccc", { now: now + 25 * 3600000 });
    assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")).marks.map((m) => m.key), ["bbbbbbbbbbbb", "cccccccccccc"]);
    // A mark written again for the same key is held once, from the later time.
    writeMark(t.home, "cccccccccccc", { now: now + 25.5 * 3600000 });
    assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")).marks, [{ key: "bbbbbbbbbbbb", at: now + 2 * 3600000 }, { key: "cccccccccccc", at: now + 25.5 * 3600000 }]);
    // A marks file that cannot be read holds no mark, and the next mark is written over it whole.
    writeFileSync(addAnywayFile(t.home), "not json");
    writeMark(t.home, "dddddddddddd", { now });
    assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")), { version: 1, marks: [{ key: "dddddddddddd", at: now }] });
    t.done();
  });

  it("treats a mark dated after now as lapsed, as a clock set back would leave one", () => {
    const t = setup();
    const drop = join(t.dir, "Drop");
    mkdirSync(drop, { recursive: true });
    const file = join(drop, "ZZCLIENTZZ talk.mov");
    writeFileSync(file, "a video");
    const key = dropKey(statSync(file));
    const now = Date.parse("2026-12-17T10:00:00-05:00");
    writeMark(t.home, key, { now: now + 1000 });
    assert.equal(markOf(t.home, file, { now }), null, "a mark from the future holds nothing");
    assert.equal(markOf(t.home, file, { now: now + 1000 }), key, "it holds from the moment it was written");
    // Writing another mark drops one dated after now, as it drops one older than a day.
    writeMark(t.home, "eeeeeeeeeeee", { now });
    assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")).marks, [{ key: "eeeeeeeeeeee", at: now }]);
    t.done();
  });
});

describe("a mark after the Mac restarts, when its disk has another device number", () => {
  const now = Date.parse("2026-12-25T10:00:00-05:00");
  /** A made-up world with one video in a drop folder: its path and its stat as it is when it is marked. */
  const oneVideo = () => {
    const t = setup();
    const drop = join(t.dir, "Drop");
    mkdirSync(drop, { recursive: true });
    const file = join(drop, "ZZCLIENTZZ talk.mov");
    writeFileSync(file, "a video");
    return { t, file, s: statSync(file) };
  };
  /** What stat says of the file `s` was taken of once its disk has another number: the same inode, size and time, unless `over` says. */
  const seen = (s, over = {}) => ({ dev: s.dev + 2, ino: s.ino, size: s.size, mtimeMs: s.mtimeMs, ...over });
  /** markOf an hour on, as the import asks it of `file`, when stat says `stat` of it. */
  const markSeen = (t, file, stat) => markOf(t.home, file, { now: now + 3600000, stat: () => stat });

  it("still holds for the file it was made on, and is spent as before", () => {
    const { t, file, s } = oneVideo();
    const key = dropKey(s);
    assert.equal(writeMark(t.home, key, { now, file: s }), true);
    assert.equal(markSeen(t, file, seen(s)), key);
    // A time kept to the second only, as Dropbox's server keeps one, is the same time.
    assert.equal(markSeen(t, file, seen(s, { mtimeMs: Math.floor(s.mtimeMs / 1000) * 1000 })), key);
    // What is noted beside the key is three numbers: no name and no path.
    const text = readFileSync(addAnywayFile(t.home), "utf8");
    assert.deepEqual(JSON.parse(text).marks, [{ key, at: now, file: { ino: s.ino, size: s.size, written: Math.floor(s.mtimeMs / 1000) } }]);
    for (const told of ["ZZCLIENTZZ", "talk", "Drop", t.home]) assert.ok(!text.includes(told), `the marks file holds no "${told}"`);
    spendMark(t.home, key);
    assert.equal(markSeen(t, file, seen(s)), null, "spent");
    t.done();
  });

  it("holds for no other file that has its inode number on a second disk, nor for another file of its own disk", () => {
    const { t, file, s } = oneVideo();
    assert.equal(writeMark(t.home, dropKey(s), { now, file: s }), true);
    // On a second disk, which has another number: the size and the second it was last written each tell it from the marked file.
    for (const [what, over] of [
      ["of another size", { size: s.size + 1 }],
      ["last written a minute before", { mtimeMs: s.mtimeMs - 60000 }],
      ["last written a second after", { mtimeMs: s.mtimeMs + 1000 }],
      ["of another inode number", { ino: s.ino + 1 }]
    ]) assert.equal(markSeen(t, file, seen(s, over)), null, `on a second disk, a file ${what}`);
    // Under the number the marked file's disk had, which a second disk can be given at a start: the size is still asked for.
    for (const [what, over] of [["of another size", { size: s.size + 1 }], ["of another inode number", { ino: s.ino + 1 }]]) {
      assert.equal(markSeen(t, file, seen(s, { dev: s.dev, ...over })), null, `under the same device number, a file ${what}`);
    }
    t.done();
  });

  it("holds by the device and inode as before while the disk keeps its number, whatever time the file has since been given", () => {
    const { t, file, s } = oneVideo();
    const key = dropKey(s);
    assert.equal(writeMark(t.home, key, { now, file: s }), true);
    assert.equal(markSeen(t, file, seen(s, { dev: s.dev, mtimeMs: s.mtimeMs + 60000 })), key);
    t.done();
  });

  it("reads a mark an older Studio wrote, which noted nothing of its file, by its device and inode as before", () => {
    const { t, file, s } = oneVideo();
    const key = dropKey(s);
    const write = (marks) => {
      mkdirSync(dirname(addAnywayFile(t.home)), { recursive: true });
      writeFileSync(addAnywayFile(t.home), JSON.stringify({ version: 1, marks }));
    };
    write([{ key, at: now }]);
    assert.equal(markSeen(t, file, s), key);
    assert.equal(markSeen(t, file, seen(s)), null, "after a restart it holds nothing, and lapses in its day");
    // What is noted of a file and is no note of one holds nothing by itself, and nothing throws.
    for (const junk of [null, 0, "", "a file", [], {}]) {
      write([{ key: "aaaaaaaaaaaa", at: now, file: junk }]);
      assert.equal(markSeen(t, file, seen(s)), null, JSON.stringify(junk));
    }
    t.done();
  });

  it("holds a file marked again after a restart once, so that one spend takes it all away", () => {
    const { t, file, s } = oneVideo();
    const after = seen(s);
    writeMark(t.home, dropKey(s), { now, file: s });
    writeMark(t.home, dropKey(after), { now: now + 1000, file: after });
    assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")).marks.map((m) => m.key), [dropKey(after)]);
    spendMark(t.home, markSeen(t, file, after));
    assert.equal(markSeen(t, file, after), null);
    t.done();
  });
});

describe("the marks file, written by add.js and the import at once", () => {
  /** Run `n` node processes at once, each given its number and running `body` (a module's text, with `writeMark`, `spendMark`, `home` and
      `i` in scope); resolves each one's standard output, and fails on any that ends with an error. */
  const atOnce = (home, n, body) => Promise.all(Array.from({ length: n }, (_, i) => new Promise((resolve, reject) => {
    const code = `import { writeMark, spendMark } from ${JSON.stringify(new URL("../duplicates.js", import.meta.url).href)};\nconst home = ${JSON.stringify(home)};\nconst i = ${i};\n${body}`;
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (status) => (status === 0 ? resolve(out) : reject(new Error(`process ${i} ended ${status}: ${err}`))));
  })));

  it("loses no mark and keeps no spent one when several processes write and spend marks at once", async () => {
    const t = setup();
    const now = Date.now();
    const spent = Array.from({ length: 40 }, (_, k) => `spent${String(k).padStart(7, "0")}`);
    for (const key of spent) assert.equal(writeMark(t.home, key, { now }), true);
    const said = await atOnce(t.home, 8, `
      const told = [];
      if (i < 4) for (let k = 0; k < 15; k++) told.push(writeMark(home, "new" + i + "-" + String(k).padStart(5, "0"), { now: ${now} }));
      else for (let k = 0; k < 10; k++) told.push(spendMark(home, "spent" + String((i - 4) * 10 + k).padStart(7, "0")));
      console.log(JSON.stringify(told));
    `);
    for (const line of said) assert.ok(JSON.parse(line).every((one) => one === true), line);
    const keys = JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")).marks.map((m) => m.key).sort();
    const written = Array.from({ length: 4 }, (_, i) => Array.from({ length: 15 }, (_, k) => `new${i}-${String(k).padStart(5, "0")}`)).flat().sort();
    assert.deepEqual(keys, written);
    // Nothing is left beside it: no file half-written, and no lock.
    assert.deepEqual(readdirSync(dirname(addAnywayFile(t.home))).filter((n) => n.startsWith("add-anyway") && n !== "add-anyway.json"), []);
    t.done();
  });

  it("takes over a lock left by a process that is no longer running, and waits for one that is, then says false", async () => {
    const t = setup();
    const now = Date.now();
    const lock = join(dirname(addAnywayFile(t.home)), "add-anyway.lock");
    mkdirSync(dirname(lock), { recursive: true });
    // A process that has ended: its lock is taken over.
    const ended = spawn(process.execPath, ["-e", ""]);
    await new Promise((resolve) => ended.on("close", resolve));
    writeFileSync(lock, String(ended.pid));
    assert.equal(writeMark(t.home, "aaaaaaaaaaaa", { now }), true);
    assert.equal(existsSync(lock), false);
    // A process still running holds it: the mark is not written, and nothing is changed.
    const running = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"]);
    try {
      writeFileSync(lock, String(running.pid));
      assert.equal(writeMark(t.home, "bbbbbbbbbbbb", { now, lockMs: 50 }), false);
      assert.equal(spendMark(t.home, "aaaaaaaaaaaa", { lockMs: 50 }), false);
      assert.deepEqual(JSON.parse(readFileSync(addAnywayFile(t.home), "utf8")).marks.map((m) => m.key), ["aaaaaaaaaaaa"]);
      assert.equal(readFileSync(lock, "utf8"), String(running.pid), "another's lock is left as it is");
    } finally {
      running.kill();
    }
    t.done();
  });

  it("says false within its wait, and never loops, when the lock is there but cannot be read (a folder in its place)", async () => {
    const t = setup();
    const lock = join(dirname(addAnywayFile(t.home)), "add-anyway.lock");
    mkdirSync(lock, { recursive: true });
    // Run in a process of its own, ended after a few seconds, so that a write that never gives up fails here and does not hang the suite.
    const code = `import { writeMark, spendMark } from ${JSON.stringify(new URL("../duplicates.js", import.meta.url).href)};
      const home = ${JSON.stringify(t.home)};
      const timed = (run) => { const at = Date.now(); const said = run(); return { said, ms: Date.now() - at }; };
      console.log(JSON.stringify([timed(() => writeMark(home, "aaaaaaaaaaaa", { now: Date.now(), lockMs: 50 })), timed(() => spendMark(home, "aaaaaaaaaaaa", { lockMs: 50 }))]));`;
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    const killer = setTimeout(() => child.kill("SIGKILL"), 5000);
    const status = await new Promise((resolve) => child.on("close", (code, signal) => resolve(signal || code)));
    clearTimeout(killer);
    assert.equal(status, 0, "writeMark and spendMark came back");
    for (const { said, ms } of JSON.parse(out)) {
      assert.equal(said, false);
      assert.ok(ms < 50 + 1000, `came back in ${ms} ms`);
    }
    assert.equal(existsSync(addAnywayFile(t.home)), false, "nothing is written");
    assert.ok(statSync(lock).isDirectory(), "the folder in its place is left as it is");
    t.done();
  });

  it("says false, and never throws, when what it writes through cannot be written or taken away", () => {
    const t = setup();
    const file = addAnywayFile(t.home);
    mkdirSync(dirname(file), { recursive: true });
    assert.equal(writeMark(t.home, "aaaaaaaaaaaa", { now: Date.now() }), true);
    // A leftover in the way that is a folder with something in it: the write fails, and so does taking it away.
    for (const name of [`${file}.writing`, `${file}.${process.pid}.writing`]) {
      mkdirSync(name, { recursive: true });
      writeFileSync(join(name, "inside"), "x");
    }
    assert.equal(writeMark(t.home, "bbbbbbbbbbbb", { now: Date.now() }), false);
    assert.equal(spendMark(t.home, "aaaaaaaaaaaa"), false);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).marks.map((m) => m.key), ["aaaaaaaaaaaa"]);
    t.done();
  });
});

describe("the approval list's lines for L2", () => {
  it("holds L2's lines in the add section, all approved, and none of them pending again", () => {
    assert.equal(WORDS.status, "approved by Jason word for word, 17 Dec 2026; L2's lines 18 Dec 2026; L3's lines 22 Dec 2026; L4a's lines 22 Dec 2026; L4b-1's lines 23 Dec 2026; L4b-2's lines 23 Dec 2026; L4c's lines 23 Dec 2026; L5's lines 24 Dec 2026");
    assert.ok(Array.isArray(WORDS.add) && WORDS.add.length > 0, "the list has an add section");
    assert.deepEqual(Object.keys(WORDS).sort(), ["add", "chat", "dropbox", "engine", "files", "move", "pending", "replies", "status", "window"]);
    // A line that awaits his word (L4b's, until he has approved them: plan L4b, Task 1) is a line of some section, word for word.
    const sectioned = new Set(Object.entries(WORDS).filter(([key]) => key !== "status" && key !== "pending").flatMap(([, section]) => (Array.isArray(section) ? section : Object.values(section))));
    for (const line of WORDS.pending) assert.ok(sectioned.has(line), `"${line}" is in some section`);
    assert.ok(!WORDS.pending.some((line) => WORDS.add.includes(line)), "no add line is pending");
    assert.ok(WORDS.engine.includes("Poster"), "Poster is an engine line");
    assert.equal(WORDS.add.length, 31, "the 31 lines he approved");
    assert.ok(WORDS.add.includes("Already in your library as “<name>”"), "the name in curly quotes (Jason, 18 Dec 2026)");
    assert.ok(!WORDS.add.includes("Already in your library as <name>"));
    assert.equal(new Set(WORDS.add).size, WORDS.add.length, "each add line once");
    assert.ok(!WORDS.add.some((w) => /undefined|NaN|^\s|\s$|\s{2}/.test(w)));
  });
});

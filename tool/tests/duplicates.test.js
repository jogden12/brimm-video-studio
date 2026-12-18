// The rules a video in the drop folder and the episodes in Episodes share (duplicates.js, plan L2 Task 0): one walk over Episodes, the one
// rule that holds an answered video as a session, and the record files of a folder. Each test has a made-up root and home of its own
// (episodes.js setup); nothing here touches the real home, Downloads or Dropbox.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { contextFor, episodeAtForTest } from "../edit.js";
import { recordFile } from "../episode.js";
import { linksOf } from "../finish.js";
import { episodeFolders, recordFilesIn, sessionHoldOf } from "../duplicates.js";
import { setup, episodeAs } from "./episodes.js";
import { idOf, manyVideos } from "./library-world.js";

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

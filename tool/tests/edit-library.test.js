// The library window's engine (spec 2026-12-16, L1): `edit.js library`, and the guide pass it is built on. Each test has a made-up root
// and home of its own (episodes.js setup, library-world.js); nothing here touches the real home, Downloads, Dropbox or a program.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { contextFor, guidePass } from "../edit.js";
import { recordFile } from "../episode.js";
import { afterAllNoted } from "../held.js";
import { setup, episodeAs } from "./episodes.js";
import { idOf, manyVideos, snapshotOf, timeGuidePass } from "./library-world.js";
import { watched } from "./watched-fs.js";

describe("300 made-up videos", () => {
  it("the guide pass that library is built on reads them within the loose bound", async () => {
    const t = setup(); manyVideos(t, 300);
    const { ms, code, said } = await timeGuidePass(t);
    assert.equal(code, 0);
    assert.ok(said.includes("Under way:"), said.slice(0, 3).join(" | "));   // a real pass, not NOT_SET_UP
    assert.ok(ms < 5000, `${ms} ms`);   // CI bound; the 1 s budget is measured by library-timing.js
    t.done();
  });
});

const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Mac Studio", on: "Mac Studio", at: "2026-10-20T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: "Mac Studio", account: "a", outcome: "read" });
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null };
/** A client session, answered and marked, as the import and her answer leave one. */
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 21 Oct, 10:00 (Mac Studio)", name: { text: "Session, 2026-10-21", placeholder: false }, session: MARK, imported: { on: "Mac Studio", at: "2026-10-21T10:00:00-05:00" } };
/** This Mac's ctx on the light import, handing off version 2, as `guide` runs it; `over` lays other deps on it, as a stand-in isWhole. */
const ctxOf = (t, over = {}) => contextFor({ ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 }, ...over });
/** A video in this Mac's drop folder, as the import finds one. */
const dropIn = (t, name) => {
  mkdirSync(join(t.root, "Drop", "Mac Studio"), { recursive: true });
  writeFileSync(join(t.root, "Drop", "Mac Studio", name), "video");
};

describe("guidePass: the guide's pass, for the library", () => {
  it("guidePass with note false leaves held/ untouched for a session after all", () => {
    const t = setup();
    const after = episodeAs(t, { id: "e-20261021-d1d1d1", name: "2026-10-21 Group call (Mac Studio)", record: { ...SESSION, session: { ...MARK, emptyRevision: 1 } } });
    const before = [snapshotOf(t.home), snapshotOf(t.root)];
    const pass = guidePass(ctxOf(t), { note: false });
    assert.deepEqual([snapshotOf(t.home), snapshotOf(t.root)], before);
    assert.deepEqual([pass.items.map((item) => item.record.id), afterAllNoted(t.home, after.record.id, 1)], [[after.record.id], false]);
    // The guide's own pass notes it, as it always has: what the test above would have seen.
    guidePass(ctxOf(t));
    assert.equal(afterAllNoted(t.home, after.record.id, 1), true);
    assert.notDeepEqual(snapshotOf(t.home), before[0]);
    t.done();
  });

  it("reads no record that is not whole, and names it arriving", async () => {
    // Every stage of the made-up world: a video waiting for her answer and a session (gated), a plan and its footage part, one handed off and
    // one named (so that `held`, the links, the hand-off and the parts are all read), and a video in the drop folder (which looks for the
    // episode that holds it).
    const t = setup(); manyVideos(t, 10);
    dropIn(t, "New talk.mov");
    const coming = episodeAs(t, { id: "e-20261021-c0c0c0", name: "2026-10-21 Coming (Mac Studio)", record: { ...SESSION, versionOf: idOf(2) } });
    const file = recordFile(coming.folder, 1);
    const isWhole = (path) => path !== file;
    const reads = ["readFileSync", "openSync"];
    const { result, calls } = await watched(() => guidePass(ctxOf(t, { isWhole }), { note: false, whole: true }), { names: reads });
    assert.deepEqual(calls.filter((call) => call.path === file), []);
    assert.deepEqual(result.arriving, [{ name: coming.name, folder: coming.folder }]);
    assert.equal([...result.items.map((item) => item.folder), ...result.skipped.map((s) => s.e.folder)].includes(coming.folder), false);
    assert.ok(result.items.some((item) => item.facts.planned && item.facts.planned.footage), "the plan was given its parts");
    assert.ok(result.drops.some((drop) => drop.name), "the drop folder was read");
    // Without `whole`, the same pass reads it: the watch above would have seen it.
    const again = await watched(() => guidePass(ctxOf(t, { isWhole }), { note: false }), { names: reads });
    assert.ok(again.calls.some((call) => call.path === file));
    assert.deepEqual(again.result.arriving, []);
    t.done();
  });

  it("sets aside a folder any of whose record files is not whole, an older one or a conflicted copy too", () => {
    const t = setup();
    const older = episodeAs(t, { id: "e-20261021-c1c1c1", name: "2026-10-21 Older (Mac Studio)", record: SESSION });
    writeFileSync(recordFile(older.folder, 2), JSON.stringify({ ...older.record, rev: 2 }));
    const copied = episodeAs(t, { id: "e-20261021-c2c2c2", name: "2026-10-21 Copied (Mac Studio)", record: SESSION });
    const copy = join(copied.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-21).json");
    writeFileSync(copy, JSON.stringify(copied.record));
    const whole = episodeAs(t, { id: "e-20261021-c3c3c3", name: "2026-10-21 Whole (Mac Studio)", record: SESSION });
    const isWhole = (path) => path !== recordFile(older.folder, 1) && path !== copy;
    const pass = guidePass(ctxOf(t, { isWhole }), { note: false, whole: true });
    assert.deepEqual(pass.arriving, [older, copied].map(({ name, folder }) => ({ name, folder })).sort((a, b) => (a.name < b.name ? 1 : -1)));
    assert.deepEqual(pass.items.map((item) => item.record.id), [whole.record.id]);
    t.done();
  });

  it("hands back what the guide skips", () => {
    const t = setup(); manyVideos(t, 10);   // the 5th is handed off; the 8th is footage, the 9th left alone and the 10th archived
    // A later version of the 5th, handed off under its id at revision 2: the 5th's own hand-off is then the older.
    const handoff = "final/Talk 5 again.brimm-ops.json";
    const later = episodeAs(t, { id: "e-20261021-a5a5a5", name: "2026-10-21 Talk 5 again (Mac Studio)", record: { kind: "finished", answer: ANSWERED, reading: READ("finished"), name: { text: "Talk 5 again", placeholder: false }, versionOf: idOf(4), finished: { revision: 2, at: "2026-10-21T13:00:00-05:00", on: "Mac Studio", handoff, parts: {} } } });
    mkdirSync(join(later.folder, "final"), { recursive: true });
    writeFileSync(join(later.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: idOf(4), kind: "finished", name: "Talk 5 again" }, main: { file: "Talk 5 again.mov" } }));
    // From before the card: no answer.
    const old = episodeAs(t, { id: "e-20261014-eeeeee", name: "2026-10-14 Old talk (Mac Studio)" });
    // Written by a newer brimm-video, and a record that cannot be read.
    const newer = join(t.root, "Episodes", "2026-10-15 Newer (Mac Studio)");
    mkdirSync(join(newer, "record"), { recursive: true });
    writeFileSync(recordFile(newer, 1), JSON.stringify({ id: "e-20261015-0d0d0d", rev: 1, version: 99 }));
    const broken = join(t.root, "Episodes", "2026-10-16 Broken (Mac Studio)");
    mkdirSync(join(broken, "record"), { recursive: true });
    writeFileSync(recordFile(broken, 1), "{");
    const pass = guidePass(ctxOf(t), { note: false });
    const byWhy = (why) => pass.skipped.filter((s) => s.why === why).map((s) => (s.record ? s.record.id : s.e));
    assert.deepEqual(Object.fromEntries(["archived", "left", "part", "newer", "before-card", "older", "unreadable"].map((why) => [why, byWhy(why)])), {
      archived: [idOf(9)], left: [idOf(8)], part: [idOf(7)], newer: ["e-20261015-0d0d0d"], "before-card": [old.record.id], older: [idOf(4)],
      unreadable: [{ name: "2026-10-16 Broken (Mac Studio)", folder: broken }]
    });
    assert.equal(pass.skipped.length, 7);
    // Each skipped one but the unreadable is given as episodeAt reads it, with its record in force.
    for (const s of pass.skipped.filter((one) => one.why !== "unreadable")) assert.equal(s.e.inForce, s.record, s.why);
    assert.equal(pass.old, 1);
    assert.equal(pass.items.some((item) => item.record && item.record.id === idOf(4)), false);
    assert.equal(pass.items.some((item) => item.record && item.record.id === later.record.id), true);
    t.done();
  });
});

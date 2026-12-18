// The guide (spec 2026-10-25): its one next step for each video under way, in her words. Each test has a root and a home of its own;
// openApp and run are stand-ins, and nothing opens.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { editMain, HELP } from "../edit.js";
import { readGuideNotes, writeGuideNotes, guideFile } from "../guide-note.js";
import { NOT_SET_UP, OPS_APP, dropUnreadable, AIRDROP } from "../guide.js";
import { watched } from "./watched-fs.js";
import { localStamp, readEpisode, recordFile, recordText } from "../episode.js";
import { removeStatusIn, writeStatusIn } from "../importing.js";
import { episodeWork, importingFolder } from "../settings.js";
import { progressFolder, RATES } from "../progress.js";
import { clockAt } from "../unedited.js";
import { writePending, noteSeen } from "../filing.js";
import { pendingFolder } from "../settings.js";
import { lockOf, resultFile } from "../detached.js";
import { ASKING_FILE } from "../reading.js";
import { setup, episodeAs, otherMac } from "./episodes.js";
import { WORDS as LIBRARY_WORDS } from "../library.js";

async function on(deps, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...deps, say: (line) => said.push(line) });
  return { code, said };
}
/** This Mac on the light import, its drop folder switched to Drop, handing off version 2; `over` lays other deps on it. Its settings have the
    app off, so a raw video goes the Final Cut way here, and the guide's Final Cut lines stand (plan PR 10): the HyperFrames way's are
    edit-guide-app.test.js's. */
const light = (t, over = {}) => ({ ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2 }, ...over });
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Mac Studio", on: "Mac Studio", at: "2026-10-20T08:00:00-05:00", private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: "Mac Studio", account: "a", outcome: "read" });
const OFFERS = { spellings: [], answered: { reading: "2026-10-20T08:05:00-05:00", at: "2026-10-20T08:06:00-05:00", on: "Mac Studio", applied: [], left: [] } };
const imported = (time) => ({ imported: { on: "Mac Studio", at: `2026-10-20T${time}:00-05:00` } });
const MAIN = (pushed) => ({ preset: null, cuts: [], texts: [], graphics: [], logo: false, base: null, pushed });
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: "Mac Studio", teachings: null, cleared: null };
const VIDEOS = {
  waiting: { id: "e-20261020-aaaaaa", name: "2026-10-20 Coaching call Jane Doe (Mac Studio)", record: { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null }, label: "Video of 20 Oct, 09:00 (Mac Studio)", ...imported("09:00") } },
  read: { id: "e-20261020-bbbbbb", name: "2026-10-20 Pricing talk (Mac Studio)", record: { kind: "finished", answer: ANSWERED, reading: READ("finished"), name: { text: "Pricing talk", placeholder: false }, ...imported("12:00") } },
  raw: { id: "e-20261020-cccccc", name: "2026-10-20 Morning talk (Mac Studio)", record: { kind: "raw", answer: ANSWERED, reading: READ("raw"), offers: OFFERS, name: { text: "Morning talk", placeholder: false }, main: MAIN([{ v: 0, at: "2026-10-20T08:05:00-05:00", on: "Mac Studio", file: "edit/main.v0.fcpxml", how: "render" }]), ...imported("11:00") } },
  session: { id: "e-20261020-dddddd", name: "2026-10-20 Group call (Mac Studio)", record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 20 Oct, 10:00 (Mac Studio)", name: { text: "Session, 2026-10-20", placeholder: false }, session: MARK, ...imported("10:00") } },
  old1: { id: "e-20261014-eeeeee", name: "2026-10-14 Old talk (Mac Studio)" },
  old2: { id: "e-20261015-ffffff", name: "2026-10-15 Older talk (Mac Studio)" },
  archived: { id: "e-20261016-0a0a0a", name: "2026-10-16 Archived (Mac Studio)", record: { archived: { at: "2026-10-17T09:00:00-05:00" } } },
  left: { id: "e-20261020-0b0b0b", name: "2026-10-20 Left (Mac Studio)", record: { kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null }, label: "Video of 20 Oct, 07:00 (Mac Studio)" } },
  transcript: { id: "e-20261019-0c0c0c", name: "2026-10-19 Team call (Mac Studio)", record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Video of 19 Oct, 10:00 (Mac Studio)", name: { text: "Session, 2026-10-19", placeholder: false }, session: { ...MARK, teachings: "transcript only" }, ...imported("07:30") } }
};
/** A finished video handed off: its record, and its hand-off (version 2) in final/. */
function handedOff(t, { id = "e-20261020-a1a1a1", name = "2026-10-20 Launch talk (Mac Studio)", text = "Launch talk", kind = "finished", revision = 1, under = id, at = "2026-10-20T13:00:00-05:00", over = {} } = {}) {
  const handoff = `final/${text}.brimm-ops.json`;
  const found = episodeAs(t, { id, name, record: { kind, answer: ANSWERED, reading: READ(kind), offers: OFFERS, name: { text, placeholder: false }, finished: { revision, at, on: "Mac Studio", handoff, parts: {} }, ...imported("12:30"), ...over } });
  mkdirSync(join(found.folder, "final"), { recursive: true });
  writeFileSync(join(found.folder, handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision, video: { id: under, kind, name: text }, main: { file: `${text}.mov` } }));
  return found;
}
const DROP_LINE = "Your drop folder: Dropbox › The BRIMM DB › BRIMM Video › Drop › Mac Studio";
const TAKE = '  Launch talk (a1a1a1): In BRIMM Ops: Find the video under "Waiting from Studio" and press its button, such as "Add the episode and take the hand-off". For a video BRIMM Ops already holds, it is "Take the hand-off" or "Take revision N in place of revision M". Dropping the hand-off onto Episodes still works.';
const NO_FIT = 'No video under way fits that. Say "what\'s next?" to see the ones that are.';

describe("guide on a Mac not on the light import", () => {
  it("says only to ask Jason, for every form, ends with 1, and opens, runs and waits for nothing", async () => {
    const t = setup();
    for (const words of [[], ["drop"], ["drop", "zoom"], ["ops"], ["wait"], ["X"], ["X", "done", "taken"], ["X", "finished"], ["X", "show"], ["X", "tell"], ["X", "tell", "2"]]) {
      assert.deepEqual(await on(t.ctx.deps, "guide", ...words), { code: 1, said: [NOT_SET_UP] }, words.join(" "));
    }
    assert.deepEqual([t.opened, t.calls, t.waits], [[], [], []]);
    t.done();
  });
  it("still says it, whatever else it names quietly: the file's import setting alone sets the chat up (L1d)", async () => {
    for (const over of [{ import: "full" }, { dropPath: "/x/Drop" }, { import: "full", dropPath: "/x/Drop" }]) {
      const t = setup();
      assert.deepEqual(await on({ ...t.ctx.deps, settings: { ...t.ctx.settings, ...over } }, "guide"), { code: 1, said: [NOT_SET_UP] }, JSON.stringify(over));
      t.done();
    }
  });
});

describe("guide, from the records", () => {
  it("says the drop folder in Finder words, and that nothing is under way", async () => {
    const t = setup();
    assert.deepEqual(await on(light(t), "guide"), { code: 0, said: [DROP_LINE, "Nothing is under way. To start, put the video in your drop folder."] });
    const laptop = setup({ machine: "Sallie's laptop" });
    const r = await on({ ...laptop.ctx.deps, settings: { ...laptop.ctx.settings, import: "light" } }, "guide");
    assert.equal(r.said[0], "Your drop folder: Dropbox › The BRIMM DB › BRIMM Video › Unedited Video › Sallie's laptop");
    t.done();
    laptop.done();
  });
  it("lists each video under way, waiting for her answer first, then newest first, a gated one by its label, and counts the old ones", async () => {
    const t = setup();
    for (const v of Object.values(VIDEOS)) episodeAs(t, v);
    assert.deepEqual(await on(light(t), "guide"), { code: 0, said: [
      DROP_LINE, "Under way:",
      '  Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.',
      '  Pricing talk (bbbbbb): Claude has read it. Say "what did Claude find?", then answer the spellings card.',
      '  Morning talk (cccccc): This Mac isn\'t set up for HyperFrames yet: ask Jason.',
      "  Session, 2026-10-20 (dddddd): Its teachings cannot be read on this Mac now: ask Jason, or choose the transcript only.",
      "2 videos from before the switch are not guided."
    ] });
    t.done();
  });
  it("gives one video's step by its label, name or short id, says a done one is done, and never repeats words that fit none", async () => {
    const t = setup();
    for (const v of Object.values(VIDEOS)) episodeAs(t, v);
    assert.deepEqual(await on(light(t), "guide", "Video of 20 Oct, 09:00 (Mac Studio)"), { code: 0, said: ['Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.'] });
    assert.equal((await on(light(t), "guide", "Pricing talk")).said[0], 'Pricing talk (bbbbbb): Claude has read it. Say "what did Claude find?", then answer the spellings card.');
    assert.equal((await on(light(t), "guide", "cccccc")).said[0].split(":")[0], "Morning talk (cccccc)");
    assert.deepEqual(await on(light(t), "guide", "Session, 2026-10-19"), { code: 0, said: ["Session, 2026-10-19 (0c0c0c) is done: nothing is left to do for it."] });
    for (const said of ["Coaching call Jane Doe", "2026-10-20 Coaching call Jane Doe (Mac Studio)", "eeeeee"]) assert.deepEqual(await on(light(t), "guide", said), { code: 1, said: [NO_FIT] }, said);
    t.done();
  });
  it("gives a handed-off video's BRIMM Ops step from her note, the one after it, and drops it after 60 days", async () => {
    const t = setup();
    const h = handedOff(t);
    assert.deepEqual((await on(light(t), "guide")).said, [DROP_LINE, "Under way:", TAKE]);
    assert.deepEqual((await on(light(t), "guide", "Launch talk")).said, [TAKE.trim(), 'Then: Press "Write what’s next" and read the "Brief". In "Before posting", pick a title, a thumbnail idea and a subject line. Approve and copy each piece.', "Step: taken"]);
    writeGuideNotes(t.home, { version: 1, handoffs: { [h.record.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    assert.equal((await on(light(t), "guide")).said[2], '  Launch talk (a1a1a1): In BRIMM Ops: Upload it to YouTube Studio with the title, description and chapters. Then tick "Not posted yet" so it says "Posted".');
    const later = light(t, { now: () => Date.parse("2026-12-20T15:00:00-05:00") });
    assert.deepEqual((await on(later, "guide")).said, [DROP_LINE, "Nothing is under way. To start, put the video in your drop folder."]);
    t.done();
  });
  it("lists two versions under one hand-off id once, by the newest hand-off: the page's button for it names both revisions", async () => {
    const t = setup();
    const first = handedOff(t);
    handedOff(t, { id: "e-20261021-a2a2a2", name: "2026-10-21 Launch talk again (Mac Studio)", text: "Launch talk again", revision: 2, under: first.record.id, at: "2026-10-21T13:00:00-05:00", over: { versionOf: first.record.id } });
    writeGuideNotes(t.home, { version: 1, handoffs: { [first.record.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    assert.deepEqual((await on(light(t), "guide")).said, [DROP_LINE, "Under way:", '  Launch talk again (a2a2a2): In BRIMM Ops: Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".']);
    t.done();
  });
  it("sends her on to the page's Reels card for a newer revision when her note is at the cascade, a raw episode's online-only words last, and leaves nothing under way once it is noted", async () => {
    const TAKE_AGAIN = 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".';
    const REELS = 'Then press "Write the Reels’ post text" under "Spreading it".';
    const ONLINE = 'Once Dropbox shows the episode\'s folder is up to date, Control-click it in Finder and choose "Make online-only".';
    // The Reels of a video her editor finished come later, as a newer revision, after every step is noted; a raw episode's go with its main video.
    for (const [kind, says] of [["finished", `${TAKE_AGAIN} ${REELS}`], ["raw", `${TAKE_AGAIN} ${REELS} ${ONLINE}`]]) {
      const t = setup();
      const first = handedOff(t, { kind });
      handedOff(t, { id: "e-20261021-a2a2a2", name: "2026-10-21 Launch talk again (Mac Studio)", text: "Launch talk again", kind, revision: 2, under: first.record.id, at: "2026-10-21T13:00:00-05:00", over: { versionOf: first.record.id } });
      const noted = (step, revision) => ({ version: 1, handoffs: { [first.record.id]: { kind: "episode", step, revision, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
      writeGuideNotes(t.home, noted("cascade", 1));
      assert.deepEqual((await on(light(t), "guide")).said, [DROP_LINE, "Under way:", `  Launch talk again (a2a2a2): In BRIMM Ops: ${says}`], kind);
      assert.deepEqual((await on(light(t), "guide", "Launch talk again")).said, [`Launch talk again (a2a2a2): In BRIMM Ops: ${says}`, "Then: that is the last step.", "Step: taken"], kind);
      // Noted, the take is the last step: the note stays at the cascade, at revision 2, and nothing is left under way.
      assert.deepEqual(await on(light(t), "guide", "Launch talk again", "done", "taken"), { code: 0, said: ["Noted: Launch talk again (a2a2a2), taken.", "Launch talk again (a2a2a2) is done: nothing is left to do for it."] }, kind);
      assert.deepEqual(readGuideNotes(t.home).handoffs, { [first.record.id]: { kind: "episode", step: "cascade", revision: 2, at: localStamp(new Date(t.now())) } }, kind);
      assert.deepEqual((await on(light(t), "guide")).said, [DROP_LINE, "Nothing is under way. To start, put the video in your drop folder."], kind);
      // With her note at the step before it, the take is the page's button alone, and the cascade step, still to come, is what follows.
      writeGuideNotes(t.home, noted("live", 1));
      const live = await on(light(t), "guide", "Launch talk again");
      assert.equal(live.said[0], `Launch talk again (a2a2a2): In BRIMM Ops: ${kind === "raw" ? `${TAKE_AGAIN} ${ONLINE}` : TAKE_AGAIN}`, kind);
      assert.match(live.said[1], /^Then: Press "Write what’s next"\. .* Its Reels' post text is written with the cascade: approve it under "Spreading it"\.$/, kind);
      t.done();
    }
  });
  it("still lists an older version held as a session when the newer one's hand-off goes out under its id, by its label, and finds it only by its label or id", async () => {
    const t = setup();
    const label = "Video of 20 Oct, 12:30 (Mac Studio)";
    const older = handedOff(t, { over: { label } });
    // Its newer version, a session after all: the empty revision goes out under the older one's id, which is held as a session.
    const rel = "final/Session, 2026-10-20.brimm-ops.json";
    const newer = episodeAs(t, { id: "e-20261020-a2a2a2", name: "2026-10-20 Launch talk again (Mac Studio)", record: { ...VIDEOS.session.record, versionOf: older.record.id, session: { ...MARK, emptyRevision: 2 }, finished: { revision: 2, at: "2026-10-20T14:00:00-05:00", on: "Mac Studio", handoff: rel, parts: {} }, ...imported("13:30") } });
    mkdirSync(join(newer.folder, "final"), { recursive: true });
    writeFileSync(join(newer.folder, rel), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: older.record.id, kind: "session", name: "Session, 2026-10-20" } }));
    const held = `${label} (a1a1a1): One of its other versions is a client or group session. Say "it was a session after all" for this one too.`;
    assert.deepEqual(await on(light(t), "guide"), { code: 0, said: [
      DROP_LINE, "Under way:",
      '  Session, 2026-10-20 (a2a2a2): In BRIMM Ops: Find the session under "Waiting from Studio", press "Open it in the Principles library", then "Withdraw the words and take the session". Then delete every backup you saved from "About" before now, and tell Jason.',
      `  ${held}`
    ] });
    for (const said of [label, "a1a1a1"]) assert.deepEqual(await on(light(t), "guide", said), { code: 0, said: [held] }, said);
    // Never by its name or its folder's, which may be its file's.
    for (const said of ["Launch talk", older.name]) assert.deepEqual(await on(light(t), "guide", said), { code: 1, said: [NO_FIT] }, said);
    t.done();
  });
  it("reads a hand-off of a kind BRIMM Video Studio never writes from the record, and does not stop at it", async () => {
    const t = setup();
    const h = handedOff(t);
    writeFileSync(join(h.folder, "final/Launch talk.brimm-ops.json"), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 1, video: { id: h.record.id, kind: "film", name: "Launch talk" } }));
    assert.deepEqual(await on(light(t), "guide"), { code: 0, said: [DROP_LINE, "Under way:", TAKE] });
    t.done();
  });
  it("says a video open, or being answered, on the other Mac is on that Mac; and her note on this Mac does not follow a video there", async () => {
    const t = setup();
    const away = { by: "Sallie's laptop", since: "2026-10-20T12:05:00-05:00" };
    episodeAs(t, { ...VIDEOS.read, record: { ...VIDEOS.read.record, editing: away } });
    episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, editing: away } });
    assert.equal((await on(light(t), "guide", "Pricing talk")).said[0], "Pricing talk (bbbbbb): It is open on Sallie's laptop. Carry on there.");
    assert.equal((await on(light(t), "guide", "Video of 20 Oct, 09:00 (Mac Studio)")).said[0], "Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is being answered on Sallie's laptop. Carry on there.");
    const h = handedOff(t);
    writeGuideNotes(t.home, { version: 1, handoffs: { [h.record.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    assert.equal((await on(light(t), "guide", "Launch talk")).said.at(-1), "Step: posted");
    // Her laptop: the same root, a home of its own (otherMac), on the light import. The Mac Studio's note is not read there.
    const laptop = otherMac(t);
    const there = { ...laptop.deps, settings: { ...laptop.settings, import: "light", drop: "Drop", handoffVersion: 2 } };
    assert.equal((await on(there, "guide", "Launch talk")).said.at(-1), "Step: taken");
    t.done();
  });
  it("says when Claude starts reading a raw video, once the import has checked its copies, and when its rough cut is ready, from this Mac's speeds; and that Claude is reading it once Claude is at work", async () => {
    const t = setup();
    const found = episodeAs(t, { id: "e-20261020-c2c2c2", name: "2026-10-20 Long talk (Mac Studio)", record: { kind: "raw", answer: ANSWERED, name: { text: "Long talk", placeholder: false }, video: { file: "Long talk.mov", bytes: 5, seconds: 2400, recorded: "2026-10-20", recordedFrom: "import" }, main: MAIN([]), ...imported("10:30") } });
    writePending(t.home, { version: 1, id: found.record.id, name: found.name, folder: found.folder, video: "Long talk.mov", bytes: 5, seconds: 2400, drop: "/drop", work: "/work", entries: [], lastCopy: t.now() - 5 * 60 * 1000, root: t.root, machine: "Mac Studio", planTxt: "x.txt" });
    // The other Mac's import of the video is at work: its check is not this Mac's to keep in step, so the reading waits for it.
    writeStatusIn(importingFolder(t.root), { version: 1, machine: "Sallie's laptop", pid: 7, import: "k3j9x", video: "Long talk.mov", bytes: 5, seconds: 2400, step: "Importing", at: new Date(t.now()).toISOString() }, (to, text) => writeFileSync(to, text));
    const due = t.now() + 10 * 60 * 1000;
    const STARTS = `Long talk (c2c2c2): Claude starts reading it about ${clockAt(due)}, once the import has checked its copies.`;
    const ROUGH = `Its rough cut is ready about ${clockAt(due + 1032 * 1000)}.`;
    const NOTICE = "A notice comes when it is done.";
    // No speed measured yet: the time it starts alone.
    assert.deepEqual((await on(light(t), "guide", "Long talk")).said, [`${STARTS} ${NOTICE}`]);
    mkdirSync(progressFolder(t.home), { recursive: true });
    writeFileSync(join(progressFolder(t.home), RATES), JSON.stringify({ "Asking Claude": 0.31, "Making the rough cut": 0.12 }));
    assert.deepEqual((await on(light(t), "guide", "Long talk")).said, [`${STARTS} ${ROUGH} ${NOTICE}`]);
    // Her answer started its reading, which waits for the check: the same times, not "Claude is reading it".
    mkdirSync(dirname(lockOf(t.home, found.name)), { recursive: true });
    writeFileSync(lockOf(t.home, found.name), JSON.stringify({ pid: 777, command: "read" }));
    const reading = light(t, { alive: (pid) => pid === 777 });
    assert.deepEqual((await on(reading, "guide", "Long talk")).said, [`${STARTS} ${ROUGH} ${NOTICE}`]);
    // Only this Mac's own check is left to come (R1c): the reading started at once and keeps it in step, so it is "reading". Its run keeps no
    // moment it first asked Claude (reading.js ASKING_FILE), so no time is given (the time left of a reading at work is the next test's but one).
    const READING = 'Long talk (c2c2c2): Claude is reading it. A notice comes when it is done; then say "what did Claude find?".';
    removeStatusIn(importingFolder(t.root), "Long talk.mov", "Sallie's laptop", "k3j9x");
    assert.deepEqual((await on(reading, "guide", "Long talk")).said, [READING]);
    // The check made, Claude is at work: "reading" still.
    rmSync(join(pendingFolder(t.home), `${found.record.id}.json`));
    assert.deepEqual((await on(reading, "guide", "Long talk")).said, [READING]);
    t.done();
  });
  it("says Claude starts reading a raw video now when its late check is overdue, never at a time gone by, and its rough cut to the nearest minute", async () => {
    const t = setup();
    const found = episodeAs(t, { id: "e-20261020-c2c2c2", name: "2026-10-20 Long talk (Mac Studio)", record: { kind: "raw", answer: ANSWERED, name: { text: "Long talk", placeholder: false }, video: { file: "Long talk.mov", bytes: 5, seconds: 2400, recorded: "2026-10-20", recordedFrom: "import" }, main: MAIN([]), ...imported("10:30") } });
    writePending(t.home, { version: 1, id: found.record.id, name: found.name, folder: found.folder, video: "Long talk.mov", bytes: 5, seconds: 2400, drop: "/drop", work: "/work", entries: [], lastCopy: t.now() - 60 * 60 * 1000, root: t.root, machine: "Mac Studio", planTxt: "x.txt" });
    writeStatusIn(importingFolder(t.root), { version: 1, machine: "Sallie's laptop", pid: 7, import: "k3j9x", video: "Long talk.mov", bytes: 5, seconds: 2400, step: "Importing", at: new Date(t.now()).toISOString() }, (to, text) => writeFileSync(to, text));
    mkdirSync(progressFolder(t.home), { recursive: true });
    writeFileSync(join(progressFolder(t.home), RATES), JSON.stringify({ "Asking Claude": 0.31, "Making the rough cut": 0.12 }));
    const STARTS = `Long talk (c2c2c2): Claude starts reading it about ${clockAt(t.now())}, once the import has checked its copies.`;
    const NOTICE = "A notice comes when it is done.";
    assert.deepEqual((await on(light(t), "guide", "Long talk")).said, [`${STARTS} Its rough cut is ready about ${clockAt(t.now() + 1032 * 1000)}. ${NOTICE}`]);
    // At 15:00:40 the rough cut is due at 15:17:52: about 15:18. When Claude starts is a due time, said as the clock shows it.
    const later = light(t, { now: () => t.now() + 40000 });
    assert.deepEqual((await on(later, "guide", "Long talk")).said, [`${STARTS} Its rough cut is ready about ${clockAt(t.now() + 18 * 60000)}. ${NOTICE}`]);
    t.done();
  });
  it("gives the time left of Claude's reading at work, from when its run first asked Claude and this Mac's speed; says when it is taking longer than usual; and no time with no speed, before Claude is asked, for a mark another run left, for a time after now, or for a session", async () => {
    const t = setup();
    const clip = episodeAs(t, { id: "e-20261020-c3c3c3", name: "2026-10-20 Studio tour (Mac Studio)", record: { kind: "short video", answer: ANSWERED, name: { text: "Studio tour", placeholder: false }, video: { file: "Studio tour.mov", bytes: 5, seconds: 600, recorded: "2026-10-20", recordedFrom: "import" }, ...imported("10:30") } });
    const raw = episodeAs(t, { id: "e-20261020-c4c4c4", name: "2026-10-20 Long talk (Mac Studio)", record: { kind: "raw", answer: ANSWERED, name: { text: "Long talk", placeholder: false }, video: { file: "Long talk.mov", bytes: 5, seconds: 600, recorded: "2026-10-20", recordedFrom: "import" }, main: MAIN([]), ...imported("10:45") } });
    const session = episodeAs(t, { ...VIDEOS.session, record: { ...VIDEOS.session.record, session: { ...MARK, teachings: "asked", asked: "2026-10-20T09:00:00-05:00" }, video: { file: "Group call.mov", bytes: 5, seconds: 600, recorded: "2026-10-20", recordedFrom: "import" } } });
    // Each reading's run holds its episode's lock, taken just now: under a minute old, it holds while its process is alive, however long ago
    // this Mac started (detached.js holdsLock). Its number is one no Mac gives a process. Beside its result, the run keeps the moment it
    // first asked Claude (reading.js ASKING_FILE), `ago` seconds before the guide's now, with the nonce of the lock it holds.
    const now = t.now();
    const held = (found) => {
      const lock = lockOf(t.home, found.name);
      mkdirSync(dirname(lock), { recursive: true });
      writeFileSync(lock, JSON.stringify({ pid: 999999, command: "read", nonce: "n" }));
    };
    const asked = (found, ago, nonce = "n") => {
      held(found);
      writeFileSync(join(episodeWork(t.home, found.name), ASKING_FILE), JSON.stringify({ version: 1, nonce, at: now - ago * 1000 }));
    };
    const reading = light(t, { alive: (pid) => pid === 999999, now: () => now });
    const CLIP = (left) => `Studio tour (c3c3c3): Claude is reading it${left}. A notice comes when it is done; then say "what did Claude find?".`;
    asked(clip, 60);
    // No speed measured on this Mac: no time.
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP("")]);
    mkdirSync(progressFolder(t.home), { recursive: true });
    writeFileSync(join(progressFolder(t.home), RATES), JSON.stringify({ "Asking Claude": 0.3, "Making the rough cut": 0.12 }));
    // An iPhone clip's reading is Claude's call alone: 0.3 seconds for each of its 600, 180 seconds, of which 60 are gone.
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP(", about 2 minutes left")]);
    // A raw video's runs to its rough cut: 0.3 and 0.12 seconds for each of its 600, 252 seconds, of which 60 are gone.
    asked(raw, 60);
    assert.deepEqual((await on(reading, "guide", "Long talk")).said, ['Long talk (c4c4c4): Claude is reading it, about 3 minutes left. A notice comes when it is done; then say "what did Claude find?".']);
    // Past its 180 seconds by 2 minutes and no more: less than a minute is left of it. A second more, and it is taking longer than usual.
    asked(clip, 300);
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP(", less than a minute left")]);
    asked(clip, 301);
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP(", and it is taking longer than usual")]);
    // A mark another run left (it stopped before it could take it away) is not this run's: no time.
    asked(clip, 60, "an earlier run's");
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP("")]);
    // Its run is at work, but has not asked Claude yet: no time.
    rmSync(join(episodeWork(t.home, clip.name), ASKING_FILE));
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP("")]);
    // A moment after now (this Mac's clock was set back since): how long it has taken is not known, so no time.
    asked(clip, -120);
    assert.deepEqual((await on(reading, "guide", "Studio tour")).said, [CLIP("")]);
    // A session's reading is of its teachings, and is not timed: its words are as they were.
    asked(session, 60);
    assert.deepEqual((await on(reading, "guide", "Session, 2026-10-20")).said, ['Session, 2026-10-20 (dddddd): Claude is reading its teachings. A notice comes when it is done; then say "what did Claude find?".']);
    t.done();
  });
  it("gives a video that was a session after all its withdrawal on Principles first, whatever her note says, and then the session's own step", async () => {
    const t = setup();
    const rel = "final/Session, 2026-10-20.brimm-ops.json";
    const found = episodeAs(t, { ...VIDEOS.session, record: { ...VIDEOS.session.record, session: { ...MARK, emptyRevision: 2 }, finished: { revision: 2, at: "2026-10-20T13:30:00-05:00", on: "Mac Studio", handoff: rel, parts: {} } } });
    mkdirSync(join(found.folder, "final"), { recursive: true });
    writeFileSync(join(found.folder, rel), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: found.record.id, kind: "session", name: "Session, 2026-10-20" } }));
    writeGuideNotes(t.home, { version: 1, handoffs: { [found.record.id]: { kind: "episode", step: "cascade", revision: 1, at: "2026-10-19T14:00:00-05:00" } }, finished: {} });
    assert.deepEqual((await on(light(t), "guide", "Session, 2026-10-20")).said, [
      'Session, 2026-10-20 (dddddd): In BRIMM Ops: Find the session under "Waiting from Studio", press "Open it in the Principles library", then "Withdraw the words and take the session". Then delete every backup you saved from "About" before now, and tell Jason.',
      "Then: Its teachings cannot be read on this Mac now: ask Jason, or choose the transcript only.",
      "Step: withdrawn"
    ]);
    t.done();
  });
});

const writeText = (to, text) => writeFileSync(to, text);
const dropIn = (t, mac, name, text = "video") => {
  const dir = join(t.root, "Drop", mac);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), text);
};
const statusOf = (t, over) => writeStatusIn(importingFolder(t.root), { version: 1, machine: "Mac Studio", pid: 1, bytes: 5, seconds: null, step: "Reading the sound", at: "2026-10-20T14:58:00-05:00", ...over }, writeText);

describe("guide, from the drop folders", () => {
  it("names each video waiting there by its label or what it is, says its step, and leaves out one an episode holds", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    dropIn(t, "Mac Studio", "Second.mov");
    statusOf(t, { import: "a1", video: "Second.mov", step: "Writing the transcript", label: "Video of 20 Oct, 14:58 (Mac Studio)", pid: 4242 });
    mkdirSync(progressFolder(t.home), { recursive: true });
    writeFileSync(join(progressFolder(t.home), "4242.json"), JSON.stringify({ version: 1, pid: 4242, video: "Video of 20 Oct, 14:58 (Mac Studio)", step: "Writing the transcript", n: 2, of: 4, percent: 40, left: 180, total: 360, detail: "", started: 0, updated: t.now() }));
    dropIn(t, "Mac Studio", "Third.mov");
    statusOf(t, { import: "a2", video: "Third.mov", label: "Video of 20 Oct, 14:00 (Mac Studio)", at: "2026-10-20T14:00:00-05:00", failed: "the sound could not be read" });
    dropIn(t, "Mac Studio", "GMT20261020-140000_Recording.mp4");
    statusOf(t, { import: "a3", video: "GMT20261020-140000_Recording.mp4", label: "GMT20261020-140000_Recording", step: "Held", held: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer." });
    dropIn(t, "Sallie's laptop", "Other.mov", "other video");
    dropIn(t, "Mac Studio", "Filed.mov");
    statusOf(t, { import: "a4", video: "Filed.mov", step: "Waiting for its late check" });
    episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, video: { file: "Filed.mov", bytes: 5, seconds: 120, recorded: "2026-10-20", recordedFrom: "import" } } });
    const r = await on(light(t, { alive: (pid) => pid === 4242 }), "guide");
    assert.equal(r.code, 0);
    assert.deepEqual(r.said.slice(0, 3), [DROP_LINE, "Under way:", '  Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.']);
    assert.deepEqual(r.said.slice(3).sort(), [
      '  A video of 11 bytes: It is in the drop folder of Sallie\'s laptop. Wait for the "Ready" notice on that Mac.',
      '  A video of 5 bytes: It is coming into your drop folder. Wait for the "Ready" notice.',
      "  GMT20261020-140000_Recording: It is a Zoom download, and those go in Dropbox › The BRIMM DB › BRIMM VIDEO Transfer › Zoom Video Transfer. Move it there in Finder.",
      '  Video of 20 Oct, 14:00 (Mac Studio): Its import did not finish. Say "try it again".',
      `  Video of 20 Oct, 14:58 (Mac Studio): It is being imported, at writing the transcript, about 6 minutes left in all. Ready about ${clockAt(t.now() + 360000)}. Wait for the "Ready" notice.`
    ]);
    assert.doesNotMatch(r.said.join("\n"), /Jane|Client|Second|Third|Other|Filed|\.mov|\.mp4/);
    t.done();
  });
  it("says a video being imported, or whose import did not finish, on the other Mac is on that Mac, with no time left from this Mac's panel", async () => {
    const t = setup();
    dropIn(t, "Sallie's laptop", "Other.mov", "other video");
    statusOf(t, { import: "c1", machine: "Sallie's laptop", video: "Other.mov", bytes: 11, step: "Writing the transcript", label: "Video of 20 Oct, 14:50 (Sallie's laptop)", pid: 4343 });
    // A run in this Mac's panel under the same label, alive: its time is this Mac's, never the other Mac's video's.
    mkdirSync(progressFolder(t.home), { recursive: true });
    writeFileSync(join(progressFolder(t.home), "4343.json"), JSON.stringify({ version: 1, pid: 4343, video: "Video of 20 Oct, 14:50 (Sallie's laptop)", step: "Writing the transcript", n: 2, of: 4, percent: 40, left: 180, total: 360, detail: "", started: 0, updated: t.now() }));
    dropIn(t, "Sallie's laptop", "Another.mov", "other video");
    statusOf(t, { import: "c2", machine: "Sallie's laptop", video: "Another.mov", bytes: 11, label: "Video of 20 Oct, 14:40 (Sallie's laptop)", at: "2026-10-20T14:40:00-05:00", failed: "the sound could not be read" });
    const r = await on(light(t, { alive: (pid) => pid === 4343 }), "guide");
    assert.equal(r.code, 0);
    assert.deepEqual(r.said.slice(2).sort(), [
      "  Video of 20 Oct, 14:40 (Sallie's laptop): Its import did not finish on Sallie's laptop. Say \"try it again\" on that Mac.",
      "  Video of 20 Oct, 14:50 (Sallie's laptop): It is being imported on Sallie's laptop, at writing the transcript. Wait for the \"Ready\" notice on that Mac."
    ]);
    assert.doesNotMatch(r.said.join("\n"), /Other|Another|\.mov|minute/);
    assert.doesNotMatch(r.said.join("\n"), /Ready about/);
    t.done();
  });
  it("says when a video importing on this Mac should be ready: by the time left in all, or on its last step by that step's, and gives no time while a later step's speed is not known", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    statusOf(t, { import: "d1", video: "Client Jane.mov", step: "Filing", label: "Video of 20 Oct, 14:58 (Mac Studio)", pid: 4242 });
    mkdirSync(progressFolder(t.home), { recursive: true });
    const run = (over) => writeFileSync(join(progressFolder(t.home), "4242.json"), JSON.stringify({ version: 1, pid: 4242, video: "Video of 20 Oct, 14:58 (Mac Studio)", step: "Filing", n: 4, of: 4, percent: 50, left: 120, total: null, detail: "", started: 0, updated: t.now(), ...over }));
    const deps = light(t, { alive: (pid) => pid === 4242 });
    run({});
    assert.equal((await on(deps, "guide")).said[2], `  Video of 20 Oct, 14:58 (Mac Studio): It is being imported, at filing, about 2 minutes left of this step. Ready about ${clockAt(t.now() + 120000)}. Wait for the "Ready" notice.`);
    run({ n: 2 });
    assert.equal((await on(deps, "guide")).said[2], '  Video of 20 Oct, 14:58 (Mac Studio): It is being imported, at filing, about 2 minutes left of this step. Wait for the "Ready" notice.');
    t.done();
  });
  it("takes an import's times as of when the panel last wrote its run, says none that has run out, and rounds when it is ready to the nearest minute", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    statusOf(t, { import: "d2", video: "Client Jane.mov", step: "Writing the transcript", label: "Video of 20 Oct, 14:58 (Mac Studio)", pid: 4242 });
    mkdirSync(progressFolder(t.home), { recursive: true });
    // The panel writes a run when a step starts and as its percent moves, and the transcript's step gives no percent.
    const run = (over) => writeFileSync(join(progressFolder(t.home), "4242.json"), JSON.stringify({ version: 1, pid: 4242, video: "Video of 20 Oct, 14:58 (Mac Studio)", step: "Writing the transcript", n: 2, of: 4, percent: null, left: null, total: 360, detail: "", started: 0, updated: t.now(), ...over }));
    const AT = "  Video of 20 Oct, 14:58 (Mac Studio): It is being imported, at writing the transcript";
    const WAIT = 'Wait for the "Ready" notice.';
    const deps = light(t, { alive: (pid) => pid === 4242 });
    // Written 3 minutes ago with 6 minutes left in all: 3 minutes are left now.
    run({ updated: t.now() - 180000 });
    assert.equal((await on(deps, "guide")).said[2], `${AT}, about 3 minutes left in all. Ready about ${clockAt(t.now() + 180000)}. ${WAIT}`);
    // Written longer ago than the times it gave: none is said.
    run({ updated: t.now() - 400000, left: 180 });
    assert.equal((await on(deps, "guide")).said[2], `${AT}. ${WAIT}`);
    // At 15:00:10, 5 and a half minutes left: about 6 minutes, and ready about 15:06, never 15:05.
    run({ updated: t.now() + 10000, total: 330 });
    const later = light(t, { alive: (pid) => pid === 4242, now: () => t.now() + 10000 });
    assert.equal((await on(later, "guide")).said[2], `${AT}, about 6 minutes left in all. Ready about ${clockAt(t.now() + 6 * 60000)}. ${WAIT}`);
    t.done();
  });
  // Not in the plan's tests: the other ways an import does not finish, and the size a running import or a hold is taken at.
  it("says an import that stopped, or whose late check found a problem, did not finish, and takes a running import or a hold of another size for another recording", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Stopped.mov");
    statusOf(t, { import: "b1", video: "Stopped.mov", label: "Video of 20 Oct, 13:00 (Mac Studio)", at: "2026-10-20T13:00:00-05:00" });
    dropIn(t, "Mac Studio", "Checked.mov");
    statusOf(t, { import: "b2", video: "Checked.mov", label: "Video of 20 Oct, 12:00 (Mac Studio)", step: "Waiting for its late check", problem: "a copy did not match" });
    // Dropped again under the same name, longer: the import and the hold were of the first, and give it no label.
    dropIn(t, "Mac Studio", "Again.mov", "a longer video");
    statusOf(t, { import: "b3", video: "Again.mov", label: "Video of 20 Oct, 14:30 (Mac Studio)", step: "Writing the transcript" });
    dropIn(t, "Mac Studio", "GMT20261020-150000_Recording.mp4", "a longer video");
    statusOf(t, { import: "b4", video: "GMT20261020-150000_Recording.mp4", label: "GMT20261020-150000_Recording", step: "Held", held: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer." });
    const r = await on(light(t), "guide");
    assert.equal(r.code, 0);
    assert.deepEqual(r.said.slice(2).sort(), [
      '  A Zoom download of 14 bytes: It is coming into your drop folder. Wait for the "Ready" notice.',
      '  A video of 14 bytes: It is coming into your drop folder. Wait for the "Ready" notice.',
      '  Video of 20 Oct, 12:00 (Mac Studio): Its import did not finish. Say "try it again".',
      '  Video of 20 Oct, 13:00 (Mac Studio): Its import did not finish. Say "try it again".'
    ]);
    t.done();
  });
  it("leaves out a copy the import holds by its size and length, as it leaves out one an episode holds under its own name", async () => {
    const t = setup();
    const ALREADY = "already imported as 2026-10-20 Coaching call Jane Doe (Mac Studio). It stays in the drop folder for you to delete.";
    // A copy found by its size and its length whatever its name (spec 5.9): the import held it, and its status says it is a duplicate.
    dropIn(t, "Mac Studio", "Renamed copy.mov");
    statusOf(t, { import: "d1", video: "Renamed copy.mov", label: "Video of 20 Oct, 14:40 (Mac Studio)", step: "Held", held: ALREADY, duplicate: true });
    // A copy under its own name, held by its episode.
    dropIn(t, "Mac Studio", "Filed.mov");
    episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, video: { file: "Filed.mov", bytes: 5, seconds: 120, recorded: "2026-10-20", recordedFrom: "import" } } });
    // A Zoom download held by its status, which is no copy: still said.
    dropIn(t, "Mac Studio", "GMT20261020-140000_Recording.mp4");
    statusOf(t, { import: "d2", video: "GMT20261020-140000_Recording.mp4", label: "GMT20261020-140000_Recording", step: "Held", held: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer." });
    // Dropped again under the copy's name, longer: the hold was of the first, so this one is another recording, coming in.
    dropIn(t, "Mac Studio", "Grown copy.mov", "a longer video");
    statusOf(t, { import: "d3", video: "Grown copy.mov", label: "Video of 20 Oct, 14:45 (Mac Studio)", step: "Held", held: ALREADY, duplicate: true });
    const r = await on(light(t), "guide");
    assert.equal(r.code, 0);
    assert.deepEqual(r.said.slice(0, 3), [DROP_LINE, "Under way:", '  Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.']);
    assert.deepEqual(r.said.slice(3).sort(), [
      '  A video of 14 bytes: It is coming into your drop folder. Wait for the "Ready" notice.',
      "  GMT20261020-140000_Recording: It is a Zoom download, and those go in Dropbox › The BRIMM DB › BRIMM VIDEO Transfer › Zoom Video Transfer. Move it there in Finder."
    ]);
    assert.doesNotMatch(r.said.join("\n"), /Renamed|Filed|14:40|already imported/);
    t.done();
  });
  it("tells apart two videos of one size with no label yet by when they came, and finds each by its name", async () => {
    const t = setup();
    const dir = join(t.root, "Drop", "Mac Studio");
    dropIn(t, "Mac Studio", "Client Jane.mov");
    noteSeen(t.home, dir, Date.parse("2026-10-20T14:50:00-05:00"));
    dropIn(t, "Mac Studio", "Client John.mov");
    noteSeen(t.home, dir, Date.parse("2026-10-20T14:55:00-05:00"));
    const first = `A video of 5 bytes that came at ${clockAt(Date.parse("2026-10-20T14:50:00-05:00"))}`;
    const second = `A video of 5 bytes that came at ${clockAt(Date.parse("2026-10-20T14:55:00-05:00"))}`;
    const COMING_IN = 'It is coming into your drop folder. Wait for the "Ready" notice.';
    const r = await on(light(t), "guide");
    assert.deepEqual(r.said.slice(2), [`  ${second}: ${COMING_IN}`, `  ${first}: ${COMING_IN}`]);
    assert.doesNotMatch(r.said.join("\n"), /Jane|John|Client|\.mov/);
    assert.deepEqual(await on(light(t), "guide", first), { code: 0, said: [`${first}: ${COMING_IN}`] });
    t.done();
  });
});

describe("guide opens a folder, the page, or a file's place in Finder", () => {
  it("opens this Mac's drop folder in Finder and says its Finder words, or why not", async () => {
    const t = setup();
    assert.deepEqual(await on(light(t), "guide", "drop"), { code: 1, said: ["Your drop folder is not there: ask Jason."] });
    mkdirSync(join(t.root, "Drop", "Mac Studio"), { recursive: true });
    assert.deepEqual(await on(light(t), "guide", "drop"), { code: 0, said: ["Opened your drop folder in Finder: Dropbox › The BRIMM DB › BRIMM Video › Drop › Mac Studio."] });
    assert.deepEqual(t.opened, [["Finder", join(t.root, "Drop", "Mac Studio")]]);
    const broken = light(t, { openApp: () => { throw new Error("Finder could not be opened (/x/y)"); } });
    assert.deepEqual(await on(broken, "guide", "drop"), { code: 1, said: ["Finder could not open your drop folder. Say it again. If it says this again, tell Jason."] });
    t.done();
  });
  it("opens a drop folder this Mac picked, says it in Finder's words in the overview, and looks in that folder alone (Phase 3, L1)", async () => {
    const t = setup();
    const picked = join(t.home, "BRIMM Video Work", "Drop");
    const own = () => ({ ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2, dropPath: picked } });
    const WORDS = "BRIMM Video Work › Drop, in your home folder";
    assert.deepEqual(await on(own(), "guide", "drop"), { code: 1, said: ["Your drop folder is not there: ask Jason."] });
    mkdirSync(picked, { recursive: true });
    assert.deepEqual(await on(own(), "guide", "drop"), { code: 0, said: [`Opened your drop folder in Finder: ${WORDS}.`] });
    assert.deepEqual(t.opened, [["Finder", picked]]);
    // A video in her laptop's folder in Dropbox is not looked for here; one in the picked folder is.
    mkdirSync(join(t.root, "Drop", "Sallie's laptop"), { recursive: true });
    writeFileSync(join(t.root, "Drop", "Sallie's laptop", "Theirs.mov"), "video");
    assert.deepEqual((await on(own(), "guide")).said, [`Your drop folder: ${WORDS}`, "Nothing is under way. To start, put the video in your drop folder.", AIRDROP]);
    writeFileSync(join(picked, "Mine.mov"), "video");
    const r = await on(own(), "guide");
    assert.equal(r.said[0], `Your drop folder: ${WORDS}`);
    assert.deepEqual(r.said.slice(2), ['  A video of 5 bytes: It is coming into your drop folder. Wait for the "Ready" notice.']);
    t.done();
  });
  it("says when this Mac does not let it look in its drop folder, in the overview and in episodes, on a Mac with a drop folder of its own and on one whose drop folder is in Dropbox, and lists nothing from that folder; another Mac's folder, one not there, or one its own permissions shut, is passed over as before (L1c, finding 6)", async () => {
    const t = setup();
    const picked = join(t.home, "Desktop", "Drop");
    mkdirSync(picked, { recursive: true });
    writeFileSync(join(picked, "Mine.mov"), "video");
    const WORDS = "Desktop › Drop, in your home folder";
    const SAID = dropUnreadable(WORDS);
    const NOTHING = "Nothing is under way. To start, put the video in your drop folder.";
    const shut = (folders, code) => ({ names: ["readdirSync"], deny: (name, path) => (folders.includes(path) ? Object.assign(new Error(`${code}: operation not permitted, scandir '${path}'`), { code }) : null) });
    const own = { ...t.ctx.deps, settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2, dropPath: picked } };
    const run = async (deps, folders, code, ...argv) => (await watched(() => on(deps, ...argv), shut(folders, code))).result;
    let r = await run(own, [picked], "EPERM", "guide");
    assert.deepEqual(r.said, [`Your drop folder: ${WORDS}`, SAID]);
    r = await run(own, [picked], "EPERM", "episodes");
    assert.equal(r.said.filter((l) => l === SAID).length, 1, r.said.join("\n"));
    assert.ok(!r.said.includes("Waiting in the drop folders:"), r.said.join("\n"));
    assert.ok(r.said.indexOf(SAID) < r.said.indexOf("On this Mac:"), r.said.join("\n"));
    // Her chat is told to allow it, not to retry the video: a video that is there stays, and the retry says so too.
    r = await run(own, [picked], "EPERM", "retry", "Mine");
    assert.deepEqual(r, { code: 1, said: [SAID] });
    r = await run(own, [picked], "EACCES", "retry", "Mine");
    assert.deepEqual(r, { code: 1, said: [SAID] });
    // A folder its own permissions shut (EACCES), or one that is not there (ENOENT), is passed over as before.
    for (const code of ["EACCES", "ENOENT"]) {
      r = await run(own, [picked], code, "guide");
      assert.deepEqual(r.said, [`Your drop folder: ${WORDS}`, NOTHING, AIRDROP], code);
      r = await run(own, [picked], code, "episodes");
      assert.ok(!r.said.some((l) => l.startsWith("This Mac does not let")), r.said.join("\n"));
    }
    r = await run(own, [], "EPERM", "guide");
    assert.ok(!r.said.includes(SAID));
    assert.deepEqual(r.said.slice(2), ['  A video of 5 bytes: It is coming into your drop folder. Wait for the "Ready" notice.']);
    // A Mac whose drop folder is in Dropbox: macOS shuts all of Dropbox at once, this Mac's folder first of all.
    mkdirSync(join(t.root, "Drop", "Mac Studio"), { recursive: true });
    mkdirSync(join(t.root, "Drop", "Sallie's laptop"), { recursive: true });
    const all = [join(t.root, "Drop"), join(t.root, "Unedited Video"), join(t.root, "Drop", "Mac Studio"), join(t.root, "Drop", "Sallie's laptop")];
    const dropbox = dropUnreadable("Dropbox › The BRIMM DB › BRIMM Video › Drop › Mac Studio");
    r = await run(light(t), all, "EPERM", "guide");
    assert.deepEqual(r.said, [DROP_LINE, dropbox]);
    r = await run(light(t), all, "EPERM", "episodes");
    assert.equal(r.said.filter((l) => l === dropbox).length, 1, r.said.join("\n"));
    r = await run(light(t), [join(t.root, "Drop", "Sallie's laptop")], "EPERM", "guide");
    assert.deepEqual(r.said, [DROP_LINE, NOTHING]);
    r = await run(light(t), [join(t.root, "Drop", "Sallie's laptop")], "EPERM", "episodes");
    assert.ok(!r.said.some((l) => l.startsWith("This Mac does not let")), r.said.join("\n"));
    t.done();
  });
  it("opens Zoom Video Transfer, beside BRIMM Video, or says to ask Jason", async () => {
    const t = setup();
    assert.deepEqual(await on(light(t), "guide", "drop", "zoom"), { code: 1, said: ["Zoom Video Transfer is not on this Mac: ask Jason."] });
    const zoom = join(dirname(t.root), "BRIMM VIDEO Transfer", "Zoom Video Transfer");
    mkdirSync(zoom, { recursive: true });
    assert.deepEqual(await on(light(t), "guide", "drop", "zoom"), { code: 0, said: ["Opened Zoom Video Transfer in Finder: Dropbox › The BRIMM DB › BRIMM VIDEO Transfer › Zoom Video Transfer."] });
    assert.deepEqual(t.opened, [["Finder", zoom]]);
    t.done();
  });
  it("opens the BRIMM Ops app, a constant, or says where to find it", async () => {
    const t = setup();
    assert.deepEqual(await on(light(t), "guide", "ops"), { code: 0, said: ["Opened BRIMM Ops."] });
    assert.deepEqual(t.calls, [{ cmd: "/usr/bin/open", args: ["-a", OPS_APP] }]);
    assert.deepEqual(await on(light(t, { run: async () => ({ code: 1, stderr: "no" }) }), "guide", "ops"), { code: 1, said: ["BRIMM Ops could not be opened. Open it from your Applications folder. If it is not there, tell Jason."] });
    t.done();
  });
  it("shows in Finder what the step needs: the hand-off, then the video to post; and nothing for a step of BRIMM Video Studio's", async () => {
    const t = setup();
    const h = handedOff(t);
    assert.deepEqual(await on(light(t), "guide", "Launch talk", "show"), { code: 0, said: ["Shown in Finder: the hand-off of Launch talk (a1a1a1)."] });
    writeGuideNotes(t.home, { version: 1, handoffs: { [h.record.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    writeFileSync(join(h.folder, "Talk.mp4"), "the video she dropped");
    assert.deepEqual(await on(light(t), "guide", "Launch talk", "show"), { code: 0, said: ["Shown in Finder: the video of Launch talk (a1a1a1), to post."] });
    assert.deepEqual(t.calls, [{ cmd: "/usr/bin/open", args: ["-R", join(h.folder, "final", "Launch talk.brimm-ops.json")] }, { cmd: "/usr/bin/open", args: ["-R", join(h.folder, "Talk.mp4")] }]);
    const raw = handedOff(t, { id: "e-20261020-a3a3a3", name: "2026-10-20 Raw talk (Mac Studio)", text: "Raw talk", kind: "raw" });
    writeGuideNotes(t.home, { version: 1, handoffs: { [raw.record.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    assert.deepEqual(await on(light(t), "guide", "Raw talk", "show"), { code: 1, said: ["The video of Raw talk (a3a3a3) is not on this Mac: ask Jason."] });
    writeFileSync(join(raw.folder, "final", "Raw talk.mov"), "its Share");
    assert.equal((await on(light(t), "guide", "Raw talk", "show")).code, 0);
    assert.deepEqual(t.calls.at(-1), { cmd: "/usr/bin/open", args: ["-R", join(raw.folder, "final", "Raw talk.mov")] });
    episodeAs(t, VIDEOS.read);
    assert.deepEqual(await on(light(t), "guide", "Pricing talk", "show"), { code: 1, said: ["There is nothing to show in Finder for Pricing talk (bbbbbb) now."] });
    t.done();
  });
  // Not in the plan's tests: a raw hand-off read from the record names no Share, and final/ itself is never shown in its place.
  it("says the video to post is not on this Mac when its hand-off names none", async () => {
    const t = setup();
    const raw = handedOff(t, { id: "e-20261020-a3a3a3", name: "2026-10-20 Raw talk (Mac Studio)", text: "Raw talk", kind: "raw" });
    writeFileSync(join(raw.folder, "final/Raw talk.brimm-ops.json"), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 1, video: { id: raw.record.id, kind: "film", name: "Raw talk" } }));
    writeGuideNotes(t.home, { version: 1, handoffs: { [raw.record.id]: { kind: "episode", step: "kit", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    assert.deepEqual(await on(light(t), "guide", "Raw talk", "show"), { code: 1, said: ["The video of Raw talk (a3a3a3) is not on this Mac: ask Jason."] });
    assert.deepEqual(t.calls, []);
    t.done();
  });
});

// The library window's "Open the drop folder" (library window design 5.1, Appendix A; plan Task 5): `guide drop --json` opens Finder only
// while no video waits in this Mac's own drop folder, since a file there may be named for a client. While one waits it refuses in the
// sidebar box's words, which name no file.
describe("guide drop --json, for the library window", () => {
  const DROP_OPENED = `Opened your drop folder in Finder: ${DROP_LINE.slice("Your drop folder: ".length)}.`;
  /** The one line a `--json` run says, read, with its code. */
  const reply = async (deps, ...argv) => {
    const r = await on(deps, ...argv, "--json");
    assert.equal(r.said.length, 1, r.said.join("\n"));
    return { code: r.code, line: r.said[0], reply: JSON.parse(r.said[0]) };
  };
  it("--json opens the drop folder when nothing but dotfiles is there", async () => {
    const t = setup();
    const drop = join(t.root, "Drop", "Mac Studio");
    mkdirSync(drop, { recursive: true });
    for (const name of [".DS_Store", ".hidden.mov"]) writeFileSync(join(drop, name), "x");
    const r = await reply(light(t), "guide", "drop");
    assert.equal(r.code, 0);
    assert.deepEqual(r.reply, { ok: true, code: 0, words: [DROP_OPENED], ask: null });
    assert.deepEqual(t.opened, [["Finder", drop]]);
    t.done();
  });
  // A download still arriving, a notes file or a folder may be named for a client too: Finder is held back while any entry but a dotfile
  // waits. Only videos are counted as videos; with none, every entry but a dotfile is counted as an item.
  it("--json refuses while a file that is no video, a download still arriving or a folder waits, and opens nothing", async () => {
    const t = setup();
    const drop = join(t.root, "Drop", "Mac Studio");
    mkdirSync(drop, { recursive: true });
    writeFileSync(join(drop, ".DS_Store"), "x");
    writeFileSync(join(drop, "ZZCLIENTZZ.mov.crdownload"), "x");
    let r = await reply(light(t), "guide", "drop");
    assert.deepEqual(r.reply, { ok: false, code: 1, words: ["1 item is waiting in your drop folder."], ask: null });
    assert.doesNotMatch(r.line, /ZZCLIENTZZ/);
    writeFileSync(join(drop, "ZZCLIENTZZ notes.txt"), "x");
    mkdirSync(join(drop, "ZZCLIENTZZ folder"));
    r = await reply(light(t), "guide", "drop");
    assert.deepEqual(r.reply, { ok: false, code: 1, words: ["3 items are waiting in your drop folder."], ask: null });
    assert.doesNotMatch(r.line, /ZZCLIENTZZ/);
    // With a video among them, the videos alone are counted.
    writeFileSync(join(drop, "ZZCLIENTZZ.mov"), "x");
    r = await reply(light(t), "guide", "drop");
    assert.deepEqual(r.reply, { ok: false, code: 1, words: ["1 video is waiting in your drop folder."], ask: null });
    assert.deepEqual([t.opened, t.calls], [[], []]);
    t.done();
  });
  it("--json refuses in the box's words while one or more wait, and opens nothing", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "ZZCLIENTZZ.mov");
    let r = await reply(light(t), "guide", "drop");
    assert.deepEqual(r.reply, { ok: false, code: 1, words: ["1 video is waiting in your drop folder."], ask: null });
    assert.equal(r.code, 1);
    assert.doesNotMatch(r.line, /ZZCLIENTZZ/);
    dropIn(t, "Mac Studio", "ZZCLIENTZZ second.mp4");
    r = await reply(light(t), "guide", "drop");
    assert.deepEqual(r.reply, { ok: false, code: 1, words: ["2 videos are waiting in your drop folder."], ask: null });
    assert.doesNotMatch(r.line, /ZZCLIENTZZ/);
    assert.deepEqual([t.opened, t.calls], [[], []]);
    t.done();
  });
  it("counts a file an episode already holds, and not a file in another Mac's drop folder", async () => {
    const t = setup();
    mkdirSync(join(t.root, "Drop", "Mac Studio"), { recursive: true });
    dropIn(t, "Sallie's laptop", "ZZCLIENTZZ.mov");
    let r = await reply(light(t), "guide", "drop");
    assert.equal(r.reply.ok, true, r.line);
    assert.deepEqual(t.opened, [["Finder", join(t.root, "Drop", "Mac Studio")]]);
    // A file an episode holds, whatever its import state, still waits in the folder Finder would open.
    dropIn(t, "Mac Studio", "Filed.mov");
    statusOf(t, { import: "a4", video: "Filed.mov", step: "Waiting for its late check" });
    episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, video: { file: "Filed.mov", bytes: 5, seconds: 120, recorded: "2026-10-20", recordedFrom: "import" } } });
    r = await reply(light(t), "guide", "drop");
    assert.deepEqual(r.reply.words, ["1 video is waiting in your drop folder."]);
    assert.equal(t.opened.length, 1);
    t.done();
  });
  it("refuses, naming no folder, when this Mac does not let it look in its drop folder", async () => {
    const t = setup();
    const drop = join(t.root, "Drop", "Mac Studio");
    mkdirSync(drop, { recursive: true });
    const shut = { names: ["readdirSync"], deny: (name, path) => (path === drop ? Object.assign(new Error(`EPERM: operation not permitted, scandir '${path}'`), { code: "EPERM" }) : null) };
    const r = (await watched(() => reply(light(t), "guide", "drop"), shut)).result;
    assert.deepEqual(r.reply, { ok: false, code: 1, words: [LIBRARY_WORDS.dropUnreadable], ask: null });
    assert.doesNotMatch(r.line, /Dropbox|The BRIMM DB|Drop ›|Mac Studio|›/);
    assert.deepEqual(t.opened, []);
    t.done();
  });
  it("says its folder is not there when it is not, as before", async () => {
    const t = setup();
    assert.deepEqual((await reply(light(t), "guide", "drop")).reply, { ok: false, code: 1, words: ["Your drop folder is not there: ask Jason."], ask: null });
    assert.deepEqual(t.opened, []);
    t.done();
  });
  it("without --json is unchanged", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "ZZCLIENTZZ.mov");
    assert.deepEqual(await on(light(t), "guide", "drop"), { code: 0, said: [DROP_OPENED] });
    assert.deepEqual(t.opened, [["Finder", join(t.root, "Drop", "Mac Studio")]]);
    t.done();
  });
});

/** Have the clock's wait stand-in do `then` once, on the `n`th wait. */
const onWait = (t, n, then) => {
  let count = 0;
  const wait = t.ctx.deps.wait;
  return async (ms) => {
    await wait(ms);
    if (++count === n) then();
  };
};

describe("guide wait", () => {
  it("waits in steps of 5 seconds until what the guide says changes, then says it", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    const wait = onWait(t, 2, () => statusOf(t, { import: "b1", video: "Client Jane.mov", label: "Video of 20 Oct, 15:00 (Mac Studio)", at: "2026-10-20T15:00:10-05:00" }));
    const r = await on(light(t, { wait }), "guide", "wait");
    assert.deepEqual(r, { code: 0, said: [DROP_LINE, "Under way:", '  Video of 20 Oct, 15:00 (Mac Studio): It is being imported, at reading the sound. Wait for the "Ready" notice.'] });
    assert.deepEqual(t.waits, [5000, 5000]);
    t.done();
  });
  it("gives up after 90 seconds, says nothing changed, and says the guide's lines; the time left or a growing file is no change", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    const wait = onWait(t, 3, () => writeFileSync(join(t.root, "Drop", "Mac Studio", "Client Jane.mov"), "a video, still copying in"));
    const r = await on(light(t, { wait }), "guide", "wait");
    assert.equal(r.code, 0);
    assert.equal(r.said[0], "Nothing has changed in 90 seconds.");
    assert.deepEqual(r.said.slice(1, 3), [DROP_LINE, "Under way:"]);
    assert.deepEqual(t.waits, Array(18).fill(5000));
    t.done();
  });
  it("answers at once, waiting for nothing, when no video is coming in, being imported or being read", async () => {
    const t = setup();
    assert.deepEqual(await on(light(t), "guide", "wait"), { code: 0, said: [DROP_LINE, "Nothing is under way. To start, put the video in your drop folder."] });
    episodeAs(t, VIDEOS.waiting);
    dropIn(t, "Mac Studio", "Third.mov");
    statusOf(t, { import: "a2", video: "Third.mov", label: "Video of 20 Oct, 14:00 (Mac Studio)", at: "2026-10-20T14:00:00-05:00", failed: "the sound could not be read" });
    assert.deepEqual(await on(light(t), "guide", "wait"), { code: 0, said: [DROP_LINE, "Under way:",
      '  Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.',
      '  Video of 20 Oct, 14:00 (Mac Studio): Its import did not finish. Say "try it again".'] });
    assert.deepEqual(t.waits, []);
    t.done();
  });
});

/** The video's record written again, at the next revision, with `over` laid on it. */
function rewrite(folder, over) {
  const { record } = readEpisode(folder, { pastCopies: true });
  writeFileSync(recordFile(folder, record.rev + 1), recordText({ ...record, ...over, rev: record.rev + 1 }));
}

describe("guide tell", () => {
  it("follows a video from its drop folder into Episodes, and says in one line that it is ready", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    let n = 0;
    const wait = async (ms) => {
      await t.ctx.deps.wait(ms);
      n += 1;
      if (n === 1) statusOf(t, { import: "e1", video: "Client Jane.mov", label: "Video of 20 Oct, 09:00 (Mac Studio)", at: "2026-10-20T15:00:10-05:00" });
      if (n === 3) episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, video: { file: "Client Jane.mov", bytes: 5, seconds: 120, recorded: "2026-10-20", recordedFrom: "import" } } });
    };
    const r = await on(light(t, { wait }), "guide", "A video of 5 bytes", "tell");
    assert.deepEqual(r, { code: 0, said: ['Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is ready. It is waiting for your answer. Say "what\'s waiting?" to see its card.'] });
    assert.deepEqual(t.waits, [15000, 15000, 15000]);
    assert.doesNotMatch(r.said.join("\n"), /Jane|Client|\.mov/);
    t.done();
  });
  it("follows a video still coming in that grows and is filed before the next look, and says in one line that it is ready", async () => {
    const t = setup();
    const dir = join(t.root, "Drop", "Mac Studio");
    dropIn(t, "Mac Studio", "Client Jane.mov");
    noteSeen(t.home, dir, t.now());
    const filed = onWait(t, 1, () => {
      writeFileSync(join(dir, "Client Jane.mov"), "the video");
      episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, ...imported("15:00"), video: { file: "Client Jane.mov", bytes: 9, seconds: 5, recorded: "2026-10-20", recordedFrom: "import" } } });
    });
    const r = await on(light(t, { wait: filed }), "guide", "A video of 5 bytes", "tell");
    assert.deepEqual(r, { code: 0, said: ['Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is ready. It is waiting for your answer. Say "what\'s waiting?" to see its card.'] });
    assert.deepEqual(t.waits, [15000]);
    t.done();
  });
  it("says in one line that the import of a video Claude is reading did not finish, once its late check finds a problem", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    const status = { import: "e3", video: "Client Jane.mov", label: "Video of 20 Oct, 14:50 (Mac Studio)", step: "Waiting for its late check" };
    statusOf(t, status);
    // A finished video: its reading is not held for the late check.
    episodeAs(t, { ...VIDEOS.read, record: { ...VIDEOS.read.record, reading: null, video: { file: "Client Jane.mov", bytes: 5, seconds: 120, recorded: "2026-10-20", recordedFrom: "import" } } });
    const problem = onWait(t, 2, () => statusOf(t, { ...status, problem: "a copy did not match" }));
    const r = await on(light(t, { wait: problem }), "guide", "Pricing talk", "tell");
    assert.deepEqual(r, { code: 0, said: ['Video of 20 Oct, 14:50 (Mac Studio): Its import did not finish. Say "try it again".'] });
    assert.deepEqual(t.waits, [15000, 15000]);
    assert.doesNotMatch(r.said.join("\n"), /Jane|Client|\.mov|did not match/);
    t.done();
  });
  it("says in one line that Claude has read a video, once its reading is in", async () => {
    const t = setup();
    const found = episodeAs(t, { ...VIDEOS.read, record: { ...VIDEOS.read.record, reading: null } });
    const r = await on(light(t, { wait: onWait(t, 2, () => rewrite(found.folder, { reading: READ("finished") })) }), "guide", "Pricing talk", "tell");
    assert.deepEqual(r, { code: 0, said: ['Pricing talk (bbbbbb): Claude has read it. Say "what did Claude find?", then answer the spellings card.'] });
    assert.deepEqual(t.waits, [15000, 15000]);
    t.done();
  });
  it("says in one line that an import, or a reading, did not finish, and never says why", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    const status = { import: "e2", video: "Client Jane.mov", label: "Video of 20 Oct, 15:00 (Mac Studio)", at: "2026-10-20T15:00:00-05:00" };
    statusOf(t, status);
    const failing = onWait(t, 1, () => statusOf(t, { ...status, failed: "the sound could not be read" }));
    assert.deepEqual(await on(light(t, { wait: failing }), "guide", "Video of 20 Oct, 15:00 (Mac Studio)", "tell"), { code: 0, said: ['Video of 20 Oct, 15:00 (Mac Studio): Its import did not finish. Say "try it again".'] });
    // A raw reading the import's late check stopped, as a problem it found stops one.
    const raw = episodeAs(t, { ...VIDEOS.raw, record: { ...VIDEOS.raw.record, reading: null } });
    const stopped = onWait(t, 1, () => {
      mkdirSync(dirname(resultFile(t.home, raw.name, "read")), { recursive: true });
      writeFileSync(resultFile(t.home, raw.name, "read"), JSON.stringify({ version: 1, command: "read", started: t.now(), ended: t.now(), ok: false, made: [], failed: ["Dropbox found a problem with a copy of this episode: a copy did not match."], next: "" }));
    });
    const r = await on(light(t, { wait: stopped }), "guide", "Morning talk", "tell");
    assert.deepEqual(r, { code: 0, said: ['Morning talk (cccccc): Claude\'s reading of it did not finish. Say "how far is it?" to see why.'] });
    assert.doesNotMatch(r.said.join("\n"), /late check|did not match/);
    t.done();
  });
  it("gives a video with nothing on its way its next step at once, in any round, with no line for her chat, and never repeats words that fit none", async () => {
    const t = setup();
    for (const v of Object.values(VIDEOS)) episodeAs(t, v);
    for (const words of [["tell"], ["tell", "5"], ["tell", "12"]]) {
      const round = words.join(" ");
      assert.deepEqual(await on(light(t), "guide", "Video of 20 Oct, 09:00 (Mac Studio)", ...words), { code: 0, said: ['Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.'] }, round);
      assert.deepEqual(await on(light(t), "guide", "Pricing talk", ...words), { code: 0, said: ['Pricing talk (bbbbbb): Claude has read it. Say "what did Claude find?", then answer the spellings card.'] }, round);
      assert.deepEqual(await on(light(t), "guide", "Session, 2026-10-19", ...words), { code: 0, said: ["Session, 2026-10-19 (0c0c0c) is done: nothing is left to do for it."] }, round);
      assert.deepEqual(await on(light(t), "guide", "Coaching call Jane Doe", ...words), { code: 1, said: [NO_FIT] }, round);
    }
    assert.deepEqual(t.waits, []);
    t.done();
  });
  it("gives up after 60 minutes, at the end of its twelfth round, with its next step, and says when the video is no longer under way", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    assert.deepEqual(await on(light(t), "guide", "A video of 5 bytes", "tell", "12"), { code: 0, said: ['A video of 5 bytes: It is still on its way after 60 minutes. It is coming into your drop folder. Wait for the "Ready" notice.'] });
    // Its 5 minutes, even for a file with no label yet: no round comes after the twelfth, so it needs no name for one.
    assert.deepEqual(t.waits, Array(20).fill(15000));
    const gone = onWait(t, 2, () => rmSync(join(t.root, "Drop", "Mac Studio", "Client Jane.mov")));
    assert.deepEqual(await on(light(t, { wait: gone }), "guide", "A video of 5 bytes", "tell"), { code: 0, said: ['A video of 5 bytes is not under way any more. Say "what\'s next?" to see the ones that are.'] });
    t.done();
  });
  /** A finished video whose reading has not come in, and is not over: on its way, at Claude's reading. */
  const stillReading = (t) => episodeAs(t, { ...VIDEOS.read, record: { ...VIDEOS.read.record, reading: null } });
  const STILL_READING = 'Pricing talk (bbbbbb): Still on its way. Claude is reading it. A notice comes when it is done; then say "what did Claude find?".';
  /** The line for her chat that ends a round: the command it runs next, round `n`, for the video named `x`, in double quotes (`x` holding
      no ", $, backtick or backslash, as every id and label Studio makes). */
  const RUN_AGAIN = (x, n) => `For Claude: still on its way. Run this in the background next: guide "${x}" tell ${n}`;
  const READ_ID = VIDEOS.read.id;
  it("ends after 5 minutes with a video still on its way: says so with its next step, and has her chat run it again as round 2, by its id", async () => {
    const t = setup();
    stillReading(t);
    for (const words of [["tell"], ["tell", "1"]]) {
      const before = t.waits.length;
      // Found by her words, named by its id: words that find it whatever it is called by then.
      assert.deepEqual(await on(light(t), "guide", "Pricing talk", ...words), { code: 0, said: [STILL_READING, RUN_AGAIN(READ_ID, 2)] }, words.join(" "));
      // Its 5 minutes, a look every 15 seconds: not the 60 minutes of all its rounds.
      assert.deepEqual(t.waits.slice(before), Array(20).fill(15000), words.join(" "));
    }
    t.done();
  });
  it("has her chat run it again as the round after the one it was given, up to the twelfth", async () => {
    const t = setup();
    stillReading(t);
    for (const n of [3, 11]) {
      assert.deepEqual(await on(light(t), "guide", "Pricing talk", "tell", String(n)), { code: 0, said: [STILL_READING, RUN_AGAIN(READ_ID, n + 1)] }, String(n));
    }
    // The command it names finds the video.
    assert.deepEqual(await on(light(t), "guide", READ_ID, "tell", "4"), { code: 0, said: [STILL_READING, RUN_AGAIN(READ_ID, 5)] });
    t.done();
  });
  const LABEL = "Video of 20 Oct, 09:00 (Mac Studio)";
  const IMPORTING = `${LABEL}: Still on its way. It is being imported, at reading the sound. Wait for the "Ready" notice.`;
  /** The import of Client Jane.mov at work, at `bytes`, from now by the guide's clock: the video has its label. */
  const importStarts = (t, bytes = 5) => statusOf(t, { import: "e1", video: "Client Jane.mov", label: LABEL, bytes, at: new Date(t.now()).toISOString() });
  it("names a video in a drop folder by its label for the next round, never by the words that found it, and the next round finds it by its label in Episodes too", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    // Found by the name its size gives it; its import starts at the first look, and is still at work at the end of the round.
    const r = await on(light(t, { wait: onWait(t, 1, () => importStarts(t)) }), "guide", "A video of 5 bytes", "tell");
    assert.deepEqual(r, { code: 0, said: [IMPORTING, RUN_AGAIN(LABEL, 2)] });
    assert.deepEqual(t.waits, Array(20).fill(15000));
    // The command it names finds it while it is still being imported,
    assert.deepEqual(await on(light(t), "guide", LABEL, "tell", "2"), { code: 0, said: [IMPORTING, RUN_AGAIN(LABEL, 3)] });
    // and once it is in Episodes, where nothing is on its way: its next step at once.
    rmSync(join(t.root, "Drop", "Mac Studio", "Client Jane.mov"));
    episodeAs(t, { ...VIDEOS.waiting, record: { ...VIDEOS.waiting.record, video: { file: "Client Jane.mov", bytes: 5, seconds: 120, recorded: "2026-10-20", recordedFrom: "import" } } });
    const before = t.waits.length;
    assert.deepEqual(await on(light(t), "guide", LABEL, "tell", "3"), { code: 0, said: ['Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa): It is waiting for your answer. Say "what\'s waiting?" to see its card.'] });
    assert.equal(t.waits.length, before);
    t.done();
  });
  it("goes on past 5 minutes with a video coming in that has no label yet, whose name changes as it grows, and ends at the look that sees its label", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    let n = 0;
    const wait = async (ms) => {
      await t.ctx.deps.wait(ms);
      n += 1;
      if (n === 10) dropIn(t, "Mac Studio", "Client Jane.mov", "the video");
      if (n === 22) dropIn(t, "Mac Studio", "Client Jane.mov", "the whole video");
      // In, at 15 bytes, the import takes it 6 minutes 30 seconds in.
      if (n === 26) importStarts(t, 15);
    };
    const r = await on(light(t, { wait }), "guide", "A video of 5 bytes", "tell");
    assert.deepEqual(r, { code: 0, said: [IMPORTING, RUN_AGAIN(LABEL, 2)] });
    assert.deepEqual(t.waits, Array(26).fill(15000));
    t.done();
  });
  /** Each shell that could read her chat's command, without its own start-up files, as far as this computer has it: a Mac has all
      three, and the Linux that runs the tests on GitHub has no zsh, so its bash and sh read the command there. */
  const SHELLS = [["/bin/zsh", ["-f", "-c"]], ["/bin/bash", ["-c"]], ["/bin/sh", ["-c"]]].filter(([path]) => existsSync(path));
  const noShell = SHELLS.length ? false : "there is no /bin/zsh, /bin/bash or /bin/sh here to read the command back with";
  it("gives her chat a command that each shell here reads back as exactly the label, in the quotes her guards take, and that finds the video in the next round", { skip: noShell }, async () => {
    const NEXT = "For Claude: still on its way. Run this in the background next: guide ";
    // Labels the import wrote, holding what a shell would read: a ' and a !, in double quotes; and quotes, a command in $( ) and in
    // backticks, a backslash and a !, with no ', in single quotes.
    for (const [label, quote] of [[`Video of 13 Dec, 10:40 (Sallie's laptop) !`, '"'], [`The "big" talk $(echo no) \`echo no\` \\ !`, "'"]]) {
      const t = setup();
      dropIn(t, "Mac Studio", "Client Jane.mov");
      // The import at work, its status as fresh as it keeps it (a status 10 minutes old is one that stopped).
      const atWork = () => statusOf(t, { import: "e1", video: "Client Jane.mov", label, at: new Date(t.now()).toISOString() });
      atWork();
      const r = await on(light(t), "guide", label, "tell");
      assert.equal(r.said.length, 2, r.said.join("\n"));
      assert.ok(r.said[1].startsWith(`${NEXT}${quote}`), r.said[1]);
      // The command as her chat runs it, read by each shell, with printf in place of guide: printf prints each word it is given on a
      // line of its own.
      for (const [shell, flags] of SHELLS) {
        const read = spawnSync(shell, [...flags, `printf '%s\\n' ${r.said[1].slice(NEXT.length)}`], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
        assert.equal(read.status, 0, `${shell}: ${read.stderr}`);
        assert.deepEqual(read.stdout.split("\n").slice(0, -1), [label, "tell", "2"], `${shell}: ${label}`);
      }
      // Those words find it in the next round.
      atWork();
      assert.deepEqual(await on(light(t), "guide", label, "tell", "2"), { code: 0, said: [r.said[0], r.said[1].replace(/tell 2$/, "tell 3")] });
      t.done();
    }
  });
  it("ends a round with only how it is getting on for a label that no quotes her guards take can hold, a ' with a $( ): no line for her chat", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    const ODD = `Sallie's "big" talk $(echo no) \`echo no\` \\ !`;
    statusOf(t, { import: "e1", video: "Client Jane.mov", label: ODD, at: new Date(t.now()).toISOString() });
    const r = await on(light(t), "guide", ODD, "tell");
    assert.deepEqual(r, { code: 0, said: [`${ODD}: Still on its way. It is being imported, at reading the sound. Wait for the "Ready" notice.`] });
    assert.deepEqual(t.waits, Array(20).fill(15000));
    t.done();
  });
  it("says a video still coming in with no label after 60 minutes is still on its way, by the name it has then, and has her chat run it no more", async () => {
    const t = setup();
    dropIn(t, "Mac Studio", "Client Jane.mov");
    const r = await on(light(t, { wait: onWait(t, 100, () => dropIn(t, "Mac Studio", "Client Jane.mov", "the video")) }), "guide", "A video of 5 bytes", "tell");
    assert.deepEqual(r, { code: 0, said: ['A video of 9 bytes: It is still on its way after 60 minutes. It is coming into your drop folder. Wait for the "Ready" notice.'] });
    assert.deepEqual(t.waits, Array(240).fill(15000));
    t.done();
  });
  it("says in its twelfth round that the video is still on its way after 60 minutes, with its next step, and has her chat run it no more", async () => {
    const t = setup();
    stillReading(t);
    const r = await on(light(t), "guide", "Pricing talk", "tell", "12");
    assert.deepEqual(r, { code: 0, said: ['Pricing talk (bbbbbb): It is still on its way after 60 minutes. Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'] });
    assert.doesNotMatch(r.said.join("\n"), /For Claude/);
    assert.deepEqual(t.waits, Array(20).fill(15000));
    t.done();
  });
  it("says only that Claude has read it, as soon as it is seen, in any round: no line of how it is getting on, and none for her chat", async () => {
    for (const words of [["tell"], ["tell", "5"], ["tell", "12"]]) {
      const t = setup();
      const found = stillReading(t);
      // Read 2 minutes in: the eighth look sees it.
      const r = await on(light(t, { wait: onWait(t, 8, () => rewrite(found.folder, { reading: READ("finished") })) }), "guide", "Pricing talk", ...words);
      assert.deepEqual(r, { code: 0, said: ['Pricing talk (bbbbbb): Claude has read it. Say "what did Claude find?", then answer the spellings card.'] }, words.join(" "));
      assert.deepEqual(t.waits, Array(8).fill(15000), words.join(" "));
      t.done();
    }
  });
  it("says at the end of a round the time left of Claude's reading at work, as the guide gives it then, or that it is taking longer than usual", async () => {
    const t = setup();
    const clip = episodeAs(t, { id: "e-20261020-c3c3c3", name: "2026-10-20 Studio tour (Mac Studio)", record: { kind: "short video", answer: ANSWERED, name: { text: "Studio tour", placeholder: false }, video: { file: "Studio tour.mov", bytes: 5, seconds: 2400, recorded: "2026-10-20", recordedFrom: "import" }, ...imported("10:30") } });
    mkdirSync(progressFolder(t.home), { recursive: true });
    writeFileSync(join(progressFolder(t.home), RATES), JSON.stringify({ "Asking Claude": 0.3 }));
    // Its run holds the episode's lock, written fresh (as in the test of the time left above), and first asked Claude `ago` seconds before
    // the round starts, by the guide's clock, which the round moves on 5 minutes.
    const lock = lockOf(t.home, clip.name);
    mkdirSync(dirname(lock), { recursive: true });
    const asked = (ago) => {
      writeFileSync(lock, JSON.stringify({ pid: 999999, command: "read", nonce: "n" }));
      writeFileSync(join(episodeWork(t.home, clip.name), ASKING_FILE), JSON.stringify({ version: 1, nonce: "n", at: t.now() - ago * 1000 }));
    };
    const reading = light(t, { alive: (pid) => pid === 999999 });
    const CLIP = (how) => `Studio tour (c3c3c3): Still on its way. Claude is reading it, ${how}. A notice comes when it is done; then say "what did Claude find?".`;
    // 0.3 seconds for each of its 2400: 720 seconds. Asked a minute before the round, 6 minutes before its end: about 6 minutes left then.
    asked(60);
    assert.deepEqual((await on(reading, "guide", "Studio tour", "tell")).said, [CLIP("about 6 minutes left"), RUN_AGAIN("e-20261020-c3c3c3", 2)]);
    // Asked 700 seconds before the round, 1000 before its end: past its 720 by more than a quarter of them.
    asked(700);
    assert.deepEqual((await on(reading, "guide", "Studio tour", "tell", "4")).said, [CLIP("and it is taking longer than usual"), RUN_AGAIN("e-20261020-c3c3c3", 5)]);
    t.done();
  });
  it("gives the help for a round that is not a whole number from 1 to 12, and waits for nothing", async () => {
    const t = setup();
    stillReading(t);
    for (const words of [["tell", "0"], ["tell", "13"], ["tell", "x"], ["tell", "1.5"], ["tell", "-1"], ["tell", "2", "3"]]) {
      assert.deepEqual(await on(light(t), "guide", "Pricing talk", ...words), { code: 2, said: [HELP] }, words.join(" "));
    }
    assert.deepEqual(t.waits, []);
    t.done();
  });
});

const TAKE_TEXT = 'In BRIMM Ops: Find the video under "Waiting from Studio" and press its button, such as "Add the episode and take the hand-off". For a video BRIMM Ops already holds, it is "Take the hand-off" or "Take revision N in place of revision M". Dropping the hand-off onto Episodes still works.';
describe("guide notes her word", () => {
  it("notes only the step that comes next, then says the next one", async () => {
    const t = setup();
    const h = handedOff(t);
    assert.deepEqual(await on(light(t), "guide", "Launch talk", "done", "posted"), { code: 1, said: [`Not noted: the next step for Launch talk (a1a1a1) is taken. ${TAKE_TEXT}`] });
    assert.ok(!existsSync(guideFile(t.home)));
    const r = await on(light(t), "guide", "Launch talk", "done", "taken");
    assert.equal(r.code, 0);
    assert.deepEqual(r.said.slice(0, 2), ["Noted: Launch talk (a1a1a1), taken.", 'Launch talk (a1a1a1): In BRIMM Ops: Press "Write what’s next" and read the "Brief". In "Before posting", pick a title, a thumbnail idea and a subject line. Approve and copy each piece.']);
    assert.equal(r.said.at(-1), "Step: kit");
    assert.deepEqual(readGuideNotes(t.home).handoffs, { [h.record.id]: { kind: "episode", step: "taken", revision: 1, at: localStamp(new Date(t.now())) } });
    // Said again, it is not noted twice.
    assert.equal((await on(light(t), "guide", "Launch talk", "done", "taken")).said[0].startsWith("Not noted: the next step for Launch talk (a1a1a1) is kit."), true);
    t.done();
  });
  it("says a video with the last step noted is done, and the overview leaves it out", async () => {
    const t = setup();
    const h = handedOff(t);
    writeGuideNotes(t.home, { version: 1, handoffs: { [h.record.id]: { kind: "episode", step: "live", revision: 1, at: "2026-10-20T14:00:00-05:00" } }, finished: {} });
    assert.deepEqual(await on(light(t), "guide", "Launch talk", "done", "cascade"), { code: 0, said: ["Noted: Launch talk (a1a1a1), cascade.", "Launch talk (a1a1a1) is done: nothing is left to do for it."] });
    assert.equal((await on(light(t), "guide")).said[1], "Nothing is under way. To start, put the video in your drop folder.");
    t.done();
  });
  it("refuses a step for a video whose next step is BRIMM Video Studio's, and a note that cannot be written", async () => {
    const t = setup();
    episodeAs(t, VIDEOS.read);
    assert.deepEqual(await on(light(t), "guide", "Pricing talk", "done", "taken"), { code: 1, said: ['Not noted: Pricing talk (bbbbbb) has no step in BRIMM Ops now. Claude has read it. Say "what did Claude find?", then answer the spellings card.'] });
    handedOff(t);
    mkdirSync(guideFile(t.home), { recursive: true });
    writeFileSync(join(guideFile(t.home), "x"), "");
    const r = await on(light(t), "guide", "Launch talk", "done", "taken");
    assert.equal(r.code, 1);
    assert.match(r.said.join("\n"), /^Not noted: this Mac's note could not be written \([A-Z]+\)\. Say it again\. If it says this again, tell Jason\.$/);
    t.done();
  });
  it("takes her word that she is done with a video: it is no longer under way", async () => {
    const t = setup();
    const found = episodeAs(t, VIDEOS.read);
    assert.deepEqual(await on(light(t), "guide", "Pricing talk", "finished"), { code: 0, said: ["Pricing talk (bbbbbb) is no longer under way."] });
    assert.deepEqual(readGuideNotes(t.home).finished, { [found.record.id]: localStamp(new Date(t.now())) });
    assert.deepEqual((await on(light(t), "guide", "Pricing talk")).said, ["Pricing talk (bbbbbb) is done: nothing is left to do for it."]);
    dropIn(t, "Mac Studio", "Client Jane.mov");
    assert.deepEqual(await on(light(t), "guide", "A video of 5 bytes", "finished"), { code: 1, said: ["A video of 5 bytes is not imported yet: there is nothing to set aside."] });
    t.done();
  });
  it("refuses her word that she is done with a session after all before its withdrawal, and a word noted before does not hide it", async () => {
    const t = setup();
    const rel = "final/Session, 2026-10-20.brimm-ops.json";
    const found = episodeAs(t, { ...VIDEOS.session, record: { ...VIDEOS.session.record, session: { ...MARK, emptyRevision: 2 }, finished: { revision: 2, at: "2026-10-20T13:30:00-05:00", on: "Mac Studio", handoff: rel, parts: {} } } });
    mkdirSync(join(found.folder, "final"), { recursive: true });
    writeFileSync(join(found.folder, rel), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 2, video: { id: found.record.id, kind: "session", name: "Session, 2026-10-20" } }));
    writeGuideNotes(t.home, { version: 1, handoffs: { [found.record.id]: { kind: "episode", step: "cascade", revision: 1, at: "2026-10-19T14:00:00-05:00" } }, finished: {} });
    const before = readFileSync(guideFile(t.home), "utf8");
    const WITHDRAW = 'In BRIMM Ops: Find the session under "Waiting from Studio", press "Open it in the Principles library", then "Withdraw the words and take the session". Then delete every backup you saved from "About" before now, and tell Jason.';
    assert.deepEqual(await on(light(t), "guide", "Video of 20 Oct, 10:00 (Mac Studio)", "finished"), { code: 1, said: [`Not noted: Session, 2026-10-20 (dddddd) cannot be set aside until this is done. ${WITHDRAW}`] });
    assert.equal(readFileSync(guideFile(t.home), "utf8"), before);
    // Her word noted before it was a session after all: the withdrawal is still under way, and its step still said.
    writeGuideNotes(t.home, { ...readGuideNotes(t.home), finished: { [found.record.id]: "2026-10-20T12:00:00-05:00" } });
    assert.deepEqual((await on(light(t), "guide")).said, [DROP_LINE, "Under way:", `  Session, 2026-10-20 (dddddd): ${WITHDRAW}`]);
    assert.equal((await on(light(t), "guide", "Session, 2026-10-20")).said.at(-1), "Step: withdrawn");
    // Once the withdrawal is noted, her word holds again.
    assert.equal((await on(light(t), "guide", "Session, 2026-10-20", "done", "withdrawn")).code, 0);
    assert.deepEqual((await on(light(t), "guide")).said, [DROP_LINE, "Nothing is under way. To start, put the video in your drop folder."]);
    t.done();
  });
  it("refuses her word that she is done with a video waiting for her answer, and notes nothing", async () => {
    const t = setup();
    episodeAs(t, VIDEOS.waiting);
    assert.deepEqual(await on(light(t), "guide", "Video of 20 Oct, 09:00 (Mac Studio)", "finished"), { code: 1, said: ['Not noted: Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa) cannot be set aside until this is done. It is waiting for your answer. Say "what\'s waiting?" to see its card.'] });
    assert.ok(!existsSync(guideFile(t.home)));
    t.done();
  });
  // Not in the plan's tests: a step is needed after "done", and nothing more after it or after "finished".
  it("gives the help, and notes nothing, for done with no step, or more words than a form has", async () => {
    const t = setup();
    handedOff(t);
    for (const words of [["done"], ["done", "taken", "kit"], ["finished", "now"], ["taken"], ["tell", "now"]]) {
      assert.deepEqual(await on(light(t), "guide", "Launch talk", ...words), { code: 2, said: [HELP] }, words.join(" "));
    }
    assert.ok(!existsSync(guideFile(t.home)));
    t.done();
  });
});

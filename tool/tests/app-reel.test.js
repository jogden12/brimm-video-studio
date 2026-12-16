// Opening a Reel of an episode in the HyperFrames app (plan PR 5; architecture 2026-10-27: 4.1 step 10, 4.3, 5.1, 5.2, 5.6, 5.7, 7.1).
// app-reel.js makes a Reel's project from the Reel's video (workcopy.js, made from a stretch of the recording), the Reel's words and
// the faces found in it, opens the app on it by the pinned command line (app.js openProjectInApp, the code the main project is
// opened by) and records the project and the Reel picked in one write. edit.js finds the episode, asks the gate and makes the claim;
// tests/edit-app-reel.test.js runs all of it through editMain. These tests give openReelInApp what it touches (`deps`), and run the
// stand-in for the pinned command line, never the real one, the app, HeyGen or `claude`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { childEnv, PIN } from "../hyperframes.js";
import { projectOnAnotherMac } from "../app.js";
import { REEL_COPY_KINDS, madeInApp, openReelInApp, openReelWords, reelAsked, reelStretch, reelWhy } from "../app-reel.js";
import { lockOf, takeEpisodeLock } from "../detached.js";
import { episodeFault, layoutOf, localStamp, newEpisode, newPlannedEpisode } from "../episode.js";
import { reelEntries, reelsFile } from "../reel-candidates.js";
import { episodeWork } from "../settings.js";
import { workCopyLockOf } from "../workcopy.js";
import { reelCopyKey, reelCopyPaths } from "../workcopy.js";
import { putDesign } from "./designs.js";

const STAND_IN = fileURLToPath(new URL("./stand-ins/hyperframes.mjs", import.meta.url));
const GUIDANCE = fileURLToPath(new URL("./fixtures/hyperframes-0.8.208/init/CLAUDE.md", import.meta.url));
const CHAT = "5b1f0c8e-2d47-4a93-b6e1-7c9a3f2d8e04";
/** The line that ends what is said whenever the app opened: the buttons Studio cannot turn off (architecture 5.9). */
const BUTTONS = "In HyperFrames, share only with people you invite, and export on This Mac: the Export dialog may start on Cloud. The BRIMM doesn't use AI avatars or an AI Sallie, her face or her voice, for now.";
const PINNED_ENV = ["HOME", "HYPERFRAMES_NO_AUTO_INSTALL", "HYPERFRAMES_NO_OPTIONAL_INSTALL", "HYPERFRAMES_NO_TELEMETRY", "HYPERFRAMES_NO_UPDATE_CHECK", "HYPERFRAMES_SKIP_SKILLS", "LANG", "PATH"];

const FOLDER = "2026-10-28 Pricing talk (Mac Studio)";
const AT = Date.parse("2026-10-28T15:00:00-04:00");
const WORDS = [{ w: "Pricing,", start: 0.5, end: 1.1 }, { w: "says", start: 1.2, end: 1.6 }, { w: "Sally.", start: 1.7, end: 2.5 }];
/** A Reel candidate as a reading writes it (reels.json version 2): its stretch and no crop, no preview, no title. */
const candidate = (n, start, end, over = {}) => ({ n, start, end, ranges: [{ start, end }], seconds: Math.round((end - start) * 1000) / 1000, fits: { fits: false, why: "It is short." }, title: "", reason: "It makes one point.", point: "", words: "", phrases: [], preview: null, ...over });
const CANDIDATES = [candidate(2, 1.15, 2.6), candidate(3, 0.5, 2.5)];
const STRETCH = { start: 1.15, end: 2.6 };
const FACES = { every: 2, stills: [{ file: "0001.jpg", faces: [{ x: 0.41, y: 0.22, w: 0.18, h: 0.3 }] }] };

/** A home folder for the stand-in, which reads how to answer `open` from a file there and writes each run it makes to another: it is
    run in PR 1's environment, which carries no variable of a test's. */
function standIn(c, { open = "opened" } = {}) {
  const home = mkdtempSync(join(tmpdir(), "brimm-stand-in-"));
  c.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "hyperframes-stand-in.json"), JSON.stringify({ open }));
  const runs = () => (existsSync(join(home, "hyperframes-stand-in.log")) ? readFileSync(join(home, "hyperframes-stand-in.log"), "utf8").trim().split("\n").map((line) => JSON.parse(line)) : []);
  return { home, runs };
}

/** An episode on this Mac, as `app` finds it once the gate and the claim are past: its folder in Episodes with the raw video, its
    words and the list of Reel suggestions a reading wrote (`reels`: the candidates, or null for none); this Mac's home with the
    stand-in's answers; and a context that collects what is said, what is started and each record written. `copy` makes the Reel's
    video first, as the job would, and `faces` the faces found in it. */
function episode(c, { open = "opened", copy = true, faces = false, cues, words = true, plan = null, reels = CANDIDATES, handover = false, chat = { sessionId: CHAT, held: false }, record: over = {} } = {}) {
  const s = standIn(c, { open });
  const folder = join(s.home, "Dropbox", "BRIMM Video", "Episodes", FOLDER);
  const raw = join(folder, "Talk.mov");
  const write = (path, text) => {
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, text);
  };
  write(raw, "the raw video's bytes");
  if (words) write(join(folder, "Talk.words.json"), JSON.stringify(WORDS));
  // The cut plan the import wrote beside the words, when the test gives one: its phrases place the words' starts, and cut nothing.
  if (plan !== null) write(join(folder, "Talk.cut-plan.json"), typeof plan === "string" ? plan : JSON.stringify({ by: "rules", phrases: plan }));
  if (reels) write(join(folder, "reels.json"), JSON.stringify(reelsFile({ video: "Talk.mov", by: "read", made: "2026-10-28T09:00:00-04:00", candidates: reels })));
  // The design file beside BRIMM Video in Dropbox, as each Mac reaches it: a project takes its style from it, and nothing is said of it.
  const design = putDesign(join(s.home, "Dropbox", "BRIMM Video"));
  const stat = statSync(raw);
  const paths = reelCopyPaths(s.home, FOLDER, 2, reelCopyKey({ bytes: stat.size, mtimeMs: stat.mtimeMs }, STRETCH));
  if (copy) {
    write(paths.video, "the Reel's bytes");
    write(paths.facts, JSON.stringify({ seconds: 1.45, fps: 30, width: 1920, height: 1080, bytes: 16, stretch: STRETCH }));
    if (faces) write(paths.faces, JSON.stringify(FACES));
    // The cues the run that made the video kept beside it for a Reel of a finished video, as a text or as what it holds.
    if (cues !== undefined) write(paths.cues, typeof cues === "string" ? cues : JSON.stringify(cues));
  }
  const said = [];
  const started = [];
  const saved = [];
  const ctx = {
    home: s.home, machine: "Mac Studio", now: () => AT, alive: (pid) => pid === process.pid, say: (line) => said.push(line),
    start: (cmd, args) => started.push(args.slice(1)), settings: { root: join(s.home, "Dropbox", "BRIMM Video"), checkout: "/checkout", app: "hyperframes", appHandover: handover }
  };
  const record = {
    id: "e-20261028-3fa9c1", rev: 4, kind: "raw", name: { text: "Pricing talk", placeholder: false }, video: { file: "Talk.mov", bytes: stat.size, seconds: 2.6 }, spellings: [["Sally", "Sallie"]],
    reels: reelEntries(CANDIDATES), ...over
  };
  const deps = { cli: STAND_IN, node: process.execPath, guidance: GUIDANCE, chat: () => chat, save: async (next) => (saved.push(next), 0) };
  const project = join(episodeWork(s.home, FOLDER), "Pricing talk Reel 2");
  return { ...s, folder, raw, paths, said, started, saved, ctx, record, deps, project, design, found: { name: FOLDER, folder }, work: episodeWork(s.home, FOLDER) };
}
const run = (e, record = e.record, n = 2) => openReelInApp(e.ctx, { found: e.found, record, n }, e.deps);
/** Nothing she reads holds a path, a flag or the name of a command. */
const plain = (said) => said.forEach((line) => assert.doesNotMatch(line, /\/|--|\bnpx\b|\bnode\b|hyperframes\.mjs|workcopy|reels\.json/, line));
const treeOf = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true }).sort().map((path) => [path, lstatSync(join(dir, path)).isFile() ? readFileSync(join(dir, path), "utf8") : null]));
/** A whole record of the episode, so that the `app` a run writes can be read as the next command reads it. */
const WHOLE = { ...newEpisode({ id: "e-20261028-3fa9c1", machine: "Mac Studio", at: "2026-10-28T09:00:00-04:00", video: { file: "Talk.mov", bytes: 20, seconds: 2.6, created: null }, kind: "raw", writer: { commit: "c709b57", on: "Mac Studio" } }), rev: 1 };
const unreadable = (next) => episodeFault({ ...WHOLE, app: next.app });
const STILL = 'Claude is still reading it. Say "open Reel 2 of Pricing talk in HyperFrames" again when it has finished; "how far is it?" shows how far it has got.';
const MAKING = 'The video for Reel 2 is being made. Say "open Reel 2 of Pricing talk in HyperFrames" again when it is done; "how far is it?" shows how far it has got.';
/** What is said while a video is being made already and Reel 2's is not started: the run at work holds the one lock, whichever video it is
    making, so it may be this Reel's own (its faces are being looked for) or another's. */
const BUSY = 'A video for HyperFrames is being made already, and they are made one at a time. Say "open Reel 2 of Pricing talk in HyperFrames" again when it is done; "how far is it?" shows how far it has got.';

describe("openReelInApp: a Reel opened in HyperFrames", () => {
  it("names the exports folder after the buttons line when the Mac picked one that is not Downloads, as the main video's open does (L1b)", async (c) => {
    const e = episode(c);
    e.ctx.settings = { ...e.ctx.settings, exportsPath: join(e.home, "Movies", "Exports") };
    assert.equal(await run(e), 0);
    assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS, "Export it on This Mac, into Movies › Exports, in your home folder."]);
  });
  it("makes the Reel's project with the design file's style, or the copy built into Studio when the file cannot be reached, which it says once (spec 2026-12-15-style-from-design-file-design)", async (c) => {
    const e = episode(c);
    assert.equal(await run(e), 0);
    assert.deepEqual(readFileSync(join(e.project, "brimm", "design.md"), "utf8"), readFileSync(e.design, "utf8"));
    const gone = episode(c);
    rmSync(gone.design);
    assert.equal(await run(gone), 0);
    assert.deepEqual(gone.said, ["DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.", "Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
    assert.equal(readFileSync(join(gone.project, "brimm", "design.md"), "utf8"), readFileSync(new URL("../brand/design-builtin.md", import.meta.url), "utf8"));
  });
  it("makes the Reel's project from its video, opens it with the pinned command line in PR 1's environment, and records it with the Reel picked", async (c) => {
    const e = episode(c);
    assert.equal(await run(e), 0);
    assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
    // The Reel's video is moved in, not copied, and its facts stay where they were.
    assert.equal(readFileSync(join(e.project, "media", "recording.mp4"), "utf8"), "the Reel's bytes");
    assert.ok(!existsSync(e.paths.video), "the Reel's video was moved in");
    assert.ok(existsSync(e.paths.facts));
    // Its words are the recording's words in it, on the Reel's own clock, spelled as the episode spells them.
    const transcript = JSON.parse(readFileSync(join(e.project, "transcript.json"), "utf8"));
    assert.deepEqual(transcript.map((word) => [word.id, word.text, word.start, word.end]), [["w0", "says", 0.25, 0.45], ["w1", "Sallie.", 0.95, 1.35]]);
    assert.deepEqual(JSON.parse(readFileSync(join(e.project, "brimm", "facts.json"), "utf8")).reel, { n: 2, offset: 1.15 });
    assert.deepEqual(e.runs(), [{ args: ["open", e.project, "--json"], env: PINNED_ENV }]);
    // No cut or Reel suggestions, and no face track: none was found. But a file of graphic cues, on the Reel's clock, with none in it.
    assert.ok(!existsSync(join(e.project, "brimm", "cut-suggestions.json")) && !existsSync(join(e.project, "brimm", "reel-suggestions.json")) && !existsSync(join(e.project, "brimm", "face-track.json")));
    assert.deepEqual(JSON.parse(readFileSync(join(e.project, "brimm", "graphic-cues.json"), "utf8")), { version: 1, clock: "reel", cues: [] });
    assert.deepEqual(readdirSync(join(e.project, "brimm")).sort(), ["brand.md", "design.md", "facts.json", "graphic-cues.json", "spellings.json"]);
    // One record write: the project, and the Reel picked, which is what `reel pick` did.
    assert.equal(e.saved.length, 1);
    const next = e.saved[0];
    assert.equal(layoutOf(next), 4);
    assert.deepEqual(next.app, {
      toolchain: PIN.version,
      projects: [{
        key: "reel 2", name: "Pricing talk Reel 2", madeAt: localStamp(new Date(AT)), on: "Mac Studio",
        from: { file: "Talk.mov", bytes: statSync(e.raw).size, modified: localStamp(new Date(statSync(e.raw).mtimeMs)) },
        workingCopy: { bytes: 16, seconds: 1.45, fps: 30 }, opened: [localStamp(new Date(AT))], handover: false, fromSuggestion: 2, state: "opened"
      }]
    });
    assert.deepEqual(next.reels.map((r) => [r.n, r.status]), [[2, "picked"], [3, "candidate"]]);
    assert.equal(unreadable(next), "", "the next command can read the record");
    assert.deepEqual(e.started, []);
    plain(e.said);
  });
  it("places the Reel's words by the cut plan's phrases, as the main project's are placed: a word after a pause starts where the phrase does", async (c) => {
    // "says" is given 1.2 to 1.6, so it starts halfway in, at 1.4; the phrase it ends in starts on the pause's end, at 1.5. The Reel
    // starts at 1.15 in the recording, so "says" is at 0.35 of the Reel's clock, and not at 0.25. The plan cuts nothing: every word
    // the stretch holds is there.
    const e = episode(c, { plan: [{ id: "p1", start: 0.4, end: 1.15 }, { id: "p2", start: 1.5, end: 2.6 }] });
    assert.equal(await run(e), 0);
    const transcript = JSON.parse(readFileSync(join(e.project, "transcript.json"), "utf8"));
    assert.deepEqual(transcript.map((word) => [word.text, word.start, word.end]), [["says", 0.35, 0.45], ["Sallie.", 0.95, 1.35]]);
  });
  it("moves the Reel's words only inside their time when the episode has no cut plan, and when its cut plan cannot be used", async (c) => {
    for (const plan of [null, JSON.stringify({ by: "rules" }), JSON.stringify(null), JSON.stringify({ phrases: "none" })]) {
      const e = episode(c, { plan });
      assert.equal(await run(e), 0, String(plan));
      const transcript = JSON.parse(readFileSync(join(e.project, "transcript.json"), "utf8"));
      assert.deepEqual(transcript.map((word) => [word.text, word.start]), [["says", 0.25], ["Sallie.", 0.95]], String(plan));
    }
  });
  it("offers the face positions in the project only when the finder found some", async (c) => {
    const found = episode(c, { faces: true });
    assert.equal(await run(found), 0);
    const track = JSON.parse(readFileSync(join(found.project, "brimm", "face-track.json"), "utf8"));
    assert.deepEqual([track.clock, track.every, track.stills], ["reel", 2, [{ at: 2, faces: FACES.stills[0].faces }]]);
    assert.ok(existsSync(found.paths.faces), "the file beside the copy stays");
    const none = episode(c);
    await run(none);
    assert.ok(!existsSync(join(none.project, "brimm", "face-track.json")));
    // A file of faces that cannot be read is no faces: the project is made all the same.
    const broken = episode(c);
    writeFileSync(broken.paths.faces, "{ not json");
    assert.equal(await run(broken), 0);
    assert.ok(!existsSync(join(broken.project, "brimm", "face-track.json")));
  });
  describe("its graphic cues (PR H2)", () => {
    const cuesFile = (e) => JSON.parse(readFileSync(join(e.project, "brimm", "graphic-cues.json"), "utf8"));
    /** The cues of an episode's cut plan: "says Sally" is in Reel 2's stretch (it is spelled "says Sallie" in the transcript), "Pricing" starts before it. */
    const PLAN_CUES = [
      { n: 1, words: "Pricing says", kind: "graphic", show: "The word pricing.", seconds: 3, style: null, phrase: "p1" },
      { n: 2, words: "says Sally", kind: "words", show: "Her name.", seconds: 4, style: null, phrase: "p2" }
    ];
    const planWith = (graphicCues) => JSON.stringify({ by: "rules", phrases: [{ id: "p1", start: 0.4, end: 1.15 }, { id: "p2", start: 1.5, end: 2.6 }], claude: { decisions: [], graphicCues, ignored: [], clips: [] } });
    /** What a finished video's Reel run kept beside its video. */
    const KEPT = [
      { n: 1, words: "says Sally", kind: "words", show: "Her name.", seconds: 4, style: null, phrase: "p2" },
      { n: 2, words: "the moon", kind: "graphic", show: "The moon.", seconds: 3, style: null, phrase: "p2" }
    ];

    it("takes, for a raw video's Reel, the cut plan's cues that fall in the Reel's stretch, onto the Reel's clock and with its ids, and leaves out one that starts before it", async (c) => {
      const e = episode(c, { plan: planWith(PLAN_CUES) });
      assert.equal(await run(e), 0);
      const transcript = JSON.parse(readFileSync(join(e.project, "transcript.json"), "utf8"));
      assert.deepEqual(transcript.map((w) => [w.id, w.text]), [["w0", "says"], ["w1", "Sallie."]]);
      // "Pricing says" starts at 0.8 s, before the Reel does at 1.15 s: it is not in this Reel. "says Sally" is: its words are placed by the
      // phrase they end in, which starts at 1.5 s, so it is at 0.35 s of the Reel's clock, where the transcript has "says".
      assert.deepEqual(cuesFile(e), { version: 1, clock: "reel", cues: [{ ...PLAN_CUES[1], at: { from: "w0", to: "w1", start: 0.35, end: 1.35 } }] });
      assert.equal(cuesFile(e).cues[0].at.start, transcript[0].start);
      assert.ok(!existsSync(join(e.project, "brimm", "reel-suggestions.json")));
    });
    it("takes no cue from the file beside a raw video's Reel, if one is there: its cues are the cut plan's", async (c) => {
      const e = episode(c, { plan: planWith([]), cues: { version: 1, cues: KEPT } });
      assert.equal(await run(e), 0);
      assert.deepEqual(cuesFile(e).cues, []);
    });
    it("takes an older plan's ideas for graphics, as cues, as the main video's project does", async (c) => {
      const plan = JSON.stringify({ by: "rules", phrases: [{ id: "p1", start: 0.4, end: 1.15, text: "Pricing,", words: [WORDS[0]] }, { id: "p2", start: 1.5, end: 2.6, text: "says Sally.", words: WORDS.slice(1) }], claude: { decisions: [], graphics: [{ id: "p2", idea: "A card with her name." }], ignored: [], clips: [] } });
      const e = episode(c, { plan });
      assert.equal(await run(e), 0);
      assert.deepEqual(cuesFile(e).cues.map((cue) => [cue.words, cue.show, cue.phrase, cue.at && [cue.at.from, cue.at.to]]), [["says Sally.", "A card with her name.", "p2", ["w0", "w1"]]]);
    });
    it("takes, for a Reel of a video her editor finished, the cues its run kept beside its video, placed on the Reel's words, and leaves the file where it is", async (c) => {
      const e = episode(c, { record: { kind: "finished" }, cues: { version: 1, cues: KEPT } });
      assert.equal(await run(e), 0);
      assert.deepEqual(cuesFile(e), { version: 1, clock: "reel", cues: [{ ...KEPT[0], at: { from: "w0", to: "w1", start: 0.25, end: 1.35 } }, { ...KEPT[1], at: null }] });
      assert.ok(existsSync(e.paths.cues), "the file beside the copy stays, as the faces' does");
    });
    it("takes three of a finished video's cues at most, whatever the file holds", async (c) => {
      const many = ["says", "Sally", "says Sally", "says"].map((words, i) => ({ n: i + 1, words, kind: "words", show: `Card ${i + 1}.`, seconds: 3, style: null }));
      const e = episode(c, { record: { kind: "finished" }, cues: { version: 1, cues: many } });
      assert.equal(await run(e), 0);
      assert.deepEqual(cuesFile(e).cues.map((cue) => cue.n), [1, 2, 3]);
    });
    it("reads the file's cues as cues: one that is not one is left out, and the others are numbered from 1", async (c) => {
      const e = episode(c, { record: { kind: "finished" }, cues: { version: 1, cues: [{ words: "", kind: "graphic", show: "x" }, { words: "says Sally", kind: "b-roll", show: "A shot.", shot: 1 }, "says", KEPT[0], null] } });
      assert.equal(await run(e), 0);
      assert.deepEqual(cuesFile(e).cues.map((cue) => [cue.n, cue.words, cue.kind]), [[1, "says Sally", "words"]]);
    });
    it("makes the Reel without cues when the file is not whole JSON, is not a list of cues, or is not there", async (c) => {
      for (const cues of ["{ not json", "", "[1, 2", JSON.stringify(null), JSON.stringify("cues"), JSON.stringify([KEPT[0]]), JSON.stringify({ version: 1 }), JSON.stringify({ version: 1, cues: "none" }), JSON.stringify({ cues: { n: 1 } }), undefined]) {
        const e = episode(c, { record: { kind: "finished" }, cues });
        assert.equal(await run(e), 0, String(cues));
        assert.deepEqual(cuesFile(e), { version: 1, clock: "reel", cues: [] }, String(cues));
        assert.ok(e.saved.length === 1 && existsSync(e.project), String(cues));
      }
    });
    it("always has the file, in its brimm/ folder and in the list of its files, with no cue in it when it has none: for a Reel of a raw video or of a finished one, whatever is beside the video", async (c) => {
      const cases = [{}, { plan: planWith([]) }, { record: { kind: "finished" } }, { record: { kind: "finished" }, cues: { version: 1, cues: [] } }, { record: { kind: "finished" }, cues: "{ not json" }];
      for (const over of cases) {
        const e = episode(c, over);
        const label = JSON.stringify(over);
        assert.equal(await run(e), 0, label);
        assert.deepEqual(readdirSync(join(e.project, "brimm")).sort(), ["brand.md", "design.md", "facts.json", "graphic-cues.json", "spellings.json"], label);
        assert.deepEqual(cuesFile(e), { version: 1, clock: "reel", cues: [] }, label);
        assert.ok("brimm/graphic-cues.json" in JSON.parse(readFileSync(join(e.project, "brimm", "facts.json"), "utf8")).files, label);
      }
    });
    it("takes no cue from the cut plan for a Reel of a video her editor finished: the cues of a plan are for a video she edits whole", async (c) => {
      const e = episode(c, { record: { kind: "finished" }, plan: planWith(PLAN_CUES) });
      assert.equal(await run(e), 0);
      assert.deepEqual(cuesFile(e).cues, []);
    });
    describe("of a video made from a plan (PR H5b)", () => {
      /** The plan's guide's cues: a graphic before the Reel, the words in it, and a b-roll and a screen cue in it too. */
      const GUIDE = [
        { n: 1, words: "Pricing says", kind: "graphic", show: "The word pricing.", seconds: 3, style: null },
        { n: 2, words: "says Sally", kind: "words", show: "Her name.", seconds: 4, style: null },
        { n: 3, words: "Sally", kind: "b-roll", show: "Her desk.", seconds: 4, style: null, shot: 2 },
        { n: 4, words: "Sally", kind: "screen", show: "Her dashboard.", seconds: 4, style: null, shot: 4 }
      ];
      const SHOTS = [{ n: 1, kind: "talking", what: "Open." }, { n: 2, kind: "b-roll", what: "Her desk." }, { n: 3, kind: "talking", what: "Why." }, { n: 4, kind: "screen", what: "Her dashboard." }];
      const ON = "2026-10-28T09:00:00-04:00";
      const plannedOf = (cues) => ({ ...newPlannedEpisode({ id: "e-20261028-3fa9c1", machine: "Mac Studio", at: ON, title: "Pricing talk", route: "script", voice: null, writer: { commit: "c709b57", on: "Mac Studio" } }).planned, set: ON, shots: SHOTS, cues, lines: ["Pricing says Sally."], filmed: { at: ON, parts: [] } });
      it("takes the plan's guide's graphic and words cues that fall in the Reel's stretch, in place of the cut plan's, and no footage cue: footage is the main video's", async (c) => {
        const e = episode(c, { plan: planWith(PLAN_CUES), record: { planned: plannedOf(GUIDE) } });
        assert.equal(await run(e), 0);
        const made = cuesFile(e);
        // "Pricing says" starts before the Reel, so it is not in it; "says Sally" is, as a words cue with no material; the b-roll and the screen cue
        // are of footage, which a Reel never holds, and the cut plan's own cues (the reading's) are not the Reel's either.
        assert.deepEqual(made.cues.map((cue) => [cue.n, cue.kind, cue.words, cue.material ?? null, cue.at !== null]), [[2, "words", "says Sally", null, true]]);
        assert.equal(made.cues[0].show, "Her name.");
        assert.ok(!existsSync(join(e.project, "media", "b-roll-2.mp4")) && !existsSync(join(e.project, "media", "screen-4.mp4")));
        assert.doesNotMatch(readFileSync(join(e.project, "CLAUDE.md"), "utf8"), /Footage cues/);
      });
      it("takes no cue at all when the guide has none of the two kinds, and none of the cut plan's", async (c) => {
        const e = episode(c, { plan: planWith(PLAN_CUES), record: { planned: plannedOf(GUIDE.filter((cue) => cue.kind === "b-roll" || cue.kind === "screen")) } });
        assert.equal(await run(e), 0);
        assert.deepEqual(cuesFile(e).cues, []);
      });
    });
    it("says nothing of them to her, and puts no cue in the record", async (c) => {
      const e = episode(c, { plan: planWith(PLAN_CUES) });
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
      assert.ok(!JSON.stringify(e.saved[0]).includes("says Sally"));
    });
    it("makes the project once, with the cues it was made with: opening it again changes nothing in it", async (c) => {
      const e = episode(c, { plan: planWith(PLAN_CUES) });
      await run(e);
      const tree = treeOf(e.project);
      assert.equal(await run(e, e.saved[0]), 0);
      assert.deepEqual(treeOf(e.project), tree);
    });
  });
  it("opens the same project again, and makes no second project or video", async (c) => {
    const e = episode(c);
    await run(e);
    const before = readdirSync(e.work).sort();
    const tree = treeOf(e.project);
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual(readdirSync(e.work).sort(), before);
    assert.deepEqual(treeOf(e.project), tree, "nothing in the project is changed");
    assert.deepEqual(e.runs().map((r) => r.args), [["open", e.project, "--json"], ["open", e.project, "--json"]]);
    assert.deepEqual(e.saved[1].app.projects.map((p) => [p.key, p.opened.length, p.state, p.fromSuggestion]), [["reel 2", 2, "opened", 2]]);
    assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS, "It's open in HyperFrames.", BUTTONS], "it is made once, and said once");
    assert.deepEqual(e.started, []);
  });
  it("keeps the main project's entry and the other Reels', and takes the Reel's own place in the list", async (c) => {
    const e = episode(c);
    const entry = (key, name) => ({ key, name, madeAt: "2026-10-27T09:00:00-04:00", on: "Mac Studio", from: { file: "Talk.mov", bytes: 5, modified: "2026-10-27T08:00:00-04:00" }, workingCopy: { bytes: 5, seconds: 2.6, fps: 30 }, opened: ["2026-10-27T09:01:00-04:00"], handover: false, fromSuggestion: key === "main" ? null : 3, state: "opened" });
    const earlier = [entry("main", "Pricing talk"), entry("reel 3", "Pricing talk Reel 3")];
    const record = { ...e.record, app: { toolchain: PIN.version, projects: earlier } };
    assert.equal(await run(e, record), 0);
    assert.deepEqual(e.saved[0].app.projects.map((p) => p.key), ["main", "reel 3", "reel 2"]);
    assert.deepEqual(e.saved[0].app.projects.slice(0, 2), earlier);
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual(e.saved[1].app.projects.map((p) => [p.key, p.opened.length]), [["main", 1], ["reel 3", 1], ["reel 2", 2]]);
  });
  it("asks for the Reel's video when there is none, says it is being made, makes no project, and waits for nothing", async (c) => {
    const e = episode(c, { copy: false });
    assert.equal(await run(e), 0);
    assert.deepEqual(e.started, [["workcopy", "--now", FOLDER, "--reel", "2"]]);
    assert.deepEqual(e.said, [MAKING]);
    assert.ok(!existsSync(e.project));
    assert.deepEqual([e.saved, e.runs()], [[], []]);
    plain(e.said);
  });
  it("asks for it when the video there is another stretch's: a Reel whose suggestion has changed", async (c) => {
    const e = episode(c, { copy: false });
    // A copy made for the stretch this Reel had before: its key is another.
    const stat = statSync(e.raw);
    const other = reelCopyPaths(e.home, FOLDER, 2, reelCopyKey({ bytes: stat.size, mtimeMs: stat.mtimeMs }, { start: 1, end: 2.6 }));
    mkdirSync(join(other.video, ".."), { recursive: true });
    writeFileSync(other.video, "an earlier stretch");
    writeFileSync(other.facts, "{}");
    assert.equal(await run(e), 0);
    assert.deepEqual([e.started, e.said, existsSync(e.project)], [[["workcopy", "--now", FOLDER, "--reel", "2"]], [MAKING], false]);
  });
  it("asks for the video again when only one of its two files is there", async (c) => {
    const e = episode(c);
    rmSync(e.paths.facts);
    assert.equal(await run(e), 0);
    assert.deepEqual([e.started, e.said], [[["workcopy", "--now", FOLDER, "--reel", "2"]], [MAKING]]);
    assert.ok(existsSync(e.paths.video), "the video is not moved into a project without its facts");
  });
  it("starts no second copy while one is being made, a Reel's or the video's, and does not say Reel 2's is: another video may be", async (c) => {
    const e = episode(c, { copy: false });
    mkdirSync(e.work, { recursive: true });
    assert.equal(takeEpisodeLock(workCopyLockOf(e.home, FOLDER), "workcopy", () => true).taken, true);
    assert.equal(await run(e), 0);
    assert.deepEqual(e.started, []);
    assert.deepEqual(e.said, [BUSY]);
    assert.deepEqual([e.saved, e.runs(), existsSync(e.project)], [[], [], false]);
    plain(e.said);
  });
  describe("while the run that makes the video is at work, as it is while it looks for the faces in the video it has put in place", () => {
    const atWork = (e) => {
      mkdirSync(e.work, { recursive: true });
      assert.equal(takeEpisodeLock(workCopyLockOf(e.home, FOLDER), "workcopy", () => true).taken, true);
    };
    it("writes no project and moves no video: the finder is reading it. She is told a video is being made, and to say it again", async (c) => {
      const e = episode(c);
      atWork(e);
      const before = readdirSync(e.work).sort();
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, [BUSY]);
      assert.deepEqual([e.saved, e.runs(), e.started, existsSync(e.project)], [[], [], [], false]);
      assert.deepEqual(readdirSync(e.work).sort(), before);
      assert.equal(readFileSync(e.paths.video, "utf8"), "the Reel's bytes", "the video is where the finder is reading it");
      plain(e.said);
    });
    it("makes the project once the run has ended, with the faces it found", async (c) => {
      const e = episode(c);
      atWork(e);
      await run(e);
      // The run puts the faces beside the video and lets the lock go.
      writeFileSync(e.paths.faces, JSON.stringify(FACES));
      rmSync(workCopyLockOf(e.home, FOLDER));
      e.said.splice(0);
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
      assert.ok(existsSync(join(e.project, "brimm", "face-track.json")), "the faces are in the project");
      assert.ok(!existsSync(e.paths.video), "the video was moved in");
    });
    it("makes the project as it always did when the lock was left by a run that died", async (c) => {
      const e = episode(c);
      atWork(e);
      e.ctx.alive = () => false;
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
    });
    it("opens a project made before whatever run is at work: the video is not in question", async (c) => {
      const e = episode(c);
      assert.equal(await run(e), 0);
      atWork(e);
      e.said.splice(0);
      assert.equal(await run(e, e.saved[0]), 0);
      assert.deepEqual(e.said, ["It's open in HyperFrames.", BUTTONS]);
    });
  });
  describe("while the reading's own late check is still to come (R1d): the reading is in the record", () => {
    const NOT_WHOLE = 'Some files of Pricing talk are not whole in Dropbox yet, so the project of Reel 2 wasn\'t made. Say "open Reel 2 of Pricing talk in HyperFrames" again in a few minutes. If it says this again, tell Jason.';
    const read = (c, options = {}) => {
      const e = episode(c, { plan: [], ...options });
      const size = (name) => statSync(join(e.folder, name)).size;
      e.record = { ...e.record, answer: { at: "2026-10-28T12:00:00-04:00" }, reading: { at: "2026-10-28T13:00:00-04:00", kind: "raw" }, files: { "Talk.words.json": size("Talk.words.json"), "reels.json": size("reels.json"), "Talk.cut-plan.json": size("Talk.cut-plan.json") } };
      mkdirSync(e.work, { recursive: true });
      assert.equal(takeEpisodeLock(lockOf(e.home, FOLDER), "read", () => true).taken, true);
      return e;
    };
    it("lets the record judge which Reel there is: Reel 9 is refused, Reel 2 passes", (c) => {
      const e = read(c);
      assert.equal(reelWhy(e.ctx, e.found, e.record, 9), "There is no Reel 9. The Reels are 2, 3.");
      assert.equal(reelWhy(e.ctx, e.found, e.record, 2), "");
    });
    it("makes the Reel's project when its video is made, with no still-reading stop, and asks for the video when it is not", async (c) => {
      const e = read(c);
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
      assert.ok(existsSync(join(e.project, "index.html")));
      const none = read(c, { copy: false });
      assert.equal(await run(none), 0);
      assert.deepEqual([none.started, none.said], [[["workcopy", "--now", FOLDER, "--reel", "2"]], [MAKING]]);
    });
    it("makes nothing and asks for nothing while reels.json is shorter than the record lists, and says the Reel's line", async (c) => {
      for (const copy of [true, false]) {
        const e = read(c, { copy });
        const whole = readFileSync(join(e.folder, "reels.json"), "utf8");
        writeFileSync(join(e.folder, "reels.json"), whole.slice(0, -3));
        assert.equal(await run(e), 0);
        assert.deepEqual(e.said, [NOT_WHOLE]);
        assert.deepEqual([e.saved, e.runs(), e.started, existsSync(e.project)], [[], [], [], false]);
        plain([NOT_WHOLE.replace("reels.json", "")]);
      }
    });
    it("lets a Reel's video be put back", async (c) => {
      const e = episode(c, { plan: [] });
      assert.equal(await run(e), 0);
      rmSync(join(e.project, "media", "recording.mp4"));
      e.said.splice(0);
      writeFileSync(e.paths.video, "the Reel's bytes");
      writeFileSync(e.paths.facts, JSON.stringify({ seconds: 1.45, fps: 30, width: 1920, height: 1080, bytes: 16, stretch: STRETCH }));
      const size = (name) => statSync(join(e.folder, name)).size;
      const record = { ...e.saved[0], answer: { at: "2026-10-28T12:00:00-04:00" }, reading: { at: "2026-10-28T13:00:00-04:00", kind: "raw" }, files: { "reels.json": size("reels.json") } };
      assert.equal(takeEpisodeLock(lockOf(e.home, FOLDER), "read", () => true).taken, true);
      assert.equal(await run(e, record), 0);
      assert.ok(!e.said.includes(STILL));
      assert.equal(readFileSync(join(e.project, "media", "recording.mp4"), "utf8"), "the Reel's bytes");
    });
  });
  describe("while Claude is still reading the episode (a `read` run holds the episode's lock): the suggestions are its work", () => {
    const atWork = (e, command = "read") => {
      mkdirSync(e.work, { recursive: true });
      assert.equal(takeEpisodeLock(lockOf(e.home, FOLDER), command, () => true).taken, true);
    };
    it("makes no project and asks for no video: it says Claude is still reading, writes nothing and ends with 0", async (c) => {
      const e = episode(c);
      atWork(e);
      const before = readdirSync(e.work).sort();
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, [STILL]);
      assert.deepEqual([e.saved, e.runs(), e.started, existsSync(e.project)], [[], [], [], false]);
      assert.deepEqual(readdirSync(e.work).sort(), before);
      assert.equal(readFileSync(e.paths.video, "utf8"), "the Reel's bytes", "the Reel's video is where it was");
      plain(e.said);
    });
    it("asks for nothing even with no video, since which stretch it is depends on the reading", async (c) => {
      const e = episode(c, { copy: false, reels: null });
      atWork(e);
      assert.equal(await run(e), 0);
      assert.deepEqual([e.started, e.said], [[], [STILL]]);
    });
    it("makes the project the next time it is asked, once the reading has ended", async (c) => {
      const e = episode(c);
      atWork(e);
      await run(e);
      rmSync(lockOf(e.home, FOLDER));
      e.said.splice(0);
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS]);
    });
    it("makes the project as before when no reading is at work: a lock left by a reading that died, or another command at work, stops nothing", async (c) => {
      for (const [what, hold] of [
        ["a reading that died", (e) => (mkdirSync(e.work, { recursive: true }), writeFileSync(lockOf(e.home, FOLDER), JSON.stringify({ pid: 4242, command: "read" })))],
        ["a bring", (e) => atWork(e, "bring")]
      ]) {
        const e = episode(c);
        hold(e);
        assert.equal(await run(e), 0, what);
        assert.ok(existsSync(join(e.project, "index.html")), what);
      }
    });
    it("opens a project made before, and takes a folder the record does not know, and makes nothing: only a new project waits for the reading", async (c) => {
      const made = episode(c);
      await run(made);
      atWork(made);
      made.said.splice(0);
      assert.equal(await run(made, made.saved[0]), 0);
      assert.deepEqual(made.said, ["It's open in HyperFrames.", BUTTONS]);
      const left = episode(c);
      await run(left);
      atWork(left);
      assert.equal(await run(left, left.record), 0, "the folder the first run left, whose record was not written");
      assert.deepEqual(left.saved.at(-1).app.projects.map((p) => [p.key, p.state]), [["reel 2", "opened"]]);
    });
  });
  it("makes nothing without the words of the recording, and says why", async (c) => {
    const e = episode(c, { words: false });
    assert.equal(await run(e), 1);
    assert.deepEqual(e.said, ["The words of Pricing talk are not on this Mac yet, so there is nothing for HyperFrames to start from. Dropbox may still be bringing them: say it again in a few minutes. If it says this again, tell Jason."]);
    assert.deepEqual([e.started, e.saved, e.runs(), existsSync(e.project)], [[], [], [], false]);
    plain(e.said);
  });
  describe("a suggestion that is gone, or cannot be made", () => {
    it("is refused in words when reels.json no longer has it, and the others are named", async (c) => {
      const e = episode(c, { reels: [CANDIDATES[1]] });
      assert.equal(await run(e), 1);
      assert.deepEqual(e.said, ["There is no Reel 2. The Reels are 3."]);
      assert.deepEqual([e.started, e.saved, e.runs(), existsSync(e.project)], [[], [], [], false]);
      const none = episode(c, { reels: [] });
      assert.equal(await run(none), 1);
      assert.deepEqual(none.said, ["There is no Reel 2. The Reels are none."]);
    });
    it("is refused in words when it has no stretch to show", async (c) => {
      const e = episode(c, { reels: [candidate(2, 1.15, 1.15, { ranges: [], seconds: 0, failed: "it is shorter than one picture" })] });
      assert.equal(await run(e), 1);
      assert.deepEqual(e.said, ["Reel 2 has nothing to show: it is shorter than one picture."]);
      assert.deepEqual([e.started, e.saved], [[], []]);
    });
    it("is refused in words when the list cannot be read, or is not there", async (c) => {
      for (const make of [(e) => rmSync(join(e.folder, "reels.json")), (e) => writeFileSync(join(e.folder, "reels.json"), "{ not json"), (e) => writeFileSync(join(e.folder, "reels.json"), JSON.stringify({ format: "brimm-video reels", version: 3, video: "Talk.mov", candidates: [] }))]) {
        const e = episode(c);
        make(e);
        assert.equal(await run(e), 1);
        assert.deepEqual(e.said, ["The Reel suggestions of Pricing talk cannot be read. Ask Jason."]);
        assert.deepEqual([e.started, e.saved], [[], []]);
        plain(e.said);
      }
    });
  });
  describe("a project folder the record does not list, as a run whose record was not written leaves", () => {
    it("is taken as the project it is and recorded, and nothing is made, asked for or written over it", async (c) => {
      const e = episode(c);
      // The run that makes the project gets as far as the app and cannot write the record.
      const failed = await openReelInApp(e.ctx, { found: e.found, record: e.record, n: 2 }, { ...e.deps, save: async () => 1 });
      assert.equal(failed, 1);
      assert.ok(existsSync(join(e.project, "index.html")));
      const tree = treeOf(e.project);
      const before = readdirSync(e.work).sort();
      e.said.splice(0);
      // Neither the words nor the Reel's video is needed for it now.
      rmSync(join(e.folder, "Talk.words.json"));
      rmSync(e.paths.facts);
      assert.equal(await run(e), 0);
      assert.deepEqual(e.said, ["It's open in HyperFrames.", BUTTONS], "nothing is said of making it");
      assert.deepEqual(treeOf(e.project), tree);
      assert.deepEqual(readdirSync(e.work).sort(), before);
      assert.deepEqual(e.saved.at(-1).app.projects.map((p) => [p.key, p.name, p.state, p.fromSuggestion, p.opened.length, p.workingCopy]), [["reel 2", "Pricing talk Reel 2", "opened", 2, 1, { bytes: 16, seconds: 1.45, fps: 30 }]]);
      assert.deepEqual(e.started, []);
    });
    it("is not opened when part of it cannot be read, and the words say so", async (c) => {
      const e = episode(c, { copy: false });
      mkdirSync(join(e.project, "brimm"), { recursive: true });
      writeFileSync(join(e.project, "index.html"), "<html></html>");
      assert.equal(await run(e), 1);
      assert.deepEqual(e.said, ["The HyperFrames project for Reel 2 of Pricing talk is on this Mac, but part of it can't be read, so it wasn't opened. Ask Jason."]);
      assert.deepEqual([e.saved, e.runs(), e.started], [[], [], []]);
      plain(e.said);
    });
  });
  it("says when the recording has changed since the project was made, and opens the project as it was", async (c) => {
    const e = episode(c);
    await run(e);
    const tree = treeOf(e.project);
    writeFileSync(e.raw, "the raw video's bytes, and some more");
    e.said.splice(0);
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual(e.said, ["The recording of Pricing talk has changed since its HyperFrames project was made: the project is opened as it was, with the recording it was made from.", "It's open in HyperFrames.", BUTTONS]);
    assert.deepEqual(treeOf(e.project), tree);
    assert.equal(e.started.length, 0);
  });
  describe("when HyperFrames will not open", () => {
    it("keeps the project, records no time it was opened, leaves it made, still picks the Reel, and says so in her words without the buttons", async (c) => {
      for (const [open, words] of [["not-installed", "HyperFrames isn't installed on this Mac: ask Jason."], ["open-failed", "HyperFrames wouldn't open. Try once more. If it still won't, tell Jason."]]) {
        const e = episode(c, { open });
        assert.equal(await run(e), 1, open);
        assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", words], open);
        assert.ok(existsSync(join(e.project, "index.html")), open);
        assert.deepEqual(e.saved[0].app.projects.map((p) => [p.state, p.opened]), [["made", []]], open);
        assert.equal(e.saved[0].reels[0].status, "picked", open);
        plain(e.said);
        // The next try opens the same project, and does not say it is made.
        e.said.splice(0);
        writeFileSync(join(e.home, "hyperframes-stand-in.json"), JSON.stringify({ open: "opened" }));
        assert.equal(await run(e, e.saved[0]), 0, open);
        assert.deepEqual(e.said, ["It's open in HyperFrames.", BUTTONS], open);
        assert.deepEqual(e.saved[1].app.projects.map((p) => [p.state, p.opened.length]), [["opened", 1]], open);
      }
    });
    it("ends with 1 when the record cannot be written, after the project is made and the app has opened, and the next run takes the project it left", async (c) => {
      const e = episode(c);
      assert.equal(await openReelInApp(e.ctx, { found: e.found, record: e.record, n: 2 }, { ...e.deps, save: async () => 1 }), 1);
      assert.deepEqual(e.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames.", BUTTONS], "the app is open all the same");
      assert.ok(existsSync(join(e.project, "index.html")));
      assert.equal(await run(e), 0);
      assert.equal(e.runs().length, 2);
    });
  });
  describe("her chat, handed over by the code the main project's is (app.js openProjectInApp)", () => {
    it("is handed to the app only when this Mac's setting is on and the chat holds no session's words, and recorded as handed over", async (c) => {
      const off = episode(c, { handover: false });
      await run(off);
      assert.ok(!off.runs()[0].env.includes("CLAUDE_CODE_SESSION_ID"));
      assert.equal(off.saved[0].app.projects[0].handover, false);
      const on = episode(c, { handover: true });
      await run(on);
      assert.ok(on.runs()[0].env.includes("CLAUDE_CODE_SESSION_ID"));
      assert.equal(on.saved[0].app.projects[0].handover, true);
      assert.deepEqual(on.said, ["Reel 2 is made: the recording from 0:01 to 0:03.", "It's open in HyperFrames, and it picks up this conversation.", BUTTONS]);
    });
    it("is not handed over from a chat that holds a session's words, or one that was not found, and she is told why", async (c) => {
      const held = episode(c, { handover: true, chat: { sessionId: CHAT, held: true } });
      await run(held);
      assert.ok(!held.runs()[0].env.includes("CLAUDE_CODE_SESSION_ID"));
      assert.deepEqual(held.said.slice(1), ["It's open in HyperFrames. It starts a new conversation.", "This chat has held a client or group session's words, so it stays here.", BUTTONS]);
      const lost = episode(c, { handover: true, chat: { sessionId: "", held: true } });
      await run(lost);
      assert.ok(!lost.runs()[0].env.includes("CLAUDE_CODE_SESSION_ID"));
      assert.ok(lost.said.includes("This chat could not be found, so it stays here."), lost.said.join("\n"));
    });
  });
  describe("the Reel in the record", () => {
    it("is picked again when it was dropped, and stays finished when it is finished: a finished Reel's project is still opened", async (c) => {
      const dropped = episode(c, { record: { reels: reelEntries(CANDIDATES).map((r) => (r.n === 2 ? { ...r, status: "dropped" } : r)) } });
      await run(dropped);
      assert.equal(dropped.saved[0].reels.find((r) => r.n === 2).status, "picked");
      const finished = episode(c);
      const made = { ...finished.record, reels: finished.record.reels.map((r) => (r.n === 2 ? { ...r, status: "finished" } : r)) };
      await run(finished, made);
      assert.equal(await run(finished, { ...finished.saved[0], reels: made.reels }), 0);
      assert.equal(finished.saved[1].reels.find((r) => r.n === 2).status, "finished");
    });
    it("changes nothing else of the record's Reels, and lists the Reel when the record did not", async (c) => {
      const e = episode(c, { record: { reels: [{ ...reelEntries(CANDIDATES)[1], later: { x: 1 } }] } });
      await run(e);
      const next = e.saved[0].reels;
      assert.deepEqual(next[0], { ...reelEntries(CANDIDATES)[1], later: { x: 1 } }, "Reel 3 is as it was");
      assert.deepEqual([next[1].n, next[1].status, next[1].from, next[1].to, next[1].title], [2, "picked", 1.15, 2.6, ""]);
    });
  });
  it("is told in words that hold no path, no flag and no command name, whichever way it ends", async (c) => {
    for (const script of [{}, { copy: false }, { words: false }, { open: "not-installed" }, { reels: [] }]) {
      const e = episode(c, script);
      await run(e);
      plain(e.said);
    }
  });
  it("refuses to run without a way to write the record, so that nothing is made without one", async (c) => {
    const e = episode(c);
    await assert.rejects(() => openReelInApp(e.ctx, { found: e.found, record: e.record, n: 2 }, { ...e.deps, save: undefined }), /save/);
    assert.ok(!existsSync(e.project));
  });
});

describe("the words that name a Reel, and what is known of it before anything is claimed", () => {
  it("name the Reel and the episode in what she is told to say again: the phrase of the specification, with the episode", () => {
    assert.equal(openReelWords(2, "Pricing talk"), "open Reel 2 of Pricing talk in HyperFrames");
  });
  it("find the Reel in what she asked: `reel` and a number after the episode's words, in any case", () => {
    assert.deepEqual(reelAsked(["Pricing talk", "reel", "2"]), { episode: ["Pricing talk"], n: 2 });
    assert.deepEqual(reelAsked(["Pricing", "talk", "Reel", "12"]), { episode: ["Pricing", "talk"], n: 12 });
    assert.deepEqual(reelAsked(["reel", "2"]), { episode: [], n: 2 });
    assert.deepEqual(reelAsked(["Pricing talk", "reel"]), { episode: ["Pricing talk"], n: null }, "a Reel with no number");
    for (const words of [["Pricing talk"], ["reel"], [], ["Pricing talk", "reel", "two"], ["Pricing talk", "reels", "2"], ["Pricing talk", "2"]]) assert.equal(reelAsked(words), null, JSON.stringify(words));
  });
  it("say whether the record lists a project for the Reel", () => {
    assert.equal(madeInApp({ app: { projects: [{ key: "reel 2" }] } }, 2), true);
    for (const record of [{}, { app: { projects: [] } }, { app: { projects: [{ key: "main" }, { key: "reel 12" }, { key: "reel 3" }] } }]) assert.equal(madeInApp(record, 2), false);
  });
  it("name the kinds of video a Reel's video is made for: a raw one and a finished one", () => {
    assert.deepEqual(REEL_COPY_KINDS, ["raw", "finished"]);
  });
  describe("reelWhy: the refusals the record alone makes, before the claim", () => {
    const here = (c) => {
      const e = episode(c);
      return { ctx: e.ctx, found: e.found, record: e.record, e };
    };
    it("is nothing for a Reel the record lists, whatever it is now but finished", (c) => {
      const { ctx, found, record } = here(c);
      assert.equal(reelWhy(ctx, found, record, 2), "");
      for (const status of ["candidate", "picked", "dropped"]) assert.equal(reelWhy(ctx, found, { ...record, reels: record.reels.map((r) => ({ ...r, status })) }, 3), "", status);
    });
    it("says there is no such Reel, and which there are, for a number the record does not list", (c) => {
      const { ctx, found, record } = here(c);
      assert.equal(reelWhy(ctx, found, record, 9), "There is no Reel 9. The Reels are 2, 3.");
      assert.equal(reelWhy(ctx, found, { ...record, reels: [] }, 1), "There is no Reel 1. The Reels are none.");
      assert.equal(reelWhy(ctx, found, { ...record, reels: undefined }, 1), "There is no Reel 1. The Reels are none.");
      assert.equal(reelWhy(ctx, found, record, 0), "There is no Reel 0. The Reels are 2, 3.");
    });
    it("says a finished Reel is in the hand-off, unless the record lists its project, which is opened whatever the list says", (c) => {
      const { ctx, found, record } = here(c);
      const finished = { ...record, reels: record.reels.map((r) => (r.n === 2 ? { ...r, status: "finished" } : r)) };
      assert.equal(reelWhy(ctx, found, finished, 2), "Reel 2 is finished: it is in the hand-off already.");
      const project = { key: "reel 2" };
      assert.equal(reelWhy(ctx, found, { ...finished, app: { projects: [project] } }, 2), "");
      assert.equal(reelWhy(ctx, found, { ...record, reels: [], app: { projects: [project] } }, 2), "", "a project is opened though the list no longer has its Reel");
    });
    it("leaves the list to the reading while it is at work: its suggestions are what it makes", (c) => {
      const { ctx, found, record, e } = here(c);
      mkdirSync(e.work, { recursive: true });
      assert.equal(takeEpisodeLock(lockOf(e.home, FOLDER), "read", () => true).taken, true);
      assert.equal(reelWhy(ctx, found, { ...record, reels: [] }, 2), "");
      assert.equal(reelWhy(ctx, found, { ...record, reels: [] }, 9), "");
    });
    it("holds no path, no flag and no command name", (c) => {
      const { ctx, found, record } = here(c);
      plain([reelWhy(ctx, found, record, 9), reelWhy(ctx, found, { ...record, reels: [] }, 1)]);
    });
  });
  describe("reelStretch: where the Reel is in the recording, read from the list of suggestions", () => {
    it("gives the Reel's stretch from its first moment to its last, whatever lies between", (c) => {
      const e = episode(c, { reels: [candidate(2, 1.15, 2.6, { ranges: [{ start: 1.15, end: 1.6 }, { start: 2, end: 2.6 }] })] });
      assert.deepEqual(reelStretch(e.folder, 2), { stretch: { n: 2, start: 1.15, end: 2.6 } });
    });
    it("says the Reel is gone, with the numbers there are, and when it has nothing to show or the list cannot be read", (c) => {
      const e = episode(c, { reels: [CANDIDATES[1], candidate(4, 1, 1, { ranges: [], failed: "it is shorter than one picture" })] });
      assert.deepEqual(reelStretch(e.folder, 2), { gone: true, numbers: [3, 4] });
      assert.deepEqual(reelStretch(e.folder, 4), { nothing: "it is shorter than one picture" });
      rmSync(join(e.folder, "reels.json"));
      assert.deepEqual(reelStretch(e.folder, 2), { unreadable: true });
      writeFileSync(join(e.folder, "reels.json"), "{ not json");
      assert.deepEqual(reelStretch(e.folder, 2), { unreadable: true });
    });
  });
});

describe("openReelInApp: a Reel project without its video has the video put back (plan PR 11)", () => {
  const OF = "Reel 2 of Pricing talk";
  const BACK = `The video for ${OF} was made again, and it is in the project.`;
  const NOT_THE_SAME = `The video made again for ${OF} isn't the size or length of the one its HyperFrames project was made with, so it wasn't put back. Ask Jason.`;
  const NOT_PUT_BACK = `The video for ${OF} was made again, but it could not be put back in its HyperFrames project. Ask Jason.`;
  /** The Reel made, and its video taken away (a hand, `free` in a later version, or a rebuild from a snapshot): the next ask has the record the
      first one wrote, and no copy of the Reel's video until the test makes one. */
  async function takenAway(c, over = {}) {
    const e = episode(c, over);
    assert.equal(await run(e), 0);
    rmSync(join(e.project, "media", "recording.mp4"));
    e.said.splice(0);
    e.started.splice(0);
    return e;
  }
  const copyOf = (e, over = {}, text = "the Reel's bytes") => {
    writeFileSync(e.paths.video, text);
    writeFileSync(e.paths.facts, JSON.stringify({ seconds: 1.45, fps: 30, width: 1920, height: 1080, bytes: Buffer.byteLength(text), stretch: STRETCH, ...over }));
  };
  it("asks for the Reel's video once, says it is being made, and writes no record; when it is made, moves it in, says so, and opens the app", async (c) => {
    const e = await takenAway(c);
    const saves = e.saved.length;
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual([e.said, e.started, e.saved.length], [[MAKING], [["workcopy", "--now", FOLDER, "--reel", "2"]], saves]);
    e.said.splice(0);
    copyOf(e);
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual(e.said, [BACK, "It's open in HyperFrames.", BUTTONS]);
    assert.equal(readFileSync(join(e.project, "media", "recording.mp4"), "utf8"), "the Reel's bytes");
    assert.ok(!existsSync(e.paths.video), "moved in, not copied");
    assert.deepEqual(e.saved.at(-1).app.projects.find((p) => p.key === "reel 2").workingCopy, { bytes: 16, seconds: 1.45, fps: 30 });
    plain(e.said);
  });
  it("is not asked for the video of a Reel project whose video is in it", async (c) => {
    const e = episode(c);
    assert.equal(await run(e), 0);
    e.said.splice(0);
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual([e.said, e.started], [["It's open in HyperFrames.", BUTTONS], []]);
  });
  it("leaves a video that is not the project's where it is, in words: another size, another length by over a second, a Reel that starts elsewhere", async (c) => {
    for (const over of [{ width: 1080, height: 1920 }, { seconds: 3.6 }, { stretch: { start: 3.5, end: 4.95 } }]) {
      const e = await takenAway(c);
      copyOf(e, over);
      assert.equal(await run(e, e.saved[0]), 1, JSON.stringify(over));
      assert.deepEqual(e.said, [NOT_THE_SAME], JSON.stringify(over));
      assert.ok(existsSync(e.paths.video) && !existsSync(join(e.project, "media", "recording.mp4")));
    }
  });
  it("puts a video in whose length is within a second and whose start is within half a second of the project's", async (c) => {
    const e = await takenAway(c);
    copyOf(e, { seconds: 2.2, stretch: { start: 1.5, end: 3 } });
    assert.equal(await run(e, e.saved[0]), 0, e.said.join(" "));
    assert.ok(e.said.includes(BACK));
  });
  it("leaves a video that is not as large as its own facts say, in words", async (c) => {
    const e = await takenAway(c);
    copyOf(e, { bytes: 99 });
    assert.equal(await run(e, e.saved[0]), 1);
    assert.deepEqual(e.said, [NOT_PUT_BACK]);
    assert.ok(existsSync(e.paths.video) && !existsSync(join(e.project, "media", "recording.mp4")));
  });
  it("says a rename that fails, and a copy whose facts cannot be read, as it says them of the main video's", async (c) => {
    const e = await takenAway(c);
    copyOf(e);
    const code = await openReelInApp(e.ctx, { found: e.found, record: e.saved[0], n: 2 }, { ...e.deps, rename: () => { throw new Error("not on one disk"); } });
    assert.equal(code, 1);
    assert.deepEqual(e.said, [NOT_PUT_BACK]);
    assert.ok(existsSync(e.paths.video));
    const bad = await takenAway(c);
    copyOf(bad);
    writeFileSync(bad.paths.facts, "{ not json");
    assert.equal(await run(bad, bad.saved[0]), 1);
    assert.deepEqual(bad.said, [NOT_PUT_BACK]);
  });
  it("says the project's facts cannot be read when they cannot, and opens nothing", async (c) => {
    const e = await takenAway(c);
    copyOf(e);
    rmSync(join(e.project, "brimm", "facts.json"));
    assert.equal(await run(e, e.saved[0]), 1);
    assert.deepEqual(e.said, ["The HyperFrames project for Reel 2 of Pricing talk is on this Mac, but part of it can't be read, so it wasn't opened. Ask Jason."]);
  });
  it("waits while a video is being made, or its faces are looked for, and while Claude is reading; and asks for nothing then", async (c) => {
    const e = await takenAway(c);
    copyOf(e);
    assert.equal(takeEpisodeLock(workCopyLockOf(e.home, FOLDER), "workcopy", () => true).taken, true);
    assert.equal(await run(e, e.saved[0]), 0);
    assert.deepEqual([e.said, e.started], [[BUSY], []]);
    assert.ok(existsSync(e.paths.video), "the video is not moved from under the finder");
    const none = await takenAway(c);
    assert.equal(takeEpisodeLock(workCopyLockOf(none.home, FOLDER), "workcopy", () => true).taken, true);
    assert.equal(await run(none, none.saved[0]), 0);
    assert.deepEqual([none.said, none.started], [[BUSY], []], "a video of the episode is being made, and Reel 2's is not asked for");
    const reading = await takenAway(c);
    assert.equal(takeEpisodeLock(lockOf(reading.home, FOLDER), "read", () => true).taken, true);
    assert.equal(await run(reading, reading.saved[0]), 0);
    assert.deepEqual([reading.said, reading.started], [[STILL], []]);
  });
  it("says what the suggestion lacks: gone, or not to be read", async (c) => {
    const gone = await takenAway(c);
    writeFileSync(join(gone.folder, "reels.json"), JSON.stringify(reelsFile({ video: "Talk.mov", by: "read", made: "2026-10-28T09:00:00-04:00", candidates: [CANDIDATES[1]] })));
    assert.equal(await run(gone, gone.saved[0]), 1);
    assert.deepEqual(gone.said, ["There is no Reel 2. The Reels are 3."]);
    const lost = await takenAway(c);
    rmSync(join(lost.folder, "reels.json"));
    assert.equal(await run(lost, lost.saved[0]), 1);
    assert.deepEqual(lost.said, ["The Reel suggestions of Pricing talk cannot be read. Ask Jason."]);
    const nothing = await takenAway(c);
    writeFileSync(join(nothing.folder, "reels.json"), JSON.stringify(reelsFile({ video: "Talk.mov", by: "read", made: "2026-10-28T09:00:00-04:00", candidates: [candidate(2, 1.15, 1.15, { ranges: [], seconds: 0, failed: "it is shorter than one picture" })] })));
    assert.equal(await run(nothing, nothing.saved[0]), 1);
    assert.deepEqual(nothing.said, ["Reel 2 has nothing to show: it is shorter than one picture."]);
  });
  it("cannot put a video back for a recording that is not in the episode or that has changed, and says so in the words the main video's has", async (c) => {
    const e = await takenAway(c);
    copyOf(e);
    writeFileSync(e.raw, "the raw video's bytes, changed");
    const record = { ...e.saved[0], app: { ...e.saved[0].app, projects: e.saved[0].app.projects.map((p) => ({ ...p, from: { ...p.from, bytes: 1 } })) } };
    assert.equal(await run(e, record), 1);
    assert.deepEqual(e.said, ["The recording of Pricing talk has changed since its HyperFrames project was made, and the video that project was made from has been taken away, so it can't be opened. Ask Jason."]);
    const gone = await takenAway(c);
    copyOf(gone);
    rmSync(gone.raw);
    assert.equal(await run(gone, gone.saved[0]), 1);
    assert.deepEqual(gone.said, ["The recording of Pricing talk is not in its folder, so the video of its HyperFrames project could not be made again. Ask Jason."]);
    assert.ok(existsSync(e.paths.video) && existsSync(gone.paths.video));
  });
});

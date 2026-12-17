// `reveal "<id>" [recording|original|copy|final]` (library window design 5.4, plan L1 Task 4): the window's Show in Finder. Finder is shown
// the file by Node itself, so the window never holds a path. It follows reveal.js's rule (R12): on a strict-lock Mac (every Mac today) the
// file itself is revealed; on an open-lock Mac a copy of it, named by the video's label, in ~/BRIMM Video Work/shown/<id>/. It is in no gate
// list, so the gate refuses every video it holds; and it refuses every record the library holds as gated (library.js isLibraryGated), a
// cleared session above all, which the gate lets through. Each test is a made-up Mac (episodes.js), with stand-ins for every program: Finder
// is never opened.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { HELP, editMain } from "../edit.js";
import { newEpisode, recordFile, recordText } from "../episode.js";
import { HELD, NOT_FOR_SESSION } from "../gate.js";
import { cantOpen } from "../reveal.js";
import { episodeFilesFolder, episodeWork, workFolder } from "../settings.js";
import { workCopyKey, workCopyPaths } from "../workcopy.js";
import { FOLDER, ID, episodeFor, setup } from "./episodes.js";
import { makeLocal } from "./local-world.js";
import { MINIMUM } from "./open-world.js";

/** Run a command of edit.js by its deps: { code, said }. */
async function on(deps, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...deps, say: (line) => said.push(line) });
  return { code, said };
}
/** The one line a `--json` run says, read. */
function replyOf(r) {
  assert.equal(r.said.length, 1, `one line: ${JSON.stringify(r.said)}`);
  return JSON.parse(r.said[0]);
}

const AT = "2026-10-20T15:00:00-05:00";
const LABEL = "Video of 14 Oct, 09:12 (Mac Studio)";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: AT, private: "no" };
const WAITING_ANSWER = { state: "needs your answer", guess: "raw", seen: "wide, 0:23, 1 retake", came: "camera", match: null };
const PLAIN = { version: 3, kind: "finished", label: LABEL, answer: ANSWERED, name: { text: "Pricing talk", placeholder: false } };
/** The files of the made-up episode: its video alone. */
const FILES = { "Pricing talk.mp4": "the raw video" };
/** What the gate says of a video waiting for its answer (gate.js WAITING, edit-gate.test.js). */
const WAITING = "This video is waiting for its answer: say what it is first.";
/** HELP's lines for `reveal`, which it says for a role it does not know. */
const REVEAL_HELP = (() => {
  const lines = HELP.split("\n");
  const at = lines.findIndex((line) => line.startsWith("  node edit.js reveal "));
  const end = lines.findIndex((line, i) => i > at && line.startsWith("  node edit.js "));
  return lines.slice(at, end).join("\n");
})();

/** This Mac's deps under `lock`: "open" (its settings say open, and its Claude Code is named) or "strict" (as every Mac is today). */
const lockOf = (t, lock, more = {}) => (lock === "open" ? { ...t.ctx.deps, settings: { ...t.ctx.settings, lock: "open" }, minimum: MINIMUM, ...more } : { ...t.ctx.deps, ...more });
/** The `open -R` calls made, each its path. */
const revealedPaths = (t) => t.calls.filter((c) => c.cmd === "/usr/bin/open").map((c) => {
  assert.equal(c.args.length, 2, JSON.stringify(c.args));
  assert.equal(c.args[0], "-R");
  return c.args[1];
});

describe("reveal", () => {
  it("shows the recording in Finder on the strict lock", async () => {
    const t = setup();
    const found = episodeFor(t, { record: PLAIN, files: FILES });
    makeLocal({ t, found });
    const r = await on(lockOf(t, "strict"), "reveal", ID);
    assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the recording of Pricing talk."]], r.said.join("\n"));
    const recording = join(episodeFilesFolder(t.home, FOLDER), "Pricing talk.mp4");
    assert.ok(recording.startsWith(episodeWork(t.home, FOLDER) + "/"), recording);
    assert.ok(t.calls.some((c) => c.cmd === "/usr/bin/open" && JSON.stringify(c.args) === JSON.stringify(["-R", recording])), JSON.stringify(t.calls));
    assert.deepEqual(revealedPaths(t), [recording]);
    // The role said, and as one line, for the window.
    const json = await on(lockOf(t, "strict"), "reveal", ID, "recording", "--json");
    assert.deepEqual(replyOf(json), { ok: true, code: 0, words: ["Shown in Finder: the recording of Pricing talk."], ask: null });
    assert.deepEqual(revealedPaths(t), [recording, recording]);
    assert.deepEqual(t.opened, []);
    t.done();
  });

  it("shows the recording in its folder in Dropbox when it is kept there", async () => {
    const t = setup();
    const found = episodeFor(t, { record: PLAIN, files: FILES });
    const r = await on(lockOf(t, "strict"), "reveal", ID);
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.deepEqual(revealedPaths(t), [join(found.folder, "Pricing talk.mp4")]);
    t.done();
  });

  it("on the open lock shows a copy named by the label in shown/<id>/", async () => {
    const t = setup();
    episodeFor(t, { record: PLAIN, files: FILES });
    const cloneFile = (from, to) => {
      t.clones.push([from, to]);
      copyFileSync(from, to);
    };
    const r = await on(lockOf(t, "open", { cloneFile }), "reveal", ID, "--json");
    assert.deepEqual(replyOf(r), { ok: true, code: 0, words: ["Shown in Finder: the recording of Pricing talk."], ask: null });
    const [path] = revealedPaths(t);
    assert.ok(path.startsWith(join(workFolder(t.home), "shown", ID) + "/"), path);
    assert.equal(basename(path), "Pricing talk.mp4");
    assert.equal(t.clones.length, 1);
    assert.equal(t.clones[0][1], path);
    t.done();
  });

  it("on the open lock shows a read-only copy of the hand-off, named by the label, with no clone", async () => {
    const t = setup();
    const finished = { revision: 1, at: AT, on: "Mac Studio", handoff: "final/Pricing talk.brimm-ops.json", parts: {} };
    episodeFor(t, { record: { ...PLAIN, finished }, files: { ...FILES, "final/Pricing talk.brimm-ops.json": "{\"the\":\"hand-off\"}" } });
    const r = await on(lockOf(t, "open"), "reveal", ID, "final");
    assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the hand-off of Pricing talk."]], r.said.join("\n"));
    const [path, ...more] = revealedPaths(t);
    assert.deepEqual(more, []);
    assert.equal(path, join(workFolder(t.home), "shown", ID, "Pricing talk.brimm-ops.json"));
    assert.equal(readFileSync(path, "utf8"), "{\"the\":\"hand-off\"}");
    assert.equal(statSync(path).mode & 0o777, 0o444, "a read-only copy");
    assert.deepEqual(t.clones, [], "a hand-off is copied, never cloned");
    t.done();
  });

  it("says cantOpen on the open lock when its copy cannot be made, and shows nothing", async () => {
    const t = setup();
    episodeFor(t, { record: PLAIN, files: FILES });
    // Online-only here: a clone of it would have Dropbox bring it all over first.
    const r = await on(lockOf(t, "open", { isWhole: () => false }), "reveal", ID);
    assert.deepEqual([r.code, r.said, revealedPaths(t)], [1, [cantOpen("Pricing talk")], []]);
    t.done();
  });

  it("reveals original, copy and final, and refuses another role", async () => {
    // The original, in Original files/ in Dropbox, when the record lists it.
    {
      const t = setup();
      const found = episodeFor(t, { record: PLAIN, files: { ...FILES, "Original files/Pricing talk.mp4": "the raw video" } });
      const r = await on(lockOf(t, "strict"), "reveal", ID, "original");
      assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the original of Pricing talk."]]);
      assert.deepEqual(revealedPaths(t), [join(found.folder, "Original files", "Pricing talk.mp4")]);
      t.done();
    }
    // The copy for HyperFrames: the working copy made for its project, in the episode's own folder in BRIMM Video Work.
    {
      const t = setup();
      const found = episodeFor(t, { record: PLAIN, files: FILES });
      const raw = statSync(join(found.folder, "Pricing talk.mp4"));
      const copy = workCopyPaths(t.home, FOLDER, workCopyKey({ bytes: raw.size, mtimeMs: raw.mtimeMs }));
      mkdirSync(copy.dir, { recursive: true });
      writeFileSync(copy.video, "the working copy");
      writeFileSync(copy.facts, "{}");
      const r = await on(lockOf(t, "strict"), "reveal", ID, "copy");
      assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the copy of Pricing talk for HyperFrames."]]);
      assert.deepEqual(revealedPaths(t), [copy.video]);
      t.done();
    }
    // The copy for HyperFrames once its main project holds it.
    {
      const t = setup();
      const PROJECT = "Pricing talk main 3fa9c1";
      const IN_APP = { ...PLAIN, version: 4, app: { toolchain: "0.8.208", projects: [{ key: "main", name: PROJECT, madeAt: AT, on: "Mac Studio", from: { file: "Pricing talk.mp4", bytes: 13, modified: AT }, workingCopy: { bytes: 16, seconds: 23.423, fps: 30 }, opened: [AT], handover: false, fromSuggestion: null, state: "opened" }] } };
      episodeFor(t, { record: IN_APP, files: FILES });
      const media = join(episodeWork(t.home, FOLDER), PROJECT, "media", "recording.mp4");
      mkdirSync(join(media, ".."), { recursive: true });
      writeFileSync(media, "the working copy, in its project");
      const r = await on(lockOf(t, "strict"), "reveal", ID, "copy");
      assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the copy of Pricing talk for HyperFrames."]]);
      assert.deepEqual(revealedPaths(t), [media]);
      t.done();
    }
    // The hand-off, in final/.
    {
      const t = setup();
      const finished = { revision: 1, at: AT, on: "Mac Studio", handoff: "final/Pricing talk.brimm-ops.json", parts: {} };
      const found = episodeFor(t, { record: { ...PLAIN, finished }, files: { ...FILES, "final/Pricing talk.brimm-ops.json": "{}" } });
      const r = await on(lockOf(t, "strict"), "reveal", ID, "final");
      assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the hand-off of Pricing talk."]]);
      assert.deepEqual(revealedPaths(t), [join(found.folder, "final", "Pricing talk.brimm-ops.json")]);
      t.done();
    }
    // A role it does not show, or one whose file is not there: nothing is shown.
    {
      const t = setup();
      episodeFor(t, { record: PLAIN, files: FILES });
      for (const words of [[ID, "words"], [ID, "record"], [ID, "exports"], [ID, "recording", "again"], [ID, "--keep", "A"]]) {
        const r = await on(lockOf(t, "strict"), "reveal", ...words);
        assert.deepEqual([r.code, r.said], [2, [REVEAL_HELP]], words.join(" "));
      }
      for (const [role, what] of [["original", "The original of Pricing talk"], ["copy", "The copy of Pricing talk for HyperFrames"], ["final", "The hand-off of Pricing talk"]]) {
        const r = await on(lockOf(t, "strict"), "reveal", ID, role);
        assert.deepEqual([r.code, r.said], [1, [`${what} is not on this Mac: ask Jason.`]], role);
      }
      assert.deepEqual([revealedPaths(t), t.opened], [[], []]);
      t.done();
    }
    assert.ok(REVEAL_HELP.includes("recording|original|copy|final"), REVEAL_HELP);
  });

  describe("what it refuses", () => {
    const SECRET = /ZZCLIENTZZ/;
    const SESSION_ID = "e-20261020-5e5510";
    const SESSION_FOLDER = "2026-10-20 ZZCLIENTZZ coaching (Mac Studio)";
    const SESSION_LABEL = "Video of 20 Oct, 15:00 (Mac Studio)";
    const HELD_ID = "e-20261021-4e1d00";
    const HELD_FOLDER = "2026-10-21 ZZCLIENTZZ coaching edit (Mac Studio)";
    const HELD_LABEL = "Video of 21 Oct, 10:00 (Mac Studio)";
    const MARK = { marked: AT, on: "Mac Studio", teachings: null, cleared: null };
    const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, session: MARK, name: { text: "ZZCLIENTZZ coaching", placeholder: false } };
    /** A cleared session as edit.js writes it (`kind … --clear-session`): its kind is what the video really is, never "session"
        (CLEAR_BY_KIND), with its mark kept and cleared. Only the mark says it was a session, and gate.js passes it. */
    const CLEARED = { ...SESSION, kind: "finished", answer: { ...ANSWERED, private: "no" }, session: { ...MARK, cleared: { at: AT, on: "Mac Studio", to: "finished", confirmed: "dialog" } } };
    /** A cleared mark on a record still of kind "session", a shape edit.js does not write: refused all the same. */
    const CLEARED_KIND_SESSION = { ...SESSION, session: { ...MARK, cleared: { at: AT, on: "Mac Studio", to: "finished", confirmed: "dialog" } } };
    const HELD_BESIDE = { kind: "finished", answer: ANSWERED, versionOf: SESSION_ID, name: { text: "ZZCLIENTZZ coaching edit", placeholder: false } };
    const PART = { version: 5, kind: null, answer: { ...WAITING_ANSWER, state: "part", by: "Mac Studio", on: "Mac Studio", at: AT, private: "no" }, partOf: { id: "e-20261104-ccccc1", as: "talking", shot: null, client: false } };

    /** An episode whose folder and video file are named from the client's, as a dropped Zoom file's are, with `over` on its first record. */
    function clientEpisode(t, { id, folder, video, label, over }) {
      const at = join(t.root, "Episodes", folder);
      mkdirSync(join(at, "record"), { recursive: true });
      writeFileSync(join(at, video), "video");
      const first = newEpisode({ id, machine: "Mac Studio", at: AT, video: { file: video, bytes: 5, seconds: 120, created: null }, kind: null, writer: { commit: "c709b57", on: "Mac Studio" }, files: { [video]: 5 }, answer: WAITING_ANSWER, label });
      writeFileSync(recordFile(at, 1), recordText({ ...first, rev: 1, ...over }));
    }
    const session = (t, over) => clientEpisode(t, { id: SESSION_ID, folder: SESSION_FOLDER, video: "Zoom call ZZCLIENTZZ.mov", label: SESSION_LABEL, over });

    /** Run reveal of `id` under both locks, for every role and by --json too, on the Mac `make` builds: each says `why` alone, ends with 1, and nothing is opened or run. */
    async function refused(what, make, id, why) {
      for (const lock of ["strict", "open"]) {
        for (const role of [[], ["recording"], ["original"], ["copy"], ["final"]]) {
          for (const json of [false, true]) {
            const t = setup();
            make(t);
            const r = await on(lockOf(t, lock), "reveal", id, ...role, ...(json ? ["--json"] : []));
            const asked = `${what}, ${lock}, ${role.join(" ") || "no role"}${json ? ", --json" : ""}`;
            const words = json ? replyOf(r).words : r.said;
            assert.deepEqual([r.code, words], [1, [why]], asked);
            assert.deepEqual([t.calls, t.opened, t.started, t.clones], [[], [], [], []], asked);
            assert.ok(!words.some((line) => SECRET.test(line)), `${asked}: ${words.join("\n")}`);
            t.done();
          }
        }
      }
    }

    it("is refused for waiting, uncleared session, held-beside and part in the gate's own words", async () => {
      await refused("a video waiting for its answer", (t) => clientEpisode(t, { id: SESSION_ID, folder: SESSION_FOLDER, video: "Zoom call ZZCLIENTZZ.mov", label: SESSION_LABEL, over: {} }), SESSION_ID, WAITING);
      await refused("a session not cleared", (t) => session(t, SESSION), SESSION_ID, NOT_FOR_SESSION);
      await refused("a video held beside a session", (t) => {
        session(t, SESSION);
        clientEpisode(t, { id: HELD_ID, folder: HELD_FOLDER, video: "Zoom call ZZCLIENTZZ edit.mov", label: HELD_LABEL, over: HELD_BESIDE });
      }, HELD_ID, HELD);
      await refused("a footage part", (t) => clientEpisode(t, { id: HELD_ID, folder: HELD_FOLDER, video: "Zoom call ZZCLIENTZZ part.mov", label: HELD_LABEL, over: PART }), HELD_ID, WAITING);
    });

    it("refuses a cleared session in NOT_FOR_SESSION's words", async () => {
      await refused("a cleared session", (t) => session(t, CLEARED), SESSION_ID, NOT_FOR_SESSION);
      await refused("a cleared mark on a record of kind session", (t) => session(t, CLEARED_KIND_SESSION), SESSION_ID, NOT_FOR_SESSION);
      // Found by its label too, which is how the window names it.
      {
        const t = setup();
        session(t, CLEARED);
        const r = await on(lockOf(t, "strict"), "reveal", SESSION_ID);
        assert.deepEqual([r.code, r.said, revealedPaths(t)], [1, [NOT_FOR_SESSION], []]);
        t.done();
      }
      // A video beside a cleared session is held by no gate, and is no session: it is shown as any video is, by its own name.
      const t = setup();
      session(t, CLEARED);
      clientEpisode(t, { id: HELD_ID, folder: HELD_FOLDER, video: "Pricing edit.mov", label: HELD_LABEL, over: { ...HELD_BESIDE, name: { text: "Pricing edit", placeholder: false } } });
      const r = await on(lockOf(t, "strict"), "reveal", HELD_ID);
      assert.deepEqual([r.code, r.said], [0, ["Shown in Finder: the recording of Pricing edit."]]);
      t.done();
    });

    it("refuses a plan in NOT_PLANNED_YET's words", async () => {
      const t = setup();
      const made = await on({ ...t.ctx.deps, rand: () => 0.25 }, "plan", "new", "Too many SKUs");
      assert.equal(made.code, 0, made.said.join("\n"));
      const r = await on(lockOf(t, "strict"), "reveal", "Too many SKUs");
      assert.deepEqual([r.code, r.said, revealedPaths(t)], [1, [`"Too many SKUs" is a planned video, and it isn't made from its footage yet.`], []]);
      t.done();
    });
  });

  it("says only lines of the library's approval list, part by part", async () => {
    const words = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
    const listed = new Set(words.engine);
    assert.ok(listed.has("Shown in Finder: <what>."), "the approval list holds reveal's line");
    assert.ok(listed.has("<What> is not on this Mac: ask Jason."), "and its line for a file not here");
    assert.ok(listed.has(cantOpen("<name>")), "and its line for a copy the open lock cannot make");
    /** The <what> phrases on the list: each names the video by <name>. */
    const whats = words.engine.filter((w) => w.startsWith("the ") && w.includes("<name>"));
    const capital = (w) => w[0].toUpperCase() + w.slice(1);
    /** Whether `line`, which names the video `name`, is a line of the list once its name and its <what> are put back as markers. */
    const onList = (line, name) => {
      const marked = line.split(name).join("<name>");
      return listed.has(marked) || whats.some((w) => listed.has(marked.replace(w, "<what>")) || listed.has(marked.replace(capital(w), "<What>")));
    };
    const said = [];
    const t = setup();
    const finished = { revision: 1, at: AT, on: "Mac Studio", handoff: "final/Pricing talk.brimm-ops.json", parts: {} };
    episodeFor(t, { record: { ...PLAIN, finished }, files: { ...FILES, "Original files/Pricing talk.mp4": "the raw video", "final/Pricing talk.brimm-ops.json": "{}" } });
    for (const role of ["recording", "original", "copy", "final"]) said.push(...(await on(lockOf(t, "strict"), "reveal", ID, role)).said);
    t.done();
    const bare = setup();
    episodeFor(bare, { record: PLAIN, files: FILES });
    for (const role of ["original", "copy", "final"]) said.push(...(await on(lockOf(bare, "strict"), "reveal", ID, role)).said);
    bare.done();
    // The open lock: a copy shown, and, when its copy cannot be made (online-only here), cantOpen.
    const open = setup();
    episodeFor(open, { record: PLAIN, files: FILES });
    said.push(...(await on(lockOf(open, "open"), "reveal", ID)).said);
    said.push(...(await on(lockOf(open, "open", { isWhole: () => false }), "reveal", ID)).said);
    open.done();
    assert.equal(said.length, 9, said.join("\n"));
    assert.ok(said.some((line) => line.startsWith("Shown in Finder: ")) && said.some((line) => line.endsWith(" is not on this Mac: ask Jason.")), said.join("\n"));
    assert.ok(said.includes(cantOpen("Pricing talk")), said.join("\n"));
    for (const line of said) assert.ok(onList(line, "Pricing talk"), `"${line}" is on the approval list, part by part`);
    // Every <what> reveal says is on the list.
    for (const what of ["the recording of <name>", "the original of <name>", "the copy of <name> for HyperFrames", "the hand-off of <name>"]) assert.ok(listed.has(what), what);
  });

  it("says the help, and ends with 2, with no words", async () => {
    const t = setup();
    const r = await on(t.ctx.deps, "reveal");
    assert.deepEqual([r.code, r.said, revealedPaths(t)], [2, [HELP], []]);
    t.done();
  });
});

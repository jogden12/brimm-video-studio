// `which "<video>" --copy-only` (library window design 5.2 and 5.4, plan L1 Task 3): the window's Play opens only the copy `which` makes,
// never the video's own file, whose name QuickTime Player's title bar shows on a screen she may share. Where `which` alone would fall back
// to the real file, `--copy-only` refuses and opens nothing. A session, cleared or not, and a video held beside one are named by their
// label (the library's one name rule), never by a session's own chosen name. Each test is a made-up Mac (episodes.js), with stand-ins for
// every program: QuickTime Player is never opened.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { editMain } from "../edit.js";
import { newEpisode, recordFile, recordText } from "../episode.js";
import { cantOpen } from "../reveal.js";
import { episodeWork, workFolder } from "../settings.js";
import { FOLDER, ID, episodeFor, setup } from "./episodes.js";
import { MINIMUM } from "./open-world.js";

/** Run a command of edit.js by its deps: { code, said }. */
async function on(deps, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...deps, say: (line) => said.push(line) });
  return { code, said };
}

const AT = "2026-10-20T15:00:00-05:00";
const LABEL = "Video of 14 Oct, 09:12 (Mac Studio)";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: AT, private: "no" };
const WAITING = { version: 3, kind: null, label: LABEL, answer: { state: "needs your answer", guess: "raw", seen: "wide, 0:23, 1 retake", came: "camera", match: null } };
const PLAIN = { version: 3, kind: "finished", label: LABEL, answer: ANSWERED, name: { text: "Pricing talk", placeholder: false } };
/** The files of the made-up episode: its video alone. */
const FILES = { "Pricing talk.mp4": "the raw video" };

/** This Mac's deps with `over` laid on its settings and `more` on the deps. */
const withSettings = (t, over, more = {}) => ({ ...t.ctx.deps, settings: { ...t.ctx.settings, ...over }, ...more });
/** This Mac's deps under `lock`: "open" (its settings say open, and its Claude Code is named) or "strict" (as every Mac is today). */
const lockOf = (t, lock, more = {}) => (lock === "open" ? withSettings(t, { lock: "open" }, { minimum: MINIMUM, ...more }) : { ...t.ctx.deps, ...more });
/** The folder `which` makes its copy of the made-up episode in under `lock`. */
const shownDir = (t, lock, id = ID, folder = FOLDER) => (lock === "open" ? join(workFolder(t.home), "shown", id) : join(episodeWork(t.home, folder), "shown"));
/** The one line a `--json` run says, read. */
function replyOf(r) {
  assert.equal(r.said.length, 1, `one line: ${JSON.stringify(r.said)}`);
  return JSON.parse(r.said[0]);
}

describe("which --copy-only", () => {
  it("opens the shown copy when the recording is whole", async () => {
    for (const lock of ["strict", "open"]) {
      const t = setup();
      const found = episodeFor(t, { record: PLAIN, files: FILES });
      const r = await on(lockOf(t, lock), "which", "Pricing talk", "--copy-only");
      assert.equal(r.code, 0, r.said.join("\n"));
      assert.deepEqual(r.said, ["Opened Pricing talk in QuickTime Player on this Mac."], lock);
      assert.equal(t.opened.length, 1, lock);
      const [app, path] = t.opened[0];
      assert.equal(app, "QuickTime Player");
      assert.ok(path.startsWith(shownDir(t, lock) + "/"), `${lock}: ${path}`);
      assert.ok(!path.startsWith(found.folder + "/"), `${lock}: never the episode folder: ${path}`);
      // And as one line, for the window.
      const json = await on(lockOf(t, lock), "which", "Pricing talk", "--copy-only", "--json");
      assert.deepEqual(replyOf(json), { ok: true, code: 0, words: ["Opened Pricing talk in QuickTime Player on this Mac."], ask: null }, lock);
      assert.equal(t.opened.length, 2, lock);
      assert.ok(t.opened[1][1].startsWith(shownDir(t, lock) + "/"), lock);
      t.done();
    }
  });

  it("refuses, and opens nothing, when only the real file would open", async () => {
    // Strict lock: `which` alone would open the video's own file in each of these.
    const cases = [
      ["a video waiting for her answer, not whole here", WAITING, LABEL, { isWhole: () => false }],
      ["an answered video, not whole here", PLAIN, "Pricing talk", { isWhole: () => false }],
      ["an answered video on another disk", PLAIN, "Pricing talk", { sameDisk: () => false }]
    ];
    for (const [what, record, name, more] of cases) {
      const t = setup();
      episodeFor(t, { record, files: FILES });
      const r = await on(lockOf(t, "strict", more), "which", name, "--copy-only");
      assert.deepEqual([r.code, r.said, t.opened], [1, [cantOpen(name)], []], what);
      const json = await on(lockOf(t, "strict", more), "which", name, "--copy-only", "--json");
      assert.equal(json.code, 1, what);
      assert.deepEqual(replyOf(json), { ok: false, code: 1, words: [cantOpen(name)], ask: null }, what);
      assert.deepEqual(t.opened, [], what);
      t.done();
    }
  });

  it("never says ZZCLIENTZZ", async () => {
    const SECRET = /ZZCLIENTZZ/;
    const SESSION_ID = "e-20261020-5e5510";
    const SESSION_FOLDER = "2026-10-20 ZZCLIENTZZ coaching (Mac Studio)";
    const SESSION_LABEL = "Video of 20 Oct, 15:00 (Mac Studio)";
    const HELD_ID = "e-20261021-4e1d00";
    const HELD_FOLDER = "2026-10-21 ZZCLIENTZZ coaching edit (Mac Studio)";
    const HELD_LABEL = "Video of 21 Oct, 10:00 (Mac Studio)";
    const MARK = { marked: AT, on: "Mac Studio", teachings: null, cleared: null };
    const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, session: MARK, name: { text: "ZZCLIENTZZ coaching", placeholder: false } };
    const CLEARED = { ...SESSION, session: { ...MARK, cleared: { at: AT, on: "Mac Studio", to: "finished", confirmed: "dialog" } } };
    const HELD = { kind: "finished", answer: ANSWERED, versionOf: SESSION_ID, name: { text: "ZZCLIENTZZ coaching edit", placeholder: false } };

    /** An episode whose folder and video file are named from the client's, as a dropped Zoom file's are, with `over` on its first record. */
    function clientEpisode(t, { id, folder, video, label, over }) {
      const at = join(t.root, "Episodes", folder);
      mkdirSync(join(at, "record"), { recursive: true });
      writeFileSync(join(at, video), "video");
      const first = newEpisode({ id, machine: "Mac Studio", at: AT, video: { file: video, bytes: 5, seconds: 120, created: null }, kind: null, writer: { commit: "c709b57", on: "Mac Studio" }, files: { [video]: 5 }, answer: WAITING.answer, label });
      writeFileSync(recordFile(at, 1), recordText({ ...first, rev: 1, ...over }));
    }
    // The session's own name is not its file's (episode.js shownName would name a session not cleared by its label if it were).
    const session = (t, over) => clientEpisode(t, { id: SESSION_ID, folder: SESSION_FOLDER, video: "Zoom call ZZCLIENTZZ.mov", label: SESSION_LABEL, over });
    const cases = [
      ["a session not cleared", (t) => session(t, SESSION), SESSION_LABEL, SESSION_ID, SESSION_FOLDER],
      ["a cleared session", (t) => session(t, CLEARED), SESSION_LABEL, SESSION_ID, SESSION_FOLDER],
      ["a video held beside a session", (t) => {
        session(t, SESSION);
        clientEpisode(t, { id: HELD_ID, folder: HELD_FOLDER, video: "Zoom call ZZCLIENTZZ edit.mov", label: HELD_LABEL, over: HELD });
      }, HELD_LABEL, HELD_ID, HELD_FOLDER]
    ];
    for (const lock of ["strict", "open"]) {
      for (const [what, make, label, id, folder] of cases) {
        const t = setup();
        make(t);
        // Each clone `which` makes is written down (edit.js cloneWhole), and made as a plain copy here.
        const cloneFile = (from, to) => {
          t.clones.push([from, to]);
          copyFileSync(from, to);
        };
        const said = [];
        for (const json of [false, true]) {
          const r = await on(lockOf(t, lock, { cloneFile }), "which", label, "--copy-only", ...(json ? ["--json"] : []));
          assert.equal(r.code, 0, `${lock}, ${what}: ${r.said.join("\n")}`);
          said.push(...(json ? replyOf(r).words : r.said));
        }
        assert.deepEqual(said, [`Opened ${label} in QuickTime Player on this Mac.`, `Opened ${label} in QuickTime Player on this Mac.`], `${lock}, ${what}`);
        assert.ok(!said.some((line) => SECRET.test(line)), `${lock}, ${what}: ${said.join("\n")}`);
        // On a strict-lock Mac the copy's folder is the episode's own shown/ (named from the dropped file, as always): its file's name, which
        // QuickTime Player's title bar shows, holds no client's name. On an open-lock Mac its whole path holds none (shown/<id>/).
        const seen = (path) => (lock === "open" ? path : basename(path));
        assert.equal(t.clones.length, 2, `${lock}, ${what}`);
        assert.equal(t.opened.length, 2, `${lock}, ${what}`);
        for (const [, to] of t.clones) assert.ok(!SECRET.test(seen(to)), `${lock}, ${what}: ${to}`);
        for (const [app, path] of t.opened) {
          assert.equal(app, "QuickTime Player");
          assert.ok(!SECRET.test(seen(path)), `${lock}, ${what}: ${path}`);
          assert.ok(path.startsWith(shownDir(t, lock, id, folder) + "/"), `${lock}, ${what}: ${path}`);
        }
        t.done();
      }
    }
  });
});

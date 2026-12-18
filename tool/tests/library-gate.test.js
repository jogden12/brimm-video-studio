// The library's gate as a leaf of its own (plan 2026-12-18-library-window-l3, Task 0): isSessionRecord and isLibraryGated, moved from
// library.js as they were, so that posters.js and originals.js can ask the gate without reaching library.js and its imports (library.js →
// app.js → unedited.js → filing.js → posters.js would be a cycle). library.js re-exports both, and answers as it did.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { newPlannedEpisode } from "../episode.js";
import * as library from "../library.js";
import * as libraryGate from "../library-gate.js";

const SOURCE = readFileSync(fileURLToPath(new URL("../library-gate.js", import.meta.url)), "utf8");

const ANSWERED = Object.freeze({ id: "e-20261212-aaaaaa", kind: "short video", label: "Video of 12 Dec, 10:42 (Mac Studio)", video: { file: "ZZCLIENTZZ holiday.mov" }, name: { text: "Holiday hours", placeholder: false }, answer: { state: "answered" } });
const WAITING = Object.freeze({ id: "e-20261214-bbbbbb", kind: null, label: "Video of 14 Dec, 10:42 (Mac Studio)", video: { file: "ZZCLIENTZZ.mov" }, name: { text: "ZZCLIENTZZ", placeholder: true }, answer: { state: "waiting" } });
const LEFT = Object.freeze({ ...WAITING, answer: { state: "not for brimm-video" } });
const SESSION = Object.freeze({ id: "e-20261212-cccccc", kind: "session", label: "Session, 2026-12-12", video: { file: "ZZCLIENTZZ call.mp4" }, name: { text: "ZZCLIENTZZ coaching" }, session: { cleared: null } });
/** A cleared session as edit.js kind --clear-session writes it: of the kind the video really is, with its mark kept. */
const CLEARED = Object.freeze({ ...SESSION, kind: "finished", session: { marked: "2026-12-12T10:00:00-05:00", on: "Mac Studio", teachings: null, cleared: { at: "2026-12-12T11:00:00-05:00", on: "Mac Studio", to: "finished", confirmed: "dialog" } } });
const PLAN = Object.freeze({ ...newPlannedEpisode({ id: "e-20261104-3fa9c1", machine: "Mac Studio", at: "2026-11-04T09:12:00-05:00", title: "Too many SKUs", route: "script", voice: null, writer: { commit: "c709b57", on: "Mac Studio" } }), rev: 1 });

describe("library-gate.js, the library's gate as a leaf", () => {
  it("imports only episode.js and gate.js", () => {
    const names = [...SOURCE.matchAll(/from\s+"\.\/([^"]+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual([...new Set(names)], ["episode.js", "gate.js"]);
    assert.doesNotMatch(SOURCE, /from\s+"\.\.?\/(?!episode\.js"|gate\.js")/, "no other file of the tool");
  });

  it("answers as library.js did", () => {
    assert.equal(library.isLibraryGated, libraryGate.isLibraryGated, "library.js re-exports the leaf's own function");
    assert.equal(library.isSessionRecord, libraryGate.isSessionRecord);
    const cases = [
      ["a session", SESSION, {}, true, true],
      ["a cleared session", CLEARED, {}, true, true],
      ["an unanswered video", WAITING, {}, true, false],
      ["a left-alone video", LEFT, {}, true, false],
      ["a part", ANSWERED, { part: true }, true, false],
      ["a version held beside a session", ANSWERED, { held: true }, true, false],
      ["an answered video", ANSWERED, {}, false, false],
      ["a plan", PLAN, {}, false, false]
    ];
    for (const [what, record, how, isGated, isSession] of cases) {
      assert.equal(libraryGate.isLibraryGated(record, how), isGated, what);
      assert.equal(library.isLibraryGated(record, how), libraryGate.isLibraryGated(record, how), what);
      assert.equal(libraryGate.isSessionRecord(record), isSession, what);
      assert.equal(library.isSessionRecord(record), libraryGate.isSessionRecord(record), what);
    }
    for (const nothing of [null, undefined, "ZZCLIENTZZ", 7]) assert.equal(libraryGate.isSessionRecord(nothing), false);
  });

  it("leaves library.js's own name rule working, which uses both", () => {
    assert.equal(library.nameOf({ kind: "video", record: SESSION }), "Session, 2026-12-12");
    assert.equal(library.nameOf({ kind: "video", record: CLEARED }), "Session, 2026-12-12");
    assert.equal(library.nameOf({ kind: "video", record: ANSWERED }), "Holiday hours");
  });
});

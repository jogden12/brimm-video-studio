// Upkeep's record (upkeep.json) and its note (upkeep-note.json), and the commands the Swift half calls to keep them: begin, handed and
// ended (Phase 3 Task 6). Each test has a home of its own; nothing here reaches launchd: `kick` is a stand-in that counts its calls.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { settingsFile } from "../settings.js";
import { UPDATING, updatingFile, updatingWhy } from "../busy.js";
import {
  ENDED_CODES,
  FINISH_HELD_MS,
  FINISH_TRIES,
  RECORDED,
  REEL_KIT_REASONS,
  REEL_KIT_TRIES,
  UPKEEP_LOOK_MS,
  UPKEEP_NOTE_FRESH_MS,
  readNote,
  readUpkeep,
  removeNote,
  updateFault,
  updateReady,
  upkeepFile,
  upkeepNoteFile,
  writeUpkeep
} from "../upkeep-record.js";
import { upkeepMain } from "../upkeep.js";

const NOW = Date.parse("2026-12-05T14:00:00.000Z");
const INSTALLED = { mode: "installed", version: "1.0.0", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "", broken: false };
const EMPTY = { version: 1, finish: null, outcome: null, looked: null, reelKit: null, ready: null };
const USAGE = "Say: node upkeep.js, or node upkeep.js begin, or node upkeep.js handed, or node upkeep.js ended --code <code>";

/** Runs `fn` with a new home folder, and takes the folder away after. */
function withHome(fn) {
  const home = mkdtempSync(join(tmpdir(), "brimm-upkeep-record-"));
  try {
    return fn(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** upkeepMain with this file's stand-ins: { code, kicks, said, errors }. */
function run(home, argv, { build = INSTALLED, now = NOW } = {}) {
  const out = { kicks: 0, said: [], errors: [] };
  out.code = upkeepMain(argv, { home, build, now: () => now, env: {}, kick: () => out.kicks++, say: (line) => out.said.push(line), sayError: (line) => out.errors.push(line) });
  return out;
}

describe("upkeep's record and its note", () => {
  it("names its files and times", () => {
    const support = dirname(settingsFile("/h"));
    assert.equal(upkeepFile("/h"), join(support, "upkeep.json"));
    assert.equal(upkeepNoteFile("/h"), join(support, "upkeep-note.json"));
    assert.equal(UPKEEP_NOTE_FRESH_MS, 300000);
    assert.equal(UPKEEP_LOOK_MS, 10800000);
    assert.equal(FINISH_TRIES, 3);
    assert.equal(FINISH_HELD_MS, 86400000);
    assert.deepEqual(ENDED_CODES, ["none", "needs-person", "download", "timeout", "busy", "window"]);
    assert.deepEqual(RECORDED, ["none", "needs-person", "download", "timeout"]);
    // Reel Kit's: the failed stages in a row that hold the chore a day (here, so that `reelkit status` reads the same number without
    // loading upkeep.js), and the reasons the chore's answer carries, "" for one that needs none.
    assert.equal(REEL_KIT_TRIES, 3);
    assert.deepEqual(REEL_KIT_REASONS, ["", "room", "slice", "stopped", "busy", "updating", "noKit", "notYet", "refused", "failing"]);
  });

  it("an empty or broken record reads as the empty one", () => {
    withHome((home) => {
      assert.deepEqual(readUpkeep(home), EMPTY);
      mkdirSync(dirname(upkeepFile(home)), { recursive: true });
      for (const text of ["{", '{"version":2}', "[]", "null"]) {
        writeFileSync(upkeepFile(home), text);
        assert.deepEqual(readUpkeep(home), EMPTY, text);
      }
    });
  });

  it("a record that was written reads back as it was", () => {
    withHome((home) => {
      const record = { version: 1, finish: { build: 5, failures: 2, unrecorded: false, at: "2026-12-05T13:00:00.000Z" }, outcome: { code: "timeout", build: 5, at: "2026-12-05T12:00:00.000Z" }, looked: { at: "2026-12-05T12:00:00.000Z" }, reelKit: null, ready: { build: 6, at: "2026-12-05T12:30:00.000Z" } };
      assert.equal(writeUpkeep(home, record), true);
      assert.deepEqual(readUpkeep(home), record);
      assert.equal(readFileSync(upkeepFile(home), "utf8").endsWith("\n"), true);
    });
  });

  it("keeps Reel Kit's record through every other write, and reads one that will not do as null", () => {
    withHome((home) => {
      const reelKit = { stage: "models", state: "failed", reason: "failing", done: 6, total: 11, failures: 2, at: "2026-12-05T13:30:00.000Z", build: 5, wholeAt: null, credit: "Reel Kit is part of a made-up course." };
      assert.equal(writeUpkeep(home, { ...readUpkeep(home), reelKit }), true);
      assert.deepEqual(readUpkeep(home).reelKit, reelKit);
      // Each other write spreads the record it read, as upkeep's run, `ended` and a finish do: Reel Kit's is kept, field for field.
      const at = new Date(NOW).toISOString();
      assert.equal(writeUpkeep(home, { ...readUpkeep(home), outcome: { code: "ok", build: 5, at }, looked: { at } }), true);
      assert.deepEqual(readUpkeep(home), { version: 1, finish: null, outcome: { code: "ok", build: 5, at }, looked: { at }, reelKit, ready: null });
      const ended = run(home, ["ended", "--code", "download"]);
      assert.equal(ended.code, 0);
      assert.deepEqual(readUpkeep(home).reelKit, reelKit);
      assert.equal(readUpkeep(home).outcome.code, "download");
      // The file stays version 1.
      assert.equal(JSON.parse(readFileSync(upkeepFile(home), "utf8")).version, 1);

      // Each of quietStep's states reads back, a stale one too, and so does a stage of "" (nothing set up yet).
      for (const state of ["fresh", "done", "skipped", "waiting", "failed", "stale"]) {
        const one = { ...reelKit, state, stage: state === "skipped" ? "" : "hyperframes" };
        writeUpkeep(home, { ...readUpkeep(home), reelKit: one });
        assert.deepEqual(readUpkeep(home).reelKit, one, state);
      }
      // So does each reason the chore's answer carries, and the time it last found Reel Kit whole.
      for (const reason of REEL_KIT_REASONS) {
        const one = { ...reelKit, state: "waiting", reason, wholeAt: "2026-12-05T12:00:00.000Z" };
        writeUpkeep(home, { ...readUpkeep(home), reelKit: one });
        assert.deepEqual(readUpkeep(home).reelKit, one, reason);
      }
      // So does a record with no credit line yet ("").
      writeUpkeep(home, { ...readUpkeep(home), reelKit: { ...reelKit, credit: "" } });
      assert.deepEqual(readUpkeep(home).reelKit, { ...reelKit, credit: "" });
      // One written before the chore kept a reason, that time or a credit line reads as one with none: reason "", wholeAt null and
      // credit "".
      const older = Object.fromEntries(Object.entries(reelKit).filter(([key]) => key !== "reason" && key !== "wholeAt" && key !== "credit"));
      mkdirSync(dirname(upkeepFile(home)), { recursive: true });
      writeFileSync(upkeepFile(home), `${JSON.stringify({ ...readUpkeep(home), reelKit: older })}\n`);
      assert.deepEqual(readUpkeep(home).reelKit, { ...older, reason: "", wholeAt: null, credit: "" });
      writeUpkeep(home, { ...readUpkeep(home), reelKit });

      // One that will not do reads as null, and the rest of the record as it was.
      const kept = readUpkeep(home);
      for (const bad of [
        { done: 12, total: 11 },
        { state: "maybe" },
        { stage: "Models" },
        { stage: "a-stage" },
        { stage: "x".repeat(21) },
        { done: -1 },
        { total: 1.5 },
        { failures: "2" },
        { at: "yesterday" },
        { at: "2026-12-05T13:30:00Z" },
        { build: 0 },
        { build: "5" },
        { reason: "full" },
        { reason: "Room" },
        { reason: 3 },
        { reason: null },
        { wholeAt: "yesterday" },
        { wholeAt: "2026-12-05T12:00:00Z" },
        { wholeAt: 5 },
        { credit: 7 },
        { credit: null },
        { credit: "a\nline" },
        { credit: "x".repeat(501) }
      ]) {
        mkdirSync(dirname(upkeepFile(home)), { recursive: true });
        writeFileSync(upkeepFile(home), `${JSON.stringify({ ...kept, reelKit: { ...reelKit, ...bad } })}\n`);
        assert.deepEqual(readUpkeep(home), { ...kept, reelKit: null }, JSON.stringify(bad));
      }
      for (const bad of ["fresh", [], 11]) {
        writeFileSync(upkeepFile(home), `${JSON.stringify({ ...kept, reelKit: bad })}\n`);
        assert.equal(readUpkeep(home).reelKit, null, JSON.stringify(bad));
      }
      // The empty record's is null: with no record at all, there is no Reel Kit's.
      rmSync(upkeepFile(home));
      assert.equal(readUpkeep(home).reelKit, null);
    });
  });

  it("a note that cannot be read has no build, and no note is null", () => {
    withHome((home) => {
      assert.equal(readNote(home, NOW), null);
      mkdirSync(dirname(upkeepNoteFile(home)), { recursive: true });
      writeFileSync(upkeepNoteFile(home), '{"version":1,"build":"5"}\n');
      utimesSync(upkeepNoteFile(home), new Date(NOW), new Date(NOW));
      assert.deepEqual(readNote(home, NOW + 2000), { build: null, age: 2000 });
      removeNote(home);
      assert.equal(existsSync(upkeepNoteFile(home)), false);
      removeNote(home);
    });
  });

  it("a note that is not a file is no note", () => {
    withHome((home) => {
      // A folder at the note's name cannot be taken away by removeNote, so it would read as an old note on every run.
      mkdirSync(upkeepNoteFile(home), { recursive: true });
      utimesSync(upkeepNoteFile(home), new Date(NOW), new Date(NOW));
      assert.equal(readNote(home, NOW + 1000), null);
    });
  });

  it("begin writes the marker and the note of this build", () => {
    withHome((home) => {
      const out = run(home, ["begin"]);
      assert.equal(out.code, 0);
      assert.equal(updatingWhy({ home, now: NOW }), UPDATING);
      assert.equal(readFileSync(upkeepNoteFile(home), "utf8"), '{"version":1,"build":5}\n');
      // The note begin wrote, its time set to NOW.
      utimesSync(upkeepNoteFile(home), new Date(NOW), new Date(NOW));
      assert.deepEqual(readNote(home, NOW + 1000), { build: 5, age: 1000 });
      assert.deepEqual(out.errors, []);
      assert.equal(out.kicks, 0);
    });
  });

  it("begin that cannot write takes away what it wrote and ends with 1", () => {
    withHome((home) => {
      // The note's name is a folder, so the note cannot be renamed into place; the marker is taken away again.
      mkdirSync(join(upkeepNoteFile(home), "x"), { recursive: true });
      const out = run(home, ["begin"]);
      assert.equal(out.code, 1);
      assert.equal(existsSync(updatingFile(home)), false);
    });
  });

  it("handed writes the note again, and its time is the hand-over's", () => {
    withHome((home) => {
      assert.equal(run(home, ["begin"]).code, 0);
      // The note's time is the file system's, so it is set an hour before the real time, not NOW.
      const old = Date.now() - 3600000;
      utimesSync(upkeepNoteFile(home), new Date(old), new Date(old));
      assert.equal(run(home, ["handed"]).code, 0);
      assert.ok(statSync(upkeepNoteFile(home)).mtimeMs > old + 1000);
      assert.equal(readFileSync(upkeepNoteFile(home), "utf8"), '{"version":1,"build":5}\n');
    });
  });

  it("handed keeps the build begin wrote and renews only the note's time, even once the bundle on disk is the new build", () => {
    withHome((home) => {
      assert.equal(run(home, ["begin"]).code, 0);
      const old = Date.now() - 3600000;
      utimesSync(upkeepNoteFile(home), new Date(old), new Date(old));
      // The install landed before the hand-over: handed runs from the swapped bundle, build 6.
      assert.equal(run(home, ["handed"], { build: { ...INSTALLED, build: 6 } }).code, 0);
      assert.equal(readFileSync(upkeepNoteFile(home), "utf8"), '{"version":1,"build":5}\n');
      assert.ok(statSync(upkeepNoteFile(home)).mtimeMs > old + 1000);
    });
    // A note that cannot be read, or none at all: handed writes the bundle's build, as it always has.
    for (const text of ["{", null]) {
      withHome((home) => {
        if (text !== null) {
          mkdirSync(dirname(upkeepNoteFile(home)), { recursive: true });
          writeFileSync(upkeepNoteFile(home), text);
        }
        assert.equal(run(home, ["handed"], { build: { ...INSTALLED, build: 6 } }).code, 0, String(text));
        assert.equal(readFileSync(upkeepNoteFile(home), "utf8"), '{"version":1,"build":6}\n', String(text));
      });
    }
  });

  it("ended takes the marker and the note away, asks the import to look, and records the outcome", () => {
    withHome((home) => {
      const at = new Date(NOW).toISOString();
      assert.equal(run(home, ["begin"]).code, 0);
      let out = run(home, ["ended", "--code", "needs-person"]);
      assert.equal(out.code, 0);
      assert.equal(existsSync(upkeepNoteFile(home)), false);
      assert.equal(existsSync(updatingFile(home)), false);
      assert.equal(out.kicks, 1);
      assert.deepEqual(readUpkeep(home).outcome, { code: "needs-person", build: 5, at });
      assert.deepEqual(readUpkeep(home).looked, { at });

      assert.equal(run(home, ["begin"]).code, 0);
      out = run(home, ["ended", "--code", "none"], { now: NOW + 1000 });
      assert.equal(out.code, 0);
      const later = new Date(NOW + 1000).toISOString();
      assert.deepEqual(readUpkeep(home).outcome, { code: "ok", build: 5, at: later });
      assert.deepEqual(readUpkeep(home).looked, { at: later });

      for (const code of ["window", "busy"]) {
        assert.equal(run(home, ["begin"]).code, 0);
        out = run(home, ["ended", "--code", code], { now: NOW + 5000 });
        assert.equal(out.code, 0, code);
        assert.equal(existsSync(upkeepNoteFile(home)), false, code);
        assert.equal(existsSync(updatingFile(home)), false, code);
        assert.equal(out.kicks, 1, code);
        assert.deepEqual(readUpkeep(home).outcome, { code: "ok", build: 5, at: later }, code);
        assert.deepEqual(readUpkeep(home).looked, { at: later }, code);
      }
    });
  });

  it("keeps the note of a waiting build through every other write, and reads one that will not do as null", () => {
    withHome((home) => {
      const ready = { build: 6, at: "2026-12-05T13:45:00.000Z" };
      assert.equal(writeUpkeep(home, { ...readUpkeep(home), ready }), true);
      assert.deepEqual(readUpkeep(home).ready, ready);
      // Each other write spreads the record it read, as upkeep's run, `ended`, a finish and Reel Kit's chore do: the note is kept.
      const at = new Date(NOW).toISOString();
      assert.equal(writeUpkeep(home, { ...readUpkeep(home), outcome: { code: "ok", build: 5, at }, looked: { at } }), true);
      assert.deepEqual(readUpkeep(home).ready, ready);
      assert.equal(run(home, ["ended", "--code", "download"]).code, 0);
      assert.deepEqual(readUpkeep(home).ready, ready);
      assert.equal(run(home, ["ended", "--code", "window"]).code, 0);
      assert.deepEqual(readUpkeep(home).ready, ready);
      // A record written before the note was kept reads as one with none.
      const { ready: _gone, ...older } = readUpkeep(home);
      writeFileSync(upkeepFile(home), `${JSON.stringify(older)}\n`);
      assert.equal(readUpkeep(home).ready, null);
      // One that will not do reads as null, and the rest of the record as it was.
      const kept = readUpkeep(home);
      for (const bad of [{ build: 0, at: ready.at }, { build: "6", at: ready.at }, { build: 6.5, at: ready.at }, { build: 6 }, { build: 6, at: "yesterday" }, { build: 6, at: "2026-12-05T13:45:00Z" }, "6", 6, [], null]) {
        writeFileSync(upkeepFile(home), `${JSON.stringify({ ...kept, ready: bad })}\n`);
        assert.deepEqual(readUpkeep(home), { ...kept, ready: null }, JSON.stringify(bad));
      }
    });
  });

  it("updateReady is true only while the running build is older than the noted one, never on a dev Mac or a checkout", () => {
    withHome((home) => {
      const at = "2026-12-05T13:45:00.000Z";
      assert.equal(updateReady(home, INSTALLED, {}), false);
      writeUpkeep(home, { ...readUpkeep(home), ready: { build: 6, at } });
      assert.equal(updateReady(home, INSTALLED, {}), true);
      assert.equal(updateReady(home, { ...INSTALLED, build: 6 }, {}), false);
      assert.equal(updateReady(home, { ...INSTALLED, build: 7 }, {}), false);
      // A Mac marked to run from a dev checkout, a git checkout and a build file that cannot be read are never offered a restart.
      assert.equal(updateReady(home, INSTALLED, { mode: "dev" }), false);
      assert.equal(updateReady(home, { mode: "dev" }, {}), false);
      assert.equal(updateReady(home, { ...INSTALLED, broken: true }, {}), false);
      assert.equal(updateReady(home, { mode: "installed" }, {}), false);
      assert.equal(updateReady(home, INSTALLED, undefined), true);
    });
  });

  it("ended keeps what the record says of a finish", () => {
    withHome((home) => {
      const finish = { build: 5, failures: 1, unrecorded: false, at: "2026-12-05T13:00:00.000Z" };
      assert.equal(writeUpkeep(home, { version: 1, finish, outcome: null, looked: null }), true);
      assert.equal(run(home, ["ended", "--code", "download"]).code, 0);
      assert.deepEqual(readUpkeep(home).finish, finish);
      assert.equal(readUpkeep(home).outcome.code, "download");
    });
  });

  it("updateFault says this build's outcome, and passes over an older build's", () => {
    const at = new Date(NOW).toISOString();
    assert.equal(updateFault({ ...EMPTY, outcome: { code: "timeout", build: 5, at } }, INSTALLED), "timeout");
    assert.equal(updateFault({ ...EMPTY, outcome: { code: "ok", build: 5, at } }, INSTALLED), "");
    assert.equal(updateFault(EMPTY, INSTALLED), "");
    assert.equal(updateFault({ ...EMPTY, outcome: { code: "needs-person", build: 4, at } }, INSTALLED), "");
  });

  it("updateFault passes over the outcome a finish wrote, and says one written after it", () => {
    const at = new Date(NOW).toISOString();
    const later = new Date(NOW + 1000).toISOString();
    const finish = { build: 5, failures: 1, unrecorded: false, at };
    assert.equal(updateFault({ ...EMPTY, finish, outcome: { code: "install", build: 5, at } }, INSTALLED), "");
    assert.equal(updateFault({ ...EMPTY, finish: { ...finish, unrecorded: true }, outcome: { code: "unfinished", build: 5, at } }, INSTALLED), "");
    assert.equal(updateFault({ ...EMPTY, finish, outcome: { code: "needs-person", build: 5, at: later } }, INSTALLED), "needs-person");
    assert.equal(updateFault({ ...EMPTY, finish, outcome: { code: "not-installed", build: 5, at: later } }, INSTALLED), "not-installed");
    assert.equal(updateFault({ ...EMPTY, finish: { ...finish, build: 4 }, outcome: { code: "timeout", build: 5, at } }, INSTALLED), "timeout");
  });

  it("any other words, or a build that is not installed, say how it is called and end with 2", () => {
    const cases = [
      { argv: ["begin", "x"] },
      { argv: ["ended"] },
      { argv: ["ended", "--code", "later"] },
      { argv: ["start"] },
      { argv: ["begin"], build: { mode: "dev" } },
      { argv: ["handed"], build: { ...INSTALLED, broken: true } }
    ];
    for (const { argv, build } of cases) {
      withHome((home) => {
        const out = run(home, argv, { build });
        assert.equal(out.code, 2, argv.join(" "));
        assert.deepEqual(out.errors, [USAGE], argv.join(" "));
        assert.deepEqual(out.said, []);
        assert.equal(out.kicks, 0);
        assert.equal(existsSync(dirname(settingsFile(home))), false, argv.join(" "));
      });
    }
  });
});

// Reel Kit set up back to back (release 3; docs/superpowers/specs/2026-12-03-reel-kit-back-to-back-design.md): upkeep's chore goes
// straight on to the next stage inside one quiet run, while the run says go on. Every test has stand-ins or a home of its own; none
// reaches pmset, launchd or the network. Runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REEL_KIT_RUN_MS, goesOn, onMains } from "../upkeep.js";

describe("Reel Kit back to back: which answers go on, and the power", () => {
  it("goesOn: a stage done with parts left, or a slice, goes on; nothing else does", () => {
    assert.equal(REEL_KIT_RUN_MS, 3600000);
    assert.equal(goesOn({ state: "done", reason: "", done: 3, total: 11 }), true);
    assert.equal(goesOn({ state: "waiting", reason: "slice", done: 6, total: 11 }), true);
    for (const got of [
      { state: "done", reason: "", done: 11, total: 11 },
      { state: "done", reason: "", done: 0, total: 0 },
      { state: "fresh", reason: "", done: 11, total: 11 },
      { state: "waiting", reason: "room", done: 6, total: 11 },
      { state: "waiting", reason: "stopped", done: 6, total: 11 },
      { state: "waiting", reason: "notYet", done: 0, total: 0 },
      { state: "skipped", reason: "busy", done: 0, total: 0 },
      { state: "skipped", reason: "updating", done: 0, total: 0 },
      { state: "skipped", reason: "noKit", done: 0, total: 0 },
      { state: "failed", reason: "failing", done: 6, total: 11 },
      { state: "failed", reason: "refused", done: 0, total: 0 },
      { state: "stale", reason: "", done: 6, total: 11 },
      null,
      undefined
    ]) {
      assert.equal(goesOn(got), false, JSON.stringify(got));
    }
  });

  it("onMains: only pmset's AC Power line is mains; battery, a failure or a throw is not", () => {
    const ran = [];
    const answering = (r) => onMains({ run: (program, args, options) => (ran.push([program, args, options?.timeout]), typeof r === "function" ? r() : r) });
    assert.equal(answering({ status: 0, stdout: "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true\n" }), true);
    assert.deepEqual(ran[0], ["/usr/bin/pmset", ["-g", "ps"], 5000]);
    assert.equal(answering({ status: 0, stdout: "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t80%; discharging\n" }), false);
    // Only the first line counts: a battery line that names AC further down is not mains.
    assert.equal(answering({ status: 0, stdout: "Now drawing from 'Battery Power'\n 'AC Power' detached\n" }), false);
    assert.equal(answering({ status: 1, stdout: "Now drawing from 'AC Power'\n" }), false);
    assert.equal(answering({ status: null, error: new Error("ETIMEDOUT"), stdout: "" }), false);
    assert.equal(answering({ status: 0, stdout: null }), false);
    assert.equal(
      answering(() => {
        throw new Error("ENOENT");
      }),
      false
    );
  });
});

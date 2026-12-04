// Reel Kit set up back to back (release 3; docs/superpowers/specs/2026-12-03-reel-kit-back-to-back-design.md): upkeep's chore goes
// straight on to the next stage inside one quiet run, while the run says go on. Every test has stand-ins or a home of its own; none
// reaches pmset, launchd or the network. Runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REEL_KIT_RUN_MS, goesOn, onMains, reelKitChore } from "../upkeep.js";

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

/** An answer of the chore, as reelKitChore maps quietStep's. */
const answer = (state, stage, done, more = {}) => ({ state, stage, reason: "", done, total: 11, code: null, credit: "", ...more });
const DONE1 = answer("done", "kit", 1);

/** A stand-in for reel-kit-install.js whose quietStep answers from `queue`, in order (a function is called, and may throw), and
    records each call's args; kitInHand gives the shared zip's drop. */
function kitOf(queue, onCall = () => {}) {
  const seen = { hand: 0, step: [], taken: 0 };
  const drop = { ok: true, kit: "/h/scratch/skills/reel-kit", scratch: "/h/scratch" };
  const module = {
    sharedKitZip: (root) => join(root, ".reel-kit", "reel-kit-9.9.9.zip"),
    kitInHand: () => (seen.hand++, { from: "shared", drop }),
    quietStep: async (args) => {
      seen.step.push(args);
      onCall(seen.step.length);
      const next = queue.shift();
      if (next === undefined) throw new Error("no more answers in the stand-in's queue");
      return typeof next === "function" ? next() : { ...next, why: "A line." };
    },
    takeAwayScratch: () => seen.taken++
  };
  return { seen, load: async () => module };
}
const programs = { node: "/A/node", npm: "/A/npm", curl: "/usr/bin/curl" };

describe("Reel Kit back to back: the chore's loop", () => {
  const chore = (k, more = {}) => reelKitChore({ home: "/h", root: "/R", tools: "/A", signal: new AbortController().signal, load: k.load, programs, ...more });

  it("the chore sets stages up back to back while goOn says yes, handing each to onStage but the last", async () => {
    const failed = answer("failed", "models", 7, { reason: "failing", code: 22 });
    const queue = [DONE1, answer("done", "python", 2), answer("waiting", "models", 6, { reason: "slice" }), answer("done", "models", 7), failed];
    const k = kitOf([...queue]);
    const staged = [];
    const got = await chore(k, { goOn: () => true, onStage: (a) => staged.push(a) });
    assert.deepEqual(got, failed);
    assert.equal(k.seen.step.length, 5);
    assert.deepEqual(staged, queue.slice(0, 4));
    assert.equal(k.seen.hand, 1);
    assert.equal(k.seen.taken, 1);
    // The first stage keeps the Mac awake with quietStep's own caffeinate, which lasts until upkeep's run ends; later ones start none.
    assert.equal("keepAwake" in k.seen.step[0], false);
    for (const args of k.seen.step.slice(1)) {
      assert.equal(typeof args.keepAwake, "function");
      assert.equal(args.keepAwake(process.pid), undefined);
    }
    // Every stage is asked with the same kit in hand and the chore's signal.
    assert.equal(new Set(k.seen.step.map((a) => a.drop)).size, 1);
  });

  it("each answer that does not go on ends the loop at once", async () => {
    for (const second of [
      answer("done", "cutout", 11),
      answer("fresh", "", 11),
      answer("waiting", "models", 6, { reason: "room" }),
      answer("waiting", "models", 6, { reason: "stopped" }),
      answer("skipped", "", 1, { reason: "busy" }),
      answer("skipped", "", 1, { reason: "updating" }),
      answer("stale", "models", 6),
      answer("failed", "models", 6, { reason: "failing" })
    ]) {
      const k = kitOf([DONE1, second]);
      const staged = [];
      assert.deepEqual(await chore(k, { goOn: () => true, onStage: (a) => staged.push(a) }), second, JSON.stringify(second));
      assert.equal(k.seen.step.length, 2, JSON.stringify(second));
      assert.deepEqual(staged, [DONE1], JSON.stringify(second));
      assert.equal(k.seen.taken, 1);
    }
  });

  it("goOn saying no ends the loop after the stage it was asked after", async () => {
    const says = [true, true, false];
    let asked = 0;
    const k = kitOf([DONE1, answer("done", "python", 2), answer("done", "venv", 3), answer("done", "mp", 4)]);
    const staged = [];
    const got = await chore(k, { goOn: () => says[asked++], onStage: (a) => staged.push(a.stage) });
    assert.deepEqual(got, answer("done", "venv", 3));
    assert.equal(k.seen.step.length, 3);
    assert.deepEqual(staged, ["kit", "python"]);
    assert.equal(asked, 3);
  });

  it("without goOn the chore does one stage, as before", async () => {
    const k = kitOf([DONE1, answer("done", "python", 2)]);
    assert.deepEqual(await chore(k), DONE1);
    assert.equal(k.seen.step.length, 1);
    assert.equal(k.seen.taken, 1);
  });

  it("an onStage that throws ends the loop with that answer", async () => {
    const k = kitOf([DONE1, answer("done", "python", 2)]);
    const got = await chore(k, {
      goOn: () => true,
      onStage: () => {
        throw new Error("the record could not be written");
      }
    });
    assert.deepEqual(got, DONE1);
    assert.equal(k.seen.step.length, 1);
    assert.equal(k.seen.taken, 1);
  });

  it("a goOn that throws ends the loop with that answer", async () => {
    const k = kitOf([DONE1, answer("done", "python", 2)]);
    const got = await chore(k, {
      goOn: () => {
        throw new Error("a fault");
      }
    });
    assert.deepEqual(got, DONE1);
    assert.equal(k.seen.step.length, 1);
  });

  it("a stage that throws mid-loop is failed, and the scratch is taken away once", async () => {
    const k = kitOf([
      DONE1,
      () => {
        throw new Error("a fault");
      }
    ]);
    const staged = [];
    const got = await chore(k, { goOn: () => true, onStage: (a) => staged.push(a) });
    assert.deepEqual(got, { state: "failed", stage: "", reason: "failing", done: 0, total: 0, code: null, credit: "" });
    assert.deepEqual(staged, [DONE1]);
    assert.equal(k.seen.taken, 1);
  });
});

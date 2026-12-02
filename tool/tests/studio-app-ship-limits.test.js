// The limits on the steps of tool/studio-app/ship.sh: a step that runs out of time says a question may be waiting and stops its
// command's children too, a worktree that cannot be taken away after the release, or runs out of time, is a note, and a put that runs
// out of time in step 9 puts the releases folder back. These tests wait on the limits, so they are the slowest and have a file of their own.
// The made-up world these tests share with the other studio-app-ship test files is in studio-app-ship-world.js, whose head comment says
// what it holds. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  notAMac,
  VERSION,
  stopped,
  timedOut,
  NOT_PUT_BACK,
  done,
  worktreeLeft,
  linesOf,
  lastTwo,
  said,
  cfLines,
  folderOf,
  inWorld,
} from "./studio-app-ship-world.js";

describe("ship.sh", { skip: notAMac }, () => {
  it("a step that runs out of time says a question may be waiting", () =>
    inWorld((w) => {
      // Only the step that runs out of time is timed: from when its 300-second stand-in began to when the run ended.
      const r = w.ship(["--version", VERSION, "--step-limit", "4=2"], { CURL_SLEEP: "1" });
      assert.ok(w.sleepStarted() !== null, said(r));
      assert.ok(Date.now() - w.sleepStarted() < 60000, "it ends within 60 seconds of the step's start");
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(4), stopped(4)]);
    }));

  it("a step that runs out of time stops the command's own children too, so its caller is not held", () =>
    inWorld((w) => {
      // The stand-in waits on a sleep of its own, which holds the run's output open as node --test's files or codesign would.
      const r = w.ship(["--version", VERSION, "--step-limit", "4=2"], { CURL_GRANDCHILD: "1" });
      assert.ok(w.sleepStarted() !== null, said(r));
      assert.ok(Date.now() - w.sleepStarted() < 60000, "it ends within 60 seconds of the step's start, not when the 300-second sleep does");
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(4), stopped(4)]);
    }));

  it("a worktree that cannot be taken away after the release is recorded, or runs out of time, is a note, and the run ends with 0", () => {
    for (const [args, more] of [
      [[], { WORKTREE_REMOVE_FAILS: "1" }],
      [["--step-limit", "10=20"], { WORKTREE_REMOVE_SLEEPS: "1" }],
    ]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION, ...args], more);
        assert.equal(r.status, 0, said(r));
        assert.deepEqual(lastTwo(r), [done(VERSION, 5), worktreeLeft(w.run)]);
        assert.equal(w.shipped().releases[0].build, 5);
      });
    }
  });

  it("a put that runs out of time in step 9 puts the releases folder back", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_ZIP_SLEEPS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(9), stopped(9)]);
      assert.ok(!cfLines(w).some((l) => l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(w.shippedFile), false);
    }));

  it("a put that runs out of time in step 9, whose releases folder cannot be put back, says so", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_ZIP_SLEEPS: "1", EMPTIES: join(w.run, "releases-before.txt") });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-3), [timedOut(9), NOT_PUT_BACK, stopped(9)]);
    }));
});

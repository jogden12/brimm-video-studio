// The limits on the steps of tool/studio-app/ship.sh: a step that runs out of time says a question may be waiting and stops its
// command's children too, a worktree that cannot be taken away after the release, or runs out of time, is a note, and a put that runs
// out of time in step 9 puts the releases folder back, as a signal there does; a run stopped where no trap sees it, after the appcast
// was put, gives the record command when run again. These tests wait on the limits, or on a signal, so they are the slowest and have a
// file of their own.
// The made-up world these tests share with the other studio-app-ship test files is in studio-app-ship-world.js, whose head comment says
// what it holds. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  notAMac,
  VERSION,
  stopped,
  timedOut,
  NOT_PUT_BACK,
  SIGNAL_PUT_BACK,
  liveUnrecorded,
  putNotRecorded,
  recordCommand,
  PROMOTE_NOT_READ,
  promotedCommand,
  pasted,
  appcastTo,
  done,
  BACKUP,
  worktreeLeft,
  linesOf,
  lastTwo,
  said,
  cfLines,
  folderOf,
  inWorld,
  inWorldAsync,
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
        assert.deepEqual(linesOf(r.stdout).slice(-3), [done(VERSION, 5), worktreeLeft(w.run), BACKUP]);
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

  it("a TERM during step 9's put puts the releases folder back as it was before step 8, and lets the lock go", () =>
    inWorldAsync(async (w) => {
      const before = folderOf(w.releases);
      // cf puts the zip, then sleeps, as a put that takes long; TERM comes to the run's group then.
      const r = await w.shipSignalled(["--version", VERSION], { CF_SLEEPS: ".zip" }, w.sleepers, "SIGTERM");
      const why = `${JSON.stringify(r.signal)} ${r.status}\n${r.stdout}${r.stderr}`;
      assert.deepEqual(linesOf(r.stdout).slice(-2), [SIGNAL_PUT_BACK, stopped(9)], why);
      assert.deepEqual(folderOf(w.releases), before, why);
      assert.ok(!cfLines(w).some((l) => l.includes("appcast.xml")), w.ranText());
      assert.equal(readFileSync(join(w.bucket, "appcast.xml"), "utf8"), appcastTo(4));
      assert.equal(existsSync(w.shippedFile), false);
    }));

  it("a TERM during the appcast's put says the record command, as a time-out after the put does, and leaves the releases folder as it is", () =>
    inWorldAsync(async (w) => {
      const r = await w.shipSignalled(["--version", VERSION], { CF_SLEEPS: "appcast.xml" }, w.sleepers, "SIGTERM");
      const lines = linesOf(r.stdout);
      assert.deepEqual([lines.at(-3), lines.at(-1)], [putNotRecorded(5), stopped(9)], r.stdout + r.stderr);
      assert.match(lines.at(-2), recordCommand(w));
      // The releases folder keeps this release's appcast, which the live feed holds now.
      assert.equal(readFileSync(join(w.releases, "appcast.xml"), "utf8"), appcastTo(5));
      assert.equal(existsSync(w.shippedFile), false);
    }));

  it("a TERM during a promotion's read back, after its put, says the record command and the step it stopped at", () =>
    inWorldAsync(
      async (w) => {
        // The third read of the live feed, the one after the promoted appcast was put and moved over the releases folder's, sleeps.
        const r = await w.shipSignalled(["--promote", "5", "--without-canary"], { CURL_FEED_SLEEPS: "3" }, w.sleepers, "SIGTERM");
        const lines = linesOf(r.stdout);
        const why = `${JSON.stringify(r.signal)} ${r.status}\n${r.stdout}${r.stderr}`;
        assert.equal(r.status, 143, why);
        const [, at] = lines.at(-2).match(promotedCommand(w, 5, ["without-canary"])) ?? [];
        assert.ok(at, why);
        // A promotion's commands are held to step 11's limit, the step ship.sh names promote; the world's stopped() names the ten steps
        // of a release only.
        assert.deepEqual([lines.at(-3), lines.at(-1)], [PROMOTE_NOT_READ(5, w.releases, at), "The release stopped at step 11, promote."], why);
        assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      },
      { promoted: true },
    ));

  it("a run killed between the appcast's put and its record, run again, prints the record command, which records the build", () =>
    inWorldAsync(async (w) => {
      // cf puts the appcast, then sleeps; the run's group is killed then, as power loss or SIGKILL would, which no trap sees.
      const r = await w.shipSignalled(["--version", VERSION], { CF_SLEEPS: "appcast.xml" }, w.sleepers, "SIGKILL");
      assert.equal(r.signal, "SIGKILL", `${r.stdout}${r.stderr}`);
      w.endSleepers();
      assert.equal(readFileSync(join(w.bucket, "appcast.xml"), "utf8"), appcastTo(5));
      assert.equal(existsSync(w.shippedFile), false);
      const again = w.ship(["--version", VERSION]);
      assert.equal(again.status, 1, said(again));
      const lines = linesOf(again.stdout);
      assert.deepEqual([lines.at(-3), lines.at(-1)], [liveUnrecorded(5), stopped(4)], said(again));
      assert.match(lines.at(-2), recordCommand(w));
      // The command, pasted, records build 5.
      const recorded = pasted(w, lines.at(-2));
      assert.equal(recorded.status, 0, recorded.stderr);
      assert.equal(w.shipped().releases[0].build, 5);
    }));

  it("a put that runs out of time in step 9, whose releases folder cannot be put back, says so", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_ZIP_SLEEPS: "1", EMPTIES: join(w.run, "releases-before.txt") });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-3), [timedOut(9), NOT_PUT_BACK, stopped(9)]);
    }));
});

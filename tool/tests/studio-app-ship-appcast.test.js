// The put of the appcast in step 9 of tool/studio-app/ship.sh, and the record of step 10 (Phase 1, Task 12): a put judged by the live
// feed when cf ends with 1 or runs out of time, an appcast that comes back different or cannot be read back, and a release published
// but not recorded, each saying the command that records the build by hand.
// The made-up world these tests share with the other studio-app-ship test files is in studio-app-ship-world.js, whose head comment says
// what it holds. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tooSoon } from "../studio-app/ship.js";
import {
  notAMac,
  VERSION,
  stopped,
  timedOut,
  ZIP,
  sha256Of,
  APPCAST_FAILED,
  putNotRecorded,
  recordFailed,
  recordCommand,
  pasted,
  cfEndedRelease,
  PUT_TIMED_OUT,
  done,
  BACKUP,
  linesOf,
  said,
  inWorld,
} from "./studio-app-ship-world.js";

describe("ship.sh", { skip: notAMac }, () => {
  it("an appcast put by a cf that then ends with 1 is judged by the live feed, and the release goes on", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { CF_FAIL_AFTER: "appcast.xml" });
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      assert.ok(lines.includes(cfEndedRelease(1)), said(r));
      assert.deepEqual(lines.slice(-2), [done(VERSION, 5), BACKUP]);
      assert.equal(w.shipped().releases[0].build, 5);
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), readFileSync(join(w.releases, "appcast.xml")));
    }));

  it("an appcast put that runs out of time after the object landed is judged by the live feed, and the release goes on", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CF_SLEEPS: "appcast.xml" });
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      const timed = lines.indexOf(PUT_TIMED_OUT);
      assert.ok(timed >= 0, said(r));
      assert.equal(lines[timed + 1], cfEndedRelease(124), said(r));
      assert.deepEqual(lines.slice(-2), [done(VERSION, 5), BACKUP]);
      assert.equal(w.shipped().releases[0].build, 5);
    }));

  it("an appcast put that comes back different, or cannot be read back, says how to record the build by hand", () => {
    for (const more of [{ CF_CORRUPT: "appcast.xml" }, { CURL_FEED_FAILS: "3" }, { CF_FAIL: "appcast.xml", CURL_FEED_FAILS: "3" }]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, said(r));
        const lines = linesOf(r.stdout);
        assert.deepEqual(lines.slice(-2), [APPCAST_FAILED, stopped(9)], said(r));
        assert.equal(lines.at(-4), putNotRecorded(5), said(r));
        assert.match(lines.at(-3), recordCommand(w));
        assert.equal(existsSync(w.shippedFile), false);
        // Once the live feed is the releases folder's appcast, the line given records the build, and it can be promoted.
        copyFileSync(join(w.releases, "appcast.xml"), join(w.bucket, "appcast.xml"));
        const recorded = pasted(w, lines.at(-3));
        assert.equal(recorded.status, 0, said(recorded));
        assert.equal(w.shipped().releases[0].build, 5);
        const promoting = w.ship(["--promote", "5", "--without-canary"]);
        assert.equal(linesOf(promoting.stdout).at(-1), tooSoon(5, 0), said(promoting));
      });
    }
  });

  it("an appcast read back that runs out of time says how to record the build by hand", () =>
    inWorld((w) => {
      // Step 9's other commands are quick stand-ins, well within 20 seconds; the read back's sleeps 300.
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_FEED_SLEEPS: "3" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      assert.deepEqual(lines.slice(-2), [timedOut(9), stopped(9)], said(r));
      assert.equal(lines.at(-4), putNotRecorded(5), said(r));
      assert.match(lines.at(-3), recordCommand(w));
      assert.equal(existsSync(w.shippedFile), false);
    }));

  it("a release published but not recorded says what ship.js said and the command that records it", () =>
    inWorld((w) => {
      writeFileSync(w.shippedFile, "not shipped.json\n");
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      assert.deepEqual(lines.slice(-4, -1), ["shipped.json cannot be read.", recordFailed(5), lines.at(-2)], said(r));
      assert.match(lines.at(-2), recordCommand(w));
      assert.equal(lines.at(-1), stopped(10));
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), readFileSync(join(w.releases, "appcast.xml")));
      rmSync(w.shippedFile);
      const recorded = pasted(w, lines.at(-2));
      assert.equal(recorded.status, 0, said(recorded));
      assert.equal(w.shipped().releases[0].build, 5);
      assert.equal(w.shipped().releases[0].sha256, sha256Of(join(w.run, "out", ZIP)));
    }));
});

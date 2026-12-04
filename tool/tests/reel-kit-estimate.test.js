// How long a Reel Kit edit takes, by Studio's own sum (reel-kit-estimate.js): a fixed part and a part per second of video for each mode,
// and the cutout as its own term. Hi-fi's numbers are RK7's (4 Dec 2026); lo-fi's and showcase's are rough until each has a timed run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CUTOUT_CPU_PER_SECOND, CUTOUT_PER_SECOND, MODEL, aboutMinutes, editMinutes, lengthSaid, leftSaid, progressOf, secondsOf, timeSaid, timed } from "../reel-kit-estimate.js";

describe("the model", () => {
  it("gives a hi-fi edit of RK7's 44-second clip about 15 minutes with the cutout on CoreML, lo-fi about 15 and showcase about 25", () => {
    assert.equal(aboutMinutes(editMinutes("hifi", 44)), 15);
    assert.equal(aboutMinutes(editMinutes("lofi", 44)), 15);
    assert.equal(aboutMinutes(editMinutes("showcase", 44)), 25);
  });

  it("counts the cutout as its own term, 6 seconds for each second of video on CoreML (#94: 5.0 to 5.3 measured), 12 on the CPU as RK7 measured it", () => {
    assert.equal(CUTOUT_PER_SECOND, 6);
    assert.equal(CUTOUT_CPU_PER_SECOND, 12);
    assert.ok(Math.abs(editMinutes("hifi", 60) - editMinutes("hifi", 60, { cutout: false }) - 6) < 1e-9);
  });

  it("marks hi-fi alone as timed", () => {
    assert.deepEqual(["hifi", "lofi", "showcase"].map(timed), [true, false, false]);
  });

  it("gives each mode step shares that add up to the whole", () => {
    for (const mode of Object.keys(MODEL)) {
      const sum = Object.values(MODEL[mode].shares).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9, mode);
    }
  });

  it("refuses a mode it doesn't know", () => {
    assert.throws(() => editMinutes("wide", 10));
  });
});

describe("rounding", () => {
  it("rounds an edit to the nearest 5 minutes, at least 5", () => {
    assert.deepEqual([1, 7.4, 7.5, 18.3, 50.1].map(aboutMinutes), [5, 5, 10, 20, 50]);
  });

  it("says a video's length to the nearest 5 seconds under a minute, else the nearest half minute", () => {
    assert.deepEqual([2, 44, 57.6, 61, 89, 95, 180, 212].map(lengthSaid), ["about 5 seconds", "about 45 seconds", "about 1 minute", "about 1 minute", "about 1 and a half minutes", "about 1 and a half minutes", "about 3 minutes", "about 3 and a half minutes"]);
  });

  it("says the minutes left whole under 10, else to the nearest 5", () => {
    assert.deepEqual([0.2, 1, 6.5, 9.2, 12, 23].map(leftSaid), ["about 1 minute", "about 1 minute", "about 7 minutes", "about 10 minutes", "about 10 minutes", "about 25 minutes"]);
  });
});

describe("progress", () => {
  it("gives RK7 at its build step about 8 minutes left, and not late, its cutout on CoreML", () => {
    // RK7 reached build at 11.75 minutes with its cutout on the CPU; on CoreML that cutout takes 4.4 minutes less.
    const p = progressOf({ mode: "hifi", seconds: 44, step: "build", elapsed: 11.75 - 4.4 });
    assert.deepEqual([aboutMinutes(p.total), leftSaid(p.left), p.late], [15, "about 8 minutes", false]);
  });

  it("is late once the time passes the share of the steps up to and including the one it is at", () => {
    // Hi-fi, 44 seconds: intake ends at 4% of the 11 minutes without the cutout.
    assert.equal(progressOf({ mode: "hifi", seconds: 44, step: "intake", elapsed: 0.3 }).late, false);
    assert.equal(progressOf({ mode: "hifi", seconds: 44, step: "intake", elapsed: 1 }).late, true);
    // The cut step carries the cutout.
    assert.equal(progressOf({ mode: "hifi", seconds: 44, step: "cut", elapsed: 7 }).late, false);
    assert.equal(progressOf({ mode: "hifi", seconds: 44, step: "cut", elapsed: 8 }).late, true);
    assert.equal(progressOf({ mode: "hifi", seconds: 44, step: "storyboard", elapsed: 20 }).late, true);
  });

  it("leaves the cutout out once it is known not to run", () => {
    const p = progressOf({ mode: "hifi", seconds: 44, cutout: false, step: "build", elapsed: 5 });
    assert.equal(aboutMinutes(p.total), 10);
  });

  it("takes a step it doesn't know as the first", () => {
    assert.equal(progressOf({ mode: "lofi", seconds: 30, step: "", elapsed: 0 }).late, false);
  });
});

describe("a video's length from its record", () => {
  const record = { video: { seconds: 44.033 }, reels: [{ n: 2, from: 5.872, to: 35.843 }, { n: 3, from: 9, to: 4 }] };
  it("takes the main video's recording and a Reel's start and end", () => {
    assert.equal(secondsOf(record, "main"), 44.033);
    assert.ok(Math.abs(secondsOf(record, "reel 2") - 29.971) < 1e-9);
  });
  it("is null when it can't be read", () => {
    assert.equal(secondsOf(record, "reel 3"), null);
    assert.equal(secondsOf(record, "reel 9"), null);
    assert.equal(secondsOf({}, "main"), null);
    assert.equal(secondsOf(null, "main"), null);
  });
});

describe("long edits, said in hours (review of #91, finding 3)", () => {
  it("says an edit under an hour in minutes, and one of an hour or more to the nearest half hour", () => {
    assert.deepEqual([18.3, 57, 62, 80, 100, 130].map(timeSaid), ["about 20 minutes", "about 55 minutes", "about 1 hour", "about 1 and a half hours", "about 1 and a half hours", "about 2 hours"]);
  });
  it("says the time left in hours once it is an hour or more", () => {
    assert.deepEqual([58, 75, 95].map(leftSaid), ["about 1 hour", "about 1 and a half hours", "about 1 and a half hours"]);
  });
});

describe("after a carry on (review of #91, finding 4)", () => {
  it("counts the time from the step it carried on at, not from the edit's start", () => {
    // Hi-fi, 44 seconds: 11 minutes without the cutout, 8.8 more with it. Carried on at build: intake, cut (and the cutout) and beats are done.
    const p = progressOf({ mode: "hifi", seconds: 44, step: "build", elapsed: 1, from: "build" });
    const base = editMinutes("hifi", 44, { cutout: false });
    const cutout = (CUTOUT_PER_SECOND * 44) / 60;
    assert.ok(Math.abs(p.left - (base + cutout - (base * (0.04 + 0.23 + 0.11) + cutout) - 1)) < 1e-9);
    assert.equal(p.late, false);
    assert.equal(progressOf({ mode: "hifi", seconds: 44, step: "build", elapsed: 6, from: "build" }).late, true);
  });
});

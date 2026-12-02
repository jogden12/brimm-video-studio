// Upkeep's decisions, from tool/studio-app/Sources/Upkeep.swift, asked through studio-check (Phase 3 of the distribution work,
// Task 9): its one sentence and its times, how it reads upkeep.js's line, its paths, when the window waits for it, and what follows
// each thing the updater says. Each test that needs an app makes one in a folder of its own, whose node is a stand-in script.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { updatingFile } from "../busy.js";
import { settingsFile } from "../settings.js";
import { upkeepNoteFile } from "../upkeep-record.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

const APP = "/Applications/BRIMM Video Studio.app";
const TOOLS = `${APP}/Contents/Resources/node/bin`;
const STUDIO = `${APP}/Contents/Resources/Studio`;

/** studio-check's answer to `command` with `args`, which must have ended with 0. */
function ask(command, args = [], options) {
  const ran = check(command, args, options);
  assert.equal(ran.status, 0, `studio-check ${command} ${args.join(" ")} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

/** upkeep-next's answer to `text` on stdin. */
const next = (text) => ask("upkeep-next", [], { input: text });

/** The folders this file has made, each removed when the file ends. */
const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/** A BRIMM Video Studio.app in a new folder whose node is a shell script with `body`, and the environment to run studio-check with. */
function makeApp(body) {
  const here = mkdtempSync(join(tmpdir(), "brimm-studio-upkeep-"));
  folders.push(here);
  const app = join(here, "BRIMM Video Studio.app");
  const bin = join(app, "Contents", "Resources", "node", "bin");
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(app, "Contents", "Resources", "Studio", "tool"), { recursive: true });
  writeFileSync(join(bin, "node"), ["#!/bin/sh", body, ""].join("\n"));
  chmodSync(join(bin, "node"), 0o755);
  mkdirSync(join(here, "home"));
  return { app, env: { HOME: join(here, "home"), PATH: "/usr/bin:/bin" } };
}

// The first test may wait for the compile, which has its own 180-second limit.
before(() => {
  if (!noChecker) checkerPath();
}, { timeout: 200000 });

describe("upkeep's line and its paths", { skip: noChecker }, () => {
  it("the sentence and the times are the design's", () => {
    assert.deepEqual(ask("upkeep-sentences"), {
      notice: "BRIMM Video Studio is updating itself. Open it again in a minute.",
      limits: [600, 1800, 600, 300, 120, 60]
    });
  });

  it("reads upkeep.js's line, and nothing else", () => {
    assert.deepEqual(next('{"next":"update","updates":"early"}\n'), { update: "early" });
    assert.deepEqual(next('{"next":"update","updates":"proven"}\n'), { update: "proven" });
    assert.equal(next('{"next":"again","updates":"proven"}'), "again");
    assert.equal(next('{"next":"none","updates":"early"}\n'), "none");
    assert.equal(next('a log line\n{"next":"again","updates":"early"}\n\n'), "again");
    for (const text of ["", "{", '{"next":"later","updates":"early"}', '{"next":"none","updates":"beta"}', '{"next":"none","updates":"early","more":1}',
      '{"next":"none"}', '["none","early"]', '{"next":"again","updates":"early"}\na log line\n']) {
      assert.equal(next(text), null, JSON.stringify(text));
    }
  });

  it("its paths are node's", () => {
    const home = "/Users/someone";
    assert.deepEqual(ask("upkeep-files", [home]), {
      support: dirname(settingsFile(home)),
      note: upkeepNoteFile(home),
      marker: updatingFile(home)
    });
    assert.deepEqual(ask("upkeep-command", [APP, "ended", "--code", "none"]), {
      program: `${TOOLS}/node`,
      arguments: [`${STUDIO}/tool/upkeep.js`, "ended", "--code", "none"]
    });
    assert.deepEqual(ask("upkeep-command", [APP]), { program: `${TOOLS}/node`, arguments: [`${STUDIO}/tool/upkeep.js`] });
    assert.equal(ask("upkeep-command", ["Applications/BRIMM Video Studio.app", "begin"]), null);
    assert.equal(ask("upkeep-command", ["/Volumes/a:b/BRIMM Video Studio.app"]), null);
  });

  it("runs upkeep.js and reads its line, as the agent runs unedited.js", () => {
    const again = makeApp(`printf '%s\\n' '{"next":"again","updates":"proven"}'\nprintf '%s\\n' 'a log line' >&2`);
    assert.deepEqual(ask("upkeep-line", [again.app], { env: again.env }), { next: "again", updates: null, err: "a log line\n" });
    const update = makeApp(`printf '%s\\n' '{"next":"update","updates":"early"}'`);
    assert.deepEqual(ask("upkeep-line", [update.app], { env: update.env }), { next: "update", updates: "early", err: "" });
    const silent = makeApp("exit 0");
    assert.deepEqual(ask("upkeep-line", [silent.app], { env: silent.env }), { next: "none", updates: null, err: "" });
    // The stand-in is given upkeep.js and no other word.
    const words = makeApp(`printf '{"next":"none","updates":"early"}\\n'\nprintf '%s|' "$@" >&2`);
    assert.deepEqual(ask("upkeep-line", [words.app], { env: words.env }), {
      next: "none",
      updates: null,
      err: `${words.app}/Contents/Resources/Studio/tool/upkeep.js|`
    });
    assert.deepEqual(ask("upkeep-line", ["relative/BRIMM Video Studio.app"]), { next: "none", updates: null, err: "" });
  });

  // launchd starts upkeep again the moment it hands an update over, and that start can fall between the installer's two renames,
  // when the bundle's node is not there: with the note fresh, another run comes soon instead of in a quarter of an hour.
  it("a line that cannot be read while the note is fresh asks for another run soon", () => {
    const noLine = (age) => ask("no-line", [age]);
    assert.equal(noLine("10"), "again");
    assert.equal(noLine("299"), "again");
    assert.equal(noLine("-299"), "again");
    assert.equal(noLine("300"), "none");
    assert.equal(noLine("400"), "none");
    assert.equal(noLine("-300"), "none");
    assert.equal(noLine("none"), "none");

    // upkeep-line given the note's age asks no-line only when the line will not do, or there is no program to run.
    const silent = makeApp("exit 0");
    assert.deepEqual(ask("upkeep-line", [silent.app, "10"], { env: silent.env }), { next: "again", updates: null, err: "" });
    assert.deepEqual(ask("upkeep-line", [silent.app, "400"], { env: silent.env }), { next: "none", updates: null, err: "" });
    assert.deepEqual(ask("upkeep-line", [silent.app, "none"], { env: silent.env }), { next: "none", updates: null, err: "" });
    const garbled = makeApp(`printf '%s\\n' '{"next":"later","updates":"early"}'\nexit 1`);
    assert.deepEqual(ask("upkeep-line", [garbled.app, "10"], { env: garbled.env }), { next: "again", updates: null, err: "" });
    const none = makeApp(`printf '%s\\n' '{"next":"none","updates":"proven"}'`);
    assert.deepEqual(ask("upkeep-line", [none.app, "10"], { env: none.env }), { next: "none", updates: null, err: "" });
    const update = makeApp(`printf '%s\\n' '{"next":"update","updates":"early"}'`);
    assert.deepEqual(ask("upkeep-line", [update.app, "10"], { env: update.env }), { next: "update", updates: "early", err: "" });
    // A node that is not there, as between the installer's two renames.
    const gone = makeApp("exit 0");
    rmSync(join(gone.app, "Contents", "Resources", "node"), { recursive: true });
    assert.deepEqual(ask("upkeep-line", [gone.app, "10"], { env: gone.env }), { next: "again", updates: null, err: "" });
    assert.deepEqual(ask("upkeep-line", [gone.app, "none"], { env: gone.env }), { next: "none", updates: null, err: "" });
    assert.deepEqual(ask("upkeep-line", ["relative/BRIMM Video Studio.app", "10"]), { next: "again", updates: null, err: "" });
  });
});

describe("when the window waits, and when upkeep gives up", { skip: noChecker }, () => {
  it("a stale note never keeps the window shut", () => {
    const waits = (note, marker) => ask("window-waits", [note, marker]);
    assert.equal(waits("none", "none"), false);
    assert.equal(waits("10", "none"), true);
    assert.equal(waits("299", "none"), true);
    assert.equal(waits("300", "none"), false);
    assert.equal(waits("3600", "100"), true);
    assert.equal(waits("3600", "120"), false);
    assert.equal(waits("none", "10"), false);
    // A clock set back gives an age below zero: a little is still fresh or live, more is not.
    assert.equal(waits("-299", "none"), true);
    assert.equal(waits("-300", "none"), false);
    assert.equal(waits("3600", "-120"), true);
    assert.equal(waits("3600", "-121"), false);
  });

  it("a sleep restarts the count, and the idle wait gives up after ten minutes", () => {
    assert.equal(ask("slept", ["0", "60"]), false);
    assert.equal(ask("slept", ["0", "61"]), true);
    assert.equal(ask("idle-gave-up", ["599", "0"]), false);
    assert.equal(ask("idle-gave-up", ["600", "0"]), true);
  });

  // Upkeep's limits count time the Mac is awake (ProcessInfo's systemUptime, which stops while the Mac sleeps and never steps back),
  // and the wall clock only tells that it slept. So the marker is written every thirty seconds the Mac is awake, whatever the wall
  // clock does, and a sleep, however long, adds nothing to the idle wait, the thirty minutes or the ten.
  it("the marker is written the first time, every thirty awake seconds, and at once after a sleep", () => {
    const due = (last, now, slept) => ask("upkeep-marker-due", [last, now, slept]);
    assert.equal(due("none", "5", "no"), true);
    assert.equal(due("100", "129", "no"), false);
    assert.equal(due("100", "130", "no"), true);
    assert.equal(due("100", "101", "yes"), true);
    // A wall clock stepped back ten minutes is no sleep, and thirty awake seconds after the last write the marker is written all the same.
    assert.equal(ask("slept", ["1000", "400"]), false);
    assert.equal(due("100", "130", "no"), true);
    // Fourteen hours asleep: the wall clock tells the sleep, and the awake clock has moved five minutes, so no limit has passed.
    assert.equal(ask("slept", ["1000", "51400"]), true);
    assert.equal(ask("idle-gave-up", ["300", "0"]), false);
    assert.equal(ask("time-up", ["300", "0", "none"]), null);
    assert.equal(ask("time-up", ["400", "0", "100"]), null);
  });
});

describe("the updater's cycle", { skip: noChecker }, () => {
  it("what follows each thing the updater says", () => {
    const follows = (said, handingOver) => ask("after-updater", [said, handingOver]);
    assert.deepEqual(follows("on-quit", "no"), { act: "handOver", code: null });
    assert.deepEqual(follows("installing-now", "no"), { act: "endInstalling", code: null });
    assert.deepEqual(follows("installing-now", "yes"), { act: "endInstalling", code: null });
    assert.deepEqual(follows("unpacking", "no"), { act: "keepWaiting", code: null });
    assert.deepEqual(follows("ended:yes:no:no", "no"), { act: "end", code: "none" });
    assert.deepEqual(follows("ended:no:no:no", "no"), { act: "end", code: "none" });
    assert.deepEqual(follows("ended:no:yes:no", "no"), { act: "end", code: "download" });
    assert.deepEqual(follows("ended:no:yes:yes", "no"), { act: "end", code: "needs-person" });
    assert.deepEqual(follows("ended:no:yes:no", "yes"), { act: "keepWaiting", code: null });
  });

  // A cycle that ends with no error, with an update found, once unpacking has begun, leaves an update that waits for the quit: ending
  // with 0 there would take the marker away with an install about to land.
  it("a cycle that ends with nothing wrong after unpacking began is handed over, whichever of the two calls comes first", () => {
    const follows = (said, handingOver, unpacked) => ask("after-updater", [said, handingOver, unpacked]);
    assert.deepEqual(follows("ended:no:no:no", "no", "yes"), { act: "handOver", code: null });
    assert.deepEqual(follows("ended:no:no:no", "no", "no"), { act: "end", code: "none" });
    assert.deepEqual(follows("ended:yes:no:no", "no", "yes"), { act: "end", code: "none" });
    assert.deepEqual(follows("ended:yes:yes:no", "no", "yes"), { act: "end", code: "none" });
    assert.deepEqual(follows("ended:no:yes:no", "no", "yes"), { act: "end", code: "download" });
    assert.deepEqual(follows("ended:no:yes:yes", "no", "yes"), { act: "end", code: "needs-person" });
    assert.deepEqual(follows("ended:no:no:yes", "no", "yes"), { act: "end", code: "needs-person" });
    assert.deepEqual(follows("ended:no:no:no", "yes", "yes"), { act: "keepWaiting", code: null });
    assert.deepEqual(follows("unpacking", "no", "yes"), { act: "keepWaiting", code: null });
    assert.deepEqual(follows("installing-now", "yes", "yes"), { act: "endInstalling", code: null });

    // The two calls in each order, once unpacking has begun: the first hands over, and the second keeps the hand-over going.
    assert.deepEqual(follows("on-quit", "no", "yes"), { act: "handOver", code: null });
    assert.deepEqual(follows("ended:no:no:no", "yes", "yes"), { act: "keepWaiting", code: null });
    assert.deepEqual(follows("ended:no:no:no", "no", "yes"), { act: "handOver", code: null });
    assert.deepEqual(follows("on-quit", "yes", "yes"), { act: "handOver", code: null });
  });

  // An update whose install needs a person, such as a password for a folder Sallie cannot write: the updater says it is unpacking,
  // the installer cannot start without asking, and the driver is asked to show the update, which it dismisses, so the cycle ends with
  // no error. No installer is waiting for the quit, so the run is recorded needs-person and ended, never handed over. Only a cycle
  // that ends with no failure, an update, nobody needed and unpacking begun is handed over.
  it("a cycle that needs a person is recorded needs-person and ended, never handed over, even after unpacking began", () => {
    const follows = (said, unpacked) => ask("after-updater", [said, "no", unpacked]);
    for (const unpacked of ["no", "yes"]) {
      for (const said of ["ended:no:no:yes", "ended:no:yes:yes", "ended:yes:no:yes", "ended:yes:yes:yes"]) {
        assert.deepEqual(follows(said, unpacked), { act: "end", code: "needs-person" }, `${said} with unpacking begun ${unpacked}`);
      }
    }
    assert.deepEqual(follows("ended:no:no:no", "yes"), { act: "handOver", code: null });
    for (const said of ["ended:yes:no:no", "ended:no:yes:no", "ended:yes:yes:no"]) assert.notEqual(follows(said, "yes").act, "handOver", said);
  });

  it("thirty minutes end the cycle before unpacking; after unpacking begins, ten more hand it over", () => {
    const up = (now, began, since) => ask("time-up", [now, began, since]);
    assert.equal(up("1799", "0", "none"), null);
    assert.deepEqual(up("1800", "0", "none"), { act: "end", code: "timeout" });
    assert.equal(up("2000", "0", "1500"), null);
    assert.deepEqual(up("2100", "0", "1500"), { act: "handOver", code: null });
  });

  // A delta that will not apply is unpacked, fails, and the full update is downloaded and unpacked in its place: the ten minutes count
  // from the last time the updater said it was unpacking, not the first, so they start again with the full update's unpacking.
  it("the unpack limit counts from the last time the updater said it was unpacking", () => {
    const since = (said, before, now) => ask("unpacking-after", [said, before, now]);
    assert.equal(since("unpacking", "none", "100"), 100);
    assert.equal(since("unpacking", "100", "700"), 700);
    assert.equal(since("on-quit", "100", "700"), 100);
    assert.equal(since("installing-now", "100", "700"), 100);
    assert.equal(since("ended:no:no:no", "100", "700"), 100);
    assert.equal(since("ended:no:yes:no", "none", "700"), null);
    // The delta was unpacked at 100 and failed, and the full update at 700: at 1000 nothing is due, and at 1300 the hand-over is.
    assert.equal(ask("time-up", ["1000", "0", String(since("unpacking", "100", "700"))]), null);
    assert.deepEqual(ask("time-up", ["1300", "0", "700"]), { act: "handOver", code: null });
  });

  // The updater's calls can arrive inside a program upkeep runs on the main thread, while the first outcome is still being written:
  // the end is marked decided before anything of it runs, so no second outcome is ever taken and "ended" is never sent twice.
  it("the run's end is decided once, before anything of it runs, and no act is taken after it", () => {
    const decide = (...acts) => ask("decide", acts);
    assert.deepEqual(decide("end:none", "end:none"), [true, false]);
    assert.deepEqual(decide("end:timeout", "endInstalling"), [true, false]);
    assert.deepEqual(decide("endInstalling", "end:none"), [true, false]);
    assert.deepEqual(decide("end:none", "handOver", "keepWaiting"), [true, false, false]);
    // Nothing ends the run until an end is taken: waiting and the hand-over decide nothing.
    assert.deepEqual(decide("keepWaiting", "handOver", "keepWaiting", "handOver", "endInstalling"), [true, true, true, true, true]);
    // The hand-over's own end is taken the same way: an install under way that was decided first stops it, and it stops a later one.
    assert.deepEqual(decide("handOver", "endInstalling", "handed"), [true, true, false]);
    assert.deepEqual(decide("handOver", "handed", "endInstalling"), [true, true, false]);
    assert.deepEqual(decide("handed", "handed"), [true, false]);
  });

  it("the hand-over goes only on the second idle answer with no other copy", () => {
    assert.equal(ask("hand-over", ["go", "no"]), true);
    assert.equal(ask("hand-over", ["go", "yes"]), false);
    assert.equal(ask("hand-over", ["again", "no"]), false);
    assert.equal(ask("hand-over", ["wait", "no"]), false);
    assert.equal(ask("hand-over", ["cannotTell", "no"]), false);
    assert.equal(ask("other-copies", ["7", "7"]), false);
    assert.equal(ask("other-copies", ["7", "7", "9"]), true);
    assert.equal(ask("other-copies", ["7"]), false);
  });

  it("the window app never looks in the background", () => {
    assert.equal(ask("window-may-check", ["yes"]), false);
    assert.equal(ask("window-may-check", ["no"]), true);
  });
});

// The take-over's decisions, from tool/studio-app/Sources/TakeOver.swift, asked through studio-check (Phase 5 of the distribution work,
// Task 5): the words the take-over is started with, each phase's words for take-over.js and its command line, how take-over.js's line
// is read, how long the other copies are waited for, and which copies are asked to quit. Nothing here starts a program but studio-check.
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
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

/** take-over-next's answer to `text` on stdin. */
const next = (text) => ask("take-over-next", [], { input: text });

// The first test may wait for the compile, which has its own 180-second limit.
before(() => {
  if (!noChecker) checkerPath();
}, { timeout: 200000 });

describe("the take-over's words and its command line", { skip: noChecker }, () => {
  it("takes --updates early and nothing else", () => {
    assert.deepEqual(ask("take-over-words"), { early: false });
    assert.deepEqual(ask("take-over-words", ["--updates", "early"]), { early: true });
    for (const words of [["--updates", "proven"], ["x"], ["--updates"], ["--updates", "early", "x"], ["early", "--updates"]]) {
      assert.equal(ask("take-over-words", words), null, words.join(" "));
    }
  });

  it("says each phase's words", () => {
    assert.deepEqual(ask("take-over-phase", ["may", "4242", "no"]), ["may", "--holder", "4242"]);
    assert.deepEqual(ask("take-over-phase", ["begin", "4242", "yes"]), ["begin", "--holder", "4242", "--updates", "early"]);
    assert.deepEqual(ask("take-over-phase", ["swap", "4242", "yes", "done", "1800000"]), [
      "swap", "--holder", "4242", "--quit", "done", "--until", "1800000", "--updates", "early"
    ]);
    assert.deepEqual(ask("take-over-phase", ["swap", "4242", "no", "open", "1764700000000"]), [
      "swap", "--holder", "4242", "--quit", "open", "--until", "1764700000000"
    ]);
    assert.deepEqual(ask("take-over-command", [APP, "may"]), { program: `${TOOLS}/node`, arguments: [`${STUDIO}/tool/take-over.js`, "may"] });
    assert.deepEqual(ask("take-over-command", [APP, "begin", "--holder", "4242", "--updates", "early"]), {
      program: `${TOOLS}/node`,
      arguments: [`${STUDIO}/tool/take-over.js`, "begin", "--holder", "4242", "--updates", "early"]
    });
    assert.deepEqual(ask("take-over-command", [APP]), { program: `${TOOLS}/node`, arguments: [`${STUDIO}/tool/take-over.js`] });
    assert.equal(ask("take-over-command", ["Applications/BRIMM Video Studio.app", "may"]), null);
    assert.equal(ask("take-over-command", ["/Volumes/a:b/BRIMM Video Studio.app", "may"]), null);
  });
});

describe("take-over.js's line, the wait and the copies asked to quit", { skip: noChecker }, () => {
  it("reads take-over.js's line, and nothing else", () => {
    assert.equal(next('{"next":"begin"}'), "begin");
    assert.deepEqual(next('{"next":"swap","until":1800000}\n'), { swap: 1800000 });
    assert.deepEqual(next('{"next":"swap","until":1764700000000}\n\n'), { swap: 1764700000000 });
    assert.equal(next('a log line\n{"next":"end"}\n'), "end");
    for (const text of [
      "", "\n", "{", '{"next":"swap"}', '{"next":"swap","until":1.5}', '{"next":"swap","until":"1800000"}', '{"next":"swap","until":true}',
      '{"next":"swap","until":-5}', '{"next":"go"}', '{"next":"begin","more":1}', '{"next":"end","until":1800000}',
      '{"next":"swap","until":1800000,"more":1}', '["begin"]', '{"next":"begin"}\na log line\n'
    ]) {
      assert.equal(next(text), null, JSON.stringify(text));
    }
  });

  it("waits for the other copies until the half hour is up", () => {
    assert.equal(ask("quit-act", ["no", "5", "10"]), "done");
    assert.equal(ask("quit-act", ["yes", "5", "10"]), "wait");
    assert.equal(ask("quit-act", ["yes", "10", "10"]), "gaveUp");
    assert.equal(ask("quit-act", ["yes", "11", "10"]), "gaveUp");
    assert.equal(ask("quit-act", ["no", "11", "10"]), "done");
    assert.equal(ask("quit-act", ["yes", "1764698200000", "1764700000000"]), "wait");
  });

  // While the copies are waited for, no take-over.js runs, so the program writes the update marker itself: at the first turn, since
  // when begin last wrote it is not known there, and then once thirty seconds have passed on the wall clock, forward or back.
  it("writes the marker at the wait's first turn, and again once thirty seconds have passed, forward or back", () => {
    const due = (last, now) => ask("take-over-mark-due", [last, now]);
    assert.equal(due("none", "1764698200"), true, "the first turn");
    assert.equal(due("1764698200", "1764698200"), false);
    assert.equal(due("1764698200", "1764698229.5"), false);
    assert.equal(due("1764698200", "1764698230"), true, "thirty seconds on");
    assert.equal(due("1764698200", "1764701800"), true, "an hour on, after a sleep");
    assert.equal(due("1764698200", "1764698170.5"), false, "a clock set back less than thirty seconds");
    assert.equal(due("1764698200", "1764698170"), true, "a clock set back thirty seconds");
    assert.equal(due("1764698200", "1764694600"), true, "a clock set back an hour");
  });

  it("says which copies to ask to quit, each once", () => {
    assert.deepEqual(ask("to-ask", ["10", "10,11,12", "11"]), [12]);
    assert.deepEqual(ask("to-ask", ["10", "12,13", ""]), [12, 13]);
    assert.deepEqual(ask("to-ask", ["10", "13,12", "11"]), [13, 12]);
    assert.deepEqual(ask("to-ask", ["10", "10", ""]), []);
    assert.deepEqual(ask("to-ask", ["10", "", ""]), []);
    assert.deepEqual(ask("to-ask", ["10", "11,12", "11,12"]), []);
  });
});

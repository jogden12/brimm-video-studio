// The stand-in engine, tool/studio-app/dev/fake-engine.mjs, which a build option puts in place of the real one so that the windows
// can be looked at by hand (Phase 6, Task 11). Each run is started with the test's own node, a temp folder as TMPDIR and
// FAKE_ENGINE_FAST=1, and is answered line by line as the shell would answer it.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEV_REFUSAL } from "../settings.js";
import { DAMAGED } from "../setup/checks.js";
import { PARTS, eventFault } from "../setup/protocol.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

const FAKE = fileURLToPath(new URL("../studio-app/dev/fake-engine.mjs", import.meta.url));
const APP = "/Applications/BRIMM Video Studio.app";
const TOOLS = `${APP}/Contents/Resources/node/bin`;

const ERRORS = ["damaged", "dev", "busy", "download", "install", "settings"];
const SCENARIOS = ["whole", ...ERRORS, "crash", "moved", "fresh", "updated"];
const KINDS = ["confirm", "text", "choice", "folder", "apps", "sign-in"];

/** The folders this file has made, each removed when the file ends. */
const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

const newTemp = () => {
  const dir = mkdtempSync(join(tmpdir(), "brimm-fake-engine-test-"));
  folders.push(dir);
  return dir;
};

/** The text of the real file at `path`, relative to tool/, with an escaped quote read as the quote itself. */
const realText = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8").replace(/\\(['"])/g, "$1");

/** Where each error scenario's sentences come from in the real code: the message's file, and the advice's file when it has one. The
    model's download sentence carries curl's status, which install.js writes as a template. */
const COPIED_FROM = {
  damaged: { message: "setup/checks.js" },
  dev: { message: "settings.js" },
  busy: { message: "setup/install.js" },
  download: { message: "setup/install.js", advice: "setup/engine.js", as: (text) => text.replace("(curl 6)", "(curl ${code})") },
  install: { message: "setup/engine.js", advice: "build.js" },
  settings: { message: "setup/engine.js" },
  /** The Apps step's refusals of continue, and the fixed part of its warning, from questions.js's continueFault and continueWarning. */
  apps: {
    message: "setup/questions.js",
    faults: [
      "Claude Code is not installed yet. Choose Install Claude Code.",
      "Claude Code is not signed in yet. Choose Sign in.",
      "Dropbox is not installed yet. Install it, sign in to The BRIMM's account, then choose Continue."
    ],
    warning: " not installed yet. You can go on: the Getting Started guide lists what is still to install."
  },
  /** The name's refusals, from settings.js's machineFault. The one that holds a backslash and quotes is compared by two fixed parts. */
  name: {
    message: "settings.js",
    phrases: [
      "a Mac's name cannot be empty",
      "a Mac's name can be 40 characters long at most",
      "a Mac's name cannot hold a control character, such as a tab or a line break",
      "a Mac's name cannot hold any of / ",
      ' : * ? " < > |',
      "a Mac's name cannot start with a dot"
    ]
  },
  /** The status's Setup line after an update, from summary.js, and the update run's done body and note, from engine.js. */
  updated: {
    message: "setup/summary.js",
    setup: "BRIMM Video Studio was updated on this Mac. It finishes the update when it is opened.",
    body: { from: "setup/engine.js", said: "BRIMM Video Studio was updated on this Mac." },
    note: { from: "setup/engine.js", said: "Start a new chat in Claude so it reads this version." }
  },
  /** The drop folder's warning, from questions.js, and the names of the clouds it names, from settings.js's cloudFolder. */
  drop: {
    message: "setup/questions.js",
    warning: ["This folder is kept in ", ": every video dropped here would be uploaded there too. A folder on this Mac itself, such as BRIMM Video Work › Drop, is better."],
    clouds: { from: "settings.js", names: ['return "Dropbox"', 'return "iCloud Drive"', 'return "iCloud Drive, if it keeps Desktop & Documents"', 'return "a cloud folder"'] }
  }
};

/** The drop folder's warning for a folder kept in `cloud`, as the real setup words it. */
const dropWarning = (cloud) => `${COPIED_FROM.drop.warning[0]}${cloud}${COPIED_FROM.drop.warning[1]}`;

/** The shell's answer to a question of a run of `scenario`, as a line to send, or undefined for a question it does not know. An apps
    question is answered with a row's action first, then with check while a row is not here, then with continue. */
function answerTo(question, scenario) {
  const value = (() => {
    if (question.id === "scenario") return scenario;
    if (question.kind === "confirm") return true;
    if (question.kind === "text" || question.kind === "folder") return question.suggested;
    if (question.kind === "choice") return question.options[0].value;
    if (question.kind === "sign-in") return { code: "sample-code" };
    if (question.kind === "apps") {
      const acting = question.apps.find((a) => a.action);
      if (acting) return acting.action;
      return question.apps.every((a) => a.here) ? "continue" : "check";
    }
    return undefined;
  })();
  return value === undefined ? undefined : { answer: question.id, value };
}

/** Runs the stand-in with `run` in `temp`, answering each question with `reply(event, events)` (undefined sends nothing), and keeps
    its stdin open until it ends. Gives its exit code, its stdout's lines and those lines read as events. */
function drive({ run, temp, reply = () => undefined, limit = 20000, script = FAKE }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, "--run", run, "--app", APP, "--tools", TOOLS, "--protocol", "1"], {
      env: { ...process.env, TMPDIR: temp, FAKE_ENGINE_FAST: "1" },
      stdio: ["pipe", "pipe", "pipe"]
    });
    const lines = [];
    const events = [];
    let held = "";
    let errors = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`The stand-in's ${run} run did not end. Its lines: ${lines.join("\n")}`));
    }, limit);
    child.stdin.on("error", () => {});
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => (errors += chunk));
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      const parts = (held + chunk).split("\n");
      held = parts.pop();
      for (const line of parts) {
        lines.push(line);
        const event = JSON.parse(line);
        events.push(event);
        const answer = reply(event, events);
        if (answer !== undefined && !child.stdin.destroyed) child.stdin.write(`${JSON.stringify(answer)}\n`);
      }
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (held !== "") lines.push(held);
      resolve({ code, lines, events, errors });
    });
  });
}

/** A setup run of `scenario` in `temp`, answered as the shell would, by the stand-in at `script`. */
const setupOf = (scenario, temp = newTemp(), script = FAKE) => drive({ run: "setup", temp, script, reply: (e) => (e.event === "question" ? answerTo(e, scenario) : undefined) });

/** A whole setup in which the Apps step is answered with continue first, and each refusal is then put right: Claude Code's row by
    its action, Dropbox by check until its row is here. Every other question is answered as the shell would. Gives the run, and
    `answered`, which holds each apps question's answer, by the question's event. */
async function continuingFirst() {
  let fixing = null;
  const answered = new Map();
  const answer = (e) => {
    if (e.event !== "question") return undefined;
    if (e.kind !== "apps") return answerTo(e, "whole");
    if (e.fault) fixing = e.fault.startsWith("Dropbox") ? "dropbox" : "claude-code";
    if (fixing === "claude-code") {
      fixing = null;
      return { answer: e.id, value: e.apps.find((a) => a.action).action };
    }
    if (fixing === "dropbox") {
      if (!e.apps.find((a) => a.id === "dropbox").here) return { answer: e.id, value: "check" };
      fixing = null;
    }
    return { answer: e.id, value: "continue" };
  };
  const reply = (e) => {
    const said = answer(e);
    if (e.kind === "apps") answered.set(e, said.value);
    return said;
  };
  return { ...(await drive({ run: "setup", temp: newTemp(), reply })), answered };
}

/** A copy of the stand-in in a folder of its own, with `guide` beside it as sample-guide.html when it is given. */
function standInCopy(guide) {
  const dir = join(newTemp(), "setup");
  mkdirSync(dir);
  const script = join(dir, "fake-engine.mjs");
  copyFileSync(FAKE, script);
  if (guide !== undefined) writeFileSync(join(dir, "sample-guide.html"), guide);
  return script;
}

/** The status run's needs in `temp`. */
async function needsIn(temp) {
  const { code, events } = await drive({ run: "status", temp });
  assert.equal(code, 0);
  return events.find((e) => e.event === "summary" && e.id === "status").needs;
}

/** A temp folder whose stand-in needs `dev`: the development Mac, as a person marks it by hand. */
function devMac() {
  const temp = newTemp();
  mkdirSync(join(temp, "brimm-fake-engine"));
  writeFileSync(join(temp, "brimm-fake-engine", "needs"), "dev\n");
  return temp;
}

/** Every file and folder under `dir`, as paths relative to it. */
function listing(dir, at = "") {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at ? `${at}/${entry.name}` : entry.name;
    return entry.isDirectory() ? [path, ...listing(dir, path)] : [path];
  });
}

describe("the stand-in engine", () => {
  it("every line of every scenario is a whole event", async () => {
    const runs = [...SCENARIOS.map((scenario) => ["setup", scenario]), ["repair"], ["update"], ["status"]];
    for (const [run, scenario] of runs) {
      const temp = newTemp();
      const { lines } = run === "setup" ? await setupOf(scenario, temp) : await drive({ run, temp });
      assert.ok(lines.length > 0, `${run} ${scenario ?? ""} said nothing`);
      for (const line of lines) assert.equal(eventFault(JSON.parse(line)), "", `${run} ${scenario ?? ""}: ${line}`);
    }
  });

  it("the whole scenario asks one question of each kind and shows the seven bars", async () => {
    const { code, events } = await setupOf("whole");
    assert.equal(code, 0);
    const questions = events.filter((e) => e.event === "question" && e.id !== "scenario");
    assert.deepEqual([...new Set(questions.map((q) => q.kind))].sort(), [...KINDS].sort());
    // The shell's own answers are the suggestions, and each row put right before continue: none is warned of or refused.
    assert.equal(questions.filter((q) => q.warning).length, 0);
    assert.equal(questions.filter((q) => q.fault).length, 0);
    const apps = questions.filter((q) => q.kind === "apps");
    const hereIn = (q) => q.apps.filter((a) => a.here).length;
    assert.equal(hereIn(apps[0]), 0);
    assert.equal(hereIn(apps[apps.length - 1]), apps[0].apps.length);
    for (let i = 1; i < apps.length; i += 1) assert.ok([0, 1].includes(hereIn(apps[i]) - hereIn(apps[i - 1])), "a row turns here one at a time");
    const actions = new Set(apps.flatMap((q) => q.apps.map((a) => a.action).filter(Boolean)));
    assert.deepEqual([...actions].sort(), ["install-claude-code", "sign-in"]);
    const bars = events.filter((e) => e.event === "progress");
    assert.deepEqual([...new Set(bars.map((b) => b.part))], PARTS);
    for (const bar of bars) assert.equal(bar.total === null, bar.part !== "model", JSON.stringify(bar));
    assert.ok(PARTS.every((part) => bars.filter((b) => b.part === part).pop().state === "done"));
    const review = events.find((e) => e.event === "summary" && e.id === "review");
    assert.equal(typeof review.details, "string");
    assert.ok(events.some((e) => e.event === "summary" && e.id === "setup"));
    const done = events[events.length - 1];
    assert.equal(done.event, "done");
    assert.equal(done.outcome, "installed");
    assert.equal(done.notes.length, 2);
    assert.notEqual(done.guide, null);
  });

  for (const code of ERRORS) {
    it(`the ${code} scenario ends with error ${code}`, async () => {
      const { code: exit, events } = await setupOf(code);
      assert.equal(exit, 1);
      const last = events[events.length - 1];
      assert.equal(last.event, "error");
      assert.equal(last.code, code);
      assert.equal(events.filter((e) => e.event === "step").length, 2);
      if (code === "damaged") assert.equal(last.message, DAMAGED);
      if (code === "dev") assert.equal(last.message, DEV_REFUSAL);
      const from = COPIED_FROM[code];
      const as = from.as ?? ((text) => text);
      assert.ok(realText(from.message).includes(as(last.message)), `${from.message} does not hold: ${last.message}`);
      if (from.advice) assert.ok(realText(from.advice).includes(last.advice), `${from.advice} does not hold: ${last.advice}`);
      else assert.ok(last.advice === undefined || realText("build.js").includes(last.advice), `the advice is not the real one: ${last.advice}`);
    });
  }

  it("Continue on the Apps page is refused in the real setup's words until Claude Code is signed in and Dropbox is there", async () => {
    const { code, events, answered } = await continuingFirst();
    assert.equal(code, 0);
    const apps = events.filter((e) => e.event === "question" && e.kind === "apps");
    const faulted = apps.filter((q) => q.fault);
    assert.deepEqual([...new Set(faulted.map((q) => q.fault))], COPIED_FROM.apps.faults);
    // Each fault comes on the apps question sent again, right after an answer of continue to it, or of check to the same fault.
    for (const q of faulted) {
      const before = apps[apps.indexOf(q) - 1];
      assert.ok(before, q.fault);
      assert.equal(answered.get(before), before.fault === q.fault ? "check" : "continue", q.fault);
      assert.equal(events.indexOf(q) - events.indexOf(before), 1, "nothing comes between them");
    }
  });

  it("a refusal on the Apps page stays through a check while Continue would still give it", async () => {
    const sent = [];
    const reply = (e) => {
      if (e.event !== "question") return undefined;
      if (e.kind !== "apps") return answerTo(e, "whole");
      const value = ["continue", "check", "check", "install-claude-code"][sent.length] ?? null;
      if (value === null) return { cancel: true };
      sent.push(value);
      return { answer: e.id, value };
    };
    const { events } = await drive({ run: "setup", temp: newTemp(), reply });
    const apps = events.filter((e) => e.event === "question" && e.kind === "apps");
    assert.equal(apps.length, 5);
    const refusal = COPIED_FROM.apps.faults[0];
    assert.deepEqual(apps.map((q) => q.fault), [undefined, refusal, refusal, refusal, undefined]);
    const hereIn = (q) => q.apps.filter((a) => a.here).length;
    assert.deepEqual(apps.map(hereIn), [0, 0, 1, 2, 2]);
    assert.equal(apps[4].apps.find((a) => a.id === "claude-code").action, "sign-in");
    assert.equal(events[events.length - 1].outcome, "cancelled");
  });

  it("the suggested name is taken at once", async () => {
    const { code, events } = await setupOf("whole");
    assert.equal(code, 0);
    const names = events.filter((e) => e.event === "question" && e.id === "name");
    assert.equal(names.length, 1);
    assert.equal(names[0].fault, undefined);
    assert.equal(events.find((e) => e.event === "summary" && e.id === "setup").lines[0].value, names[0].suggested);
  });

  it("a name the real setup refuses is refused in its words", async () => {
    const tries = ["Studio/Test", "", "x".repeat(41), ".Studio", "Good Name"];
    const faults = [
      'A Mac\'s name cannot hold any of / \\ : * ? " < > |.',
      "A Mac's name cannot be empty.",
      "A Mac's name can be 40 characters long at most.",
      "A Mac's name cannot start with a dot."
    ];
    let at = 0;
    const reply = (e) => {
      if (e.event !== "question") return undefined;
      if (e.id === "name") return { answer: "name", value: tries[at++] };
      if (e.kind === "apps") return { cancel: true };
      return answerTo(e, "whole");
    };
    const { events } = await drive({ run: "setup", temp: newTemp(), reply });
    const names = events.filter((e) => e.event === "question" && e.id === "name");
    assert.equal(names.length, 5);
    assert.equal(names[0].fault, undefined);
    for (let i = 1; i < 5; i += 1) {
      assert.equal(names[i].fault, faults[i - 1]);
      assert.equal(names[i].suggested, tries[i - 1]);
    }
    // The good name after them goes on, to the Apps step.
    const after = events.slice(events.indexOf(names[4]) + 1);
    assert.equal(after[0].event, "step");
    assert.equal(after[0].id, "apps");
  });

  it("a drop folder in a cloud is warned of once, in the real words", async () => {
    const answering = (drops) => {
      let at = 0;
      return (e) => {
        if (e.event !== "question") return undefined;
        if (e.id === "drop-folder") return { answer: e.id, value: drops[at++] ?? e.suggested };
        if (e.id === "exports-folder") return { cancel: true };
        return answerTo(e, "whole");
      };
    };
    const dropsOf = (events) => events.filter((e) => e.event === "question" && e.id === "drop-folder");
    const inDropbox = join(homedir(), "Dropbox", "Videos");
    const first = await drive({ run: "setup", temp: newTemp(), reply: answering([inDropbox, inDropbox]) });
    const asked = dropsOf(first.events);
    assert.equal(asked.length, 2);
    assert.equal(asked[0].warning, undefined);
    assert.equal(asked[1].warning, dropWarning("Dropbox"));
    assert.equal(asked[1].suggested, inDropbox);
    // The same answer again goes on, to the exports folder.
    assert.equal(first.events.filter((e) => e.event === "question" && e.id === "exports-folder").length, 1);

    const inDocuments = join(homedir(), "Documents", "Drop");
    const second = await drive({ run: "setup", temp: newTemp(), reply: answering([inDocuments, inDocuments]) });
    assert.equal(dropsOf(second.events)[1].warning, dropWarning("iCloud Drive, if it keeps Desktop & Documents"));

    const third = await drive({ run: "setup", temp: newTemp(), reply: answering([]) });
    assert.equal(dropsOf(third.events).length, 1);
    assert.equal(dropsOf(third.events)[0].warning, undefined);
  });

  it("the name's and the drop folder's sentences are the real setup's", () => {
    const fake = realText("studio-app/dev/fake-engine.mjs");
    const { name, drop } = COPIED_FROM;
    for (const phrase of name.phrases) {
      assert.ok(realText(name.message).includes(phrase), `${name.message} does not hold: ${phrase}`);
      assert.ok(fake.includes(phrase), `the stand-in does not hold: ${phrase}`);
    }
    for (const part of drop.warning) {
      assert.ok(realText(drop.message).includes(part), `${drop.message} does not hold: ${part}`);
      assert.ok(fake.includes(part), `the stand-in does not hold: ${part}`);
    }
    for (const said of drop.clouds.names) {
      assert.ok(realText(drop.clouds.from).includes(said), `${drop.clouds.from} does not hold: ${said}`);
      assert.ok(fake.includes(said), `the stand-in does not hold: ${said}`);
    }
  });

  it("a missing Claude app or HyperFrames is a warning, once", async () => {
    const { code, events } = await continuingFirst();
    assert.equal(code, 0);
    const warned = events.filter((e) => e.event === "question" && e.kind === "apps" && e.warning);
    assert.equal(warned.length, 1);
    const [question] = warned;
    assert.ok(question.apps.find((a) => a.id === "claude-code").here && question.apps.find((a) => a.id === "dropbox").here);
    assert.equal(question.warning, `HyperFrames is${COPIED_FROM.apps.warning}`);
    // The same answer again goes on: the next thing after the warned question is the next step.
    const after = events.slice(events.indexOf(question) + 1);
    assert.equal(after[0].event, "step");
    assert.equal(after[0].id, "dropbox");
    assert.equal(after.filter((e) => e.event === "question" && e.kind === "apps").length, 0);
  });

  it("the Apps step's sentences are the real setup's", () => {
    const from = COPIED_FROM.apps;
    for (const sentence of [...from.faults, from.warning]) assert.ok(realText(from.message).includes(sentence), `${from.message} does not hold: ${sentence}`);
    assert.ok(readFileSync(FAKE, "utf8").includes(from.warning));
  });

  it("with the real guide's page beside it, the stand-in hands that page over", async () => {
    const page = "<!doctype html>\n<title>The real guide</title>\n<p>Studio Test Mac</p>\n";
    const { events } = await setupOf("whole", newTemp(), standInCopy(page));
    const done = events[events.length - 1];
    assert.equal(done.outcome, "installed");
    assert.equal(readFileSync(done.guide.html, "utf8"), page);
  });

  it("with none beside it, the stand-in writes its own small sample", async () => {
    const { events } = await setupOf("whole", newTemp(), standInCopy());
    const done = events[events.length - 1];
    assert.ok(readFileSync(done.guide.html, "utf8").includes("A sample guide from the stand-in, for looking at the windows."));
  });

  it("the crash scenario ends with no last event", async () => {
    const { code, events } = await setupOf("crash");
    assert.equal(code, 1);
    assert.deepEqual(events.slice(1).map((e) => e.event), ["step"]);
  });

  it("status says what the last run left", async () => {
    const temp = newTemp();
    assert.equal(await needsIn(temp), "setup");
    await setupOf("whole", temp);
    assert.equal(await needsIn(temp), "nothing");
    const moved = await setupOf("moved", temp);
    assert.equal(moved.events[moved.events.length - 1].outcome, "cancelled");
    assert.equal(await needsIn(temp), "repair");
    await setupOf("fresh", temp);
    assert.equal(await needsIn(temp), "setup");
    const { events } = await drive({ run: "status", temp });
    assert.equal(events.find((e) => e.event === "summary").lines.length, 6);
    assert.equal(events[events.length - 1].outcome, "status");
  });

  it("a status on the development Mac, needs dev, ends with the real engine's dev error and nothing else", async () => {
    const temp = devMac();
    const { code, events } = await drive({ run: "status", temp });
    assert.equal(code, 1);
    assert.equal(events.length, 1);
    const [error] = events;
    assert.deepEqual({ event: error.event, code: error.code, message: error.message }, { event: "error", code: "dev", message: DEV_REFUSAL });
    assert.equal(eventFault(error), "");
  });

  it("every run on the development Mac ends with that one dev error, a setup, a repair and an update too, as the real engine's do", async () => {
    for (const run of ["setup", "repair", "update"]) {
      const temp = devMac();
      const { code, events } = run === "setup" ? await setupOf("whole", temp) : await drive({ run, temp });
      assert.equal(code, 1, run);
      assert.deepEqual(events.map(({ event, code: c, message }) => ({ event, code: c, message })), [{ event: "error", code: "dev", message: DEV_REFUSAL }], run);
      assert.equal(eventFault(events[0]), "", run);
      // The mark is left as the person wrote it.
      assert.equal(readFileSync(join(temp, "brimm-fake-engine", "needs"), "utf8"), "dev\n", run);
    }
  });

  it("a repair shows the two steps and the seven bars, and leaves nothing to do", async () => {
    const temp = newTemp();
    const { code, events } = await drive({ run: "repair", temp });
    assert.equal(code, 0);
    assert.deepEqual(events.filter((e) => e.event === "step").map((e) => e.id), ["install", "done"]);
    assert.deepEqual([...new Set(events.filter((e) => e.event === "progress").map((e) => e.part))], PARTS);
    const done = events[events.length - 1];
    assert.equal(done.outcome, "repaired");
    assert.notEqual(done.guide, null);
    assert.equal(await needsIn(temp), "nothing");
  });

  it("the stand-in takes an update run, in the real engine's words", async () => {
    const from = COPIED_FROM.updated;
    assert.ok(realText(from.message).includes(from.setup), `${from.message} does not hold: ${from.setup}`);
    assert.ok(realText(from.body.from).includes(from.body.said), `${from.body.from} does not hold: ${from.body.said}`);
    assert.ok(realText(from.note.from).includes(from.note.said), `${from.note.from} does not hold: ${from.note.said}`);
    const temp = newTemp();
    await setupOf("whole", temp);
    const left = await setupOf("updated", temp);
    assert.equal(left.events[left.events.length - 1].outcome, "cancelled");
    const status = await drive({ run: "status", temp });
    const summary = status.events.find((e) => e.event === "summary" && e.id === "status");
    assert.equal(summary.needs, "update");
    assert.equal(summary.lines.find((l) => l.label === "Setup").value, from.setup);
    const { code, events } = await drive({ run: "update", temp });
    assert.equal(code, 0);
    assert.deepEqual(events.filter((e) => e.event === "step").map((e) => e.id), ["install", "done"]);
    assert.deepEqual(events.filter((e) => e.event === "step").pop().body, [from.body.said]);
    assert.deepEqual([...new Set(events.filter((e) => e.event === "progress").map((e) => e.part))], PARTS);
    const done = events[events.length - 1];
    assert.equal(done.outcome, "updated");
    assert.deepEqual(done.notes, [from.note.said]);
    assert.equal(await needsIn(temp), "nothing");
  });

  it("a back sends the question before again, and a cancel before the install ends the run", async () => {
    let backed = false;
    const reply = (e) => {
      if (e.event !== "question") return undefined;
      if (e.id === "scenario") return answerTo(e, "whole");
      if (e.id === "name" && !backed) {
        backed = true;
        return { back: true };
      }
      if (e.id === "name") return { cancel: true };
      return answerTo(e, "whole");
    };
    const { code, events } = await drive({ run: "setup", temp: newTemp(), reply });
    assert.equal(code, 0);
    const asked = events.filter((e) => e.event === "question").map((e) => e.id);
    assert.deepEqual(asked, ["scenario", "welcome", "name", "welcome", "name"]);
    const last = events[events.length - 1];
    assert.equal(last.event, "done");
    assert.equal(last.outcome, "cancelled");
  });

  it("stdin closing before the install ends the run as a cancel", async () => {
    const temp = newTemp();
    const child = spawn(process.execPath, [FAKE, "--run", "setup", "--app", APP, "--tools", TOOLS, "--protocol", "1"], { env: { ...process.env, TMPDIR: temp, FAKE_ENGINE_FAST: "1" } });
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stdin.end();
    const code = await new Promise((resolve) => child.on("close", resolve));
    assert.equal(code, 0);
    const last = JSON.parse(out.trim().split("\n").pop());
    assert.equal(last.outcome, "cancelled");
  });

  it("it writes only in its own folder", async () => {
    const temp = newTemp();
    const before = listing(temp);
    await setupOf("whole", temp);
    await drive({ run: "repair", temp });
    await drive({ run: "update", temp });
    await drive({ run: "status", temp });
    const added = listing(temp).filter((path) => !before.includes(path));
    assert.ok(added.length > 0);
    assert.deepEqual(added.filter((path) => path !== "brimm-fake-engine" && !path.startsWith("brimm-fake-engine/")), []);
  });
});

// The first test may wait for the compile, which has its own 180-second limit.
before(() => {
  if (!noChecker) checkerPath();
}, { timeout: 200000 });

describe("the stand-in engine and the shell", { skip: noChecker }, () => {
  it("the shell understands every line of every scenario", async () => {
    const runs = [...SCENARIOS.map((scenario) => ["setup", scenario]), ["repair"], ["update"], ["status"]];
    for (const [run, scenario] of runs) {
      const { lines } = run === "setup" ? await setupOf(scenario) : await drive({ run, temp: newTemp() });
      const ran = check("state", ["--ended"], { input: `${lines.join("\n")}\n` });
      assert.equal(ran.status, 0, ran.stderr);
      assert.equal(ran.json.undecoded, 0, `${run} ${scenario ?? ""}`);
      if (scenario === "whole") {
        assert.equal(ran.json.rows.length, 9);
        assert.ok(ran.json.rows.every((r) => r.mark === "done"), JSON.stringify(ran.json.rows));
      }
    }
  });

  it("the development Mac's status leads the shell to the library", async () => {
    const { lines } = await drive({ run: "status", temp: devMac() });
    const ran = check("next-from-status", ["no", "none", "no"], { input: `${lines.join("\n")}\n` });
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(ran.json, "library");
  });

  it("the stand-in's guide is where the app looks for it", async () => {
    const temp = newTemp();
    const { events } = await setupOf("whole", temp);
    const done = events[events.length - 1];
    // The app's own temporary folder, NSTemporaryDirectory(), ends with a slash.
    const ran = check("guide-folder", [homedir(), "yes", `${temp}/`]);
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(dirname(done.guide.html), ran.json);
  });
});

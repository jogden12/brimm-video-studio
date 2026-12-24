// The window's side of the jobs a row offers and only the app runs, Download, Keep in the cloud only, Copy to…, Move to Trash… and Delete from
// Dropbox… (design 5.11, plan L4b Tasks 7 and 12, plan L4c Task 5): the command and the request of each, the lines the scripts print, what a row's
// line may offer, what the foot says while one is under way, the sheet the last two ask with, and where the model, the views, the quit and the log
// stand. Files.swift and Library.swift are asked through studio-check;
// what studio-check cannot compile (the model and the views) is read as text.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { EventEmitter } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { appMain } from "../app-only.js";
import { FILES_JOBS } from "../library.js";
import { setup } from "./episodes.js";
import { check, noChecker, SOURCE_NAMES } from "./studio-app-check.js";

const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const FIXTURES = fileURLToPath(new URL("./fixtures/files/", import.meta.url));
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");
const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const source = (name) => readFileSync(join(SOURCES, name), "utf8");
/** `text` without its comments, so that only code is asked. */
const codeOf = (text) =>
  text
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
/** The text of `text` from `start`, a member of a type, to the next line that is its closing brace. */
function member(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n    }\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}
/** The text of `text` from `start` to the next line that is a brace alone. */
function topLevel(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n}\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}

/** studio-check's answer to `command`, which must have ended with 0. */
function ask(command, args = [], input = "") {
  const ran = check(command, args, { input });
  assert.equal(ran.status, 0, `studio-check ${command} ${args.join(" ")} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

const APP = "/Applications/BRIMM Video Studio.app";
const NODE = `${APP}/Contents/Resources/node/bin/node`;
const OWN = `${APP}/Contents/Resources/Studio/tool`;
const CHECKOUT = "/Users/jason/Claude Code/brimm-video-studio";
const ID = "v20261201-1115-f6";
const RUNS = { download: ["cloud.js", "down"], online: ["cloud.js", "online"], "copy-original": ["copyout.js", "copy"], "copy-final": ["copyout.js", "copy"], trash: ["trash.js", "take"], dropdelete: ["dropdelete.js", "take"] };
const JOBS = Object.keys(RUNS);
const FAILED = "That didn't finish. Ask Jason.";

describe("the files jobs' commands and requests", { skip: noChecker }, () => {
  it("has a command for each job the rows offer, and no other", () => {
    assert.deepEqual(JOBS, [...FILES_JOBS]);
    assert.notEqual(check("files-command", [APP, "laptop", "none", "free"]).status, 0);
  });

  it("runs the job's script and verb: the app's own on a laptop, the checkout's on the Mac Studio, and nothing before the checkout is known", () => {
    for (const job of JOBS) {
      const [script, verb] = RUNS[job];
      const own = { program: NODE, arguments: [`${OWN}/${script}`, verb] };
      assert.deepEqual(ask("files-command", [APP, "laptop", "none", job]), own, job);
      // A laptop never learns a checkout, and runs its own copy whatever it is given.
      assert.deepEqual(ask("files-command", [APP, "laptop", CHECKOUT, job]), own, job);
      assert.deepEqual(ask("files-command", [APP, "dev", CHECKOUT, job]), { program: NODE, arguments: [`${CHECKOUT}/tool/${script}`, verb] }, job);
      assert.equal(ask("files-command", [APP, "dev", "none", job]), null, job);
      assert.equal(ask("files-command", [APP, "dev", "Claude Code/brimm-video-studio", job]), null, job);
      assert.equal(ask("files-command", ["/Volumes/a:b/BRIMM Video Studio.app", "laptop", "none", job]), null, job);
    }
  });

  it("asks with the video's id alone, or, for a copy, the id, what to copy and the folder she chose", () => {
    for (const job of ["download", "online", "trash", "dropdelete"]) {
      assert.equal(ask("files-request", [job, ID, "none"]), `{"id":"${ID}"}`, job);
      // A folder is no part of a job that copies nothing.
      assert.equal(ask("files-request", [job, ID, "/Volumes/Stick"]), `{"id":"${ID}"}`, job);
    }
    const folder = "/Volumes/Stick/For Sallie's \"talk\"";
    for (const [job, what] of [["copy-original", "original"], ["copy-final", "final"]]) {
      const request = ask("files-request", [job, ID, folder]);
      assert.equal(request, `{"id":"${ID}","to":${JSON.stringify(folder)},"what":"${what}"}`, job);
      assert.equal(request.includes("\n"), false);
    }
  });

  it("makes no request for what is not an id, or for a copy with no folder", () => {
    for (const id of ["", "--yes", "-v1", "../v1", "v 1", "v1/x", "v1\n", "é1"]) {
      for (const job of JOBS) assert.equal(ask("files-request", [job, id, "/Volumes/Stick"]), null, `${job} ${JSON.stringify(id)}`);
    }
    for (const job of ["copy-original", "copy-final"]) {
      for (const folder of ["none", "", "Stick", "./Stick"]) assert.equal(ask("files-request", [job, ID, folder]), null, `${job} ${folder}`);
    }
  });
});

describe("the lines the files scripts print", { skip: noChecker }, () => {
  it("reads a step's words and an end's ok, code and words", () => {
    assert.deepEqual(ask("files-line", [], fixture("lines.jsonl")), [
      { event: "progress", words: "Bringing it from Dropbox · 0.0 of 4.2 GB" },
      { event: "progress", words: "Copying Talk 1 · 1.2 of 4.2 GB" },
      { event: "done", ok: true, code: "done", words: "Copied Talk 1." },
      { event: "done", ok: false, code: "not-uploaded", words: "Dropbox hasn't said Talk 1 is uploaded yet, so it stays on this Mac." }
    ]);
  });

  it("reads a garbled, empty or unknown line as nothing, and takes no code that is not a plain word", () => {
    const lines = fixture("not-lines.txt").split("\n").slice(0, -1);
    assert.equal(lines[0], "", "the first is empty");
    assert.deepEqual(ask("files-line", [], fixture("not-lines.txt")), lines.map(() => null));
  });

  it("reads the lines app-only.js's appMain prints, as it prints them", async () => {
    const t = setup();
    const START = "Thu Dec 17 09:00:00 2026";
    const ps = () => [`    1     0 ${START} /sbin/launchd`, `${String(process.pid).padStart(5)}     1 ${START} node copyout.js copy`, ""].join("\n");
    const stdin = new PassThrough();
    let out = "";
    const stdout = { write: (chunk) => ((out += chunk), true) };
    const go = async ({ tell }) => {
      tell({ done: 1, total: 4, words: "Copying Talk 1 · 1 of 4 MB" });
      return { ok: true, code: "done", words: "Copied Talk 1." };
    };
    const running = appMain(["go"], { verbs: { go }, home: t.home, env: {}, stdin, stdout, deps: { ...t.ctx.deps, ps, signals: new EventEmitter() } });
    stdin.write(`{"id":"${ID}"}\n`);
    assert.equal(await running, 0);
    stdin.destroy();
    assert.deepEqual(ask("files-line", [], out), [
      { event: "progress", words: "Copying Talk 1 · 1 of 4 MB" },
      { event: "done", ok: true, code: "done", words: "Copied Talk 1." }
    ]);
    t.done();
  });
});

describe("what a row's line may offer of them", { skip: noChecker }, () => {
  const taken = (key) => ask("files-row", [key], `${JSON.stringify(JSON.parse(fixture("rows.json")))}\n`);
  const job = (label, name, id = ID) => ({ label, job: name, id });

  it("takes a job it knows, with the row's own id and nothing beside it, on a file's row", () => {
    const row = taken(ID);
    assert.deepEqual(row.files, [
      [
        { label: "Show in Finder", run: ["reveal", ID, "original", "--json"] },
        job("Download", "download"),
        job("Keep in the cloud only", "online"),
        job("Copy to…", "copy-original")
      ],
      [job("Copy to…", "copy-final")]
    ]);
    // None is a run, so none is refused and noted, and none is a command the window could run.
    assert.deepEqual(row.refused, []);
    assert.deepEqual(row.runs, [["reveal", ID, "original", "--json"]]);
  });

  it("takes none anywhere but a file's row: not as the row's button, among its actions or on a project", () => {
    const row = taken(ID);
    assert.equal(row.button, null);
    assert.deepEqual(row.actions, []);
    assert.deepEqual(row.projects, [null]);
    for (const words of ["On the row's button", "Among the row's actions", "On a project", "Unknown job", "Another row's id", "A run beside it", "A path beside it", "A null path beside it"]) {
      assert.equal(row.words.includes(words), false, words);
    }
  });

  it("takes Move to Trash… among a row's own actions alone, a gated row's too, and only with the row's id", () => {
    const layout = JSON.parse(fixture("rows.json"));
    const [open, gated] = layout.videos;
    const trash = (label, id) => ({ do: "files", label, job: "trash", id, name: "a name" });
    open.actions = [...open.actions, trash("Move to Trash…", ID), trash("Another row's", "v1")];
    open.files[0].actions = [...open.files[0].actions, trash("On a file's row", ID)];
    gated.actions = [trash("Move to Trash…", gated.id), { do: "files", label: "Download", job: "download", id: gated.id }];
    const read = (key) => ask("files-row", [key], `${JSON.stringify(layout)}\n`);
    assert.deepEqual(read(ID).actions, [job("Move to Trash…", "trash")]);
    assert.equal(read(ID).files.flat().some((action) => action.job === "trash"), false);
    assert.deepEqual(read(gated.key).actions, [job("Move to Trash…", "trash", gated.id)]);
  });

  it("takes Delete from Dropbox… among a row's own actions alone, a gated row's too, and only with the row's id (plan L4c)", () => {
    const layout = JSON.parse(fixture("rows.json"));
    const [open, gated] = layout.videos;
    const gone = (label, id) => ({ do: "files", label, job: "dropdelete", id, name: "a name" });
    const trash = { do: "files", label: "Move to Trash…", job: "trash", id: ID, name: "a name" };
    open.actions = [...open.actions, trash, gone("Delete from Dropbox…", ID), gone("Another row's", "v1")];
    open.files[0].actions = [...open.files[0].actions, gone("On a file's row", ID)];
    gated.actions = [gone("Delete from Dropbox…", gated.id), { do: "files", label: "Download", job: "download", id: gated.id }];
    const read = (key) => ask("files-row", [key], `${JSON.stringify(layout)}\n`);
    // After Move to Trash…, in the order they came.
    assert.deepEqual(read(ID).actions, [job("Move to Trash…", "trash"), job("Delete from Dropbox…", "dropdelete")]);
    assert.equal(read(ID).files.flat().some((action) => action.job === "dropdelete"), false);
    assert.deepEqual(read(gated.key).actions, [job("Delete from Dropbox…", "dropdelete", gated.id)]);
  });

  it("takes none on a gated row, and none on a row with no id", () => {
    assert.deepEqual(taken("v20261202-1610-h8").files, [[]]);
    assert.deepEqual(taken("v20261210-0900-b2").files, [[]]);
  });
});

describe("one files job at work", { skip: noChecker }, () => {
  const step = (words) => JSON.stringify({ files: 1, event: "progress", done: 1, total: 2, words });
  const end = (ok, code, words) => JSON.stringify({ files: 1, event: "done", ok, code, words });
  const told = (job, ...steps) => ask("files-run", [job], steps.map((s) => `${s}\n`).join(""));

  it("says each step's words and offers Stop, and ends with the last line's words and code", () => {
    assert.deepEqual(told("download"), { words: null, stop: true, stops: [], end: FAILED, code: "none" });
    assert.equal(told("download", step("Bringing it from Dropbox · 0.1 of 2 GB"), "not a line", step("Bringing it from Dropbox · 1 of 2 GB")).words, "Bringing it from Dropbox · 1 of 2 GB");
    assert.deepEqual(told("copy-original", step("Copying Talk 1 · 1 of 2 GB"), end(true, "done", "Copied Talk 1."), step("late"), end(false, "failed", "late")), {
      words: "Copying Talk 1 · 1 of 2 GB",
      stop: false,
      stops: [],
      end: "Copied Talk 1.",
      code: "done"
    });
  });

  it("says That didn't finish when it ends with no last line, whatever it said before", () => {
    for (const job of JOBS) {
      const run = told(job, step("Copying Talk 1 · 1 of 2 GB"), "{", end(true, "/x", "Copied Talk 1."));
      assert.deepEqual([run.end, run.code], [FAILED, "none"], job);
    }
    assert.ok(APPROVAL.window.includes(FAILED));
  });

  it("may start, and so may a look, only while no job runs, no look runs and no sheet is up", () => {
    const yes = ["no", "yes"];
    const may = yes.flatMap((running) => yes.flatMap((looking) => yes.map((sheet) => [running, looking, sheet].join(" ")))).filter((state) => ask("files-may-start", state.split(" ")) === true);
    assert.deepEqual(may, ["no no no"]);
  });

  it("gives a look or a take of the Trash or of a delete 120 seconds, and the other jobs no limit", () => {
    for (const job of ["trash", "dropdelete"]) assert.equal(ask("files-limit", [job]), 120, job);
    for (const job of ["download", "online", "copy-original", "copy-final"]) assert.equal(ask("files-limit", [job]), null, job);
  });

  it("is stopped once, and never Keep in the cloud only, which hears no Stop", () => {
    for (const job of ["download", "copy-original", "copy-final"]) {
      const run = told(job, "stop", "stop", end(false, "stopped", "Stopped. Nothing was left behind."));
      assert.deepEqual([run.stops, run.stop, run.end], [[true, false], false, "Stopped. Nothing was left behind."], job);
      // Nothing is left to stop once it has said how it ended.
      assert.deepEqual(told(job, end(true, "done", "Done."), "stop").stops, [false], job);
    }
    const online = told("online", "stop");
    assert.deepEqual([online.stops, online.stop], [[false], false]);
    // Nor a move to the Trash or a delete: each is soon over, and no Stop is offered for one.
    for (const job of ["trash", "dropdelete"]) {
      const run = told(job, "stop");
      assert.deepEqual([run.stops, run.stop], [[false], false], job);
    }
  });

  it("keeps in the foot only what was said since it began, and a look that failed, over its own words", () => {
    const layout = JSON.parse(fixture("rows.json"));
    const list = JSON.stringify({ ...layout, notes: ["A note of the list's."] });
    const foot = (args, ...lines) => ask("files-foot", args, lines.map((line) => `${line}\n`).join(""));
    assert.deepEqual(foot([], list), { idle: "A note of the list's.", working: null, lines: 2 });
    assert.deepEqual(foot(["--said", "Copied: a sentence"], list), { idle: "Copied: a sentence", working: "Copied: a sentence", lines: null });
    const failed = foot([], list, "garbled");
    assert.equal(failed.working, failed.idle);
    assert.match(failed.working, /^Couldn't look again/);
    assert.equal(failed.lines, 2);
  });

  it("shows what was said of a button whole, since a refusal ends with what clears it", () => {
    const layout = fixture("rows.json");
    const reply = "Nothing was taken away. Export it from HyperFrames and hand it off again, or move that video out of its project, then try again.";
    const said = ask("files-foot", ["--said", reply], `${JSON.stringify(JSON.parse(layout))}\n`);
    assert.equal(said.idle, reply);
    assert.equal(said.lines, null, "a button's reply must take as many lines as it needs");
  });

  it("puts buttons side by side and on to another line when the pane is too narrow", () => {
    const wrap = (width, ...widths) => ask("wrap", [String(width), "8", ...widths.map(String)]);
    assert.deepEqual(wrap(320), []);
    assert.deepEqual(wrap(320, 100, 100, 100), [[0, 1, 2]]);
    assert.deepEqual(wrap(320, 130, 190, 90), [[0], [1, 2]]);
    assert.deepEqual(wrap(320, 150, 162), [[0, 1]], "exactly the width fits");
    assert.deepEqual(wrap(320, 150, 163), [[0], [1]]);
    assert.deepEqual(wrap(100, 150, 40, 40, 200), [[0], [1, 2], [3]], "one wider than the pane has a line of its own");
    assert.deepEqual(wrap("none", 300, 300, 300), [[0, 1, 2]]);
  });
});

const LOOK = {
  files: 1,
  title: "Move Autumn promo to the Trash?",
  list: ["These go to the Trash:", "The recording, 160 MB. Its original stays in Dropbox."],
  stays: "The record and the original in Dropbox stay.",
  warning: "To edit it again, you would need these files back from the Trash.",
  button: "Move to Trash",
  keys: ["0a1b2c3d4e5f", "a1b2c3d4e5f6"]
};

/** What dropdelete.js look answers with, in its own words. */
const GONE_LOOK = {
  files: 1,
  title: "Delete the recording of Autumn promo from Dropbox?",
  list: ["This deletes the recording (160 MB) from Dropbox."],
  stays: "A copy stays on this Mac.",
  warning: "Dropbox keeps deleted files for a while; after that it is gone.",
  button: "Delete",
  keys: ["0a1b2c3d4e5f", "a1b2c3d4e5f6", "b2c3d4e5f6a7"]
};

describe("Move to Trash…", { skip: noChecker }, () => {
  const look = (line) => ask("trash-look", [], `${line}\n`);
  const sheet = (over = {}) => JSON.stringify({ ...LOOK, ...over });

  it("asks trash.js look before anything, by the app's own tool or the checkout's", () => {
    assert.deepEqual(ask("trash-command", [APP, "laptop", "none"]), { program: NODE, arguments: [`${OWN}/trash.js`, "look"] });
    assert.deepEqual(ask("trash-command", [APP, "dev", CHECKOUT]), { program: NODE, arguments: [`${CHECKOUT}/tool/trash.js`, "look"] });
    assert.equal(ask("trash-command", [APP, "dev", "none"]), null);
  });

  it("asks dropdelete.js look before a delete, as trash.js look before a move, and has no look for another job (plan L4c)", () => {
    assert.deepEqual(ask("trash-command", [APP, "laptop", "none", "dropdelete"]), { program: NODE, arguments: [`${OWN}/dropdelete.js`, "look"] });
    assert.deepEqual(ask("trash-command", [APP, "dev", CHECKOUT, "dropdelete"]), { program: NODE, arguments: [`${CHECKOUT}/tool/dropdelete.js`, "look"] });
    assert.equal(ask("trash-command", [APP, "dev", "none", "dropdelete"]), null);
    for (const job of ["download", "online", "copy-original", "copy-final"]) assert.equal(ask("trash-command", [APP, "laptop", "none", job]), null, job);
  });

  it("makes the same sheet of a delete's look, and none of one that lacks what the sheet shows or take needs (plan L4c)", () => {
    const { files, ...shown } = GONE_LOOK;
    assert.deepEqual(look(JSON.stringify(GONE_LOOK)), { sheet: shown });
    assert.deepEqual(look(JSON.stringify({ ...GONE_LOOK, warning: null })), { sheet: { ...shown, warning: null } });
    const refused = { files: 1, error: { code: "not-uploaded", words: "Dropbox hasn't said the recording of Autumn promo is uploaded, so nothing was deleted. Check that Dropbox is running, then try again." } };
    assert.deepEqual(look(JSON.stringify(refused)), { say: refused.error.words });
    for (const bad of [{ ...GONE_LOOK, files: 2 }, { ...GONE_LOOK, keys: [] }, { ...GONE_LOOK, keys: undefined }, { ...GONE_LOOK, list: [] }, { ...GONE_LOOK, stays: "" }]) {
      assert.deepEqual(look(JSON.stringify(bad)), { say: FAILED }, JSON.stringify(bad));
    }
  });

  it("makes the sheet of the look's words, and keeps its keys unshown", () => {
    const { files, ...shown } = LOOK;
    assert.deepEqual(look(sheet()), { sheet: shown });
    assert.deepEqual(look(sheet({ warning: null })), { sheet: { ...shown, warning: null } });
  });

  it("says a refusal in the foot, and that it didn't finish for a look it can't read", () => {
    const refused = { files: 1, error: { code: "open", words: "Quit HyperFrames first, then try again. Nothing was moved." } };
    assert.deepEqual(look(JSON.stringify(refused)), { say: refused.error.words });
    const bad = [
      "", "garbled", "[]", "{}",
      // Another version's, or one missing what the sheet shows or what take needs: no sheet.
      sheet({ files: 2 }), sheet({ files: undefined }), sheet({ title: "" }), sheet({ list: [] }), sheet({ list: [1] }), sheet({ stays: undefined }),
      sheet({ button: "" }), sheet({ keys: [] }), sheet({ keys: undefined }), sheet({ keys: [1] }), sheet({ keys: ["--x"] }),
      JSON.stringify({ files: 1, error: { code: "open" } })
    ];
    for (const line of bad) assert.deepEqual(look(line), { say: FAILED }, line);
    // No line at all: the script ended and said nothing.
    assert.deepEqual(ask("trash-look", [], ""), { say: FAILED });
  });

  it("asks take for the video's keys, and for no id that is none or keys that are not there", () => {
    const request = ask("trash-request", [ID, "0a1b2c3d4e5f", "a1b2c3d4e5f6"]);
    assert.equal(request, `{"id":"${ID}","keys":["0a1b2c3d4e5f","a1b2c3d4e5f6"]}`);
    assert.equal(ask("trash-request", [ID]), null);
    for (const id of ["", "--yes", "../v1", "v 1"]) assert.equal(ask("trash-request", [id, "0a1b2c3d4e5f"]), null, id);
    assert.equal(ask("trash-request", [ID, "--x"]), null);
  });

  it("waits for a move to the Trash or a delete to end before the app quits, and for no other job", () => {
    for (const job of JOBS) assert.equal(ask("files-quit", [job]), job === "trash" || job === "dropdelete" ? "wait" : "end", job);
  });
});

describe("the window's code for the files jobs", () => {
  const model = () => codeOf(source("AppModel.swift"));
  const views = () => codeOf(source("LibraryViews.swift"));

  it("names the two scripts in Files.swift alone, which imports only Foundation and is compiled into studio-check", () => {
    for (const name of readdirSync(SOURCES).filter((n) => n.endsWith(".swift"))) {
      const named = /"(cloud|copyout|trash|dropdelete)\.js"/.test(codeOf(source(name)));
      assert.equal(named, name === "Files.swift", name);
    }
    assert.match(source("Files.swift"), /^import Foundation$/m);
    assert.equal(/^import (?!Foundation$)/m.test(source("Files.swift")), false);
    assert.ok(SOURCE_NAMES.includes("Files.swift"));
  });

  it("starts one job at a time, on the library and before a quit, through AddClient, and says how it ended and looks again", () => {
    const start = member(model(), "    func startFiles(");
    assert.match(start, /guard screen == \.library, filesMayStartNow, !quitting/);
    assert.match(start, /filesCommand\(app: app, dev: onDevMac, checkout: checkout, job: job\)/);
    assert.match(start, /filesRequest\(job: job, id: id, to: folder\)/);
    // A run that cannot start ends at once.
    assert.match(start, /runFiles\(job, command: command, request: request\)/);
    const run = member(model(), "    private func runFiles(");
    assert.match(run, /AddClient\(command: command, environment: childEnvironment\(/);
    assert.match(run, /libraryState\.quiet\(\)/);
    // A run that cannot start ends at once.
    assert.match(run, /if !client\.start\(request: request\) \{ filesEnded\(-1\) \}/);
    const ended = member(model(), "    private func filesEnded(");
    assert.match(ended, /LibraryLog\.files\(verb: run\.job\.rawValue, seconds: clock - filesBegan, code: run\.code, status: Int\(status\)\)/);
    assert.match(ended, /libraryState\.said\(run\.endWords\)/);
    assert.match(ended, /refresh\.event\(now: clock\)/);
    assert.match(member(model(), "    func run(_ action: LibraryAction"), /case \.files\(let job, let id\):\s*startFiles\(job, on: id\)/);
    // It is apart from a row's command: neither waits for the other.
    assert.doesNotMatch(start, /rowRunning/);
  });

  it("asks for one folder, which the panel may make, before a copy and for nothing else", () => {
    const start = member(model(), "    func startFiles(");
    const asked = start.slice(start.indexOf("if job.needsFolder {"), start.indexOf("filesRequest("));
    assert.ok(asked.length > 0, "startFiles never asks whether the job needs a folder");
    for (const want of ["NSOpenPanel()", "canChooseDirectories = true", "canChooseFiles = false", "canCreateDirectories = true", "allowsMultipleSelection = false", "prompt = LibraryWords.copyHere", "runModal() == .OK"]) {
      assert.ok(asked.includes(want), want);
    }
    // The panel runs the app's loop: a quit, or a screen that changed, while it was up starts nothing.
    assert.match(asked, /guard panel\.runModal\(\) == \.OK, let url = panel\.url, screen == \.library, filesMayStartNow, !quitting else \{ return \}/);
  });

  it("stops by closing the script's stdin, and only what Stop is offered for", () => {
    const stop = member(model(), "    func stopFiles()");
    assert.match(stop, /guard filesRun\?\.stop\(\) == true else \{ return \}\s*filesClient\?\.cancel\(\)/);
    assert.match(member(model(), "    func endFilesForQuit()"), /filesClient\?\.cancel\(\)/);
    // A move to the Trash is never cut short: it is a handful of renames, and the quit waits for it.
    assert.match(member(model(), "    func endFilesForQuit()"), /guard !filesHoldQuit else \{ return \}/);
  });

  it("offers the sheet of a move to the Trash or a delete from a look, acts on its button alone, and keeps no drop behind the sheet", () => {
    // Both jobs look first; no other job does, and none of the two is ever run without its look.
    assert.match(member(model(), "    func run(_ action: LibraryAction"), /case \.files\(let job, let id\) where job\.looksFirst:\s*startLook\(job, on: id\)\s*case \.files\(let job, let id\):\s*startFiles\(job, on: id\)/);
    assert.match(member(model(), "    func startFiles("), /!job\.looksFirst/);
    const start = member(model(), "    func startLook(");
    assert.match(start, /guard screen == \.library, filesMayStartNow, !quitting/);
    assert.match(model(), /var filesMayStartNow: Bool \{ filesMayStart\(running: filesRun != nil, looking: filesLook != nil, sheet: filesSheet != nil\) \}/);
    assert.match(start, /filesLookCommand\(app: app, dev: onDevMac, checkout: checkout, job: job\)/);
    assert.match(start, /filesRequest\(job: job, id: id, to: nil\)/);
    // A look moves nothing: it is no files run, and it takes nothing on itself.
    assert.doesNotMatch(start, /runFiles|filesRun = |takeRequest/);
    assert.match(start, /filesSheet = FilesSheet\(id: id, job: job, look: look\)/);
    const take = member(model(), "    func takeFromSheet()");
    assert.match(take, /takeRequest\(id: sheet\.id, keys: sheet\.look\.keys\)/);
    assert.match(take, /filesCommand\(app: app, dev: onDevMac, checkout: checkout, job: sheet\.job\)/);
    assert.match(take, /runFiles\(sheet\.job, command: command, request: request\)/);
    // What she chose is never dropped without a word.
    assert.match(take, /guard screen == \.library, filesMayStartNow, !quitting,[\s\S]*else \{\s*libraryState\.said\(LibraryWords\.filesFailed\)\s*return\s*\}/);
    assert.match(member(model(), "    func cancelFilesSheet()"), /filesSheet = nil/);
    assert.match(model(), /sheetOpen: addSheet != nil \|\| addLook != nil \|\| filesSheet != nil \|\| filesLook != nil/);
    assert.match(views(), /\.sheet\(isPresented: Binding\(get: \{ model\.filesSheet != nil \}, set: \{ if !\$0 \{ model\.cancelFilesSheet\(\) \} \}\)\) \{\s*FilesSheetView\(model: model\)/);
    const sheet = codeOf(source("FilesViews.swift"));
    assert.match(sheet, /LibraryWords\.cancel\)[\s\S]*model\.cancelFilesSheet\(\)/);
    assert.match(sheet, /\.keyboardShortcut\(\.cancelAction\)/);
    assert.match(sheet, /model\.takeFromSheet\(\)/);
  });

  it("shows the turning mark while a look runs, and gives a look up at its limit, saying it didn't finish", () => {
    assert.match(model(), /@Published private var filesLook: AddClient\?/);
    assert.match(model(), /var filesLooking: Bool \{ filesLook != nil \}/);
    assert.match(topLevel(views(), "struct LibraryFoot"), /\} else if model\.filesLooking \{\s*ProgressView\(\)\.controlSize\(\.small\)/);
    const start = member(model(), "    func startLook(");
    assert.match(start, /if let limit = filesLimit\(for: job\) \{\s*DispatchQueue\.main\.asyncAfter\(deadline: \.now\(\) \+ limit\) \{ \[weak self, weak client\] in\s*guard let self, let client, self\.filesLook === client else \{ return \}\s*self\.filesLookGivenUp\(client\)/);
    const given = member(model(), "    private func filesLookGivenUp(");
    for (const words of ["guard filesLook === client else { return }", "client.onLine = { _ in }", "givenUpLooks[id] = client", "client.stop()", "filesLook = nil", "libraryState.said(LibraryWords.filesFailed)", "flushDrops()"]) {
      assert.ok(given.includes(words), words);
    }
  });

  it("stops the job and goes on a quit or an update's restart, asking nothing, but waits out a move to the Trash or a delete", () => {
    const app = codeOf(source("AppDelegate.swift"));
    const rule = member(app, "    private func quitByRule()");
    assert.match(rule, /model\.quitAsked\(\)\s*model\.endFilesForQuit\(\)/);
    // Only a move to the Trash holds the quit: AppKit is told to wait, and today's rule is asked when it has ended.
    assert.match(rule, /if model\.filesHoldQuit \{\s*filesWaiting = true\s*model\.onFilesDone = \{ \[weak self\] in self\?\.filesDone\(\) \}[\s\S]*?return \.terminateLater/);
    // A take that never answers holds no quit or logout for good.
    assert.match(rule, /if let limit = model\.filesRun\.flatMap\(\{ filesLimit\(for: \$0\.job\) \}\) \{\s*DispatchQueue\.main\.asyncAfter\(deadline: \.now\(\) \+ limit\) \{ \[weak self\] in self\?\.filesWaitEnded\(\) \}/);
    assert.match(member(app, "    private func filesWaitEnded()"), /guard filesWaiting, !mayQuit else \{ return \}\s*model\.letFilesGo\(\)\s*filesDone\(\)/);
    assert.match(member(model(), "    func letFilesGo()"), /filesWaitOver = true/);
    assert.match(model(), /var filesHoldQuit: Bool \{ !filesWaitOver && /);
    assert.match(member(model(), "    private func runFiles("), /filesWaitOver = false/);
    assert.match(member(app, "    private func filesDone()"), /guard filesWaiting, !mayQuit[\s\S]*quitByRule\(\) == \.terminateNow[\s\S]*quitNow\(\)/);
    assert.match(member(app, "    func applicationShouldTerminate("), /if addWaiting \|\| filesWaiting \|\| chatWaiting \{ return \.terminateLater \}/);
    assert.match(member(model(), "    private func filesEnded("), /onFilesDone\?\(\)/);
    assert.doesNotMatch(member(app, "    func applicationShouldTerminate("), /filesRun/);
    assert.match(model(), /self\.endFilesForQuit\(\)\s*self\.updater\.install\(\)/);
  });

  it("lets the app quit while the sheet is up, which AppKit would otherwise hold back", () => {
    const sheet = readFileSync(new URL("../studio-app/Sources/FilesViews.swift", import.meta.url), "utf8");
    assert.match(sheet, /window\?\.preventsApplicationTerminationWhenModal = false/);
    assert.match(sheet, /struct FilesSheetView[\s\S]*\.background\(QuitsWithTheApp\(\)\)/);
  });

  it("turns the files buttons off while a job or a look runs, and wraps the buttons of a file's row and of the details' foot", () => {
    const details = topLevel(views(), "struct LibraryDetails");
    const table = topLevel(views(), "private struct FilesTable");
    assert.match(details, /WrappedButtons \{\s*ForEach\(Array\(row\.actions\.enumerated\(\)\)/);
    assert.match(table, /WrappedButtons \{\s*ForEach\(Array\(file\.actions\.enumerated\(\)\)/);
    assert.match(table, /off: action\.isFiles && !model\.filesMayStartNow/);
    assert.match(details, /off: action\.isFiles && !model\.filesMayStartNow/);
    assert.match(topLevel(views(), "private struct LibraryButton"), /\.disabled\(off\)/);
    assert.match(topLevel(views(), "private struct WrappedButtons"), /wrappedRows\(/);
  });

  it("shows the job's words in the foot with Stop, a turning mark before any words, and a button's reply whole", () => {
    const foot = topLevel(views(), "struct LibraryFoot");
    assert.match(foot, /if let run = model\.filesRun/);
    assert.match(foot, /if let words = run\.progress/);
    assert.match(foot, /ProgressView\(\)\.controlSize\(\.small\)/);
    assert.match(foot, /if run\.offersStop \{\s*LibraryButton\(model: model, words: LibraryWords\.stop\) \{ model\.stopFiles\(\) \}/);
    assert.match(foot, /model\.filesRun == nil \? state\.footNotice : state\.footNoticeWhileWorking/);
    // Both ways the notice is drawn take the model's limit and their own height, or a long reply is cut.
    assert.equal(foot.match(/\.lineLimit\(state\.footNoticeLines\)\.fixedSize\(horizontal: false, vertical: true\)/g)?.length, 2);
  });

  it("logs a files job's name, seconds, code and exit status and nothing else", () => {
    const window = codeOf(source("LibraryWindow.swift"));
    const logged = member(window, "    static func files(verb: String, seconds: Double, code: String, status: Int)");
    const lines = logged.split("\n").filter((line) => /\blog\("/.test(line));
    assert.equal(lines.length, 1);
    const parts = [...lines[0].matchAll(/\\\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1].split(",")[0].trim());
    assert.deepEqual(parts, ["verb", "seconds", "code", "status"]);
  });
});

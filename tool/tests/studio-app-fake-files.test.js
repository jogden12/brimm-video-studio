// The stand-ins for cloud.js, copyout.js, trash.js and dropdelete.js, tool/studio-app/dev/fake-cloud.mjs, fake-copyout.mjs, fake-trash.mjs and
// fake-dropdelete.mjs, which a --fake-engine build puts in
// place of those scripts so that the window's files jobs can be looked at (design 5.11, plan L4b Task 7). Their lines are held to the real
// scripts': the shape app-only.js prints, the words of FILES_WORDS and the approval list, and each script's codes. Each run is started with
// the test's own node and a temp folder as TMPDIR, so it reads its scenario from that folder and writes nothing outside it.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { partWords } from "../add.js";
import { FILES_WORDS } from "../app-only.js";
import { check, noChecker } from "./studio-app-check.js";

const DEV = fileURLToPath(new URL("../studio-app/dev/", import.meta.url));
const SCRIPTS = { down: join(DEV, "fake-cloud.mjs"), online: join(DEV, "fake-cloud.mjs"), copy: join(DEV, "fake-copyout.mjs") };
const TRASH = join(DEV, "fake-trash.mjs");
const DELETE = join(DEV, "fake-dropdelete.mjs");
const LIBRARY = join(DEV, "fake-library.mjs");
const APPROVAL = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
const SCENARIOS = ["done", "progress", "failed"];
const VERBS = ["down", "online", "copy"];
/** Each script's codes, and those of them that end well (cloud.js, copyout.js). */
const CODES = {
  down: ["done", "here", "not-now", "missing", "room", "failed", "stopped"],
  online: ["done", "cloud", "not-now", "at-work", "missing", "not-done", "not-uploaded", "failed"],
  copy: ["done", "not-now", "missing", "dropbox", "cant-tell", "studio", "drop", "room", "failed", "stopped"]
};
const WELL = ["done", "here", "cloud"];
/** Spring offer's row in the stand-in library's layout A. */
const ID = "v20261210-0900-b2";
const NAME = "Spring offer";
const SENTINEL = "ZZCLIENTZZ";

const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/** A new temp folder, as a stand-in's TMPDIR, holding `scenario` as the files scenario when one is given. */
function tempWith(scenario) {
  const dir = mkdtempSync(join(tmpdir(), "brimm-fake-files-test-"));
  folders.push(dir);
  if (scenario !== undefined) {
    mkdirSync(join(dir, "brimm-fake-engine", "files"), { recursive: true });
    writeFileSync(join(dir, "brimm-fake-engine", "files", "scenario"), `${scenario}\n`);
  }
  return dir;
}

/** The request the window sends for `verb`, its folder a made-up one. */
const requestFor = (verb, temp, id = ID) => (verb === "copy" ? { id, to: join(temp, `${SENTINEL} stick`), what: "original" } : { id });

/** Runs `verb`'s stand-in with stdin ending after `input`: its status, stdout's lines, parsed, and stderr. */
function runOf(temp, verb, input, argv = [verb]) {
  const ran = spawnSync(process.execPath, [SCRIPTS[verb], ...argv], { env: { ...process.env, TMPDIR: temp }, input, encoding: "utf8", timeout: 20000 });
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr, lines: ran.stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line)) };
}

/** `verb` run to its end as the window runs it: its stdin left open until it ends. */
function ran(verb, scenario, { id = ID, stop = null } = {}) {
  const temp = tempWith(scenario);
  const child = spawn(process.execPath, [SCRIPTS[verb], verb], { env: { ...process.env, TMPDIR: temp }, stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  let stoppedAt = 0;
  const lines = () => stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  child.stderr.on("data", (d) => (stderr += d));
  child.stdout.on("data", (d) => {
    stdout += d;
    if (stop && !stoppedAt && lines().filter((l) => l.event === "progress").length >= 3) {
      stoppedAt = Date.now();
      if (stop === "cancel") child.stdin.write(`${JSON.stringify({ cancel: true })}\n`);
      else if (stop === "SIGTERM") child.kill("SIGTERM");
      else child.stdin.end();
    }
  });
  child.stdin.write(`${JSON.stringify(requestFor(verb, temp, id))}\n`);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${verb} ${scenario} did not end: ${stdout}`));
    }, 15000);
    child.on("close", (status) => {
      clearTimeout(timer);
      child.stdin.destroy();
      resolve({ status, stdout, stderr, lines: lines(), temp, took: stoppedAt ? Date.now() - stoppedAt : null });
    });
  });
}

/** An approval-list line of `files` as a pattern, its markers standing for what they mark. */
function patternOf(words) {
  const MARKERS = { "<name>": ".+", "<part>": "[\\d.]+ of [\\d.]+ (B|KB|MB|GB|TB)", "<n>": "\\d+", "<ending>": "\\.\\w+" };
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${Object.entries(MARKERS).reduce((text, [marker, re]) => text.split(marker).join(re), escaped)}$`);
}
const PATTERNS = APPROVAL.files.map(patternOf);

/** The words FILES_WORDS gives `verb`'s `code` for the video `name`. */
function wordsOf(verb, code, name) {
  const words = FILES_WORDS[verb][code] ?? FILES_WORDS[code];
  return typeof words === "function" ? words(name) : words;
}

/** Holds one run's lines to the scripts': each a step or the one last line, in appMain's shape and order, each word the script's own. */
function heldToTheScripts(verb, lines, name = NAME) {
  assert.ok(lines.length > 0);
  for (const [at, line] of lines.entries()) {
    const last = at === lines.length - 1;
    assert.deepEqual(Object.keys(line), last ? ["files", "event", "ok", "code", "words"] : ["files", "event", "done", "total", "words"], JSON.stringify(line));
    assert.equal(line.files, 1);
    assert.equal(line.event, last ? "done" : "progress");
    assert.ok(PATTERNS.some((re) => re.test(line.words)), `not in files: ${line.words}`);
    if (last) {
      assert.ok(CODES[verb].includes(line.code), `${verb} has no code ${line.code}`);
      assert.equal(line.ok, WELL.includes(line.code), line.code);
      assert.equal(line.words, wordsOf(verb, line.code, name));
    } else {
      assert.notEqual(verb, "online", "online says no step");
      assert.ok(Number.isInteger(line.done) && Number.isInteger(line.total) && line.done >= 0 && line.done <= line.total && line.total > 0);
      // How far it has got is said as the scripts say it (add.js partWords), by the one rule for a size (size-words.test.js).
      const part = partWords(line.done, line.total);
      assert.equal(line.words, verb === "down" ? FILES_WORDS.down.bringing(part) : FILES_WORDS.copy.copying(name, part));
    }
  }
}

describe("the stand-ins for cloud.js and copyout.js", () => {
  it("import only node's own modules", () => {
    for (const script of new Set(Object.values(SCRIPTS))) {
      const source = readFileSync(script, "utf8");
      const named = [...source.matchAll(/\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
      assert.ok(named.length > 0);
      for (const name of named) assert.ok(name.startsWith("node:"), `${script} imports ${name}`);
    }
  });

  it("answer each verb in each scenario with the real script's lines, progress only in done and progress", async () => {
    const seen = new Set();
    for (const verb of VERBS) {
      for (const scenario of ["done", "failed"]) {
        const r = await ran(verb, scenario);
        assert.equal(r.status, 0, `${verb} ${scenario}: ${r.stderr}`);
        assert.equal(r.stderr, "");
        heldToTheScripts(verb, r.lines);
        assert.equal(r.lines.at(-1).ok, scenario === "done", `${verb} ${scenario}`);
        assert.equal(r.lines.length > 1, scenario === "done" && verb !== "online", `${verb} ${scenario}`);
        seen.add(r.lines.at(-1).code);
      }
    }
    assert.ok(seen.has("done") && seen.has("room") && seen.has("not-done"));
  });

  it("move a download or a copy until stdin ends, a cancel line comes or SIGTERM, and then say it stopped", async () => {
    for (const verb of ["down", "copy"]) {
      for (const stop of ["close", "cancel", "SIGTERM"]) {
        const r = await ran(verb, "progress", { stop });
        assert.equal(r.status, 0, r.stderr);
        assert.ok(r.took !== null && r.took < 2000, `${verb} ${stop}: it took ${r.took} ms to end`);
        heldToTheScripts(verb, r.lines);
        assert.equal(r.lines.at(-1).code, "stopped");
        const steps = r.lines.slice(0, -1);
        for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i].done > steps[i - 1].done && steps[i].done < steps[i].total);
      }
    }
  });

  it("answer Keep in the cloud only, which hears no Stop, a little later in progress", async () => {
    const temp = tempWith("progress");
    const began = Date.now();
    const r = runOf(temp, "online", `${JSON.stringify({ id: ID })}\n{"cancel":true}\n`);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(Date.now() - began >= 1500, "it answered at once");
    heldToTheScripts("online", r.lines);
    assert.equal(r.lines.at(-1).code, "done");
  });

  it("say stopped when stdin ends before any request, say nothing for another verb or a line that is no request, and take done for no scenario", () => {
    for (const verb of VERBS) {
      const early = runOf(tempWith("done"), verb, "");
      assert.deepEqual([early.status, early.lines], [0, [{ files: 1, event: "done", ok: false, code: "stopped", words: FILES_WORDS.copy.stopped }]], verb);
      const other = runOf(tempWith("done"), verb, `{"id":"${ID}"}\n`, ["sweep"]);
      assert.deepEqual([other.status, other.stdout, other.stderr], [2, "", ""], verb);
      const garbled = runOf(tempWith("done"), verb, "not a request\n");
      assert.deepEqual([garbled.status, garbled.stdout, garbled.stderr], [1, "", ""], verb);
      const unasked = runOf(tempWith(), verb, `${JSON.stringify(requestFor(verb, "/tmp"))}\n`);
      assert.equal(unasked.lines.at(-1).code, "done", verb);
    }
  });

  it("name each video of the stand-in library that offers a job as that library does", async () => {
    const temp = tempWith("failed");
    mkdirSync(join(temp, "brimm-fake-engine", "library"), { recursive: true });
    writeFileSync(join(temp, "brimm-fake-engine", "library", "scenario"), "layout-a\n");
    const library = spawnSync(process.execPath, [LIBRARY, "library"], { env: { ...process.env, TMPDIR: temp }, encoding: "utf8" });
    assert.equal(library.status, 0, library.stderr);
    const videos = JSON.parse(library.stdout.trim().split("\n").at(-1)).videos;
    const offered = videos.filter((v) => v.files.some((f) => f.actions.some((a) => a.do === "files")));
    assert.ok(offered.length >= 4);
    for (const video of offered) {
      const r = await ran("down", "failed", { id: video.id });
      assert.equal(r.lines.at(-1).words, FILES_WORDS.down.room(video.name), video.id);
    }
    // One it does not know is "this video".
    assert.equal((await ran("down", "failed", { id: "v1" })).lines.at(-1).words, FILES_WORDS.down.room("this video"));
  });

  it("write only ran.jsonl, beside the scenario's folder, with each run's argv and the video's id and no path", () => {
    for (const verb of VERBS) {
      const temp = tempWith();
      assert.equal(runOf(temp, verb, `${JSON.stringify(requestFor(verb, temp))}\n`).status, 0);
      assert.deepEqual(readdirSync(temp, { recursive: true }).sort(), ["brimm-fake-engine", "brimm-fake-engine/library-ran", "brimm-fake-engine/library-ran/ran.jsonl"]);
      const logged = readFileSync(join(temp, "brimm-fake-engine", "library-ran", "ran.jsonl"), "utf8");
      assert.deepEqual(JSON.parse(logged), { argv: [verb], request: verb === "copy" ? { id: ID, what: "original" } : { id: ID } });
      assert.equal(logged.includes(SENTINEL), false);
      assert.equal(logged.includes("/"), false);
    }
  });

  it("print lines the window reads", { skip: noChecker }, async () => {
    for (const verb of VERBS) {
      const r = await ran(verb, "done");
      const read = check("files-line", [], { input: r.stdout });
      assert.equal(read.status, 0, read.stderr);
      assert.deepEqual(read.json.map((line) => line?.words), r.lines.map((line) => line.words), verb);
    }
  });
});

describe("the stand-in for trash.js", () => {
  const SESSION = "s20261118-1000-k5";
  const VIDEO = "v20261120-0900-a9";
  /** Runs the stand-in's `verb` with `request`: its status, stdout's one line read, and the temp folder. */
  const trash = (scenario, verb, request) => {
    const temp = tempWith(scenario);
    const r = spawnSync(process.execPath, [TRASH, verb], { env: { ...process.env, TMPDIR: temp }, input: `${JSON.stringify(request)}\n`, encoding: "utf8", timeout: 20000 });
    return { status: r.status, stderr: r.stderr, line: JSON.parse(r.stdout.trim().split("\n").at(-1)), lines: r.stdout.trim().split("\n").length, temp };
  };
  const listed = (words) => [...APPROVAL.files.map((one) => new RegExp(`^${one.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("<name>", ".+").replace("<size>", "[\\d.]+ (B|KB|MB|GB|TB)").replace("<n>", "\\d+")}$`))].some((re) => re.test(words));

  it("imports only node's own modules", () => {
    const named = [...readFileSync(TRASH, "utf8").matchAll(/\bfrom\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2]);
    assert.ok(named.length > 0 && named.every((name) => name.startsWith("node:")), named.join());
  });

  it("answers look with trash.js's words for all four kinds of file, or for a session by its label alone, and take with its done line", () => {
    for (const [scenario, id, name, items] of [["trash", VIDEO, "Autumn promo", 4], ["trash-session", SESSION, "Session, 2026-11-18", 2]]) {
      const r = trash(scenario, "look", { id });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.lines, 1);
      const look = r.line;
      assert.deepEqual(Object.keys(look), ["files", "title", "list", "stays", "warning", "button", "keys"]);
      assert.equal(look.files, 1);
      assert.equal(look.title, FILES_WORDS.trash.title(name));
      assert.equal(look.button, FILES_WORDS.trash.button);
      assert.equal(look.list[0], FILES_WORDS.trash.these);
      assert.equal(look.list.length, items + 1);
      for (const line of [...look.list, look.warning]) assert.ok(listed(line), `not in files: ${line}`);
      for (const sentence of look.stays.split(/(?<=\.) /)) assert.ok(listed(sentence), `not in files: ${sentence}`);
      assert.ok(look.keys.length > 0 && look.keys.every((key) => /^[0-9a-f]+$/.test(key)));
      const took = trash(scenario, "take", { id, keys: look.keys });
      assert.deepEqual(Object.keys(took.line), ["files", "event", "ok", "code", "words"]);
      assert.deepEqual([took.status, took.line.ok, took.line.code], [0, true, "done"]);
      assert.ok(took.line.words.startsWith(`${name}: `) && listed(took.line.words), took.line.words);
      const logged = readFileSync(join(took.temp, "brimm-fake-engine", "library-ran", "ran.jsonl"), "utf8");
      assert.deepEqual(JSON.parse(logged), { argv: ["take"], request: { id, keys: look.keys } });
      assert.equal(logged.includes("/"), false);
    }
  });

  it("takes trash for no scenario, and ends 2 for another verb and 1 for a line that is no request", () => {
    assert.equal(trash(undefined, "look", { id: VIDEO }).line.list.length, 5);
    assert.equal(trash("done", "look", { id: VIDEO }).line.list.length, 5);
    for (const [argv, input, status] of [[["sweep"], "", 2], [["look"], "not a request\n", 1], [["take"], `{"id":"${VIDEO}"}\n`, 1]]) {
      const r = spawnSync(process.execPath, [TRASH, ...argv], { env: { ...process.env, TMPDIR: tempWith("trash") }, input, encoding: "utf8", timeout: 20000 });
      assert.deepEqual([r.status, r.stdout, r.stderr], [status, "", ""], argv.join(" "));
    }
  });

  it("answers a look the window reads", { skip: noChecker }, () => {
    const r = trash("trash", "look", { id: VIDEO });
    const read = check("trash-look", [], { input: `${JSON.stringify(r.line)}\n` });
    assert.equal(read.status, 0, read.stderr);
    assert.equal(read.json.sheet.title, r.line.title);
    assert.deepEqual(read.json.sheet.keys, r.line.keys);
  });
});

describe("the stand-in for dropdelete.js", () => {
  const SESSION = "s20261118-1000-k5";
  const VIDEO = "v20261120-0900-a9";
  /** Runs the stand-in's `verb` with `request`, outside Claude: its status, stdout's one line read, and the temp folder. */
  const gone = (scenario, verb, request) => {
    const temp = tempWith(scenario);
    const env = { ...process.env, TMPDIR: temp };
    delete env.CLAUDECODE;
    const r = spawnSync(process.execPath, [DELETE, verb], { env, input: `${JSON.stringify(request)}\n`, encoding: "utf8", timeout: 20000 });
    return { status: r.status, stderr: r.stderr, line: JSON.parse(r.stdout.trim().split("\n").at(-1)), lines: r.stdout.trim().split("\n").length, temp };
  };
  const listed = (words) => APPROVAL.files.some((one) => new RegExp(`^${one.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("<name>", ".+").replace("<size>", "[\\d.]+ (B|KB|MB|GB|TB)")}$`).test(words));

  /** Whether `text` is whole lines of the list, one after another, as dropdelete.js joins them. */
  const madeOf = (text) => APPROVAL.files.some((one) => text === one || (text.startsWith(`${one} `) && madeOf(text.slice(one.length + 1))));

  it("imports only node's own modules", () => {
    const named = [...readFileSync(DELETE, "utf8").matchAll(/\bfrom\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2]);
    assert.ok(named.length > 0 && named.every((name) => name.startsWith("node:")), named.join());
  });

  it("answers look with dropdelete.js's words for each scenario, and take with its done line, logging no path", () => {
    for (const [scenario, id, name] of [["delete-copy", VIDEO, "Autumn promo"], ["delete-none", VIDEO, "Autumn promo"], ["delete-session", SESSION, "Session, 2026-11-18"]]) {
      const r = gone(scenario, "look", { id });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.lines, 1);
      const look = r.line;
      assert.deepEqual(Object.keys(look), ["files", "title", "list", "stays", "warning", "button", "keys"]);
      assert.equal(look.title, FILES_WORDS.dropdelete.title(name));
      assert.equal(look.button, FILES_WORDS.dropdelete.button);
      assert.equal(look.list.length, 1, scenario);
      for (const line of look.list) assert.ok(listed(line), `not in files: ${line}`);
      for (const line of [look.stays, look.warning]) assert.ok(madeOf(line), `not made of files' lines: ${line}`);
      assert.ok(look.keys.length > 0 && look.keys.every((key) => /^[0-9a-f]+$/.test(key)));
      const took = gone(scenario, "take", { id, keys: look.keys });
      assert.deepEqual(Object.keys(took.line), ["files", "event", "ok", "code", "words"]);
      assert.deepEqual([took.status, took.line.ok, took.line.code, took.line.words], [0, true, "deleted", FILES_WORDS.dropdelete.deleted(name)]);
      const logged = readFileSync(join(took.temp, "brimm-fake-engine", "library-ran", "ran.jsonl"), "utf8");
      assert.deepEqual(JSON.parse(logged), { argv: ["take"], request: { id, keys: look.keys } });
      assert.equal(logged.includes("/"), false);
    }
    // The to-post line comes only where no copy is left, and is never said beside an older copy in the history.
    assert.ok(gone("delete-none", "look", { id: VIDEO }).line.warning.startsWith(FILES_WORDS.dropdelete["to-post"]));
    assert.ok(!gone("delete-copy", "look", { id: VIDEO }).line.warning.includes(FILES_WORDS.dropdelete["to-post"]));
  });

  it("takes delete-copy for no scenario, ends 2 under Claude or for another verb, and 1 for a line that is no request", () => {
    assert.equal(gone(undefined, "look", { id: VIDEO }).line.stays, FILES_WORDS.dropdelete.here);
    assert.equal(gone("trash", "look", { id: VIDEO }).line.stays, FILES_WORDS.dropdelete.here);
    const env = { ...process.env, TMPDIR: tempWith("delete-copy") };
    delete env.CLAUDECODE;
    for (const [argv, input, status, over] of [[["sweep"], "", 2], [["look"], `{"id":"${VIDEO}"}\n`, 2, { CLAUDECODE: "1" }], [["look"], "not a request\n", 1], [["take"], `{"id":"${VIDEO}"}\n`, 1]]) {
      const r = spawnSync(process.execPath, [DELETE, ...argv], { env: { ...env, ...over }, input, encoding: "utf8", timeout: 20000 });
      assert.deepEqual([r.status, r.stdout, r.stderr], [status, "", ""], argv.join(" "));
    }
  });

  it("answers a look the window reads", { skip: noChecker }, () => {
    const r = gone("delete-none", "look", { id: VIDEO });
    const read = check("trash-look", [], { input: `${JSON.stringify(r.line)}\n` });
    assert.equal(read.status, 0, read.stderr);
    assert.equal(read.json.sheet.title, r.line.title);
    assert.deepEqual(read.json.sheet.keys, r.line.keys);
  });
});

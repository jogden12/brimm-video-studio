// The stand-in add.js, tool/studio-app/dev/fake-add.mjs, which a --fake-engine build puts in place of add.js so that the library window's
// sheet and rows can be looked at with made-up drops (library window design, 5.9; plan L2, Task 11). Each run is started with the test's
// own node and a temp folder as TMPDIR, so it reads its scenario from that folder and writes nothing outside it.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { partWords } from "../add.js";
import { sizeText } from "../kinds.js";
import { lengthWords } from "../library.js";

const ADD = fileURLToPath(new URL("../studio-app/dev/fake-add.mjs", import.meta.url));
const LIBRARY = fileURLToPath(new URL("../studio-app/dev/fake-library.mjs", import.meta.url));
const WORDS = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));

const SCENARIOS = ["mixed", "refused", "progress", "failed"];
/** How many videos each scenario's drop holds: the picture hook drops as many made-up paths. */
const COUNT = { mixed: 3, refused: 3, progress: 2, failed: 1 };
const SENTINEL = "ZZCLIENTZZ";
const PLACES = ["downloads", "desktop", "dropbox", "drive", "other"];
/** Task 5's keys, in its order. */
const LOOK_KEYS = ["add", "videos", "items", "lines", "copy"];
const ITEM_KEYS = ["key", "name", "bytes", "seconds"];
const LINE_KEYS = ["place", "words", "detail", "note", "how", "fixed", "move", "items", "duplicate", "refused"];
/** Task 6's events and their keys. */
const EVENT_KEYS = {
  progress: ["event", "index", "done", "total", "words"],
  added: ["event", "index", "key", "words"],
  failed: ["event", "index", "code", "words"],
  stopped: ["event", "index", "words"],
  done: ["event", "added", "failed", "stopped"]
};
const FAILED_CODES = ["room", "changed", "dropbox", "drop", "read", "refused"];

/** The folders this file has made, each removed when the file ends. */
const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/** A new temp folder, as the stand-in's TMPDIR, holding `scenario` as add's scenario when one is given. */
function tempWith(scenario) {
  const dir = mkdtempSync(join(tmpdir(), "brimm-fake-add-test-"));
  folders.push(dir);
  if (scenario !== undefined) {
    mkdirSync(join(dir, "brimm-fake-engine", "add"), { recursive: true });
    writeFileSync(join(dir, "brimm-fake-engine", "add", "scenario"), `${scenario}\n`);
  }
  return dir;
}

/** `n` made-up paths, each with the sentinel in its file's and its folder's names, as the picture hook drops them. */
const pathsOf = (temp, n) => Array.from({ length: n }, (_, i) => join(temp, "brimm-fake-engine", "add", `${SENTINEL} files`, `${SENTINEL} talk ${i + 1}.mov`));

/** Runs the stand-in with `argv`, TMPDIR `temp` and `input` on stdin, which then ends: its status, stdout's lines and stderr. */
function runOf(temp, argv, input = "") {
  const ran = spawnSync(process.execPath, [ADD, ...argv], { env: { ...process.env, TMPDIR: temp }, input, encoding: "utf8", timeout: 20000 });
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr, lines: ran.stdout.split("\n").filter(Boolean) };
}

/** The scenario's look at its own count of made-up paths: the parsed line, its text and the paths. */
function lookIn(scenario, temp = tempWith(scenario)) {
  const paths = pathsOf(temp, COUNT[scenario] ?? COUNT.mixed);
  const ran = runOf(temp, ["look"], `${JSON.stringify({ paths })}\n`);
  assert.equal(ran.status, 0, `${scenario}: ${ran.stderr}`);
  assert.equal(ran.stderr, "", ran.stderr);
  assert.equal(ran.lines.length, 1, `${scenario} printed ${ran.lines.length} lines`);
  assert.ok(ran.stdout.endsWith("\n"));
  return { look: JSON.parse(ran.lines[0]), text: ran.lines[0], paths, temp };
}

/** The request the window sends for `look`: every counted item (not refused, not a duplicate), with its line's `how`, as Task 6 has it. */
function requestOf(look, paths, { all = false } = {}) {
  const files = look.lines
    .filter((line) => all || (!line.refused && !line.duplicate))
    .flatMap((line) => line.items.map((index) => ({ index, path: paths[index], key: look.items[index].key, bytes: look.items[index].bytes, how: line.how, anyway: false })));
  return { files };
}

/** The scenario's add of `request`, with stdin ending after it: the events, parsed. */
function addIn(scenario, temp, request) {
  const ran = runOf(temp, ["add"], `${JSON.stringify(request)}\n`);
  assert.equal(ran.status, 0, `${scenario}: ${ran.stderr}`);
  assert.equal(ran.stderr, "", ran.stderr);
  return ran.lines.map((line) => JSON.parse(line));
}

/** Every file and folder under `dir`, as paths relative to it. */
function listing(dir, at = "") {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at ? `${at}/${entry.name}` : entry.name;
    return entry.isDirectory() ? [path, ...listing(dir, path)] : [path];
  });
}

/** An `add` line of the approval list as a pattern, its markers standing for what they mark. */
function patternOf(words) {
  const MARKERS = { "<n>": "\\d+", "<name>": ".+", "<part>": "[\\d.]+ of [\\d.]+ (B|KB|MB|GB|TB)" };
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${Object.entries(MARKERS).reduce((text, [marker, re]) => text.split(marker).join(re), escaped)}$`);
}
const ADD_PATTERNS = WORDS.add.map(patternOf);
const isAddWords = (words) => ADD_PATTERNS.some((re) => re.test(words));

/** A line's detail, as Task 5 makes it from its items: count, length and size, or count, size and "length when it's here". */
function detailOf(items) {
  const count = items.length === 1 ? "1 video" : `${items.length} videos`;
  const bytes = items.reduce((sum, item) => sum + item.bytes, 0);
  if (items.every((item) => typeof item.seconds === "number")) return `${count} · ${lengthWords(items.reduce((sum, item) => sum + item.seconds, 0))} · ${sizeText(bytes)}`;
  return `${count} · ${sizeText(bytes)} · length when it's here`;
}

describe("the stand-in add.js", () => {
  it("imports only node's own modules", () => {
    const source = readFileSync(ADD, "utf8");
    const named = [...source.matchAll(/\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
    assert.ok(named.length > 0);
    for (const name of named) assert.ok(name.startsWith("node:"), `fake-add.mjs imports ${name}`);
  });

  it("answers each scenario's look with one line in Task 5's shape", () => {
    for (const scenario of SCENARIOS) {
      const { look, text, paths } = lookIn(scenario);
      assert.deepEqual(Object.keys(look), LOOK_KEYS, scenario);
      assert.equal(look.add, 1);
      assert.equal(look.copy, "Copy: the original stays where it is.");
      assert.equal(look.items.length, paths.length, scenario);
      for (const item of look.items) {
        if (item === null) continue;
        assert.deepEqual(Object.keys(item), ITEM_KEYS, scenario);
        assert.match(item.key, /^[0-9a-f]{12}$/);
        assert.ok(Number.isInteger(item.bytes) && item.bytes > 0, scenario);
        assert.ok(item.seconds === null || (typeof item.seconds === "number" && item.seconds > 0), scenario);
        // kinds.js unlabelled: what it is and its size, never its file.
        assert.match(item.name, /^a (video|Zoom download) of /);
        assert.ok(item.name.endsWith(` of ${sizeText(item.bytes)}`), item.name);
      }
      // The title counts the videos that can be added, a duplicate among them, and none turned away (add.js look; Jason, 18 Dec 2026).
      assert.equal(look.videos, look.lines.filter((line) => !line.refused).flatMap((line) => line.items).length, scenario);
      const placed = [];
      for (const line of look.lines) {
        assert.deepEqual(Object.keys(line), LINE_KEYS, scenario);
        assert.ok(PLACES.includes(line.place), line.place);
        assert.ok(["move", "copy"].includes(line.how), line.how);
        for (const key of ["fixed", "refused"]) assert.equal(typeof line[key], "boolean");
        for (const key of ["words", "detail", "note", "move"]) assert.equal(typeof line[key], "string");
        assert.ok(line.items.length > 0, scenario);
        // Only a line turned away may name a null item, as real look does for a folder or a path it cannot read.
        for (const index of line.items) assert.ok(line.refused || look.items[index], `${scenario}: line names item ${index}`);
        placed.push(...line.items);
        const items = line.items.map((index) => look.items[index]);
        if (line.refused) {
          // F6: a refused line carries every key, with no controls.
          assert.deepEqual([line.detail, line.how, line.fixed, line.move, line.duplicate, line.items.length], ["", "copy", true, "", null, 1], scenario);
          assert.notEqual(line.note, "");
        } else if (line.duplicate) {
          assert.deepEqual(Object.keys(line.duplicate), ["name", "show"]);
          assert.equal(line.detail, "1 video");
          assert.equal(line.note, `Already in your library as “${line.duplicate.name}”`);
        } else {
          assert.equal(line.detail, detailOf(items), scenario);
        }
        if (line.fixed) assert.equal(line.move, "", scenario);
        else assert.notEqual(line.move, "", scenario);
        if (line.place === "dropbox") assert.equal(line.fixed, true);
      }
      // Each item is on exactly one line.
      assert.deepEqual(placed.sort(), look.items.flatMap((item, i) => (item ? [i] : [])).sort(), scenario);
      // Nothing the look says names a file or a folder.
      assert.equal(text.includes(SENTINEL), false, scenario);
      assert.equal(text.includes("/"), false, scenario);
    }
  });

  it("gives the sketch's three lines in mixed, and three turned away in refused", () => {
    const mixed = lookIn("mixed").look;
    assert.equal(mixed.videos, 3);
    assert.deepEqual(
      mixed.lines.map((l) => [l.words, l.detail, l.note, l.how, l.fixed, l.duplicate]),
      [
        ["From Downloads", "1 video · 0:48 · 310 MB", "", "move", false, null],
        ["From Dropbox", "1 video · 4.2 GB · length when it's here", "Files in Dropbox are always copied.", "copy", true, null],
        // Spring offer is layout A's video in the stand-in library, so the window offers Show it.
        ["From Dropbox", "1 video", "Already in your library as “Spring offer”", "copy", true, { name: "Spring offer", show: "v20261210-0900-b2" }]
      ]
    );
    assert.equal(mixed.lines[0].move, "Move: Studio takes it out of Downloads once its own copy is whole.");
    const refused = lookIn("refused").look;
    // Every video is turned away, so none can be added: the title's count is 0, as add.js look's (Jason, 18 Dec 2026).
    assert.equal(refused.videos, 0);
    assert.ok(refused.lines.every((l) => l.refused));
    assert.deepEqual(refused.lines.map((l) => l.note), [
      "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer.",
      "Only videos can be added.",
      "This one is already in Studio's folders."
    ]);
  });

  it("answers add in Task 6's shapes: mixed adds, refused refuses, failed has no room", () => {
    const shaped = (events) => {
      for (const event of events) {
        assert.deepEqual(Object.keys(event), EVENT_KEYS[event.event], JSON.stringify(event));
        if (event.event === "failed") assert.ok(FAILED_CODES.includes(event.code), event.code);
        // How far a file has got is said as add.js says it (partWords), by the one rule for a size (size-words.test.js).
        if (event.event === "progress") assert.ok(event.words.endsWith(` · ${partWords(event.done, event.total)}`), event.words);
      }
      assert.equal(events.filter((e) => e.event === "done").length, 1);
      assert.equal(events.at(-1).event, "done");
      return events.at(-1);
    };
    {
      const { look, paths, temp } = lookIn("mixed");
      const request = requestOf(look, paths);
      const events = addIn("mixed", temp, request);
      assert.deepEqual(shaped(events), { event: "done", added: 2, failed: 0, stopped: false });
      for (const file of request.files) {
        const own = events.filter((e) => e.index === file.index);
        assert.deepEqual(own[0], { event: "progress", index: file.index, done: 0, total: file.bytes, words: own[0].words });
        const added = own.find((e) => e.event === "added");
        assert.match(added.key, /^[0-9a-f]{12}$/);
        assert.equal(added.words, "Added");
      }
      // A Move from Downloads is one rename, which keeps the inode and so the key; the online-only Dropbox file is brought down first.
      assert.equal(events.find((e) => e.event === "added" && e.index === 0).key, look.items[0].key);
      assert.match(events.find((e) => e.event === "progress" && e.index === 1).words, /^Bringing it from Dropbox · /);
    }
    {
      const { look, paths, temp } = lookIn("refused");
      const events = addIn("refused", temp, requestOf(look, paths, { all: true }));
      assert.deepEqual(shaped(events), { event: "done", added: 0, failed: 3, stopped: false });
      assert.deepEqual(events.filter((e) => e.event === "failed").map((e) => [e.code, e.words]), look.lines.map((l) => ["refused", l.note]));
    }
    {
      const { look, paths, temp } = lookIn("failed");
      const events = addIn("failed", temp, requestOf(look, paths));
      assert.deepEqual(shaped(events), { event: "done", added: 0, failed: 1, stopped: false });
      assert.deepEqual(events.find((e) => e.event === "failed"), { event: "failed", index: 0, code: "room", words: "Couldn't add it: there isn't room on this Mac." });
    }
  });

  it("says there is no room only for a video larger than the room the stand-in library's foot shows, so the rows picture agrees", () => {
    // The pictures use the stand-in library's layout A, whose foot says how much room this Mac has.
    const temp = tempWith("failed");
    mkdirSync(join(temp, "brimm-fake-engine", "library"), { recursive: true });
    writeFileSync(join(temp, "brimm-fake-engine", "library", "scenario"), "layout-a\n");
    const library = spawnSync(process.execPath, [LIBRARY, "library"], { env: { ...process.env, TMPDIR: temp }, encoding: "utf8" });
    assert.equal(library.status, 0, library.stderr);
    const free = JSON.parse(library.stdout.trim().split("\n").at(-1)).disk.free;
    const { look } = lookIn("failed", temp);
    assert.ok(look.items[0].bytes > free, `${sizeText(look.items[0].bytes)} fits in the ${sizeText(free)} the foot shows`);
  });

  it("says only the approval list's add lines", () => {
    const said = [];
    for (const scenario of SCENARIOS) {
      const { look, paths, temp } = lookIn(scenario);
      said.push(look.copy);
      for (const line of look.lines) {
        said.push(line.words, line.note, line.move);
        // A detail's count and "length when it's here" are add's; its length and size are the library's and kinds.js's.
        const [count, ...rest] = line.detail ? line.detail.split(" · ") : [];
        if (count) said.push(count);
        if (rest.includes("length when it's here")) said.push("length when it's here");
      }
      for (const event of addIn(scenario, temp, requestOf(look, paths, { all: true }))) if (event.words !== undefined) said.push(event.words);
    }
    for (const words of said.filter(Boolean)) assert.ok(isAddWords(words), `not in add: ${words}`);
    assert.ok(said.includes("Stopped."), "progress ends with Stopped.");
  });

  it("gives progress every 200 ms while stdin is open, and ends with stopped and done within 1 s of its end, a cancel or SIGTERM", async () => {
    for (const end of ["close", "cancel", "SIGTERM"]) {
      const { look, paths, temp } = lookIn("progress");
      const request = requestOf(look, paths);
      assert.equal(request.files.length, 2);
      const child = spawn(process.execPath, [ADD, "add"], { env: { ...process.env, TMPDIR: temp }, stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stderr.on("data", (d) => (stderr += d));
      const ended = new Promise((resolve) => child.on("close", (code) => resolve(code)));
      const lines = () => stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line));
      let stoppedAt = 0;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no progress: ${stdout}`)), 5000);
        child.stdout.on("data", (d) => {
          stdout += d;
          if (!stoppedAt && lines().filter((e) => e.event === "progress").length >= 3) {
            clearTimeout(timer);
            stoppedAt = Date.now();
            if (end === "cancel") child.stdin.write(`${JSON.stringify({ cancel: true })}\n`);
            else if (end === "SIGTERM") child.kill("SIGTERM");
            else child.stdin.end();
            resolve();
          }
        });
        child.stdin.write(`${JSON.stringify(request)}\n`);
      });
      const code = await ended;
      const took = Date.now() - stoppedAt;
      assert.equal(code, 0, stderr);
      assert.equal(stderr, "");
      assert.ok(took < 1000, `${end}: it took ${took} ms to end`);
      const events = lines();
      const first = request.files[0];
      // Only the file under way has events: a file not begun gets none.
      assert.ok(events.every((e) => e.event === "done" || e.index === first.index), JSON.stringify(events));
      assert.deepEqual(events[0], { event: "progress", index: first.index, done: 0, total: first.bytes, words: events[0].words });
      const progress = events.filter((e) => e.event === "progress");
      for (let i = 1; i < progress.length; i += 1) assert.ok(progress[i].done > progress[i - 1].done && progress[i].done < first.bytes);
      for (const e of progress) assert.match(e.words, /^Adding · [\d.]+ of 4\.2 GB$/);
      for (const e of progress) assert.equal(e.words, `Adding · ${partWords(e.done, e.total)}`);
      assert.deepEqual(events.slice(-2), [
        { event: "stopped", index: first.index, words: "Stopped." },
        { event: "done", added: 0, failed: 0, stopped: true }
      ]);
    }
  });

  it("ends with done stopped when stdin ends before any request", () => {
    const ran = runOf(tempWith("progress"), ["add"]);
    assert.equal(ran.status, 0);
    assert.deepEqual(ran.lines, ['{"event":"done","added":0,"failed":0,"stopped":true}']);
  });

  it("writes only ran.jsonl, beside the scenario's folder, with each run's argv and its request's shape, never a path", () => {
    const fresh = tempWith();
    const paths = pathsOf(fresh, 3);
    assert.equal(runOf(fresh, ["look"], `${JSON.stringify({ paths })}\n`).status, 0);
    assert.deepEqual(listing(fresh).sort(), ["brimm-fake-engine", "brimm-fake-engine/library-ran", "brimm-fake-engine/library-ran/ran.jsonl"]);
    for (const scenario of SCENARIOS) {
      const temp = tempWith(scenario);
      const before = listing(temp);
      const { look, paths: dropped } = lookIn(scenario, temp);
      const request = requestOf(look, dropped, { all: true });
      addIn(scenario, temp, request);
      assert.deepEqual(listing(temp).filter((path) => !before.includes(path)).sort(), ["brimm-fake-engine/library-ran", "brimm-fake-engine/library-ran/ran.jsonl"], scenario);
      const text = readFileSync(join(temp, "brimm-fake-engine", "library-ran", "ran.jsonl"), "utf8");
      const ran = text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
      // look's request is kept as its count of paths, and add's as its files without their paths: no file or folder name is written.
      assert.deepEqual(ran, [
        { argv: ["look"], request: { paths: dropped.length } },
        { argv: ["add"], request: { files: request.files.map(({ path, ...rest }) => rest) } }
      ]);
      assert.ok(!text.includes(SENTINEL), `${scenario}: ran.jsonl names ${SENTINEL}`);
      for (const path of dropped) assert.ok(!text.includes(path) && !text.includes(JSON.stringify(path).slice(1, -1)), `${scenario}: ran.jsonl holds a dropped path`);
    }
  });

  it("answers as the real add.js does where the two could differ", () => {
    const temp = tempWith("mixed");
    const internal = '{"add":1,"error":{"code":"internal","words":"Couldn\'t look at these videos. Ask Jason."}}';
    // A command that is not look or add, or more than one word: add.js says look's internal error and ends 2.
    for (const argv of [["nonsense"], ["look", "add"], []]) {
      const ran = runOf(temp, argv, "");
      assert.equal(ran.status, 2, JSON.stringify(argv));
      assert.deepEqual(ran.lines, [internal], JSON.stringify(argv));
    }
    // look takes only paths that are all strings.
    assert.deepEqual(runOf(temp, ["look"], `${JSON.stringify({ paths: ["a.mov", 7] })}\n`).lines, [internal]);
    // add takes a request only when every file is whole in shape (add.js filesOf); else it adds nothing and says done.
    const { look, paths } = lookIn("mixed", temp);
    const request = requestOf(look, paths);
    const { how, ...unshaped } = request.files[0];
    assert.deepEqual(addIn("mixed", temp, { files: [unshaped, ...request.files.slice(1)] }), [{ event: "done", added: 0, failed: 0, stopped: false }]);
    // A Dropbox file not whole here is brought down, and then copied: its last progress before added is the copy's, in Adding's words.
    const events = addIn("mixed", temp, request);
    const own = events.filter((e) => e.index === 1);
    assert.equal(own.at(-1).event, "added");
    assert.deepEqual(own.at(-2), { event: "progress", index: 1, done: look.items[1].bytes, total: look.items[1].bytes, words: "Adding · 4.2 of 4.2 GB" });
    assert.match(own[0].words, /^Bringing it from Dropbox · 0 of 4\.2 GB$/);
  });

  it("shows mixed with no scenario, or one it does not know", () => {
    const mixed = lookIn("mixed").text;
    assert.equal(lookIn("nonsense").text, mixed);
    const temp = tempWith();
    const ran = runOf(temp, ["look"], `${JSON.stringify({ paths: pathsOf(temp, 3) })}\n`);
    assert.equal(ran.lines[0], mixed);
  });
});

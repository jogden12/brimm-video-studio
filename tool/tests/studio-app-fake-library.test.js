// The stand-in library, tool/studio-app/dev/fake-library.mjs, and its settings, dev/fake-settings.mjs, which a --fake-engine build puts
// in place of edit.js and settings.js so that the library window can be looked at with made-up videos (library window design, section 6,
// "L1 (pictures)"; plan Task 18). Each run is started with the test's own node and a temp folder as TMPDIR, so it reads its scenario from
// that folder and writes nothing outside it.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { archiveAction, filesAction, freeAction, OTHER_PLACES, RUNNABLE, ROLES, STAGES, VIEWS, WORDS, buttonOf, mayRun, placeOf, playAction, revealAction, stageOf, tileOf, trailFor } from "../library.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

const LIBRARY = fileURLToPath(new URL("../studio-app/dev/fake-library.mjs", import.meta.url));
const SETTINGS = fileURLToPath(new URL("../studio-app/dev/fake-settings.mjs", import.meta.url));

const SCENARIOS = ["empty", "layout-a", "gated", "three-hundred", "dropbox-gone", "arriving", "error", "other-mac", "update-ready", "dev", "posters"];
/** The scenarios whose `library` line is Node's error line rather than a list. */
const ERRORS = ["dropbox-gone", "error"];
const LISTS = SCENARIOS.filter((s) => !ERRORS.includes(s));
const SENTINEL = "ZZCLIENTZZ";
const FETCH_FAILED = "Couldn't bring this from Dropbox yet";

/** The folders this file has made, each removed when the file ends. */
const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/** A new temp folder, as the stand-ins' TMPDIR, holding `scenario` as the library's scenario when one is given. */
function tempWith(scenario) {
  const dir = mkdtempSync(join(tmpdir(), "brimm-fake-library-test-"));
  folders.push(dir);
  if (scenario !== undefined) {
    mkdirSync(join(dir, "brimm-fake-engine", "library"), { recursive: true });
    writeFileSync(join(dir, "brimm-fake-engine", "library", "scenario"), `${scenario}\n`);
  }
  return dir;
}

/** Runs the stand-in at `script` with `argv` and TMPDIR `temp`: its exit status, its stdout and its stdout's lines. */
function runOf(script, temp, ...argv) {
  const ran = spawnSync(process.execPath, [script, ...argv], { env: { ...process.env, TMPDIR: temp }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr, lines: ran.stdout.split("\n").filter(Boolean) };
}

/** The one JSON line the stand-in library prints for `argv` in `temp`, which must be its whole stdout. */
function lineOf(temp, ...argv) {
  const ran = runOf(LIBRARY, temp, ...argv);
  assert.equal(ran.stderr, "", ran.stderr);
  assert.equal(ran.lines.length, 1, `${argv.join(" ")} printed ${ran.lines.length} lines`);
  assert.ok(ran.stdout.endsWith("\n"));
  return { status: ran.status, text: ran.lines[0], json: JSON.parse(ran.lines[0]) };
}

/** The scenario's `library` line, read. */
const libraryIn = (scenario) => lineOf(tempWith(scenario), "library").json;

/** The folder the stand-in library reads its scenario from in `temp`, which its line's `watch` names. */
const scenarioFolder = (temp) => join(temp, "brimm-fake-engine", "library");

/** What the stand-in library has recorded in `temp`: each argv it was run with, in order. It is kept beside the scenario's folder, not
    in it, so that the window's watch on that folder never sees a run. */
function ranIn(temp) {
  const text = readFileSync(join(temp, "brimm-fake-engine", "library-ran", "ran.jsonl"), "utf8");
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

/** Every file and folder under `dir`, as paths relative to it. */
function listing(dir, at = "") {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at ? `${at}/${entry.name}` : entry.name;
    return entry.isDirectory() ? [path, ...listing(dir, path)] : [path];
  });
}

/** Each form of RUNNABLE with its slots filled with sample words. */
const SAMPLE_RUNS = RUNNABLE.map((form) => form.map((w) => ({ "<id>": "v20261212-1530-c3", "<key>": "k1", "<n>": "2", "<role>": "recording" })[w] ?? w));

/** Every command a row's buttons run: its button, its actions, its files' and its projects'. */
const runsOf = (row) => [row.button, ...row.actions, ...row.files.flatMap((f) => f.actions), ...row.projects.map((p) => p.action)].filter((a) => a && a.do === "run").map((a) => a.run);

/** A row's trail kind, as library.js trailFor takes it. */
const trailKind = (row) => (row.session ? "session" : row.stage.view === "planned" ? "plan" : "video");

describe("the stand-in library", () => {
  it("imports only node's own modules, as does the stand-in settings", () => {
    for (const script of [LIBRARY, SETTINGS]) {
      const source = readFileSync(script, "utf8");
      const named = [...source.matchAll(/\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
      assert.ok(named.length > 0, script);
      for (const name of named) assert.ok(name.startsWith("node:"), `${script} imports ${name}`);
    }
  });

  it("answers library in every scenario with one line, and ends with 0", () => {
    for (const scenario of SCENARIOS) {
      const { status, json } = lineOf(tempWith(scenario), "library");
      assert.equal(status, 0, scenario);
      assert.equal(json.library, 1, scenario);
      if (ERRORS.includes(scenario)) assert.equal(typeof json.error.code, "string", scenario);
      else assert.ok(Array.isArray(json.videos) && Array.isArray(json.views), scenario);
    }
  });

  it("says Dropbox gone and an unforeseen error as Node's error lines", () => {
    assert.deepEqual(libraryIn("dropbox-gone"), { library: 1, error: { code: "dropbox", words: "Studio can't reach your Dropbox folder." } });
    // An error nobody foresaw says only its code (design 5.2, "Errors").
    assert.deepEqual(libraryIn("error"), { library: 1, error: { code: "internal" } });
  });

  it("speaks the library's own words in every list: views, stages, tiles, trails, buttons, roles and places", () => {
    for (const scenario of LISTS) {
      const line = libraryIn(scenario);
      // The videos views, in sidebar order, with their words and empty lines, then the Macs.
      assert.deepEqual(line.views.slice(0, VIEWS.length).map(({ id, words, empty }) => ({ id, words, empty })), VIEWS.map(({ id, words, empty }) => ({ id, words, empty })), scenario);
      for (const view of line.views.slice(VIEWS.length)) assert.match(view.id, /^mac:[a-z0-9-]+$/, scenario);
      // Each count is the rows in that view.
      for (const view of line.views) assert.equal(view.count, line.videos.filter((r) => r.views.includes(view.id)).length, `${scenario} ${view.id}`);
      for (const row of line.videos) {
        const at = `${scenario} ${row.key}`;
        const otherMac = row.here ? "" : row.mac;
        assert.deepEqual(row.stage, stageOf(row.stage.id, { otherMac, day: row.stage.id === "ops" ? "15 Dec" : undefined }), at);
        assert.ok(row.line.startsWith(row.stage.words), at);
        assert.deepEqual(row.tile, tileOf({ gated: row.gated, session: row.session, seconds: row.seconds }), at);
        assert.deepEqual(row.trail, trailFor(trailKind(row), STAGES[row.stage.id].at), at);
        assert.deepEqual(row.button, buttonOf(row.stage.id, { id: row.id, name: row.name, gated: row.gated, session: row.session, here: row.here, otherMac }), at);
        // A row is in its lifecycle view, Sessions when it is one, All, and its Mac's view; an archived one is in Archived alone.
        if (row.stage.id === "archived") assert.deepEqual(row.views, ["archived"], at);
        else {
          const lifecycle = row.stage.view ? [row.stage.view] : [];
          assert.deepEqual(row.views.slice(0, -2), [...lifecycle, ...(row.session ? ["sessions"] : [])], at);
          assert.equal(row.views.at(-2), "all", at);
          assert.match(row.views.at(-1), /^mac:/, at);
        }
        // Archive for every video kept here that is not archived.
        assert.equal(row.actions.some((action) => action.label === WORDS.archive), Boolean(row.id) && row.here && row.stage.id !== "archived", at);
        // Free up space, just before Archive, for a video with files of its own on this Mac that is not gated, archived or a plan.
        const freed = Boolean(row.id) && row.here && !row.gated && row.stage.id !== "archived" && row.stage.view !== "planned" && row.files.some((f) => f.place === "here");
        assert.equal(row.actions.some((action) => action.label === WORDS.free), freed, at);
        if (freed) assert.deepEqual(row.actions.filter((action) => action.do !== "files").slice(-2).map((action) => action.label), [WORDS.free, WORDS.archive], at);
        // Move to Trash…, for an archived or handed-off video with a file here the Trash could take (edit.js mayTrash), and after it Delete from Dropbox…,
        // last, for one kept here with its recording in Original files (mayDropDelete).
        const takes = (f) => f.place === "here" && (f.role === "recording" || f.role === "copy" || (f.role === "words" && row.stage.id === "archived"));
        const trashed = Boolean(row.id) && row.here && ["archived", "ops"].includes(row.stage.id) && row.files.some(takes);
        assert.equal(row.actions.some((action) => action.job === "trash"), trashed, at);
        const listed = row.files.some((f) => f.role === "original" && f.place !== "deleted");
        const deletable = Boolean(row.id) && row.here && row.stage.view !== "planned" && listed;
        assert.equal(row.actions.some((action) => action.job === "dropdelete"), deletable, at);
        if (deletable) assert.equal(row.actions.at(-1).label, WORDS.deleteFromDropbox, at);
        if (trashed) assert.equal(row.actions.filter((action) => action.job !== "dropdelete").at(-1).label, WORDS.moveToTrash, at);
        for (const run of runsOf(row)) assert.ok(mayRun(run), `${at}: ${JSON.stringify(run)}`);
        // Every run carries the sentence the window copies when its reply asks her something, as library.js builds it: Play and Show in
        // Finder Talk to Claude's, a project's Open its "Open … in HyperFrames".
        for (const action of row.actions) {
          const own = action.do === "files" ? filesAction(action.job, row.id, row.name) : action.label === WORDS.play ? playAction(row.id, row.name) : action.label === WORDS.archive ? archiveAction(row.id, row.name) : action.label === WORDS.free ? freeAction(row.id, row.name) : revealAction(row.id, action.run[2], row.name);
          assert.deepEqual(action, own, at);
        }
        for (const project of row.projects.filter((p) => p.action?.do === "run")) assert.equal(project.action.say, WORDS.openIn(row.name), at);
        for (const action of [row.button, ...row.actions, ...row.projects.map((p) => p.action)].filter((a) => a && a.do === "run")) {
          assert.equal(typeof action.say, "string", `${at}: ${action.label}`);
        }
        // A gated row has no Show in Finder, and no HyperFrames or Reel Kit section.
        if (row.gated) {
          assert.deepEqual(runsOf(row).filter((run) => run[0] === "reveal" || run[0] === "app"), [], at);
          assert.deepEqual([row.projects, row.reelKit], [[], []], at);
        }
        for (const file of row.files) {
          assert.equal(file.words, ROLES.find((r) => r.id === file.role).words, at);
          assert.equal(file.where, placeOf(file.place, { mac: row.mac }), at);
          // Download, Keep in the cloud only and Copy to…, as edit.js offers them (mayOfferFiles), each as library.js builds it: on a video of this Mac
          // that is not gated, and never of a file that is missing.
          const macCopy = row.files.some((f) => f.role === "recording" && f.place === "here");
          const jobs = !row.id || !row.here || row.gated || ["missing", "trash", "deleted"].includes(file.place) ? []
            : file.role === "original" ? [...(file.cloud ? ["download"] : macCopy ? [] : ["online"]), "copy-original"]
              : file.role === "recording" && !listed ? ["copy-original"]
                : file.role === "final" ? ["copy-final"] : [];
          assert.deepEqual(file.actions, jobs.map((job) => filesAction(job, row.id, row.name)), `${at} ${file.role}`);
        }
      }
    }
  });

  it("shows a recording she moved to the Trash on layout A's archived video, with no size and no button (plan L4b, Task 9)", () => {
    const put = libraryIn("layout-a").videos.find((video) => video.stage.id === "archived");
    const recording = put.files.find((file) => file.role === "recording");
    assert.deepEqual([recording.place, recording.where, recording.bytes, recording.actions], ["trash", "In the Trash", null, []]);
  });

  it("shows a recording she deleted from Dropbox on one of layout A's videos, and offers Delete from Dropbox… on a gated video too (plan L4c, Task 5)", () => {
    const gone = libraryIn("layout-a").videos.find((video) => video.files.some((file) => file.place === "deleted"));
    const original = gone.files.find((file) => file.role === "original");
    assert.deepEqual([original.place, original.where, original.bytes, original.actions], ["deleted", "Deleted", null, []]);
    assert.equal(gone.actions.some((action) => action.job === "dropdelete"), false);
    assert.ok(libraryIn("gated").videos.some((video) => video.gated && video.actions.some((action) => action.job === "dropdelete")));
  });

  it("gives the window's sample scenarios what they are for", () => {
    const empty = libraryIn("empty");
    assert.deepEqual(empty.videos, []);
    assert.equal(empty.drop.waiting, 0);
    assert.equal(empty.views.find((v) => v.id === "all").empty, "No videos yet. Drop one here, or choose Add videos.");
    const layout = libraryIn("layout-a");
    assert.ok(layout.videos.length >= 8, "layout A has a row of each kind");
    assert.equal(layout.dev, false);
    assert.equal(layout.update.ready, false);
    // Layout A has an Original row in each state, for the window's pictures: online only (Download), whole with this Mac's copy there (Copy to… alone),
    // and whole with it gone (Keep in the cloud only); and a Final row, and a row whose Recording row is the one to copy from.
    const offered = new Set(layout.videos.flatMap((r) => r.files).map((f) => `${f.role}: ${f.actions.map((a) => a.job).join(" ")}`));
    for (const state of ["original: download copy-original", "original: copy-original", "original: online copy-original", "final: copy-final"]) assert.ok(offered.has(state), `${state} in ${[...offered].join("; ")}`);
    // Every lifecycle view, Sessions and Archived has a row in layout A; the gated scenario has an archived session.
    assert.ok(libraryIn("gated").videos.some((r) => r.session && r.stage.id === "archived"));
    for (const view of VIEWS) assert.ok(layout.views.find((v) => v.id === view.id).count > 0, view.id);
    assert.equal(libraryIn("three-hundred").videos.length, 300);
    const arriving = libraryIn("arriving");
    const coming = arriving.videos.filter((r) => r.problem === "arriving");
    assert.ok(coming.length > 0);
    for (const row of coming) {
      assert.match(row.key, /^a-[0-9a-f]{12}$/);
      assert.equal(row.stage.id, "record-arriving");
    }
    const other = libraryIn("other-mac");
    assert.ok(other.videos.filter((r) => !r.here).length >= 3, "most of its videos are on another Mac");
    assert.ok(other.videos.every((r) => r.here || r.button === null));
    assert.equal(other.drop.waiting, 1);
    assert.equal(other.drop.words, "1 video is waiting in your drop folder.");
    assert.equal(libraryIn("update-ready").update.ready, true);
    const dev = libraryIn("dev");
    assert.equal(dev.dev, true);
    assert.equal(dev.studio.commit, "987decd0");
    assert.equal(dev.mac, "Mac Studio");
    assert.deepEqual(dev.views.find((v) => v.id === "mac:mac-studio").words, "This Mac");
  });

  it("names no client: ZZCLIENTZZ is only in what the window never shows of the gated scenario", () => {
    const { text, json } = lineOf(tempWith("gated"), "library");
    assert.ok(text.includes(SENTINEL), "the gated scenario carries the sentinel");
    for (const row of json.videos) {
      const shown = [row.name, row.line, row.next?.text, row.next?.after, ...row.trail.map((s) => s.words), row.button?.label, row.button?.say, ...row.files.map((f) => f.words)];
      for (const words of shown) assert.ok(!String(words ?? "").includes(SENTINEL), `${row.key}: ${words}`);
    }
    for (const scenario of SCENARIOS.filter((s) => s !== "gated")) assert.ok(!lineOf(tempWith(scenario), "library").text.includes(SENTINEL), scenario);
  });

  it("records which x --copy-only --json, and each other run, in ran.jsonl", () => {
    const temp = tempWith("layout-a");
    lineOf(temp, "library");
    const reply = lineOf(temp, "which", "x", "--copy-only", "--json");
    assert.deepEqual(reply, { status: 0, text: JSON.stringify(reply.json), json: { ok: true, code: 0, words: [], ask: null } });
    assert.deepEqual(ranIn(temp), [["library"], ["which", "x", "--copy-only", "--json"]]);
  });

  it("answers every command the window may run with a reply", () => {
    for (const scenario of SCENARIOS) {
      const temp = tempWith(scenario);
      for (const run of SAMPLE_RUNS) {
        const { status, json } = lineOf(temp, ...run);
        const failed = scenario === "arriving" && run[0] === "library" && run[1] === "fetch";
        assert.deepEqual(json, failed ? { ok: false, code: 1, words: [FETCH_FAILED], ask: null } : { ok: true, code: 0, words: [], ask: null }, `${scenario} ${run.join(" ")}`);
        assert.equal(status, json.code);
      }
      assert.deepEqual(ranIn(temp), SAMPLE_RUNS, scenario);
    }
  });

  it("lists layout A's other places, HyperFrames' projects and the transcript tool's folders, in the library's own words", () => {
    const temp = tempWith("layout-a");
    const { places } = lineOf(temp, "library").json;
    const listed = Object.fromEntries(["hyperframes", "transcripts", "tests"].map((place) => [place, lineOf(temp, "library", "places", place)]));
    for (const [place, { status, json }] of Object.entries(listed)) {
      assert.equal(status, 0, place);
      assert.deepEqual(Object.keys(json), ["library", "place", "items"], place);
      assert.deepEqual([json.library, json.place], [1, place]);
    }
    // A laptop has no saved test recordings: the place is not on it (5.7), so the line gives the other two, each with its count.
    assert.deepEqual(places, OTHER_PLACES.filter(({ id }) => id !== "tests").map(({ id, words }) => ({ id, words, count: listed[id].json.items.length })));
    assert.ok(places.every(({ count }) => count > 0));
    assert.deepEqual(listed.tests.json.items, []);
    // Each project by its own name, the day it last changed, and the window's Open in HyperFrames of its own key.
    for (const item of listed.hyperframes.json.items) {
      assert.deepEqual(Object.keys(item), ["key", "words", "when", "action"], item.words);
      assert.match(item.key, /^h-[0-9a-f]{12}$/);
      assert.match(item.when, /^\d{4}-\d{2}-\d{2}$/);
      assert.deepEqual(item.action, ["library", "places", "hyperframes", "open", item.key, "--json"]);
      assert.ok(mayRun(item.action), item.words);
    }
    // Each dated folder by its day and kind, as library.js says it, with its file count and no action.
    for (const item of listed.transcripts.json.items) {
      assert.deepEqual(Object.keys(item), ["key", "words", "count"], item.words);
      assert.match(item.key, /^t-[0-9a-f]{12}$/);
      const day = item.words.replace(/^.*, /, "");
      assert.ok([WORDS.zoomCall(day), WORDS.videoDay(day)].includes(item.words), item.words);
      assert.ok(Number.isInteger(item.count) && item.count > 0, item.words);
    }
  });

  it("lists no other place in any other scenario", () => {
    for (const scenario of LISTS.filter((s) => s !== "layout-a")) {
      const temp = tempWith(scenario);
      assert.deepEqual(lineOf(temp, "library").json.places, [], scenario);
      for (const place of ["hyperframes", "transcripts", "tests"]) {
        assert.deepEqual(lineOf(temp, "library", "places", place).json, { library: 1, place, items: [] }, `${scenario} ${place}`);
      }
    }
  });

  it("refuses a command the window may not run, and records it", () => {
    const temp = tempWith("layout-a");
    for (const run of [["free", "x"], ["which", "x", "--json"], ["guide", "drop", "zoom", "--json"], []]) {
      const { status, json } = lineOf(temp, ...run);
      assert.equal(status, 2, run.join(" "));
      assert.equal(json.ok, false);
      assert.equal(json.code, 2);
    }
    assert.deepEqual(ranIn(temp), [["free", "x"], ["which", "x", "--json"], ["guide", "drop", "zoom", "--json"], []]);
  });

  it("shows layout A with no scenario, or one it does not know", () => {
    // Each line watches its own temp folder, so the lines are compared without their watch.
    const unwatched = (line) => ({ ...line, watch: undefined });
    const layout = unwatched(libraryIn("layout-a"));
    assert.deepEqual(unwatched(lineOf(tempWith(), "library").json), layout);
    assert.deepEqual(unwatched(libraryIn("no-such-scenario")), layout);
    assert.deepEqual(unwatched(libraryIn("  dev  ")), unwatched(libraryIn("dev")));
  });

  it("watches the scenario's folder in every list, so a scenario written while the window is open shows at once", () => {
    for (const scenario of LISTS) {
      const temp = tempWith(scenario);
      assert.deepEqual(lineOf(temp, "library").json.watch, [scenarioFolder(temp)], scenario);
    }
  });

  it("holds no path in any word outside watch", () => {
    // Only `watch` and a row's `poster` (Task 14's path, which the window never draws) may hold a path (global constraints): every other
    // string of every line, the gated scenario's hidden fields too.
    const strings = (value) =>
      typeof value === "string" ? [value] : value && typeof value === "object" ? Object.entries(value).filter(([key]) => key !== "poster").flatMap(([, v]) => strings(v)) : [];
    for (const scenario of SCENARIOS) {
      const { watch, ...rest } = libraryIn(scenario);
      for (const words of strings(rest)) assert.ok(!words.includes("/"), `${scenario}: ${words}`);
    }
  });

  it("the posters scenario sends a poster for its one row that is not gated, and none for a gated row whose file is there too", () => {
    const temp = tempWith("posters");
    const line = lineOf(temp, "library").json;
    const [folder] = line.watch;
    assert.equal(folder, scenarioFolder(temp));
    const sent = line.videos.filter((row) => row.poster !== null);
    assert.equal(sent.length, 1);
    const [row] = sent;
    assert.equal(row.gated, false);
    assert.ok(row.poster.startsWith(`${folder}/`), "its poster is under the folder the line watches");
    assert.ok(row.poster.endsWith(`/poster/${row.id}.jpg`));
    const bytes = readFileSync(row.poster);
    assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xd8], "a JPEG");
    assert.ok(bytes.length < 2000, "a small one");
    // A gated row has its poster file there too, and Node sends none, as it sends none for a row it gates.
    const gated = line.videos.filter((r) => r.gated);
    assert.ok(gated.length >= 1);
    for (const r of gated) {
      assert.equal(r.poster, null, r.key);
      assert.ok(listing(temp).some((path) => path.endsWith(`/poster/${r.id}.jpg`)), `${r.key} has a poster file`);
    }
    // Every other scenario sends the field, and none.
    for (const scenario of LISTS.filter((s) => s !== "posters")) {
      for (const r of libraryIn(scenario).videos) assert.equal(r.poster ?? null, null, `${scenario} ${r.key}`);
    }
    // A second look makes nothing new, so a watch on the folder is not woken again and again.
    const before = listing(temp);
    lineOf(temp, "library");
    assert.deepEqual(listing(temp).filter((path) => !before.includes(path)), []);
  });

  it("it writes only inside its own folder", () => {
    const fresh = tempWith();
    lineOf(fresh, "library");
    assert.deepEqual(listing(fresh).sort(), ["brimm-fake-engine", "brimm-fake-engine/library", "brimm-fake-engine/library-ran", "brimm-fake-engine/library-ran/ran.jsonl"]);
    const temp = tempWith("arriving");
    const before = listing(temp);
    lineOf(temp, "library");
    for (const run of SAMPLE_RUNS) lineOf(temp, ...run);
    lineOf(temp, "library", "places", "hyperframes");
    lineOf(temp, "free", "x");
    assert.deepEqual(listing(temp).filter((path) => !before.includes(path)).sort(), ["brimm-fake-engine/library-ran", "brimm-fake-engine/library-ran/ran.jsonl"]);
  });
});

describe("the stand-in settings", () => {
  const RUN_FROM = `  BRIMM Video Studio, run from:  ${resolve(dirname(SETTINGS), "..")}`;

  it("settings.js show in the dev scenario gives the run-from line, and nothing else", () => {
    const ran = runOf(SETTINGS, tempWith("dev"), "show");
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(ran.stdout, `${RUN_FROM}\n`);
  });

  it("says nothing in any other scenario, and refuses every other command", () => {
    for (const scenario of [...SCENARIOS.filter((s) => s !== "dev"), undefined]) {
      const ran = runOf(SETTINGS, tempWith(scenario), "show");
      assert.deepEqual([ran.status, ran.stdout], [0, ""], String(scenario));
    }
    for (const argv of [["sessions"], ["show", "x"], []]) {
      const ran = runOf(SETTINGS, tempWith("dev"), ...argv);
      assert.deepEqual([ran.status, ran.stdout], [2, ""], argv.join(" "));
    }
  });

  it("writes nothing", () => {
    const temp = tempWith("dev");
    const before = listing(temp);
    runOf(SETTINGS, temp, "show");
    runOf(SETTINGS, temp, "x");
    assert.deepEqual(listing(temp), before);
  });
});

// The first test may wait for the compile, which has its own 180-second limit.
before(() => {
  if (!noChecker) checkerPath();
}, { timeout: 200000 });

describe("the stand-in library and the window", { skip: noChecker }, () => {
  /** What the window shows after reading `lines` in turn. */
  const shown = (...lines) => {
    const ran = check("library", [], { input: lines.map((l) => `${l}\n`).join("") });
    assert.equal(ran.status, 0, ran.stderr);
    return ran;
  };
  const textIn = (scenario) => lineOf(tempWith(scenario), "library").text;

  it("each scenario's library line is read by studio-check library, never garbled, with no command refused", () => {
    for (const scenario of SCENARIOS) {
      const { json } = shown(textIn(scenario));
      assert.notEqual(json.screen, "garbled", scenario);
      assert.equal(json.screen, ERRORS.includes(scenario) ? "error" : "library", scenario);
      assert.deepEqual(json.refused, [], scenario);
      if (!ERRORS.includes(scenario)) assert.equal(json.rows.length, libraryIn(scenario).videos.length, scenario);
    }
    assert.equal(shown(textIn("three-hundred")).json.rows.length, 300);
    assert.equal(shown(textIn("dropbox-gone")).json.foot.notice, "Studio can't reach your Dropbox folder.");
    // An error nobody foresaw, before any list, still says the look failed.
    assert.equal(shown(textIn("error")).json.foot.notice, "Couldn't look at your videos just now.");
    // After a list, an error keeps that list and says when it is from.
    const kept = shown(textIn("layout-a"), textIn("error")).json;
    assert.equal(kept.screen, "error");
    assert.equal(kept.rows.length, libraryIn("layout-a").videos.length);
    assert.equal(kept.foot.notice, "Couldn't look again: this list is from 10:42.");
  });

  it("the foot names the Mac Studio's checkout and its commit in the dev scenario, and in no other", () => {
    assert.equal(shown(textIn("dev")).json.foot.left, "Mac Studio · checkout 987decd0");
    for (const scenario of LISTS.filter((s) => s !== "dev")) assert.notEqual(shown(textIn(scenario)).json.foot.left, "Mac Studio · checkout 987decd0", scenario);
  });

  it("the foot offers Restart to update in the update-ready scenario, and in no other", () => {
    const update = { words: "A new version is ready", button: "Restart to update" };
    assert.deepEqual(shown(textIn("update-ready")).json.foot.update, update);
    const { stdout } = shown(textIn("update-ready"));
    for (const words of Object.values(update)) assert.ok(stdout.includes(words), words);
    for (const scenario of LISTS.filter((s) => s !== "update-ready")) {
      const ran = shown(textIn(scenario));
      assert.equal(ran.json.foot.update, null, scenario);
      for (const words of Object.values(update)) assert.equal(ran.stdout.includes(words), false, `${scenario}: ${words}`);
    }
  });

  it("the window reads layout A's other places as the stand-in lists them, with Open on each project, refusing nothing", () => {
    const temp = tempWith("layout-a");
    assert.deepEqual(shown(lineOf(temp, "library").text).json.places.map(({ id }) => id), ["place:hyperframes", "place:transcripts"]);
    for (const place of ["hyperframes", "transcripts"]) {
      const { text, json } = lineOf(temp, "library", "places", place);
      const ran = check("library-place", [], { input: `${text}\n` });
      assert.equal(ran.status, 0, ran.stderr);
      assert.equal(ran.json.place, place);
      assert.deepEqual(ran.json.refused, [], place);
      assert.deepEqual(ran.json.items.map(({ words, run }) => ({ words, run })), json.items.map(({ words, action }) => ({ words, run: action ?? null })), place);
      for (const item of ran.json.items) assert.equal(item.button, place === "hyperframes" ? "Open in HyperFrames" : null, item.words);
    }
  });

  it("the gated scenario never shows ZZCLIENTZZ, as Node sends it", () => {
    const { stdout, json } = shown(textIn("gated"));
    assert.ok(json.rows.length >= 4);
    assert.equal(stdout.includes(SENTINEL), false, stdout);
  });

  it("the window draws the posters scenario's one poster, and the plain tile for a gated row with a poster file", () => {
    const temp = tempWith("posters");
    const line = lineOf(temp, "library");
    const { json, stdout } = shown(line.text);
    const names = line.json.videos.map((r) => (r.poster ? "yes" : "no"));
    assert.deepEqual(json.rows.map((r) => r.poster), names);
    assert.equal(names.filter((n) => n === "yes").length, 1);
    assert.equal(stdout.includes(scenarioFolder(temp)), false, "the window's answer holds no path");
    // The same line with the poster made a gated row's own is refused.
    const bent = JSON.parse(line.text);
    const gated = bent.videos.find((r) => r.gated);
    gated.poster = join(scenarioFolder(temp), "episode", "poster", `${gated.id}.jpg`);
    assert.deepEqual(shown(JSON.stringify(bent)).json.rows.map((r) => r.poster), names);
  });

  it("the window's own gate hides a gated row's HyperFrames and Reel Kit sections and its Show in Finder, were Node to send them", () => {
    // Node sends none of these for a gated row, and the stand-in is faithful to it, so this line adds them by hand: only the window's
    // own gating (Library.swift's RowReader) stands between them and the screen.
    const line = JSON.parse(textIn("gated"));
    const gated = line.videos.filter((row) => row.gated);
    assert.ok(gated.length >= 4);
    for (const row of gated) {
      assert.deepEqual([row.projects, row.reelKit, row.actions.filter((a) => a.run?.[0] === "reveal")], [[], [], []], row.key);
      const id = row.id ?? "x";
      row.projects.push({ words: `Reel 1 ${SENTINEL}`, action: { do: "run", label: "Open", run: ["app", id, "--json"] } });
      row.reelKit.push({ words: SENTINEL });
      row.actions.push({ do: "run", label: "Show in Finder", run: ["reveal", id, "recording", "--json"] });
    }
    const { stdout, json } = shown(JSON.stringify(line));
    assert.equal(json.screen, "library");
    assert.equal(stdout.includes(SENTINEL), false, stdout);
    assert.equal(json.rows.length, line.videos.length);
    for (const [i, row] of line.videos.entries()) {
      if (!row.gated) continue;
      const seen = json.rows[i];
      assert.deepEqual(seen.runs.filter((run) => run[0] === "reveal" || run[0] === "app"), [], row.key);
      assert.ok(seen.words.includes(row.name), row.key);
    }
  });

  it("the window reads every reply the stand-in gives", () => {
    for (const scenario of ["layout-a", "arriving"]) {
      const temp = tempWith(scenario);
      for (const run of SAMPLE_RUNS) {
        const ran = check("json-reply", [], { input: `${lineOf(temp, ...run).text}\n` });
        assert.equal(ran.status, 0, ran.stderr);
        assert.notEqual(ran.json, null, `${scenario} ${run.join(" ")}`);
      }
    }
  });
});

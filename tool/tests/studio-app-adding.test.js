// What the Add sheet and the adding rows show, from tool/studio-app/Sources/Adding.swift, asked through studio-check (library window
// design 5.9, plan L2 Task 12): add.js look's line read into a sheet, the choices on it, the request it sends, the events add.js sends
// back, the rows they make, what a drop is, when a drop may be looked at, where add.js runs from and what a quit during a copy asks.
// Nothing here runs add.js: each line is a fixture in tests/fixtures/add/, and AddClient.swift (Task 13) runs the stand-in
// tests/stand-ins/add-echo.mjs in its place.
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, checkerPath, noChecker, SOURCE_NAMES } from "./studio-app-check.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/add/", import.meta.url));
const LIBRARY = fileURLToPath(new URL("./fixtures/library/", import.meta.url));

/** A fixture as the one line add.js prints. */
const lineOf = (name) => JSON.stringify(JSON.parse(readFileSync(join(FIXTURES, name), "utf8")));
const libraryLine = (name) => JSON.stringify(JSON.parse(readFileSync(join(LIBRARY, name), "utf8")));

/** studio-check's answer to `command` with stdin `input`, which must have ended with 0. */
function ask(command, input = "", args = []) {
  const ran = check(command, args, { input });
  assert.equal(ran.status, 0, `studio-check ${command} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

const APP = "/Applications/BRIMM Video Studio.app";
const NODE = `${APP}/Contents/Resources/node/bin/node`;
const CHECKOUT = "/Users/jasonogden/Claude Code/brimm-video-studio";

/** The paths the window passed to look, one for each of the fixture's items. */
const MIXED_PATHS = ["/Users/sallie/Downloads/Talk.mov", "/Users/sallie/Dropbox/Offer.mov", "/Users/sallie/Dropbox/Spring.mov"];
const pathArgs = (paths) => paths.flatMap((path) => ["--path", path]);

const DOWNLOADS_MOVE = "Move: Studio takes it out of Downloads once its own copy is whole.";
const COPY_NOTE = "Copy: the original stays where it is.";
/** A row add.js has not reached yet (Jason, 18 Dec 2026). */
const WAITING = "Waiting to be added";

describe("the Add sheet", { skip: noChecker }, () => {
  before(() => {
    if (!noChecker) checkerPath();
  });

  it("draws the sketch's sheet", () => {
    const sheet = ask("add-look", lineOf("mixed.json"), pathArgs(MIXED_PATHS));
    assert.equal(sheet.screen, "sheet");
    assert.equal(sheet.title, "Add 3 videos");
    assert.equal(sheet.button, "Add 2 videos");
    assert.equal(sheet.enabled, true);
    assert.deepEqual(sheet.lines, [
      { words: "From Downloads", detail: "1 video · 0:48 · 310 MB", note: "", control: "choice", choice: "move", show: null },
      { words: "From Dropbox", detail: "1 video · 4.2 GB · length when it's here", note: "Files in Dropbox are always copied.", control: "fixed", choice: "copy", show: null },
      { words: "From Dropbox", detail: "1 video", note: "Already in your library as “Spring offer”", control: "anyway", choice: null, show: null }
    ]);
    assert.deepEqual(sheet.notes, [DOWNLOADS_MOVE, COPY_NOTE]);
  });

  it("follows her choice of Move or Copy, and never changes a fixed line", () => {
    const sheet = ask("add-look", lineOf("mixed.json"), [...pathArgs(MIXED_PATHS), "--how", "0=copy", "--how", "1=move"]);
    assert.equal(sheet.lines[0].choice, "copy");
    assert.equal(sheet.lines[1].choice, "copy");
    // A place that offers Move keeps its Move line whichever side is chosen (Jason, 18 Dec 2026), and Copy's line follows Copy.
    assert.deepEqual(sheet.notes, [DOWNLOADS_MOVE, COPY_NOTE]);
    const all = ask("add-look", lineOf("refused.json"), ["--anyway", "2", "--how", "2=copy"]);
    assert.deepEqual(all.notes, ["Move: Studio takes it off the Desktop once its own copy is whole.", COPY_NOTE]);
    // A place only copied has no Move line to show.
    const fixed = JSON.parse(lineOf("mixed.json"));
    const dropbox = JSON.stringify({ ...fixed, lines: [fixed.lines[1]] });
    assert.deepEqual(ask("add-look", dropbox, []).notes, [COPY_NOTE]);
  });

  it("counts a duplicate only once Add it anyway is on, and shows its choice then", () => {
    const sheet = ask("add-look", lineOf("mixed.json"), [...pathArgs(MIXED_PATHS), "--anyway", "2"]);
    assert.equal(sheet.title, "Add 3 videos");
    assert.equal(sheet.button, "Add 3 videos");
    assert.equal(sheet.lines[2].control, "anyway");
    // Its place is Dropbox, so it is only copied.
    assert.equal(sheet.lines[2].choice, "copy");
    assert.deepEqual(sheet.notes, [DOWNLOADS_MOVE, COPY_NOTE]);
    // A duplicate whose place offers Move counts its Move line once it is on, and not before.
    const off = ask("add-look", lineOf("refused.json"), []);
    assert.deepEqual(off.notes, []);
    const on = ask("add-look", lineOf("refused.json"), ["--anyway", "2"]);
    assert.equal(on.lines[2].choice, "move");
    assert.deepEqual(on.notes, ["Move: Studio takes it off the Desktop once its own copy is whole."]);
    assert.equal(on.button, "Add 1 video");
  });

  it("offers Show it only for a listed video", () => {
    const listed = ask("add-look", lineOf("mixed.json"), ["--listed", "v20261214-1042-a1", "--listed", "v20261210-0900-b2"]);
    assert.equal(listed.lines[2].show, "v20261210-0900-b2");
    // Only a duplicate line ever offers it.
    assert.deepEqual(listed.lines.slice(0, 2).map((line) => line.show), [null, null]);
    const unlisted = ask("add-look", lineOf("mixed.json"), ["--listed", "v20261214-1042-a1"]);
    assert.equal(unlisted.lines[2].show, null);
  });

  it("disables Add when nothing would be added", () => {
    const sheet = ask("add-look", lineOf("refused.json"), []);
    assert.equal(sheet.screen, "sheet");
    // The title counts only the videos that can be added (add.js look's videos; Jason, 18 Dec 2026): the duplicate, not the two turned away.
    assert.equal(sheet.title, "Add 1 video");
    assert.equal(sheet.enabled, false);
    assert.equal(sheet.button, "Add 0 videos");
    assert.deepEqual(
      sheet.lines.map(({ control, choice, note }) => ({ control, choice, note })),
      [
        { control: "none", choice: null, note: "Only videos can be added." },
        { control: "none", choice: null, note: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer." },
        { control: "anyway", choice: null, note: "Already in your library as “Holiday hours”" }
      ]
    );
    // A refused line never counts, whatever is chosen for it.
    assert.equal(ask("add-look", lineOf("refused.json"), ["--anyway", "0", "--how", "1=move"]).enabled, false);
    // A drop that holds only videos turned away: add.js look's count is 0, so the title and the button agree, each in the approved
    // "Add <n> videos", and every line says why in its own note.
    const look = JSON.parse(lineOf("refused.json"));
    const none = JSON.stringify({ ...look, videos: 0, lines: look.lines.filter((line) => line.refused) });
    const turned = ask("add-look", none, []);
    assert.deepEqual([turned.screen, turned.title, turned.button, turned.enabled], ["sheet", "Add 0 videos", "Add 0 videos", false]);
    assert.deepEqual(turned.notes, []);
    assert.ok(turned.lines.every((line) => line.control === "none" && line.note !== ""));
  });

  it("says a look's error in its own words, and a line it cannot read as garbled", () => {
    const error = ask("add-look", lineOf("error.json"), []);
    assert.equal(error.screen, "error");
    assert.equal(error.words, "Couldn't look at these videos: your drop folder can't be reached.");
    assert.deepEqual(error.lines, []);
    assert.equal(error.enabled, false);
    const garbled = ask("add-look", lineOf("garbled.json"), []);
    assert.equal(garbled.screen, "garbled");
    assert.deepEqual(garbled.lines, []);
    assert.equal(garbled.enabled, false);
    // An item on two lines, or twice on one, is garbled: the sheet would count and send it twice.
    const mixed = JSON.parse(lineOf("mixed.json"));
    const twice = [
      { ...mixed, lines: [mixed.lines[0], { ...mixed.lines[1], items: [1, 0] }, mixed.lines[2]] },
      { ...mixed, lines: [{ ...mixed.lines[0], items: [0, 0] }, mixed.lines[1], mixed.lines[2]] }
    ];
    for (const look of twice) assert.equal(ask("add-look", JSON.stringify(look), []).screen, "garbled", JSON.stringify(look.lines.map((l) => l.items)));
    for (const line of ["", "not json", JSON.stringify({ add: 2, videos: 0, items: [], lines: [], copy: "" }), JSON.stringify({ ...JSON.parse(lineOf("mixed.json")), lines: [{ ...JSON.parse(lineOf("mixed.json")).lines[0], items: [5] }] })]) {
      assert.equal(ask("add-look", line, []).screen, "garbled", line);
    }
  });

  it("puts up a sheet only for a look with an item for each path dropped, since its Add could send nothing otherwise", () => {
    const outcome = (line, paths) => ask("look-outcome", line, pathArgs(paths));
    assert.deepEqual(outcome(lineOf("mixed.json"), MIXED_PATHS), { sheet: true, words: null });
    // One path more or fewer than the look's items: no sheet, and the window's own words in the foot.
    for (const paths of [MIXED_PATHS.slice(0, 2), [...MIXED_PATHS, "/Users/sallie/Downloads/More.mov"]]) {
      assert.deepEqual(outcome(lineOf("mixed.json"), paths), { sheet: false, words: "Couldn't look at these videos. Ask Jason." }, String(paths.length));
    }
    assert.deepEqual(outcome(lineOf("error.json"), []), { sheet: false, words: "Couldn't look at these videos: your drop folder can't be reached." });
    assert.deepEqual(outcome(lineOf("garbled.json"), MIXED_PATHS), { sheet: false, words: "Couldn't look at these videos. Ask Jason." });
  });

  it("reads a video dropped with a folder as add.js says it: the folder's line turned away names its null item", () => {
    // Real look gives a folder, or a path it cannot read, a null item and a refused line naming it (add.js look; final review,
    // tests-ux-11). That line is read, offers nothing, and is neither counted nor sent.
    const paths = ["/Users/sallie/Downloads/Talk.mov", "/Users/sallie/Movies/A folder"];
    const sheet = ask("add-look", lineOf("folder.json"), pathArgs(paths));
    assert.equal(sheet.screen, "sheet");
    assert.deepEqual(sheet.lines.map((line) => [line.words, line.note, line.control, line.choice]), [
      ["From Downloads", "", "choice", "move"],
      ["From another folder", "Only videos can be added.", "none", null]
    ]);
    assert.equal(sheet.title, "Add 1 video");
    assert.equal(sheet.button, "Add 1 video");
    assert.equal(sheet.enabled, true);
    assert.deepEqual(JSON.parse(ask("add-request", lineOf("folder.json"), pathArgs(paths))).files.map((file) => file.index), [0]);
    assert.deepEqual(ask("adding-rows", lineOf("folder.json"), pathArgs(paths)).map((row) => row.index), [0]);
    assert.deepEqual(ask("look-outcome", lineOf("folder.json"), pathArgs(paths)), { sheet: true, words: null });
    // A line that is not turned away may not name a null item.
    const look = JSON.parse(lineOf("folder.json"));
    look.lines[1] = { ...look.lines[1], refused: false, note: "", how: "move", fixed: false, move: "Move: Studio takes it out of its folder once its own copy is whole." };
    assert.equal(ask("add-look", JSON.stringify(look), pathArgs(paths)).screen, "garbled");
  });

  it("sends each file's size with it", () => {
    const sent = ask("add-request", lineOf("mixed.json"), [...pathArgs(MIXED_PATHS), "--anyway", "2"]);
    assert.ok(!sent.includes("\n"), "the request is one line");
    assert.deepEqual(JSON.parse(sent), {
      files: [
        { index: 0, path: MIXED_PATHS[0], key: "3f1a9c0b2d4e", bytes: 310000000, how: "move", anyway: false },
        { index: 1, path: MIXED_PATHS[1], key: "8b2c7d1e0f9a", bytes: 4200000000, how: "copy", anyway: false },
        { index: 2, path: MIXED_PATHS[2], key: "c4d5e6f7a8b9", bytes: 1100000000, how: "copy", anyway: true }
      ]
    });
    // Paths that are not one for each of the look's items send no request: a path could go with another video's key.
    for (const paths of [MIXED_PATHS.slice(0, 2), [...MIXED_PATHS, "/Users/sallie/Downloads/More.mov"], []]) {
      assert.equal(ask("add-request", lineOf("mixed.json"), [...pathArgs(paths), "--anyway", "2"]), null, `${paths.length} paths`);
    }
    // Without Add it anyway, the duplicate is not sent.
    const without = JSON.parse(ask("add-request", lineOf("mixed.json"), [...pathArgs(MIXED_PATHS), "--how", "0=copy"]));
    assert.deepEqual(without.files.map(({ index, how }) => ({ index, how })), [{ index: 0, how: "copy" }, { index: 1, how: "copy" }]);
  });

  it("never shows ZZCLIENTZZ", () => {
    const paths = ["/Users/sallie/Downloads/ZZCLIENTZZ talk.mov", "/Users/sallie/Dropbox/ZZCLIENTZZ/Offer.mov", "/Volumes/ZZCLIENTZZ/Spring.mov"];
    for (const args of [[], ["--anyway", "2"], ["--listed", "v20261210-0900-b2", "--anyway", "2", "--how", "0=copy"]]) {
      const drawn = JSON.stringify(ask("add-look", lineOf("mixed.json"), [...pathArgs(paths), ...args]));
      assert.ok(!drawn.includes("ZZCLIENTZZ"), drawn);
      assert.ok(!drawn.includes("/Users") && !drawn.includes("/Volumes"), drawn);
      const rows = JSON.stringify(ask("adding-rows", lineOf("mixed.json"), [...pathArgs(paths), ...args]));
      assert.ok(!rows.includes("ZZCLIENTZZ"), rows);
    }
    // The request is the one thing that carries them: to add.js, never to the screen.
    assert.ok(ask("add-request", lineOf("mixed.json"), pathArgs(paths)).includes("ZZCLIENTZZ"));
  });

  it("routes add.js as edit.js on the Mac Studio, and runs nothing before the checkout is known", () => {
    assert.deepEqual(ask("add-command", "", ["/A.app", "dev", "/c", "look"]), { program: "/A.app/Contents/Resources/node/bin/node", arguments: ["/c/tool/add.js", "look"] });
    assert.deepEqual(ask("add-command", "", [APP, "dev", CHECKOUT, "add"]), { program: NODE, arguments: [`${CHECKOUT}/tool/add.js`, "add"] });
    assert.equal(ask("add-command", "", [APP, "dev", "none", "look"]), null);
    assert.equal(ask("add-command", "", [APP, "dev", "Claude Code/brimm-video-studio", "add"]), null);
    const own = { program: NODE, arguments: [`${APP}/Contents/Resources/Studio/tool/add.js`, "look"] };
    assert.deepEqual(ask("add-command", "", [APP, "laptop", "none", "look"]), own);
    assert.deepEqual(ask("add-command", "", [APP, "laptop", CHECKOUT, "look"]), own);
    assert.equal(ask("add-command", "", ["/Volumes/a:b/BRIMM Video Studio.app", "laptop", "none", "look"]), null);
    assert.notEqual(check("add-command", [APP, "laptop", "none", "sweep"]).status, 0);
  });

  it("keeps studioCommand as it was", () => {
    const words = ["which", "v20261212-1530-c3", "--copy-only", "--json"];
    assert.deepEqual(ask("studio-command", "", [APP, "dev", CHECKOUT, ...words]), { program: NODE, arguments: [`${CHECKOUT}/tool/edit.js`, ...words] });
    assert.deepEqual(ask("studio-command", "", [APP, "laptop", "none", "library"]), { program: NODE, arguments: [`${APP}/Contents/Resources/Studio/tool/edit.js`, "library"] });
    assert.equal(ask("studio-command", "", [APP, "dev", "none", "library"]), null);
    assert.deepEqual(ask("studio-command", "", [APP, "laptop", CHECKOUT, "library"]), { program: NODE, arguments: [`${APP}/Contents/Resources/Studio/tool/edit.js`, "library"] });
  });

  it("makes a row for each video at once, Waiting to be added until add.js reaches it, and drops it once listed or after a minute", () => {
    const rows = ask("adding-rows", lineOf("mixed.json"), pathArgs(MIXED_PATHS));
    // A row add.js has not reached yet says so, never nothing (Jason, 18 Dec 2026).
    assert.deepEqual(rows, [
      { index: 0, name: "a video of 310 MB", words: WAITING, key: null, running: true, addedAt: null },
      { index: 1, name: "a video of 4.2 GB", words: WAITING, key: null, running: true, addedAt: null }
    ]);
    assert.deepEqual(ask("adding-rows", lineOf("mixed.json"), ["--anyway", "2"]).map((row) => row.index), [0, 1, 2]);
    assert.deepEqual(ask("adding-rows", lineOf("refused.json"), []), []);

    const made = [
      { index: 0, name: "a video of 310 MB", words: "Added", key: "v20261210-0900-b2", running: false, addedAt: 1000 },
      { index: 1, name: "a video of 4.2 GB", words: "Added", key: "5e6f7a8b9c0d", running: false, addedAt: 1000 },
      { index: 2, name: "a video of 1.1 GB", words: "Added", key: "5e6f7a8b9c0e", running: false, addedAt: 939 },
      { index: 3, name: "a video of 2 GB", words: "Adding · 1.2 of 2 GB", key: null, running: true, addedAt: null },
      { index: 4, name: "a video of 3 GB", words: "Stopped.", key: null, running: false, addedAt: null }
    ];
    const input = `${JSON.stringify(made)}\n${libraryLine("layout-a.json")}\n`;
    // The first is listed by its key, and the third was added 61 s ago: both go. The rest stay.
    assert.deepEqual(ask("adding-shown", input, ["1000"]).map((row) => row.index), [1, 3, 4]);
    // With no list, only the minute drops one.
    assert.deepEqual(ask("adding-shown", `${JSON.stringify(made)}\n`, ["1000"]).map((row) => row.index), [0, 1, 3, 4]);
    assert.deepEqual(ask("adding-shown", `${JSON.stringify(made)}\n`, ["1060"]).map((row) => row.index), [3, 4]);
  });

  it("reads each event", () => {
    const events = ask("add-event", readFileSync(join(FIXTURES, "events.jsonl"), "utf8"));
    assert.deepEqual(events, [
      { event: "progress", index: 0, words: "Adding · 1.2 of 4.2 GB" },
      { event: "added", index: 0, key: "5e6f7a8b9c0d", words: "Added" },
      { event: "progress", index: 1, words: "Bringing it from Dropbox · 0 of 310 MB" },
      { event: "failed", index: 1, code: "dropbox", words: "Couldn't add it: Dropbox didn't bring it to this Mac." },
      { event: "stopped", index: 2, words: "Stopped." },
      null,
      null,
      { event: "done", added: 1, failed: 1, stopped: true }
    ]);
  });

  it("reads a failed event with no code as one with none", () => {
    const failed = ask("add-event", `${JSON.stringify({ event: "failed", index: 0, words: "Couldn't add it: Studio can't read it." })}\n`);
    assert.deepEqual(failed, [{ event: "failed", index: 0, code: null, words: "Couldn't add it: Studio can't read it." }]);
    // A code that is not text is no event.
    assert.deepEqual(ask("add-event", `${JSON.stringify({ event: "failed", index: 0, code: 3, words: "x" })}\n`), [null]);
  });

  it("counts the rows being added in In progress's and All's sidebar counts, as their lists draw them, and nowhere else", () => {
    const running = (index) => ({ index, name: "a video of 310 MB", words: "", key: null, running: true, addedAt: null });
    const listed = { index: 2, name: "a video of 1.1 GB", words: "Added", key: "v20261210-0900-b2", running: false, addedAt: 990 };
    const rows = JSON.stringify([running(0), running(1), listed]);
    /** The sidebar count of `view`, whose own count is `count`, with the rows and layout A's list. */
    const counted = (view, count, withList = true) =>
      ask("adding-count", withList ? `${rows}\n${libraryLine("layout-a.json")}\n` : `${rows}\n`, [view, "1000", count]);
    // Two running rows add two to In progress and All; the added row the list already holds adds nothing.
    assert.deepEqual(counted("progress", "4"), { adding: 2, count: 6 });
    assert.deepEqual(counted("all", "58"), { adding: 2, count: 60 });
    // Until the list holds it, the added row is drawn, and so counted.
    assert.deepEqual(counted("progress", "4", false), { adding: 3, count: 7 });
    // Other views draw no adding rows, and their counts are Node's.
    assert.deepEqual(counted("waiting", "3"), { adding: 0, count: 3 });
    assert.deepEqual(counted("waiting", "none"), { adding: 0, count: null });
    // A view with no count of its own shows the adding rows' alone.
    assert.deepEqual(counted("all", "none"), { adding: 2, count: 2 });
    assert.deepEqual(ask("adding-count", "[]\n", ["all", "1000", "none"]), { adding: 0, count: null });
  });

  describe("the rows as add.js's events come (Task 16)", () => {
    const EVENTS = () => readFileSync(join(FIXTURES, "events.jsonl"), "utf8").trim().split("\n");
    /** The rows shown at `now` after the rows the sheet made with `args`, then each of `lines` in turn, the events taken at 1000. */
    const after = (lines, args = [], now = "1000") => {
      const rows = JSON.stringify(ask("adding-rows", lineOf("mixed.json"), [...pathArgs(MIXED_PATHS), ...args]));
      return ask("adding-shown", [rows, ...lines].map((line) => `${line}\n`).join(""), [now, "1000"]);
    };
    const row = (rows, index) => rows.find((r) => r.index === index);

    it("gives Waiting to be added, then add.js's progress, then Added, then nothing once the list holds its key", () => {
      const events = EVENTS();
      assert.equal(row(after([]), 0).words, WAITING);
      // A row add.js has not reached yet keeps it while another row moves.
      assert.equal(row(after(events.slice(0, 1)), 1).words, WAITING);
      assert.equal(row(after(events.slice(0, 1)), 0).words, "Adding · 1.2 of 4.2 GB");
      assert.deepEqual(row(after(events.slice(0, 2)), 0), {
        index: 0,
        name: "a video of 310 MB",
        words: "Added",
        key: "5e6f7a8b9c0d",
        running: false,
        addedAt: 1000
      });
      const layout = JSON.parse(libraryLine("layout-a.json"));
      layout.videos[0].key = "5e6f7a8b9c0d";
      assert.equal(row(after([...events.slice(0, 2), JSON.stringify(layout)]), 0), undefined);
      // Without the list, a minute takes it away.
      assert.equal(row(after(events.slice(0, 2), [], "1059"), 0).words, "Added");
      assert.equal(row(after(events.slice(0, 2), [], "1060"), 0), undefined);
    });

    it("words a failed or stopped row as add.js does, and it stays", () => {
      const all = after(EVENTS(), ["--anyway", "2"]);
      assert.deepEqual(all.map((r) => [r.index, r.words, r.running]), [
        [0, "Added", false],
        [1, "Couldn't add it: Dropbox didn't bring it to this Mac.", false],
        [2, "Stopped.", false]
      ]);
      // Hours later, only the added row has gone.
      assert.deepEqual(after(EVENTS(), ["--anyway", "2"], "99999").map((r) => r.index), [1, 2]);
    });

    it("says Stopped. on every row not begun when done comes", () => {
      const events = EVENTS();
      const done = after([events[1], JSON.stringify({ event: "done", added: 1, failed: 0, stopped: true })], ["--anyway", "2"]);
      assert.deepEqual(done.map((r) => [r.index, r.words, r.running]), [
        [0, "Added", false],
        [1, "Stopped.", false],
        [2, "Stopped.", false]
      ]);
    });

    it("says Stopped. on every row still running when a stopped run ends with no done", () => {
      const ended = after([EVENTS()[0], "end"]);
      assert.deepEqual(ended.map((r) => [r.index, r.words, r.running, r.addedAt]), [
        [0, "Stopped.", false, null],
        [1, "Stopped.", false, null]
      ]);
      // An event for a row already ended changes nothing.
      const late = after([EVENTS()[0], "end", EVENTS()[1]]);
      assert.equal(row(late, 0).words, "Stopped.");
    });
  });

  describe("the queue of Adds: one add.js add at a time (AddingQueue)", () => {
    const PROGRESS = (index) => JSON.stringify({ event: "progress", index, done: 1, total: 4, words: `Adding · run ${index}` });
    const DONE = JSON.stringify({ event: "done", added: 0, failed: 0, stopped: false });
    /** The queue after each of `ops` in turn ("chose", "event <line>", "end", "stop"), every Add made with mixed's sheet. */
    const queue = (ops) => ask("adding-queue", [lineOf("mixed.json"), ...ops].map((op) => `${op}\n`).join(""), pathArgs(MIXED_PATHS));
    const rowsOf = (answer) => answer.rows.map((r) => [r.run, r.index, r.words, r.running]);

    it("starts the first Add at once, and queues each Add chosen while one runs", () => {
      const answer = queue(["chose", "chose", "chose"]);
      assert.deepEqual(answer.started, [1]);
      assert.equal(answer.running, 1);
      assert.deepEqual(answer.queued, [2, 3]);
      assert.equal(answer.adding, true);
      // Each run's rows come at once, numbered by the run.
      assert.deepEqual(rowsOf(answer), [
        [1, 0, WAITING, true], [1, 1, WAITING, true],
        [2, 0, WAITING, true], [2, 1, WAITING, true],
        [3, 0, WAITING, true], [3, 1, WAITING, true]
      ]);
    });

    it("gives each event to the running run's rows only, though the runs share their indexes", () => {
      const answer = queue(["chose", "chose", `event ${PROGRESS(0)}`]);
      assert.deepEqual(rowsOf(answer), [
        [1, 0, "Adding · run 0", true], [1, 1, WAITING, true],
        [2, 0, WAITING, true], [2, 1, WAITING, true]
      ]);
    });

    it("starts the next queued run at the running one's end, in order, and its events go to its own rows", () => {
      const answer = queue(["chose", "chose", "chose", `event ${PROGRESS(1)}`, `event ${DONE}`, "end", `event ${PROGRESS(0)}`]);
      assert.deepEqual(answer.started, [1, 2]);
      assert.equal(answer.running, 2);
      assert.deepEqual(answer.queued, [3]);
      // Run 1's done ended its rows; run 2's first event went to run 2's row 0, not run 1's.
      assert.deepEqual(rowsOf(answer), [
        [1, 0, "Stopped.", false], [1, 1, "Stopped.", false],
        [2, 0, "Adding · run 0", true], [2, 1, WAITING, true],
        [3, 0, WAITING, true], [3, 1, WAITING, true]
      ]);
      // The last run ends, and nothing is left to add.
      const done = queue(["chose", "chose", "end", "end"]);
      assert.deepEqual(done.started, [1, 2]);
      assert.equal(done.running, null);
      assert.deepEqual(done.queued, []);
      assert.equal(done.adding, false);
    });

    it("drops the queued runs at a stop, whose rows say Stopped., and lets the running run end by add.js", () => {
      const stopped = queue(["chose", "chose", "chose", "stop"]);
      assert.deepEqual(stopped.queued, []);
      assert.equal(stopped.running, 1);
      assert.equal(stopped.adding, true);
      assert.deepEqual(rowsOf(stopped), [
        [1, 0, WAITING, true], [1, 1, WAITING, true],
        [2, 0, "Stopped.", false], [2, 1, "Stopped.", false],
        [3, 0, "Stopped.", false], [3, 1, "Stopped.", false]
      ]);
      // The running run's end starts nothing, and its rows say Stopped. too.
      const ended = queue(["chose", "chose", "stop", "end"]);
      assert.deepEqual(ended.started, [1]);
      assert.equal(ended.adding, false);
      assert.ok(ended.rows.every((r) => r.words === "Stopped." && !r.running));
    });

    describe("Stop on a row (Jason, 18 Dec 2026: stop only that add when it's waiting)", () => {
      const STOP_ALL = "Stop all adding";
      const STOP = "Stop adding";
      const stopsOf = (answer) => answer.rows.map((r) => [r.run, r.index, r.stop]);

      it("offers Stop all adding on the running Add's rows, Stop adding on a waiting Add's, and nothing on a row that has ended", () => {
        assert.deepEqual(stopsOf(queue(["chose", "chose", "chose"])), [
          [1, 0, STOP_ALL], [1, 1, STOP_ALL],
          [2, 0, STOP], [2, 1, STOP],
          [3, 0, STOP], [3, 1, STOP]
        ]);
        const added = JSON.stringify({ event: "added", index: 0, key: "5e6f7a8b9c0d", words: "Added" });
        assert.deepEqual(stopsOf(queue(["chose", `event ${added}`, "chose", "stop 2"])), [
          [1, 0, null], [1, 1, STOP_ALL],
          [2, 0, null], [2, 1, null]
        ]);
      });

      it("stops only that waiting Add: its rows say Stopped., and the running Add and the other waiting ones go on", () => {
        const answer = queue(["chose", "chose", "chose", "stop 2"]);
        assert.equal(answer.running, 1);
        assert.deepEqual(answer.queued, [3]);
        assert.equal(answer.adding, true);
        assert.deepEqual(rowsOf(answer), [
          [1, 0, WAITING, true], [1, 1, WAITING, true],
          [2, 0, "Stopped.", false], [2, 1, "Stopped.", false],
          [3, 0, WAITING, true], [3, 1, WAITING, true]
        ]);
        // The running Add was not asked to stop: its end with done starts the next waiting Add, which is not stopped either.
        const next = queue(["chose", "chose", "chose", "stop 2", `event ${DONE}`, "end", "end 3"]);
        assert.deepEqual(next.started, [1, 3]);
        assert.deepEqual(next.said, ["Another add is still finishing. Try again in a moment."]);
        assert.deepEqual(next.rows.filter((r) => r.run === 3).map((r) => r.words), [
          "Another add is still finishing. Try again in a moment.",
          "Another add is still finishing. Try again in a moment."
        ]);
      });

      it("stops every Add from the running Add's rows, as Stop adding did before", () => {
        assert.deepEqual(queue(["chose", "chose", "chose", "stop 1"]), queue(["chose", "chose", "chose", "stop"]));
        const ended = queue(["chose", "chose", "stop 1", "end 143"]);
        assert.deepEqual(ended.started, [1]);
        assert.equal(ended.adding, false);
        assert.deepEqual(ended.said, []);
        assert.ok(ended.rows.every((r) => r.words === "Stopped." && !r.running));
      });

      it("changes nothing for a run that has ended or was never chosen", () => {
        const base = ["chose", `event ${DONE}`, "end", "chose"];
        for (const run of ["1", "9"]) assert.deepEqual(queue([...base, `stop ${run}`]), queue(base), run);
      });
    });

    it("keeps the rows of earlier runs still running or added under a new Add, and lets a failed or stopped one go", () => {
      const added = JSON.stringify({ event: "added", index: 0, key: "5e6f7a8b9c0d", words: "Added" });
      const failed = JSON.stringify({ event: "failed", index: 1, code: "room", words: "Couldn't add it: there isn't room on this Mac." });
      const answer = queue(["chose", `event ${added}`, `event ${failed}`, "end", "chose"]);
      assert.deepEqual(rowsOf(answer), [[1, 0, "Added", false], [2, 0, WAITING, true], [2, 1, WAITING, true]]);
      assert.deepEqual(answer.started, [1, 2]);
    });

    describe("a run that ends with no done (swift-add-end-words)", () => {
      const BUSY = "Another add is still finishing. Try again in a moment.";
      const FAILED = "Couldn't add this video. Ask Jason.";
      const words = (answer) => answer.rows.filter((r) => r.run === 1).map((r) => r.words);

      it("says the adding.lock's words on its rows and in the foot when add.js ends 3, since she stopped nothing", () => {
        const answer = queue(["chose", "end 3"]);
        assert.deepEqual(words(answer), [BUSY, BUSY]);
        assert.deepEqual(answer.said, [BUSY]);
      });

      it("says Ask Jason when add.js could not start (-1) or threw (1)", () => {
        for (const status of ["-1", "1"]) {
          const answer = queue(["chose", `event ${PROGRESS(0)}`, `end ${status}`]);
          assert.deepEqual(words(answer), [FAILED, FAILED], status);
          assert.deepEqual(answer.said, [FAILED], status);
        }
      });

      it("says Stopped. and nothing in the foot when she asked it to stop, or when add.js said done", () => {
        for (const ops of [["chose", "stop", "end 143"], ["chose", "stop", "end 3"], ["chose", `event ${DONE}`, "end 0"]]) {
          const answer = queue(ops);
          assert.deepEqual(words(answer), ["Stopped.", "Stopped."], ops.join(", "));
          assert.deepEqual(answer.said, [], ops.join(", "));
        }
      });

      it("says nothing in the foot when every row of the run had already ended", () => {
        const added = (index) => JSON.stringify({ event: "added", index, key: `5e6f7a8b9c0${index}`, words: "Added" });
        const answer = queue(["chose", `event ${added(0)}`, `event ${added(1)}`, "end 1"]);
        assert.deepEqual(words(answer), ["Added", "Added"]);
        assert.deepEqual(answer.said, []);
      });

      it("forgets a stop once the next run starts", () => {
        // Run 1 is stopped while run 2 waits; the stop drops run 2, and run 3, chosen after, ends 3 with no stop of its own.
        const answer = queue(["chose", "stop", "chose", "end 143", "end 3"]);
        assert.deepEqual(answer.started, [1, 2]);
        assert.deepEqual(answer.rows.map((r) => [r.run, r.words]), [[1, "Stopped."], [1, "Stopped."], [2, BUSY], [2, BUSY]]);
        assert.deepEqual(answer.said, [BUSY]);
      });
    });
  });

  it("looks at the drops that waited once each, in the order they came", () => {
    const flushed = (...paths) => ask("drops-flushed", "", pathArgs(paths));
    assert.deepEqual(flushed("/a.mov", "/b.mov", "/a.mov", "/c.mov", "/b.mov"), ["/a.mov", "/b.mov", "/c.mov"]);
    assert.deepEqual(flushed(), []);
  });

  it("gives the log a code of counts and add.js's own failure codes, never its words", () => {
    const code = (lines) => ask("add-run-code", lines.map((line) => `${line}\n`).join(""));
    const events = readFileSync(join(FIXTURES, "events.jsonl"), "utf8").trim().split("\n");
    assert.equal(code(events), "added 1, failed 1, stopped, dropbox");
    assert.equal(code([]), "no done");
    assert.equal(code(events.slice(0, 4)), "no done, dropbox");
    const odd = JSON.stringify({ event: "failed", index: 0, code: "ZZCLIENTZZ talk", words: "x" });
    const room = JSON.stringify({ event: "failed", index: 1, code: "room", words: "y" });
    const done = JSON.stringify({ event: "done", added: 0, failed: 3, stopped: false });
    assert.equal(code([odd, room, room, done]), "added 0, failed 3, other, room");
  });

  it("tells files from a promise", () => {
    assert.deepEqual(ask("drop-kind", "", ["--path", "/Users/sallie/Downloads/Talk.mov", "--type", "public.file-url"]), { kind: "files", paths: ["/Users/sallie/Downloads/Talk.mov"] });
    // AppKit's own list of promise types is the one asked.
    assert.deepEqual(ask("drop-kind", "", ["--type", "com.apple.NSFilePromiseItemMetaData"]), { kind: "promised", paths: [] });
    assert.deepEqual(ask("drop-kind", "", ["--type", "public.utf8-plain-text"]), { kind: "nothing", paths: [] });
    assert.deepEqual(ask("drop-kind", "", []), { kind: "nothing", paths: [] });
    // A file and a promise together: the files are taken.
    assert.deepEqual(ask("drop-kind", "", ["--path", "/a.mov", "--type", "com.apple.NSFilePromiseItemMetaData"]).kind, "files");
  });

  it("looks at a drop only once the library is up", () => {
    const ready = (...words) => ask("drop-ready", "", words);
    assert.equal(ready("setup", "laptop", "none", "none"), false);
    assert.equal(ready("library", "dev", "none", "none"), false);
    assert.equal(ready("library", "laptop", "none", "sheet"), false);
    assert.equal(ready("library", "dev", "/c", "sheet"), false);
    assert.equal(ready("library", "dev", "/c", "none"), true);
    assert.equal(ready("library", "laptop", "none", "none"), true);
  });

  it("gives a look at a drop the library's two minutes, and ffprobe's own ten seconds for each file", () => {
    assert.equal(ask("add-look-limit", "", ["1"]), 130);
    assert.equal(ask("add-look-limit", "", ["40"]), 520);
    assert.equal(ask("add-look-limit", "", ["0"]), 120);
  });

  it("asks before quitting only while adding", () => {
    assert.equal(ask("add-quit", "", ["yes"]), "ask");
    assert.equal(ask("add-quit", "", ["no"]), "go");
  });
});

describe("add.js as a child of the app", { skip: noChecker }, () => {
  const ECHO = fileURLToPath(new URL("./stand-ins/add-echo.mjs", import.meta.url));
  const SENTINEL = "ZZCLIENTZZ";
  const REQUEST = JSON.stringify({
    files: [
      { index: 0, path: `/Users/sallie/Downloads/${SENTINEL} Talk.mov`, key: "1a2b3c", bytes: 310000000, how: "move", anyway: false },
      { index: 1, path: `/Users/sallie/Desktop/${SENTINEL} Offer.mov`, key: "4d5e6f", bytes: 4200000000, how: "copy", anyway: false }
    ]
  });
  const DONE_STOPPED = { event: "done", added: 0, failed: 0, stopped: true };

  /** studio-check add-client on the stand-in, with `flags` after its arguments and the request on stdin, which must have ended 0. */
  function client(flags) {
    const ran = check("add-client", [process.execPath, ECHO, ...flags], { input: REQUEST, timeout: 20000 });
    assert.equal(ran.status, 0, `studio-check add-client ended with ${ran.status}: ${ran.stderr}`);
    // Whatever the child wrote on stderr is drained and dropped: nothing studio-check prints holds it.
    assert.equal(ran.stdout.includes(SENTINEL), false, ran.stdout);
    assert.equal(ran.stderr.includes(SENTINEL), false, ran.stderr);
    return ran.json;
  }

  before(() => {
    if (!noChecker) checkerPath();
  });

  it("reads lines as they come, and a cancel ends it with done stopped", () => {
    // The stand-in itself does write the sentinel on stderr, so the client's silence below means something.
    const alone = spawnSync(process.execPath, [ECHO], { input: `${REQUEST}\n`, encoding: "utf8", timeout: 20000 });
    assert.equal(alone.status, 0);
    assert.ok(alone.stderr.includes(SENTINEL));

    // The cancel comes after the first line, so the run ends only if that line came before the end; the stand-in then sees its
    // stdin close and says done stopped.
    const ran = client(["--cancel-after", "1"]);
    assert.equal(ran.started, true);
    assert.equal(ran.code, 0);
    const lines = ran.lines.map((line) => JSON.parse(line));
    assert.deepEqual(
      lines.slice(0, -1).map((line) => [line.event, line.index]),
      [["progress", 0], ["progress", 1]]
    );
    assert.deepEqual(lines.at(-1), DONE_STOPPED);
    assert.equal(ran.ends, 1);
  });

  it("stops the child with SIGTERM, and tells its end once", () => {
    const ran = client(["--stop-after", "1"]);
    assert.equal(ran.started, true);
    // The stand-in has no SIGTERM handler, so the signal ends it: 128 plus 15.
    assert.equal(ran.code, 143);
    assert.equal(ran.lines.some((line) => JSON.parse(line).event === "done"), false);
    assert.equal(ran.ends, 1);
  });

  it("writes a request bigger than a pipe's buffer off the main queue, so a child that never reads it can still be stopped", () => {
    // About 1.5 MB, far past a pipe's 64 KB: written on the main queue, the write would block it, the first line would never be
    // told, and the stop would never come.
    const files = Array.from({ length: 10000 }, (_, index) => ({
      index, path: `/Users/sallie/Downloads/Talk ${index}.mov`, key: `k${index}`, bytes: 310000000, how: "copy", anyway: false
    }));
    const big = JSON.stringify({ files });
    assert.ok(big.length > 1000000);
    const ran = check("add-client", [process.execPath, ECHO, "--deaf", "--stop-after", "1"], { input: big, timeout: 20000 });
    assert.equal(ran.status, 0, `studio-check add-client ended with ${ran.status}: ${ran.stderr}`);
    assert.equal(ran.json.started, true);
    assert.deepEqual(ran.json.lines.map((line) => JSON.parse(line).event), ["progress"]);
    assert.equal(ran.json.code, 143);
    assert.equal(ran.json.ends, 1);
  });

  it("says it did not start when the program cannot be run, and tells no end", () => {
    const ran = check("add-client", ["/nonexistent/brimm-node", ECHO], { input: REQUEST, timeout: 20000 });
    assert.equal(ran.status, 0, ran.stderr);
    assert.deepEqual(ran.json, { started: false, lines: [], code: null, ends: 0 });
  });
});

// The sources, as text: no checker is needed, so these hold on every machine.
describe("the sources of adding", () => {
  it("keeps studio-check's header true: a later task adds its own functions, cases and an import it needs", () => {
    const header = readFileSync(fileURLToPath(new URL("../studio-app/Check/main.swift", import.meta.url)), "utf8").split("\nimport ")[0];
    assert.match(header.replace(/\n\/\/ /g, " "), /a later task adds its own functions, cases and an import it needs/);
  });

  it("is started through LineChild, which alone owns the child's launch and pipes, as EngineClient is", () => {
    const sources = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
    const read = (name) => readFileSync(join(sources, name), "utf8");
    assert.ok(SOURCE_NAMES.includes("LineChild.swift"), "LineChild.swift is compiled into studio-check");
    assert.ok(SOURCE_NAMES.indexOf("LineChild.swift") < SOURCE_NAMES.indexOf("EngineClient.swift"));
    const child = read("LineChild.swift");
    assert.match(child, /^import Foundation$/m);
    assert.equal(/^import (?!Foundation$)/m.test(child), false, "LineChild.swift imports only Foundation");
    for (const made of ["Process()", "Pipe()", "LineSplitter()", "terminationHandler", "128 +", "func readToEnd"]) assert.ok(child.includes(made), `LineChild.swift has ${made}`);
    for (const name of ["AddClient.swift", "EngineClient.swift"]) {
      const source = read(name);
      assert.ok(source.includes("LineChild("), `${name} wraps LineChild`);
      for (const own of ["Process()", "Pipe()", "terminationHandler", "func readToEnd", "func finishIfDone"]) assert.equal(source.includes(own), false, `${name} still has ${own}`);
    }
    // AddClient keeps its writing queue and its one close of stdin; EngineClient keeps its answers.
    assert.match(read("AddClient.swift"), /private let writing(: | = )DispatchQueue/);
    assert.match(read("AddClient.swift"), /func closeInput\(\)/);
    assert.match(read("EngineClient.swift"), /private func send\(/);
    assert.match(read("EngineClient.swift"), /func answer\(/);
  });
});

// The Add sheet's view and the model's actions on it (plan L2 Task 15), as text: what it draws is add-look's, above.
describe("the Add sheet's view", () => {
  const sources = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
  /** A Swift source without its comments, so that only code is asked. */
  const code = (name) =>
    readFileSync(name.startsWith("/") ? name : join(sources, name), "utf8")
      .split("\n")
      .map((line) => line.replace(/\/\/.*$/, ""))
      .join("\n");
  /** The text of `text` from `start` to the end of the member that begins there: the next line that is four spaces and a brace. */
  function member(text, start) {
    const at = text.indexOf(start);
    assert.ok(at >= 0, `there is no ${start}`);
    const end = text.indexOf("\n    }\n", at);
    return text.slice(at, end < 0 ? undefined : end);
  }
  const view = () => code("AddViews.swift");
  const model = () => code("AppModel.swift");

  it("draws no path: the paths go back to add.js and are never read for the screen", () => {
    assert.match(view(), /struct AddSheetView: View \{\n    @ObservedObject var model: AppModel\n/);
    assert.doesNotMatch(view(), /\.paths\b/);
  });

  it("asks showable before it draws Show it, with the library's own row keys", () => {
    const text = view();
    const asked = text.indexOf(".showable(");
    assert.ok(asked >= 0, "AddViews.swift never asks showable");
    assert.ok(asked < text.indexOf("LibraryWords.showIt"), "Show it is drawn before showable is asked");
    assert.match(text, /\.showable\(\w+, listed: /);
    assert.match(text, /model\.showIt\(/);
  });

  it("draws each line's control by the one rule studio-check's add-look prints", () => {
    const adding = code("Adding.swift");
    assert.match(adding, /enum AddControl: String \{\n    case choice, fixed, anyway, none\n\}/);
    assert.match(adding, /func control\(_ line: Int\) -> AddControl/);
    assert.match(adding, /func shownChoice\(_ line: Int\) -> AddHow\?/);
    const check = code(fileURLToPath(new URL("../studio-app/Check/main.swift", import.meta.url)));
    for (const [name, text] of [["AddViews.swift", view()], ["Check/main.swift", check]]) {
      assert.match(text, /\.control\(/, `${name} does not ask control`);
      assert.match(text, /\.shownChoice\(/, `${name} does not ask shownChoice`);
    }
    // A choice is drawn for each of Move and Copy, an Add it anyway box only on a duplicate's line, and its note under it.
    for (const want of ["case .choice", "case .fixed", "case .anyway", "case .none", "LibraryWords.move", "LibraryWords.copy", "LibraryWords.addAnyway", "model.setHow(line: ", "model.setAnyway(line: "]) {
      assert.ok(view().includes(want), `AddViews.swift has no ${want}`);
    }
  });

  it("draws a Copy that cannot be changed as its word alone, muted, with no box like a choice's (final review)", () => {
    const text = view();
    const how = text.slice(text.indexOf("private struct HowChoice"), text.indexOf("private struct FixedCopy"));
    const fixed = how.slice(how.indexOf("if fixed {"), how.indexOf("} else {"));
    assert.ok(fixed.length > 0, "HowChoice has no fixed branch");
    assert.match(fixed, /FixedCopy\(\)/);
    assert.doesNotMatch(fixed, /HowPart|SquareMark/);
    const mark = text.slice(text.indexOf("private struct FixedCopy"), text.indexOf("private struct HowPart"));
    assert.ok(mark.includes("Text(LibraryWords.copy)"), "the fixed Copy is not its word");
    assert.ok(mark.includes("foregroundColor(Brand.muted)"), "the fixed Copy is not muted");
    assert.doesNotMatch(mark, /SquareMark|Button\(|stroke\(/);
    // It still tells VoiceOver it is Copy, and chosen.
    assert.match(mark, /\.accessibilityAddTraits\(\.isSelected\)/);
  });

  it("draws Move and Copy as one square control of two parts, the chosen part filled (Jason, 18 Dec 2026)", () => {
    const text = view();
    const how = text.slice(text.indexOf("private struct HowChoice"), text.indexOf("private struct FixedCopy"));
    const choice = how.slice(how.indexOf("} else {"));
    assert.ok(choice.length > 0, "HowChoice has no choice branch");
    // The two parts sit side by side with no gap, a 1px rule between them and a 1px square frame round both, in the accent colour.
    assert.match(choice, /HStack\(spacing: 0\) \{\s*HowPart\(words: LibraryWords\.move, on: chosen == \.move, act: \{ model\.setHow\(line: line, \.move\) \}\)\s*Rectangle\(\)\.fill\(Brand\.primary\)\.frame\(width: 1\)\s*HowPart\(words: LibraryWords\.copy, on: chosen == \.copy, act: \{ model\.setHow\(line: line, \.copy\) \}\)\s*\}/);
    assert.match(choice, /\.overlay\(Rectangle\(\)\.stroke\(Brand\.primary, lineWidth: 1\)\)/);
    assert.doesNotMatch(choice, /SquareMark/);
    // Each part is a button whose ground is the accent and words the accent's own while chosen, else the sheet's ground and words.
    const part = text.slice(text.indexOf("private struct HowPart"), text.indexOf("private struct AnywayBox"));
    assert.ok(part.length > 0, "there is no HowPart");
    assert.match(part, /Button\(action: act\)/);
    assert.match(part, /\.foregroundColor\(on \? Brand\.onPrimary : Brand\.text\)/);
    assert.match(part, /\.background\(on \? Brand\.primary : Brand\.background\)/);
    assert.match(part, /\.font\(LibraryFont\.small\)/);
    assert.doesNotMatch(part, /SquareMark|stroke\(/);
    // VoiceOver still hears Move and Copy, and which is chosen.
    assert.match(part, /\.accessibilityLabel\(words\)/);
    assert.match(part, /\.accessibilityAddTraits\(on \? \.isSelected : \[\]\)/);
    // The square mark is now Add it anyway's box alone, always a tick.
    assert.doesNotMatch(text, /HowToggle|tick: false/);
    assert.match(text.slice(text.indexOf("private struct AnywayBox")), /SquareMark\(on: on\)/);
  });

  it("keys its lines by their index, never by their place, since a place can have two lines", () => {
    assert.match(view(), /ForEach\(Array\(sheet\.look\.lines\.indices\), id: \\\.self\)/);
    assert.doesNotMatch(view(), /id: \\\.(words|place|detail)\b/);
  });

  it("ends with the notes, Cancel and the Add button, which is the main one and off while nothing would be added", () => {
    const text = view();
    assert.match(text, /ForEach\(Array\(sheet\.notes\(\)\.enumerated\(\)\), id: \\\.offset\)/);
    assert.match(text, /LibraryWords\.cancel\)[\s\S]*model\.cancelSheet\(\)/);
    assert.match(text, /\.keyboardShortcut\(\.cancelAction\)/);
    assert.match(text, /sheet\.button[\s\S]*model\.startAdding\(\)[\s\S]*\.buttonStyle\(MainButtonStyle\(\)\)[\s\S]*\.disabled\(sheet\.count == 0 \|\| model\.quitting\)/);
  });

  it("is put up over the library while the model has a sheet, and its close is Cancel", () => {
    const views = code("LibraryViews.swift");
    const page = views.slice(views.indexOf("struct LibraryPage"), views.indexOf("\n}\n", views.indexOf("struct LibraryPage")));
    assert.match(page, /\.sheet\(isPresented: Binding\(get: \{ model\.addSheet != nil \}, set: \{ if !\$0 \{ model\.cancelSheet\(\) \} \}\)\) \{\n\s*AddSheetView\(model: model\)/);
  });

  it("changes the sheet only through the model: a choice, Add it anyway, Show it, Cancel and Add", () => {
    const text = model();
    const setHow = member(text, "    func setHow(line: Int, _ how: AddHow)");
    assert.match(setHow, /control\(line\) == \.choice/);
    const setAnyway = member(text, "    func setAnyway(line: Int, _ on: Bool)");
    assert.match(setAnyway, /control\(line\) == \.anyway/);
    // Show it adds nothing: it closes the sheet and chooses the video in All, or in Archived (viewShowing).
    const showIt = member(text, "    func showIt(_ key: String)");
    assert.match(showIt, /addSheet = nil/);
    assert.match(showIt, /choose\(view: viewShowing\(key, in: libraryState\.list\)\)/);
    assert.match(showIt, /chosenKey = key/);
    // All shows only what Find matches: the search is cleared first, so that the video's row is there to be chosen.
    assert.ok(showIt.indexOf('search = ""') >= 0 && showIt.indexOf('search = ""') < showIt.indexOf("chosenKey = key"), "Show it leaves the search");
    assert.doesNotMatch(showIt, /AddClient|request\(\)|startAdding/);
    assert.match(member(text, "    func cancelSheet()"), /addSheet = nil/);
    // Add closes the sheet and runs add.js add with the sheet's request, routed as look is: at once, or, while one runs, at its end
    // (Task 16), through startAdd either way.
    const start = `${member(text, "    func startAdding()")}\n${member(text, "    private func startAdd(")}`;
    assert.match(start, /sheet\.count > 0/);
    assert.match(start, /\.request\(\)/);
    assert.match(start, /addCommand\(app: app, dev: onDevMac, checkout: checkout, verb: \.add\)/);
    assert.match(start, /AddClient\(command: /);
    assert.match(start, /addSheet = nil/);
    assert.match(start, /\.start\(request: /);
  });
});

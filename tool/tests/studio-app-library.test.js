// The library window's logic that needs no screen, from tool/studio-app/Sources/Library.swift, asked through studio-check (library window
// design 5.1-5.4, plan Task 17): what one line of `edit.js library` shows, the commands the window may run from a row, a command's --json
// reply, when the window looks again, and the window's own words, each held to the approval list, tests/fixtures/library-words.json.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUNNABLE } from "../library.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/library/", import.meta.url));
const LIBRARY_SWIFT = fileURLToPath(new URL("../studio-app/Sources/Library.swift", import.meta.url));
const APPROVAL = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/library-words.json", import.meta.url)), "utf8"));

/** A fixture as the one line `edit.js library` prints. */
const lineOf = (name) => JSON.stringify(JSON.parse(readFileSync(join(FIXTURES, name), "utf8")));

/** studio-check's answer to `command` with stdin `input`, which must have ended with 0. */
function ask(command, input = "", args = []) {
  const ran = check(command, args, { input });
  assert.equal(ran.status, 0, `studio-check ${command} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

/** What the window shows after reading `lines` in turn. */
const shown = (...lines) => ask("library", lines.map((line) => `${line}\n`).join(""));

const LAYOUT_A_VIEWS = [
  { id: "waiting", words: "Waiting on you", count: 3 },
  { id: "progress", words: "In progress", count: 4 },
  { id: "handed", words: "Handed off", count: 38 },
  { id: "planned", words: "Planned", count: 2 },
  { id: "sessions", words: "Sessions", count: 5 },
  { id: "left", words: "Left alone", count: 6 },
  { id: "all", words: "All", count: 58 },
  { id: "mac:sallie-s-laptop", words: "This Mac", count: 9 },
  { id: "mac:mac-studio", words: "Mac Studio", count: 4 },
];

const LAYOUT_A_ROWS = [
  { name: "Video of 14 Dec, 10:42 (Mac Studio)", line: "Needs your answer · 12 min", button: "Answer…" },
  { name: "Spring offer", line: "Check spellings · raw video", button: "Check spellings" },
  { name: "Holiday hours", line: "Exported · found in Downloads · short video", button: "Hand it off…" },
  { name: "Pricing your first offer", line: "In HyperFrames · main + 2 Reels", button: "Open in HyperFrames" },
  { name: "Session, 2026-12-12", line: "Claude is reading · 52 min", button: null },
];

/** The rows as the tests compare them: name, line and button. */
const rowsOf = (answer) => answer.rows.map(({ name, line, button }) => ({ name, line, button }));

/** Each line of `text` with every marker, `<n>` or `\(gb)`, made one mark, so a list line and a Swift literal compare part by part. */
const marked = (text) => text.replace(/<[^<>]+>/g, "<>");
const markedSwift = (text) => text.replace(/\\\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "<>");

/** The string literals of Library.swift's `enum LibraryWords`, comments left out, each with its interpolations made one mark. */
function libraryWordsLiterals() {
  const source = readFileSync(LIBRARY_SWIFT, "utf8");
  const start = source.indexOf("enum LibraryWords {");
  assert.ok(start >= 0, "Library.swift has enum LibraryWords");
  // The enum ends at the first line that is a brace alone.
  const end = source.indexOf("\n}\n", start);
  assert.ok(end > start, "enum LibraryWords ends");
  const body = source
    .slice(start, end)
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  return [...body.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => markedSwift(m[1]));
}

describe("the library line", { skip: noChecker }, () => {
  before(() => {
    if (!noChecker) checkerPath();
  });

  it("draws layout A's views, rows and foot", () => {
    const answer = shown(lineOf("layout-a.json"));
    assert.equal(answer.screen, "library");
    assert.deepEqual(answer.views, LAYOUT_A_VIEWS);
    assert.deepEqual(rowsOf(answer), LAYOUT_A_ROWS);
    assert.deepEqual(answer.foot, { left: "This Mac: 212 GB free · Studio 1.5.0", notice: null });
    // Nothing waits in the drop folder, so the box offers to open it.
    assert.deepEqual(answer.drop, { words: "Add videos: open your drop folder", offer: true });
    assert.deepEqual(answer.refused, []);
  });

  it("says how many wait in the drop folder instead of offering it, and offers nothing when the folder could not be read", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const waiting = shown(JSON.stringify({ ...layout, drop: { waiting: 2, words: "2 videos are waiting in your drop folder." } }));
    assert.deepEqual(waiting.drop, { words: "2 videos are waiting in your drop folder.", offer: false });
    const unread = shown(JSON.stringify({ ...layout, drop: { waiting: null, words: "" } }));
    assert.deepEqual(unread.drop, { words: null, offer: false });
  });

  it("gives the foot the first of the line's notes while the window has none of its own", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const answer = shown(JSON.stringify({ ...layout, notes: ["The import couldn't open Downloads.", "A second note"] }));
    assert.equal(answer.foot.notice, "The import couldn't open Downloads.");
  });

  it("keeps the last list on an error line and says its words in the foot", () => {
    const answer = shown(lineOf("layout-a.json"), lineOf("error.json"));
    assert.equal(answer.screen, "error");
    assert.deepEqual(answer.views, LAYOUT_A_VIEWS);
    assert.deepEqual(rowsOf(answer), LAYOUT_A_ROWS);
    assert.equal(answer.foot.notice, "Studio can't reach your Dropbox folder.");
    assert.equal(answer.foot.left, "This Mac: 212 GB free · Studio 1.5.0");
    // With no list yet, the error's words still show, over no rows.
    const first = shown(lineOf("error.json"));
    assert.equal(first.screen, "error");
    assert.deepEqual(first.rows, []);
    assert.equal(first.foot.notice, "Studio can't reach your Dropbox folder.");
    // An error nobody foresaw gives only its code, which the window never shows: the foot says when the list is from.
    const unforeseen = shown(lineOf("layout-a.json"), JSON.stringify({ library: 1, error: { code: "internal" } }));
    assert.equal(unforeseen.screen, "error");
    assert.equal(unforeseen.foot.notice, "Couldn't look again: this list is from 10:42.");
  });

  it("keeps the last list on a line it cannot read and says when that list is from", () => {
    for (const bad of ["not json", "[1,2]", JSON.stringify({ library: "one" }), JSON.stringify({ library: 1, views: "many", videos: [] })]) {
      const answer = shown(lineOf("layout-a.json"), bad);
      assert.equal(answer.screen, "garbled", bad);
      assert.deepEqual(rowsOf(answer), LAYOUT_A_ROWS, bad);
      assert.equal(answer.foot.notice, "Couldn't look again: this list is from 10:42.", bad);
    }
    // A good line after it clears the notice.
    const again = shown(lineOf("layout-a.json"), "not json", lineOf("layout-a.json"));
    assert.equal(again.screen, "library");
    assert.equal(again.foot.notice, null);
  });

  it("says the shape line for a shape it does not know, and shows the fields it knows", () => {
    const answer = shown(lineOf("shape-2.json"));
    assert.equal(answer.screen, "shape");
    assert.equal(answer.foot.notice, "This window and Studio's checkout differ: some details may not show.");
    assert.equal(answer.foot.left, "This Mac: 1500 GB free · Studio 1.6.0");
    // A view with no id is left out; one with no count is kept without one.
    assert.deepEqual(answer.views, [
      { id: "waiting", words: "Waiting on you", count: 1 },
      { id: "archived", words: "Archived", count: null },
    ]);
    // A row with no name is left out; one with no line is kept with none.
    assert.deepEqual(rowsOf(answer), [
      { name: "Winter workshop", line: "Ready to edit · raw video", button: "Talk to Claude" },
      { name: "A row with no line", line: "", button: null },
    ]);
    assert.deepEqual(answer.drop, { words: "2 videos are waiting in your drop folder.", offer: false });
    // The same rows in shape 1, with a row that has no name, cannot be read whole.
    const strict = shown(JSON.stringify({ ...JSON.parse(lineOf("shape-2.json")), library: 1 }));
    assert.equal(strict.screen, "garbled");
  });

  it("refuses a command not on the list", () => {
    const answer = shown(lineOf("not-allowed.json"));
    assert.equal(answer.screen, "library");
    assert.deepEqual(answer.refused, [
      ["free", "x"],
      ["which", "y", "--json"],
      ["guide", "drop", "zoom", "--json"],
      ["reveal", "y", "notes", "--json"],
      ["trash", "y", "--json"],
      ["app", "-y", "--json"],
      ["app", "y", "reel", "0", "--json"],
    ]);
    // The refused button is gone; the allowed one stays.
    assert.deepEqual(rowsOf(answer), [
      { name: "Spring offer", line: "Exported · raw video", button: null },
      { name: "Holiday hours", line: "Exported · short video", button: "Open in HyperFrames" },
    ]);
    const kept = answer.rows[1].runs;
    assert.deepEqual(kept, [
      ["app", "y", "--json"],
      ["which", "y", "--copy-only", "--json"],
      ["reveal", "y", "original", "--json"],
      ["app", "y", "reel", "2", "--json"],
    ]);
  });

  it("never shows ZZCLIENTZZ from the gated fixture", () => {
    const ran = check("library", [], { input: `${lineOf("gated.json")}\n` });
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(ran.stdout.includes("ZZCLIENTZZ"), false, ran.stdout);
    const [session, holiday] = ran.json.rows;
    // The session shows its label, its stage and its Play, and no Show in Finder, HYPERFRAMES or REEL KIT.
    assert.ok(session.words.includes("Session, 2026-12-12"));
    assert.ok(session.words.includes("Claude is reading"));
    assert.deepEqual(session.runs, [["which", "s20261212-1000-e5", "--copy-only", "--json"]]);
    // A video that is not gated keeps its projects, its Reel Kit and its Show in Finder.
    assert.ok(holiday.words.includes("Main video, exported 15 Dec"));
    assert.ok(holiday.words.includes("Reel Kit edit: storyboard ready"));
    assert.deepEqual(holiday.runs, [
      ["reveal", "v20261212-1530-c3", "recording", "--json"],
      ["app", "v20261212-1530-c3", "--json"],
    ]);
  });

  describe("a 300-row line", () => {
    let folder;
    let file;
    before(() => {
      folder = mkdtempSync(join(tmpdir(), "brimm-library-300-"));
      file = join(folder, "three-hundred.json");
      const layout = JSON.parse(lineOf("layout-a.json"));
      const template = layout.videos[2];
      const videos = Array.from({ length: 300 }, (_, i) => {
        const id = `v20261201-${String(i).padStart(4, "0")}-z${i}`;
        return {
          ...template,
          id,
          key: id,
          name: `Made-up video number ${i + 1}`,
          next: { text: `${template.next.text} `.repeat(14).trim(), after: "Then BRIMM Ops takes it from there, and Sallie approves each post." },
          trail: ["Imported", "Answered", "Read", "Named", "In HyperFrames", "Exported", "Handed off"].map((words, n) => ({ words, state: n < 5 ? "done" : n === 5 ? "now" : "later" })),
          actions: template.actions.map((a) => ({ ...a, run: a.run.map((w) => (w === template.id ? id : w)) })),
          files: [...template.files, ...template.files].map((f) => ({ ...f, actions: [] })),
          projects: template.projects.map((p) => ({ ...p, action: { ...p.action, run: ["app", id, "--json"] } })),
        };
      });
      writeFileSync(file, `${JSON.stringify({ ...layout, videos })}\n`);
    });
    after(() => rmSync(folder, { recursive: true, force: true }));

    it("reads a 300-row line near 1 MB whole and decodes it", () => {
      const bytes = readFileSync(file);
      assert.ok(bytes.length > 900000 && bytes.length < 1200000, `the line is ${bytes.length} bytes`);
      const ran = check("run", ["/bin/cat", file]);
      assert.equal(ran.status, 0, ran.stderr);
      assert.equal(ran.json.status, 0);
      assert.ok(Buffer.from(ran.json.out, "utf8").equals(bytes), "runToEnd read the line byte for byte");
      const answer = shown(ran.json.out.trimEnd());
      assert.equal(answer.screen, "library");
      assert.equal(answer.rows.length, 300);
      assert.equal(answer.rows[299].name, "Made-up video number 300");
      assert.deepEqual(answer.refused, []);
    });
  });
});

describe("the commands the window may run", { skip: noChecker }, () => {
  it("allows exactly library.js RUNNABLE", () => {
    assert.deepEqual(ask("library-allowed"), RUNNABLE.map((form) => [...form]));
  });
});

describe("a command's --json reply", { skip: noChecker }, () => {
  it("reads a command's reply, and nothing that is not one", () => {
    const read = (line) => ask("json-reply", `${line}\n`);
    assert.deepEqual(read(JSON.stringify({ ok: true, code: 0, words: ["Shown in Finder."], ask: null })), { ok: true, code: 0, words: ["Shown in Finder."], ask: false });
    assert.deepEqual(read(JSON.stringify({ ok: false, code: 1, words: [], ask: { question: "What should this video be called?" } })), { ok: false, code: 1, words: [], ask: true });
    assert.deepEqual(read(JSON.stringify({ ok: true, code: 0, words: [] })), { ok: true, code: 0, words: [], ask: false });
    for (const bad of ["not json", JSON.stringify({ ok: "yes", code: 0, words: [] }), JSON.stringify({ ok: true, words: [] }), JSON.stringify({ ok: true, code: 0, words: "Done" }), JSON.stringify({ ok: true, code: 0, words: [], ask: "please" })]) {
      assert.equal(read(bad), null, bad);
    }
  });
});

describe("when the window looks again", { skip: noChecker }, () => {
  /** The clock's answers to each `due` of `steps`, each step "<what> <seconds>". */
  const dueAnswers = (...steps) => ask("library-clock", steps.map((s) => `${s}\n`).join(""));

  it("runs at most once in 2 s, never twice at once, once more after events, on coming to the front, and at 60 s", () => {
    assert.deepEqual(
      dueAnswers(
        "due 0", // the first look, as the window opens
        "started 0",
        "due 0.5", // never twice at once
        "event 0.6",
        "event 0.8",
        "finished 1",
        "due 1.5", // at most once in 2 s
        "due 2", // once more, for the events during the run
        "started 2",
        "finished 2.3",
        "due 3", // nothing has changed
        "event 3",
        "due 3.5", // 2 s since the last
        "due 4",
        "started 4",
        "finished 4.2",
        "front 5",
        "due 5", // coming to the front, with the same spacing
        "due 6",
        "started 6",
        "finished 6.1",
        "due 65.9",
        "due 66", // every 60 s
        "started 66",
        "front 67",
        "event 68",
        "due 69", // still running
        "finished 70",
        "due 70", // one more, for both
        "started 70",
        "finished 71",
        "due 72"
      ),
      [true, false, false, true, false, false, true, false, true, false, true, false, true, false]
    );
  });
});

describe("the window's words", () => {
  it("holds every window line to the approval list", () => {
    const window = APPROVAL.window;
    assert.ok(Array.isArray(window) && window.length > 0, "the approval list has the window's lines");
    const literals = new Set(libraryWordsLiterals());
    const listed = new Set(window.map(marked));
    // Each listed line is in LibraryWords, an interpolated one part by part.
    for (const line of window) assert.ok(literals.has(marked(line)), `"${line}" is in Library.swift's LibraryWords`);
    // And each of LibraryWords' lines is on the list.
    for (const literal of literals) assert.ok(listed.has(literal), `LibraryWords' "${literal}" is on the approval list`);
    for (const line of ["Find a video", "Studio Status…", "Next: ", "This Mac: <n> GB free · Studio <v>", "Couldn't look again: this list is from <time>."]) {
      assert.ok(window.includes(line), line);
    }
  });
});

const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const swiftSource = (name) => readFileSync(join(SOURCES, name), "utf8");
/** `text` without its comments, so that only code is asked. */
const codeOf = (text) =>
  text
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
/** The text of `text` from `start` to the next line that is a brace alone. */
function topLevel(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n}\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}
/** The text of `text` from `start`, a member of a type, to the next line that is its closing brace. */
function member(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n    }\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}

describe("the window's shell", () => {
  it("the library is 1200 × 760, at least 980 × 620, resizable, its frame saved as Library", { skip: noChecker }, () => {
    assert.deepEqual(ask("window-size", "", ["library"]), {
      width: 1200,
      height: 760,
      minWidth: 980,
      minHeight: 620,
      resizable: true,
      autosave: "Library"
    });
  });

  it("every other screen keeps today's fixed 760 × 560, and saves no frame", { skip: noChecker }, () => {
    const fixed = { width: 760, height: 560, minWidth: 760, minHeight: 560, resizable: false, autosave: null };
    for (const screen of ["checking", "move", "refused", "setup", "repairing", "updating", "twoCopies", "status", "removed", "updates"]) {
      assert.deepEqual(ask("window-size", "", [screen]), fixed, screen);
    }
  });

  it("the title bar is see-through, so the Cream ground shows, and the search is never the system's rounded field", () => {
    const app = codeOf(swiftSource("AppDelegate.swift"));
    assert.match(app, /made\.titlebarAppearsTransparent = true/);
    for (const name of ["AppDelegate.swift", "LibraryWindow.swift"]) assert.doesNotMatch(swiftSource(name), /NSSearchField/, `${name} uses NSSearchField`);
    const window = codeOf(swiftSource("LibraryWindow.swift"));
    assert.match(window, /final class LibraryToolbar: NSObject, NSToolbarDelegate/);
    assert.match(window, /\.brandField\(\)/, "the search is a brandField");
    assert.match(window, /centeredItemIdentifiers/, "the centre is kept for L5");
    assert.match(window, /\.toolbarStyle = \.unified/);
    assert.match(window, /LibraryWords\.find\b/);
    assert.match(window, /LibraryWords\.addVideos\b[\s\S]*\.disabled\(true\)/, "+ Add videos is there and may not be used in L1");
    assert.match(window, /LibraryWords\.newIdea\b/);
  });

  it("the window takes its size, style and toolbar from windowSize at each screen, and RootView no longer fixes one size", () => {
    const app = codeOf(swiftSource("AppDelegate.swift"));
    const sink = app.slice(app.indexOf("model.$screen.sink"), app.indexOf("\n", app.indexOf("model.$screen.sink")));
    assert.match(sink, /screenChanged\(screen\)/);
    assert.match(member(app, "    private func screenChanged("), /windowSize\(screen: screen\)/);
    assert.match(app, /\.sizingOptions = \[\]/, "the window, not SwiftUI, sets its size");
    const root = topLevel(swiftSource("StatusViews.swift"), "struct RootView");
    assert.doesNotMatch(root, /\.frame\(width: 760, height: 560\)/);
    assert.match(root, /windowSize\(screen: model\.screen\)/);
    assert.match(root, /case \.library: LibraryPage\(model: model\)/);
  });

  it("Studio Status… shows the status, or a development Mac's refusal, with Back to the library", () => {
    const views = swiftSource("StatusViews.swift");
    for (const name of ["struct StatusPage", "struct RefusedPage"]) {
      const page = topLevel(views, name);
      assert.match(page, /if model\.fromLibrary \{[^}]*LibraryWords\.backToLibrary\) \{ model\.backToLibrary\(\) \}/, name);
    }
    const model = codeOf(swiftSource("AppModel.swift"));
    for (const name of ["func showStatus()", "func backToLibrary()", "var fromLibrary"]) assert.ok(model.includes(name), `AppModel.swift has ${name}`);
    assert.match(member(model, "    func showStatus()"), /guard screen == \.library/);
  });

  it("the menu has Studio Status…, Find a video (⌘F), New idea (⌘N) and Look again (⌘R), and coming to the front asks for a look", () => {
    const app = codeOf(swiftSource("AppDelegate.swift"));
    assert.match(app, /title: LibraryWords\.studioStatus/);
    assert.match(app, /title: LibraryWords\.find, action: [^\n]*keyEquivalent: "f"/);
    assert.match(app, /title: LibraryWords\.newIdea, action: [^\n]*keyEquivalent: "n"/);
    assert.match(app, /title: LibraryWords\.lookAgain, action: [^\n]*keyEquivalent: "r"/);
    assert.match(member(app, "    func applicationDidBecomeActive("), /model\.cameToFront\(\)/);
    assert.match(member(codeOf(swiftSource("AppModel.swift")), "    func cameToFront()"), /refresh\.front\(now: /);
  });
});

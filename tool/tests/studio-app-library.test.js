// The library window's logic that needs no screen, from tool/studio-app/Sources/Library.swift, asked through studio-check (library window
// design 5.1-5.4, plan Task 17): what one line of `edit.js library` shows, the commands the window may run from a row, a command's --json
// reply, when the window looks again, and the window's own words, each held to the approval list, tests/fixtures/library-words.json.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { editMain } from "../edit.js";
import { OTHER_PLACES, RUNNABLE } from "../library.js";
import { setup } from "./episodes.js";
import { manyVideos, timeLibrary } from "./library-world.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/library/", import.meta.url));
const SETTINGS_JS = fileURLToPath(new URL("../settings.js", import.meta.url));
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
  return [...body.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => markedSwift(m[1]).replace(/\\"/g, '"'));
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
    assert.deepEqual(answer.foot, { left: "This Mac: 212 GB free · Studio 1.5.0", notice: null, fault: false, update: null });
    // Nothing waits in the drop folder, so the box takes drops and offers Add videos.
    assert.deepEqual(answer.drop, { words: "Drop videos here", offer: true });
    assert.deepEqual(answer.refused, []);
  });

  it("says how many wait in the drop folder instead of offering it, and offers nothing when the folder could not be read", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const waiting = shown(JSON.stringify({ ...layout, drop: { waiting: 2, words: "2 videos are waiting in your drop folder." } }));
    assert.deepEqual(waiting.drop, { words: "2 videos are waiting in your drop folder.", offer: false });
    const unread = shown(JSON.stringify({ ...layout, drop: { waiting: null, words: "" } }));
    assert.deepEqual(unread.drop, { words: null, offer: false });
  });

  it("says in the foot that a new version is ready, with Restart to update, only while the line's update.ready is true (design 5.6)", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const update = { words: "A new version is ready", button: "Restart to update" };
    assert.deepEqual(shown(JSON.stringify({ ...layout, update: { ready: true } })).foot.update, update);
    assert.equal(shown(JSON.stringify({ ...layout, update: { ready: false } })).foot.update, null);
    assert.equal(shown(JSON.stringify({ ...layout, update: {} })).foot.update, null);
    // The Mac Studio, run from its checkout, never has the note or the button, whatever a line says.
    assert.equal(shown(JSON.stringify({ ...layout, dev: true, update: { ready: true } })).foot.update, null);
    // A failed look keeps the list it shows, and with it what the foot says of the update.
    assert.deepEqual(shown(JSON.stringify({ ...layout, update: { ready: true } }), lineOf("error.json")).foot.update, update);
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

  it("says its first look failed, with its mark, when an unforeseen error or a garbled line comes before any list", () => {
    // Design 5.2, "Errors": a failed look is always said in words. With no list yet there is no time to give, so the foot says the look
    // failed instead of nothing.
    for (const line of [JSON.stringify({ library: 1, error: { code: "internal" } }), JSON.stringify({ library: 1, error: { code: "internal", words: "" } }), "not json", JSON.stringify({ library: 1, views: "many", videos: [] })]) {
      const answer = shown(line);
      assert.deepEqual(answer.rows, [], line);
      assert.equal(answer.foot.notice, "Couldn't look at your videos just now.", line);
      assert.equal(answer.foot.fault, true, line);
    }
    // A good line after it clears the notice.
    const again = shown("not json", lineOf("layout-a.json"));
    assert.equal(again.screen, "library");
    assert.equal(again.foot.notice, null);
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
    // The fixture is the Mac Studio, run from its checkout: the foot names the checkout's commit (design 5.5).
    assert.equal(answer.foot.left, "Mac Studio · checkout 987decd0");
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

describe("from edit.js library to the window, end to end", { skip: noChecker }, () => {
  it("edit.js library over the made-up world, piped into studio-check library, draws the library with every row and refuses nothing", async () => {
    const t = setup();
    try {
      manyVideos(t, 30);
      // `edit.js library` as the window runs it, with the stand-ins the library's tests use (library-world.js timeLibrary): its one line,
      // as it prints it.
      const { code, said, line } = await timeLibrary(t);
      assert.deepEqual([code, said.length], [0, 1], said.slice(0, 3).join(" | "));
      assert.ok(line && Array.isArray(line.videos) && line.videos.length > 0, said[0]);
      const ran = check("library", ["--view", "all"], { input: `${said[0]}\n` });
      assert.equal(ran.status, 0, ran.stderr);
      assert.equal(ran.json.screen, "library");
      assert.equal(ran.json.rows.length, line.videos.length);
      assert.deepEqual(ran.json.rows.map((row) => row.name), line.videos.map((row) => row.name));
      assert.deepEqual(ran.json.views.map((view) => [view.id, view.count]), line.views.map((view) => [view.id, view.count]));
      assert.deepEqual(ran.json.refused, []);
      assert.equal(ran.json.foot.update, null);
    } finally {
      t.done();
    }
  });
});

describe("the commands the window may run", { skip: noChecker }, () => {
  it("allows exactly library.js RUNNABLE", () => {
    assert.deepEqual(ask("library-allowed"), RUNNABLE.map((form) => [...form]));
  });
});

/** The line settings.js show says of where Studio runs from (settings.test.js pins it), for a checkout at `path`. */
const runFrom = (path) => `  BRIMM Video Studio, run from:  ${path}`;
/** A show as settings.js says it, with the run-from line among the others. */
const showWith = (path) => [
  "This Mac's settings, in /Users/jason/Library/Application Support/BRIMM Video/settings.json:",
  "  This Mac:  Mac Studio",
  "  BRIMM Video:  /Users/jason/Library/CloudStorage/Dropbox/BRIMM Video",
  runFrom(path),
  "  Work folder:  /Users/jason/BRIMM Video Work",
].join("\n") + "\n";

describe("the Mac Studio's routing (design 5.5)", { skip: noChecker }, () => {
  const APP = "/Applications/BRIMM Video Studio.app";
  const NODE = `${APP}/Contents/Resources/node/bin/node`;
  const CHECKOUT = "/Users/jason/Claude Code/brimm-video-studio";

  it("reads the checkout from settings.js show's run-from line, and nothing else", () => {
    assert.equal(ask("checkout-of", showWith(CHECKOUT)), CHECKOUT);
    assert.equal(ask("checkout-of", `${runFrom(CHECKOUT)}\n`), CHECKOUT);
    // A path that is not whole, no path, no such line, an empty show, or the words of another line: no checkout.
    for (const bad of [showWith("Claude Code/brimm-video-studio"), showWith("~/Claude Code/brimm-video-studio"), showWith(""), `${runFrom("")}\n`, "", "This Mac is not set up for episodes yet. Jason runs install.sh --machine on it.\n", `  Work folder:  ${CHECKOUT}\n`, `BRIMM Video Studio, run from:  ${CHECKOUT}\n`]) {
      assert.equal(ask("checkout-of", bad), null, JSON.stringify(bad));
    }
  });

  it("reads the checkout from what settings.js show itself prints on a dev Mac", () => {
    const home = mkdtempSync(join(tmpdir(), "brimm-show-"));
    try {
      const settings = (...argv) => spawnSync(process.execPath, [SETTINGS_JS, ...argv], { encoding: "utf8", env: { HOME: home, PATH: process.env.PATH } });
      const written = settings("write", "--machine", "Mac Studio", "--root", join(home, "BRIMM Video"), "--checkout", CHECKOUT, "--mode", "dev");
      assert.equal(written.status, 0, written.stdout + written.stderr);
      const shown = settings("show");
      assert.equal(shown.status, 0, shown.stdout + shown.stderr);
      assert.equal(ask("checkout-of", shown.stdout), CHECKOUT);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("runs edit.js from the checkout with the app's own node on the development Mac, nothing there while its checkout is unknown, and the app's own edit.js on a laptop", () => {
    const words = ["which", "v20261212-1530-c3", "--copy-only", "--json"];
    assert.deepEqual(ask("studio-command", "", [APP, "dev", CHECKOUT, ...words]), { program: NODE, arguments: [`${CHECKOUT}/tool/edit.js`, ...words] });
    assert.deepEqual(ask("studio-command", "", [APP, "dev", CHECKOUT, "library"]), { program: NODE, arguments: [`${CHECKOUT}/tool/edit.js`, "library"] });
    const own = { program: NODE, arguments: [`${APP}/Contents/Resources/Studio/tool/edit.js`, "library"] };
    assert.deepEqual(ask("studio-command", "", [APP, "laptop", "none", "library"]), own);
    // On the development Mac, while its checkout is not known, nothing runs: never the app's own copy there (design 5.5), for a look,
    // a row's button, a place's listing or its Open.
    for (const run of [["library"], words, ["app", "v20261212-1530-c3", "--json"], ["library", "places", "tests"], ["library", "places", "hyperframes", "open", "k1", "--json"], ["guide", "drop", "--json"]]) {
      assert.equal(ask("studio-command", "", [APP, "dev", "none", ...run]), null, run.join(" "));
    }
    // A checkout that is not a whole path is no checkout: on the development Mac, nothing runs; on a laptop, its own copy.
    assert.equal(ask("studio-command", "", [APP, "dev", "Claude Code/brimm-video-studio", "library"]), null);
    assert.deepEqual(ask("studio-command", "", [APP, "laptop", "Claude Code/brimm-video-studio", "library"]), own);
    // A laptop never learns a checkout, and runs its own copy whatever it is given.
    assert.deepEqual(ask("studio-command", "", [APP, "laptop", CHECKOUT, "library"]), own);
    // An app the engine could not run from gives no command, checkout or none.
    assert.equal(ask("studio-command", "", ["/Volumes/a:b/BRIMM Video Studio.app", "dev", CHECKOUT, "library"]), null);
    assert.equal(ask("studio-command", "", ["Applications/BRIMM Video Studio.app", "laptop", "none", "library"]), null);
  });

  it("the window runs every edit.js command through studioCommand, and asks settings.js show for the checkout only on the development Mac", () => {
    const model = readFileSync(fileURLToPath(new URL("../studio-app/Sources/AppModel.swift", import.meta.url)), "utf8")
      .split("\n").filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("///")).join("\n");
    assert.equal(model.includes('script: "edit.js"'), false, "no edit.js command is made but by studioCommand");
    assert.equal((model.match(/studioCommand\(/g) || []).length >= 4, true, "the look, a row's run, a place's list and the look's learned checkout");
    // The checkout is learned on the Mac the dev refusal leads to the library on (Flow.swift), and only there: asked again at each
    // look until it is known, so that one failed show never leaves the window on the app's own copy for the rest of its session.
    assert.match(model, /private var onDevMac: Bool \{ state\.failure\?\.code == "dev" \}/);
    assert.match(model, /let learn = dev && checkout == nil/);
    // Every command the window runs is made knowing whether this is the development Mac, so that none falls back to the app's own copy
    // there; and the look has no fallback of its own.
    const calls = model.match(/studioCommand\([^)]*\)/g) || [];
    assert.equal(calls.length >= 4, true);
    for (const call of calls) assert.match(call, /dev: (dev|onDevMac),/, call);
    assert.equal(/\?\? own/.test(model), false, "no look falls back to the app's own copy");
    // A look that could not learn the checkout runs nothing, and the foot says the look failed, in its approved words.
    assert.match(model, /self\.libraryState\.lookFailed\(\)/);
    assert.equal(model.includes("checkoutAsked"), false, "nothing marks the checkout asked before it is known");
    assert.equal((model.match(/learnedCheckout\(app: app,/g) || []).length, 1, "settings.js show is asked from one place");
    // A show that did not give the checkout is logged, with its exit status only.
    assert.match(model, /LibraryLog\.unlearned\(status: /);
    // The log says what is so: on the development Mac, nothing runs until the checkout is known, never the app's own copy.
    const log = codeOf(swiftSource("LibraryWindow.swift"));
    assert.match(log, /"checkout not learned: nothing runs, exit \\\(status, privacy: \.public\)"/);
    assert.doesNotMatch(log, /own copy runs/);
    assert.match(model, /toolCommand\(app: app, script: "settings\.js", arguments: \["show"\]\)/);
  });

  it("says the checkout's commit in the foot on the Mac Studio, and the laptop's words on any other Mac", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const devLine = (commit) => JSON.stringify({ ...layout, mac: "Mac Studio", dev: true, studio: { version: "", build: 0, commit } });
    assert.equal(shown(devLine("987decd0")).foot.left, "Mac Studio · checkout 987decd0");
    // A dev Mac whose commit git did not say: no left words, never "checkout null" or a laptop's line with no version.
    assert.equal(shown(devLine(null)).foot.left, null);
    assert.equal(shown(devLine("")).foot.left, null);
    // A laptop with a commit in its line still says its free space and version.
    assert.equal(shown(JSON.stringify({ ...layout, studio: { ...layout.studio, commit: "987decd0" } })).foot.left, "This Mac: 212 GB free · Studio 1.5.0");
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

/** The clock's answer to each `due` (or `due-hidden`, the window not seen) among `steps`. */
const dueAnswersOf = (...steps) => ask("library-clock", steps.map((s) => `${s}\n`).join(""));

describe("when the window looks again", { skip: noChecker }, () => {
  /** The clock's answers to each `due` of `steps`, each step "<what> <seconds>". */
  const dueAnswers = dueAnswersOf;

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
    // L2's lines (plan Task 12): the box, the Add sheet, the rows' Stop, the Videos menu and a quit during a copy, each also pending.
    const added = [
      "Drop videos here",
      "Add 1 video",
      "Add <n> videos",
      "Move",
      "Copy",
      "Cancel",
      "Show it",
      "Add it anyway",
      "Drag the video from Finder, or save it first.",
      "Stop adding",
      "Add videos…",
      "Studio is still adding videos.",
      "Stop now and the copy that isn't finished is removed, or quit once adding is done.",
      "Stop and quit",
      "Quit when done",
      // A row still running when its run ends (plan ruling F11, Task 16): add's line, said by the window too.
      "Stopped.",
      // Jason's L2b answers (18 Dec 2026): a row add.js has not reached yet, and Stop on the running Add's rows.
      "Waiting to be added",
      "Stop all adding"
    ];
    for (const line of added) {
      assert.ok(window.includes(line), line);
    }
    // A run of add.js add that ends with no done when she stopped nothing (final review, swift-add-end-words): the lock still held,
    // or add.js that could not start or threw. The window's own lines, approved by Jason (18 Dec 2026).
    for (const line of ["Another add is still finishing. Try again in a moment.", "Couldn't add this video. Ask Jason."]) {
      assert.ok(window.includes(line), line);
    }
    // A look that cannot run, or says nothing the window can read, is said in add.js's own line (Task 14), as add's.
    assert.ok(window.includes("Couldn't look at these videos. Ask Jason."));
    assert.ok(APPROVAL.add.includes("Couldn't look at these videos. Ask Jason."));
    // L4b's own (plan L4b, Task 1): a files job's Stop, the folder picker's button, and a script that ended with no last line.
    for (const line of ["Stop", "Copy here", "That didn't finish. Ask Jason."]) assert.ok(window.includes(line), line);
    // A line that awaits Jason's word is a line of some section, word for word; add's he approved (18 Dec 2026) are not pending again.
    const sectioned = new Set(Object.entries(APPROVAL).filter(([key]) => key !== "status" && key !== "pending").flatMap(([, section]) => (Array.isArray(section) ? section : Object.values(section))));
    for (const line of APPROVAL.pending) {
      assert.ok(sectioned.has(line), `"${line}" is in some section`);
      assert.ok(!APPROVAL.add.includes(line), `"${line}" is no add line`);
    }
    // "Drop videos here" retires the box's old line.
    assert.ok(!window.includes("Add videos: open your drop folder"));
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
    // The Library | Chat switch is the centre item only where the chat is offered: an empty item is never made, since it draws its
    // own glass on macOS 26 and later.
    assert.match(window, /chat \? \[\.flexibleSpace, pane, \.flexibleSpace, search, add, newIdea\] : \[\.flexibleSpace, search, add, newIdea\]/);
    assert.match(window, /if model\.chatOn \{\s*toolbar\.centeredItemIdentifiers = \[LibraryToolbar\.pane\]/);
    assert.doesNotMatch(window, /library\.centre/);
    assert.match(window, /\.toolbarStyle = \.unified/);
    assert.match(window, /LibraryWords\.find\b/);
    // + Add videos opens the Open panel from L2 (library window design 5.9).
    const add = window.slice(window.indexOf("case LibraryToolbar.add:"), window.indexOf("case LibraryToolbar.newIdea:"));
    assert.match(add, /LibraryWords\.addVideos\b/);
    assert.doesNotMatch(add, /\.disabled\(true\)/, "+ Add videos may be used");
    assert.match(add, /model\.addVideos\(\)/, "+ Add videos opens the Open panel");
    assert.match(window, /LibraryWords\.newIdea\b/);
  });

  it("the title bar's items draw no shared glass behind them on macOS 26 and later, so the title bar stays square and on its ground", () => {
    const window = codeOf(swiftSource("LibraryWindow.swift"));
    const made = window.slice(window.indexOf("func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier"), window.indexOf("func focusSearch("));
    assert.match(made, /if #available\(macOS 26, \*\) \{\s*item\.isBordered = false\s*\}/, "each item is unbordered on macOS 26 and later");
    // Set once for every item the toolbar makes, before the switch gives it its view.
    assert.ok(made.indexOf("item.isBordered = false") < made.indexOf("switch itemIdentifier"), "set for every item");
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
    // Add videos… (⌘O) is in the Videos menu, on the library only, and opens the same panel as + Add videos.
    assert.match(app, /title: LibraryWords\.addVideosMenu, action: #selector\(addVideosChosen\(_:\)\), keyEquivalent: "o"/);
    assert.match(app, /videos\.addItem\(choices\.addVideos\)/);
    assert.match(member(app, "    func validateMenuItem("), /#selector\(addVideosChosen\(_:\)\)[^\n]*\n\s*return model\.screen == \.library/);
    assert.match(app, /@objc private func addVideosChosen\(_ sender: Any\?\) \{ model\.addVideos\(\) \}/);
    assert.match(member(app, "    func applicationDidBecomeActive("), /model\.cameToFront\(\)/);
    assert.match(member(codeOf(swiftSource("AppModel.swift")), "    func cameToFront()"), /refresh\.front\(now: /);
  });
});

// --- L2 Task 14: the ways in (library window design 5.9) ---

describe("the ways in: the window, the box, the Dock icon and ⌘O", () => {
  /** The text of `text` from `start` to the brace that closes the block it opens. */
  function block(text, start) {
    const at = text.indexOf(start);
    assert.ok(at >= 0, `there is no ${start}`);
    let depth = 0;
    for (let i = text.indexOf("{", at); i < text.length; i += 1) {
      if (text[i] === "{") depth += 1;
      else if (text[i] === "}" && (depth -= 1) === 0) return text.slice(at, i + 1);
    }
    return text.slice(at);
  }

  it("+ Add videos and ⌘O open an Open panel of movies only, several at once, whose paths are a drop", () => {
    const model = codeOf(swiftSource("AppModel.swift"));
    const add = block(model, "    func addVideos()");
    for (const words of ["NSOpenPanel()", "canChooseFiles = true", "canChooseDirectories = false", "allowsMultipleSelection = true", "allowedContentTypes = [.movie]", "dropped("]) {
      assert.ok(add.includes(words), `addVideos has no ${words}`);
    }
    assert.match(add, /guard screen == \.library/);
  });

  it("a file dropped on the Dock icon is a drop, and the links still go through urlAction", () => {
    const app = codeOf(swiftSource("AppDelegate.swift"));
    const open = block(app, "    func application(_ application: NSApplication, open urls: [URL])");
    assert.match(open, /isFileURL/);
    assert.match(open, /model\.dropped\(/);
    assert.match(open, /for url in urls where urlAction\(url\.absoluteString\) == "check-for-updates"/);
  });

  it("a drop waits until the library can look at it, and is looked at once it can", () => {
    const model = codeOf(swiftSource("AppModel.swift"));
    const dropped = block(model, "    func dropped(_ paths: [String])");
    const ready = dropped.indexOf("dropReady(");
    assert.ok(ready >= 0, "dropped never asks dropReady");
    assert.ok(ready < dropped.indexOf("addCommand("), "dropped makes add.js's command before it asks dropReady");
    assert.match(dropped, /pendingDrops/);
    assert.match(dropped, /verb: \.look/);
    assert.match(dropped, /AddClient\(/);
    assert.match(dropped, /readAddLook\(/);
    assert.match(dropped, /libraryState\.said\(/);
    assert.match(dropped, /LibraryWords\.lookFailed/);
    // A drop during a look waits too (the plan's ruling F21): a look is the sheet's first half.
    assert.match(model, /sheetOpen: addSheet != nil \|\| /);
    assert.match(model, /@Published private\(set\) var addSheet: AddSheet\?/);
    const flush = block(model, "    func flushDrops()");
    assert.ok(flush.indexOf("dropReady(") >= 0 && flush.indexOf("dropReady(") < flush.indexOf("dropped("), "flushDrops gives the drops on before it asks dropReady");
    // Where a drop may become lookable: a new screen, the checkout learned, and the end of a look or a sheet.
    assert.match(block(codeOf(swiftSource("AppDelegate.swift")), "    private func screenChanged("), /model\.flushDrops\(\)/);
    assert.match(block(model, "if learn {"), /flushDrops\(\)/);
    assert.match(block(model, "    func promised()"), /libraryState\.said\(LibraryWords\.promised\)/);
    // AppModel starts no process of its own: add.js is AddClient's.
    assert.doesNotMatch(model, /Process\(\)/);
  });

  it("the whole window and the sidebar box take drops, files only, and the box's click opens Add videos, never the drop folder", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    assert.match(topLevel(views, "struct LibraryPage"), /\.onDrop\(of: /);
    assert.match(views, /NSFilePromiseReceiver\.readableDraggedTypes/);
    assert.match(views, /dropKind\(paths: /);
    assert.match(views, /struct LibraryDropDelegate: DropDelegate/);
    const sidebar = topLevel(views, "struct LibrarySidebar");
    assert.match(sidebar, /model\.addVideos\(\)/);
    assert.doesNotMatch(sidebar, /openDropFolder/, "the box opens the drop folder");
    // While targeted, the box's dashed line turns Lavender (Brand.line, Lavender in both appearances), through a small ObservableObject
    // (no @State).
    const box = topLevel(views, "private struct DropBox");
    assert.match(box, /targeted\.on \? Brand\.line : Brand\.sectionLabel/);
    assert.match(views, /final class DropTargeted: ObservableObject/);
    assert.doesNotMatch(views, /@State\b/);
  });
});

// --- Task 20: the three panes, the runs and the refresh ---

/** What the window shows of layout A's line in `view`, with `chosen` chosen and `search` in the field. */
function panes(line, { view, choose, search, move, said } = {}) {
  const args = [];
  if (view !== undefined) args.push("--view", view);
  if (choose !== undefined) args.push("--choose", choose);
  if (search !== undefined) args.push("--search", search);
  if (move !== undefined) args.push("--move", String(move));
  if (said !== undefined) args.push("--said", said);
  return ask("library", `${line}\n`, args);
}

/** A section as the tests compare it: its label and its rows' names. */
const sectionsOf = (answer) => answer.shown.sections.map(({ label, rows }) => ({ label, rows: rows.map((r) => r.name) }));

describe("the three panes", { skip: noChecker }, () => {
  it("lists Waiting on you's own rows, then the In progress rows under their label, under the view's heading", () => {
    const answer = panes(lineOf("layout-a.json"), { view: "waiting" });
    assert.equal(answer.shown.heading, "Waiting on you");
    assert.equal(answer.shown.empty, null);
    assert.deepEqual(sectionsOf(answer), [
      { label: null, rows: ["Video of 14 Dec, 10:42 (Mac Studio)", "Spring offer", "Holiday hours"] },
      { label: "In progress", rows: ["Pricing your first offer", "Session, 2026-12-12"] },
    ]);
  });

  it("shows an archived video in Archived alone, with Unarchive as its button, and Archive beside Play for one that is not", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const [first, second] = layout.videos;
    const say = (row) => `What's next for “${row.name}”?`;
    const archived = { ...first, id: "v-one", key: "v-one", gated: true, stage: { id: "archived", words: "Archived", view: "archived" }, views: ["archived"], button: { do: "run", label: "Unarchive", run: ["unarchive", "v-one", "--json"], say: say(first) }, actions: [{ do: "run", label: "Play", run: ["which", "v-one", "--copy-only", "--json"], say: say(first) }] };
    const kept = { ...second, actions: [{ do: "run", label: "Archive", run: ["archive", second.id, "--json"], say: say(second) }] };
    const line = JSON.stringify({ ...layout, views: [...layout.views, { id: "archived", words: "Archived", empty: "Nothing archived.", count: 1 }], videos: [archived, kept] });
    const view = panes(line, { view: "archived", choose: "v-one" });
    assert.deepEqual([view.shown.heading, sectionsOf(view), view.refused], ["Archived", [{ label: null, rows: [first.name] }], []]);
    assert.deepEqual([view.shown.sections[0].rows[0].button, view.details.actions], ["Unarchive", ["Play"]]);
    // Show it, on a file dropped again, goes to the view the video is in.
    assert.equal(view.showsIn, "archived");
    const all = panes(line, { view: "all", choose: second.id });
    assert.equal(all.showsIn, "all");
    assert.equal(JSON.stringify(sectionsOf(all)).includes(first.name), false);
    assert.deepEqual(all.details.actions, ["Archive"]);
    // A word more than the form is refused.
    const bent = panes(JSON.stringify({ ...layout, videos: [{ ...kept, actions: [{ ...kept.actions[0], run: ["archive", second.id, "--json", "more"] }] }] }), { view: "all", choose: second.id });
    assert.deepEqual([bent.details.actions, bent.refused.length], [[], 1]);
  });

  it("groups All and a Mac's view by lifecycle view in sidebar order, each under its view's words", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    // Node sends the rows in the guide's order; the window groups them, keeping that order within a group.
    const mixed = { ...layout, videos: [layout.videos[3], layout.videos[0], layout.videos[4], layout.videos[1], layout.videos[2]] };
    const all = panes(JSON.stringify(mixed), { view: "all" });
    assert.equal(all.shown.heading, "All");
    assert.deepEqual(sectionsOf(all), [
      { label: "Waiting on you", rows: ["Video of 14 Dec, 10:42 (Mac Studio)", "Spring offer", "Holiday hours"] },
      { label: "In progress", rows: ["Pricing your first offer", "Session, 2026-12-12"] },
    ]);
    const mac = panes(lineOf("layout-a.json"), { view: "mac:sallie-s-laptop" });
    assert.equal(mac.shown.heading, "This Mac");
    assert.deepEqual(sectionsOf(mac), [
      { label: "Waiting on you", rows: ["Spring offer", "Holiday hours"] },
      { label: "In progress", rows: ["Pricing your first offer", "Session, 2026-12-12"] },
    ]);
    // A row in no lifecycle view (a newer Studio's, or one from before the card) comes last, under no label.
    const newer = { ...layout.videos[1], key: "n1", id: "n1", name: "Made by a newer Studio", stage: { id: "newer", words: "Made by a newer Studio", view: null }, views: ["all"] };
    const withNewer = panes(JSON.stringify({ ...layout, videos: [newer, ...layout.videos] }), { view: "all" });
    assert.deepEqual(sectionsOf(withNewer).at(-1), { label: null, rows: ["Made by a newer Studio"] });
    // Sessions lists its rows with no label.
    assert.deepEqual(sectionsOf(panes(lineOf("layout-a.json"), { view: "sessions" })), [{ label: null, rows: ["Session, 2026-12-12"] }]);
  });

  it("gives the chosen row's button the primary style and every other row's the secondary, so a view has one primary button", () => {
    const answer = panes(lineOf("layout-a.json"), { view: "waiting", choose: "v20261212-1530-c3" });
    const rows = answer.shown.sections.flatMap((s) => s.rows);
    assert.deepEqual(
      rows.map(({ name, button, style, chosen }) => ({ name, button, style, chosen })),
      [
        { name: "Video of 14 Dec, 10:42 (Mac Studio)", button: "Answer…", style: "secondary", chosen: false },
        { name: "Spring offer", button: "Check spellings", style: "secondary", chosen: false },
        { name: "Holiday hours", button: "Hand it off…", style: "primary", chosen: true },
        { name: "Pricing your first offer", button: "Open in HyperFrames", style: "secondary", chosen: false },
        { name: "Session, 2026-12-12", button: null, style: null, chosen: false },
      ]
    );
    assert.equal(rows.filter((r) => r.style === "primary").length, 1);
    // With nothing chosen, no button is primary, and the details ask her to choose.
    const none = panes(lineOf("layout-a.json"), { view: "waiting" });
    assert.equal(none.shown.sections.flatMap((s) => s.rows).some((r) => r.style === "primary"), false);
    assert.equal(none.details, null);
    assert.equal(none.shown.choose, "Choose a video to see where its files are.");
    // A chosen row that is not in the view is not chosen there.
    const elsewhere = panes(lineOf("layout-a.json"), { view: "sessions", choose: "v20261212-1530-c3" });
    assert.equal(elsewhere.shown.sections.flatMap((s) => s.rows).some((r) => r.style === "primary"), false);
    assert.equal(elsewhere.details, null);
  });

  it("filters the view by what its rows show: names, lines, stage and kind words, and a row's HyperFrames titles when it is not gated", () => {
    const names = (search, view = "all") => panes(lineOf("layout-a.json"), { view, search }).shown.sections.flatMap((s) => s.rows.map((r) => r.name));
    assert.deepEqual(names("holiday"), ["Holiday hours"]);
    assert.deepEqual(names("HOLIDAY   hours"), ["Holiday hours"]);
    assert.deepEqual(names("short video"), ["Holiday hours"]);
    assert.deepEqual(names("downloads"), ["Holiday hours"]);
    assert.deepEqual(names("Claude is reading"), ["Session, 2026-12-12"]);
    // Its HyperFrames title, "Main video, exported 15 Dec", is the only one of its words that says 15 Dec.
    assert.deepEqual(names("15 dec"), ["Holiday hours"]);
    assert.deepEqual(names("spring", "sessions"), []);
    // Never a file's place or role: those are no row's words.
    assert.deepEqual(names("dropbox"), []);
    assert.deepEqual(names("copy for hyperframes"), []);
    assert.deepEqual(names(""), ["Video of 14 Dec, 10:42 (Mac Studio)", "Spring offer", "Holiday hours", "Pricing your first offer", "Session, 2026-12-12"]);
    // A gated row's HyperFrames titles are never searched, were Node to send them.
    const gated = JSON.parse(lineOf("gated.json"));
    const session = gated.videos.find((v) => v.session);
    const sent = { ...gated, videos: [{ ...session, projects: [{ words: "Reel 1 secret title", action: null }] }] };
    assert.deepEqual(panes(JSON.stringify(sent), { view: "all", search: "secret" }).shown.sections, []);
  });

  it("says the view's own empty line, and with no videos at all offers to open the drop folder on the box's terms", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const planned = panes(lineOf("layout-a.json"), { view: "planned" });
    assert.deepEqual(planned.shown.sections, []);
    assert.equal(planned.shown.empty, "No planned videos.");
    assert.equal(planned.shown.offer, false);
    const none = panes(JSON.stringify({ ...layout, videos: [] }), { view: "all" });
    assert.equal(none.shown.empty, "No videos yet. Drop one here, or choose Add videos.");
    assert.equal(none.shown.offer, true);
    // With nothing waiting, the box takes drops and its click opens Add videos.
    assert.deepEqual(none.drop, { words: "Drop videos here", offer: true });
    const waitingDrop = panes(JSON.stringify({ ...layout, videos: [], drop: { waiting: 2, words: "2 videos are waiting in your drop folder." } }), { view: "all" });
    assert.equal(waitingDrop.shown.offer, false);
    // A search that finds nothing says no empty line of the view's: the view is not empty.
    const searched = panes(lineOf("layout-a.json"), { view: "waiting", search: "zzz" });
    assert.deepEqual(searched.shown.sections, []);
    assert.equal(searched.shown.empty, null);
  });

  it("gives the chosen video's details: its name, kind · recorded <day> · length, the Next box, the trail and its files", () => {
    const answer = panes(lineOf("layout-a.json"), { view: "waiting", choose: "v20261212-1530-c3" });
    assert.deepEqual(answer.details, {
      name: "Holiday hours",
      meta: "Short video · recorded 12 Dec · 0:48",
      next: "You have exported it. Say “hand it off” when it is right.",
      after: null,
      trail: [
        { words: "Imported", state: "done" },
        { words: "Exported", state: "now" },
        { words: "Handed off", state: "later" },
      ],
      files: [
        { words: "Original", where: "Dropbox", size: "310 MB", cloud: false, actions: [] },
        { words: "Copy for HyperFrames", where: "This Mac", size: "180 MB", cloud: false, actions: [] },
        { words: "Exports", where: "Downloads", size: "96 MB", cloud: false, actions: [] },
        { words: "Record", where: "Dropbox", size: "40 KB", cloud: false, actions: [] },
      ],
      projects: [{ words: "Main video, exported 15 Dec", action: "Open" }],
      reelKit: [],
      ops: null,
      actions: ["Play", "Show in Finder"],
    });
  });

  it("leaves a length or a day out of the details when the record has none, never 0:00, NaN or undefined", () => {
    const gated = panes(lineOf("gated.json"), { view: "all", choose: "s20261212-1000-e5" });
    assert.equal(gated.details.meta, "Session · recorded 12 Dec");
    // A gated row's details show no HyperFrames, no Reel Kit and no Show in Finder, were Node to send them.
    assert.deepEqual(gated.details.projects, []);
    assert.deepEqual(gated.details.reelKit, []);
    assert.deepEqual(gated.details.actions, ["Play"]);
    const holiday = panes(lineOf("gated.json"), { view: "all", choose: "v20261212-1530-c3" });
    assert.equal(holiday.details.meta, "Short video");
    const text = JSON.stringify([gated, holiday]);
    for (const bad of ["0:00", "NaN", "undefined", "ZZCLIENTZZ"]) assert.equal(text.includes(bad), false, bad);
  });

  // Swift takes a place as Node words it: nothing of the window knows the places (plan L4b, Task 9).
  it("shows a file in the Trash by Node's words, with no size", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const files = [{ role: "recording", words: "Recording, for editing", place: "trash", where: "In the Trash", cloud: false, bytes: null, actions: [] }];
    const row = { ...layout.videos[2], files };
    const shown = panes(JSON.stringify({ ...layout, videos: [row] }), { view: "all", choose: row.key }).details.files;
    assert.deepEqual(shown, [{ words: "Recording, for editing", where: "In the Trash", size: null, cloud: false, actions: [] }]);
  });

  it("says sizes as layout A does, and a length as the tile does", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const sized = (bytes, seconds) => {
      const row = { ...layout.videos[2], seconds, files: [{ role: "original", words: "Original", place: "here", where: "This Mac", cloud: true, bytes, actions: [] }] };
      return panes(JSON.stringify({ ...layout, videos: [row] }), { view: "all", choose: row.key }).details;
    };
    assert.deepEqual(sized(1200000000, 3730).files[0], { words: "Original", where: "This Mac", size: "1.2 GB", cloud: true, actions: [] });
    assert.equal(sized(1200000000, 3730).meta, "Short video · recorded 12 Dec · 1:02:10");
    assert.equal(sized(999, 845).files[0].size, "999 B");
    assert.equal(sized(999600, 845).files[0].size, "1 MB");
    assert.equal(sized(12500000000, 0).files[0].size, "12.5 GB");
    assert.equal(sized(12500000000, 0).meta, "Short video · recorded 12 Dec");
    assert.equal(sized(null, null).files[0].size, null);
    assert.equal(sized(-5, -1).files[0].size, null);
  });
});

describe("a row's run and what follows it", { skip: noChecker }, () => {
  /** What follows when `label` is chosen on the row `key` of `line`, and its command replies `reply` (a line, or nothing). */
  const after = (line, key, label, reply) => ask("library-reply", `${line}\n${reply === undefined ? "" : `${reply}\n`}`, [key, label]);
  const replyLine = (fields) => JSON.stringify({ ok: true, code: 0, words: [], ask: null, ...fields });

  it("copies a button's sentence and opens the Claude app, and the foot says Copied", () => {
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261212-1530-c3", "Hand it off…"), {
      run: null,
      copy: "Hand off “Holiday hours”",
      foot: "Copied: paste it into your Studio chat.",
    });
  });

  it("with ask in a reply, copies the row's own sentence instead, and the foot says Copied", () => {
    const asked = replyLine({ ok: false, code: 1, ask: { question: "What do you want to call this video? HyperFrames shows that name." } });
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261210-0900-b2", "Play", asked), {
      run: ["which", "v20261210-0900-b2", "--copy-only", "--json"],
      copy: "What did Claude find in “Spring offer”?",
      foot: "Copied: paste it into your Studio chat.",
    });
    // A row with no sentence of its own copies nothing: the reply's words go to the foot.
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261205-1405-d4", "Open in HyperFrames", replyLine({ ok: false, code: 1, words: ["Pick a name first."], ask: { question: "?" } })), {
      run: ["app", "v20261205-1405-d4", "--json"],
      copy: null,
      foot: "Pick a name first.",
    });
  });

  it("puts a reply's words in the foot, and a reply that says nothing leaves the foot as it was", () => {
    const run = ["app", "v20261205-1405-d4", "--json"];
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261205-1405-d4", "Open in HyperFrames", replyLine({ words: ["Opening HyperFrames.", "It shows the project."] })), {
      run,
      copy: null,
      foot: "Opening HyperFrames. It shows the project.",
    });
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261205-1405-d4", "Open in HyperFrames", replyLine({})), { run, copy: null, foot: null });
    // A line that is no reply says nothing of its own.
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261205-1405-d4", "Open in HyperFrames", "not json"), { run, copy: null, foot: null });
  });

  it("with ask in a reply, copies the run's own say, which Node sends on every run, before the row's sentence", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const [, spring, , pricing] = layout.videos;
    spring.actions[0].say = "What's next for “Spring offer”?";
    pricing.button.say = "Open “Pricing your first offer” in HyperFrames";
    const line = JSON.stringify(layout);
    const asked = replyLine({ ok: false, code: 1, words: ["Pick a name first."], ask: { question: "What do you want to call this video? HyperFrames shows that name." } });
    assert.deepEqual(after(line, "v20261205-1405-d4", "Open in HyperFrames", asked), {
      run: ["app", "v20261205-1405-d4", "--json"],
      copy: "Open “Pricing your first offer” in HyperFrames",
      foot: "Copied: paste it into your Studio chat.",
    });
    assert.deepEqual(after(line, "v20261210-0900-b2", "Play", asked), {
      run: ["which", "v20261210-0900-b2", "--copy-only", "--json"],
      copy: "What's next for “Spring offer”?",
      foot: "Copied: paste it into your Studio chat.",
    });
    // A reply that asks nothing copies nothing: its words go to the foot.
    assert.deepEqual(after(line, "v20261205-1405-d4", "Open in HyperFrames", replyLine({ words: ["Opening HyperFrames."] })), {
      run: ["app", "v20261205-1405-d4", "--json"],
      copy: null,
      foot: "Opening HyperFrames.",
    });
    // A run's say is among the words the row may copy.
    const rows = shown(line).rows;
    assert.ok(rows[3].words.includes("Open “Pricing your first offer” in HyperFrames"), rows[3].words.join(" | "));
    assert.ok(rows[1].words.includes("What's next for “Spring offer”?"), rows[1].words.join(" | "));
  });

  it("finds a details button, a file's and a project's by its label", () => {
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261212-1530-c3", "Show in Finder", replyLine({ words: ["Shown in Finder."] })), {
      run: ["reveal", "v20261212-1530-c3", "recording", "--json"],
      copy: null,
      foot: "Shown in Finder.",
    });
    assert.deepEqual(after(lineOf("layout-a.json"), "v20261212-1530-c3", "Open", replyLine({})).run, ["app", "v20261212-1530-c3", "--json"]);
  });
});

describe("the window's log and its quiet runs", { skip: noChecker }, () => {
  it("names a run by its command's own words, never its id or key", () => {
    const verb = (...words) => ask("run-verb", "", words);
    assert.equal(verb("app", "v20261212-1530-c3", "--json"), "app");
    assert.equal(verb("app", "v20261212-1530-c3", "reel", "2", "--json"), "app reel");
    assert.equal(verb("which", "v20261212-1530-c3", "--copy-only", "--json"), "which --copy-only");
    assert.equal(verb("reveal", "v1", "recording", "--json"), "reveal");
    assert.equal(verb("guide", "ops", "--json"), "guide ops");
    assert.equal(verb("library", "fetch", "a-3f9c2e71b0d4", "--json"), "library fetch");
    assert.equal(verb("library", "places", "hyperframes", "open", "k1", "--json"), "library places hyperframes open");
    assert.equal(verb("free", "ZZCLIENTZZ"), "refused");
  });

  it("gives each look an outcome code and a row count, and an unforeseen error's code only when it is one Node gives", () => {
    const outcome = (line) => ask("library-outcome", `${line}\n`);
    assert.deepEqual(outcome(lineOf("layout-a.json")), { outcome: "list", rows: 5 });
    assert.deepEqual(outcome(lineOf("shape-2.json")), { outcome: "shape-2", rows: 2 });
    assert.deepEqual(outcome(lineOf("error.json")), { outcome: "error-dropbox", rows: 0 });
    assert.deepEqual(outcome(JSON.stringify({ library: 1, error: { code: "internal" } })), { outcome: "error-internal", rows: 0 });
    assert.deepEqual(outcome(JSON.stringify({ library: 1, error: { code: "ZZCLIENTZZ /Users/x" } })), { outcome: "error", rows: 0 });
    assert.deepEqual(outcome("not json"), { outcome: "garbled", rows: 0 });
  });

  it("brings each arriving record down one at a time, tries again after 60 s, and shows a failed read's words on its row until then", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const coming = (key) => ({ ...layout.videos[0], id: null, key, name: "Video of 16 Dec (Mac Studio)", line: "Arriving from Dropbox…", problem: "arriving", actions: [], button: null });
    const line = JSON.stringify({ ...layout, videos: [coming("a-111111111111"), coming("a-222222222222"), layout.videos[1]] });
    const steps = [
      "next 0", // the first
      "started a-111111111111 0",
      "next 1", // never two at once
      "ended a-111111111111 failed Couldn't bring this from Dropbox yet",
      "next 2", // the second
      "started a-222222222222 2",
      "ended a-222222222222 ok",
      "next 3", // both tried within 60 s
      "lines",
      "next 61", // the first again, 60 s on
    ];
    const answer = ask("library-fetch", [line, ...steps].map((s) => `${s}\n`).join(""));
    assert.deepEqual(answer.next, ["a-111111111111", null, "a-222222222222", null, "a-111111111111"]);
    assert.deepEqual(answer.runs, [
      ["library", "fetch", "a-111111111111", "--json"],
      ["library", "fetch", "a-222222222222", "--json"],
      ["library", "fetch", "a-111111111111", "--json"],
    ]);
    assert.deepEqual(answer.lines, ["Couldn't bring this from Dropbox yet", "Arriving from Dropbox…", "Check spellings · raw video"]);
  });
});

const VIEWS_SWIFT = () => codeOf(swiftSource("LibraryViews.swift"));

describe("the window's code", () => {
  it("logs one line per run with times, counts and codes only, each public, and never a name or a path", () => {
    const window = swiftSource("LibraryWindow.swift");
    assert.match(window, /Logger\(subsystem: "com\.thebrimm\.video-studio", category: "library"\)/);
    const logLines = codeOf(window)
      .split("\n")
      .filter((line) => /\b(log|notice|info|debug|error|fault)\("/.test(line));
    assert.ok(logLines.length >= 2, "a line for a look and one for a button's run");
    for (const line of logLines) {
      const parts = [...line.matchAll(/\\\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1]);
      assert.ok(parts.length > 0, line);
      for (const part of parts) {
        const [name] = part.split(",");
        assert.ok(["seconds", "rows", "outcome", "code", "verb", "status"].includes(name.trim()), `${line} logs ${name}`);
        assert.match(part, /privacy: \.public/, line);
        assert.doesNotMatch(part, /name|path|key|words|watch|\bid\b/i, line);
      }
    }
    // Nothing else in the app logs the library: the model calls the window's log only.
    for (const name of ["AppModel.swift", "LibraryViews.swift", "AppDelegate.swift"]) {
      assert.doesNotMatch(codeOf(swiftSource(name)), /Logger\(|os_log|NSLog\(|print\(/, name);
    }
    // FSEvents' paths are never read: an event is only a sign.
    assert.match(codeOf(window), /FSEventStreamCreate/);
    assert.doesNotMatch(codeOf(window), /eventPaths\s*\)|unsafeBitCast\(eventPaths/);
  });

  it("logs one line per run of add.js add with its time, code and exit only, each public (plan L2 Task 16)", () => {
    const window = codeOf(swiftSource("LibraryWindow.swift"));
    const added = member(window, "    static func added(seconds: Double, code: String, status: Int)");
    const logLines = added.split("\n").filter((line) => /\blog\("/.test(line));
    assert.equal(logLines.length, 1, "added logs one line");
    const parts = [...logLines[0].matchAll(/\\\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1]);
    assert.deepEqual(parts.map((part) => part.split(",")[0].trim()), ["seconds", "code", "status"]);
    for (const part of parts) assert.match(part, /privacy: \.public/);
    // Its code is Adding.swift's, made of counts and add.js's own codes: never words, a key or a path.
    const model = codeOf(swiftSource("AppModel.swift"));
    assert.match(model, /LibraryLog\.added\(seconds: clock - addBegan, code: addRunCode\(adds\.events\), status: Int\(status\)\)/);
  });

  it("counts the rows being added in the sidebar as the list draws them (final review, tests-ux-6)", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    const entry = topLevel(views, "private struct SidebarEntry");
    assert.match(entry, /sidebarCount\(view\.count, adding: addingCount\(view: view\.id, rows: model\.adding, list: model\.libraryState\.list, now: /);
    assert.match(entry, /if let count \{/);
    assert.match(entry, /\.accessibilityValue\(count\.map\(String\.init\) \?\? ""\)/);
    assert.doesNotMatch(entry, /view\.count\.map|if let count = view\.count/);
  });

  it("draws the rows being added first in In progress and All, each with a plain tile, its name, its words and its Stop while running (plan L2 Task 16; Jason, 18 Dec 2026)", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    const list = topLevel(views, "struct LibraryListPane");
    assert.match(list, /addingShown\(model\.adding, list: model\.libraryState\.list, now: /);
    assert.match(list, /\["progress", "all"\]\.contains\(model\.chosenView\)/);
    // The rows being added come before the list's own.
    const each = list.indexOf("ForEach(adding");
    assert.ok(each >= 0 && each < list.indexOf("ForEach(ListItem.of(shown)"), "the rows being added are not drawn first");
    // Keyed by their run and index, never by a name or a place.
    assert.match(list, /ForEach\(adding, id: \\\.id\)/);
    const row = topLevel(views, "private struct AddingRowView");
    assert.match(row, /Tile\(tile: nil, chosen: false\)/);
    assert.match(row, /Text\(row\.name\)\.font\(LibraryFont\.uiMedium\)/);
    assert.match(row, /Text\(row\.words\)\.font\(LibraryFont\.small\)/);
    // Its Stop's words are the queue's (stopWords: Stop all adding on the running Add's rows, Stop adding on a waiting one's), and it
    // stops by the row's own run.
    assert.match(row, /if let words = model\.adds\.stopWords\(row\) \{\s*LibraryButton\(model: model, words: words\) \{ model\.stopAdding\(run: row\.run\) \}/);
    assert.doesNotMatch(row, /LibraryWords\.stop(Adding|All)\b|model\.stopAdding\(\)/);
    assert.doesNotMatch(row, /LibraryFont\.(heading|name)\b/);
    // The model takes an added row away once listed or after a minute, so the list is drawn again.
    assert.match(member(codeOf(swiftSource("AppModel.swift")), "    private func libraryTick()"), /addingShown\(adding, list: libraryState\.list, now: clock\)/);
  });

  it("runs edit.js through studioCommand off the main thread, only what allowedRun lets it, and copies through say", () => {
    const model = codeOf(swiftSource("AppModel.swift"));
    assert.match(model, /studioCommand\(app: [^,]+, dev: [^,]+, checkout: [^,]+, words: \["library"\]\)/);
    assert.match(model, /studioCommand\(app: [^,]+, dev: onDevMac, checkout: checkout, words: words\)/);
    assert.match(member(model, "    func run(_ action: LibraryAction"), /allowedRun\(/);
    assert.match(member(model, "    private func runAllowed("), /DispatchQueue\.global\(\)\.async/);
    assert.match(member(model, "    private func libraryLook("), /DispatchQueue\.global\(\)\.async/);
    const say = member(model, "    func say(_ sentence: String)");
    assert.match(say, /NSPasteboard\.general\.setString\(sentence, forType: \.string\)/);
    assert.match(say, /openClaude\(\)/);
    assert.match(say, /libraryState\.said\(LibraryWords\.copied\)/);
    assert.match(model, /@Published private\(set\) var libraryState = LibraryState\(\)/);
  });

  it("draws its own square rows in a plain list, 64 high with a 72 × 44 tile, the chosen one Lilac with the main button", () => {
    const views = VIEWS_SWIFT();
    assert.match(views, /\bList\b/);
    assert.match(views, /\.listStyle\(\.plain\)/);
    assert.match(views, /\.scrollContentBackground\(\.hidden\)/);
    assert.match(views, /\.frame\(height: 64\)/);
    assert.match(views, /\.frame\(width: 72, height: 44\)/);
    assert.match(views, /Brand\.chosenRow/);
    assert.match(views, /Brand\.chosenView/);
    assert.match(views, /Brand\.chosenTile\b/);
    assert.match(views, /Brand\.nextGround/);
    assert.match(views, /Brand\.sectionLabel/);
    assert.match(views, /MainButtonStyle\(\)/);
    assert.match(views, /LibraryFont\.heading/);
    assert.match(views, /LibraryFont\.name/);
    assert.match(views, /exclamationmark\.circle/);
    // The list never takes the system's selection, whose highlight is rounded.
    assert.doesNotMatch(views, /List\([^)]*selection:/);
    // Each control's accessibility label is its own words.
    const buttons = (views.match(/Button\(action:/g) ?? []).length;
    const labels = (views.match(/\.accessibilityLabel\(/g) ?? []).length;
    assert.ok(buttons > 0 && labels >= buttons, `${buttons} buttons, ${labels} labels`);
  });

  it("plays on Space, moves on ↑ and ↓, and never runs a step on Return", () => {
    const window = codeOf(swiftSource("LibraryWindow.swift"));
    assert.match(window, /addLocalMonitorForEvents\(matching: \.keyDown\)/);
    assert.match(window, /model\.playChosen\(\)/);
    assert.match(window, /model\.moveChoice\(by: /);
    assert.doesNotMatch(window, /keyCode == 36|keyCode == 76|"\\r"/, "Return is never taken");
  });

  it("draws the stand-in's pictures only in a stand-in build that asks, beside the watched folder, never in it", () => {
    const window = codeOf(swiftSource("LibraryWindow.swift"));
    assert.match(window, /cacheDisplay\(in: /);
    assert.match(window, /"brimm-fake-engine"/);
    assert.match(window, /"library-pictures"/);
    assert.match(window, /NSApp\.appearance = /);
    const app = codeOf(swiftSource("AppDelegate.swift"));
    assert.match(app, /if model\.fake/);
    assert.match(app, /LibraryPictures\(/);
  });

  // Plan L2, Task 17 Step 1: the Add sheet's and the rows' pictures.
  it("drops only the made-up paths of add/drop, under that folder, draws the sheet and progress's rows, and writes only library-pictures", () => {
    const window = codeOf(swiftSource("LibraryWindow.swift"));
    const pictures = window.slice(window.indexOf("final class LibraryPictures"));
    assert.ok(pictures.length > 0 && window.includes("final class LibraryPictures"));
    // The folders and files it names are these and no others: it reads the stand-in library's folder and add's, and writes
    // library-pictures. Every other path it makes is a name joined to one of these.
    const literal = [...pictures.matchAll(/appendingPathComponent\("([^"\\]*)"\)/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(literal)].sort(), ["add", "brimm-fake-engine", "chat", "files", "library", "library-pictures"]);
    const asked = [...pictures.matchAll(/\b(?:text|word)\((watched|added|files|talked), "([^"]*)"\)/g)].map((m) => `${m[1]}/${m[2]}`);
    assert.deepEqual([...new Set(asked)].sort(), ["added/drop", "added/scenario", "files/scenario", "talked/hidden", "talked/scenario", "talked/small", "watched/choose", "watched/job", "watched/picture", "watched/scenario"]);
    // The chat's picture sends a made-up message to the stand-in, the only host a stand-in build holds; it never answers a card.
    assert.equal((pictures.match(/\.send\(\)/g) ?? []).length, 1);
    assert.doesNotMatch(pictures, /\.answer\(|\.askDelete\(|\.confirm\(/);
    assert.equal((pictures.match(/contentsOfFile:/g) ?? []).length, 1, "one reader, of a file it names");
    // Its one write is a PNG into library-pictures; it removes, moves, copies and starts nothing.
    assert.equal((pictures.match(/\.write\(to:/g) ?? []).length, 1);
    assert.equal((pictures.match(/createDirectory\(/g) ?? []).length, 1);
    assert.doesNotMatch(pictures, /removeItem|moveItem|copyItem|createFile|FileHandle|Process\(|NSWorkspace/);
    // A line of add/drop is dropped only when it is a path under add's folder, with no "..": a real path is never sent.
    assert.match(pictures, /standardizingPath/);
    assert.match(pictures, /hasPrefix\(/);
    assert.match(pictures, /"\.\."/);
    // After the first look it drops them, draws the sheet the window holds, and for progress adds and draws the rows after the
    // first event, in In progress, where the rows are.
    assert.match(pictures, /model\.dropped\(/);
    assert.match(pictures, /window\.attachedSheet/);
    assert.match(pictures, /-sheet-\\\(appearance\)\.png/);
    // The rows are drawn for progress and failed, so a failure's words are seen on a row beside Stop adding; progress is then stopped,
    // and its rows drawn again once they say Stopped.
    assert.match(pictures, /\["progress", "failed"\]\.contains\(addScenario\)/);
    assert.match(pictures, /model\.stopAdding\(\)/);
    assert.match(pictures, /-stopped-\\\(appearance\)\.png/);
    assert.match(pictures, /model\.choose\(view: "progress"\)/);
    assert.match(pictures, /model\.startAdding\(\)/);
    assert.match(pictures, /model\.\$adds\b/);
    // A row it is told to choose is chosen, and a job that asks no folder is started on it and drawn once it says a step (plan L4b Task 7).
    assert.match(pictures, /model\.choose\(key: /);
    assert.match(pictures, /!job\.needsFolder/);
    assert.match(pictures, /model\.startFiles\(/);
    // Move to Trash… and Delete from Dropbox… (plan L4b Task 12, plan L4c Task 5): the look is started as the button starts it, and the sheet
    // drawn alone, by the files scenario; its button is never chosen.
    assert.match(pictures, /if job\.looksFirst \{\s*drawFilesSheet\(job, on: id\)/);
    assert.match(pictures, /model\.startLook\(job, on: id\)/);
    assert.match(pictures, /model\.\$filesSheet\.first\(where: /);
    assert.match(pictures, /\\\(filesScenario\)-sheet-\\\(appearance\)\.png/);
    assert.doesNotMatch(pictures, /model\.takeFromSheet/);
    // A job that ends before it says a step is drawn too, with what it said.
    assert.match(pictures, /model\.\$filesRun\.dropFirst\(\)/);
    assert.match(pictures, /-rows-\\\(appearance\)\.png/);
    // progress drops its paths again while its first Add runs and chooses Add once more, so that its rows picture shows a row add.js
    // has not reached yet and an Add waiting its turn (Jason's L2b answers, 18 Dec 2026).
    assert.match(pictures, /if addScenario == "progress", let drop \{\s*queueSecond\(drop\)/);
    const second = pictures.slice(pictures.indexOf("private func queueSecond("));
    assert.match(second, /model\.dropped\(drop\)/);
    assert.match(second, /model\.startAdding\(\)/);
    assert.equal((pictures.match(/model\.startAdding\(\)/g) ?? []).length, 2);
    // Each wait is met once: a published value already there when a wait begins is met at once, before the wait could be let go, so
    // a sink that only lets itself go would draw and stop twice.
    for (const wait of pictures.matchAll(/model\.\$(adds|addSheet)\b[^\n]*/g)) assert.match(wait[0], /\.first\(where: /, wait[0]);
    const app = codeOf(swiftSource("AppDelegate.swift"));
    assert.match(app, /LibraryPictures\(window: made, model: model\)/);
  });
});

// --- Task 20, fix round 1: Space, the runs' limit, the choice's scroll and foot, the trail's step, the rows for VoiceOver, the look
// while hidden, and the logic that had no test ---

describe("the keys, the foot and the clock, after the review", { skip: noChecker }, () => {
  it("↓ with none chosen gives the first row, ↑ the last, and a move at either end stays", () => {
    const moved = (by, choose) => panes(lineOf("layout-a.json"), { view: "waiting", ...(choose ? { choose } : {}), move: by }).moved;
    assert.equal(moved(1), "v20261214-1042-a1");
    assert.equal(moved(-1), "s20261212-1000-e5");
    assert.equal(moved(1, "s20261212-1000-e5"), "s20261212-1000-e5");
    assert.equal(moved(-1, "v20261214-1042-a1"), "v20261214-1042-a1");
    assert.equal(moved(1, "v20261210-0900-b2"), "v20261212-1530-c3");
    // A view with no rows moves nowhere.
    assert.equal(panes(lineOf("layout-a.json"), { view: "planned", move: 1 }).moved, null);
  });

  it("Space plays only a chosen row's own Play: with none chosen, or a row with no Play, nothing is played and the key is left alone", () => {
    const play = (choose) => panes(lineOf("layout-a.json"), { view: "waiting", ...(choose ? { choose } : {}) }).play;
    assert.deepEqual(play("v20261212-1530-c3"), ["which", "v20261212-1530-c3", "--copy-only", "--json"]);
    assert.equal(play(), null);
    assert.equal(play("v20261214-1042-a1"), null);
    assert.equal(play("v20261205-1405-d4"), null);
  });

  it("a failed look after a button's words says the failure with its mark; a list after them keeps them", () => {
    const said = "Copied: paste it into your Studio chat.";
    const once = panes(lineOf("layout-a.json"), { said });
    assert.deepEqual(once.foot.notice, said);
    assert.equal(once.foot.fault, false);
    const failed = ask("library", `${lineOf("layout-a.json")}\n${lineOf("error.json")}\n`, ["--said", said]);
    assert.equal(failed.foot.notice, "Studio can't reach your Dropbox folder.");
    assert.equal(failed.foot.fault, true);
    const garbled = ask("library", `${lineOf("layout-a.json")}\nnot json\n`, ["--said", said]);
    assert.equal(garbled.foot.fault, true);
    const listed = ask("library", `${lineOf("layout-a.json")}\n${lineOf("layout-a.json")}\n`, ["--said", said]);
    assert.equal(listed.foot.notice, said);
    assert.equal(listed.foot.fault, false);
  });

  it("says a day only from YYYY-MM-DD, and a length rounded to the second whatever its fraction", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const meta = (recorded, seconds) => {
      const row = { ...layout.videos[2], recorded, seconds };
      return panes(JSON.stringify({ ...layout, videos: [row] }), { view: "all", choose: row.key }).details.meta;
    };
    assert.equal(meta("2026-12-12", 48.4), "Short video · recorded 12 Dec · 0:48");
    assert.equal(meta("2026-12-12", 47.6), "Short video · recorded 12 Dec · 0:48");
    assert.equal(meta("2026-12-12", 0.4), "Short video · recorded 12 Dec");
    for (const bad of ["12 Dec", "2026-13-01", "2026-12-32", "26-12-12", "2026-12", "2026-12-12T10:00", ""]) {
      assert.equal(meta(bad, 48), "Short video · 0:48", bad);
    }
  });

  it("looks every 60 s only while the window can be seen; an event or the front still asks for one while it cannot", () => {
    assert.deepEqual(
      dueAnswersOf(
        "started 0",
        "finished 1",
        "due-hidden 61", // hidden: no look for the time alone
        "due 61", // seen: the 60 s look
        "event 62",
        "due-hidden 62" // an event asks for one, hidden or not
      ),
      [false, true, true]
    );
  });
});

describe("the window's code, after the review", () => {
  const model = () => codeOf(swiftSource("AppModel.swift"));
  const window = () => codeOf(swiftSource("LibraryWindow.swift"));

  it("leaves Space to a focused control and to a row with nothing to play, and never plays again on a held key", () => {
    const keys = topLevel(window(), "final class LibraryKeys");
    assert.match(keys, /event\.isARepeat/);
    assert.match(keys, /model\.playChosen\(\) \? nil : event/);
    assert.match(keys, /firstResponder as\? NSControl/);
    assert.match(keys, /is NSTableView/);
    assert.match(model(), /func playChosen\(\) -> Bool/);
    assert.match(member(model(), "    func playChosen()"), /playOf\(shown, key: chosenKey\)/);
  });

  it("gives every row run and fetch a time limit, so a run that hangs frees the window", () => {
    assert.match(member(model(), "    private func runAllowed("), /runToEnd\(command, environment: environment, limit: /);
  });

  it("lets go of the foot's words when ↑ or ↓ chooses another row, and says a reply only while its row is chosen", () => {
    assert.match(member(model(), "    func moveChoice(by step: Int)"), /libraryState\.quiet\(\)/);
    assert.match(member(model(), "    func run(_ action: LibraryAction"), /self\.chosenKey == row\.key/);
  });

  it("offers Restart to update in the foot only while the list says a new version is ready, through the app's own Check for Updates", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    const foot = topLevel(views, "struct LibraryFoot");
    assert.match(foot, /if state\.footUpdate \{/);
    assert.match(foot, /Text\(LibraryWords\.updateReady\)/);
    assert.match(foot, /LibraryButton\(model: model, words: LibraryWords\.restartToUpdate\) \{ model\.checkForUpdates\(\) \}/);
  });

  it("scrolls the list to the row the keys choose", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    const list = topLevel(views, "struct LibraryListPane");
    assert.match(list, /ScrollViewReader/);
    assert.match(list, /\.onChange\(of: model\.chosenKey\)/);
    assert.match(list, /proxy\.scrollTo\("row \\\(key\)"\)/);
  });

  it("sets the trail's current step at its neighbours' size, in Medium, and lets VoiceOver choose a row", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    const trail = topLevel(views, "private struct TrailView");
    assert.match(trail, /case "now": words = Text\(step\.words\)\.font\(LibraryFont\.smallMedium\)/);
    assert.doesNotMatch(trail, /LibraryFont\.uiMedium/);
    const row = topLevel(views, "private struct LibraryRowView");
    assert.match(row, /\.accessibilityAction \{ model\.choose\(key: row\.key\) \}/);
    assert.match(row, /\.accessibilityAddTraits\(\.isButton\)/);
    assert.match(row, /\.accessibilityLabel\(row\.name\)/);
  });

  it("looks every 60 s only while the window can be seen, as the window tells it", () => {
    assert.match(model(), /var libraryVisible = true/);
    assert.match(member(model(), "    private func libraryTick()"), /refresh\.due\(now: clock, visible: libraryVisible\)/);
    const app = codeOf(swiftSource("AppDelegate.swift"));
    assert.match(app, /func windowDidChangeOcclusionState\(/);
    assert.match(app, /occlusionState\.contains\(\.visible\)/);
  });
});

// --- Task 20, fix round 2: Space goes to a focused SwiftUI button too, and a failed run is said even after she has chosen another row ---

describe("Space and a run's reply, after the second review", { skip: noChecker }, () => {
  /** What Space does after each step: "focus" and "blur" are a button of the window's taking and losing the focus; "space",
   * "space-repeat" and "space-control" are Space pressed, held, or pressed while a control of AppKit's own has the focus. */
  const space = (...steps) => ask("library-space", "", steps);

  it("plays only when no button or control has the focus, goes on to a focused one, and a held Space plays once", () => {
    assert.deepEqual(space("space", "space-repeat", "space-control"), ["play", "held", "control"]);
    assert.deepEqual(space("focus", "space", "space-repeat", "blur", "space"), ["control", "control", "play"]);
  });

  it("keeps a focused button through focus moving from one to another, in either order, and never counts below none", () => {
    assert.deepEqual(space("focus", "focus", "blur", "space", "blur", "space"), ["control", "play"]);
    assert.deepEqual(space("focus", "blur", "focus", "space"), ["control"]);
    assert.deepEqual(space("blur", "blur", "focus", "space", "blur", "space"), ["control", "play"]);
  });

  /** What follows `label` on the row `key` when its reply comes after she has chosen another row. */
  const afterMoving = (key, label, reply) => ask("library-reply", `${lineOf("layout-a.json")}\n${reply}\n`, [key, label, "--moved"]);
  const replyLine = (fields) => JSON.stringify({ ok: true, code: 0, words: [], ask: null, ...fields });

  it("after she has chosen another row, keeps a run's good words for its own row, but still says a failure", () => {
    const run = ["app", "v20261205-1405-d4", "--json"];
    assert.deepEqual(afterMoving("v20261205-1405-d4", "Open in HyperFrames", replyLine({ words: ["Opening HyperFrames."] })), { run, copy: null, foot: null });
    assert.deepEqual(afterMoving("v20261205-1405-d4", "Open in HyperFrames", replyLine({ ok: false, code: 1, words: ["HyperFrames could not open."] })), {
      run,
      copy: null,
      foot: "HyperFrames could not open.",
    });
    const asked = replyLine({ ok: false, code: 1, ask: { question: "What do you want to call this video? HyperFrames shows that name." } });
    assert.deepEqual(afterMoving("v20261210-0900-b2", "Play", asked), {
      run: ["which", "v20261210-0900-b2", "--copy-only", "--json"],
      copy: "What did Claude find in “Spring offer”?",
      foot: "Copied: paste it into your Studio chat.",
    });
  });
});

describe("the window's code, after the second review", () => {
  const views = () => codeOf(swiftSource("LibraryViews.swift"));
  const window = () => codeOf(swiftSource("LibraryWindow.swift"));

  it("asks spaceKey, with the window's buttons' focus and AppKit's control, before Space plays", () => {
    const keys = topLevel(window(), "final class LibraryKeys");
    assert.match(keys, /spaceKey\(repeated: event\.isARepeat, buttonFocused: model\.buttonFocus\.any, controlFocused: /);
    assert.match(keys, /firstResponder as\? NSControl/);
    assert.match(keys, /is NSTableView/);
    assert.match(keys, /model\.playChosen\(\) \? nil : event/);
  });

  it("has every button of the window's tell the model when it has the focus", () => {
    const tells = topLevel(views(), "struct TellsFocus");
    assert.match(tells, /@FocusState private var focused: Bool/);
    assert.match(tells, /\.focused\(\$focused\)/);
    assert.match(tells, /\.onChange\(of: focused\) \{ now in model\.buttonFocus\.changed\(now\) \}/);
    assert.match(tells, /\.onDisappear \{ if focused \{ model\.buttonFocus\.changed\(false\) \} \}/);
    for (const name of ["private struct LibraryButton", "private struct SidebarEntry", "private struct DropBox"]) {
      const view = topLevel(views(), name);
      const buttons = (view.match(/Button\(action:/g) ?? []).length;
      const told = (view.match(/\.modifier\(TellsFocus\(model: model\)\)/g) ?? []).length;
      assert.ok(buttons > 0 && told === buttons, `${name}: ${buttons} buttons, ${told} told`);
    }
    assert.match(topLevel(window(), "struct LibraryToolbarButton"), /\.modifier\(TellsFocus\(model: model\)\)/);
  });

  it("says a run's reply through followOf, with whether its row is still chosen", () => {
    const model = codeOf(swiftSource("AppModel.swift"));
    assert.match(member(model, "    func run(_ action: LibraryAction"), /followOf\(action, row: row, reply: reply, chosen: self\.chosenKey == row\.key\)/);
  });
});

// --- Task 23: the other places in the window (library window design 5.1 "Sidebar", 5.7) ---

/** A line of `edit.js library places <place>` holding `items`. */
const placeLine = (place, items) => JSON.stringify({ library: 1, place, items });
/** The window's Open in HyperFrames for the project `key` in HyperFrames' place. */
const openRun = (key) => ["library", "places", "hyperframes", "open", key, "--json"];
/** What the window shows of one place's listing, from its line. */
const placeShown = (line) => ask("library-place", `${line}\n`);
/** The items as the tests compare them: words, detail, button and run. */
const itemsOf = (answer) => answer.items.map(({ words, detail, button, run }) => ({ words, detail, button, run }));

describe("the other places", { skip: noChecker }, () => {
  it("draws a HyperFrames listing with Open in HyperFrames on each project, and the day it last changed", () => {
    const answer = placeShown(
      placeLine("hyperframes", [
        { key: "h-5d2a9c81e7f0", words: "Spring launch teaser", when: "2026-12-15", action: openRun("h-5d2a9c81e7f0") },
        { key: "h-0c7e4b19a6d3", words: "Brand intro", when: "2026-11-02", action: openRun("h-0c7e4b19a6d3") },
      ])
    );
    assert.equal(answer.place, "hyperframes");
    // The window lists a place by running `library places <id>` itself, as it runs `library`: never a row's command.
    assert.deepEqual(answer.command, ["library", "places", "hyperframes"]);
    assert.deepEqual(itemsOf(answer), [
      { words: "Spring launch teaser", detail: "15 Dec", button: "Open in HyperFrames", run: openRun("h-5d2a9c81e7f0") },
      { words: "Brand intro", detail: "2 Nov", button: "Open in HyperFrames", run: openRun("h-0c7e4b19a6d3") },
    ]);
    assert.deepEqual(answer.refused, []);
  });

  it("draws a Transcript tool listing with each dated folder's file count and no action, and test recordings with their size and length", () => {
    const transcripts = placeShown(
      placeLine("transcripts", [
        { key: "t-2e8b5f0c91a4", words: "Zoom call, 14 Oct", count: 2 },
        { key: "t-71c0d9e4a3b8", words: "Video, 13 Oct", count: 3 },
      ])
    );
    assert.deepEqual(transcripts.command, ["library", "places", "transcripts"]);
    assert.deepEqual(itemsOf(transcripts), [
      { words: "Zoom call, 14 Oct", detail: "2", button: null, run: null },
      { words: "Video, 13 Oct", detail: "3", button: null, run: null },
    ]);
    const tests = placeShown(
      placeLine("tests", [
        { key: "r-6f1d2c3b4a59", words: "Test recording, 19 Oct", bytes: 310000000, seconds: 47.6 },
        // ffprobe could not read its length: it is left out, never 0:00.
        { key: "r-8e7d6c5b4a30", words: "Test recording, 18 Oct", bytes: 12000 },
      ])
    );
    assert.deepEqual(itemsOf(tests), [
      { words: "Test recording, 19 Oct", detail: "310 MB · 0:48", button: null, run: null },
      { words: "Test recording, 18 Oct", detail: "12 KB", button: null, run: null },
    ]);
  });

  it("drops an item whose action is not allowed, and notes the command it refused", () => {
    const answer = placeShown(
      placeLine("hyperframes", [
        { key: "h-111111111111", words: "Kept", when: "2026-12-15", action: openRun("h-111111111111") },
        // A row's command, allowed on a row but never in a place.
        { key: "h-222222222222", words: "A row's command", action: ["app", "v20261212-1530-c3", "--json"] },
        // A key that is a flag.
        { key: "-x", words: "A flag", action: openRun("-x") },
        // The open form, but of another item's key.
        { key: "h-333333333333", words: "Another's key", action: openRun("h-111111111111") },
        // A command on no list.
        { key: "h-444444444444", words: "Not on the list", action: ["free", "x"] },
        // An action that is no command.
        { key: "h-555555555555", words: "No command", action: "open" },
        // No key, or no words.
        { words: "No key", action: openRun("h-666666666666") },
        { key: "h-777777777777", action: openRun("h-777777777777") },
      ])
    );
    assert.deepEqual(itemsOf(answer), [{ words: "Kept", detail: "15 Dec", button: "Open in HyperFrames", run: openRun("h-111111111111") }]);
    assert.deepEqual(answer.refused, [["app", "v20261212-1530-c3", "--json"], openRun("-x"), openRun("h-111111111111"), ["free", "x"]]);
    // The Transcript tool's folders have no action: one that comes with one is dropped, whatever it is.
    const transcripts = placeShown(
      placeLine("transcripts", [
        { key: "t-111111111111", words: "Video, 13 Oct", count: 1, action: openRun("t-111111111111") },
        { key: "t-222222222222", words: "Video, 12 Oct", count: 1 },
      ])
    );
    assert.deepEqual(itemsOf(transcripts), [{ words: "Video, 12 Oct", detail: "1", button: null, run: null }]);
    assert.deepEqual(transcripts.refused, [openRun("t-111111111111")]);
  });

  it("lists nothing from a line that is not a place's listing, or is of a place it does not know", () => {
    const nothing = { place: null, command: null, items: [], refused: [] };
    for (const line of [
      "not json",
      JSON.stringify({ library: 1, error: { code: "internal" } }),
      JSON.stringify({ ok: false, code: 1, words: ["Other places are shown only in the library window."], ask: null }),
      placeLine("downloads", [{ key: "d-111111111111", words: "A download" }]),
      JSON.stringify({ library: 1, place: "hyperframes", items: "none" }),
    ]) {
      assert.deepEqual(placeShown(line), nothing, line);
    }
  });

  it("puts in the sidebar's Other places only the places it knows, in the line's order, with their counts", () => {
    const layout = JSON.parse(lineOf("layout-a.json"));
    const places = [
      { id: "hyperframes", words: "HyperFrames", count: 3 },
      { id: "downloads", words: "Downloads", count: 1 },
      { id: "transcripts", words: "Transcript tool", count: 2 },
    ];
    const answer = shown(JSON.stringify({ ...layout, places }));
    assert.deepEqual(answer.places, [
      { id: "place:hyperframes", words: "HyperFrames", count: 3 },
      { id: "place:transcripts", words: "Transcript tool", count: 2 },
    ]);
    assert.deepEqual(shown(lineOf("layout-a.json")).places, []);
  });

  /** What the window runs to list a place at each `next` among `steps`: "choose <view> [count]" (its count in the line, none when
   * absent), "looked [count]" (a look ended, with the open place's count in its line), "again" (Look again), "next <seconds> [hidden]"
   * (the window's tick at that time, seen or hidden) and "ended <place>". */
  const placeRuns = (...steps) => ask("library-place-runs", "", steps);
  const LIST = (id) => ["library", "places", id];

  it("lists a place only while it is open, as it is chosen, one run at a time", () => {
    // Nothing is listed while a view of videos is open, whatever the looks and ticks.
    assert.deepEqual(placeRuns("next 0", "looked", "next 1", "choose waiting", "looked 3", "next 100"), [null, null, null]);
    // Choosing a place lists it once; no second run starts under the first.
    assert.deepEqual(placeRuns("choose place:hyperframes 3", "next 0", "next 1", "ended hyperframes", "next 2"), [LIST("hyperframes"), null, null]);
    // Choosing another view closes the place: nothing more is listed, and a run that ends after it shows nothing.
    assert.deepEqual(placeRuns("choose place:transcripts 1", "next 0", "choose all", "ended transcripts", "looked 2", "next 70"), [LIST("transcripts"), null]);
    // A place it does not know is never listed.
    assert.deepEqual(placeRuns("choose place:downloads 1", "next 0", "looked 2", "next 70"), [null, null]);
  });

  it("lists an open place again after a look only when its count in the line changed, never for a look alone", () => {
    // Looks whose count is the same, as FSEvents asks for during an import, list nothing: Test recordings are not probed again.
    assert.deepEqual(placeRuns("choose place:tests 2", "next 0", "ended tests", "looked 2", "next 2", "looked 2", "next 4", "looked 2", "next 6"), [LIST("tests"), null, null, null]);
    // A count that changed lists it once, after the run before has ended.
    assert.deepEqual(placeRuns("choose place:tests 2", "next 0", "looked 3", "next 1", "ended tests", "next 2", "next 3"), [LIST("tests"), null, LIST("tests"), null]);
    // A place that left the line counts as changed; so does one that came back.
    assert.deepEqual(placeRuns("choose place:hyperframes 3", "next 0", "ended hyperframes", "looked", "next 2", "ended hyperframes", "looked 3", "next 4"), [LIST("hyperframes"), LIST("hyperframes"), LIST("hyperframes")]);
    // A place chosen with no count in the line is listed again once the line gives one.
    assert.deepEqual(placeRuns("choose place:transcripts", "next 0", "ended transcripts", "looked", "next 2", "looked 1", "next 4"), [LIST("transcripts"), null, LIST("transcripts")]);
  });

  it("never lists a place for a look while the window is hidden: a changed count waits until it can be seen", () => {
    assert.deepEqual(placeRuns("choose place:tests 2", "next 0", "ended tests", "looked 2", "next 2 hidden", "looked 3", "next 4 hidden", "next 70 hidden", "next 200 hidden", "next 201"), [LIST("tests"), null, null, null, null, LIST("tests")]);
  });

  it("lists an open place again at most once every 60 s while the window can be seen, and never so while it is hidden", () => {
    assert.deepEqual(placeRuns("choose place:transcripts 1", "next 0", "ended transcripts", "next 30", "next 59", "next 60 hidden", "next 61", "ended transcripts", "next 100", "next 120", "next 121"), [
      LIST("transcripts"), null, null, null, LIST("transcripts"), null, null, LIST("transcripts"),
    ]);
  });

  it("lists an open place again on Look again, at once, seen or hidden", () => {
    assert.deepEqual(placeRuns("choose place:hyperframes 3", "next 0", "ended hyperframes", "next 1", "again", "next 2", "ended hyperframes", "again", "next 3 hidden"), [LIST("hyperframes"), null, LIST("hyperframes"), LIST("hyperframes")]);
    // Look again with no place open lists nothing.
    assert.deepEqual(placeRuns("choose waiting", "again", "next 0"), [null]);
  });
});

describe("from edit.js library places to the window, end to end", { skip: noChecker }, () => {
  it("edit.js library places, piped into studio-check, lists every item, offers Open on each project and refuses nothing", async () => {
    const t = setup();
    try {
      // Two projects she made in HyperFrames, at its default projects folder, and a dated folder of the transcript tool's beside BRIMM Video.
      for (const name of ["Spring launch teaser", "Brand intro"]) {
        mkdirSync(join(t.home, ".hyperframes-studio", name), { recursive: true });
        writeFileSync(join(t.home, ".hyperframes-studio", name, "index.html"), "a project");
      }
      const day = join(dirname(t.root), "BRIMM VIDEO Transfer", "2026-10-13");
      mkdirSync(day, { recursive: true });
      for (const name of ["talk.mp4", "talk.srt"]) writeFileSync(join(day, name), "a file");
      /** The one line `edit.js <words>` prints. */
      const lineFor = async (words) => {
        const said = [];
        const code = await editMain(words, { ...t.ctx.deps, settings: t.ctx.settings, say: (line) => said.push(line) });
        assert.deepEqual([code, said.length], [0, 1], said.join(" | "));
        return said[0];
      };
      const library = JSON.parse(await lineFor(["library"]));
      assert.deepEqual(library.places, OTHER_PLACES.filter(({ id }) => id !== "tests").map(({ id, words }) => ({ id, words, count: { hyperframes: 2, transcripts: 1 }[id] })));
      assert.deepEqual(shown(JSON.stringify(library)).places, library.places.map(({ id, words, count }) => ({ id: `place:${id}`, words, count })));
      const hyperframes = await lineFor(["library", "places", "hyperframes"]);
      const projects = JSON.parse(hyperframes).items;
      const answer = placeShown(hyperframes);
      assert.equal(answer.place, "hyperframes");
      assert.deepEqual(answer.items.map(({ words, button, run }) => ({ words, button, run })), projects.map(({ words, action }) => ({ words, button: "Open in HyperFrames", run: action })));
      assert.deepEqual(answer.refused, []);
      const transcripts = placeShown(await lineFor(["library", "places", "transcripts"]));
      assert.deepEqual(itemsOf(transcripts), [{ words: "Video, 13 Oct", detail: "2", button: null, run: null }]);
      assert.deepEqual(transcripts.refused, []);
    } finally {
      t.done();
    }
  });
});

describe("the window's code for the other places", () => {
  it("draws Other places in the sidebar, and a place's listing in the list pane with its own Open, never a row's run", () => {
    const views = codeOf(swiftSource("LibraryViews.swift"));
    const sidebar = topLevel(views, "struct LibrarySidebar");
    assert.match(sidebar, /SectionLabel\(words: LibraryWords\.otherPlaces\)/);
    assert.match(sidebar, /otherPlaces\(model\.libraryState\.list\)/);
    const page = topLevel(views, "struct LibraryPage");
    assert.match(page, /PlaceListPane\(/);
    const pane = topLevel(views, "struct PlaceListPane");
    assert.match(pane, /LibraryButton\(model: model, words: action\.label\) \{ model\.runPlace\(action\) \}/);
    assert.doesNotMatch(pane, /model\.run\(/);
  });

  it("runs library places <id> off the main thread only through placeCommand, and opens a project only through allowedRun", () => {
    const model = codeOf(swiftSource("AppModel.swift"));
    const look = member(model, "    private func placeLook(");
    assert.match(look, /places\.due/);
    assert.match(look, /placeCommand\(/);
    assert.match(look, /studioCommand\(app: app, dev: onDevMac, checkout: checkout, words: words\)/);
    assert.match(look, /places\.due\(now: clock, visible: libraryVisible\)/);
    assert.match(look, /places\.started\(place, now: /);
    assert.match(look, /DispatchQueue\.global\(\)\.async/);
    assert.match(look, /runToEnd\(command, environment: environment, limit: /);
    assert.match(look, /readPlace\(/);
    assert.match(member(model, "    func choose(view id: String)"), /placeLook\(\)/);
    // A look lists the open place again only when its count in the line changed; Look again lists it; the tick lists it at most every
    // 60 s while the window can be seen.
    assert.match(member(model, "    private func libraryLook("), /self\.places\.looked\(count: placeCount\(self\.libraryState\.list, place: self\.places\.open\)\)/);
    assert.match(member(model, "    func lookAgain("), /places\.again\(\)/);
    assert.match(member(model, "    private func libraryTick("), /placeLook\(\)/);
    assert.match(member(model, "    func choose(view id: String)"), /places\.choose\(id, count: placeCount\(libraryState\.list, place: placeOf\(view: id\)\)\)/);
    const open = member(model, "    func runPlace(");
    assert.match(open, /allowedRun\(/);
    assert.match(open, /runAllowed\(/);
  });
});

// Task 15 (plan L3, lane D): the tile shows a poster only for a row that is not gated and whose path the rules allow; the window's
// output says yes or no and never the path.
describe("a poster on a row", { skip: noChecker }, () => {
  const dirs = [];
  after(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });

  /** A made-up Episodes folder with one episode holding the poster of `id` at poster/<named>.jpg, and the layout A line whose `watch`
      names it, whose second row (not gated) has the video `id` and `at(world)` as its poster. */
  function world({ id = "v20261210-0900-b2", named = id, at = (w) => w.path, gated = false } = {}) {
    const root = mkdtempSync(join(tmpdir(), "brimm-poster-row-"));
    dirs.push(root);
    const episodes = join(root, "Episodes");
    const folder = join(episodes, "2026-12-10 Spring offer");
    mkdirSync(join(folder, "poster"), { recursive: true });
    const path = join(folder, "poster", `${named}.jpg`);
    writeFileSync(path, "jpeg");
    const layout = JSON.parse(lineOf("layout-a.json"));
    layout.watch = [episodes, ...layout.watch.slice(1)];
    const row = layout.videos[1];
    assert.equal(row.id, "v20261210-0900-b2");
    row.gated = gated;
    row.poster = at({ path, root, episodes, folder });
    return { line: JSON.stringify(layout), root, episodes, folder, path };
  }

  const posterOf = (made) => {
    const answer = shown(made.line);
    assert.equal(JSON.stringify(answer).includes(made.root), false, "the window's answer holds a path");
    return answer.rows.map((r) => r.poster);
  };

  it("keeps the path of a plain file under Episodes, named poster/<id>.jpg, for a row that is not gated, and says only yes", () => {
    const posters = posterOf(world());
    assert.deepEqual(posters, ["no", "yes", "no", "no", "no"]);
  });

  it("keeps none for a gated row, even when the path and the file are right", () => {
    assert.deepEqual(posterOf(world({ gated: true })), ["no", "no", "no", "no", "no"]);
  });

  it("refuses a path outside Episodes, one named for another id, one with .., a relative one and a link", () => {
    assert.deepEqual(posterOf(world({ at: (w) => join(w.root, "elsewhere", "x", "poster", "v20261210-0900-b2.jpg") })), ["no", "no", "no", "no", "no"], "outside");
    assert.deepEqual(posterOf(world({ named: "v20261210-0900-zz" })), ["no", "no", "no", "no", "no"], "another id");
    assert.deepEqual(posterOf(world({ at: (w) => `${w.folder}/poster/../poster/v20261210-0900-b2.jpg` })), ["no", "no", "no", "no", "no"], "dot dot");
    assert.deepEqual(posterOf(world({ at: () => "poster/v20261210-0900-b2.jpg" })), ["no", "no", "no", "no", "no"], "relative");
    assert.deepEqual(posterOf(world({ at: (w) => join(w.folder, "v20261210-0900-b2.jpg") })), ["no", "no", "no", "no", "no"], "not in poster/");
    assert.deepEqual(posterOf(world({ at: (w) => join(w.folder, "other", "v20261210-0900-b2.jpg") })), ["no", "no", "no", "no", "no"], "wrong folder name");
    const linked = world({ at: (w) => join(w.folder, "poster", "v20261210-0900-b2.jpg") });
    rmSync(linked.path);
    const real = join(linked.root, "real.jpg");
    writeFileSync(real, "jpeg");
    symlinkSync(real, linked.path);
    assert.deepEqual(posterOf(linked), ["no", "no", "no", "no", "no"], "link");
    // A file that is not there, and a folder where the file should be.
    const gone = world();
    rmSync(gone.path);
    assert.deepEqual(posterOf(gone), ["no", "no", "no", "no", "no"], "gone");
  });

  it("refuses every poster when the line names no Episodes folder", () => {
    const made = world();
    const layout = JSON.parse(made.line);
    layout.watch = [];
    assert.deepEqual(shown(JSON.stringify(layout)).rows.map((r) => r.poster), ["no", "no", "no", "no", "no"]);
  });

  it("never holds a poster's path among the words a row may draw or copy", () => {
    const made = world();
    const answer = shown(made.line);
    for (const row of answer.rows) {
      for (const word of row.words) {
        assert.equal(word.includes("poster"), false, word);
        assert.equal(word.includes(made.root), false, `a word holds the world's root: ${word}`);
        assert.equal(word.includes(made.episodes), false, `a word holds the Episodes folder: ${word}`);
      }
    }
    assert.ok(answer.rows.some((row) => row.words.length > 0), "the rows have words to check");
  });

  it("draws the poster in the 72 × 44 tile, cut square and skipped by a screen reader, reads it off the main thread without following a link, and never when it is dataless", () => {
    const views = readFileSync(join(dirname(LIBRARY_SWIFT), "LibraryViews.swift"), "utf8");
    assert.match(views, /Image\(nsImage: poster\)\.resizable\(\)\.scaledToFill\(\)\.frame\(width: 72, height: 44\)\.clipped\(\)\.accessibilityHidden\(true\)/);
    const images = readFileSync(join(dirname(LIBRARY_SWIFT), "PosterImages.swift"), "utf8");
    for (const want of ["O_NOFOLLOW", "0x4000_0000", "CGImageSourceCreateThumbnailAtIndex", "queue.async", "final class PosterImages: ObservableObject"]) assert.ok(images.includes(want), want);
    // The most a poster may weigh is Node's (edit.js POSTER_MOST_BYTES), and the longest side kept is the poster's own, so that an upright clip fills a 72 × 44 tile at twice its size.
    assert.match(images, /private let mostBytes = 524_288\b/);
    assert.match(images, /private let thumbnailPixels = 288\b/);
  });
});

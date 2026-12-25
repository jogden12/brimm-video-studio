// The move to Applications and Uninstall, from tool/studio-app/Sources/Mover.swift and Uninstall.swift, asked through studio-check
// (Phase 6, Task 12). Each test works in a folder of its own. The move uses the real ditto and xattr; Uninstall starts only the
// temp app's own stand-in node and install.sh, never the real ones. The app's model, AppModel.swift, is checked by a typecheck of all
// the sources and by its text (Task 13), and by hand in its windows.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { STAGES, WORDS } from "../library.js";
import { FONTS, MODULES, check, checkerPath, noChecker, sparkleForTests } from "./studio-app-check.js";

const APP_NAME = "BRIMM Video Studio.app";
const NOT_MOVED = "BRIMM Video Studio could not be moved to your Applications folder. Drag it there in Finder, then open it again.";
const CANNOT_TELL = "BRIMM Video Studio could not tell whether it is at work, so nothing was stopped.";
const NOT_STOPPED = "BRIMM Video Studio could not stop its background job. Open it again and choose Repair.";
const RUN_LOCK_BUSY = "A setup, repair or update of BRIMM Video Studio is under way on this Mac, so nothing was stopped. Try again once it has finished.";

/** studio-check's answer to `command` with `args`, which must have ended with 0. */
function ask(command, args = [], options) {
  const ran = check(command, args, options);
  assert.equal(ran.status, 0, `studio-check ${command} ${args.join(" ")} ended with ${ran.status}: ${ran.stderr}`);
  return ran.json;
}

/** The folders this file has made, each removed when the file ends. */
const folders = [];
after(() => {
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

/** A new folder for one test. */
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), "brimm-studio-model-"));
  folders.push(dir);
  return dir;
};

/** studio-check move with `args`: { said, asked }, the sentence or null, and whether it asked whether this Mac is at work. */
const move = (args) => ask("move", args);

/** A BRIMM Video Studio.app in `parent` that holds one file, `Contents/marker`, with `text` in it. */
function makeBundle(parent, text) {
  const app = join(parent, APP_NAME);
  mkdirSync(join(app, "Contents"), { recursive: true });
  writeFileSync(join(app, "Contents", "marker"), text);
  return app;
}

/** Whether `path` carries the quarantine flag, asked of the real xattr. */
const quarantined = (path) => spawnSync("/usr/bin/xattr", ["-p", "com.apple.quarantine", path], { encoding: "utf8" }).status === 0;

// The first test may wait for the compile, which has its own 180-second limit.
before(() => {
  if (!noChecker) checkerPath();
}, { timeout: 200000 });

describe("the move to Applications", { skip: noChecker }, () => {
  it("the app is copied into the folder and loses its quarantine flag", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const marked = spawnSync("/usr/bin/xattr", ["-w", "com.apple.quarantine", "0081;0;Safari;", source]);
    assert.equal(marked.status, 0);
    assert.ok(quarantined(source));
    const target = join(here, "Applications");
    mkdirSync(target);
    assert.equal(move([source, target, join(here, "Trash")]).said, null);
    const moved = join(target, APP_NAME);
    assert.equal(readFileSync(join(moved, "Contents", "marker"), "utf8"), "new");
    assert.equal(quarantined(moved), false);
    assert.ok(existsSync(join(source, "Contents", "marker")));
  });

  it("a folder that is not there is made", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const target = join(here, "home", "Applications");
    assert.equal(move([source, target, join(here, "Trash")]).said, null);
    assert.equal(readFileSync(join(target, APP_NAME, "Contents", "marker"), "utf8"), "new");
  });

  it("with no copy there, whether this Mac is at work is never asked", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const target = join(here, "Applications");
    mkdirSync(target);
    assert.deepEqual(move([source, target, join(here, "Trash"), "busy:An import is at work."]), { said: null, asked: false });
    assert.equal(readFileSync(join(target, APP_NAME, "Contents", "marker"), "utf8"), "new");
  });

  it("an older copy goes to the Trash, and the new one takes its place", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const target = join(here, "Applications");
    makeBundle(target, "old");
    const trash = join(here, "Trash");
    mkdirSync(trash);
    assert.deepEqual(move([source, target, trash, "idle"]), { said: null, asked: true });
    assert.equal(readFileSync(join(trash, APP_NAME, "Contents", "marker"), "utf8"), "old");
    assert.equal(readFileSync(join(target, APP_NAME, "Contents", "marker"), "utf8"), "new");
    assert.deepEqual(readdirSync(target), [APP_NAME]);
  });

  it("an older copy is left as it was while this Mac is at work", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const target = join(here, "Applications");
    makeBundle(target, "old");
    const trash = join(here, "Trash");
    mkdirSync(trash);
    const line = "An import is at work: it holds its lock (process 5). Nothing was moved: try again when it is done.";
    assert.deepEqual(move([source, target, trash, `busy:${line}`]), { said: line, asked: true });
    assert.equal(readFileSync(join(target, APP_NAME, "Contents", "marker"), "utf8"), "old");
    assert.deepEqual(readdirSync(trash), []);
    assert.deepEqual(readdirSync(target), [APP_NAME]);
  });

  it("a link at the destination that leads nowhere goes to the Trash too", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const target = join(here, "Applications");
    mkdirSync(target);
    symlinkSync(join(here, "not-there"), join(target, APP_NAME));
    const trash = join(here, "Trash");
    mkdirSync(trash);
    assert.deepEqual(move([source, target, trash]), { said: null, asked: true });
    assert.ok(lstatSync(join(trash, APP_NAME)).isSymbolicLink());
    assert.equal(readFileSync(join(target, APP_NAME, "Contents", "marker"), "utf8"), "new");
  });

  it("a move that fails leaves nothing half-made", () => {
    const here = folder();
    const target = join(here, "Applications");
    mkdirSync(target);
    assert.equal(move([join(here, "Downloads", APP_NAME), target, join(here, "Trash")]).said, NOT_MOVED);
    assert.deepEqual(readdirSync(target), []);
  });

  it("a later step that fails leaves nothing half-made", () => {
    const here = folder();
    const source = makeBundle(join(here, "Downloads"), "new");
    const target = join(here, "Applications");
    makeBundle(target, "old");
    assert.deepEqual(move([source, target, join(here, "Trash")]), { said: NOT_MOVED, asked: true });
    assert.equal(readFileSync(join(target, APP_NAME, "Contents", "marker"), "utf8"), "old");
    assert.deepEqual(readdirSync(target), [APP_NAME]);
  });
});

/**
 * A new temp app whose node and install.sh are stand-in scripts. Each writes its arguments as one line into `ran` and then runs
 * its body: `node` and `install` are the bodies, such as "exit 0". Uninstall calls the stand-in node for busy.js and for
 * run-lock.js, so a body tells them apart with `case "$1" in *run-lock.js) ... ;; esac`. The checker's home is the folder's own
 * `home`.
 */
function makeApp({ node = "exit 0", install = "exit 0" } = {}) {
  const here = folder();
  const app = join(here, APP_NAME);
  const bin = join(app, "Contents", "Resources", "node", "bin");
  const studio = join(app, "Contents", "Resources", "Studio");
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(studio, "tool"), { recursive: true });
  mkdirSync(join(here, "home"));
  const ran = join(here, "ran");
  const script = (body) => ["#!/bin/sh", `printf '%s\\n' "$*" >> '${ran}'`, body, ""].join("\n");
  writeFileSync(join(bin, "node"), script(node));
  chmodSync(join(bin, "node"), 0o755);
  writeFileSync(join(studio, "tool", "install.sh"), script(install));
  const env = { HOME: join(here, "home"), PATH: "/usr/bin:/bin" };
  return { app, studio, ran, env };
}

/** The lines of the `ran` file, or none when it is not there. */
const ranLines = (path) => (existsSync(path) ? readFileSync(path, "utf8").replace(/\n$/, "").split("\n") : []);

/** The line the stand-in node writes when Uninstall asks run-lock.js to run install.sh --remove. */
const removeLine = (made) => `${made.studio}/tool/run-lock.js run /bin/zsh ${made.studio}/tool/install.sh --remove`;

/** studio-check uninstall for `made`, with `fake` yes or no. */
const uninstall = (made, fake = "no") => ask("uninstall", [made.app, fake], { env: made.env });

describe("Uninstall", { skip: noChecker }, () => {
  it("Uninstall asks whether this Mac is at work, then stops the job, and starts nothing else", () => {
    const made = makeApp();
    assert.equal(uninstall(made), "removed");
    assert.deepEqual(ranLines(made.ran), [`${made.studio}/tool/busy.js idle-why`, removeLine(made)]);
  });

  it("a Mac at work is told so, and nothing is stopped", () => {
    const line = "An import is at work: it holds its lock (process 5).";
    const made = makeApp({ node: `printf '%s\\n' '${line}'\nexit 1` });
    assert.deepEqual(uninstall(made), { notice: line });
    assert.ok(!ranLines(made.ran).some((said) => said.includes("run-lock.js")));
  });

  it("a refusal on stderr is the notice when stdout is empty", () => {
    const line = "busy.js could not read the lock.";
    const made = makeApp({ node: `printf '%s\\nmore\\n' '${line}' >&2\nexit 2` });
    assert.deepEqual(uninstall(made), { notice: line });
    assert.ok(!ranLines(made.ran).some((said) => said.includes("run-lock.js")));
  });

  it("with neither, the fallback sentence", () => {
    const made = makeApp({ node: "exit 2" });
    assert.deepEqual(uninstall(made), { notice: CANNOT_TELL });
    assert.ok(!ranLines(made.ran).some((said) => said.includes("run-lock.js")));
  });

  it("a job that cannot be stopped says to choose Repair", () => {
    const made = makeApp({ node: 'case "$1" in *run-lock.js) exit 1 ;; esac\nexit 0' });
    assert.deepEqual(uninstall(made), { notice: NOT_STOPPED });
    assert.deepEqual(ranLines(made.ran).slice(1), [removeLine(made)]);
  });

  it("a setup, repair or update under way is waited for, and one that outlasts the wait is said", () => {
    const made = makeApp({ node: `case "$1" in *run-lock.js) printf '%s\\n' '${RUN_LOCK_BUSY}'; exit 75 ;; esac\nexit 0` });
    assert.deepEqual(uninstall(made), { notice: RUN_LOCK_BUSY });
    assert.deepEqual(ranLines(made.ran).slice(1), [removeLine(made)]);
  });

  it("whatever run-lock.js says when it ran nothing is the notice, and a 75 with no line says to choose Repair", () => {
    // run-lock.js may end with 75 and a line of its own, such as a Mac found at work once the wait is over.
    const line = "An import is at work: it holds its lock (process 5).";
    const atWork = makeApp({ node: `case "$1" in *run-lock.js) printf '%s\\n' '${line}'; exit 75 ;; esac\nexit 0` });
    assert.deepEqual(uninstall(atWork), { notice: line });
    const silent = makeApp({ node: 'case "$1" in *run-lock.js) exit 75 ;; esac\nexit 0' });
    assert.deepEqual(uninstall(silent), { notice: NOT_STOPPED });
    // run-lock.js is the app's own child, never started through a shell, so a wait whose app has quit sees its parent gone.
    assert.match(source("Uninstall.swift"), /Command\(program: node, arguments: \[\(tool as NSString\)\.appendingPathComponent\("run-lock\.js"\), "run"/);
  });

  it("a stand-in build's Uninstall starts no program", () => {
    const made = makeApp();
    assert.equal(uninstall(made, "yes"), "removed");
    assert.equal(existsSync(made.ran), false);
  });
});

/** studio-check run: the app's own runToEnd, which Uninstall and the move use, started on `program` with `args`. */
const run = (program, args = []) => ask("run", [program, ...args], { env: { HOME: folder(), PATH: "/usr/bin:/bin" } });

describe("the app's program runner", { skip: noChecker }, () => {
  it("gives the status, the whole output and the whole error", () => {
    assert.deepEqual(run("/bin/sh", ["-c", "printf out; printf err >&2; exit 3"]), { status: 3, out: "out", err: "err" });
  });

  it("reads a full pipe on both sides without stopping the program", () => {
    const ran = run("/bin/sh", ["-c", "head -c 200000 /dev/zero | tr '\\0' a; head -c 200000 /dev/zero | tr '\\0' b >&2"]);
    assert.equal(ran.status, 0);
    assert.equal(ran.out.length, 200000);
    assert.equal(ran.err.length, 200000);
  });

  it("a program that cannot be started gives 127", () => {
    assert.deepEqual(run(join(folder(), "not-there")), { status: 127, out: "", err: "" });
  });

  it("a program ended by a signal gives 128 and the signal", () => {
    assert.equal(run("/bin/sh", ["-c", "kill -9 $$"]).status, 137);
  });

  it("a program it runs for the app gets the app's own environment: HOME is kept, and a stray variable never reaches it", () => {
    const home = folder();
    const ran = ask("run", ["/bin/sh", "-c", "printf '%s|%s' \"$HOME\" \"$STRAY\""], { env: { HOME: home, PATH: "/usr/bin:/bin", STRAY: "x" } });
    assert.equal(ran.out, `${home}|`);
  });
});

const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const SAMPLE_GUIDE = fileURLToPath(new URL("../studio-app/sample-guide.js", import.meta.url));
const TOOL = fileURLToPath(new URL("..", import.meta.url));

describe("the real guide for a stand-in build", () => {
  it("sample-guide.js prints the real guide for a sample Mac", () => {
    const ran = spawnSync(process.execPath, [SAMPLE_GUIDE, TOOL, "1.0.0-beta.1", "7"], { encoding: "utf8", timeout: 60000 });
    assert.equal(ran.status, 0, ran.stderr);
    for (const words of ["Studio Test Mac", "1.0.0-beta.1", "<li>HyperFrames</li>", "<h2>Notes</h2>", 'url("data:font/']) assert.ok(ran.stdout.includes(words), words);
    assert.equal(ran.stdout.includes("{{"), false);
    assert.equal(ran.stderr, "");
  });

  it("sample-guide.js with the wrong number of words says how it is called and ends with 2", () => {
    for (const args of [[], [TOOL, "1.0.0"], [TOOL, "1.0.0", "7", "more"]]) {
      const ran = spawnSync(process.execPath, [SAMPLE_GUIDE, ...args], { encoding: "utf8", timeout: 60000 });
      assert.equal(ran.status, 2, args.join(" "));
      assert.equal(ran.stdout, "");
      assert.match(ran.stderr, /^node sample-guide\.js <tool folder> <version> <build>\n$/);
    }
  });
});

/** The names of the Swift files in Sources/. */
const swiftFiles = () => readdirSync(SOURCES).filter((name) => name.endsWith(".swift")).sort();

/** The text of the Sources/ file `name`. */
const source = (name) => readFileSync(join(SOURCES, name), "utf8");

// The one quit the app cancels: hers, at the chat's question while Claude is answering (L5, part 2).
const CHAT_CANCEL = "if model.chat.state.answering, !chatAlert(LibraryWords.stillAnswering, LibraryWords.quitChatText, act: LibraryWords.quitStop) { return .terminateCancel }";
const cancels = (text) => text.split("\n").filter((line) => line.includes(".terminateCancel")).map((line) => line.trim());

/** Typechecks every Swift file in Sources/ with `more` flags, and asserts that it passed with no warning. */
function typecheck(more = []) {
  mkdirSync(MODULES, { recursive: true });
  const flags = ["-typecheck", "-swift-version", "5", "-target", "arm64-apple-macos13.0", "-module-cache-path", MODULES, ...more];
  const ran = spawnSync("/usr/bin/swiftc", [...flags, ...swiftFiles().map((name) => join(SOURCES, name))], { encoding: "utf8", timeout: 180000 });
  assert.equal(ran.status, 0, `swiftc -typecheck ended with ${ran.status}:\n${(ran.stderr ?? "").split("\n").slice(-20).join("\n")}`);
  const said = `${ran.stdout ?? ""}${ran.stderr ?? ""}`;
  assert.equal(said.includes("warning:"), false, said.split("\n").slice(0, 20).join("\n"));
}

/** The folder that holds Sparkle.framework for the typecheck, or null. */
const SPARKLE = sparkleForTests();

/** The text of `text` from `start` to the end of the function that begins there: the next line that is four spaces and a brace. */
function body(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n    }\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}

/** The text of `text` from `start` to the end of the closure that begins there: the next line that is eight spaces and a brace. */
function closure(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n        }\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}

/** The text of `text` from `start` to the end of the top-level function that begins there: the next line that is a brace alone. */
function topLevel(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n}\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}

/** `text` without its lines that are only a comment, so that only code is asked. */
const codeOf = (text) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

/** Every index at which `word` occurs in `text`. */
function indexesOf(text, word) {
  const found = [];
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) found.push(at);
  return found;
}

/** The fonts folder in tool/brand that the build copies the library window's fonts from. */
const BRAND_FONTS = fileURLToPath(new URL("../brand/fonts/", import.meta.url));

/** What the library window's eight kinds of type must resolve to (library window design, 5.1, "Type" and "Rows"). */
const LIBRARY_TYPE = {
  heading: { family: "Bodoni Moda", weight: 600, size: 28 },
  name: { family: "Bodoni Moda", weight: 600, size: 26 },
  ui: { family: "Josefin Sans", weight: 400, size: 16 },
  uiMedium: { family: "Josefin Sans", weight: 500, size: 16 },
  small: { family: "Josefin Sans", weight: 400, size: 14 },
  smallMedium: { family: "Josefin Sans", weight: 500, size: 14 },
  label: { family: "Josefin Sans", weight: 500, size: 12 },
  button: { family: "Josefin Sans", weight: 500, size: 14 }
};

describe("the library window's fonts", { skip: noChecker }, () => {
  it("each kind of type is the brand's family and weight, from the fonts tool/brand holds, never the system's", () => {
    const fonts = ask("fonts", [BRAND_FONTS]);
    assert.deepEqual(Object.keys(fonts).sort(), Object.keys(LIBRARY_TYPE).sort());
    for (const [kind, want] of Object.entries(LIBRARY_TYPE)) {
      assert.deepEqual(fonts[kind], { ...want, fromFolder: true }, kind);
    }
  });

  it("the three files a build puts in the app are enough", () => {
    // build-app.sh copies only FONTS into Contents/Resources/Fonts (studio-app-build.test.js holds it to the same list).
    const dir = folder();
    for (const name of FONTS) copyFileSync(join(BRAND_FONTS, name), join(dir, name));
    const fonts = ask("fonts", [dir]);
    for (const [kind, want] of Object.entries(LIBRARY_TYPE)) assert.deepEqual(fonts[kind], { ...want, fromFolder: true }, kind);
  });

  it("with no fonts in the folder, none is taken from it: the check cannot pass on fonts this Mac has of its own", () => {
    const fonts = ask("fonts", [folder()]);
    for (const kind of Object.keys(LIBRARY_TYPE)) assert.equal(fonts[kind].fromFolder, false, kind);
  });
});

/** The words of every button a video's row in the list can carry (library.js STAGES). */
const ROW_BUTTONS = [...new Set(Object.values(STAGES).map((stage) => stage.button?.label).filter(Boolean))];

/** The words of every button the details can show: a HyperFrames project's, those at the details' foot and a file's (library.js WORDS). */
const DETAIL_BUTTONS = [WORDS.open, WORDS.makeReel, WORDS.play, WORDS.archive, WORDS.free, WORDS.showInFinder, WORDS.download, WORDS.keepCloud, WORDS.copyTo, WORDS.moveToTrash, WORDS.deleteFromDropbox];

describe("a button's words", () => {
  /** What studio-check says of each of `words` as a button's, set in the brand's fonts: the whole points its one line takes (`line`)
      and its widest word takes (`least`). */
  const widths = (...words) => ask("button-width", [BRAND_FONTS, ...words]);

  /** The width studio-check gives a row's button (buttonShare) for each `[room, name, line, least]`. */
  const shares = (...cases) => ask("button-share", cases.flat().map(String));

  /** The points a button's style puts on each side of its words (SetupViews.swift): the main style's and the other's, which agree. */
  const side = () => {
    const sides = [...codeOf(source("SetupViews.swift")).matchAll(/configuration\.label\s*\.padding\(\.horizontal, (\d+)\)/g)].map((found) => Number(found[1]));
    assert.deepEqual(sides, [14, 14], "the main style and the other");
    return sides[0];
  };

  /** A row's Stop while a video is added, which is the app's own word (Library.swift), not the engine's. */
  const stops = () => ["stopAdding", "stopAll"].map((name) => new RegExp(`static let ${name} = "([^"]+)"`).exec(source("Library.swift"))?.[1]);

  it("have a least width, their widest word's: with less, a word is cut, as in 1.8.0", { skip: noChecker }, () => {
    // 24 Dec 2026, in the list at the window's least width: OPEN IN / HYPERFRA / MES, and UNARCHIV / E.
    const [open, hyperFrames, unarchive, hyperfra, unarchiv] = widths("Open in HyperFrames", "HyperFrames", "Unarchive", "Hyperfra", "Unarchiv");
    assert.deepEqual(open, { words: "Open in HyperFrames", line: 199, least: 121 });
    assert.equal(open.least, hyperFrames.line, "its least width is HYPERFRAMES whole");
    assert.deepEqual(unarchive, { words: "Unarchive", line: 98, least: 98 }, "a button of one word is never narrower than the word");
    assert.ok(hyperfra.line < open.least, "HYPERFRA alone takes less than the least width, so the word cannot be cut there");
    assert.ok(unarchiv.line < unarchive.least, "and UNARCHIV less than its own");
  });

  it("the least width is the widest word's, for every button a row or the details can show", { skip: noChecker }, () => {
    assert.ok(ROW_BUTTONS.includes("Open in HyperFrames") && ROW_BUTTONS.includes("Unarchive"), "the rows' buttons are read from library.js");
    assert.deepEqual(stops(), ["Stop adding", "Stop all adding"], "and a row's Stop from the app");
    assert.ok(DETAIL_BUTTONS.every((words) => typeof words === "string" && words !== ""), "and the details' buttons");
    const all = [...new Set([...ROW_BUTTONS, ...stops(), ...DETAIL_BUTTONS])];
    const each = [...new Set(all.flatMap((words) => words.split(" ")))];
    const said = new Map(widths(...all, ...each).map((one) => [one.words, one]));
    for (const words of all) {
      assert.equal(said.get(words).least, Math.max(...words.split(" ").map((word) => said.get(word).line)), words);
      assert.ok(said.get(words).least <= said.get(words).line, words);
      // A line of text may end after a hyphen, a dash or a slash as well as at a space: no button's words have one to end at.
      assert.doesNotMatch(words, /[-\u2010-\u2015\/]/, words);
    }
    // The words are measured as a button sets them, in capitals, and no words take no width.
    assert.deepEqual(widths("open in hyperframes", "OPEN IN HYPERFRAMES").map((one) => [one.line, one.least]), [[199, 121], [199, 121]]);
    assert.deepEqual(widths(""), [{ words: "", line: 0, least: 0 }]);
  });

  it("a row's button has its one line beside a name that leaves room for it, else half the row or what the name leaves, and never less than its widest word", { skip: noChecker }, () => {
    // The narrowest row has 243 points for its name and its button. Open in HyperFrames is 227 on one line and 149 at its widest
    // word; half the row, which a stack gave it in 1.8.0, is 121.5.
    assert.deepEqual(shares([243, 400, 227, 149]), [149], "it has its widest word, and the name what is left");
    assert.deepEqual(shares([243, 400, 126, 126]), [126], "UNARCHIVE is one word, and is never cut");
    // With room for both, both are whole, even when the button's line is more than half.
    assert.deepEqual(shares([463, 236, 227, 149], [243, 100, 127, 90], [243, 0, 227, 149]), [227, 127, 227]);
    // Short of room for both, half each, or what a shorter name leaves: the button's words go onto another line.
    assert.deepEqual(shares([243, 400, 170, 95], [243, 100, 220, 89], [243, 130, 170, 95]), [121.5, 143, 121.5]);
    // In a row narrower than the window allows, it still keeps its widest word.
    assert.deepEqual(shares([100, 400, 227, 149], [0, 0, 227, 149], [-32, 50, 227, 149]), [149, 149, 149]);
    // Its numbers come in fours, and each is a number.
    for (const args of [["243", "400", "227"], ["243", "400", "227", "149", "243"], ["243", "400", "227", "wide"]]) {
      assert.equal(check("button-share", args).status, 2, args.join(" "));
    }
  });

  it("a row's button and name are never worse off than a stack's halves left them, but where a half would cut a word", { skip: noChecker }, () => {
    const pad = 2 * side();
    const cases = [];
    // Each button beside each name, in rows from none to 700 points wide: the rooms of one button and name follow each other.
    for (const one of widths(...ROW_BUTTONS, ...stops())) {
      for (let name = 0; name <= 500; name += 25) for (let room = 0; room <= 700; room += 10) cases.push([room, name, one.line + pad, one.least + pad]);
    }
    const said = shares(...cases);
    assert.equal(said.length, cases.length);
    cases.forEach(([room, name, line, least], at) => {
      const share = said[at];
      const where = `a button ${line} on one line and ${least} at its least, beside a name ${name} wide, in ${room}`;
      assert.ok(share >= least && share <= line, where);
      // A stack offered the button half the room, or what a shorter name left of it.
      assert.ok(share >= Math.min(line, room / 2), where);
      if (name + line <= room) assert.equal(share, line, where);
      // And the name half, or what a narrower button left: it has less only when the button's widest word needs it.
      const named = Math.min(name, room - share);
      if (least <= Math.max(room - name, room / 2)) assert.ok(named >= Math.min(name, room / 2), where);
      else assert.equal(share, least, where);
      // A wider row never gives the button less, so its words change lines once as the window grows, and not back again.
      if (room > 0) assert.ok(share >= said[at - 1], where);
    });
  });

  it("in the narrowest row the window allows, every button keeps its widest word and the name beside it at least 90 points", { skip: noChecker }, () => {
    const views = codeOf(source("LibraryViews.swift"));
    const page = topLevel(views, "struct LibraryPage");
    const row = topLevel(views, "private struct LibraryRowView");
    const points = (found) => Number(found?.[1]);
    const sidebar = points(/LibrarySidebar\(model: model\)\.frame\(width: (\d+)\)/.exec(page));
    const details = points(/LibraryDetails\(model: model, row: .*\)\.frame\(width: (\d+)\)/.exec(page));
    const paneLine = points(/\.frame\(width: (\d+)\)/.exec(topLevel(views, "struct PaneLine")));
    const padding = points(/\.padding\(\.horizontal, (\d+)\)/.exec(row));
    const spacing = points(/HStack\(spacing: (\d+)\) \{\s*Tile\(/.exec(row));
    const tile = points(/\.frame\(width: (\d+), height: 44\)/.exec(topLevel(views, "private struct Tile")));
    const between = points(/private let between: CGFloat = (\d+)/.exec(topLevel(views, "private struct NameAndButton")));
    // A plain list keeps 17 points of its pane's width from its rows: AppKit's own, measured on macOS 27.
    const list = 17;
    const room = ask("window-size", ["library"]).minWidth - sidebar - 2 * paneLine - details - list - 2 * padding - tile - spacing - between;
    assert.equal(room, 243, "the window's least width, less the sidebar, the details, the lines, the list's own, and the row's padding, tile and spaces");
    const pad = 2 * side();
    const buttons = widths(...ROW_BUTTONS, ...stops());
    // Beside a name longer than any row: the button's share, and what is left for the name.
    const said = shares(...buttons.map((one) => [room, 10000, one.line + pad, one.least + pad]));
    const left = Object.fromEntries(buttons.map((one, at) => [one.words, [said[at], room - said[at]]]));
    for (const [at, one] of buttons.entries()) {
      assert.ok(said[at] >= one.least + pad, `${one.words} has ${said[at]}, and its widest word and its padding take ${one.least + pad}`);
      assert.ok(room - said[at] >= 90, `the name beside ${one.words} has ${room - said[at]}`);
    }
    // The two that 1.8.0 cut: half the room is less than their widest word takes.
    assert.deepEqual(left["Open in HyperFrames"], [149, 94]);
    assert.deepEqual(left.Unarchive, [126, 117]);
    assert.deepEqual(buttons.filter((one) => room / 2 < one.least + pad).map((one) => one.words), ["Open in HyperFrames", "Unarchive"]);
  });

  it("every button the details show fits a line of its pane, and the one that shares its line has room for its widest word", { skip: noChecker }, () => {
    const views = codeOf(source("LibraryViews.swift"));
    // The details' buttons go onto another line whole (WrappedButtons), each at its one line's width, which must fit. The narrowest
    // line a button of the details has: the pane, less its own padding and the FILES table's on each side.
    const pane = Number(/LibraryDetails\(model: model, row: .*\)\.frame\(width: (\d+)\)/.exec(topLevel(views, "struct LibraryPage"))?.[1]);
    const padding = Number(/\.padding\((\d+)\)\s*\.frame\(maxWidth: \.infinity, alignment: \.leading\)/.exec(topLevel(views, "struct LibraryDetails"))?.[1]);
    const inset = Number(/\.padding\(\.horizontal, (\d+)\)\s*\.padding\(\.vertical, \d+\)/.exec(topLevel(views, "private struct FilesTable"))?.[1]);
    assert.ok([pane, padding, inset].every((points) => points > 0), "the details' measures are read from the views");
    const line = pane - 2 * padding - 2 * inset;
    for (const one of widths(...DETAIL_BUTTONS)) {
      const button = one.line + 2 * side();
      assert.ok(button <= line, `${one.words} takes ${button} of the ${line} points a line of the details has`);
    }
    // A HyperFrames project's button is the one that shares its line, with the project's words, in a stack: a stack offers each
    // half of what its spaces leave, at the least, and half holds the button's widest word.
    const project = /HStack\(spacing: (\d+)\) \{\s*Text\(project\.words\)[^\n]*\s*Spacer\(minLength: (\d+)\)\s*if let action = project\.action \{\s*LibraryButton\(/.exec(topLevel(views, "struct LibraryDetails"));
    assert.ok(project, "the project's line is a stack of its words, a space and its button");
    const half = (pane - 2 * padding - 2 * Number(project[1]) - Number(project[2])) / 2;
    assert.equal(half, 150);
    for (const one of widths(WORDS.open, WORDS.makeReel)) {
      assert.ok(one.least + 2 * side() <= half, `${one.words} keeps its widest word in ${half} points`);
    }
  });

  it("each kind of row lays its name and its button out by buttonShare, with the button's own words, and nothing cuts a button's words short or shrinks them", () => {
    const views = codeOf(source("LibraryViews.swift"));
    const layout = topLevel(views, "private struct NameAndButton");
    // The button's least width is its one line less what its words can give up: down to their widest word.
    assert.match(layout, /give = words\.map \{ LibraryType\.buttonLineWidth\(of: \$0\) - LibraryType\.buttonLeastWidth\(of: \$0\) \} \?\? 0/);
    assert.match(layout, /let line = subviews\[1\]\.sizeThatFits\(\.unspecified\)\.width/);
    assert.match(layout, /buttonShare\(room: Double\(width - between\), name: Double\(name\), line: Double\(line\), least: Double\(line - give\)\)/);
    // The button is offered that width, when it is measured and when it is placed at the row's end; the name has what it leaves.
    assert.match(layout, /let offer = ProposedViewSize\(width: CGFloat\(share\), height: nil\)/);
    assert.match(layout, /let size = subviews\[1\]\.sizeThatFits\(offer\)\s*return \(min\(name, max\(width - between - size\.width, 0\)\), \(offer, size\)\)/);
    assert.match(layout, /subviews\[1\]\.place\(at: CGPoint\(x: bounds\.maxX, y: bounds\.midY\), anchor: \.trailing, proposal: button\.offer\)/);
    // A video's row, a row of one being added, and a row of a place's listing: each gives the layout the words its button shows.
    const rows = [
      ["private struct LibraryRowView", /NameAndButton\(words: row\.button\?\.label\) \{[\s\S]*if let button = row\.button, let look \{\s*LibraryButton\(model: model, words: button\.label, /],
      ["private struct AddingRowView", /NameAndButton\(words: model\.adds\.stopWords\(row\)\) \{[\s\S]*if let words = model\.adds\.stopWords\(row\) \{\s*LibraryButton\(model: model, words: words\) /],
      ["struct PlaceListPane", /NameAndButton\(words: item\.action\?\.label\) \{[\s\S]*if let action = item\.action \{\s*LibraryButton\(model: model, words: action\.label\) /]
    ];
    for (const [name, shape] of rows) {
      const row = topLevel(views, name);
      assert.match(row, shape, name);
      // The space a stack kept between the two is the layout's now.
      assert.doesNotMatch(row, /Spacer\(/, name);
    }
    // Short of room for one line, a button's words go onto another, whole: nothing holds them to one line, cuts them or shrinks them.
    assert.doesNotMatch(topLevel(views, "struct ButtonWords"), /lineLimit|fixedSize|truncationMode|minimumScaleFactor|allowsTightening/);
    assert.doesNotMatch(topLevel(views, "private struct LibraryButton"), /lineLimit|fixedSize|truncationMode|minimumScaleFactor|allowsTightening/);
  });
});

describe("the app's sources", () => {
  it("the app's sources typecheck, and the typecheck prints no warning", { skip: noChecker, timeout: 180000 }, () => {
    typecheck();
  });

  it("the sources typecheck with Sparkle's framework", {
    skip: noChecker || (!SPARKLE && "Sparkle is not on this Mac for the tests: set BRIMM_SPARKLE, or run fetch-sparkle.sh"),
    timeout: 180000
  }, () => {
    typecheck(["-F", SPARKLE]);
  });

  it("only one file names Sparkle, inside canImport", () => {
    for (const name of swiftFiles().filter((name) => name !== "SparkleUpdater.swift")) {
      const text = source(name);
      assert.ok(!/\bimport Sparkle\b/.test(text), `${name} imports Sparkle`);
      assert.ok(!/\b(SPU|SU)[A-Z][a-z]/.test(text), `${name} names one of Sparkle's types`);
    }
    const lines = source("SparkleUpdater.swift")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("//"));
    assert.equal(lines[0], "#if canImport(Sparkle)");
    assert.equal(lines.at(-1), "#endif");
    assert.equal(lines.filter((line) => line === "#else").length, 1);
  });

  it("the model asks the gate, and never decides itself", () => {
    const text = source("AppModel.swift");
    for (const name of ["gateNext(", "markDue(", "waitedTooLong(", "mayCheckForUpdates("]) assert.ok(text.includes(name), `AppModel.swift never asks ${name}`);
    assert.ok(!text.includes("Process()"), "AppModel.swift starts a program of its own");
  });

  it("a quit asks the update's rule where it used to end at once", () => {
    const text = source("AppDelegate.swift");
    const asked = text.slice(text.indexOf("func applicationShouldTerminate"), text.indexOf("private func cancelWaitEnded"));
    const from = asked.indexOf("case .now:");
    assert.ok(from >= 0, "applicationShouldTerminate has no case .now");
    const branch = asked.slice(from, asked.indexOf("case ", from + "case .now:".length));
    assert.ok(branch.includes("updateQuit("), "a quit that may end at once never asks updateQuit");
    assert.deepEqual(cancels(text), [CHAT_CANCEL], "AppDelegate.swift cancels a quit");
    assert.ok(text.includes("reply(toApplicationShouldTerminate: true)"), "AppDelegate.swift never gives AppKit its reply");

    // Each arm of the update's rule, by itself.
    const start = asked.indexOf("switch updateQuit(model.update)");
    assert.ok(start >= 0, "applicationShouldTerminate never switches on updateQuit(model.update)");
    const inner = asked.slice(start, asked.indexOf("case .cancel:"));
    const arm = (name, next) => {
      const at = inner.indexOf(`case .${name}:`);
      assert.ok(at >= 0, `the update's rule has no case .${name}`);
      return inner.slice(at, next ? inner.indexOf(`case .${next}:`) : undefined);
    };
    assert.ok(arm("now", "end").includes("return .terminateNow"), "a quit with no check under way does not end at once");
    const inOrder = (said, words, what) => {
      let at = -1;
      for (const word of words) {
        const next = said.indexOf(word, at + 1);
        assert.ok(next > at, `${what}: ${word} is missing or out of order`);
        at = next;
      }
      assert.ok(!said.includes(".terminateNow"), `${what} ends at once`);
    };
    inOrder(arm("end", "hold"), ["replyOwed = true", "model.endForQuit()", "return .terminateLater"], "a quit while waiting");
    inOrder(arm("hold"), ["replyOwed = true", "model.holdForQuit()", "return .terminateLater"], "a quit from Offered on");

    const model = source("AppModel.swift");
    const hold = body(model, "func holdForQuit()");
    for (const words of ["quitWaiting = true", "screen = .updates"]) assert.ok(hold.includes(words), `holdForQuit never holds ${words}`);
    assert.ok(body(model, "func endForQuit()").includes("replyToQuit"), "endForQuit never replies to the quit");
    assert.ok(closure(model, "onSkipped = {").includes("replyToQuit"), "a skip never replies to a quit that waits");
  });

  it("a quit while videos are being added asks first, then follows today's rule (plan L2 Task 16)", () => {
    const text = source("AppDelegate.swift");
    const asked = text.slice(text.indexOf("func applicationShouldTerminate"), text.indexOf("private func cancelWaitEnded"));
    const ask = asked.indexOf("if addQuit(adding: model.isAdding) == .ask");
    assert.ok(ask >= 0, "applicationShouldTerminate never asks addQuit(adding: model.isAdding)");
    assert.ok(ask < asked.indexOf("switch model.quit"), "addQuit is asked after today's rule");
    assert.ok(!asked.includes("switch addQuit"), "applicationShouldTerminate switches on addQuit");
    // The alert says the four quit lines, in the window's own words.
    const alert = asked.slice(ask, asked.indexOf("switch model.quit"));
    for (const words of ["NSAlert()", "LibraryWords.quitTitle", "LibraryWords.quitText", "LibraryWords.quitStop", "LibraryWords.quitWait"]) {
      assert.ok(alert.includes(words), `the quit's alert never names ${words}`);
    }
    assert.ok(alert.indexOf("LibraryWords.quitStop") < alert.indexOf("LibraryWords.quitWait"), "Stop and quit is not the first button");
    // Stop and quit stops adding, waits for its end or the cancel's limit, and SIGTERMs it then.
    for (const words of ["model.stopAdding()", "cancelWaitLimit", "return .terminateLater"]) assert.ok(alert.includes(words), `a quit while adding never holds ${words}`);
    assert.ok(!alert.includes(".terminateNow"), "a quit while adding ends at once");
    assert.deepEqual(cancels(text), [CHAT_CANCEL], "AppDelegate.swift cancels a quit");
    assert.ok(body(text, "private func addWaitEnded()").includes("model.stopAddingNow()"), "the limit never stops add.js");
    // Once adding has ended, today's rule runs, as it would have at once.
    const ended = body(text, "private func addingDone()");
    assert.ok(ended.includes("quitByRule()"), "the end of adding never asks today's rule");
    assert.ok(ended.includes("quitNow()"), "the end of adding never quits");
    // Closing the window is quitting, through it.
    assert.match(body(text, "func windowShouldClose("), /NSApp\.terminate\(nil\)/);
  });

  it("one add.js add runs at a time: the model holds Adding.swift's AddingQueue and starts a client for each run it hands back (plan L2 Task 16)", () => {
    const text = source("AppModel.swift");
    assert.match(text, /@Published private\(set\) var adds = AddingQueue\(\)/);
    assert.match(text, /var adding: \[AddingRow\] \{ adds\.rows \}/);
    assert.match(text, /var isAdding: Bool \{ adds\.isAdding \}/);
    // The queue's arithmetic is AddingQueue's alone, which studio-check's adding-queue runs: none of it is the model's own.
    for (const gone of ["queuedAdds", "addRuns", "addingRun", "addEvents", "func changing(", "stride("]) assert.ok(!codeOf(text).includes(gone), `the model still holds ${gone}`);
    const start = body(text, "func startAdding()");
    assert.match(start, /if let begun = adds\.chose\(sheet, request: request\) \{\s*startAdd\(begun\.request\)\s*\}/);
    const ended = body(text, "private func addEnded(");
    for (const words of ["adder = nil", "LibraryLog.added(", "adds.ended(", "startAdd(", "onAddingDone?()"]) assert.ok(ended.includes(words), `addEnded never holds ${words}`);
    assert.ok(ended.indexOf("LibraryLog.added(") < ended.indexOf("adds.ended("), "the log's code is read once the run's events are let go");
    assert.ok(ended.indexOf("adds.ended(") < ended.indexOf("startAdd("), "addEnded starts no queued run");
    // Each event goes through the queue, and Stop and quit's stop empties the queue before it asks add.js to stop.
    assert.ok(body(text, "private func addSaid(").includes("adds.took(event, now: clock)"), "add.js's events change no row");
    const stop = body(text, "func stopAdding()");
    assert.ok(stop.indexOf("adds.stopAll()") >= 0 && stop.indexOf("adds.stopAll()") < stop.indexOf(".cancel()"), "stopAdding leaves the queue");
    assert.ok(body(text, "func stopAddingNow()").includes(".stop()"), "stopAddingNow never SIGTERMs add.js");
    // A row's Stop goes through the queue's stop(run:), and asks add.js to stop only when that stopped the running Add (Jason, 18 Dec
    // 2026: stop only that add when it's waiting).
    const row = body(text, "func stopAdding(run: Int)");
    assert.match(row, /if adds\.stop\(run: run\) == \.all \{\s*adder\?\.cancel\(\)\s*\}/);
    // The drops that waited are made one drop by Adding.swift's rule, which studio-check's drops-flushed runs.
    assert.ok(body(text, "func flushDrops()").includes("dropsFlushed(pendingDrops)"), "flushDrops keeps its own rule");
  });

  it("a look's sheet is put up only through lookOutcome, and its Add is off once the app is quitting", () => {
    const text = source("AppModel.swift");
    const dropped = body(text, "func dropped(_ paths: [String])");
    assert.match(dropped, /switch lookOutcome\(said\.map \{ readAddLook\(\$0\) \} \?\? \.garbled, paths: paths\)/);
    assert.ok(!dropped.includes("AddSheet(look:"), "the look's onEnd makes a sheet of its own");
    // The views can see that the app is quitting, so that Add, which would start nothing, is drawn off.
    assert.match(text, /@Published private\(set\) var quitting = false/);
  });

  it("a look at a drop is given up at its limit: SIGTERMed, its late line dropped, the foot told, and the drops that waited looked at", () => {
    const text = source("AppModel.swift");
    const dropped = body(text, "func dropped(_ paths: [String])");
    // The limit is sized to the drop (ffprobe's own 10 s for each file) and armed once the look has started.
    assert.ok(dropped.includes("let limit = addLookLimit(paths: paths.count)"), "the look has no limit sized to the drop");
    const started = dropped.indexOf("client.start(request:");
    const armed = dropped.indexOf("DispatchQueue.main.asyncAfter(deadline: .now() + limit)");
    assert.ok(started >= 0 && armed > started, "the look's limit is not armed after it starts");
    // The timer holds the look weakly and gives up only the look it was armed for.
    const timer = dropped.slice(armed);
    assert.match(timer, /\[weak self, weak client\]/);
    assert.match(timer, /self\.addLook === client/);
    assert.match(timer, /lookGivenUp\(client\)/);
    // Given up: its late line and end are dropped, it is SIGTERMed and kept until its end, and the window does not wait for that end,
    // since a look stuck in the kernel may never send it.
    const given = body(text, "private func lookGivenUp(_ client: AddClient)");
    for (const words of ["client.onLine = { _ in }", "client.stop()", "addLook = nil", "libraryState.said(LibraryWords.lookFailed)", "flushDrops()", "givenUpLooks[id] = client"]) {
      assert.ok(given.includes(words), `lookGivenUp never holds ${words}`);
    }
    assert.ok(given.indexOf("client.onLine = { _ in }") < given.indexOf("client.stop()"), "its late line could still be read");
    assert.ok(given.indexOf("addLook = nil") < given.indexOf("flushDrops()"), "the drops that waited are asked before the look is let go");
    assert.match(given, /client\.onEnd = \{ \[weak self\] _ in self\?\.givenUpLooks\[id\] = nil \}/);
    assert.match(text, /private var givenUpLooks: \[ObjectIdentifier: AddClient\] = \[:\]/);
  });

  it("an update window's cycle that failed ends the check, and answers a quit that waits", () => {
    const text = source("AppModel.swift");
    const ended = closure(text, "onEnded = {");
    assert.match(ended, /^onEnded = \{ \[weak self\] error in/, "the model's onEnded takes no argument");
    for (const words of ["endsCheck(", "error != nil", "endCheck(", "replyToQuit"]) assert.ok(ended.includes(words), `onEnded never names ${words}`);
    const sparkle = source("SparkleUpdater.swift");
    assert.equal(indexesOf(sparkle, "var onEnded: ((Error?) -> Void)?").length, 2, "both halves of SparkleUpdater.swift do not give onEnded the error");
    assert.match(sparkle, /didFinishUpdateCycleFor updateCheck: SPUUpdateCheck, error: Error\?\) \{ onEnded\?\(error\) \}/);

    // The backstop: installing begins anew and its marker is limited.
    const gated = body(text, "private func gated(");
    const go = gated.slice(gated.indexOf("case .go:"));
    const installing = go.indexOf("update = .installing");
    assert.ok(installing >= 0 && go.indexOf("began = ", installing) > installing, "installing never takes a new began");
    const tick = body(text, "private func updateTick(");
    assert.match(tick, /let limited = [^\n]*update == \.installing/, "installing's marker is not limited");
  });

  it("the channel comes from the status, and the feed only from the Info.plist", () => {
    const updates = source("Updates.swift");
    assert.ok(updates.includes("func allowedChannels(updates: String) -> [String]"), "Updates.swift has no allowedChannels(updates:)");
    assert.ok(!updates.includes("build.json"), "Updates.swift still reads the channel from build.json");
    for (const name of swiftFiles()) assert.ok(!source(name).includes("allowedChannels(build:"), `${name} still asks allowedChannels(build:)`);
    assert.ok(!source("../Check/main.swift").includes("allowedChannels(build:"), "Check/main.swift still asks allowedChannels(build:)");

    const model = source("AppModel.swift");
    assert.ok(model.includes("updater = SparkleUpdater()"), "the model does not make its updater with no channels");
    assert.ok(updates.includes("func channelsAfterStatus(word: String?, remembered: String?) -> (channels: [String], remember: String?)"), "Updates.swift has no channelsAfterStatus(word:remembered:)");
    const begin = body(model, "func begin(chosen:");
    assert.ok(!begin.includes("updater.channels = allowedChannels(updates:"), "begin still drops a Mac to proven when its status run ends with no status");
    assert.ok(begin.includes("channelsAfterStatus(word: ended.status?.updates, remembered: "), "begin never asks channelsAfterStatus with the status's word");
    assert.ok(begin.includes("updater.channels = after.channels"), "begin never gives the updater the channels channelsAfterStatus gives");
    const kept = begin.indexOf("if let word = after.remember");
    assert.ok(kept >= 0 && begin.indexOf('forKey: "updatesWord")', kept) > kept, "begin never keeps the word under updatesWord, only when there is one");
    // At the start, the channels come once from the word kept, so a check before any status has ended asks for what this Mac last said.
    const made = body(model, "init()");
    assert.match(made, /updater\.channels = channelsAfterStatus\(word: nil, remembered: [^\n]*forKey: "updatesWord"\)\)\.channels/, "the model never starts the updater's channels from the kept word");
    // The shell keeps only what the engine told it: it never reads the settings file.
    assert.ok(!model.includes("settings.json"), "the model reads the settings file");

    const sparkle = source("SparkleUpdater.swift");
    assert.equal(indexesOf(sparkle, "var channels: [String] = []").length, 2, "both halves of SparkleUpdater.swift do not keep a settable channels");
    assert.match(sparkle, /func allowedChannels\(for updater: SPUUpdater\) -> Set<String> \{ Set\(channels\) \}/);
    // Both updaters take the feed from one function, so the two can never read different feeds.
    assert.equal(indexesOf(sparkle, "func feedURLString(for updater: SPUUpdater) -> String? { infoPlistFeed() }").length, 2, "both updaters do not take the feed from infoPlistFeed()");
    assert.match(sparkle, /private func infoPlistFeed\(\) -> String\? \{ Bundle\.main\.object\(forInfoDictionaryKey: "SUFeedURL"\) as\? String \}/);
    assert.equal(indexesOf(sparkle, 'forInfoDictionaryKey: "SUFeedURL"').length, 1, "the feed is read from the Info.plist in more than one place");
    const start = body(sparkle, "func startUpdater()");
    const cleared = start.indexOf("clearFeedURLFromUserDefaults()");
    assert.ok(cleared >= 0 && cleared < start.indexOf(".start()"), "startUpdater does not clear a kept feed before it starts the updater");
  });

  it("no check is chosen while the move or Uninstall works, and none runs under a waiting check", () => {
    const text = source("AppModel.swift");
    assert.ok(body(text, "var mayCheck: Bool").includes("!working"), "mayCheck never asks whether the move or Uninstall works");
    const guardLine = body(text, "func begin(chosen: Run?)").match(/guard [^\n]*/)[0];
    assert.ok(guardLine.includes("update == .none"), "begin's first guard lets a run start under a check");
    const checking = body(text, "func checkForUpdates()");
    const cleared = checking.indexOf("beginAsked = nil");
    assert.ok(cleared >= 0 && cleared < checking.lastIndexOf("startWaiting()"), "checkForUpdates keeps a begin asked before it starts waiting");
  });

  it("a link kept while a run goes on is acted on once that run has ended", () => {
    const text = source("AppDelegate.swift");
    const changed = body(text, "private func stateChanged(");
    for (const words of ["updatesAsked", "mayCheck", "checkForUpdates()", "keepsUpdatesAsk("]) assert.ok(changed.includes(words), `stateChanged never names ${words}`);
    const link = body(text, "func application(_ application: NSApplication, open urls: [URL])");
    assert.ok(link.includes("model.fake"), "a link in a stand-in build never says it does not look for updates");
    // A video dropped on the Dock icon comes as a file URL: it goes to the window's drop (library window design 5.9).
    assert.ok(link.includes("isFileURL") && link.includes("model.dropped("), "a file dropped on the Dock icon is not added");
    assert.ok(link.includes("urlAction(url.absoluteString)"), "the links are no longer taken through urlAction");
  });

  it("a look that never ends is given up, and its late answer is dropped", () => {
    const text = source("AppModel.swift");
    const tick = body(text, "private func updateTick(");
    for (const words of ["lookLimit", "looking = false", "lookCount += 1", "gated(.cannotTell)"]) assert.ok(tick.includes(words), `updateTick never holds ${words}`);
    const look = body(text, "private func look(");
    assert.ok(look.includes("limit: lookLimit"), "the look's run has no limit");
    const answered = look.slice(look.indexOf("DispatchQueue.main.async"));
    assert.ok(answered.includes("lookCount"), "the look's answer never compares the look's count");
    for (const name of ["private func queueBegin(", "private func queueEnd("]) assert.ok(body(text, name).includes("limit: lookLimit"), `${name}'s command has no limit`);
    assert.ok(source("Uninstall.swift").includes("limit: Double? = nil"), "runToEnd takes no limit");
  });

  it("every answer of the gate keeps the two-idle count through idleAfter", () => {
    assert.ok(body(source("AppModel.swift"), "private func gated(").includes("idleBefore = idleAfter(next, before: idleBefore)"), "the gate never asks idleAfter");
  });

  it("an install asked for is held only from Offered or Unpacked, on the updates page", () => {
    const text = source("AppModel.swift");
    const asked = closure(text, "onInstallAsked = {");
    for (const words of ["self.update == .offered || self.update == .unpacked", "self.screen = .updates", "self.enterHolding()"]) assert.ok(asked.includes(words), `onInstallAsked never holds ${words}`);
    assert.ok(text.includes("private func startUpdate()"), "startUpdate can be called from outside the model");
  });

  it("a BRIMM_SPARKLE that holds no Sparkle.framework fails loudly", () => {
    const bad = folder();
    const kept = process.env.BRIMM_SPARKLE;
    process.env.BRIMM_SPARKLE = bad;
    try {
      assert.throws(() => sparkleForTests(), (error) => error.message.includes(bad));
    } finally {
      if (kept === undefined) delete process.env.BRIMM_SPARKLE;
      else process.env.BRIMM_SPARKLE = kept;
    }
  });

  it("every way back to the status ends the check first", () => {
    const text = source("AppModel.swift");
    const calls = indexesOf(text, "queueEnd(").filter((at) => !text.slice(0, at).endsWith("func "));
    assert.ok(calls.length >= 2, "AppModel.swift queues the end command fewer than twice");
    for (const at of calls) {
      const within = text.slice(text.lastIndexOf("func ", at), at);
      assert.ok(within.includes("update = .none"), `the end command at ${at} is queued before the phase is none`);
    }
    const ended = body(text, "private func endCheck(");
    const none = ended.indexOf("update = .none");
    const line = ended.indexOf('updateLine = ""');
    const end = ended.indexOf("queueEnd(");
    const status = ended.indexOf("begin(chosen: nil)");
    assert.ok(none >= 0 && none < line && line < end && end < status, "endCheck does not end the check in the plan's order");
    assert.ok(body(text, "func notNow()").includes("endCheck("), "Not now never ends the check");
    assert.ok(closure(text, "onEnded = {").includes("endCheck("), "the end of Sparkle's check never ends the check");
  });

  it("the marker's commands run one at a time, in order", () => {
    const text = source("AppModel.swift");
    assert.equal(indexesOf(text, "DispatchQueue(label:").length, 1, "AppModel.swift does not make exactly one queue of its own");
    assert.match(text, /private let markers = DispatchQueue\(label: "[^"]+"\)\n/);
    for (const name of ["private func queueBegin(", "private func queueEnd("]) assert.ok(body(text, name).includes("markers.async"), `${name} does not go through the one queue`);
    const begin = body(text, "private func queueBegin(");
    const looked = begin.indexOf("!= .none");
    assert.ok(looked >= 0 && looked < begin.indexOf("runToEnd("), "the begin's block runs before it looks at the phase");
  });

  it("holding lets go once", () => {
    const text = source("AppModel.swift");
    const gated = body(text, "private func gated(");
    const go = gated.slice(gated.indexOf("case .go:"));
    const installing = go.indexOf("update = .installing");
    assert.ok(installing >= 0 && installing < go.indexOf("updater.install()"), "holding installs before it is installing");
    for (const phase of ["waiting", "holding"]) {
      const sets = indexesOf(text, `update = .${phase}\n`);
      assert.ok(sets.length >= 1, `nothing sets .${phase}`);
      for (const at of sets) assert.ok(text.slice(at, text.indexOf("\n    }\n", at)).includes("idleBefore = false"), `.${phase} is set without idleBefore = false`);
    }
    const cannot = gated.slice(gated.indexOf("case .cannotTell:"), gated.indexOf("case .go:"));
    const asked = cannot.indexOf("update == .waiting");
    assert.ok(asked >= 0 && asked < cannot.indexOf("endCheck("), "cannot tell ends the check without asking whether it is waiting");
  });

  it("the updater is started only when a check is asked for", () => {
    for (const name of swiftFiles().filter((name) => !["SparkleUpdater.swift", "AppModel.swift", "UpkeepMain.swift"].includes(name))) {
      assert.ok(!source(name).includes(".startUpdater()"), `${name} starts the updater`);
    }
    const text = source("AppModel.swift");
    assert.equal(indexesOf(text, ".startUpdater()").length, 1);
    assert.ok(body(text, "func checkForUpdates()").includes(".startUpdater()"), "the updater is started outside checkForUpdates");
    const upkeep = source("UpkeepMain.swift");
    assert.equal(indexesOf(upkeep, ".startUpdater()").length, 1);
    assert.ok(topLevel(upkeep, "func runSilentUpdate(").includes(".startUpdater()"), "upkeep starts the updater outside runSilentUpdate");
    const sparkle = source("SparkleUpdater.swift");
    assert.match(sparkle, /private var started: Bool\?/);
    assert.match(sparkle, /if let started \{ return started \}/);
    assert.match(sparkle, /SPUStandardUpdaterController\(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil\)/);
    assert.ok(!source("main.swift").includes("Updater"), "main.swift makes the updater");
  });

  it("a skip ends the check", () => {
    const text = source("AppModel.swift");
    assert.ok(closure(text, "onSkipped = {").includes("endCheck("), "onSkipped never ends the check");
    assert.match(body(text, "private func endCheck("), /\{\s*update = \.none\n/);
    assert.match(source("SparkleUpdater.swift"), /choice == \.skip/);
  });

  it("upkeep's updater is in both halves, with the same members", () => {
    const text = source("SparkleUpdater.swift");
    const [sparkle, plain] = text.split("\n#else\n");
    for (const half of [sparkle, plain]) for (const member of ["final class SilentUpdater: NSObject", "var onSaid: ((UpdaterSaid) -> Void)?", "init(channels: [String])", "func startUpdater() -> Bool", "func checkInBackground()", "func cancelDownload()"]) assert.ok(half.includes(member), member);
  });

  it("upkeep's driver shows nothing, and never answers Skip or Install", () => {
    const sparkle = source("SparkleUpdater.swift").split("\n#else\n")[0];
    assert.doesNotMatch(sparkle, /reply\(\.skip\)|reply\(\.install\)/);
    assert.match(sparkle, /showReady\(toInstallAndRelaunch reply: @escaping \(SPUUserUpdateChoice\) -> Void\) \{[^}]*reply\(\.dismiss\)/);
    assert.match(sparkle, /SUUpdatePermissionResponse\(automaticUpdateChecks: false, sendSystemProfile: false\)/);
    assert.ok(!/immediateInstallHandler\(|immediateInstallationBlock\(\)/.test(sparkle), "the block that installs at once is called");
    assert.match(body(sparkle, "func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit"), /return true/);
    for (const key of ["SUSkippedVersion", "SUSkippedMajorVersion", "SUSkippedMajorSubreleaseVersion"]) assert.ok(sparkle.includes(`"${key}"`), key);
    assert.ok(sparkle.includes("automaticallyDownloadsUpdates = true"));
  });

  it("upkeep reads no update only from the updater's own error", () => {
    const sparkle = source("SparkleUpdater.swift").split("\n#else\n")[0];
    const silent = sparkle.slice(sparkle.indexOf("final class SilentUpdater"));
    const ended = body(silent, "func updater(_ updater: SPUUpdater, didFinishUpdateCycleFor");
    assert.match(ended, /noUpdate: failure\?\.domain == SUSparkleErrorDomain && failure\?\.code == 1001/, "no update is read from an error of any domain");
  });

  it("the window app refuses a check in the background", () => {
    const sparkle = source("SparkleUpdater.swift").split("\n#else\n")[0];
    assert.ok(sparkle.includes("mayPerform updateCheck: SPUUpdateCheck) throws"));
    assert.ok(sparkle.includes("windowMayCheck(inBackground: updateCheck == .updatesInBackground)"));
  });

  it("the page shows the plan's sentences and buttons", () => {
    const text = source("StatusViews.swift");
    const page = text.slice(text.indexOf("struct UpdatesPage"));
    for (const name of [
      "updatesHeading", "updatesWaiting", "updatesOffered", "updatesUnpacked", "updatesHolding", "model.updateLine",
      "Button(updatesNotNow)", "Button(updatesShowWindow)", "Button(updatesInstallNow)"
    ]) {
      assert.ok(page.includes(name), `the updates page never names ${name}`);
    }
    assert.match(text, /case \.updates: UpdatesPage\(model: model\)/);
    assert.ok(!source("AppModel.swift").includes("noUpdatesYet"), "AppModel.swift still says updates are not part of this build");
  });

  it("the app's sources never log, but for the library's one Logger, whose lines the library test reads (library window design 5.3)", () => {
    for (const name of swiftFiles()) {
      for (const word of ["print(", "NSLog", "os_log", "Logger(", "dump("]) {
        const text = name === "LibraryWindow.swift" && word === "Logger(" ? source(name).replace('Logger(subsystem: "com.thebrimm.video-studio", category: "library")', "") : source(name);
        assert.ok(!text.includes(word), `${name} holds ${word}`);
      }
    }
    assert.equal(source("LibraryWindow.swift").split("Logger(").length - 1, 1, "LibraryWindow.swift makes one Logger");
  });

  it("no source splits lines with FileHandle's own reader", () => {
    for (const name of swiftFiles()) {
      for (const word of [".bytes.lines", ".lines {"]) {
        assert.ok(!source(name).includes(word), `${name} holds ${word}`);
      }
    }
  });

  it("the model asks nextFromStatus, shouldCheck and quitRule, and stops nothing off the status screen", () => {
    const text = source("AppModel.swift");
    for (const name of ["nextFromStatus(", "shouldCheck(", "quitRule("]) assert.ok(text.includes(name), `AppModel.swift never asks ${name}`);
    assert.match(text, /func uninstall\(\)\s*\{\s*guard screen == \.status\b/);
  });

  it("no run starts while the move or Uninstall works", () => {
    const text = source("AppModel.swift");
    assert.match(text, /@Published private\(set\) var working\b/);
    assert.match(text, /func begin\(chosen: Run\?\) \{\s*guard [^\n{]*!working\b/);
    assert.match(text, /func useThisCopy\(\) \{\s*guard [^\n{]*!working\b/);
    assert.match(text, /case \.removed:[^}]*if screen == \.status && current == nil \{ screen = \.removed \}/);
    const views = source("StatusViews.swift");
    for (const words of ["Moving BRIMM Video Studio…", "Stopping the background job…", ".disabled(model.working)"]) assert.ok(views.includes(words), `StatusViews.swift never holds ${words}`);
  });

  it("a logout, restart or shutdown during a run waits instead of being cancelled", () => {
    const text = source("AppDelegate.swift");
    const asked = text.slice(text.indexOf("func applicationShouldTerminate"), text.indexOf("private func cancelWaitEnded"));
    const branch = (name, next) => asked.slice(asked.indexOf(`case .${name}:`), next ? asked.indexOf(`case .${next}:`) : undefined);
    assert.match(branch("cancel", "wait"), /return \.terminateLater/);
    assert.match(branch("wait"), /return \.terminateLater/);
    assert.deepEqual(cancels(asked), [CHAT_CANCEL], "applicationShouldTerminate still cancels a quit");
    assert.ok(text.includes("reply(toApplicationShouldTerminate: true)"), "AppDelegate.swift never gives AppKit its reply");
  });

  it("the model and the checker share one program runner, the one the tests drive", () => {
    assert.ok(!source("AppModel.swift").includes("Process()"), "AppModel.swift starts a program of its own");
    assert.ok(source("AppModel.swift").includes("runToEnd("), "AppModel.swift never asks runToEnd");
    const checker = readFileSync(join(SOURCES, "..", "Check", "main.swift"), "utf8");
    assert.ok(!checker.includes("Process()"), "Check/main.swift starts a program of its own");
    assert.match(checker, /uninstall\(app: [^\n]*runToEnd\(/);
  });

  it("main.swift answers --agent before anything of AppKit", () => {
    const code = source("main.swift")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    const appKit = code.indexOf("NSApplication");
    assert.ok(appKit >= 0, "main.swift never makes the NSApplication");
    for (const name of ["launchOf", "runAgent", "runUpkeep", "runTakeOver", "updateUnderWay(", "showUpdatingNotice("]) {
      const at = code.indexOf(name);
      assert.ok(at >= 0 && at < appKit, `main.swift does not ask ${name} before its first NSApplication`);
    }
  });

  it("upkeep's step asks the decisions and decides nothing itself", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    for (const name of [
      "upkeepLine(", "noLineNext(", "otherCopies(", "gateNext(", "idleAfter(", "slept(", "idleGaveUp(", "afterUpdater(", "timeUp(", "handOverGoes(",
      "allowedChannels(updates:", "runToEnd(", "CFUserNotificationDisplayNotice("
    ]) {
      assert.ok(text.includes(name), `UpkeepMain.swift never asks ${name}`);
    }
    // No exit( here: each function gives a status, which main.swift ends the program with. A run a signal came to is ended in runToEnd,
    // in Uninstall.swift, outside this file.
    for (const word of ["Process()", "NSApplication", "exit(", ".terminate("]) assert.ok(!text.includes(word), `UpkeepMain.swift holds ${word}`);
    for (const word of ['"ended", "--code"', '"handed"', '"begin"']) assert.ok(text.includes(word), `UpkeepMain.swift never says ${word}`);
    const returns = indexesOf(text, "return 75");
    assert.equal(returns.length, 3, "UpkeepMain.swift does not end with 75 in exactly three places");
    for (const at of returns) {
      const before = text.slice(0, at);
      const opens = [...before.matchAll(/\b(case|if)\b/g)].map((found) => found.index);
      assert.ok(opens.length > 0, "a return 75 comes before every case and if");
      const arm = before.slice(Math.max(...opens));
      assert.ok([".again", '"handed"', ".modificationDate"].some((word) => arm.includes(word)), `a return 75 follows none of its reasons: ${arm}`);
    }
  });

  it("a line that cannot be read asks the note's age, and only then", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    const run = topLevel(text, "func runUpkeep(");
    assert.match(run, /upkeepLine\(\s*app: app,[\s\S]*unread: \{ noLineNext\(noteAge: modifiedAge\(upkeepNoteFile\(home: [^\n]*\)\)\) \}/, "runUpkeep never gives upkeepLine the note's rule");
    assert.equal(indexesOf(text, "noLineNext(").length, 1, "UpkeepMain.swift asks noLineNext outside upkeepLine's unread");
  });

  // Upkeep's limits (the idle wait, the thirty minutes, the ten, how often the marker is written) count time the Mac is awake:
  // ProcessInfo's systemUptime stops while the Mac sleeps and never steps back. The wall clock is read only to see that the Mac slept
  // between two writes of the marker, where it is what tells.
  it("upkeep's limits count awake time, and the wall clock only tells a sleep", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    const update = topLevel(text, "func runSilentUpdate(");
    assert.ok(update.includes("ProcessInfo.processInfo.systemUptime"), "upkeep never reads the awake clock");
    assert.ok(!update.includes("func now()"), "upkeep still has a clock that does not say which it is");
    assert.equal(indexesOf(update, "Date().timeIntervalSinceReferenceDate").length, 1, "upkeep reads the wall clock in more than one place");
    for (const asked of [
      "let waitBegan = awake()",
      "idleGaveUp(now: awake(), began: waitBegan)",
      "let began = awake()",
      "timeUp(now: awake(), began: began, unpackingSince: unpackingSince)",
      "slept(lastMarked: $0.wall, now: wall())",
      "upkeepMarkerDue(lastMarked: lastMarked?.awake, now: awake(), slept: asleep)",
      "lastMarked = (awake: awake(), wall: wall())"
    ]) {
      assert.ok(update.includes(asked), `runSilentUpdate never says ${asked}`);
    }
    for (const at of indexesOf(update, "lastAsked >= checkEvery")) {
      assert.ok(update.slice(at - "awake() - ".length, at) === "awake() - ", "an idle ask is timed on a clock that is not the awake one");
    }
    const marker = body(update, "func keepMarker()");
    const markerAt = update.indexOf(marker);
    for (const at of indexesOf(update, "wall()")) {
      if (update.slice(at - "func ".length, at) === "func ") continue;
      assert.ok(at > markerAt && at < markerAt + marker.length, "the wall clock is read outside keepMarker");
    }
  });

  it("the updater's word that its cycle ended is read knowing whether unpacking began", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    const said = text.slice(text.indexOf("updater.onSaid = {"), text.indexOf("updater.checkInBackground()"));
    const began = said.indexOf("unpackingSince = unpackingAfter(said, since: unpackingSince, now: awake())");
    const asked = said.indexOf("afterUpdater(said, handingOver: handingOver, unpackingBegan: unpackingSince != nil)");
    assert.ok(began >= 0 && asked > began, "onSaid does not note the unpacking before it asks afterUpdater with it");
    // The unpack limit counts from the last time the updater said it was unpacking: nothing keeps the first.
    assert.ok(!text.includes("unpackingSince == nil"), "the unpack limit still counts from the first unpacking");
  });

  // waitUntilExit turns the main run loop, so the updater's calls can arrive inside any program upkeep runs, the first outcome's
  // "ended" among them. The end is marked decided before anything of it runs, no decided result is ever written over, and nothing
  // more is started from the bundle once the end is decided.
  it("upkeep takes one outcome, decided before anything of it runs, and never sends ended twice", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    const update = topLevel(text, "func runSilentUpdate(");
    assert.ok(update.includes("var decision = UpkeepDecision()"), "upkeep keeps no decision");
    const outcome = body(update, "func outcome(_ act: UpkeepAct) -> Int32? {");
    const taken = outcome.indexOf("guard decision.take(act) else { return nil }");
    assert.ok(taken >= 0 && taken < outcome.indexOf("switch act"), "outcome acts before it marks the decision taken");
    for (const at of indexesOf(update, "outcome(")) {
      if (update.slice(at - "func ".length, at) === "func ") continue;
      assert.equal(update.slice(at - "if let status = ".length, at), "if let status = ", "an outcome is written over the result without asking whether one was decided");
    }
    assert.ok(!/\bresult = outcome\(/.test(update), "a result is written over by a later outcome");
    const loop = update.slice(update.indexOf("updater.checkInBackground()"));
    const marked = loop.indexOf("keepMarker()");
    assert.ok(marked >= 0 && loop.slice(marked, loop.indexOf("\n", loop.indexOf("\n", marked) + 1)).includes("if result != nil { continue }"), "a result decided while the marker was written does not end the loop at once");
    const handed = loop.indexOf('_ = upkeep(["handed"])');
    const goes = loop.lastIndexOf("if handOverGoes(", handed);
    assert.ok(goes >= 0 && loop.slice(goes, handed).includes("decision.takeEnd()"), "the hand-over's end is not decided before handed runs");
  });

  it("upkeep starts no updater it cannot keep the marker for, and the hand-over asks twice more", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    const update = topLevel(text, "func runSilentUpdate(");
    const marker = update.indexOf("guard let marker = updatingCommands(app: app) else { return 0 }");
    assert.ok(marker >= 0 && marker < update.indexOf('"begin"') && marker < update.indexOf(".startUpdater()"), "runSilentUpdate goes on with no marker to write");
    assert.ok(update.includes("short(marker.begin)"), "the marker is not written with the command it checked");
    // Design section 6, step 6: the hand-over asks twice more, so the idle answers of step 3 are not counted again.
    const handOver = update.slice(update.indexOf("case .handOver:"), update.indexOf("case .end("));
    assert.match(handOver, /idleBefore = false/);
  });

  it("the long upkeep run has no limit, and only the short ones do", () => {
    const text = codeOf(source("UpkeepMain.swift"));
    const long = topLevel(text, "func runUpkeep(");
    const longAt = text.indexOf(long);
    const calls = indexesOf(text, "runToEnd(");
    assert.ok(calls.length >= 2, "UpkeepMain.swift runs fewer than two programs");
    let longCalls = 0;
    for (const at of calls) {
      const line = text.slice(at, text.indexOf("\n", at));
      if (at >= longAt && at < longAt + long.length) {
        longCalls += 1;
        assert.ok(!line.includes("limit:"), `the plain upkeep.js run has a limit: ${line}`);
      } else {
        assert.ok(line.includes("limit: lookLimit"), `a short run has no lookLimit: ${line}`);
      }
    }
    assert.equal(longCalls, 1, "runUpkeep does not run the plain upkeep.js exactly once");
  });

  // The take-over's Swift half runs take-over.js's three phases and only asks the app's other copies to quit: may first, which only
  // reads, so a refused line closes no window; then the copies, so a window at a setup question lets the one-run lock go before begin
  // waits for it; then begin, the wait, in which a copy opened since is asked too, and the swap.
  it("the take-over's program runs may before it asks any copy to quit, and lets node do the rest", () => {
    const text = codeOf(source("TakeOverMain.swift"));
    for (const name of ["takeOverWords(", "takeOverPhase(", "takeOverCommand(", "takeOverNext(", "quitAct(", "otherCopies(", "toAsk(", "askOthers(", "updatingCommands(app:", "runToEnd(", ".terminate()", "\"may\"", "\"begin\"", "\"swap\""]) assert.ok(text.includes(name), name);
    // No exit( here either: runTakeOver gives a status, which main.swift ends the program with, and a phase a signal came to is ended
    // in runToEnd, in Uninstall.swift.
    for (const word of ["Process()", "NSApplication", "exit(", "FileManager.default.moveItem", "trashItem", "forceTerminate"]) assert.ok(!text.includes(word), word);
    for (const word of ['"done"', '"open"']) assert.ok(text.includes(word), `the swap is never told ${word}`);
    const body = text.slice(text.indexOf("func runTakeOver("));
    for (const words of ["func runTakeOver(", 'takeOverPhase("may"', "askOthers(", 'takeOverPhase("begin"', 'takeOverPhase("swap"']) assert.ok(body.includes(words), `runTakeOver never holds ${words}`);
    assert.ok(body.indexOf('takeOverPhase("may"') < body.indexOf("askOthers(") && body.indexOf("askOthers(") < body.indexOf('takeOverPhase("begin"'), "may, then the copies asked, then begin");
    // The order alone is not enough: may's line is read, and a refused line (may's {"next":"end"}, its status 0) or one that will not
    // do ends the run, all before the first ask.
    const mayToAsk = body.slice(body.indexOf('takeOverPhase("may"'), body.indexOf("askOthers("));
    assert.match(mayToAsk, /switch takeOverNext\(may\.out\)/, "may's line is read before any copy is asked to quit");
    assert.match(mayToAsk, /case \.end:\s*return 0/, "a line may refuses ends the run before any copy is asked to quit");
    assert.match(mayToAsk, /case \.swap, nil:\s*return 1/, "a line from may that will not do ends the run before any copy is asked to quit");
    const begin = body.indexOf('takeOverPhase("begin"');
    const again = body.indexOf("askOthers(", begin);
    assert.ok(again > begin && again < body.indexOf('takeOverPhase("swap"'), "the copies are not asked again in the wait before the swap");
    // When the wait writes the marker is TakeOver.swift's takeOverMarkDue, which studio-check asks, and not a rule of the program's own.
    assert.ok(body.includes("takeOverMarkDue(lastMarked:"), "the wait does not ask takeOverMarkDue when to write the marker");
    assert.ok(!text.includes("updateMarkEvery"), "TakeOverMain.swift codes the marker's rule itself");
  });

  // A limit would end take-over.js in the middle of its work, a swap among it, so its runs have none; the marker's short run, which
  // keeps the update marker written while the copies are waited for, has lookLimit. A run's command is the name runToEnd is given
  // first, read back to where that name is bound.
  it("the take-over's three node runs have no limit, and the marker's has lookLimit", () => {
    const text = codeOf(source("TakeOverMain.swift"));
    let node = 0;
    let marker = 0;
    for (const at of indexesOf(text, "runToEnd(")) {
      const line = text.slice(at, text.indexOf("\n", at));
      const given = line.slice("runToEnd(".length).split(/[,.)]/)[0].trim();
      const bound = given ? text.lastIndexOf(`let ${given} = `, at) : -1;
      assert.ok(bound >= 0, `runToEnd is given ${given || "nothing"}, which is not bound before it: ${line}`);
      const from = text.slice(bound, text.indexOf("\n", bound));
      if (from.includes("takeOverCommand(")) {
        node += 1;
        assert.ok(!line.includes("limit:"), `a run of take-over.js has a limit: ${line}`);
      } else if (from.includes("updatingCommands(app:")) {
        marker += 1;
        assert.ok(line.includes("limit: lookLimit"), `the marker's run has no lookLimit: ${line}`);
      } else {
        assert.fail(`runToEnd runs ${given}, which is neither take-over.js nor the marker: ${from}`);
      }
    }
    assert.ok(node >= 1, "TakeOverMain.swift never runs take-over.js");
    assert.equal(marker, 1, "TakeOverMain.swift does not write the marker in exactly one place");
  });

  it("the setup page says that a run stopped, and shows its top", () => {
    const text = source("SetupViews.swift");
    for (const words of ['"Setup stopped"', '"Repair stopped"', "ScrollViewReader", "scrollTo("]) assert.ok(text.includes(words), `SetupViews.swift never holds ${words}`);
  });

  it("an updated copy's last page has Continue alone", () => {
    const text = source("SetupViews.swift");
    const done = text.slice(text.indexOf("struct DoneView"), text.indexOf("struct SetupPage"));
    for (const words of ['"updated"', "model.begin(chosen: nil)"]) assert.ok(done.includes(words), `DoneView never holds ${words}`);
    const model = source("AppModel.swift");
    const at = model.indexOf("func startUpdate()");
    assert.ok(at >= 0, "AppModel.swift has no startUpdate");
    const body = model.slice(at, model.indexOf("\n    }\n", at));
    assert.ok(body.includes("start(.update)"), "startUpdate never starts the update run");
    assert.ok(!body.includes("begin("), "startUpdate calls begin at the run's end");
  });

  it("the update's page has its own two headings", () => {
    const text = source("SetupViews.swift");
    for (const words of ["updateHeading", "updateStopped", '"Repair stopped"', '"Setup stopped"']) assert.ok(text.includes(words), `SetupViews.swift never holds ${words}`);
    const views = source("StatusViews.swift");
    assert.match(views, /case \.setup, \.repairing, \.updating: SetupPage\(model: model\)/);
  });

  it("the page after Uninstall offers Repair and Close", () => {
    const text = source("StatusViews.swift");
    const page = text.slice(text.indexOf("struct RemovedPage"), text.indexOf("struct RefusedPage"));
    for (const words of ['Button("Repair") { model.begin(chosen: .repair) }', 'Button("Close") { NSApp.terminate(nil) }', "This build's setup is a stand-in: it changes nothing on this Mac."]) {
      assert.ok(page.includes(words), `the removed page never holds ${words}`);
    }
  });

  it("the views never know a question's id", () => {
    for (const name of ["SetupViews.swift", "StatusViews.swift"]) {
      const text = source(name);
      for (const word of ['"welcome"', '"name"', '"dropbox"', '"drop-folder"', '"exports-folder"', '"review"', '"scenario"', '"permission-', "question.id =="]) {
        assert.ok(!text.includes(word), `${name} holds ${word}`);
      }
    }
  });
});

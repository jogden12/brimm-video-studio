// The library window keeps its least size, 980 by 620, in a window that is never ordered in. On 25 Dec 2026 a drag brought it to 927
// wide and both sides were cut off: SwiftUI, hosted as the window's content view, wrote the window's least size back to nothing at
// its next layout, and the narrow frame was saved and came back. studio-app-window.swift asks the app's own setContent and shape,
// with the real library and chat views, and is compiled here with every Sources/ file but main.swift.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODULES, noChecker } from "./studio-app-check.js";

const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const CHECK = fileURLToPath(new URL("./studio-app-window.swift", import.meta.url));

/** The longest the program's compile may take, in milliseconds. */
const COMPILE_LIMIT = 180000;

/** The library window's least content size (Library.swift, windowSize). */
const LEAST = { width: 980, height: 620 };
/** What any screen but the library is (the same). */
const FIXED = { width: 760, height: 560 };
/** studio-app-window.swift gives a limit beyond any screen as this. */
const NONE = { width: 100000, height: 100000 };

/** The Sources files and studio-app-window.swift compiled into a binary named by a hash of them, and its path. */
function programPath() {
  const files = [...readdirSync(SOURCES).filter((name) => name.endsWith(".swift") && name !== "main.swift").sort().map((name) => join(SOURCES, name)), CHECK];
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(file.slice(file.lastIndexOf("/") + 1));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  const binary = join(tmpdir(), `brimm-studio-window-${hash.digest("hex").slice(0, 16)}`);
  if (!existsSync(binary)) {
    mkdirSync(MODULES, { recursive: true });
    // Made under a name of its own and renamed, so that test files running at the same time never run a half-written binary.
    const temp = `${binary}.${process.pid}.${Date.now()}.tmp`;
    const flags = ["-Onone", "-parse-as-library", "-swift-version", "5", "-target", "arm64-apple-macos13.0", "-module-cache-path", MODULES, "-o", temp];
    const ran = spawnSync("/usr/bin/swiftc", [...flags, ...files], { encoding: "utf8", timeout: COMPILE_LIMIT });
    if (ran.status !== 0) {
      rmSync(temp, { force: true });
      throw new Error(`the window program did not compile (status ${ran.status}):\n${`${ran.stderr ?? ""}`.trim().split("\n").slice(-20).join("\n")}`);
    }
    renameSync(temp, binary);
  }
  return binary;
}

describe("the library window's least size, 980 by 620", { skip: noChecker }, () => {
  let home;
  let answer;

  before(() => {
    home = mkdtempSync(join(tmpdir(), "brimm-studio-window-home-"));
    const env = { PATH: "/usr/bin:/bin", TMPDIR: tmpdir(), HOME: home, CFFIXED_USER_HOME: home };
    const ran = spawnSync(programPath(), [], { encoding: "utf8", env, timeout: 60000 });
    assert.equal(ran.status, 0, `the window program failed (status ${ran.status}, signal ${ran.signal}):\n${ran.stderr}`);
    answer = JSON.parse(ran.stdout.trim().split("\n").at(-1));
  });

  after(() => rmSync(home, { recursive: true, force: true }));

  for (const page of ["library", "chat"]) {
    it(`holds in the ${page} after SwiftUI's layout, with no most size`, (t) => {
      if (!answer.screen) return t.skip("no screen");
      assert.deepEqual(answer[page].least, LEAST);
      assert.deepEqual(answer[page].most, NONE);
    });

    it(`holds a frame set from outside the ${page}, by Accessibility`, (t) => {
      if (!answer.screen) return t.skip("no screen");
      assert.deepEqual(answer[page].outside, LEAST);
    });

    it(`leaves the fixed screen after the ${page} at 760 by 560`, (t) => {
      if (!answer.screen) return t.skip("no screen");
      assert.deepEqual(answer[page].fixed, { least: FIXED, most: FIXED, content: FIXED });
    });
  }

  for (const [name, where] of [["right", "at the screen's right edge"], ["bottom", "at the screen's bottom"]]) {
    it(`brings a saved frame under it up to it, ${where}, on the screen, and saves it so`, (t) => {
      if (!answer.screen) return t.skip("no screen");
      const got = answer[name];
      assert.deepEqual(got.content, LEAST);
      assert.equal(got.onScreen, true, JSON.stringify(got.frame));
      assert.equal(got.saved, got.now, "what is saved is the frame the window has");
      assert.deepEqual(got.next, got.frame, "and the next start takes the same one");
    });
  }

  it("leaves a saved frame that is not under it where it was, though part of it is off the screen", (t) => {
    if (!answer.screen) return t.skip("no screen");
    const { off, offSaved } = answer;
    assert.equal(off.onScreen, false);
    assert.equal(off.frame.x, offSaved.x);
    assert.equal(off.frame.width, offSaved.width);
  });

  it("takes Shift-Tab and Tab out of the chat's message box, though the chat came after the window was first shown", (t) => {
    if (!answer.screen) return t.skip("no screen");
    assert.deepEqual(answer.tab, { shiftTab: true, tab: true });
  });

  it("is what the app puts its SwiftUI in, never the content view itself", () => {
    const app = readFileSync(join(SOURCES, "AppDelegate.swift"), "utf8");
    assert.match(app, /setContent\(hosting, of: made\)/);
    assert.doesNotMatch(app, /contentView = hosting/);
  });
});

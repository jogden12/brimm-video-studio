// `node dropbox-word.js` run for real (plan 2026-12-18-library-window-l3, Task 6), in a made-up home whose settings name a made-up
// BRIMM Video folder, with BRIMM_VIDEO_HOME set, so that it never kicks this Mac's own launch agent (the guard, kickFor, is tested in
// dropbox-word.test.js), and CLAUDECODE taken out. Under
// Claude (a claude above this test, as when Claude runs the suite) `give` is refused; elsewhere (CI) it writes the word. `show` reads,
// and is never refused.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chainUp, claudeAbove, processTable, readProcesses } from "../chain.js";
import { WORD_WORDS, wordFile, wordWhole } from "../dropbox-word.js";
import { localStamp } from "../episode.js";
import { realOf } from "../places.js";
import { readSettings, writeSettings } from "../settings.js";

const TOOL = fileURLToPath(new URL("..", import.meta.url));
const DAY = 24 * 60 * 60 * 1000;

describe("node dropbox-word.js", () => {
  it("gives the word only outside Claude, and shows it", () => {
    const dir = mkdtempSync(join(tmpdir(), "brimm-word-cli-"));
    try {
      const root = join(dir, "BRIMM Video");
      const home = join(dir, "home");
      mkdirSync(root, { recursive: true });
      writeSettings(home, { machine: "Mac Studio", root, checkout: "/checkout" });
      const set = readSettings(home).settings.root;
      assert.ok(realOf(set).startsWith(`${realOf(dir)}/`), "the settings' root is the world's own");
      // A launchctl on PATH that leaves a mark when it is run: none ever is. The kick runs /bin/launchctl by its full path, so this
      // catches only a change to a bare `launchctl`; it is not a test of the BRIMM_VIDEO_HOME guard, which is kickFor's test.
      const bin = join(dir, "bin");
      const mark = join(dir, "launchctl ran");
      mkdirSync(bin);
      writeFileSync(join(bin, "launchctl"), `#!/bin/sh\necho "$@" >> '${mark}'\n`);
      chmodSync(join(bin, "launchctl"), 0o755);
      const env = { ...process.env, HOME: home, BRIMM_VIDEO_HOME: home, PATH: `${bin}:${process.env.PATH}` };
      delete env.CLAUDECODE;
      const word = (...args) => spawnSync(process.execPath, [join(TOOL, "dropbox-word.js"), ...args], { cwd: TOOL, env, encoding: "utf8" });

      const ran = word("give", "--ai-off", "--only-sallie-and-jason");
      const table = readProcesses();
      if (table !== null && claudeAbove(chainUp(processTable(table), process.pid)) !== null) {
        assert.deepEqual([ran.status, ran.stdout], [2, `${WORD_WORDS.notClaude}\n`], ran.stderr);
        assert.equal(existsSync(join(root, ".studio-checks")), false);
      } else {
        assert.equal(ran.status, 0, ran.stderr);
        const written = JSON.parse(readFileSync(wordFile(root), "utf8"));
        assert.equal(wordWhole(written), true);
        assert.deepEqual(Object.keys(written), ["version", "given", "aiOff", "onlySallieAndJason", "at"]);
      }

      // Either way: a word written by the test with the real clock (the plan's ruling F3), shown.
      const now = Date.now();
      const at = localStamp(new Date(now));
      mkdirSync(join(root, ".studio-checks"), { recursive: true });
      writeFileSync(wordFile(root), JSON.stringify({ version: 1, given: true, aiOff: true, onlySallieAndJason: true, at }));
      const shown = word("show");
      const until = localStamp(new Date(Date.parse(at) + 90 * DAY)).slice(0, 10);
      assert.deepEqual([shown.status, shown.stdout], [0, `${WORD_WORDS.current.replace("<date>", until)}\n`], shown.stderr);
      assert.equal(existsSync(mark), false, "a bare launchctl was run");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

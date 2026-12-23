// A release with one command: tool/studio-app/ship.sh (Phase 1, Task 10): its options, --print, the lock, and the first four steps
// (a clean source, the tests, the vendored programs and the number), each refusal said in the script's own words.
// The tests of ship.sh are split into six files so that node --test runs them side by side: this one, studio-app-ship-build.test.js,
// studio-app-ship-publish.test.js, studio-app-ship-appcast.test.js, studio-app-ship-limits.test.js and studio-app-ship-promote.test.js.
// The made-up world they share, its stand-ins and the helper that runs ship.sh are in studio-app-ship-world.js, whose head comment says
// what the world holds. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OPENING_UNREAD, feedsDiffer, launchWordsSentence, pageKindsSentence } from "../studio-app/ship.js";
import {
  notAMac,
  VERSION,
  STEPS,
  stopped,
  NOT_ON_MAIN,
  NO_SHIP_THERE,
  NO_DELETED_MARK,
  NOT_MAIN_COPY,
  TESTS_FAILED,
  DESIGN_UNCHECKED,
  unfinishedThere,
  lockNotTaken,
  noReleasesFolder,
  SOURCE_NAME,
  sourceMissing,
  NOT_SAME_FEED,
  done,
  BACKUP,
  appcastTo,
  linesOf,
  lastTwo,
  said,
  inWorld,
} from "./studio-app-ship-world.js";

describe("ship.sh", { skip: notAMac }, () => {
  it("--print says the ten steps and runs nothing", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--print"]);
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      assert.equal(lines.at(-1), "Nothing was done.");
      assert.equal(lines.length, 11, "the ten steps, then that nothing was done");
      // Step 1 names the check of Reel Kit's starting style against the design file (the style from one file).
      assert.equal(lines[0], "  1. a clean source, with Reel Kit's starting style checked against the design file (design-sync.js check, unless --without-design-check is given), at most 600 seconds a command");
      let at = -1;
      for (const name of STEPS) {
        const found = lines.findIndex((line, i) => i > at && line.includes(name));
        assert.ok(found > at, `${name} is said, after the step before it`);
        at = found;
      }
      assert.equal(w.ranText(), "");
      assert.equal(existsSync(w.builds), false);
    }));

  it("--print with --without-design-check says step 1 skips the design check, and runs nothing", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--without-design-check", "--print"]);
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      assert.equal(lines.length, 11, "the ten steps, then that nothing was done");
      assert.equal(lines[0], "  1. a clean source, with Reel Kit's starting style not checked against the design file (--without-design-check), at most 600 seconds a command");
      assert.equal(lines.at(-1), "Nothing was done.");
      assert.equal(w.ranText(), "");
      assert.equal(existsSync(w.builds), false);
    }));

  it("the first four steps, from a worktree of its own, within minutes though each limit is half an hour", () =>
    inWorld((w) => {
      // Each step's limit is 1800 seconds, so a limit that held the run would hold it far beyond the bound of 240 seconds, which a busy
      // Mac's run keeps well within.
      const limits = Array.from({ length: 10 }, (_, i) => ["--step-limit", `${i + 1}=1800`]).flat();
      const started = Date.now();
      const r = w.ship(["--version", VERSION, ...limits], {}, 900000);
      assert.ok(Date.now() - started < 240000, "it ends within 240 seconds");
      const ran = linesOf(w.ranText());
      assert.equal(ran[0], `git -C ${w.repo} fetch origin main`);
      assert.ok(ran.indexOf("ok.test.js main") > 0, said(r) + w.ranText());
      assert.equal(readFileSync(join(w.run, "commit.txt"), "utf8").trim(), w.main);
      assert.equal(readFileSync(join(w.run, "build.txt"), "utf8").trim(), "5");
      // Run again, Apple not yet asked: the earlier run's worktree and files are taken away and it starts afresh.
      w.clearRan();
      const again = w.ship(["--version", VERSION]);
      assert.ok(linesOf(w.ranText()).includes("ok.test.js main"), said(again) + w.ranText());
      assert.equal(readFileSync(join(w.run, "build.txt"), "utf8").trim(), "5");
    }));

  it("a builds folder whose name holds a pattern's characters is taken as it is", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--builds", join(w.root, "builds [1]")]);
      assert.equal(r.status, 0, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [done(VERSION, 5), BACKUP]);
    }));

  it("a releases folder that disagrees with the live feed stops at step 4", () =>
    inWorld((w) => {
      writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(3));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [feedsDiffer(4, 3), stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
    }));

  it("a releases folder whose appcast agrees with the live feed on the newest build but is not the same bytes stops at step 4", () =>
    inWorld((w) => {
      // A promotion whose put landed and was not recorded leaves the live feed with a tag fewer than the releases folder's appcast.
      writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(4, { betaFrom: 2 }));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [NOT_SAME_FEED, stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
      assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
    }));

  it("a source zip that is not on the update host stops at step 3", () =>
    inWorld((w) => {
      rmSync(join(w.bucket, "source", SOURCE_NAME));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [sourceMissing(SOURCE_NAME), stopped(3)]);
      assert.ok(linesOf(w.ranText()).includes(`curl -sfI --max-time 60 -o /dev/null https://updates.thebrimminsights.com/source/${SOURCE_NAME}`), w.ranText());
      assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
    }));

  it("a releases folder that is not a folder stops at step 4, before the lock", () =>
    inWorld((w) => {
      rmSync(w.releases, { recursive: true });
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [noReleasesFolder(w.releases), stopped(4)]);
      writeFileSync(w.releases, "a file\n");
      const file = w.ship(["--version", VERSION]);
      assert.equal(file.status, 1, said(file));
      assert.deepEqual(lastTwo(file), [noReleasesFolder(w.releases), stopped(4)]);
    }));

  it("a lock that cannot be taken, though no run holds it, is said plainly", () =>
    inWorld((w) => {
      chmodSync(w.releases, 0o555);
      try {
        const r = w.ship(["--version", VERSION]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [lockNotTaken(w.releases, "nothing was built"), stopped(4)]);
        assert.ok(!r.stdout.includes("process )"), said(r));
      } finally {
        chmodSync(w.releases, 0o755);
      }
    }));

  it("an unfinished release in the releases folder stops at step 4 with release.sh's own sentence", () =>
    inWorld((w) => {
      writeFileSync(join(w.releases, "unfinished-release.txt"), "1.0.5\n");
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [unfinishedThere("1.0.5"), stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
    }));

  it("--commit refuses a commit not on origin/main, one with no ship.sh, and one whose app does not know the launch words", () =>
    inWorld((w) => {
      const after = w.commit("after", () => writeFileSync(join(w.repo, "after.txt"), "after\n"));
      for (const [c, sentence] of [
        [after, NOT_ON_MAIN],
        [w.noShip, NO_SHIP_THERE],
        [w.badWords, launchWordsSentence(["--agent"])],
      ]) {
        w.clearRan();
        const r = w.ship(["--version", VERSION, "--commit", c]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [sentence, stopped(1)]);
        assert.equal(existsSync(join(w.run, "source")), false);
        assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
      }
      w.clearRan();
      const r = w.ship(["--version", VERSION, "--commit", w.early]);
      const ran = linesOf(w.ranText());
      assert.ok(ran.includes("ok.test.js early"), said(r) + w.ranText());
      assert.ok(!ran.includes("ok.test.js main"));
      assert.equal(readFileSync(join(w.run, "commit.txt"), "utf8").trim(), w.early);
    }));

  it("--commit refuses a commit from before the deleted mark, and so is origin/main without it; one with it is released", () =>
    inWorld((w) => {
      const note = join(w.tool, "deleted-note.js");
      const text = readFileSync(note, "utf8");
      const without = w.commit("before the deleted mark", () => rmSync(note));
      const back = w.commit("the deleted mark back", () => writeFileSync(note, text));
      for (const [main, args] of [[back, ["--commit", without]], [without, []]]) {
        w.setMain(main);
        w.clearRan();
        const r = w.ship(["--version", VERSION, ...args]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [NO_DELETED_MARK, stopped(1)]);
        assert.equal(existsSync(join(w.run, "source")), false);
        assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
      }
      w.setMain(back);
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(w.ranText()).includes("ok.test.js main"), said(r) + w.ranText());
    }));

  it("--commit refuses a commit whose storyboard-opening.js does not know every kind of page a Mac may hold, or has none; origin/main's is released", () =>
    inWorld((w) => {
      // As release 1.3.0 (320dbea4) was: its KINDS has no guide, so a Mac's storyboards.json that holds the guide's page is none to it,
      // and every storyboard there would be refused (gotchas.md). Each is on origin/main's history, so only its kinds stop it.
      const opening = join(w.tool, "storyboard-opening.js");
      const text = readFileSync(opening, "utf8");
      const line = /^const KINDS = \[[^\]]*\];$/m.exec(text)[0];
      const older = w.commit("before the guide's kind", () => writeFileSync(opening, text.replace(line, 'const KINDS = ["storyboard", "style-board"];')));
      const none = w.commit("no storyboard-opening.js", () => rmSync(opening));
      w.setMain(w.commit("the guide's kind back", () => writeFileSync(opening, text)));
      for (const [c, sentence] of [
        [older, pageKindsSentence(["guide"])],
        [none, OPENING_UNREAD],
      ]) {
        w.clearRan();
        const r = w.ship(["--version", VERSION, "--commit", c]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [sentence, stopped(1)]);
        assert.equal(existsSync(join(w.run, "source")), false);
        assert.equal(existsSync(join(w.run, "commit.txt")), false);
        assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
      }
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(w.ranText()).includes("ok.test.js main"), said(r) + w.ranText());
    }));

  it("a commit whose Reel Kit starting style is out of step with the design file, or a design file that cannot be read, stops at step 1 with design-sync.js's own lines", () =>
    inWorld((w) => {
      for (const [args, ends, says] of [
        [[], "1", [
          "Reel Kit's starting style has accent #B9A6D8, and the design file's accent is #A08CC8.",
          "To bring it into step, run node tool/design-sync.js patch in a worktree, then remake brand.css and the board, as docs/setup/studio-app.md says.",
        ]],
        [["--commit", w.early], "2", ["DESIGN-2026.md cannot be reached, so Reel Kit's starting style was not checked against it."]],
      ]) {
        w.clearRan();
        const r = w.ship(["--version", VERSION, ...args], { DESIGN_SYNC_ENDS: ends, DESIGN_SYNC_SAYS: says.join("\n") });
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(linesOf(r.stdout).slice(-(says.length + 1)), [...says, stopped(1)], said(r));
        assert.ok(linesOf(w.ranText()).includes(`design-sync.js check ${join(w.run, "reel-kit-style.json")}`), w.ranText());
        assert.equal(existsSync(join(w.run, "source")), false);
        assert.equal(existsSync(join(w.run, "commit.txt")), false);
        assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
      }
    }));

  it("--without-design-check, on Jason's word, skips the design check and says so: a design file that cannot be read, or a commit with no starting style, does not stop it", () =>
    inWorld((w) => {
      const style = join(w.tool, "brand", "reel-kit", "style.json");
      const text = readFileSync(style, "utf8");
      const none = w.commit("no starting style", () => rmSync(style));
      const back = w.commit("the starting style back", () => writeFileSync(style, text));
      w.setMain(back);
      for (const args of [[], ["--commit", none]]) {
        w.clearRan();
        rmSync(w.builds, { recursive: true, force: true });
        const r = w.ship(["--version", VERSION, "--without-design-check", ...args], {
          DESIGN_SYNC_ENDS: "2",
          DESIGN_SYNC_SAYS: "DESIGN-2026.md cannot be reached, so Reel Kit's starting style was not checked against it.",
        });
        assert.ok(linesOf(r.stdout).includes(DESIGN_UNCHECKED), said(r));
        assert.ok(!w.ranText().includes("design-sync.js"), w.ranText());
        assert.ok(!r.stdout.includes("cannot be reached"), said(r));
        assert.equal(existsSync(join(w.run, "reel-kit-style.json")), false);
        // Step 1 goes on to make the worktree: the run is not stopped there.
        assert.equal(readFileSync(join(w.run, "commit.txt"), "utf8").trim(), args.length ? none : back, said(r));
      }
    }));

  it("holds the released commit's own Reel Kit starting style to the design file, and stops at step 1 for a commit that has none", () =>
    inWorld((w) => {
      const style = join(w.tool, "brand", "reel-kit", "style.json");
      const text = readFileSync(style, "utf8");
      assert.ok(text.includes('"accent": "#B9A6D8"'));
      const other = w.commit("another accent", () => writeFileSync(style, text.replace('"accent": "#B9A6D8"', '"accent": "#A08CC8"')));
      const none = w.commit("no starting style", () => rmSync(style));
      w.setMain(w.commit("the starting style back", () => writeFileSync(style, text)));
      // Each run is stopped by the check, so that what it was given can be read: the commit's own style.json, not the started copy's.
      for (const [args, accent] of [[["--commit", other], "#A08CC8"], [[], "#B9A6D8"]]) {
        w.clearRan();
        const r = w.ship(["--version", VERSION, ...args], { DESIGN_SYNC_ENDS: "1", DESIGN_SYNC_SAYS: "Out of step." });
        assert.deepEqual(lastTwo(r), ["Out of step.", stopped(1)], said(r));
        assert.equal(JSON.parse(readFileSync(join(w.run, "reel-kit-style.json"), "utf8")).colors.accent, accent);
      }
      w.clearRan();
      const r = w.ship(["--version", VERSION, "--commit", none]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), ["That commit's Reel Kit starting style could not be read, so whether it is in step with the design file is not known.", stopped(1)]);
      assert.ok(!w.ranText().includes("design-sync.js"), w.ranText());
      assert.equal(existsSync(join(w.run, "source")), false);
    }));

  it("a started copy whose ship.js is not origin/main's stops at step 1, before anything is made, with --commit too; one that is goes on", () =>
    inWorld((w) => {
      // The started copy lags origin/main: its ship.js is not origin/main's, as a live checkout not yet pulled would have it. It judges
      // the commit's launch words by its own ship.js, so it would let an older commit through: it stops after the fetch.
      const shipJs = join(w.tool, "studio-app", "ship.js");
      const text = readFileSync(shipJs, "utf8");
      writeFileSync(shipJs, `${text}// An older copy.\n`);
      for (const args of [[], ["--commit", w.early]]) {
        w.clearRan();
        const r = w.ship(["--version", VERSION, ...args]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [NOT_MAIN_COPY, stopped(1)]);
        const ran = linesOf(w.ranText());
        assert.deepEqual(ran, [`git -C ${w.repo} fetch origin main`], w.ranText());
        assert.equal(existsSync(join(w.run, "source")), false);
        assert.equal(existsSync(join(w.run, "commit.txt")), false);
      }
      // origin/main moves to a commit with that ship.js: the started copy is origin/main's now, and the release goes on.
      w.setMain(w.commit("ship.js", () => {}));
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(w.ranText()).includes("ok.test.js main"), said(r) + w.ranText());
    }));

  it("a commit whose tests fail stops at step 2", () =>
    inWorld((w) => {
      const bad = w.commit("bad", () => writeFileSync(join(w.tool, "tests", "bad.test.js"), 'import { test } from "node:test";\ntest("bad", () => {\n  throw new Error("bad");\n});\n'));
      w.setMain(bad);
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [TESTS_FAILED, stopped(2)]);
    }));

  it("a vendored program not pinned as built stops at step 3", () =>
    inWorld((w) => {
      const ffprobe = join(w.vendor, "node", "bin", "ffprobe");
      const bytes = readFileSync(ffprobe);
      bytes[bytes.length - 1] ^= 1;
      writeFileSync(ffprobe, bytes);
      w.reseal();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), ["node/bin/ffprobe is not the program vendor-built.pin.json names, so no app is built from it.", stopped(3)]);
    }));

  it("an unknown option, no --version, a step limit it does not take, or --in-worktree from outside a run's folder ends with 2", () =>
    inWorld((w) => {
      for (const args of [
        ["--version", VERSION, "--colour"],
        [],
        ["--version", VERSION, "--step-limit", "12=5"],
        ["--version", VERSION, "--step-limit", "4=soon"],
        ["--version", VERSION, "--in-worktree", w.main],
        // A version a Mac's status cannot carry (health-status.js APP_VERSION).
        ["--version", "1.1.0-beta"],
        ["--version", "1.0.1-rc1"],
        ["--version", "1.0.0-RC.1"],
      ]) {
        const r = w.ship(args);
        assert.equal(r.status, 2, `${args.join(" ")}: ${said(r)}`);
        assert.equal(w.ranText(), "", args.join(" "));
      }
      // The usage text names every flag a release takes, --without-design-check among them.
      assert.ok(
        linesOf(w.ship([]).stdout)[0].includes("--version <v> [--commit <40 hex>] [--without-design-check] [--print]"),
        said(w.ship([])),
      );
      // A pre-release a Mac's status can carry is still taken (1.0.5 is taken by every other test here).
      const beta = w.ship(["--version", "1.0.0-beta.4", "--print"]);
      assert.equal(beta.status, 0, said(beta));
    }));
});

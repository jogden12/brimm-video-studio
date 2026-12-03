// Steps 8 to 10 of tool/studio-app/ship.sh (Phase 1, Task 12): a whole release in order, each file put and read back before the
// appcast, the releases folder put back when publishing stops before the appcast is put, a live feed that moved or cannot be read
// again, the releases folder's lock, and release.sh that fails. And get-studio.sh (Phase 5, Task 8): a release held to its lowest
// build at step 4, the team read from the app's signature at step 7, the script put before the appcast at the address its SHA-256
// names when it is not there already, and the lines to paste said just before the run's last.
// The made-up world these tests share with the other studio-app-ship test files is in studio-app-ship-world.js, whose head comment says
// what it holds. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RELEASES_URL } from "../studio-app/release.js";
import { feedsDiffer, pastedLine } from "../studio-app/ship.js";
import {
  notAMac,
  VERSION,
  SIG,
  stopped,
  APP,
  ZIP,
  sha256Of,
  checkFailed,
  putFailed,
  cameBack,
  FEED_MOVED,
  RELEASE_FAILED,
  NOT_PUT_BACK,
  noItemHere,
  lockHeld,
  APPCAST_NOT_PUT,
  lockTaken,
  done,
  BACKUP,
  MADE,
  BY_HAND,
  FEED_UNREAD,
  item,
  appcastTo,
  linesOf,
  lastTwo,
  said,
  cfLines,
  folderOf,
  inWorld,
} from "./studio-app-ship-world.js";

/** The made-up repository's get-studio.sh, which main's commit holds as it is. */
const scriptOf = (w) => join(w.tool, "studio-app", "get-studio.sh");
/** The put of the made-up repository's get-studio.sh, from the run's worktree, at the address its SHA-256 names. */
const scriptPut = (w) =>
  `cf r2 objects put get-studio/${sha256Of(scriptOf(w))}.sh --bucket-name brimm-studio-updates --file ${w.run}/source/tool/studio-app/get-studio.sh --content-type text/plain`;
const zipPut = (w) => `cf r2 objects put releases/${ZIP} --bucket-name brimm-studio-updates --file ${w.releases}/${ZIP} --content-type application/zip`;
const appcastPut = (w) => `cf r2 objects put appcast.xml --bucket-name brimm-studio-updates --file ${w.releases}/appcast.xml --content-type application/xml`;
const ALREADY_THERE = "get-studio.sh on the update host is this release's already.";
const belowLowest = (lowest, n) =>
  `get-studio.sh names build ${lowest} as the first that can install itself, above this release's build ${n}. Set its lowest to ${n}, then run this again.`;
/** The four lines a release says just before its last: the proven line, then the early line for build 5, of the team `team`. */
const linesToPaste = (w, team = "TEAMTEST01") => {
  const sha256 = sha256Of(scriptOf(w));
  return [
    "The line that installs it on a new Mac, or over an older copy, once it is promoted:",
    pastedLine({ sha256, team }),
    "The line for Jason's MacBook, which takes build 5 now and sets it to early:",
    pastedLine({ sha256, team, build: 5, zip: sha256Of(join(w.run, "out", ZIP)), updates: "early" }),
  ];
};

describe("ship.sh", { skip: notAMac }, () => {
  it("a release, in order, from a worktree of its own", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [done(VERSION, 5), BACKUP]);
      const out = join(w.run, "out");
      const ran = linesOf(w.ranText());
      let at = ran.findIndex((l) => l.startsWith("gktool scan"));
      assert.ok(at > 0, said(r) + w.ranText());
      for (const line of [`release.sh --app ${out}/${APP} --releases ${w.releases} --sparkle ${w.sparkle}`, zipPut(w), scriptPut(w), appcastPut(w)]) {
        const found = ran.findIndex((l, i) => i > at && l === line);
        assert.ok(found > at, `${line} is run, after the line before it\n${said(r)}${w.ranText()}`);
        at = found;
      }
      assert.deepEqual(cfLines(w), [zipPut(w), scriptPut(w), appcastPut(w)]);
      assert.deepEqual(readFileSync(join(w.bucket, "get-studio", `${sha256Of(scriptOf(w))}.sh`)), readFileSync(scriptOf(w)));
      // The lines to paste, then the run's last.
      assert.deepEqual(linesOf(r.stdout).slice(-6), [...linesToPaste(w), done(VERSION, 5), BACKUP]);
      assert.ok(!ran.some((l) => l.includes("--any-commit") || l.includes("--first-release")), w.ranText());
      assert.ok(linesOf(r.stdout).includes(MADE(w.releases)), said(r));
      assert.ok(!r.stdout.includes(BY_HAND), said(r));
      const shipped = JSON.parse(readFileSync(join(w.releases, "shipped.json"), "utf8"));
      assert.equal(shipped.releases.length, 1);
      const [release] = shipped.releases;
      assert.match(release.published, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/);
      assert.deepEqual(release, {
        build: 5,
        app: VERSION,
        commit: w.main,
        zip: ZIP,
        sha256: sha256Of(join(out, ZIP)),
        published: release.published,
        promoted: null,
        flags: [],
      });
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), readFileSync(join(w.releases, "appcast.xml")));
      assert.deepEqual(readFileSync(join(w.bucket, "releases", ZIP)), readFileSync(join(out, ZIP)));
      assert.equal(existsSync(join(w.run, "source")), false);
      const worktrees = linesOf(w.git("worktree", "list", "--porcelain")).filter((l) => l.startsWith("worktree "));
      assert.deepEqual(worktrees, [`worktree ${w.repo}`]);
    }));

  it("a delta is put as application/octet-stream, after the zip and before the appcast", () =>
    inWorld((w) => {
      const delta = "BRIMM-Video-Studio5-4.delta";
      const withDelta = join(w.root, "appcast-5-delta.xml");
      const zipEnclosure = `${ZIP}" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>\n`;
      const text = appcastTo(5).replace(
        zipEnclosure,
        `$&            <sparkle:deltas>\n                <enclosure url="${RELEASES_URL}${delta}" sparkle:deltaFrom="4" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>\n            </sparkle:deltas>\n`,
      );
      assert.notEqual(text, appcastTo(5));
      writeFileSync(withDelta, text);
      const r = w.ship(["--version", VERSION], { APPCAST_SAYS: withDelta, DELTA: delta });
      assert.equal(r.status, 0, said(r));
      const put = (key, file, type) => `cf r2 objects put ${key} --bucket-name brimm-studio-updates --file ${file} --content-type ${type}`;
      assert.deepEqual(cfLines(w), [
        put(`releases/${ZIP}`, `${w.releases}/${ZIP}`, "application/zip"),
        put(`releases/${delta}`, `${w.releases}/${delta}`, "application/octet-stream"),
        put(`get-studio/${sha256Of(scriptOf(w))}.sh`, `${w.run}/source/tool/studio-app/get-studio.sh`, "text/plain"),
        put("appcast.xml", `${w.releases}/appcast.xml`, "application/xml"),
      ]);
      assert.deepEqual(readFileSync(join(w.bucket, "releases", delta)), readFileSync(join(w.releases, delta)));
    }));

  it("get-studio.sh already on the host as this release has it is not put again", () =>
    inWorld((w) => {
      mkdirSync(join(w.bucket, "get-studio"));
      copyFileSync(scriptOf(w), join(w.bucket, "get-studio", `${sha256Of(scriptOf(w))}.sh`));
      // The team the lines carry is the one codesign says the app's signature is of.
      const r = w.ship(["--version", VERSION], { TEAM_SAYS: "TEAMTEST02" });
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(r.stdout).includes(ALREADY_THERE), said(r));
      assert.deepEqual(cfLines(w), [zipPut(w), appcastPut(w)]);
      assert.deepEqual(readFileSync(join(w.bucket, "get-studio", `${sha256Of(scriptOf(w))}.sh`)), readFileSync(scriptOf(w)));
      assert.deepEqual(linesOf(r.stdout).slice(-6), [...linesToPaste(w, "TEAMTEST02"), done(VERSION, 5), BACKUP]);
    }));

  it("a get-studio.sh that comes back different stops before the appcast is put, and the next run puts it again", () => {
    for (const [more, sentence] of [
      [{ CF_CORRUPT: ".sh" }, cameBack("get-studio.sh")],
      [{ CF_FAIL: ".sh" }, putFailed("get-studio.sh")],
    ]) {
      inWorld((w) => {
        const before = folderOf(w.releases);
        const live = readFileSync(join(w.bucket, "appcast.xml"));
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [sentence, stopped(9)]);
        assert.deepEqual(cfLines(w), [zipPut(w), scriptPut(w)]);
        assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), live);
        assert.deepEqual(folderOf(w.releases), before);
        assert.equal(existsSync(join(w.releases, "shipped.json")), false);
        assert.ok(!r.stdout.includes(ALREADY_THERE), said(r));
        if (!more.CF_CORRUPT) return;
        // The next run finds the bad copy at that address, its SHA-256 different, and puts the script again.
        const address = join(w.bucket, "get-studio", `${sha256Of(scriptOf(w))}.sh`);
        assert.notDeepEqual(readFileSync(address), readFileSync(scriptOf(w)));
        w.clearRan();
        const again = w.ship(["--version", VERSION]);
        assert.equal(again.status, 0, said(again));
        assert.ok(!again.stdout.includes(ALREADY_THERE), said(again));
        assert.deepEqual(cfLines(w), [zipPut(w), scriptPut(w), appcastPut(w)]);
        assert.deepEqual(readFileSync(address), readFileSync(scriptOf(w)));
        assert.deepEqual(linesOf(again.stdout).slice(-2), [done(VERSION, 5), BACKUP]);
      });
    }
  });

  it("a run that stops after the script is put leaves the scripts already on the host as they were", () =>
    inWorld((w) => {
      const other = "#!/bin/zsh -f\n# The get-studio.sh an earlier line names.\n";
      const otherSha = createHash("sha256").update(other).digest("hex");
      mkdirSync(join(w.bucket, "get-studio"));
      writeFileSync(join(w.bucket, "get-studio", `${otherSha}.sh`), other);
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { CF_MOVE_FEED: w.movedFeed });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_MOVED, stopped(9)]);
      assert.deepEqual(cfLines(w), [zipPut(w), scriptPut(w)]);
      assert.equal(readFileSync(join(w.bucket, "get-studio", `${otherSha}.sh`), "utf8"), other);
      assert.deepEqual(readdirSync(join(w.bucket, "get-studio")).sort(), [`${otherSha}.sh`, `${sha256Of(scriptOf(w))}.sh`].sort());
      assert.deepEqual(folderOf(w.releases), before);
    }));

  it("a release below get-studio.sh's lowest, or one get-studio.sh names no lowest for, stops at step 4", () => {
    for (const [lowest, sentence] of [
      [9, belowLowest(9, 5)],
      ["06", "get-studio.sh names no lowest build."],
    ]) {
      inWorld(
        (w) => {
          const before = folderOf(w.releases);
          const r = w.ship(["--version", VERSION]);
          assert.equal(r.status, 1, said(r));
          assert.deepEqual(lastTwo(r), [sentence, stopped(4)]);
          assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
          assert.deepEqual(cfLines(w), []);
          assert.equal(existsSync(join(w.run, "build.txt")), false);
          assert.deepEqual(folderOf(w.releases), before);
        },
        { lowest },
      );
    }
  });

  it("an app whose signature names no team stops at step 7, before anything is put", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { TEAM_SAYS: "not set" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [checkFailed("the team of its signature"), stopped(7)]);
      assert.ok(linesOf(w.ranText()).includes(`codesign -dv --verbose=2 ${join(w.run, "check", APP)}`), w.ranText());
      assert.ok(!w.ranText().includes("release.sh"), w.ranText());
      assert.deepEqual(cfLines(w), []);
    }));

  it("a file that comes back different stops before the appcast is put, and the releases folder is put back", () => {
    for (const [more, sentence] of [
      [{ CF_CORRUPT: ".zip" }, cameBack(ZIP)],
      [{ CF_FAIL: ".zip" }, putFailed(ZIP)],
    ]) {
      inWorld((w) => {
        const before = folderOf(w.releases);
        const live = readFileSync(join(w.bucket, "appcast.xml"));
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [sentence, stopped(9)]);
        assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
        assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), live);
        assert.deepEqual(folderOf(w.releases), before);
        assert.equal(existsSync(join(w.releases, "shipped.json")), false);
      });
    }
  });

  it("a live feed that moved during the run stops before the appcast is put", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { CF_MOVE_FEED: w.movedFeed });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_MOVED, stopped(9)]);
      assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("a live feed that cannot be read again stops before the appcast is put, and says so", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { CURL_FEED_FAILS: "2" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_UNREAD, stopped(9)]);
      assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("a live feed whose newest build is the same but whose tags changed during the run stops before the appcast is put", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const retagged = join(w.root, "appcast-4-untagged.xml");
      writeFileSync(retagged, appcastTo(4, { betaFrom: 5 }));
      const r = w.ship(["--version", VERSION], { CF_MOVE_FEED: retagged });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_MOVED, stopped(9)]);
      assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("an appcast that holds no item for the build puts nothing and records nothing", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const without = join(w.root, "appcast-without-5.xml");
      writeFileSync(without, appcastTo(4));
      const r = w.ship(["--version", VERSION], { APPCAST_SAYS: without });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [noItemHere(5), stopped(9)]);
      assert.deepEqual(cfLines(w), []);
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("a release is refused while another run holds the releases folder's lock, and takes over a lock whose run has ended", () =>
    inWorld((w) => {
      const lock = join(w.releases, ".ship-lock");
      symlinkSync(String(process.pid), lock);
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [lockHeld(w.releases, process.pid, "nothing was built"), stopped(4)]);
      assert.equal(readlinkSync(lock), String(process.pid));
      assert.deepEqual(folderOf(w.releases), before);
      assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
      rmSync(lock);
      const ended = spawnSync("/usr/bin/true").pid;
      symlinkSync(String(ended), lock);
      const again = w.ship(["--version", VERSION]);
      assert.equal(again.status, 0, said(again));
      assert.ok(linesOf(again.stdout).includes(lockTaken(w.releases, ended)), said(again));
      assert.deepEqual(linesOf(again.stdout).slice(-2), [done(VERSION, 5), BACKUP]);
      assert.throws(() => lstatSync(lock), "the lock is let go when the run ends");
    }));

  it("release.sh that fails leaves the releases folder as it was", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { RELEASE_FAIL: "1" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const failed = lines.indexOf("release.sh failed here");
      assert.ok(failed >= 0, said(r));
      assert.deepEqual(lines.slice(failed + 1), [RELEASE_FAILED, stopped(8)]);
      assert.equal(existsSync(join(w.releases, "unfinished-release.txt")), false);
      assert.deepEqual(folderOf(w.releases), before);
      assert.ok(!w.ranText().includes("cf "), w.ranText());
      const again = w.ship(["--version", VERSION]);
      assert.ok(!again.stdout.includes(feedsDiffer(5, 4)) && !again.stdout.includes(stopped(4)), said(again));
      assert.equal(again.status, 0, said(again));
      assert.deepEqual(linesOf(again.stdout).slice(-2), [done(VERSION, 5), BACKUP]);
    }));

  it("a put back whose list of the folder's names is empty removes nothing", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { RELEASE_FAIL: "1", EMPTIES: join(w.run, "releases-before.txt") });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [NOT_PUT_BACK, stopped(8)]);
      assert.deepEqual(readdirSync(w.releases).sort(), ["appcast.xml", "appcast.xml.before", ZIP, "unfinished-release.txt"].sort());
      assert.equal(readFileSync(join(w.releases, "appcast.xml"), "utf8"), appcastTo(5));
    }));

  it("an appcast that could not be put, the live feed as it was, puts the releases folder back, and the same command runs again", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const live = readFileSync(join(w.bucket, "appcast.xml"));
      const r = w.ship(["--version", VERSION], { CF_FAIL: "appcast.xml" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [APPCAST_NOT_PUT, stopped(9)]);
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), live);
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
      assert.ok(!r.stdout.includes("ship.js record"), "a put that failed put nothing live, so there is nothing to record");
      const again = w.ship(["--version", VERSION]);
      assert.equal(again.status, 0, said(again));
      assert.deepEqual(linesOf(again.stdout).slice(-2), [done(VERSION, 5), BACKUP]);
      assert.equal(w.shipped().releases[0].build, 5);
    }));
});

// Steps 5 to 7 of tool/studio-app/ship.sh (Phase 1, Task 11): the build, notarizing with a kept submission that a later run waits on
// and never sends again, the kept worktree of a run's folder, and the zip's seven checks, each of which stops the release.
// The made-up world these tests share with the other studio-app-ship test files is in studio-app-ship-world.js, whose head comment says
// what it holds. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  notAMac,
  VERSION,
  stopped,
  NOTARY_ID,
  notaryWaiting,
  notaryRejected,
  runZipChanged,
  LOG_NOT_FETCHED,
  checkFailed,
  SIGNER,
  BUILD_SIGNER,
  NOT_NOTARIZED,
  buildKept,
  spctlKept,
  otherCommit,
  worktreeStuck,
  worktreeNotAt,
  goingOn,
  APP,
  ZIP,
  sha256Of,
  worktreeChanged,
  linesOf,
  lastTwo,
  said,
  pastStep7,
  changeAByte,
  inWorld,
} from "./studio-app-ship-world.js";

describe("ship.sh", { skip: notAMac }, () => {
  it("build, notarize and check, in order", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION]);
      assert.ok(pastStep7(r), said(r));
      const out = join(w.run, "out");
      const zip = join(out, ZIP);
      const app = join(out, APP);
      const copy = join(w.run, "check", APP);
      const ran = linesOf(w.ranText());
      let at = ran.indexOf("ok.test.js main");
      assert.ok(at > 0, said(r) + w.ranText());
      for (const line of [
        `build-app.sh --out ${out} --version ${VERSION} --build 5 --vendor ${w.vendor} --sparkle ${w.sparkle} --sign`,
        `xcrun notarytool submit ${zip} --keychain-profile BRIMM notary --wait --timeout 30m --output-format json`,
        `xcrun stapler staple ${app}`,
        `xcrun stapler validate ${app}`,
        `codesign --verify --deep --strict ${copy}`,
        `xcrun stapler validate ${copy}`,
        `spctl -a -t exec -vv ${copy}`,
        `syspolicy_check distribution ${copy}`,
        `gktool scan ${copy}`,
      ]) {
        const found = ran.findIndex((l, i) => i > at && l === line);
        assert.ok(found > at, `${line} is run, after the line before it\n${said(r)}${w.ranText()}`);
        at = found;
      }
      assert.ok(!ran.some((l) => l.includes("--any-commit")), w.ranText());
      assert.equal(readFileSync(join(w.run, "notarized.txt"), "utf8").trim(), `${NOTARY_ID}\t${sha256Of(zip)}`);
      assert.equal(existsSync(join(w.run, "notary-id.txt")), false);
      // The zip is the stapled app's: the copy that came out of it holds what stapler put in.
      assert.ok(existsSync(join(copy, "Contents", "CodeResources")));
    }));

  it("what notarytool writes on stderr is shown, and kept out of its answer", () =>
    inWorld((w) => {
      const warning = "notarytool: a made-up warning";
      const r = w.ship(["--version", VERSION], { NOTARY_WARNS: warning });
      assert.ok(pastStep7(r), said(r));
      assert.ok(linesOf(said(r)).includes(warning), said(r));
      assert.ok(!readFileSync(join(w.run, "notary.json"), "utf8").includes(warning));
    }));

  it("a notarization still in progress is waited on by the next run, never submitted again", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { NOTARY_STATUS: "In Progress" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [notaryWaiting(5), stopped(6)]);
      const zip = join(w.run, "out", ZIP);
      assert.equal(readFileSync(join(w.run, "notary-id.txt"), "utf8").trim(), `${NOTARY_ID}\t${sha256Of(zip)}`);
      assert.equal(existsSync(join(w.run, "notarized.txt")), false);
      // A newer commit on origin/main changes nothing: the run goes on with the commit Apple was asked about.
      w.setMain(w.commit("newer", () => writeFileSync(join(w.repo, "newer.txt"), "newer\n")));
      w.clearRan();
      const again = w.ship(["--version", VERSION], { NOTARY_STATUS: "Accepted" });
      assert.ok(linesOf(again.stdout).includes(goingOn(w.main)), said(again));
      const ran = linesOf(w.ranText());
      assert.ok(ran.includes(`xcrun notarytool wait ${NOTARY_ID} --keychain-profile BRIMM notary --timeout 30m --output-format json`), w.ranText());
      assert.ok(!ran.some((l) => l.includes("notarytool submit")), w.ranText());
      assert.ok(!ran.some((l) => l.startsWith("build-app.sh")), w.ranText());
      assert.ok(ran.some((l) => l.startsWith("gktool scan")), w.ranText());
      assert.ok(pastStep7(again), said(again));
      assert.equal(readFileSync(join(w.run, "notarized.txt"), "utf8").trim(), `${NOTARY_ID}\t${sha256Of(zip)}`);
      assert.equal(existsSync(join(w.run, "notary-id.txt")), false);
    }));

  it("a kept submission whose zip has changed is neither waited on nor sent again", () => {
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { NOTARY_STATUS: "In Progress" });
      assert.deepEqual(lastTwo(first), [notaryWaiting(5), stopped(6)]);
      changeAByte(join(w.run, "out", ZIP));
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [runZipChanged(w.run, "notary-id.txt"), stopped(6)]);
      assert.ok(!w.ranText().includes("notarytool"), w.ranText());
    });
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      changeAByte(join(w.run, "out", ZIP));
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [runZipChanged(w.run, "notarized.txt"), stopped(6)]);
      assert.ok(!w.ranText().includes("notarytool"), w.ranText());
    });
  });

  it("a run stopped after notarizing goes on from the zip's checks", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.equal(first.status, 1, said(first));
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      const ran = linesOf(w.ranText());
      assert.ok(!ran.some((l) => l.startsWith("build-app.sh")), w.ranText());
      assert.ok(!ran.some((l) => l.includes("notarytool")), w.ranText());
      assert.ok(ran.some((l) => l.startsWith("gktool scan")), w.ranText());
      assert.ok(pastStep7(r), said(r));
    }));

  it("--commit with another commit than the one Apple was asked about is refused", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { NOTARY_STATUS: "In Progress" });
      assert.deepEqual(lastTwo(first), [notaryWaiting(5), stopped(6)]);
      w.clearRan();
      const r = w.ship(["--version", VERSION, "--commit", w.early]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [otherCommit(w.run, w.main), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    }));

  it("a kept worktree at another commit that cannot be taken away stops at step 1", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      const source = join(w.run, "source");
      assert.equal(spawnSync("/usr/bin/git", ["-C", source, "checkout", "-q", "--detach", w.early]).status, 0);
      w.clearRan();
      const r = w.ship(["--version", VERSION], { WORKTREE_REMOVE_FAILS: "1", RM_KEEPS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [worktreeStuck(w.run, w.main), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    }));

  it("a kept worktree with changes of its own is made again, and one that cannot be taken away stops at step 1", () => {
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      const stray = join(w.run, "source", "tool", "stray.txt");
      writeFileSync(stray, "left in the worktree\n");
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.equal(existsSync(stray), false, "the worktree was made again");
    });
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      writeFileSync(join(w.run, "source", "tool", "stray.txt"), "left in the worktree\n");
      w.clearRan();
      const r = w.ship(["--version", VERSION], { WORKTREE_REMOVE_FAILS: "1", RM_KEEPS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [worktreeChanged(w.run), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    });
  });

  it("the worktree's own copy stops before step 2 when its worktree is not at the commit it was given", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      const source = join(w.run, "source");
      assert.equal(spawnSync("/usr/bin/git", ["-C", source, "checkout", "-q", "--detach", w.early]).status, 0);
      w.clearRan();
      const r = spawnSync(
        "/bin/zsh",
        [join(source, "tool", "studio-app", "ship.sh"), "--in-worktree", w.main, "--version", VERSION, "--builds", w.builds, "--releases", w.releases, "--vendor", w.vendor, "--sparkle", w.sparkle],
        { encoding: "utf8", env: w.env(), cwd: w.root, timeout: 120000 },
      );
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [worktreeNotAt(w.run, w.main), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    }));

  it("a rejected notarization prints Apple's log and stops", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { NOTARY_STATUS: "Invalid" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const log = lines.indexOf("a made-up log");
      assert.ok(log >= 0, said(r));
      assert.deepEqual(lines.slice(log + 1), [notaryRejected(5), stopped(6)]);
      assert.ok(w.ranText().includes(`xcrun notarytool log ${NOTARY_ID} --keychain-profile BRIMM notary\n`), w.ranText());
      assert.equal(existsSync(join(w.run, "notary-id.txt")), false);
      assert.equal(existsSync(join(w.run, "notarized.txt")), false);
    }));

  it("a rejected notarization whose log cannot be fetched says so", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { NOTARY_STATUS: "Invalid", FAIL_NOTARY_LOG: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-3), [LOG_NOT_FETCHED, notaryRejected(5), stopped(6)]);
    }));

  it("each of the zip's checks stops the release", () => {
    for (const [more, check] of [
      [{ FAIL_CODESIGN: "1" }, "codesign --verify --deep --strict"],
      [{ SPCTL_SAYS: "source=Developer ID" }, "spctl, which must say Notarized Developer ID"],
      [{ FAIL_SYSPOLICY_CHECK: "1" }, "syspolicy_check distribution"],
      [{ FAIL_GKTOOL: "1" }, "gktool scan"],
      [{ FAIL_STAPLER_COPY: "1" }, "stapler validate"],
      [{ STAPLER_ADDS: "file" }, "the count of its files"],
      [{ STAPLER_ADDS: "link" }, "the count of its links"],
    ]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, `${check}: ${said(r)}`);
        assert.deepEqual(lastTwo(r), [checkFailed(check), stopped(7)], said(r));
      });
    }
  });

  it("build-app.sh's words are shown up to its Version line: never its Signed as line, which names the identity, nor its by-hand notarizing", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      const version = lines.indexOf(`Version ${VERSION}, build 5.`);
      assert.ok(version > 0, said(r));
      assert.equal(lines[version - 3], `Made ${join(w.run, "out", APP)}`, said(r));
      assert.ok(!said(r).includes("Developer ID Application"), said(r));
      assert.ok(!said(r).includes("Signed as"), said(r));
      assert.ok(!said(r).includes(NOT_NOTARIZED), said(r));
      // The run's folder keeps all of it.
      const kept = readFileSync(join(w.run, "build-said.txt"), "utf8");
      assert.ok(kept.includes(`Signed as ${BUILD_SIGNER}.\n`), kept);
      assert.ok(kept.includes(`${NOT_NOTARIZED}\n`), kept);
    }));

  it("a build-app.sh that fails shows its last lines without its Signed as line, says where its words are kept, and stops at step 5", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { BUILD_FAILS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.ok(!said(r).includes("Developer ID Application"), said(r));
      assert.ok(!said(r).includes("Signed as"), said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-4), ["a made-up warning", "codesign could not sign the app.", buildKept(w.run), stopped(5)], said(r));
      assert.ok(readFileSync(join(w.run, "build-said.txt"), "utf8").includes(`Signed as ${BUILD_SIGNER}.\n`));
    }));

  it("spctl's own words, which name the identity that signed the app, are never printed: a refusal says where they are kept", () => {
    // spctl refuses the copy and ends with 3, as the real one does, or accepts it from another source than Notarized Developer ID;
    // either way its words on stderr end with the origin= line that names the made-up signer.
    for (const more of [{ SPCTL_REFUSES: "1", SPCTL_SAYS: "source=Unnotarized Developer ID" }, { SPCTL_SAYS: "source=Developer ID" }]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION], more);
        const why = `${JSON.stringify(more)}\n${said(r)}`;
        assert.equal(r.status, 1, why);
        assert.ok(!said(r).includes("Developer ID Application"), why);
        assert.ok(!said(r).includes("ABCDE12345"), why);
        assert.deepEqual(linesOf(r.stdout).slice(-3), [spctlKept(w.run), checkFailed("spctl, which must say Notarized Developer ID"), stopped(7)], why);
        // The file the sentence names holds spctl's words, the signer among them, and the run stopped at spctl: no check after it ran.
        assert.ok(readFileSync(join(w.run, "spctl.txt"), "utf8").includes(`origin=${SIGNER}\n`), why);
        assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("syspolicy_check ")), w.ranText());
      });
    }
  });
});

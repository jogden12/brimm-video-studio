// The promotion: tool/studio-app/ship.sh --promote (Phase 1, Task 13): its gates (the canary, the day's wait, the lock's files, the
// releases folder and its lock), its one-line edit of the appcast, its put judged by the live feed, and its record in shipped.json.
// A promotion's world holds appcasts of builds 1 to 5 with only build 5 tagged beta, and a shipped.json, as shipWorld's comment in
// studio-app-ship-world.js says. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { lockChanged, notProved, notShipped, promotedAlready, tooSoon } from "../studio-app/ship.js";
import {
  notAMac,
  VERSION,
  stopped,
  pasted,
  lockHeld,
  lockNotTaken,
  noReleasesFolder,
  lockTaken,
  done,
  PROMOTED,
  BACKUP,
  PROMOTE_PUT_FAILED,
  PROMOTE_CAME_BACK,
  PROMOTE_NOT_READ,
  cfEndedPromote,
  MAY_HAVE_BEEN_PUT,
  alreadyPromotedLive,
  promotedNotRecorded,
  promotedCommand,
  shipJsUnasked,
  liveNotRead,
  notTheLiveFeed,
  HOUR,
  ago,
  TIME,
  appcastTo,
  linesOf,
  said,
  cfLines,
  inWorld,
} from "./studio-app-ship-world.js";

describe("ship.sh --promote", { skip: notAMac }, () => {
  const TAGGED = appcastTo(5, { betaFrom: 5 });
  const UNTAGGED = appcastTo(5, { betaFrom: 6 });
  const inPromoteWorld = (test) => inWorld(test, { promoted: true });
  const promote = (w, args, more) => w.ship(["--promote", ...args], more);
  const appcastOf = (dir) => readFileSync(join(dir, "appcast.xml"), "utf8");

  it("--print says what a promotion would do and runs nothing", () =>
    inPromoteWorld((w) => {
      const shipped = readFileSync(w.shippedFile);
      for (const build of ["5", "99"]) {
        const r = promote(w, [build, "--print"]);
        assert.equal(r.status, 0, said(r));
        const lines = linesOf(r.stdout);
        assert.equal(lines.at(-1), "Nothing was done.");
        assert.ok(lines.length > 1, said(r));
        // The verdict, then the edit written to appcast.xml.promoting, then the live feed read once, then the move and the record.
        const order = ["ship.js verdict", "ship.js promote:", "curl the live feed once", "moved over appcast.xml", "ship.js promoted:"].map((part) =>
          lines.findIndex((l) => l.includes(part)),
        );
        assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), said(r));
        assert.equal(w.ranText(), "", build);
        assert.deepEqual(readFileSync(w.shippedFile), shipped);
        assert.equal(appcastOf(w.releases), TAGGED);
        assert.equal(existsSync(w.builds), false);
      }
    }));

  it("with no fleet.js, a promotion is not proved without --without-canary", () =>
    inPromoteWorld((w) => {
      const shipped = readFileSync(w.shippedFile);
      const r = promote(w, ["5"]);
      assert.equal(r.status, 1, said(r));
      assert.equal(linesOf(r.stdout).at(-1), notProved(5, "fleet.js could not be asked."));
      assert.equal(appcastOf(w.releases), TAGGED);
      assert.deepEqual(readFileSync(w.shippedFile), shipped);
      assert.deepEqual(cfLines(w), []);
    }));

  it("--without-canary still waits the day, and --now as well promotes", () =>
    inPromoteWorld((w) => {
      w.writeShipped({ published5: ago(HOUR) });
      const soon = promote(w, ["5", "--without-canary"]);
      assert.equal(soon.status, 1, said(soon));
      assert.equal(linesOf(soon.stdout).at(-1), tooSoon(5, 1));
      assert.deepEqual(cfLines(w), []);
      const r = promote(w, ["5", "--without-canary", "--now"]);
      assert.equal(r.status, 0, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [PROMOTED(5), BACKUP]);
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.match(five.promoted, TIME);
      assert.deepEqual(five.flags, ["now", "without-canary"]);
      assert.deepEqual(cfLines(w), [
        `cf r2 objects put appcast.xml --bucket-name brimm-studio-updates --file ${w.releases}/appcast.xml.promoting --content-type application/xml`,
      ]);
    }));

  it("the canary is asked with the build, its commit and when it was published", () =>
    inPromoteWorld((w) => {
      w.addFleet();
      const published = w.shipped().releases.find((x) => x.build === 5).published;
      const asked = `fleet.js canary --build 5 --commit ${w.main} --published ${published} --releases ${w.releases}`;
      const reason = "Jason's MacBook has not reported build 5.";
      const no = promote(w, ["5"], { FLEET_SAYS: reason });
      assert.equal(no.status, 1, said(no));
      assert.equal(linesOf(no.stdout).at(-1), notProved(5, reason));
      assert.ok(linesOf(w.ranText()).includes(asked), w.ranText());
      assert.equal(appcastOf(w.releases), TAGGED);
      w.clearRan();
      const r = promote(w, ["5"], { FLEET_SAYS: "ok" });
      assert.equal(r.status, 0, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [PROMOTED(5), BACKUP]);
      assert.ok(linesOf(w.ranText()).includes(asked), w.ranText());
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.deepEqual(w.shipped().releases.find((x) => x.build === 5).flags, []);
    }));

  it("a change to the lock's files needs --lock-checked", () =>
    inPromoteWorld((w) => {
      const changed = w.commit("lock", () => writeFileSync(join(w.tool, "settings.js"), "export {};\n"));
      w.setMain(changed);
      w.writeShipped({ commit5: changed });
      const refused = promote(w, ["5", "--without-canary"]);
      assert.equal(refused.status, 1, said(refused));
      assert.equal(linesOf(refused.stdout).at(-1), lockChanged(5, ["tool/settings.js"]));
      assert.deepEqual(cfLines(w), []);
      const r = promote(w, ["5", "--without-canary", "--lock-checked"]);
      assert.equal(r.status, 0, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [PROMOTED(5), BACKUP]);
      assert.deepEqual(w.shipped().releases.find((x) => x.build === 5).flags, ["without-canary", "lock-checked"]);
    }));

  it("a lock's file moved out of the lock needs --lock-checked too", () =>
    inPromoteWorld((w) => {
      // git sees the move as a rename, and lists only its new name unless renames are turned off.
      const guard = `#!/bin/sh\n${"echo a made-up guard\n".repeat(20)}`;
      const base = w.commit("guard", () => {
        mkdirSync(join(w.tool, "studio"));
        writeFileSync(join(w.tool, "studio", "guard.sh"), guard);
      });
      const moved = w.commit("moved", () => w.git("mv", "tool/studio/guard.sh", "tool/guard.sh"));
      w.setMain(moved);
      w.writeShipped({ commit4: base, commit5: moved });
      const refused = promote(w, ["5", "--without-canary"]);
      assert.equal(refused.status, 1, said(refused));
      assert.equal(linesOf(refused.stdout).at(-1), lockChanged(5, ["tool/studio/guard.sh"]));
      assert.deepEqual(cfLines(w), []);
      const r = promote(w, ["5", "--without-canary", "--lock-checked"]);
      assert.equal(r.status, 0, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [PROMOTED(5), BACKUP]);
    }));

  it("an appcast that cannot be put leaves the build unpromoted", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CF_FAIL: "appcast.xml" });
      assert.equal(r.status, 1, said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTE_PUT_FAILED(5));
      assert.equal(appcastOf(w.releases), TAGGED);
      assert.equal(appcastOf(w.bucket), TAGGED);
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
    }));

  it("a put whose live feed is neither the appcast as it was nor the promoted one, or cannot be read, may have been put", () => {
    for (const more of [{ CF_CORRUPT: "appcast.xml" }, { CURL_FEED_FAILS: "2" }]) {
      inPromoteWorld((w) => {
        const r = promote(w, ["5", "--without-canary"], more);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), MAY_HAVE_BEEN_PUT);
        assert.equal(appcastOf(w.releases), TAGGED);
        assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
        assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      });
    }
  });

  it("a put by a cf that then ends with 1 is judged by the live feed, and the promotion is recorded", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CF_FAIL_AFTER: "appcast.xml" });
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(r.stdout).includes(cfEndedPromote(1)), said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [PROMOTED(5), BACKUP]);
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
      assert.match(w.shipped().releases.find((x) => x.build === 5).promoted, TIME);
    }));

  it("a promotion run again after one whose put landed and then stopped records it, with no second put", () =>
    inPromoteWorld((w) => {
      const first = promote(w, ["5", "--without-canary"], { CF_FAIL_AFTER: "appcast.xml", CURL_FEED_FAILS: "2" });
      assert.equal(first.status, 1, said(first));
      assert.equal(linesOf(first.stdout).at(-1), MAY_HAVE_BEEN_PUT);
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(appcastOf(w.releases), TAGGED);
      w.clearRan();
      const r = promote(w, ["5", "--without-canary"]);
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(r.stdout).includes(alreadyPromotedLive(5)), said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-2), [PROMOTED(5), BACKUP]);
      assert.deepEqual(cfLines(w), []);
      assert.equal(appcastOf(w.releases), UNTAGGED);
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.match(five.promoted, TIME);
      assert.deepEqual(five.flags, ["without-canary"]);
    }));

  it("a live feed that comes back different after the move says how to record by hand, with the command ready", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CURL_FEED_OTHER: "3" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const [, at] = lines.at(-1).match(promotedCommand(w, 5, ["without-canary"])) ?? [];
      assert.ok(at, said(r));
      assert.equal(lines.at(-2), PROMOTE_CAME_BACK(5, w.releases, at));
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      const recorded = pasted(w, lines.at(-1));
      assert.equal(recorded.status, 0, said(recorded));
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.equal(five.promoted, at);
      assert.deepEqual(five.flags, ["without-canary"]);
    }));

  it("a record that fails after the live feed is promoted says what ship.js said and the command that records it", () =>
    inPromoteWorld((w) => {
      const shipJs = join(w.tool, "studio-app", "ship.js");
      const real = join(w.tool, "studio-app", "ship-real.js");
      copyFileSync(shipJs, real);
      // ship.js answers every command but promoted, which it refuses as a shipped.json it cannot write would be.
      writeFileSync(
        shipJs,
        `import { spawnSync } from "node:child_process";\nconst args = process.argv.slice(2);\nif (args[0] === "promoted") {\n  process.stdout.write("shipped.json could not be written.\\n");\n  process.exitCode = 1;\n} else {\n  process.exitCode = spawnSync(process.execPath, [new URL("./ship-real.js", import.meta.url).pathname, ...args], { stdio: "inherit" }).status;\n}\n`,
      );
      const r = promote(w, ["5", "--without-canary", "--now"]);
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      assert.equal(lines.at(-3), "shipped.json could not be written.", said(r));
      assert.equal(lines.at(-2), promotedNotRecorded(5));
      const [, at] = lines.at(-1).match(promotedCommand(w, 5, ["now", "without-canary"])) ?? [];
      assert.ok(at, said(r));
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      copyFileSync(real, shipJs);
      const recorded = pasted(w, lines.at(-1));
      assert.equal(recorded.status, 0, said(recorded));
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.equal(five.promoted, at);
      assert.deepEqual(five.flags, ["now", "without-canary"]);
    }));

  it("a promotion with no releases folder, or whose lock cannot be taken though no run holds it, says so plainly", () =>
    inPromoteWorld((w) => {
      chmodSync(w.releases, 0o555);
      try {
        const r = promote(w, ["5", "--without-canary"]);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), lockNotTaken(w.releases, "build 5 was not promoted"));
        assert.ok(!r.stdout.includes("process )"), said(r));
      } finally {
        chmodSync(w.releases, 0o755);
      }
      rmSync(w.releases, { recursive: true });
      const none = promote(w, ["5", "--without-canary"]);
      assert.equal(none.status, 1, said(none));
      assert.equal(linesOf(none.stdout).at(-1), noReleasesFolder(w.releases));
      assert.equal(w.ranText(), "");
    }));

  it("a promotion is refused while another run holds the releases folder's lock", () =>
    inPromoteWorld((w) => {
      const lock = join(w.releases, ".ship-lock");
      symlinkSync(String(process.pid), lock);
      const shipped = readFileSync(w.shippedFile);
      const r = promote(w, ["5", "--without-canary"]);
      assert.equal(r.status, 1, said(r));
      assert.equal(linesOf(r.stdout).at(-1), lockHeld(w.releases, process.pid, "build 5 was not promoted"));
      assert.equal(readlinkSync(lock), String(process.pid));
      assert.equal(w.ranText(), "");
      assert.equal(appcastOf(w.releases), TAGGED);
      assert.deepEqual(readFileSync(w.shippedFile), shipped);
      rmSync(lock);
      const ended = spawnSync("/usr/bin/true").pid;
      symlinkSync(String(ended), lock);
      const again = promote(w, ["5", "--without-canary"]);
      assert.equal(again.status, 0, said(again));
      assert.ok(linesOf(again.stdout).includes(lockTaken(w.releases, ended)), said(again));
      assert.deepEqual(linesOf(again.stdout).slice(-2), [PROMOTED(5), BACKUP]);
      assert.throws(() => lstatSync(lock));
    }));

  it("a promotion needs the releases folder's appcast to be the live feed, and writes and puts nothing otherwise", () => {
    for (const [more, setUp, sentence] of [
      [{}, (w) => writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(5)), notTheLiveFeed(5)],
      [{ CURL_FEED_FAILS: "1" }, () => {}, liveNotRead(5)],
    ]) {
      inPromoteWorld((w) => {
        setUp(w);
        const shipped = readFileSync(w.shippedFile);
        const r = promote(w, ["5", "--without-canary"], more);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), sentence);
        assert.deepEqual(cfLines(w), []);
        assert.equal(appcastOf(w.releases), TAGGED);
        assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
        assert.deepEqual(readFileSync(w.shippedFile), shipped);
      });
    }
  });

  it("a live feed that cannot be read after the move says so, and how to record by hand", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CURL_FEED_FAILS: "3" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const [, at] = lines.at(-1).match(promotedCommand(w, 5, ["without-canary"])) ?? [];
      assert.ok(at, said(r));
      assert.equal(lines.at(-2), PROMOTE_NOT_READ(5, w.releases, at));
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
    }));

  it("a promotion takes away an appcast.xml.promoting an earlier run left", () =>
    inPromoteWorld((w) => {
      writeFileSync(join(w.releases, "appcast.xml.promoting"), "left by a promotion that ran out of time\n");
      const r = promote(w, ["5"]);
      assert.equal(linesOf(r.stdout).at(-1), notProved(5, "fleet.js could not be asked."), said(r));
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
    }));

  it("ship.js that says nothing, or ends with another code than 1, is refused in the run's own words", () => {
    for (const code of ["1", "2"]) {
      inPromoteWorld((w) => {
        writeFileSync(join(w.tool, "studio-app", "ship.js"), `process.exitCode = ${code};\n`);
        const r = promote(w, ["5", "--without-canary"]);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), shipJsUnasked(5));
        assert.deepEqual(cfLines(w), []);
      });
    }
  });

  it("--step-limit gives the promotion's step a limit of its own", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--print", "--step-limit", "11=7"]);
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout).slice(0, -1);
      assert.ok(lines.every((l) => l.endsWith("at most 7 seconds a command")), said(r));
    }));

  it("a build promoted already, or not in shipped.json, is refused", () =>
    inPromoteWorld((w) => {
      for (const [build, sentence] of [
        ["4", promotedAlready(4, w.promoted4)],
        ["6", notShipped(6)],
      ]) {
        const r = promote(w, [build]);
        assert.equal(r.status, 1, `${build}: ${said(r)}`);
        assert.equal(linesOf(r.stdout).at(-1), sentence);
        assert.deepEqual(cfLines(w), []);
        assert.equal(appcastOf(w.releases), TAGGED);
      }
    }));

  it("--promote with --version or --commit, a build that is not a number, --without-design-check, or a promotion's flag without --promote ends with 2", () =>
    inPromoteWorld((w) => {
      const shipped = readFileSync(w.shippedFile);
      for (const args of [
        ["--promote", "5", "--version", VERSION],
        ["--promote", "5", "--commit", w.main],
        ["--promote", "five"],
        ["--version", VERSION, "--now"],
        ["--version", VERSION, "--without-canary"],
        ["--version", VERSION, "--lock-checked"],
        ["--promote", "5", "--without-design-check"],
      ]) {
        const r = w.ship(args);
        assert.equal(r.status, 2, `${args.join(" ")}: ${said(r)}`);
        assert.equal(w.ranText(), "", args.join(" "));
        assert.deepEqual(readFileSync(w.shippedFile), shipped);
      }
    }));
});

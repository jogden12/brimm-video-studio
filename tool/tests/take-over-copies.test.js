// take-over-copies.js: the take-over's copies of BRIMM Video Studio, found by listing the two Applications folders and read by
// plutil; the step down and the folder for the new copy that they decide; and a copy put in the Trash by Apple's own program or,
// where that is not there, by a rename into the home's Trash. Every place is a made-up folder and every program a stand-in: no test
// runs plutil or the real /usr/bin/trash, or looks in /Applications or this Mac's home. It runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { APP_FILE, BUNDLE_ID, RUN_FOLDER, TRASH_CHILD_MS, TRASH_STAGE, findCopies, infoOf, installRoot, ownRunFolder, placesOf, resultFile, stepDown, targetOf, trashCopy } from "../take-over-copies.js";
import { APP_NAME, BUNDLE_ID as BUILD_INFO_BUNDLE_ID } from "../studio-app/build-info.js";
import { settingsFile } from "../settings.js";

const OWN = "your own Applications folder";
const OLD = ".BRIMM Video Studio.app.old";

/** A made-up Mac in a folder of its own, removed by `done`: `home`, and `apps`, the made-up /Applications. `made(dir, name, info)`
    puts a copy at `<dir>/<name>` whose Info.plist is JSON (`info` is { id, build }: Studio's identifier and build "1" unless said)
    or, when `info` is a string, that text. `run` records every call in `calls` and stands in for plutil, which gives an Info.plist's
    JSON and ends with 1 when it is not JSON, and for /usr/bin/trash, which moves its last argument into the home's Trash (made) and
    answers { status: 0 }, unless `trash` is set to the answer a test wants instead. */
function world() {
  const root = mkdtempSync(join(tmpdir(), "take-over-copies-"));
  const w = { root, home: join(root, "home"), apps: join(root, "Applications"), calls: [], trash: null };
  mkdirSync(join(w.home, "Applications"), { recursive: true });
  mkdirSync(w.apps);
  w.made = (dir, name, info = {}) => {
    const app = join(dir, name);
    mkdirSync(join(app, "Contents"), { recursive: true });
    const text = typeof info === "string" ? info : JSON.stringify({ CFBundleIdentifier: info.id ?? BUNDLE_ID, CFBundleVersion: info.build ?? "1" });
    writeFileSync(join(app, "Contents", "Info.plist"), text);
    return app;
  };
  w.run = (program, args, options) => {
    w.calls.push([program, args, options]);
    if (program === "/usr/bin/plutil") {
      try {
        const text = readFileSync(args.at(-1), "utf8");
        JSON.parse(text);
        return { status: 0, stdout: text, stderr: "" };
      } catch {
        return { status: 1, stdout: "", stderr: "" };
      }
    }
    if (program === "/usr/bin/trash") {
      if (w.trash) return w.trash;
      mkdirSync(join(w.home, ".Trash"), { recursive: true });
      renameSync(args.at(-1), join(w.home, ".Trash", basename(args.at(-1))));
      return { status: 0 };
    }
    return { status: 1 };
  };
  w.done = () => rmSync(root, { recursive: true, force: true });
  return w;
}

/** Runs `body` with a world of its own, removed after. */
function withWorld(body) {
  const w = world();
  try {
    return body(w);
  } finally {
    w.done();
  }
}

/** The build the Info.plist of the copy at `app` says. */
const buildIn = (app) => JSON.parse(readFileSync(join(app, "Contents", "Info.plist"), "utf8")).CFBundleVersion;

/** An error with `code`, as fs throws one. */
const failing = (code) => Object.assign(new Error(code), { code });

/** The file calls trashCopy makes, for a test to change one of. */
const REAL_FS = { rename: renameSync, mkdir: mkdirSync, rmdir: rmdirSync, lstat: lstatSync };

describe("Studio's copies", () => {
  it("names the install folder, its result file and a run's folder in Studio's support folder", () => {
    withWorld(({ root, home, apps }) => {
      const install = installRoot(home);
      assert.equal(install, join(dirname(settingsFile(home)), "install"));
      assert.equal(resultFile(home), join(install, "take-over.txt"));
      assert.equal(BUNDLE_ID, BUILD_INFO_BUNDLE_ID);
      assert.equal(APP_FILE, `${APP_NAME}.app`);
      const studioIn = (folder) => join(folder, APP_FILE, "Contents", "Resources", "Studio");
      assert.equal(ownRunFolder(studioIn(join(install, "6-4242-17")), home), join(install, "6-4242-17"));
      assert.equal(ownRunFolder(studioIn(apps), home), null);
      assert.equal(ownRunFolder(studioIn(join(install, "6")), home), null);
      assert.equal(ownRunFolder(studioIn(join(root, "6-4242-17")), home), null, "a run's name outside the install folder");
      for (const name of ["6-4242-17", "123456789-1-1"]) assert.ok(RUN_FOLDER.test(name), name);
      for (const name of ["6", "0-4242-17", "6-4242", "6-4242-17-1", "1234567890-1-1", "6-x-17"]) assert.ok(!RUN_FOLDER.test(name), name);
    });
  });

  it("looks only in the two Applications folders, by listing, and keeps Studio's copies alone", () => {
    withWorld((w) => {
      w.made(w.apps, "BRIMM Video Studio.app", { build: "4" });
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: "3" });
      w.made(w.apps, "Other.app", { id: "com.other" });
      w.made(w.apps, "BRIMM Ops.app", { id: "com.thebrimm.ops" });
      w.made(join(w.home, "Applications"), "brimm video studio.app", { build: "2" });
      for (const folder of ["Downloads", "Desktop"]) w.made(join(w.home, folder), APP_FILE, { build: "9" });
      // A link to the copy in Downloads, and a plain file, each named like a copy: neither is a folder, so neither is read.
      symlinkSync(join(w.home, "Downloads", APP_FILE), join(w.apps, "BRIMM Link.app"));
      writeFileSync(join(w.apps, "BRIMM Notes.app"), "");
      const listed = [];
      const list = (dir) => (listed.push(dir), readdirSync(dir).sort());
      // In the order the listing gives them, by name: "BRIMM Video Studio 2.app" sorts before "BRIMM Video Studio.app".
      assert.deepEqual(findCopies({ home: w.home, applications: w.apps, run: w.run, list }), [
        { path: join(w.apps, "BRIMM Video Studio 2.app"), build: 3, place: "Applications" },
        { path: join(w.apps, "BRIMM Video Studio.app"), build: 4, place: "Applications" },
        { path: join(w.home, "Applications", "brimm video studio.app"), build: 2, place: OWN }
      ]);
      assert.deepEqual(listed, [w.apps, join(w.home, "Applications")]);
      const lines = w.calls.map(([program, args]) => [program, ...args].join(" "));
      assert.ok(lines.length > 0 && lines.every((line) => !/Downloads|Desktop|mdfind/.test(line)), lines.join("\n"));
      assert.ok(lines.some((line) => line.includes("BRIMM Ops.app")), "BRIMM Ops is read, for its name");
      assert.ok(!lines.some((line) => /Other\.app|BRIMM Link\.app|BRIMM Notes\.app/.test(line)), lines.join("\n"));
      assert.deepEqual(placesOf({ home: w.home, applications: w.apps }), [{ dir: w.apps, words: "Applications" }, { dir: join(w.home, "Applications"), words: OWN }]);
      assert.equal(placesOf({ home: w.home })[0].dir, "/Applications");
      // A place whose listing throws, or that is not there, adds nothing, and the other place still adds its copies.
      const refusing = (dir) => {
        if (dir === w.apps) throw failing("EACCES");
        return readdirSync(dir);
      };
      assert.deepEqual(findCopies({ home: w.home, applications: w.apps, run: w.run, list: refusing }).map((c) => c.build), [2]);
      rmSync(join(w.home, "Applications"), { recursive: true });
      assert.deepEqual(findCopies({ home: w.home, applications: w.apps, run: w.run }).map((c) => c.build), [3, 4]);
    });
  });

  it("reads each copy with the readInfo it is given, and then never runs plutil itself", () => {
    withWorld((w) => {
      w.made(w.apps, APP_FILE, { build: "4" });
      w.made(w.apps, "BRIMM Video Studio 2.app", { build: "3" });
      w.made(join(w.home, "Applications"), APP_FILE, { build: "2" });
      // A readInfo that answers otherwise than the Info.plists say: build 9 for the copy in Applications, another app's identifier for
      // "BRIMM Video Studio 2.app", and nothing for the copy in the home's own folder.
      const asked = [];
      const readInfo = (app) => {
        asked.push(app);
        if (app === join(w.apps, APP_FILE)) return { id: BUNDLE_ID, build: 9 };
        if (app === join(w.apps, "BRIMM Video Studio 2.app")) return { id: "com.example.other", build: 3 };
        return null;
      };
      const list = (dir) => readdirSync(dir).sort();
      assert.deepEqual(findCopies({ home: w.home, applications: w.apps, run: w.run, list, readInfo }), [{ path: join(w.apps, APP_FILE), build: 9, place: "Applications" }]);
      assert.deepEqual(asked, [join(w.apps, "BRIMM Video Studio 2.app"), join(w.apps, APP_FILE), join(w.home, "Applications", APP_FILE)]);
      assert.deepEqual(w.calls, [], "plutil is never run");
    });
  });

  it("a copy whose build cannot be read counts as older than any; one whose Info.plist cannot be read is not Studio's", () => {
    withWorld((w) => {
      const unnumbered = w.made(w.apps, APP_FILE, { build: "1.0" });
      w.made(w.apps, "BRIMM Video Studio 2.app", "not a property list");
      const me = w.made(join(w.home, "Applications"), APP_FILE, { build: "7" });
      symlinkSync(me, join(w.root, "me.app"));
      for (const running of [me, join(w.root, "me.app")]) {
        const found = findCopies({ home: w.home, applications: w.apps, me: running, run: w.run });
        assert.deepEqual(found, [{ path: unnumbered, build: null, place: "Applications" }], running);
        assert.equal(stepDown(found, 1), 0);
      }
      const plist = join(unnumbered, "Contents", "Info.plist");
      assert.deepEqual(w.calls.find(([, args]) => args.at(-1) === plist), ["/usr/bin/plutil", ["-convert", "json", "-o", "-", "--", plist], { encoding: "utf8", timeout: 10000, killSignal: "SIGKILL" }]);
      const says = (stdout, status = 0) => () => ({ status, stdout, stderr: "" });
      for (const [stdout, status] of [["", 1], ['{"CFBundleIdentifier":"x"}', null], ["[1]", 0], ["null", 0], ["not JSON", 0]]) {
        assert.equal(infoOf(unnumbered, { run: says(stdout, status) }), null, `${status} ${stdout}`);
      }
      const reading = (version) => infoOf(unnumbered, { run: says(JSON.stringify({ CFBundleIdentifier: "x", CFBundleVersion: version })) });
      assert.deepEqual(reading("6"), { id: "x", build: 6 });
      assert.deepEqual(reading("123456789"), { id: "x", build: 123456789 });
      for (const version of ["0", "06", "1234567890", " 6", "6 ", "1.0", 6, null]) assert.deepEqual(reading(version), { id: "x", build: null }, String(version));
    });
  });

  it("the highest build of every copy decides a step down", () => {
    const copies = [{ build: 4 }, { build: 6 }, { build: null }];
    assert.equal(stepDown(copies, 5), 6);
    assert.equal(stepDown(copies, 6), 0);
    assert.equal(stepDown([], 5), 0);
  });

  it("the target is the copy the settings name, else where Studio's copy is, else the home's, else the writable Applications", () => {
    withWorld(({ home, apps }) => {
      const own = join(home, "Applications");
      const copy = (dir, name = APP_FILE) => ({ path: join(dir, name), build: 4, place: dir === apps ? "Applications" : OWN });
      const yes = () => true;
      const no = () => false;
      const inApps = { dir: apps, path: join(apps, APP_FILE), words: "Applications" };
      const inOwn = { dir: own, path: join(own, APP_FILE), words: OWN };
      assert.deepEqual(targetOf({ home, applications: apps, copies: [copy(apps)], writable: no }), inApps);
      assert.deepEqual(targetOf({ home, applications: apps, copies: [copy(own)], writable: yes }), inOwn);
      assert.deepEqual(targetOf({ home, applications: apps, copies: [], writable: yes }), inApps);
      assert.deepEqual(targetOf({ home, applications: apps, copies: [], writable: no }), inOwn);
      assert.deepEqual(targetOf({ home, applications: apps, copies: [copy(apps, "BRIMM Video Studio 2.app")], writable: no }), inOwn, "a copy under another name is not at the app's file");
      const both = [copy(apps), copy(own)];
      assert.deepEqual(targetOf({ home, applications: apps, copies: both, writable: yes, inUse: join(own, APP_FILE) }), inOwn);
      assert.deepEqual(targetOf({ home, applications: apps, copies: both, writable: yes, inUse: join(home, "Downloads", APP_FILE) }), inApps);
      assert.deepEqual(targetOf({ home, applications: apps, copies: [copy(apps)], writable: yes, inUse: join(own, APP_FILE) }), inApps, "the settings name a copy that is not there");
    });
  });
});

describe("a copy in the Trash", () => {
  it("puts a copy in the Trash through Apple's trash program, by its visible name", () => {
    withWorld((w) => {
      const second = w.made(w.apps, "BRIMM Video Studio 2.app", { build: "3" });
      assert.deepEqual(trashCopy(second, { home: w.home, run: w.run }), { trashed: true });
      assert.equal(TRASH_CHILD_MS, 30000);
      assert.deepEqual(w.calls, [["/usr/bin/trash", ["-s", second], { stdio: "ignore", timeout: 30000, killSignal: "SIGKILL", env: { PATH: "/usr/bin:/bin" } }]]);
      assert.equal(buildIn(join(w.home, ".Trash", "BRIMM Video Studio 2.app")), "3");
      const old = w.made(w.apps, OLD, { build: "2" });
      w.calls.length = 0;
      assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: w.run }), { trashed: true });
      assert.equal(TRASH_STAGE, ".BRIMM Video Studio.trash");
      assert.deepEqual(w.calls.map(([program, args]) => [program, args]), [["/usr/bin/trash", ["-s", join(w.apps, TRASH_STAGE, APP_FILE)]]]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "2");
      assert.deepEqual(readdirSync(w.apps), [], "no staging folder, and no copy, is left");
    });
  });

  it("a Trash that fails or runs out of time leaves the copy where it was", () => {
    withWorld((w) => {
      const old = w.made(w.apps, OLD, { build: "2" });
      const answers = [
        [{ status: 1 }, "ETRASH"],
        [{ status: null, signal: "SIGKILL", error: { code: "ETIMEDOUT" } }, "ETIMEDOUT"],
        [{ status: null, signal: "SIGKILL" }, "ETIMEDOUT"],
        [{ status: null, error: { code: "ETIMEDOUT" } }, "ETIMEDOUT"],
        [{ status: 0 }, "ETRASH"]
      ];
      for (const [answer, code] of answers) {
        w.trash = answer;
        assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: w.run }), { trashed: false, code }, JSON.stringify(answer));
        assert.deepEqual(readdirSync(w.apps), [OLD], "the old copy is back at its name, and no staging folder is left");
        assert.equal(buildIn(old), "2");
      }
      const throwing = () => {
        throw new Error("could not be started");
      };
      assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: throwing }), { trashed: false, code: "ETRASH" });
      assert.deepEqual(readdirSync(w.apps), [OLD]);
      // A rename into the staging folder that is refused moves nothing, and takes the staging folder away again.
      w.calls.length = 0;
      const refusing = { ...REAL_FS, rename: () => { throw failing("EPERM"); } };
      assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: w.run, fs: refusing }), { trashed: false, code: "EPERM" });
      assert.deepEqual(readdirSync(w.apps), [OLD]);
      // A staging folder already there, as a power cut may leave one with a copy in it, stops it before anything moves.
      const stage = join(w.apps, TRASH_STAGE);
      w.made(stage, APP_FILE, { build: "1" });
      assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: w.run }), { trashed: false, code: "EEXIST" });
      assert.equal(buildIn(old), "2");
      assert.equal(buildIn(join(stage, APP_FILE)), "1");
      assert.deepEqual(w.calls, []);
      // A rename back that is refused too leaves the copy in the staging folder, and the folder with it: nothing is removed
      // with a copy in it.
      rmSync(stage, { recursive: true });
      w.trash = { status: 1 };
      const backRefused = (from, to) => {
        if (to === old) throw failing("EPERM");
        renameSync(from, to);
      };
      const noWayBack = { ...REAL_FS, rename: backRefused };
      assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: w.run, fs: noWayBack }), { trashed: false, code: "ETRASH" });
      assert.deepEqual(readdirSync(w.apps), [TRASH_STAGE]);
      assert.equal(buildIn(join(stage, APP_FILE)), "2");
    });
  });

  it("with no trash program, a rename into the Trash under a free name, passed over by the rename's own error", () => {
    withWorld((w) => {
      const trash = join(w.home, ".Trash");
      w.trash = { status: null, error: { code: "ENOENT" } };
      const first = w.made(w.apps, APP_FILE, { build: "3" });
      assert.deepEqual(trashCopy(first, { home: w.home, run: w.run }), { trashed: true });
      assert.equal(buildIn(join(trash, APP_FILE)), "3");
      assert.equal(statSync(trash).mode & 0o777, 0o700);
      const old = w.made(w.apps, OLD, { build: "2" });
      assert.deepEqual(trashCopy(old, { home: w.home, as: APP_FILE, run: w.run }), { trashed: true });
      assert.equal(buildIn(join(trash, "BRIMM Video Studio 2.app")), "2", "the real rename's ENOTEMPTY is passed over");
      assert.deepEqual(readdirSync(w.apps), []);
      const tried = [];
      const codes = ["EEXIST", "ENOTEMPTY", "ENOTDIR"];
      const renaming = (from, to) => {
        tried.push(basename(to));
        const code = codes.shift();
        if (code) throw failing(code);
        renameSync(from, to);
      };
      const third = w.made(w.apps, APP_FILE, { build: "5" });
      assert.deepEqual(trashCopy(third, { home: w.home, run: w.run, fs: { ...REAL_FS, rename: renaming } }), { trashed: true });
      assert.deepEqual(tried, [APP_FILE, "BRIMM Video Studio 2.app", "BRIMM Video Studio 3.app", "BRIMM Video Studio 4.app"]);
      assert.equal(buildIn(join(trash, "BRIMM Video Studio 4.app")), "5");
      // Every name taken: the last name's code.
      const fourth = w.made(w.apps, APP_FILE, { build: "6" });
      tried.length = 0;
      const taken = (from, to) => {
        tried.push(basename(to));
        throw failing(basename(to) === "BRIMM Video Studio 99.app" ? "ENOTEMPTY" : "EEXIST");
      };
      assert.deepEqual(trashCopy(fourth, { home: w.home, run: w.run, fs: { ...REAL_FS, rename: taken } }), { trashed: false, code: "ENOTEMPTY" });
      assert.equal(tried.length, 99);
      assert.deepEqual([tried[0], tried[1], tried.at(-1)], [APP_FILE, "BRIMM Video Studio 2.app", "BRIMM Video Studio 99.app"]);
      assert.equal(buildIn(fourth), "6");
      // A copy on another disk is never copied and deleted: the first EXDEV gives its code, the copy where it was.
      tried.length = 0;
      const otherDisk = (from, to) => {
        tried.push(basename(to));
        if (dirname(to) === trash) throw failing("EXDEV");
        renameSync(from, to);
      };
      assert.deepEqual(trashCopy(fourth, { home: w.home, run: w.run, fs: { ...REAL_FS, rename: otherDisk } }), { trashed: false, code: "EXDEV" });
      assert.deepEqual(tried, [APP_FILE]);
      assert.equal(buildIn(fourth), "6");
      const hidden = w.made(w.apps, OLD, { build: "2" });
      assert.deepEqual(trashCopy(hidden, { home: w.home, as: APP_FILE, run: w.run, fs: { ...REAL_FS, rename: otherDisk } }), { trashed: false, code: "EXDEV" });
      assert.deepEqual(readdirSync(w.apps).sort(), [OLD, APP_FILE].sort(), "the staged copy is back at its name, and no staging folder is left");
    });
  });
});

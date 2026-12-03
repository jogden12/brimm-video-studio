// take-over-swap.js: the take-over's swap, which copies the new copy of BRIMM Video Studio in beside the old one under a hidden
// name, checks it, renames the old one aside and the new one over, and puts the old one in the Trash; and the mend that the next
// run makes of what a stopped run left. Every place is a made-up folder. The copy and the check are stand-ins; the Trash is
// take-over-copies.js's trashCopy with a stand-in for /usr/bin/trash that renames into the made-up home's Trash, so that no test
// runs the real one; and the file calls are node's own, any one of which a test can make fail with a code. It runs on Linux.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { APP_FILE, BUNDLE_ID, TRASH_STAGE, trashCopy } from "../take-over-copies.js";
import { NEW_NAME, OLD_NAME, mendSwap, oldAside, swapIn } from "../take-over-swap.js";

/** An error with `code`, as fs throws one. */
const failing = (code) => Object.assign(new Error(code), { code });

/** Node's own file calls, in the shape the swap takes them. `exists` looks at a link itself, as lstat does, and `folder` says
    whether a folder is there itself, and not a link to one. */
const NODE_FS = {
  exists: (path) => {
    try {
      lstatSync(path);
      return true;
    } catch {
      return false;
    }
  },
  folder: (path) => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  },
  mkdir: mkdirSync,
  rename: renameSync,
  rm: rmSync,
  rmdir: rmdirSync,
  list: readdirSync
};

/** A file call's key in a world's fail table: its name, then the last part of each path it is given, joined by arrows, as
    "rename BRIMM Video Studio.app → .BRIMM Video Studio.app.old". */
const keyOf = (name, ...paths) => `${name} ${paths.map((path) => basename(path)).join(" → ")}`;

/** A made-up Mac in a folder of its own, removed by `done`: `home`, and `dir`, the Applications folder the swap works in, empty at
    first. `made(path, build)` puts a copy at `path` whose Info.plist is JSON naming Studio and `build`; `at(name)` is `name` in
    `dir`. `from` is the new copy, build 5, in a run's folder of the install folder, as get-studio.sh leaves it.
    `copy` copies a whole folder and answers true; `verify` answers `verifies`, true unless a test says. `fs` is node's own, but a
    call whose key (keyOf) is in the `fail` table throws an error with that code instead, each time it is made. `calls` holds each
    copy, verify and file call, in order, as [name, ...paths].
    `trash` is trashCopy with a `run` whose /usr/bin/trash renames its copy into the home's Trash (made), under the first of its own
    name, "<stem> 2.app" and so on that is free there, and answers { status: 0 }; with `trashWorks` false it moves nothing and
    answers { status: 1 }, so that trashCopy answers { trashed: false, code: "ETRASH" }. `ran` holds each of its runs.
    `swap(more)` and `mend(more)` call swapIn and mendSwap with all of these, and `more` over them. */
function world() {
  const root = mkdtempSync(join(tmpdir(), "take-over-swap-"));
  const w = { root, home: join(root, "home"), dir: join(root, "Applications"), calls: [], ran: [], fail: new Map(), verifies: true, trashWorks: true };
  mkdirSync(w.home);
  mkdirSync(w.dir);
  w.at = (name) => join(w.dir, name);
  w.made = (path, build) => {
    mkdirSync(join(path, "Contents"), { recursive: true });
    writeFileSync(join(path, "Contents", "Info.plist"), JSON.stringify({ CFBundleIdentifier: BUNDLE_ID, CFBundleVersion: String(build) }));
    return path;
  };
  w.from = w.made(join(root, "install", "5-4242-17", APP_FILE), 5);
  w.copy = (from, to) => {
    w.calls.push(["copy", from, to]);
    cpSync(from, to, { recursive: true });
    return true;
  };
  w.verify = (app) => {
    w.calls.push(["verify", app]);
    return w.verifies;
  };
  w.fs = {};
  for (const [name, real] of Object.entries(NODE_FS)) {
    w.fs[name] = (...args) => {
      const paths = args.filter((arg) => typeof arg === "string");
      w.calls.push([name, ...paths]);
      const code = w.fail.get(keyOf(name, ...paths));
      if (code) throw failing(code);
      return real(...args);
    };
  }
  w.run = (program, args) => {
    w.ran.push([program, ...args]);
    if (program !== "/usr/bin/trash" || !w.trashWorks) return { status: 1 };
    const trash = join(w.home, ".Trash");
    mkdirSync(trash, { recursive: true });
    const name = basename(args.at(-1));
    let free = name;
    for (let n = 2; existsSync(join(trash, free)); n++) free = `${name.replace(/\.app$/, "")} ${n}.app`;
    renameSync(args.at(-1), join(trash, free));
    return { status: 0 };
  };
  w.trash = (path, options) => trashCopy(path, { ...options, run: w.run });
  w.swap = (more = {}) => swapIn({ from: w.from, dir: w.dir, home: w.home, copy: w.copy, verify: w.verify, fs: w.fs, trash: w.trash, ...more });
  w.mend = (more = {}) => mendSwap({ dir: w.dir, home: w.home, fs: w.fs, trash: w.trash, ...more });
  w.done = () => rmSync(root, { recursive: true, force: true });
  return w;
}

/** A Trash that fails and leaves the copy in its staging folder: trashCopy with Apple's trash program failing and its rename back to
    OLD_NAME refused (EPERM), so that the copy stays in TRASH_STAGE in `w`'s folder. */
const stuckTrash = (w) => (path, options) =>
  trashCopy(path, {
    ...options,
    run: () => ({ status: 1 }),
    fs: {
      rename: (from, to) => {
        if (to === w.at(OLD_NAME)) throw failing("EPERM");
        renameSync(from, to);
      },
      mkdir: mkdirSync,
      rmdir: rmdirSync,
      lstat: lstatSync
    }
  });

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

/** What a world's Applications folder holds, sorted. */
const inDir = (w) => readdirSync(w.dir).sort();

/** What the made-up home's Trash holds, sorted; nothing when it is not there. */
const inTrash = (w) => (existsSync(join(w.home, ".Trash")) ? readdirSync(join(w.home, ".Trash")).sort() : []);

/** A world's calls of one name. */
const callsOf = (w, name) => w.calls.filter(([called]) => called === name);

/** Each rename a world's swap or mend tried, done or refused, as [from, to], the last part of each path. */
const renames = (w) => callsOf(w, "rename").map(([, from, to]) => [basename(from), basename(to)]);

describe("the swap", () => {
  it("copies, checks the copy, renames the old aside, renames the new over, and Trashes the old", () => {
    withWorld((w) => {
      w.made(w.at(APP_FILE), 4);
      assert.deepEqual(w.swap(), { state: "done", old: "trashed" });
      assert.deepEqual(callsOf(w, "copy"), [["copy", w.from, w.at(NEW_NAME)]]);
      assert.deepEqual(callsOf(w, "verify"), [["verify", w.at(NEW_NAME)]]);
      const order = w.calls.map(([name]) => name);
      assert.ok(order.indexOf("copy") < order.indexOf("verify") && order.indexOf("verify") < order.indexOf("rename"), order.join(" "));
      assert.deepEqual(renames(w), [[APP_FILE, OLD_NAME], [NEW_NAME, APP_FILE]]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(inDir(w), [APP_FILE], "no NEW_NAME, OLD_NAME or TRASH_STAGE is left");
      assert.deepEqual(w.ran, [["/usr/bin/trash", "-s", join(w.dir, TRASH_STAGE, APP_FILE)]]);
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4", "the old copy is in the Trash under the app's own name");
      assert.equal(buildIn(w.from), "5", "the copy it was given is where it was");
      assert.equal(NEW_NAME, ".BRIMM Video Studio.app.new");
      assert.equal(OLD_NAME, ".BRIMM Video Studio.app.old");
      assert.equal(oldAside(2), ".BRIMM Video Studio.app.old 2");
      assert.equal(oldAside(99), ".BRIMM Video Studio.app.old 99");
    });
    withWorld((w) => {
      // No old copy: nothing is renamed aside, and nothing goes to the Trash.
      assert.deepEqual(w.swap(), { state: "done", old: "none" });
      assert.deepEqual(renames(w), [[NEW_NAME, APP_FILE]]);
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(w.ran, []);
      // A new Mac's own Applications folder, not there yet, is made.
      rmSync(w.dir, { recursive: true });
      assert.deepEqual(w.swap(), { state: "done", old: "none" });
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
    });
    withWorld((w) => {
      // A part copy a stopped run left at NEW_NAME is removed first, and so is the swap's own look at the folder, so that the copy
      // starts where nothing is and the new copy is never mixed into anything.
      w.made(w.at(APP_FILE), 4);
      w.made(w.at(NEW_NAME), 3);
      writeFileSync(join(w.at(NEW_NAME), "Contents", "left over"), "");
      const found = [];
      const copy = (from, to) => {
        found.push(existsSync(to));
        return w.copy(from, to);
      };
      assert.deepEqual(w.swap({ copy }), { state: "done", old: "trashed" });
      assert.deepEqual(found, [false], "nothing is at NEW_NAME when the copy starts");
      assert.deepEqual(readdirSync(join(w.at(APP_FILE), "Contents")), ["Info.plist"]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
    });
    withWorld((w) => {
      // With the module's own file calls: a link at the app's name, even one that leads nowhere, is set aside and Trashed as a
      // copy would be, the link itself and never what it leads to.
      symlinkSync(join(w.root, "nowhere"), w.at(APP_FILE));
      assert.deepEqual(swapIn({ from: w.from, dir: w.dir, home: w.home, copy: w.copy, verify: w.verify, trash: w.trash }), { state: "done", old: "trashed" });
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.ok(lstatSync(join(w.home, ".Trash", APP_FILE)).isSymbolicLink());
    });
  });

  it("a copy that fails its check never takes the old one's place", () => {
    withWorld((w) => {
      w.made(w.at(APP_FILE), 4);
      w.verifies = false;
      assert.deepEqual(w.swap(), { state: "failed" });
      assert.deepEqual(callsOf(w, "verify"), [["verify", w.at(NEW_NAME)]]);
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "4");
      assert.deepEqual(renames(w), [], "no rename was made");
      // A check that throws, or that answers anything but true, is one that fails.
      const throwing = () => {
        throw new Error("codesign could not be started");
      };
      for (const verify of [throwing, () => 1, () => "true", () => undefined]) {
        w.calls.length = 0;
        assert.deepEqual(w.swap({ verify }), { state: "failed" });
        assert.deepEqual(inDir(w), [APP_FILE]);
        assert.equal(buildIn(w.at(APP_FILE)), "4");
        assert.deepEqual(renames(w), []);
      }
      assert.deepEqual(inTrash(w), []);
      assert.deepEqual(w.ran, []);
    });
  });

  it("puts the old copy back at every failure", () => {
    withWorld((w) => {
      w.made(w.at(APP_FILE), 4);
      const asItWas = (why) => {
        assert.deepEqual(inDir(w), [APP_FILE], why);
        assert.equal(buildIn(w.at(APP_FILE)), "4", why);
        assert.deepEqual(inTrash(w), [], why);
      };
      // An account that may not change the folder (EACCES: a standard account, with Studio in /Applications), or a folder macOS
      // guards (EPERM), is refused with its code when the swap first makes its own NEW_NAME there, and nothing is copied, since the
      // copy answers only true or false. Any other error there fails.
      for (const [code, answer] of [["EACCES", { state: "refused", code: "EACCES" }], ["EPERM", { state: "refused", code: "EPERM" }], ["EIO", { state: "failed" }]]) {
        w.fail.clear();
        w.fail.set(keyOf("mkdir", NEW_NAME), code);
        w.calls.length = 0;
        assert.deepEqual(w.swap(), answer, code);
        assert.deepEqual(callsOf(w, "copy"), [], code);
        assert.deepEqual(callsOf(w, "verify"), [], code);
        assert.deepEqual(renames(w), [], code);
        asItWas(`the folder, ${code}`);
      }
      w.fail.clear();
      // A copy cut short, as on a full disk: part of it is written, and the copy answers false. One that throws, or answers
      // anything but true, is the same.
      const short = (from, to) => {
        mkdirSync(join(to, "Contents"), { recursive: true });
        return false;
      };
      const throwing = () => {
        throw new Error("ditto could not be started");
      };
      for (const copy of [short, throwing, () => "true"]) {
        assert.deepEqual(w.swap({ copy }), { state: "failed" });
        asItWas(`copy ${copy.name}`);
      }
      // The rename aside: refused by macOS (EPERM), refused for this account (EACCES, which on a usual Mac only an unusual ACL on
      // the copy gives here, once the swap has made its own name in the folder), or failing in another way.
      for (const [code, answer] of [["EPERM", { state: "refused", code: "EPERM" }], ["EACCES", { state: "refused", code: "EACCES" }], ["ENOENT", { state: "failed" }]]) {
        w.fail.clear();
        w.fail.set(keyOf("rename", APP_FILE, OLD_NAME), code);
        w.calls.length = 0;
        assert.deepEqual(w.swap(), answer, code);
        assert.deepEqual(renames(w), [[APP_FILE, OLD_NAME]], code);
        asItWas(`the rename aside, ${code}`);
      }
      // The rename over: the old copy is put back first.
      for (const [code, answer] of [["EACCES", { state: "refused", code: "EACCES" }], ["EPERM", { state: "refused", code: "EPERM" }], ["EIO", { state: "failed" }]]) {
        w.fail.clear();
        w.fail.set(keyOf("rename", NEW_NAME, APP_FILE), code);
        w.calls.length = 0;
        assert.deepEqual(w.swap(), answer, code);
        assert.deepEqual(renames(w), [[APP_FILE, OLD_NAME], [NEW_NAME, APP_FILE], [OLD_NAME, APP_FILE]], code);
        asItWas(`the rename over, ${code}`);
      }
      assert.deepEqual(w.ran, []);
    });
    withWorld((w) => {
      // With no old copy, a rename over that is refused leaves the folder as it was: empty.
      w.fail.set(keyOf("rename", NEW_NAME, APP_FILE), "EACCES");
      assert.deepEqual(w.swap(), { state: "refused", code: "EACCES" });
      assert.deepEqual(inDir(w), []);
      // A folder that cannot be made: nothing is copied, and nothing is made.
      rmSync(w.dir, { recursive: true });
      w.fail.set(keyOf("mkdir", w.dir), "EACCES");
      w.calls.length = 0;
      assert.deepEqual(w.swap(), { state: "failed" });
      assert.equal(existsSync(w.dir), false);
      assert.deepEqual(callsOf(w, "copy"), []);
      // Nor does a swap given no folder throw.
      assert.deepEqual(swapIn({ from: w.from, home: w.home, copy: w.copy, verify: w.verify, fs: w.fs, trash: w.trash }), { state: "failed" });
    });
  });

  it("a put-back that is refused too leaves the old copy hidden, and says so", () => {
    withWorld((w) => {
      w.made(w.at(APP_FILE), 4);
      w.fail.set(keyOf("rename", NEW_NAME, APP_FILE), "EACCES");
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EACCES");
      assert.deepEqual(w.swap(), { state: "stranded" });
      assert.deepEqual(inDir(w), [OLD_NAME]);
      assert.equal(buildIn(w.at(OLD_NAME)), "4");
      assert.deepEqual(inTrash(w), []);
      // A mend whose put-back is refused again says the copy is still stranded, not that a rename failed.
      assert.equal(w.mend(), "stranded");
      assert.deepEqual(inDir(w), [OLD_NAME]);
      // The next run's mend puts it back.
      w.fail.clear();
      assert.equal(w.mend(), "put-back");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "4");
    });
  });

  it("where Apple's trash program is not there, each old copy is renamed into the home's own Trash, under the app's name", () => {
    withWorld((w) => {
      // macOS 13 and 14 have no /usr/bin/trash, so trashCopy renames each copy into the Trash of the home the swap and the mend give it.
      w.run = (program, args) => {
        w.ran.push([program, ...args]);
        return { error: failing("ENOENT") };
      };
      w.made(w.at(APP_FILE), 4);
      assert.deepEqual(w.swap(), { state: "done", old: "trashed" });
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
      // The mend's step 4, an old copy aside beside the copy in place, and its step 5, a copy set aside.
      w.made(w.at(OLD_NAME), 3);
      w.made(w.at(oldAside(2)), 2);
      assert.equal(w.mend(), "trashed");
      assert.deepEqual(inDir(w), [APP_FILE]);
      const names = [APP_FILE, "BRIMM Video Studio 2.app", "BRIMM Video Studio 3.app"];
      assert.deepEqual(inTrash(w), [...names].sort());
      assert.deepEqual(names.map((name) => buildIn(join(w.home, ".Trash", name))), ["4", "3", "2"]);
      assert.equal(w.ran.length, 3, "Apple's program was looked for each time");
    });
  });

  it("a Trash that fails leaves the old copy aside, hidden, and the swap stands", () => {
    withWorld((w) => {
      w.made(w.at(APP_FILE), 4);
      w.trashWorks = false;
      assert.deepEqual(w.swap(), { state: "done", old: "left" });
      assert.deepEqual(w.ran, [["/usr/bin/trash", "-s", join(w.dir, TRASH_STAGE, APP_FILE)]]);
      assert.deepEqual(inDir(w), [OLD_NAME, APP_FILE].sort());
      assert.equal(buildIn(w.at(OLD_NAME)), "4");
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(inTrash(w), []);
    });
    // A Trash that answers { trashed: false, code: "ETRASH" } of itself, one that throws, and one that answers nothing of use.
    const throwing = () => {
      throw new Error("the Trash could not be asked");
    };
    for (const trash of [() => ({ trashed: false, code: "ETRASH" }), throwing, () => ({})]) {
      withWorld((w) => {
        w.made(w.at(APP_FILE), 4);
        assert.deepEqual(w.swap({ trash }), { state: "done", old: "left" });
        assert.deepEqual(inDir(w), [OLD_NAME, APP_FILE].sort());
        assert.equal(buildIn(w.at(OLD_NAME)), "4");
        assert.equal(buildIn(w.at(APP_FILE)), "5");
      });
    }
  });
});

describe("the next run's mend", () => {
  it("an old copy the Trash left in its staging folder is put in the Trash by the next run's mend", () => {
    withWorld((w) => {
      w.made(w.at(APP_FILE), 4);
      // Apple's trash program fails, and trashCopy's rename back out of its staging folder is refused too: the copy stays there.
      const answers = [];
      const stuck = (path, options) => {
        const answer = stuckTrash(w)(path, options);
        answers.push(answer);
        return answer;
      };
      assert.deepEqual(w.swap({ trash: stuck }), { state: "done", old: "left" });
      assert.deepEqual(answers, [{ trashed: false, code: "ETRASH" }]);
      assert.deepEqual(renames(w), [[APP_FILE, OLD_NAME], [NEW_NAME, APP_FILE]], "nothing more is renamed once the Trash has answered");
      assert.deepEqual(inDir(w), [TRASH_STAGE, APP_FILE].sort());
      assert.deepEqual(readdirSync(join(w.dir, TRASH_STAGE)), [APP_FILE]);
      assert.equal(buildIn(join(w.dir, TRASH_STAGE, APP_FILE)), "4");
      // The next run's mend, with a Trash that works.
      assert.equal(w.mend(), "");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
    });
  });

  it("an old copy the Trash leaves in its staging folder during the mend is set aside from there", () => {
    withWorld((w) => {
      // Step 4: an old copy aside beside the copy in place, whose Trash fails, and trashCopy's rename back out of its staging folder
      // is refused too, so the copy is no longer at OLD_NAME: it is set aside from the staging folder, as step 1 does.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      assert.equal(w.mend({ trash: stuckTrash(w) }), "kept");
      assert.deepEqual(callsOf(w, "rename").map(([, from, to]) => [from, to]), [[join(w.dir, TRASH_STAGE, APP_FILE), w.at(oldAside(2))]]);
      assert.deepEqual(inDir(w), [oldAside(2), APP_FILE].sort());
      assert.equal(buildIn(w.at(oldAside(2))), "4");
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      // A later mend whose Trash works puts it in the Trash.
      assert.equal(w.mend(), "");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
    });
    withWorld((w) => {
      // Its set-aside refused too: "failed", as for step 1, and the copy stays in the staging folder, and the folder with it.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      w.fail.set(keyOf("rename", APP_FILE, oldAside(2)), "EPERM");
      assert.equal(w.mend({ trash: stuckTrash(w) }), "failed");
      assert.deepEqual(inDir(w), [TRASH_STAGE, APP_FILE].sort());
      assert.equal(buildIn(join(w.dir, TRASH_STAGE, APP_FILE)), "4");
    });
  });

  it("a half swap is mended", () => {
    withWorld((w) => {
      // The old copy aside and nothing at the app's name, as a stop between the two renames leaves it: put back.
      w.made(w.at(OLD_NAME), 4);
      assert.equal(w.mend(), "put-back");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "4");
      assert.deepEqual(w.ran, []);
    });
    withWorld((w) => {
      // Its put-back refused: "stranded", and the old copy stays as it was, hidden, with nothing at the app's name.
      w.made(w.at(OLD_NAME), 4);
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EPERM");
      assert.equal(w.mend(), "stranded");
      assert.deepEqual(inDir(w), [OLD_NAME]);
      assert.equal(buildIn(w.at(OLD_NAME)), "4");
      assert.deepEqual(w.ran, []);
      // A staged copy whose set-aside is refused as well: "stranded" still, which says more than "failed" would.
      w.made(join(w.dir, TRASH_STAGE, APP_FILE), 3);
      w.fail.set(keyOf("rename", APP_FILE, oldAside(2)), "EPERM");
      assert.equal(w.mend(), "stranded");
      assert.deepEqual(inDir(w), [TRASH_STAGE, OLD_NAME].sort());
      assert.equal(buildIn(join(w.dir, TRASH_STAGE, APP_FILE)), "3");
      assert.equal(buildIn(w.at(OLD_NAME)), "4");
    });
    withWorld((w) => {
      // A stranded copy beside a copy set aside: the one set aside still goes to the Trash.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(oldAside(2)), 2);
      w.fail.set(keyOf("rename", OLD_NAME, APP_FILE), "EPERM");
      assert.equal(w.mend(), "stranded");
      assert.deepEqual(inDir(w), [OLD_NAME]);
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "2");
    });
    withWorld((w) => {
      // The old copy aside beside the new one, as a stop before the Trash leaves it: to the Trash, under the app's own name.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      assert.equal(w.mend(), "trashed");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
    });
    withWorld((w) => {
      // A part copy alone, as a stop during the copy leaves it: removed, not Trashed, and nothing to say.
      w.made(w.at(NEW_NAME), 5);
      assert.equal(w.mend(), "");
      assert.deepEqual(inDir(w), []);
      assert.deepEqual(w.ran, []);
    });
    withWorld((w) => {
      // A copy in the Trash's staging folder beside the new one, as a stop between the staging and the Trash leaves it: set aside
      // at the first free hidden name, then Trashed, and the staging folder removed.
      w.made(join(w.dir, TRASH_STAGE, APP_FILE), 4);
      w.made(w.at(APP_FILE), 5);
      assert.equal(w.mend(), "");
      assert.deepEqual(renames(w), [[APP_FILE, oldAside(2)]]);
      assert.deepEqual(callsOf(w, "rename")[0].slice(1), [join(w.dir, TRASH_STAGE, APP_FILE), w.at(oldAside(2))]);
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      assert.deepEqual(inTrash(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
      // An empty staging folder, as a stop after the Trash leaves it, is removed.
      mkdirSync(join(w.dir, TRASH_STAGE));
      assert.equal(w.mend(), "");
      assert.deepEqual(inDir(w), [APP_FILE]);
      // A staged copy whose rename is refused: "failed", and the copy stays in the staging folder, and the folder with it.
      w.made(join(w.dir, TRASH_STAGE, APP_FILE), 4);
      w.fail.set(keyOf("rename", APP_FILE, oldAside(2)), "EPERM");
      assert.equal(w.mend(), "failed");
      assert.deepEqual(inDir(w), [TRASH_STAGE, APP_FILE].sort());
      assert.equal(buildIn(join(w.dir, TRASH_STAGE, APP_FILE)), "4");
    });
    withWorld((w) => {
      // With the module's own file calls.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(NEW_NAME), 5);
      assert.equal(mendSwap({ dir: w.dir, home: w.home, trash: w.trash }), "put-back");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "4");
    });
    withWorld((w) => {
      // All of it at once, mended in order: the staged copy set aside (the first hidden name is taken), the part copy removed, the
      // old copy aside Trashed, then each copy set aside Trashed.
      w.made(join(w.dir, TRASH_STAGE, APP_FILE), 2);
      w.made(w.at(oldAside(2)), 3);
      w.made(w.at(NEW_NAME), 6);
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      assert.equal(w.mend(), "trashed");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(w.at(APP_FILE)), "5");
      const trash = join(w.home, ".Trash");
      assert.deepEqual(inTrash(w), [APP_FILE, "BRIMM Video Studio 2.app", "BRIMM Video Studio 3.app"].sort());
      assert.deepEqual([APP_FILE, "BRIMM Video Studio 2.app", "BRIMM Video Studio 3.app"].map((name) => buildIn(join(trash, name))), ["4", "3", "2"]);
    });
    withWorld((w) => {
      // A listing that throws Trashes nothing set aside, and the mend still says what it did; nor does a mend given no folder throw.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(oldAside(2)), 3);
      w.fail.set(keyOf("list", w.dir), "EACCES");
      assert.equal(w.mend(), "put-back");
      assert.deepEqual(inDir(w), [oldAside(2), APP_FILE].sort());
      assert.equal(mendSwap({ home: w.home, fs: w.fs, trash: w.trash }), "failed");
    });
  });

  it("an old copy that cannot be Trashed is set aside under a free hidden name, so the next swap goes on", () => {
    withWorld((w) => {
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      w.trashWorks = false;
      assert.equal(w.mend(), "kept");
      assert.deepEqual(inDir(w), [oldAside(2), APP_FILE].sort());
      assert.equal(buildIn(w.at(oldAside(2))), "4");
      // The swap's own name is free again, so a swap of build 6 goes on, its old copy left aside while the Trash still fails.
      w.from = w.made(join(w.root, "install", "6-4243-18", APP_FILE), 6);
      assert.deepEqual(w.swap(), { state: "done", old: "left" });
      assert.deepEqual(inDir(w), [OLD_NAME, oldAside(2), APP_FILE].sort());
      assert.equal(buildIn(w.at(APP_FILE)), "6");
      // The next mend passes over the hidden name that is taken.
      assert.equal(w.mend(), "kept");
      assert.deepEqual(inDir(w), [oldAside(2), oldAside(3), APP_FILE].sort());
      assert.equal(buildIn(w.at(oldAside(2))), "4");
      assert.equal(buildIn(w.at(oldAside(3))), "5");
      // A later mend whose Trash works puts each in the Trash, under the app's own name.
      w.trashWorks = true;
      assert.equal(w.mend(), "");
      assert.deepEqual(inDir(w), [APP_FILE]);
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
      assert.equal(buildIn(join(w.home, ".Trash", "BRIMM Video Studio 2.app")), "5");
    });
    withWorld((w) => {
      // A hidden name whose rename says it is taken (ENOTEMPTY, EEXIST or ENOTDIR) is passed over for the next.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      w.trashWorks = false;
      w.fail.set(keyOf("rename", OLD_NAME, oldAside(2)), "ENOTEMPTY");
      w.fail.set(keyOf("rename", OLD_NAME, oldAside(3)), "EEXIST");
      w.fail.set(keyOf("rename", OLD_NAME, oldAside(4)), "ENOTDIR");
      assert.equal(w.mend(), "kept");
      assert.deepEqual(renames(w), [2, 3, 4, 5].map((n) => [OLD_NAME, oldAside(n)]));
      assert.deepEqual(inDir(w), [oldAside(5), APP_FILE].sort());
      assert.equal(buildIn(w.at(oldAside(5))), "4");
    });
    withWorld((w) => {
      // Something already at a hidden name, an empty folder included, is passed over and never replaced.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      mkdirSync(w.at(oldAside(2)));
      w.trashWorks = false;
      assert.equal(w.mend(), "kept");
      assert.deepEqual(readdirSync(w.at(oldAside(2))), []);
      assert.equal(buildIn(w.at(oldAside(3))), "4");
    });
    withWorld((w) => {
      // The rename aside refused too: "failed", and the old copy as it was.
      w.made(w.at(OLD_NAME), 4);
      w.made(w.at(APP_FILE), 5);
      w.trashWorks = false;
      w.fail.set(keyOf("rename", OLD_NAME, oldAside(2)), "EPERM");
      assert.equal(w.mend(), "failed");
      assert.deepEqual(renames(w), [[OLD_NAME, oldAside(2)]]);
      assert.deepEqual(inDir(w), [OLD_NAME, APP_FILE].sort());
      assert.equal(buildIn(w.at(OLD_NAME)), "4");
      // Every hidden name from 2 to 99 taken: "failed" too, after the last.
      w.fail.clear();
      for (let n = 2; n <= 99; n++) w.fail.set(keyOf("rename", OLD_NAME, oldAside(n)), "EEXIST");
      w.calls.length = 0;
      assert.equal(w.mend(), "failed");
      const tried = renames(w);
      assert.equal(tried.length, 98);
      assert.deepEqual([tried[0], tried.at(-1)], [[OLD_NAME, oldAside(2)], [OLD_NAME, oldAside(99)]]);
      assert.deepEqual(inDir(w), [OLD_NAME, APP_FILE].sort());
      assert.equal(buildIn(w.at(OLD_NAME)), "4");
    });
    withWorld((w) => {
      // Each copy set aside goes to the Trash, and one the Trash refuses stays, hidden, for the next run. Nothing else in the
      // folder is touched, a hidden name out of the range from 2 to 99 included.
      w.made(w.at(APP_FILE), 5);
      w.made(w.at(oldAside(2)), 3);
      w.made(w.at(oldAside(3)), 4);
      w.made(w.at(oldAside(99)), 2);
      for (const name of [`${OLD_NAME} 1`, `${OLD_NAME} 100`, "Other.app"]) w.made(w.at(name), 1);
      const asked = [];
      const trash = (path, options) => {
        asked.push(basename(path));
        return basename(path) === oldAside(2) ? { trashed: false, code: "ETRASH" } : w.trash(path, options);
      };
      assert.equal(w.mend({ trash }), "");
      assert.deepEqual(asked, [oldAside(2), oldAside(3), oldAside(99)]);
      assert.deepEqual(inDir(w), [APP_FILE, oldAside(2), `${OLD_NAME} 1`, `${OLD_NAME} 100`, "Other.app"].sort());
      assert.equal(buildIn(w.at(oldAside(2))), "3");
      assert.deepEqual(inTrash(w), [APP_FILE, "BRIMM Video Studio 2.app"].sort());
      assert.equal(buildIn(join(w.home, ".Trash", APP_FILE)), "4");
      assert.equal(buildIn(join(w.home, ".Trash", "BRIMM Video Studio 2.app")), "2");
    });
  });

  it("a link at a hidden name is left where it is, and nothing is moved or Trashed through it", () => {
    // Each link leads out of the Applications folder, to Downloads, which holds a copy of Studio, or to that copy itself. A copy
    // anywhere but the two Applications folders is never moved or named, and a link is never followed.
    const away = (w) => join(w.root, "Downloads");
    const asItWas = (w, why) => {
      assert.deepEqual(readdirSync(away(w)), [APP_FILE], `${why}: Downloads as it was`);
      assert.equal(buildIn(join(away(w), APP_FILE)), "7", `${why}: the copy in Downloads as it was`);
      assert.deepEqual(inTrash(w), [], `${why}: nothing in the Trash`);
      assert.deepEqual(w.ran, [], `${why}: the Trash was never asked`);
    };
    const isLink = (path) => lstatSync(path).isSymbolicLink();
    const cases = [
      {
        // The Trash's staging folder a link to Downloads: never looked into, so the copy there is never set aside into Applications.
        name: "TRASH_STAGE",
        set: (w) => {
          symlinkSync(away(w), w.at(TRASH_STAGE));
          w.made(w.at(APP_FILE), 5);
        },
        held: [TRASH_STAGE, APP_FILE]
      },
      {
        // OLD_NAME a link with nothing at the app's name: never renamed to the app's name.
        name: "OLD_NAME alone",
        set: (w) => symlinkSync(join(away(w), APP_FILE), w.at(OLD_NAME)),
        held: [OLD_NAME]
      },
      {
        // OLD_NAME a link beside a copy at the app's name: never Trashed, nor set aside.
        name: "OLD_NAME beside a copy",
        set: (w) => {
          symlinkSync(join(away(w), APP_FILE), w.at(OLD_NAME));
          w.made(w.at(APP_FILE), 5);
        },
        held: [OLD_NAME, APP_FILE]
      },
      {
        // A hidden name a copy set aside would have: never Trashed.
        name: "oldAside(2)",
        set: (w) => {
          symlinkSync(join(away(w), APP_FILE), w.at(oldAside(2)));
          w.made(w.at(APP_FILE), 5);
        },
        held: [oldAside(2), APP_FILE]
      }
    ];
    for (const c of cases) {
      withWorld((w) => {
        w.made(join(away(w), APP_FILE), 7);
        c.set(w);
        assert.equal(w.mend(), "", c.name);
        assert.deepEqual(renames(w), [], `${c.name}: nothing renamed`);
        assert.deepEqual(inDir(w), [...c.held].sort(), c.name);
        assert.ok(isLink(w.at(c.held[0])), `${c.name}: the link is where it was`);
        asItWas(w, c.name);
      });
    }
    withWorld((w) => {
      // All of them at once, with the module's own file calls, beside a copy set aside under a plain hidden name: the links stay as
      // they are, and so does that copy, since the Trash's staging name is taken by a link and the Trash is never reached.
      w.made(join(away(w), APP_FILE), 7);
      symlinkSync(away(w), w.at(TRASH_STAGE));
      symlinkSync(join(away(w), APP_FILE), w.at(OLD_NAME));
      symlinkSync(join(away(w), APP_FILE), w.at(oldAside(2)));
      w.made(w.at(oldAside(3)), 3);
      w.made(w.at(APP_FILE), 5);
      assert.equal(mendSwap({ dir: w.dir, home: w.home, trash: w.trash }), "");
      assert.deepEqual(inDir(w), [TRASH_STAGE, OLD_NAME, oldAside(2), oldAside(3), APP_FILE].sort());
      for (const name of [TRASH_STAGE, OLD_NAME, oldAside(2)]) assert.ok(isLink(w.at(name)), name);
      assert.equal(buildIn(w.at(oldAside(3))), "3");
      asItWas(w, "all at once");
    });
  });
});

// A folder pinned (reel-kit-state.js pinned; the RK21 branch review's A1): what Studio writes, deletes or reads and trusts in a Reel Kit
// project goes through the folder itself, never through a path that sandboxed code could have pointed somewhere else. Every test works
// in a temp folder: "her folder" here is a made-up one beside the made-up project.
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UNPINNED, pinHooks, pinned, readState, readStateHere, stateFile } from "../reel-kit-state.js";
import { writeState, writeStateHere } from "../reel-kit-project.js";

const idOf = (path) => {
  const at = lstatSync(path);
  return `${at.dev}:${at.ino}`;
};
/** The names in a folder that are a studio.json or one of its writing files. */
const studioFiles = (dir) => readdirSync(dir).filter((name) => /^\.?studio\.json/.test(name)).sort();

function world() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pin-")));
  const project = join(top, "project");
  const hers = join(top, "her folder");
  mkdirSync(join(project, "work"), { recursive: true });
  mkdirSync(join(hers, "work"), { recursive: true });
  writeFileSync(join(project, "studio.json"), `${JSON.stringify({ slug: "p", step: "cut" })}\n`);
  writeFileSync(join(hers, "notes.txt"), "hers\n");
  /** The project's path made a link to her folder, the project itself moved beside it; and back. */
  const away = join(top, "project away");
  const swap = () => {
    renameSync(project, away);
    symlinkSync(hers, project);
  };
  const back = () => {
    rmSync(project);
    renameSync(away, project);
  };
  return { top, project, hers, away, swap, back };
}

describe("a folder pinned", () => {
  const started = process.cwd();
  afterEach(() => {
    pinHooks.afterCheck = null;
    pinHooks.afterRun = null;
    pinHooks.beforeStep = null;
    assert.equal(process.cwd(), started, "every pin puts the process back where it was");
  });

  it("runs what it is given inside the folder itself, and puts the process back where it was", () => {
    const w = world();
    const seen = pinned(w.project, () => ({ here: realpathSync("."), names: readdirSync(".").sort() }));
    assert.deepEqual(seen, { here: w.project, names: ["studio.json", "work"] });
    assert.equal(process.cwd(), started);
    // Also when what it runs throws.
    assert.throws(() => pinned(w.project, () => { throw new Error("inside"); }), /inside/);
    assert.equal(process.cwd(), started);
    // A path reached through a link above the folder is the folder all the same (as /var is /private/var on a Mac): only the
    // folder's own name must not be a link.
    symlinkSync(w.top, `${w.top} link`);
    assert.equal(pinned(join(`${w.top} link`, "project"), () => realpathSync(".")), w.project);
    rmSync(`${w.top} link`);
  });

  it("refuses a link at the folder's path, a file there, and a folder that is not the one recorded; and says a folder that is not there is not there", () => {
    const w = world();
    const ran = [];
    const link = join(w.top, "a link");
    symlinkSync(w.hers, link);
    assert.throws(() => pinned(link, () => ran.push("link")), { code: UNPINNED });
    assert.throws(() => pinned(join(w.project, "studio.json"), () => ran.push("file")), { code: UNPINNED });
    assert.throws(() => pinned(w.project, () => ran.push("other"), { root: idOf(w.hers) }), { code: UNPINNED });
    assert.throws(() => pinned(w.project, () => ran.push("none"), { root: null }), { code: UNPINNED });
    assert.throws(() => pinned(join(w.top, "none such"), () => ran.push("missing")), { code: "ENOENT" });
    assert.deepEqual(ran, []);
    assert.equal(pinned(w.project, () => "ran", { root: idOf(w.project) }), "ran");
  });

  it("steps into a folder inside only while each step is a folder of the project's own, never a link", () => {
    const w = world();
    mkdirSync(join(w.project, "a", "b"), { recursive: true });
    assert.equal(pinned(w.project, () => realpathSync("."), { into: ["a", "b"] }), join(w.project, "a", "b"));
    // A step that is not there is said to be not there; a link, a file, or a name that is no single name is refused.
    assert.throws(() => pinned(w.project, () => 1, { into: ["a", "none"] }), { code: "ENOENT" });
    rmSync(join(w.project, "work"), { recursive: true });
    symlinkSync(join(w.hers, "work"), join(w.project, "work"));
    assert.throws(() => pinned(w.project, () => 1, { into: ["work"] }), { code: UNPINNED });
    assert.throws(() => pinned(w.project, () => 1, { into: ["studio.json"] }), { code: UNPINNED });
    for (const name of ["..", ".", "", "a/b", "a\0"]) assert.throws(() => pinned(w.project, () => 1, { into: [name] }), { code: UNPINNED }, JSON.stringify(name));
  });

  it("goes into a folder inside only when it is the folder that was looked at: one swapped for a link at that very moment is refused", () => {
    const w = world();
    writeFileSync(join(w.hers, "work", "worker-status.json"), "hers\n");
    writeFileSync(join(w.project, "work", "worker-status.json"), "the project's\n");
    const ran = [];
    // Between the look at `work` (a folder of the project's own) and the going into it, it is moved away and a link to hers put there.
    pinHooks.beforeStep = (name) => {
      if (name !== "work") return;
      renameSync(join(w.project, "work"), join(w.project, "work away"));
      symlinkSync(join(w.hers, "work"), join(w.project, "work"));
    };
    assert.throws(() => pinned(w.project, () => ran.push(readFileSync("worker-status.json", "utf8")), { into: ["work"] }), { code: UNPINNED });
    assert.deepEqual(ran, [], "nothing ran in the folder the link leads to");
    pinHooks.beforeStep = null;
    // Put back, it is gone into as before.
    rmSync(join(w.project, "work"));
    renameSync(join(w.project, "work away"), join(w.project, "work"));
    assert.equal(pinned(w.project, () => readFileSync("worker-status.json", "utf8"), { into: ["work"] }), "the project's\n");
  });

  it("is never taken inside another pin: what runs in one uses the names of the folder it is in", () => {
    const w = world();
    assert.throws(() => pinned(w.project, () => pinned(w.hers, () => 1)), /inside another/);
    assert.throws(() => pinned(w.project, () => readState(w.project)), /inside another/);
    assert.equal(pinned(w.project, () => readStateHere().slug), "p");
  });

  it("reads and writes studio.json in the folder itself", () => {
    const w = world();
    assert.deepEqual(readState(w.project), { slug: "p", step: "cut" });
    writeState(w.project, { slug: "p", step: "storyboard" });
    assert.deepEqual(JSON.parse(readFileSync(stateFile(w.project), "utf8")), { slug: "p", step: "storyboard" });
    assert.deepEqual(studioFiles(w.project), ["studio.json"]);
    pinned(w.project, () => writeStateHere({ ...readStateHere(), step: "build" }));
    assert.equal(readState(w.project).step, "build");
    assert.equal(readState(join(w.top, "none such")), null);
  });

  it("writes studio.json whatever is planted under the names its writing files once had", () => {
    const w = world();
    // The names a write of this very process would have used, were they made from its pid and the time: folders, for seconds to come.
    const now = Date.now();
    for (let ms = now - 5; ms < now + 3000; ms++) mkdirSync(join(w.project, `.studio.json.${process.pid}.${ms}`));
    writeState(w.project, { slug: "p", step: "storyboard" });
    assert.deepEqual(JSON.parse(readFileSync(stateFile(w.project), "utf8")), { slug: "p", step: "storyboard" });
    // And it leaves no writing file of its own behind.
    assert.deepEqual(readdirSync(w.project).filter((name) => /^\.studio\.json\./.test(name) && !/^\.studio\.json\.\d+\.\d+$/.test(name)), []);
  });

  it("never reads or writes studio.json through a link at the project's path", () => {
    const w = world();
    writeFileSync(join(w.hers, "studio.json"), `${JSON.stringify({ slug: "hers", approved: { at: "x" } })}\n`);
    const before = readFileSync(join(w.hers, "studio.json"), "utf8");
    w.swap();
    assert.equal(readState(w.project), null, "her folder's studio.json is not read as the project's");
    assert.throws(() => writeState(w.project, { slug: "p", step: "storyboard" }), { code: UNPINNED });
    assert.equal(readFileSync(join(w.hers, "studio.json"), "utf8"), before);
    assert.deepEqual(studioFiles(w.hers), ["studio.json"]);
    w.back();
    assert.deepEqual(readState(w.project), { slug: "p", step: "cut" });
  });

  it("writes into the project itself when its path is swapped for a link between the check and the write", () => {
    const w = world();
    let swaps = 0;
    // The worst moment: the folder has just been checked. The path then leads to her folder until what ran is done.
    pinHooks.afterCheck = (dir) => {
      if (dir !== w.project) return;
      swaps++;
      w.swap();
    };
    pinHooks.afterRun = (dir) => {
      if (dir === w.project) w.back();
    };
    writeState(w.project, { slug: "p", step: "storyboard" });
    assert.equal(swaps, 1);
    assert.deepEqual(studioFiles(w.hers), [], "her folder holds no studio.json and no writing file of one");
    assert.deepEqual(readdirSync(w.hers).sort(), ["notes.txt", "work"]);
    assert.deepEqual(JSON.parse(readFileSync(stateFile(w.project), "utf8")), { slug: "p", step: "storyboard" });
    // And reads the project's own, not hers.
    writeFileSync(join(w.hers, "studio.json"), `${JSON.stringify({ slug: "hers" })}\n`);
    assert.deepEqual(readState(w.project), { slug: "p", step: "storyboard" });
    assert.equal(swaps, 2);
    assert.ok(existsSync(join(w.project, "work")), "the project is back at its path");
  });
});

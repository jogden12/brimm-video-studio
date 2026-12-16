// HyperFrames' brand kit "The BRIMM" and the design file Studio takes the style from (spec 2026-12-15-style-from-design-file-design,
// "Noticing a stale HyperFrames brand kit"). The kit lives on HeyGen's server, and the app keeps caches of it on each Mac, which Studio
// only reads: kitState compares them with the design file's bytes; kitLine says when the kit is out of step, once for each design file
// and again after seven days; designLine says, as seldom, that the design file cannot be used. `behind`, which the skill runs first in
// every chat, says both, on every Mac. The caches are fixture trees (fixtures/kit/), each a home as a Mac's would be: in step, behind,
// the context stale while the media cache is current, and none. A test that writes works in a home of its own in the temp folder, and
// no test reads a real home or the real HyperFrames folder.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import realFs, { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { designLine, kitLine, kitNow, kitState } from "../kit-check.js";
import { currentDesign, designFolder } from "../design-store.js";
import { editMain } from "../edit.js";
import { PIN } from "../hyperframes.js";
import { accessLine, writeAccess } from "../access.js";
import { dropWords } from "../guide.js";
import { designFileOf, dropFolderOf, readSettings, writeSettings } from "../settings.js";
import { DESIGN_FIXTURE, putDesign } from "./designs.js";
import { setup } from "./episodes.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/kit/", import.meta.url));
/** The one kit in the fixture trees, by the id its folders are named by. */
const KIT = "0b7a3c52-6f1e-4d9a-b8c4-2e5f71a9d630";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
/** The design file in Dropbox: DESIGN-2026.md as of 15 Dec 2026, 09:49. */
const current = readFileSync(DESIGN_FIXTURE);
const CURRENT = sha256(current);
/** The fixture with the one line that is `from`, whole, made `to`. */
function edited(from, to) {
  const lines = current.toString("utf8").split("\n");
  assert.equal(lines.filter((line) => line === from).length, 1, `the fixture has one line ${from}`);
  return Buffer.from(lines.map((line) => (line === from ? to : line)).join("\n"));
}
/** An older DESIGN-2026.md, as the kit in the fixture trees holds it: the same file with another accent. */
const older = edited('  accent: "#B9A6D8"', '  accent: "#C7B8E0"');
/** A newer design file than the fixture, which passes Studio's check: another accent again. */
const deeper = edited('  accent: "#B9A6D8"', '  accent: "#A08CC8"');
/** A design file that fails Studio's check: it has no accent. */
const noAccent = Buffer.from(current.toString("utf8").split("\n").filter((line) => line !== '  accent: "#B9A6D8"').join("\n"));

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
/** When the made-up Macs below first look: a Monday morning. */
const MONDAY = Date.parse("2026-12-14T09:00:00-05:00");

/** The line, word for word, for a kit whose copy of the design file `name` is older than Dropbox's. */
const kitWords = (name) => `HyperFrames' brand kit "The BRIMM" has an older ${name} than Dropbox's. In HyperFrames, open the brand kit, remove the old ${name}, then add the one from Dropbox.`;
const KIT_LINE = kitWords("DESIGN-2026.md");

/** HyperFrames' own folder in `home`, which Studio only reads. */
const hyperFrames = (home) => join(home, "Library", "Application Support", "HyperFrames");
/** The folder of a kit's documents, as the app last gave them to its agent: one folder for each revision. */
const contextOf = (home, kit = KIT) => join(hyperFrames(home), "brand-kit-context", "doc-rules-v1", kit);
/** The app's media cache of a kit: every file the kit has held, the old ones too. */
const mediaOf = (home, kit = KIT) => join(hyperFrames(home), "brand-kits", kit);
const KIT_TOLD = (home) => join(designFolder(home), "kit-told.json");
const DESIGN_TOLD = (home) => join(designFolder(home), "design-told.json");

/** Every file and folder under `dir`, each with its size (a folder's as "dir") and its mtime, sorted: a listing that shows any change. */
function listing(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  const walk = (at) => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      const s = lstatSync(path);
      out.push(`${relative(dir, path)} ${s.isDirectory() ? "dir" : s.size} ${s.mtimeMs}`);
      if (s.isDirectory()) walk(path);
    }
  };
  out.push(`. dir ${lstatSync(dir).mtimeMs}`);
  walk(dir);
  return out.sort();
}

/** Put `bytes` at `path`, making its folders. */
function put(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

/** A home of its own in the temp folder whose HyperFrames caches are as `kits` gives them: for each kit id, `revisions`, the files of
    each revision folder of its context by their names, and `media`, its media cache's files by their paths in it. */
function cachesHome(kits) {
  const home = mkdtempSync(join(tmpdir(), "brimm-kit-state-"));
  for (const [kit, { revisions = {}, media = {} }] of Object.entries(kits)) {
    for (const [revision, files] of Object.entries(revisions)) for (const [name, bytes] of Object.entries(files)) put(join(contextOf(home, kit), revision, name), bytes);
    for (const [path, bytes] of Object.entries(media)) put(join(mediaOf(home, kit), path), bytes);
  }
  return home;
}
/** kitState of a home of its own whose caches are `kits`, against the design file `name` with the current bytes. */
function stateOf(kits, { name = "DESIGN-2026.md", sha = CURRENT } = {}) {
  const home = cachesHome(kits);
  try {
    return kitState({ home, name, sha256: sha });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** node:fs with each call written down, `{ name, path }` (`path` when its first argument is text), and refused when `refuse` gives an
    error for it. */
function recorded(refuse = () => null) {
  const calls = [];
  const fs = new Proxy(realFs, {
    get(target, key) {
      const value = target[key];
      if (typeof value !== "function") return value;
      return (...args) => {
        const path = typeof args[0] === "string" ? args[0] : null;
        calls.push({ name: key, path });
        const error = refuse(key, path);
        if (error) throw error;
        return value.apply(target, args);
      };
    }
  });
  return { fs, calls };
}
const WRITES = ["writeFileSync", "renameSync", "mkdirSync", "rmSync", "copyFileSync", "appendFileSync", "unlinkSync", "symlinkSync", "cpSync", "utimesSync", "chmodSync", "rmdirSync", "writeSync", "truncateSync"];
/** Whether a call changes a file or a folder. */
const writes = (call) => WRITES.includes(call.name);

/** A Mac of its own in the temp folder: its home holds a copy of the fixture tree `tree`, and its Dropbox the design file `design`
    (none when it is null) where the settings find it, beside BRIMM Video. The clock starts on MONDAY and moves when a test moves it. */
function mac(tree, { design = current } = {}) {
  const base = mkdtempSync(join(tmpdir(), "brimm-kit-check-"));
  const home = join(base, "home");
  const root = join(base, "Dropbox", "The BRIMM DB", "BRIMM Video");
  cpSync(join(FIXTURES, tree), home, { recursive: true });
  mkdirSync(root, { recursive: true });
  if (design !== null) putDesign(root, design);
  const settings = { machine: "Sallie's laptop", root };
  let clock = MONDAY;
  const m = {
    base, home, root, settings,
    now: () => clock,
    /** Move the clock to `ms`. */
    at: (ms) => {
      clock = ms;
    },
    /** What kitLine and designLine are given: this Mac's settings, home and clock, and `more`. */
    ctx: (more = {}) => ({ settings, home, now: m.now, ...more }),
    kit: (more) => kitLine(m.ctx(more)),
    design: (more) => designLine(m.ctx(more)),
    /** Put `bytes` as the design file, or take it away when they are null. */
    put: (bytes) => (bytes === null ? rmSync(designFileOf(settings), { force: true }) : putDesign(root, bytes)),
    done: () => rmSync(base, { recursive: true, force: true })
  };
  return m;
}
/** Run `test` on a Mac of its own (mac), which is taken away after. */
function onMac(tree, test, options) {
  const m = mac(tree, options);
  try {
    return test(m);
  } finally {
    m.done();
  }
}

describe("the fixture trees: a home each, with HyperFrames' caches as a Mac's app leaves them", () => {
  it("hold what each says: the context's revisions, and the media cache's old and current files", () => {
    const at = (tree) => join(FIXTURES, tree);
    const bytes = (path) => readFileSync(path);
    assert.ok(bytes(join(contextOf(at("in-step")), "38", "DESIGN-2026.md")).equals(current));
    assert.ok(bytes(join(contextOf(at("in-step")), "37", "DESIGN-2026.md")).equals(older));
    assert.ok(bytes(join(contextOf(at("behind")), "37", "DESIGN-2026.md")).equals(older));
    assert.ok(bytes(join(contextOf(at("context-stale-media-current")), "37", "DESIGN-2026.md")).equals(older));
    assert.deepEqual(readdirSync(mediaOf(at("behind"))).sort(), ["3c9e1d70.md", "5e0d4c21.svg"]);
    assert.ok(bytes(join(mediaOf(at("behind")), "3c9e1d70.md")).equals(older));
    for (const tree of ["in-step", "context-stale-media-current"]) {
      assert.deepEqual(readdirSync(mediaOf(at(tree))).sort(), ["3c9e1d70.md", "5e0d4c21.svg", "8f2b6a14.md"], tree);
      assert.ok(bytes(join(mediaOf(at(tree)), "8f2b6a14.md")).equals(current), tree);
    }
    assert.ok(!existsSync(hyperFrames(at("none"))));
  });
});

describe("kitState: HyperFrames' caches on this Mac, against the design file's bytes", () => {
  it("gives each fixture tree's state, and changes nothing in it", () => {
    for (const [tree, state] of [["in-step", "in-step"], ["behind", "behind"], ["context-stale-media-current", "in-step"], ["none", "unknown"]]) {
      const home = join(FIXTURES, tree);
      const before = listing(home);
      assert.equal(kitState({ home, name: "DESIGN-2026.md", sha256: CURRENT }), state, tree);
      assert.deepEqual(listing(home), before, tree);
    }
  });
  it("only reads: no call it makes writes anything", () => {
    for (const tree of ["in-step", "behind", "context-stale-media-current", "none"]) {
      const { fs, calls } = recorded();
      kitState({ home: join(FIXTURES, tree), name: "DESIGN-2026.md", sha256: CURRENT, fs });
      assert.deepEqual(calls.filter(writes), [], tree);
      assert.ok(calls.length > 0, `${tree}: it looked, through the fs it was given`);
    }
  });
  it("reads the newest revision by its number, not by its letters: 10 is newer than 9", () => {
    assert.equal(stateOf({ [KIT]: { revisions: { 9: { "DESIGN-2026.md": current }, 10: { "DESIGN-2026.md": older } } } }), "behind");
    assert.equal(stateOf({ [KIT]: { revisions: { 9: { "DESIGN-2026.md": older }, 10: { "DESIGN-2026.md": current } } } }), "in-step");
  });
  it("reads only the newest revision: an older one that holds the current file does not make it in step", () => {
    assert.equal(stateOf({ [KIT]: { revisions: { 36: { "DESIGN-2026.md": current }, 37: { "DESIGN-2026.md": older } } } }), "behind");
  });
  it("is unknown when no kit's newest revision holds a file of the design file's name, whatever an older one or the media cache holds", () => {
    assert.equal(stateOf({ [KIT]: { revisions: { 37: { "DESIGN-2026.md": older }, 38: { "VOICE.md": older } } } }), "unknown");
    assert.equal(stateOf({ [KIT]: { media: { "8f2b6a14.md": current, "3c9e1d70.md": older } } }), "unknown");
    assert.equal(stateOf({ [KIT]: { revisions: { 37: { "DESIGN-2026.md": older } } } }, { name: "DESIGN-2027.md" }), "unknown");
    assert.equal(stateOf({}), "unknown");
    // A HyperFrames folder with no caches of a kit, and one with an empty context.
    const home = mkdtempSync(join(tmpdir(), "brimm-kit-state-"));
    try {
      mkdirSync(hyperFrames(home), { recursive: true });
      assert.equal(kitState({ home, name: "DESIGN-2026.md", sha256: CURRENT }), "unknown");
      mkdirSync(join(hyperFrames(home), "brand-kit-context", "doc-rules-v1", KIT), { recursive: true });
      assert.equal(kitState({ home, name: "DESIGN-2026.md", sha256: CURRENT }), "unknown");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it("reads the file the settings name: DESIGN-2027.md, when they name it", () => {
    const kits = { [KIT]: { revisions: { 37: { "DESIGN-2026.md": current, "DESIGN-2027.md": older } } } };
    assert.equal(stateOf(kits, { name: "DESIGN-2027.md" }), "behind");
    assert.equal(stateOf(kits, { name: "DESIGN-2026.md" }), "in-step");
  });
  it("is behind when any kit is, and each kit is in step only by its own media cache", () => {
    const OTHER = "9d4e2b17-3a6c-4f58-a1e0-c7b2d6f83e95";
    // Each kit's context is found by scanning, whatever its id: the kit is not looked up by its name.
    assert.equal(stateOf({ [KIT]: { revisions: { 38: { "DESIGN-2026.md": current } } }, [OTHER]: { revisions: { 4: { "DESIGN-2026.md": older } } } }), "behind");
    assert.equal(stateOf({ [KIT]: { revisions: { 38: { "DESIGN-2026.md": current } } }, [OTHER]: { revisions: { 4: { "DESIGN-2026.md": current } } } }), "in-step");
    // The other kit's media cache holds the current file, and this kit's does not.
    assert.equal(stateOf({ [KIT]: { revisions: { 37: { "DESIGN-2026.md": older } }, media: { "3c9e1d70.md": older } }, [OTHER]: { media: { "8f2b6a14.md": current } } }), "behind");
  });
  it("counts only the .md files of the kit's media cache, in its folders too, by their bytes and not their names", () => {
    const stale = (media) => stateOf({ [KIT]: { revisions: { 37: { "DESIGN-2026.md": older } }, media } });
    assert.equal(stale({ "8f2b6a14.md": current }), "in-step");
    assert.equal(stale({ "8f2b6a14.MD": current }), "in-step");
    assert.equal(stale({ [join("documents", "8f2b6a14.md")]: current }), "in-step");
    assert.equal(stale({ "8f2b6a14.txt": current, "8f2b6a14": current }), "behind");
    assert.equal(stale({ "DESIGN-2026.md": older }), "behind");
    assert.equal(stale({}), "behind");
  });
});

describe("kitLine: says when the kit is out of step, once for each design file, and again after seven days", () => {
  it("says the line on a Mac whose kit is behind, not on the next run, and again seven days after it was said", () => onMac("behind", (m) => {
    assert.equal(m.kit(), KIT_LINE);
    assert.equal(m.kit(), "");
    m.at(MONDAY + DAY);
    assert.equal(m.kit(), "");
    m.at(MONDAY + WEEK - 1);
    assert.equal(m.kit(), "");
    m.at(MONDAY + WEEK);
    assert.equal(m.kit(), KIT_LINE);
    m.at(MONDAY + WEEK + DAY);
    assert.equal(m.kit(), "");
    m.at(MONDAY + 2 * WEEK);
    assert.equal(m.kit(), KIT_LINE);
  }));
  it("records what it told and when, { sha256, at }, in kit-told.json beside this Mac's last good copy", () => onMac("behind", (m) => {
    assert.ok(!existsSync(KIT_TOLD(m.home)));
    m.kit();
    const told = JSON.parse(readFileSync(KIT_TOLD(m.home), "utf8"));
    assert.deepEqual(told, { sha256: CURRENT, at: new Date(MONDAY).toISOString() });
    assert.equal(KIT_TOLD(m.home), join(m.home, "Library", "Application Support", "BRIMM Video", "design", "kit-told.json"));
    m.at(MONDAY + DAY);
    m.kit();
    assert.deepEqual(JSON.parse(readFileSync(KIT_TOLD(m.home), "utf8")), told, "a run that says nothing records nothing");
  }));
  it("tells a new design file at once, however lately it told the last", () => onMac("behind", (m) => {
    assert.equal(m.kit(), KIT_LINE);
    m.at(MONDAY + DAY);
    m.put(deeper);
    assert.equal(m.kit(), KIT_LINE);
    assert.deepEqual(JSON.parse(readFileSync(KIT_TOLD(m.home), "utf8")), { sha256: sha256(deeper), at: new Date(MONDAY + DAY).toISOString() });
    assert.equal(m.kit(), "");
  }));
  it("says nothing, and records nothing, when the kit is in step or its state is unknown", () => {
    for (const tree of ["in-step", "context-stale-media-current", "none"]) {
      onMac(tree, (m) => {
        assert.equal(m.kit(), "", tree);
        assert.ok(!existsSync(KIT_TOLD(m.home)), tree);
      });
    }
  });
  it("names the file the settings name", () => onMac("behind", (m) => {
    const file = join(m.base, "Dropbox", "The BRIMM DB", "BRIMM Marketing Assets", "2027 BRIMM design", "DESIGN-2027.md");
    put(file, current);
    // This kit holds a DESIGN-2026.md, and no DESIGN-2027.md at all: nothing is known of it.
    assert.equal(m.kit({ settings: { ...m.settings, designFile: file } }), "");
    put(join(contextOf(m.home), "37", "DESIGN-2027.md"), older);
    assert.equal(m.kit({ settings: { ...m.settings, designFile: file } }), kitWords("DESIGN-2027.md"));
  }));
  it("says nothing when the design file cannot be reached or fails Studio's check: the kit is not compared with a copy that stands in", () => {
    for (const [what, bytes] of [["cannot be reached", null], ["fails the check", noAccent]]) {
      onMac("behind", (m) => {
        // This Mac keeps a last good copy, the current file, which the kit is behind.
        assert.equal(currentDesign({ settings: m.settings, home: m.home }).source, "file", what);
        m.put(bytes);
        assert.equal(currentDesign({ settings: m.settings, home: m.home }).source, "last-good", what);
        assert.equal(m.kit(), "", what);
        assert.ok(!existsSync(KIT_TOLD(m.home)), what);
      });
    }
  });
  it("changes nothing under HyperFrames' folder: it writes only its record, beside this Mac's last good copy", () => onMac("behind", (m) => {
    const before = listing(hyperFrames(m.home));
    const { fs, calls } = recorded();
    assert.equal(m.kit({ fs }), KIT_LINE);
    assert.deepEqual(listing(hyperFrames(m.home)), before);
    const written = calls.filter(writes).map((call) => call.path);
    assert.ok(written.length > 0);
    for (const path of written) assert.ok(path.startsWith(`${designFolder(m.home)}/`) || path === designFolder(m.home), path);
    assert.ok(!written.some((path) => path.startsWith(hyperFrames(m.home))));
  }));
  it("still says the line when its record cannot be written, and throws nothing", () => onMac("behind", (m) => {
    const refused = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    const { fs } = recorded((name, path) => (writes({ name }) && path && basename(path).includes("kit-told") ? refused : null));
    assert.equal(m.kit({ fs }), KIT_LINE);
    // Nothing says it was told, so it is said again: the line is worth more than the quiet.
    assert.equal(m.kit({ fs }), KIT_LINE);
    assert.ok(!existsSync(KIT_TOLD(m.home)));
    assert.deepEqual(readdirSync(designFolder(m.home)).filter((name) => name.endsWith(".tmp")), [], "no temp file is left");
  }));
  it("takes its temp file away when the record is written but cannot be put in place", () => onMac("behind", (m) => {
    const refused = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    const { fs, calls } = recorded((name, path) => (name === "renameSync" && path && basename(path).includes("kit-told") ? refused : null));
    assert.equal(m.kit({ fs }), KIT_LINE);
    assert.ok(calls.some((call) => call.name === "writeFileSync" && call.path.endsWith(".tmp")), "the record was written to a temp file first");
    assert.ok(!existsSync(KIT_TOLD(m.home)));
    assert.deepEqual(readdirSync(designFolder(m.home)).filter((name) => name.endsWith(".tmp")), [], "no temp file is left");
  }));
  it("throws nothing, whatever it is given: a Mac with no settings for the design file says nothing", () => onMac("behind", (m) => {
    assert.equal(kitLine({ settings: {}, home: m.home, now: () => MONDAY }), "");
    assert.equal(kitLine({ settings: null, home: m.home, now: () => MONDAY }), "");
    assert.equal(kitLine({}), "");
    assert.ok(!existsSync(KIT_TOLD(m.home)));
  }));
});

describe("designLine: says, as seldom, that the design file cannot be used and what stands in for it", () => {
  const unreached = "DESIGN-2026.md cannot be reached, so Studio uses this Mac's last good copy of it.";
  const failing = "DESIGN-2026.md fails Studio's check (colors has no accent), so Studio uses this Mac's last good copy of it.";
  it("says nothing, and records nothing, when the design file passes", () => onMac("none", (m) => {
    assert.equal(m.design(), "");
    assert.equal(m.design(), "");
    assert.ok(!existsSync(DESIGN_TOLD(m.home)));
  }));
  it("says currentDesign's line, not on the next run, and again seven days after it was said", () => onMac("none", (m) => {
    m.put(deeper);
    assert.equal(m.design(), "");
    m.put(null);
    assert.equal(m.design(), unreached);
    assert.equal(m.design(), "");
    m.at(MONDAY + WEEK - 1);
    assert.equal(m.design(), "");
    m.at(MONDAY + WEEK);
    assert.equal(m.design(), unreached);
    m.at(MONDAY + WEEK + DAY);
    assert.equal(m.design(), "");
  }));
  it("records { sha256, reason, name, at } in design-told.json: the last good copy's sha256, why, and the file the settings name", () => onMac("none", (m) => {
    m.put(deeper);
    m.design();
    m.put(null);
    m.design();
    assert.deepEqual(JSON.parse(readFileSync(DESIGN_TOLD(m.home), "utf8")), { sha256: sha256(deeper), reason: "unread", name: "DESIGN-2026.md", at: new Date(MONDAY).toISOString() });
  }));
  it("tells a new reason at once, and a new last good copy", () => onMac("none", (m) => {
    m.put(deeper);
    m.design();
    m.put(null);
    assert.equal(m.design(), unreached);
    m.at(MONDAY + DAY);
    m.put(noAccent);
    assert.equal(m.design(), failing);
    assert.equal(m.design(), "");
    // The file passes again, as another file: it is this Mac's last good copy now, and a fault is told at once.
    m.put(current);
    assert.equal(m.design(), "");
    m.put(null);
    assert.equal(m.design(), unreached);
    assert.equal(JSON.parse(readFileSync(DESIGN_TOLD(m.home), "utf8")).sha256, CURRENT);
  }));
  it("tells it at once when the settings name another file, which cannot be used either", () => onMac("none", (m) => {
    m.put(deeper);
    m.design();
    m.put(null);
    assert.equal(m.design(), unreached);
    const file = join(m.base, "Dropbox", "The BRIMM DB", "BRIMM Marketing Assets", "2027 BRIMM design", "DESIGN-2027.md");
    assert.equal(m.design({ settings: { ...m.settings, designFile: file } }), "DESIGN-2027.md cannot be reached, so Studio uses this Mac's last good copy of DESIGN-2026.md.");
    assert.equal(m.design({ settings: { ...m.settings, designFile: file } }), "");
  }));
  it("says the built-in copy stands in on a Mac that has no last good copy", () => onMac("none", (m) => {
    assert.equal(m.design(), "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.");
    assert.equal(m.design(), "");
  }, { design: null }));
  it("throws nothing, whatever it is given", () => onMac("none", (m) => {
    assert.equal(designLine({ settings: {}, home: m.home, now: () => MONDAY }), "");
    assert.equal(designLine({ settings: null, home: m.home, now: () => MONDAY }), "");
    assert.equal(designLine({}), "");
    assert.ok(!existsSync(DESIGN_TOLD(m.home)));
  }));
});

describe("behind: says the design file's line and the kit's line, on every Mac, after the toolchain and before the import", () => {
  const NEWEST = "This Mac has the newest BRIMM Video Studio.";
  const upToDate = async () => ({ code: 0, stderr: "", stdout: "0\n" });
  const INSTALLED = { mode: "installed", version: "1.4.2", build: 142, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "help@example.invalid", broken: false };
  const toolchain = `HyperFrames' command line on this Mac is not the one Studio needs. Ask Jason to update it when it suits. (Jason: Studio is pinned to version ${PIN.version}, and this Mac has none; the installer puts the pinned one in place.)`;
  /** A made-up Mac (episodes.js), its HyperFrames folder a copy of the fixture tree `tree`'s, or none. */
  function world(tree = null) {
    const t = setup();
    if (tree && existsSync(hyperFrames(join(FIXTURES, tree)))) cpSync(hyperFrames(join(FIXTURES, tree)), hyperFrames(t.home), { recursive: true });
    return t;
  }
  /** Run `behind` on the made-up Mac `t`, with deps `more` over its own: { code, said }. */
  async function on(t, more = {}) {
    const said = [];
    const code = await editMain(["behind"], { ...t.ctx.deps, run: upToDate, say: (line) => said.push(line), ...more });
    return { code, said };
  }

  it("says nothing new on a Mac with no HyperFrames caches and a design file that passes", async () => {
    const t = world();
    assert.deepEqual(await on(t), { code: 0, said: [NEWEST] });
    t.done();
  });
  it("says the kit's line once, then not, then again seven days after it was said", async () => {
    const t = world("behind");
    assert.deepEqual(await on(t), { code: 0, said: [NEWEST, KIT_LINE] });
    assert.deepEqual(await on(t), { code: 0, said: [NEWEST] });
    assert.deepEqual(await on(t, { now: () => t.now() + WEEK - 1 }), { code: 0, said: [NEWEST] });
    assert.deepEqual(await on(t, { now: () => t.now() + WEEK }), { code: 0, said: [NEWEST, KIT_LINE] });
    t.done();
  });
  it("says nothing of a kit in step, or whose context is stale while its media cache is current", async () => {
    for (const tree of ["in-step", "context-stale-media-current", "none"]) {
      const t = world(tree);
      assert.deepEqual(await on(t), { code: 0, said: [NEWEST] }, tree);
      t.done();
    }
  });
  it("says the design file's line once when it cannot be reached, and Studio's built-in copy stands in", async () => {
    const t = world();
    rmSync(designFileOf(readSettings(t.home).settings), { force: true });
    assert.deepEqual(await on(t), { code: 0, said: [NEWEST, "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy."] });
    assert.deepEqual(await on(t), { code: 0, said: [NEWEST] });
    t.done();
  });
  it("says them on an installed Mac too, as Sallie's laptop is, with its app on or off", async () => {
    for (const app of ["hyperframes", "off"]) {
      const t = world("behind");
      writeSettings(t.home, { app });
      // Its toolchain is the installed app's own business here: only the kit's line is looked for.
      const r = await on(t, { build: INSTALLED, fetch: async () => assert.fail("the feed is not asked") });
      assert.equal(r.code, 0, app);
      assert.deepEqual(r.said.filter((line) => line === KIT_LINE), [KIT_LINE], app);
      assert.ok(!r.said.includes(NEWEST), app);
      t.done();
    }
  });
  it("says them after the toolchain's line and before the import's", async () => {
    const t = world("behind");
    writeSettings(t.home, { app: "hyperframes" });
    const settings = readSettings(t.home).settings;
    writeAccess(t.home, { version: 1, places: { drop: { state: "locked", code: "EACCES", at: t.now(), since: t.now(), folder: dropFolderOf(settings, t.home), node: "/opt/homebrew/bin/node" } }, looking: null, told: {} });
    const locked = accessLine({ kind: "locked", place: "drop" }, { placeWords: `your drop folder, ${dropWords(settings, "Mac Studio", t.home)}` });
    assert.deepEqual(await on(t), { code: 0, said: [NEWEST, toolchain, KIT_LINE, locked] });
    rmSync(designFileOf(settings), { force: true });
    assert.deepEqual((await on(t)).said, [NEWEST, toolchain, "DESIGN-2026.md cannot be reached, so Studio uses this Mac's last good copy of it.", locked]);
    t.done();
  });
  it("changes nothing under HyperFrames' folder", async () => {
    const t = world("behind");
    const before = listing(hyperFrames(t.home));
    await on(t);
    await on(t, { now: () => t.now() + WEEK });
    assert.deepEqual(listing(hyperFrames(t.home)), before);
    t.done();
  });
});

describe("her skill passes both lines on as they are said, in both locks", () => {
  const sectionOf = (text, heading) => {
    const from = text.indexOf(`${heading}\n`);
    assert.ok(from >= 0, heading);
    const next = text.indexOf("\n## ", from + heading.length);
    return text.slice(from, next < 0 ? text.length : next);
  };
  for (const name of ["SKILL.md", "SKILL-open.md"]) {
    it(`${name}: at the start of each session`, () => {
      const start = sectionOf(readFileSync(new URL(`../studio/${name}`, import.meta.url), "utf8"), "## At the start of each session");
      const words = `If a line starts "HyperFrames' brand kit" or says "so Studio uses" a copy of the design file, tell her that line as it is said.`;
      assert.ok(start.includes(words), start);
      // The skill listens for words the lines hold, word for word.
      assert.ok(KIT_LINE.startsWith("HyperFrames' brand kit"));
      for (const line of ["DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.", "DESIGN-2026.md cannot be reached, so Studio uses this Mac's last good copy of it."]) assert.ok(line.includes("so Studio uses"), line);
      // Before `episodes`, with behind's other lines.
      assert.ok(start.indexOf(words) < start.indexOf("Then run `episodes`"), start);
    });
  }
});

describe("node kit-check.js: Claude's check at the start of a session on the Mac Studio, which only reads", () => {
  const KIT_CHECK = fileURLToPath(new URL("../kit-check.js", import.meta.url));
  /** A Mac of its own in the temp folder for the command: its settings, as `settings.js write` leaves them, its HyperFrames folder a
      copy of the fixture tree `tree`'s, and its Dropbox the design file `design` (none when it is null). */
  function cliMac(tree, { design = current } = {}) {
    const base = mkdtempSync(join(tmpdir(), "brimm-kit-command-"));
    const home = join(base, "home");
    const root = join(base, "Dropbox", "The BRIMM DB", "BRIMM Video");
    cpSync(join(FIXTURES, tree), home, { recursive: true });
    mkdirSync(root, { recursive: true });
    writeSettings(home, { machine: "Mac Studio", root, checkout: "/checkout" });
    if (design !== null) putDesign(root, design);
    return { base, home, root, done: () => rmSync(base, { recursive: true, force: true }) };
  }
  /** Run `node kit-check.js` with `env` over this one's, as Claude runs it: { status, stdout, stderr }. */
  const runIt = (env) => spawnSync(process.execPath, [KIT_CHECK], { env: { ...process.env, ...env }, encoding: "utf8" });

  it("prints the kit's line when the kit is behind, and nothing when it is in step or its state is unknown; it exits 0 each time", () => {
    for (const [tree, out] of [["behind", `${KIT_LINE}\n`], ["in-step", ""], ["context-stale-media-current", ""], ["none", ""]]) {
      const m = cliMac(tree);
      try {
        const r = runIt({ BRIMM_VIDEO_HOME: m.home });
        assert.deepEqual({ status: r.status, stdout: r.stdout, stderr: r.stderr }, { status: 0, stdout: out, stderr: "" }, tree);
      } finally {
        m.done();
      }
    }
  });
  it("writes nothing: no kit-told.json, no last good copy, nothing under HyperFrames' folder or in Dropbox", () => {
    for (const tree of ["behind", "in-step", "context-stale-media-current", "none"]) {
      const m = cliMac(tree);
      try {
        const before = listing(m.base);
        runIt({ BRIMM_VIDEO_HOME: m.home });
        assert.deepEqual(listing(m.base), before, tree);
        assert.ok(!existsSync(designFolder(m.home)), tree);
      } finally {
        m.done();
      }
    }
  });
  it("says the line on every run while the kit is behind: it keeps no record of what it told", () => {
    const m = cliMac("behind");
    try {
      for (let run = 0; run < 3; run++) assert.equal(runIt({ BRIMM_VIDEO_HOME: m.home }).stdout, `${KIT_LINE}\n`, `run ${run + 1}`);
    } finally {
      m.done();
    }
  });
  it("names the file the settings name", () => {
    const m = cliMac("behind", { design: null });
    try {
      const other = join(m.base, "Dropbox", "Design", "DESIGN-2027.md");
      put(other, current);
      put(join(contextOf(m.home), "37", "DESIGN-2027.md"), older);
      writeSettings(m.home, { designFile: other });
      assert.equal(runIt({ BRIMM_VIDEO_HOME: m.home }).stdout, `${kitWords("DESIGN-2027.md")}\n`);
    } finally {
      m.done();
    }
  });
  it("prints nothing, writes nothing and exits 0 when the design file cannot be reached or fails Studio's check", () => {
    for (const [label, design] of [["not there", null], ["no accent", noAccent]]) {
      const m = cliMac("behind", { design });
      try {
        const before = listing(m.base);
        const r = runIt({ BRIMM_VIDEO_HOME: m.home });
        assert.deepEqual({ status: r.status, stdout: r.stdout, stderr: r.stderr }, { status: 0, stdout: "", stderr: "" }, label);
        assert.deepEqual(listing(m.base), before, label);
      } finally {
        m.done();
      }
    }
  });
  it("prints nothing and exits 0 on a Mac with no settings, or a BRIMM_VIDEO_HOME that is not a whole path", () => {
    const home = mkdtempSync(join(tmpdir(), "brimm-kit-command-bare-"));
    try {
      for (const env of [{ BRIMM_VIDEO_HOME: home }, { BRIMM_VIDEO_HOME: "not/a/whole/path" }]) {
        const r = runIt(env);
        assert.deepEqual({ status: r.status, stdout: r.stdout, stderr: r.stderr }, { status: 0, stdout: "", stderr: "" }, env.BRIMM_VIDEO_HOME);
      }
      assert.deepEqual(readdirSync(home), []);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it("kitNow, what it prints, only reads: no call it makes writes anything", () => {
    for (const [tree, words] of [["behind", KIT_LINE], ["in-step", ""], ["context-stale-media-current", ""], ["none", ""]]) {
      const m = cliMac(tree);
      try {
        const { fs, calls } = recorded();
        assert.equal(kitNow({ settings: readSettings(m.home).settings, home: m.home, fs }), words, tree);
        assert.deepEqual(calls.filter(writes), [], tree);
        assert.ok(calls.length > 0, `${tree}: it looked, through the fs it was given`);
      } finally {
        m.done();
      }
    }
  });
  it("throws nothing, whatever it is given", () => {
    for (const ctx of [{}, { settings: null, home: "/nowhere" }, { settings: { root: 7 }, home: 7 }]) assert.equal(kitNow(ctx), "");
  });
  it("is in CLAUDE.md's start of a session on the Mac Studio, beside fleet.js", () => {
    const notes = readFileSync(new URL("../../CLAUDE.md", import.meta.url), "utf8");
    const start = notes.split("\n").find((line) => line.includes("At the start of a session on the Mac Studio"));
    assert.ok(start, "CLAUDE.md says what Claude does at the start of a session on the Mac Studio");
    assert.ok(start.includes("`fleet.js`") && start.includes("`node tool/kit-check.js`"), start);
    assert.match(start, /brand kit/, start);
  });
});

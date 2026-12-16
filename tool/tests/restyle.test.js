// `restyle`: bring a project up to the new style, on request (spec 2026-12-15-style-from-design-file-design, "Projects already made";
// plan Task 5). Studio rewrites only its own style files in a project on this Mac: brimm/design.md, brimm/brand.md, the font files and a
// new brimm/style-change.md, never index.html, the compositions or anything the app's agent made; and only to the design file itself,
// never to a last good copy of it. Without --apply it says what would change and writes nothing. A project made before the design file
// (no brimm/design.md, a combined brimm/brand.md naming Navy) is brought up by its colours' jobs, from the brand's version 1.0.
// Every Mac here is made up in a temp folder, and no program is real.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as nodeFs from "node:fs";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HELP, editMain } from "../edit.js";
import { NOT_SET_UP } from "../app.js";
import { REQUIRED_COLORS, readDesign } from "../design-file.js";
import { currentDesign } from "../design-store.js";
import { newPlannedEpisode, recordFile, recordText } from "../episode.js";
import { PIN } from "../hyperframes.js";
import { HELD_FONTS, brandText, fontsFor, indexHtml, projectFiles, styleStamp, writeProject } from "../project.js";
import { entryOf } from "../reel-kit-project.js";
import { queueFile } from "../reel-kit-worker.js";
import { OLD_FONTS, OLD_JOBS, OLD_STYLE, TWO_JOBS, TWO_STYLE, applyRestyle, restylePlan, restyleWould, styleChange, styleOf } from "../restyle.js";
import { designFileOf, episodeWork, writeSettings } from "../settings.js";
import { DESIGN_FIXTURE, putDesign } from "./designs.js";
import { FOLDER, ID, NAME, setup } from "./episodes.js";
import { episode, episodeFiles } from "./phase4.js";

/** Run a command of edit.js by its deps: { code, said, text }, with each line it said. */
async function on(deps, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...deps, say: (line) => said.push(line) });
  return { code, said, text: said.join("\n") };
}

// --- The designs ---

const FIXTURE_TEXT = readFileSync(DESIGN_FIXTURE, "utf8");
/** The fixture with its accent changed, as Jason might change it in Dropbox: Lavender, #B9A6D8, to #A08CC8, which its palette names not. */
const CHANGED_TEXT = FIXTURE_TEXT.replace('\n  accent: "#B9A6D8"\n', '\n  accent: "#A08CC8"\n');
/** The fixture with no accent at all: it fails Studio's check. */
const BAD_TEXT = FIXTURE_TEXT.replace('\n  accent: "#B9A6D8"\n', "\n");
/** A design as freshDesign gives it: its text, its name, its sha256, and its front matter read and checked. */
const designOf = (text, name = "DESIGN-2026.md") => ({ text, name, sha256: createHash("sha256").update(text).digest("hex"), ...readDesign(text) });
const FIXTURE = designOf(FIXTURE_TEXT);
const CHANGED = designOf(CHANGED_TEXT);

// --- The projects ---

const AT = "2026-10-20T15:00:00-05:00";
const FACTS = { seconds: 23.423, width: 1280, height: 720, fps: 30 };
/** What the app's agent made in a project: a change to its page, and compositions of its own. Restyle never touches any of it. */
const AGENT_PAGE = "\n<!-- the app's agent changed this page -->\n";
const COMPOSITIONS = { "compositions/intro.html": '<div class="intro">the agent\'s intro</div>\n', "compositions/outro.html": "<div>the agent's outro</div>\n" };
/** One of Studio's own font files. */
const studioFont = (file) => fileURLToPath(new URL(`../brand/fonts/${file}`, import.meta.url));

/** Write `files` ({ path: text }) into the folder `dir`. */
function put(dir, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
/** A project's folder as Studio made it with `design` (its page, its notes, its style files and the fonts its typography takes), and as the
    app's agent has worked in it since: its page changed, and compositions of its own. */
function madeWith(dir, design) {
  put(dir, { "index.html": indexHtml(FACTS, null, design) + AGENT_PAGE, "CLAUDE.md": "the project's notes", "brimm/design.md": design.text, "brimm/brand.md": brandText(design), ...COMPOSITIONS });
  mkdirSync(join(dir, "assets", "fonts"), { recursive: true });
  for (const font of fontsFor(design.data, design.body).fonts) copyFileSync(studioFont(font.file), join(dir, "assets", "fonts", font.file));
  return dir;
}

/** The combined brimm/brand.md of a project made in the brand's version 1.0 (tool/brand/brand.md at 13fce33e), naming Navy, Sand and Mist. */
const BRAND_1_0 = readFileSync(new URL("./fixtures/restyle/brand-1.0.md", import.meta.url), "utf8");
/** The combined brimm/brand.md of a project made in the brand's version 2.0 before the design file (at c957171d): navy discontinued. */
const BRAND_2_0 = readFileSync(new URL("./fixtures/restyle/brand-2.0.md", import.meta.url), "utf8");
/** The page of a project made in version 1.0, as the app's agent left it: it declares 1.0's faces (project.js FONTS at 13fce33e). */
const PAGE_1_0 = `<!doctype html>
<html lang="en" data-resolution="landscape">
  <head>
    <meta charset="UTF-8" />
    <style>
      @font-face { font-family: "Josefin Sans"; src: url("assets/fonts/josefin-sans-latin-300-normal.woff2") format("woff2"); font-weight: 300; font-style: normal; }
      @font-face { font-family: "Josefin Sans"; src: url("assets/fonts/josefin-sans-latin-400-normal.woff2") format("woff2"); font-weight: 400; font-style: normal; }
      @font-face { font-family: "Josefin Sans"; src: url("assets/fonts/josefin-sans-latin-400-italic.woff2") format("woff2"); font-weight: 400; font-style: italic; }
      @font-face { font-family: "Josefin Sans"; src: url("assets/fonts/josefin-sans-latin-500-normal.woff2") format("woff2"); font-weight: 500; font-style: normal; }
      @font-face { font-family: "Allison"; src: url("assets/fonts/Allison-Regular.ttf") format("truetype"); font-weight: 400; font-style: normal; }
      h1 { color: #1F2D42; }
    </style>
  </head>
  <body><div id="root">The agent's title card, in Navy on Mist.</div></body>
</html>
`;
/** Version 1.0's font files, as a project of then holds them (made-up bytes, each its own). */
const FONTS_1_0 = ["josefin-sans-latin-300-normal.woff2", "josefin-sans-latin-400-normal.woff2", "josefin-sans-latin-400-italic.woff2", "josefin-sans-latin-500-normal.woff2", "Allison-Regular.ttf"];
/** A project made before the design file: its combined `brand` (1.0's unless given), no brimm/design.md, its page and compositions as the
    agent left them, and the font files of then. */
function madeBefore(dir, { brand = BRAND_1_0, page = PAGE_1_0, fonts = FONTS_1_0 } = {}) {
  put(dir, { "index.html": page, "CLAUDE.md": "the project's notes", "brimm/brand.md": brand, ...COMPOSITIONS });
  for (const file of fonts) put(dir, { [`assets/fonts/${file}`]: `the bytes of ${file} as it was` });
  return dir;
}

/** A folder of its own for a test, under the temp folder. */
const tempDir = () => mkdtempSync(join(tmpdir(), "brimm-restyle-"));
/** Every file under `dir` with the sha1 of its bytes, by its path from `dir`. */
function treeOf(dir) {
  const out = {};
  for (const rel of readdirSync(dir, { recursive: true }).sort()) {
    const path = join(dir, rel);
    if (statSync(path).isFile()) out[rel] = createHash("sha1").update(readFileSync(path)).digest("hex");
  }
  return out;
}
/** The paths whose bytes differ between two trees, or that one has and the other not. */
const changedIn = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((rel) => before[rel] !== after[rel]).sort();
/** What Studio may write in a project: its style files alone. */
const STYLE_FILE = /^(brimm\/(design|brand|brand-before|style-change)\.md|assets\/fonts\/[^/]+)$/;
/** The @font-face lines of a page made with `design`, as project.js indexHtml writes them, without their indent. */
const facesOf = (design) => indexHtml(FACTS, null, design).split("\n").filter((line) => line.includes("@font-face")).map((line) => line.trim());
/** The lines of a style-change.md that name a colour by its job. */
const colourLines = (text) => text.split("\n").filter((line) => /^- `[a-z-]+`: /.test(line));

describe("the brand's version 1.0, by the colours' jobs", () => {
  it("is the 1.0 colour of each job Studio's rules use, and 1.0's faces", () => {
    assert.deepEqual(OLD_JOBS, { primary: "#1F2D42", text: "#1F2D42", background: "#F8F7F5", "surface-soft": "#E8E3DA", accent: "#C1AD97", "text-accent": "#8A7358", "text-muted": "#5C6D7E", line: "#CEBEAC" });
    assert.deepEqual(OLD_FONTS.map((f) => `${f.file} ${f.family} ${f.weight} ${f.style} ${f.format}`), [
      "josefin-sans-latin-300-normal.woff2 Josefin Sans 300 normal woff2",
      "josefin-sans-latin-400-normal.woff2 Josefin Sans 400 normal woff2",
      "josefin-sans-latin-400-italic.woff2 Josefin Sans 400 italic woff2",
      "josefin-sans-latin-500-normal.woff2 Josefin Sans 500 normal woff2",
      "Allison-Regular.ttf Allison 400 normal truetype"
    ]);
  });
  it("names each 1.0 colour as the 1.0 brand did, for the change list", () => {
    const before = styleChange(OLD_STYLE, styleOf(FIXTURE));
    for (const [job, line] of [
      ["primary", "- `primary`: Navy `#1F2D42` is now Evergreen `#173B32`."],
      ["text", "- `text`: Navy `#1F2D42` is now Evergreen `#173B32`."],
      ["background", "- `background`: Smoke `#F8F7F5` is now Cream `#F4EFE6`."],
      ["surface-soft", "- `surface-soft`: Mist `#E8E3DA` is now Lilac `#E4DCEF`."],
      ["accent", "- `accent`: Sand `#C1AD97` is now Lavender `#B9A6D8`."],
      ["text-accent", "- `text-accent`: Sand on light grounds `#8A7358` is now Plum `#675A7C`."],
      ["text-muted", "- `text-muted`: Fog `#5C6D7E` is now Pine `#314F45`."],
      ["line", "- `line`: Dune `#CEBEAC` is now Lavender `#B9A6D8`."]
    ]) assert.ok(before.includes(line), `${job}: ${before}`);
  });
});

describe("restylePlan: what bringing a project up to a design would write", () => {
  it("is current for a project Studio made with the design, and wants nothing written", () => {
    const dir = tempDir();
    try {
      madeWith(join(dir, "light"), FIXTURE);
      assert.deepEqual(restylePlan(join(dir, "light"), FIXTURE), { state: "current", writes: [], change: "" });
      // A project as projectFiles makes it, whole: the design's bytes, its rules and its fonts are what restyle would write.
      const files = projectFiles({ kind: "main", name: "Pricing talk", id: "2026-10-14-mac-studio-3fa9c1", facts: FACTS, words: [], plan: { by: "rules", phrases: [] }, reels: [], guidance: "", cli: "/nowhere/hyperframes.mjs", createdAt: AT, design: CHANGED });
      writeProject(join(dir, "made"), files);
      assert.deepEqual(restylePlan(join(dir, "made"), CHANGED), { state: "current", writes: [], change: "" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("is an update for a project made with an earlier design: the change list and then the design, last, and nothing that is the same", () => {
    const dir = madeWith(join(tempDir(), "P"), FIXTURE);
    try {
      assert.notEqual(CHANGED_TEXT, FIXTURE_TEXT);
      assert.deepEqual(CHANGED.faults, []);
      const plan = restylePlan(dir, CHANGED);
      assert.equal(plan.state, "update");
      // brand.md's rules take only the text colour from the design, and the fonts are the same: neither is written again.
      assert.deepEqual(plan.writes.map((w) => w.path), ["brimm/style-change.md", "brimm/design.md"]);
      assert.equal(plan.writes[1].bytes.toString("utf8"), CHANGED_TEXT);
      assert.equal(plan.writes[0].bytes.toString("utf8"), plan.change);
      assert.deepEqual(colourLines(plan.change), ["- `accent`: Lavender `#B9A6D8` is now `#A08CC8`."]);
      assert.ok(plan.change.includes(`made with ${styleStamp(FIXTURE)}`), plan.change);
      assert.ok(plan.change.includes(`brought up to ${styleStamp(CHANGED)}`), plan.change);
      assert.ok(plan.change.includes("The fonts are the same"), plan.change);
      assert.ok(!plan.change.includes("@font-face"), "no line of the page changes for the type");
      // Nothing is written by a plan.
      assert.equal(readFileSync(join(dir, "brimm/design.md"), "utf8"), FIXTURE_TEXT);
      assert.ok(!existsSync(join(dir, "brimm/style-change.md")));
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("brings a project made in version 1.0 up by its colours' jobs, keeps its old brand.md as brand-before.md, and gives the page's @font-face lines", () => {
    const dir = madeBefore(join(tempDir(), "P"));
    try {
      const plan = restylePlan(dir, FIXTURE);
      assert.equal(plan.state, "old");
      // The old rules are kept first, the design is written last, and each of the design's fonts in between, with the new rules and the change list.
      const paths = plan.writes.map((w) => w.path);
      assert.equal(paths[0], "brimm/brand-before.md");
      assert.deepEqual(paths.slice(-3), ["brimm/brand.md", "brimm/style-change.md", "brimm/design.md"]);
      assert.deepEqual(paths.slice(1, -3).sort(), HELD_FONTS.map((f) => `assets/fonts/${f.file}`).sort());
      assert.equal(plan.writes[0].bytes.toString("utf8"), BRAND_1_0);
      for (const write of plan.writes.filter((w) => w.path.startsWith("assets/fonts/"))) assert.ok(write.bytes.equals(readFileSync(studioFont(basename(write.path)))), write.path);
      const change = plan.change;
      assert.deepEqual(colourLines(change), [
        "- `primary`: Navy `#1F2D42` is now Evergreen `#173B32`.",
        "- `text`: Navy `#1F2D42` is now Evergreen `#173B32`.",
        "- `background`: Smoke `#F8F7F5` is now Cream `#F4EFE6`.",
        "- `surface-soft`: Mist `#E8E3DA` is now Lilac `#E4DCEF`.",
        "- `accent`: Sand `#C1AD97` is now Lavender `#B9A6D8`.",
        "- `text-accent`: Sand on light grounds `#8A7358` is now Plum `#675A7C`.",
        "- `text-muted`: Fog `#5C6D7E` is now Pine `#314F45`.",
        "- `line`: Dune `#CEBEAC` is now Lavender `#B9A6D8`."
      ]);
      for (const words of ["the brand's version 1.0", "`brimm/brand-before.md`", "Mist `#E8E3DA` was also version 1.0's usual ground", "`notice`", "`on-primary`", "`-dark`", "Added: Bodoni Moda 400, 500 and 600.", "Dropped: Josefin Sans 400 italic."]) assert.ok(change.includes(words), `${words}\n${change}`);
      // The page's faces, as a page made with the design declares them, for index.html, which Studio does not touch.
      const faces = change.split("\n").filter((line) => line.startsWith("@font-face"));
      assert.deepEqual(faces, facesOf(FIXTURE));
      assert.equal(faces.length, 7);
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("keeps the brand-before.md a run that stopped wrote, and takes its era from it", () => {
    const dir = madeBefore(join(tempDir(), "P"));
    try {
      // A run that stopped after the new rules and before the design: brand-before.md holds 1.0's, and brand.md the new.
      put(dir, { "brimm/brand-before.md": BRAND_1_0, "brimm/brand.md": brandText(FIXTURE) });
      const plan = restylePlan(dir, FIXTURE);
      assert.equal(plan.state, "old");
      assert.ok(!plan.writes.some((w) => w.path === "brimm/brand-before.md" || w.path === "brimm/brand.md"), plan.writes.map((w) => w.path).join(" "));
      assert.ok(colourLines(plan.change).includes("- `primary`: Navy `#1F2D42` is now Evergreen `#173B32`."), plan.change);
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("takes a project made in version 2.0 before the design file, whose brand.md names no Navy, as made with the copy built into Studio", () => {
    const dir = madeBefore(join(tempDir(), "P"), { brand: BRAND_2_0, page: indexHtml(FACTS, null, FIXTURE) + AGENT_PAGE, fonts: [] });
    try {
      mkdirSync(join(dir, "assets", "fonts"), { recursive: true });
      for (const font of HELD_FONTS) copyFileSync(studioFont(font.file), join(dir, "assets", "fonts", font.file));
      const same = restylePlan(dir, FIXTURE);
      assert.equal(same.state, "old");
      assert.deepEqual(colourLines(same.change), []);
      assert.ok(same.change.includes("No colour changed in its job."), same.change);
      assert.ok(same.change.includes("the brand's version 2.0"), same.change);
      assert.ok(!same.writes.some((w) => w.path.startsWith("assets/fonts/")), "its fonts are Studio's already");
      assert.deepEqual(colourLines(restylePlan(dir, CHANGED).change), ["- `accent`: Lavender `#B9A6D8` is now `#A08CC8`."]);
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("still finds a 2.0 project's colour changes once the copy built into Studio is brought up to a newer design file", async () => {
    // A copy of Studio's own files whose design-builtin.md is the newer design, as studio-app.md's step 3 brings it up when the design
    // file changes. The 2.0 look is 15 Dec's colours, by their jobs, whatever the built-in copy says now.
    const base = tempDir();
    try {
      const tool = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
      const copy = join(base, "tool");
      nodeFs.cpSync(tool, copy, { recursive: true, filter: (src) => ![join(tool, "tests"), join(tool, "studio-app")].includes(src) });
      writeFileSync(join(copy, "brand", "design-builtin.md"), CHANGED_TEXT);
      const later = await import(pathToFileURL(join(copy, "restyle.js")).href);
      const dir = madeBefore(join(base, "P"), { brand: BRAND_2_0, page: indexHtml(FACTS, null, FIXTURE) + AGENT_PAGE, fonts: [] });
      mkdirSync(join(dir, "assets", "fonts"), { recursive: true });
      for (const font of HELD_FONTS) copyFileSync(studioFont(font.file), join(dir, "assets", "fonts", font.file));
      const plan = later.restylePlan(dir, CHANGED);
      assert.equal(plan.state, "old");
      assert.equal(plan.era, "2.0");
      assert.deepEqual(colourLines(plan.change), ["- `accent`: Lavender `#B9A6D8` is now `#A08CC8`."]);
      assert.deepEqual(plan.colours.map((c) => c.job), ["accent"]);
      assert.deepEqual([plan.added, plan.dropped], [[], []], "its faces are 15 Dec's too");
      // So its change list says what to carry into the page, and the project is not taken as current with its page's old colours.
      assert.ok(plan.writes.some((w) => w.path === "brimm/style-change.md"));
      // The 2.0 look gives every job Studio uses its colour of 15 Dec.
      assert.deepEqual(Object.keys(TWO_JOBS), REQUIRED_COLORS);
      assert.equal(TWO_STYLE.era, "2.0");
      assert.equal(TWO_JOBS.primary, "#173B32");
      assert.equal(TWO_JOBS.accent, "#B9A6D8");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("styleChange: the change list", () => {
  it("lists a face added and a face dropped by an update, and gives every face the page should declare", () => {
    const after = styleOf(FIXTURE);
    const before = { ...after, fonts: [...after.fonts.filter((f) => f.family !== "Allison"), OLD_FONTS[2]] };
    const change = styleChange(before, after);
    assert.ok(change.includes("Added: Allison 400."), change);
    assert.ok(change.includes("Dropped: Josefin Sans 400 italic."), change);
    assert.deepEqual(change.split("\n").filter((line) => line.startsWith("@font-face")), facesOf(FIXTURE));
  });
  it("says that only Studio's style files changed, that the design wins, and that the notes still name the old style", () => {
    const change = styleChange(styleOf(FIXTURE), styleOf(CHANGED));
    for (const words of ["`index.html`", "compositions", "`brimm/design.md`", "CLAUDE.md"]) assert.ok(change.includes(words), `${words}\n${change}`);
  });
  it("says that where the notes name a colour, typeface or corner, this file and the style files win", () => {
    const change = styleChange(styleOf(FIXTURE), styleOf(CHANGED));
    assert.ok(change.includes("Where the notes name a colour, typeface or corner, this file, `brimm/design.md` and `brimm/brand.md` win."), change);
  });
});

describe("applyRestyle: the writes, each to a temp name renamed into place", () => {
  /** node:fs, with each write and rename written down. */
  const recording = () => {
    const done = [];
    return {
      done,
      fs: {
        ...nodeFs,
        writeFileSync: (path, ...rest) => {
          done.push(["write", path]);
          return nodeFs.writeFileSync(path, ...rest);
        },
        renameSync: (from, to) => {
          done.push(["rename", from, to]);
          return nodeFs.renameSync(from, to);
        }
      }
    };
  };
  it("writes each file to a temp name beside it and renames it into place, leaving index.html and the compositions as they were", () => {
    const dir = madeWith(join(tempDir(), "P"), FIXTURE);
    try {
      const before = treeOf(dir);
      const plan = restylePlan(dir, CHANGED);
      const { done, fs } = recording();
      applyRestyle(dir, plan.writes, { fs });
      assert.equal(done.length, plan.writes.length * 2);
      plan.writes.forEach((write, i) => {
        const [[w, temp], [r, from, to]] = [done[2 * i], done[2 * i + 1]];
        assert.deepEqual([w, r, from, to], ["write", "rename", temp, join(dir, write.path)]);
        assert.equal(dirname(temp), dirname(join(dir, write.path)));
        assert.match(basename(temp), new RegExp(`^\\.${basename(write.path).replace(".", "\\.")}\\.${process.pid}\\.[0-9a-f]{8}\\.tmp$`));
      });
      const after = treeOf(dir);
      assert.deepEqual(changedIn(before, after), ["brimm/design.md", "brimm/style-change.md"]);
      assert.ok(!Object.keys(after).some((rel) => rel.endsWith(".tmp")));
      assert.equal(readFileSync(join(dir, "index.html"), "utf8"), indexHtml(FACTS, null, FIXTURE) + AGENT_PAGE);
      assert.deepEqual(restylePlan(dir, CHANGED), { state: "current", writes: [], change: "" });
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("brings a 1.0 project's style files up and leaves the rest, the old italic face's file among them", () => {
    const dir = madeBefore(join(tempDir(), "P"));
    try {
      const before = treeOf(dir);
      applyRestyle(dir, restylePlan(dir, FIXTURE).writes);
      const changed = changedIn(before, treeOf(dir));
      for (const rel of changed) assert.match(rel, STYLE_FILE);
      assert.ok(!changed.includes("assets/fonts/josefin-sans-latin-400-italic.woff2"));
      assert.equal(readFileSync(join(dir, "brimm/brand-before.md"), "utf8"), BRAND_1_0);
      assert.equal(readFileSync(join(dir, "brimm/brand.md"), "utf8"), brandText(FIXTURE));
      assert.equal(readFileSync(join(dir, "brimm/design.md"), "utf8"), FIXTURE_TEXT);
      assert.equal(readFileSync(join(dir, "index.html"), "utf8"), PAGE_1_0);
      assert.equal(restylePlan(dir, FIXTURE).state, "current");
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("writes nothing but Studio's style files, and takes its temp file away when a rename fails", () => {
    const dir = madeWith(join(tempDir(), "P"), FIXTURE);
    try {
      assert.throws(() => applyRestyle(dir, [{ path: "index.html", bytes: Buffer.from("x") }]), /index\.html/);
      assert.throws(() => applyRestyle(dir, [{ path: "compositions/intro.html", bytes: Buffer.from("x") }]));
      assert.throws(() => applyRestyle(dir, [{ path: "brimm/../index.html", bytes: Buffer.from("x") }]));
      const before = treeOf(dir);
      const refusing = { ...nodeFs, renameSync: () => {
        throw Object.assign(new Error("the rename was refused"), { code: "EPERM" });
      } };
      assert.throws(() => applyRestyle(dir, restylePlan(dir, CHANGED).writes, { fs: refusing }), /the rename was refused/);
      assert.deepEqual(treeOf(dir), before);
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
  it("refuses a style folder that is a link before anything is written, even a font that comes first, and restylePlan refuses it too", () => {
    const top = tempDir();
    const dir = madeWith(join(top, "P"), FIXTURE);
    try {
      // A font the project lacks comes first in the writes, and the change list and the design after it, in brimm/.
      rmSync(join(dir, "assets", "fonts", "Allison-Regular.ttf"));
      const plan = restylePlan(dir, CHANGED);
      assert.deepEqual(plan.writes.map((w) => w.path), ["assets/fonts/Allison-Regular.ttf", "brimm/style-change.md", "brimm/design.md"]);
      // Its brimm/ is then a link to a folder outside the project.
      mkdirSync(join(top, "elsewhere"));
      nodeFs.renameSync(join(dir, "brimm"), join(top, "elsewhere", "brimm"));
      nodeFs.symlinkSync(join(top, "elsewhere", "brimm"), join(dir, "brimm"));
      const outside = treeOf(join(top, "elsewhere"));
      assert.throws(() => applyRestyle(dir, plan.writes), (e) => e.code === "NOTASMADE");
      assert.ok(!existsSync(join(dir, "assets", "fonts", "Allison-Regular.ttf")), "nothing is written before the refusal");
      assert.deepEqual(treeOf(join(top, "elsewhere")), outside);
      assert.throws(() => restylePlan(dir, CHANGED), (e) => e.code === "NOTASMADE");
    } finally {
      rmSync(top, { recursive: true, force: true });
    }
  });
});

describe("restylePlan: a project whose design.md can't be read as a design", () => {
  it("lists every colour as it is now and every face the page should declare, and says the colours and fonts change to the design file's", () => {
    const dir = madeWith(join(tempDir(), "P"), FIXTURE);
    try {
      writeFileSync(join(dir, "brimm/design.md"), "Not a design: no front matter at all.\n");
      const plan = restylePlan(dir, CHANGED);
      assert.equal(plan.state, "update");
      assert.equal(plan.colours, null);
      assert.ok(plan.change.includes("can't be read, so here is every colour as it is now"), plan.change);
      assert.ok(colourLines(plan.change).includes("- `accent`: `#A08CC8`."), plan.change);
      assert.ok(colourLines(plan.change).includes("- `background`: Cream `#F4EFE6`."), plan.change);
      assert.deepEqual(plan.change.split("\n").filter((line) => line.startsWith("@font-face")), facesOf(CHANGED));
      assert.equal(restyleWould("It", plan), "Bringing It up to the new style would change its colours and fonts to the design file's. Studio changes only its own style files in the project, never what was made in HyperFrames. Say yes to bring it up.");
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
});

// --- The command ---

const MAIN_PROJECT = "Pricing- what to charge-";
const REEL_PROJECT = "Pricing- what to charge- Reel 2";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: AT, private: "no" };
const RAW = { version: 3, kind: "raw", answer: ANSWERED };
const FROM = { file: "Pricing talk.mp4", bytes: 13, modified: "2026-10-14T09:00:00-05:00" };
const COPY = { bytes: 3, seconds: 23.423, fps: 30 };
/** The record's entry for a project made on this Mac. */
const project = (key, name, over = {}) => ({
  key, name, madeAt: "2026-10-19T10:00:00-05:00", on: "Mac Studio", from: FROM, workingCopy: COPY, opened: ["2026-10-19T10:05:00-05:00"], handover: false, fromSuggestion: key === "main" ? null : 2, state: "opened", ...over
});
const withProjects = (record, projects) => ({ ...record, version: 4, app: { toolchain: PIN.version, projects } });

/** The made-up episode with its main video's project and Reel 2's made on this Mac with the fixture design (a project made on another Mac has
    no folder here), this Mac set up for HyperFrames, and the design file in Dropbox as `design` (the fixture's unless given). */
function world({ record = RAW, projects = [project("main", MAIN_PROJECT), project("reel 2", REEL_PROJECT)], design = FIXTURE_TEXT } = {}) {
  const { t, found } = episode(projects.length ? withProjects(record, projects) : record, {}, episodeFiles({ picked: false }));
  writeSettings(t.home, { app: "hyperframes" });
  if (design !== FIXTURE_TEXT) putDesign(t.root, design);
  const work = episodeWork(t.home, FOLDER);
  for (const p of projects) if (p.on === "Mac Studio" && p.maker === undefined) madeWith(join(work, p.name), FIXTURE);
  return { t, found, work, main: join(work, MAIN_PROJECT), reel: join(work, REEL_PROJECT) };
}

const AGENT = 'In HyperFrames, ask the app\'s agent to "apply the new style from brimm/style-change.md".';
const ONLY_STYLE = "Studio changes only its own style files in the project, never what was made in HyperFrames.";
const BIGGER = "It was made before Studio took its style from the design file, so this is a bigger change, and the app's agent will redo more.";
const WOULD = (who) => `Bringing ${who} up to the new style would change 1 colour (accent: Lavender to #A08CC8). ${ONLY_STYLE} Say yes to bring it up.`;
const DONE = (who) => `${who} is brought up to the new style, which changes 1 colour (accent: Lavender to #A08CC8). ${AGENT}`;
const CURRENT = (who) => `${who} has the new style already, so nothing was changed.`;
const UNREAD = "DESIGN-2026.md cannot be reached, so nothing was changed. Say it again in a few minutes; if it says this again, ask Jason.";
const BAD = "DESIGN-2026.md fails Studio's check (colors has no accent), so nothing was changed. Ask Jason.";
const NO_PROJECT = (who) => `${who} has no HyperFrames project on this Mac, so there is nothing to bring up to the new style.`;
const REEL_KIT = (who) => `${who} is a Reel Kit edit, so it takes its style from Reel Kit: say "carry my style over" instead.`;

describe("node edit.js restyle", () => {
  it("says what bringing the main video's project up would change, in one paragraph, and writes nothing without --apply", async () => {
    const w = world({ design: CHANGED_TEXT });
    const before = treeOf(w.work);
    const r = await on(w.t.ctx.deps, "restyle", FOLDER);
    assert.deepEqual([r.code, r.said], [0, [WOULD(NAME)]]);
    assert.deepEqual(treeOf(w.work), before);
    // The words she is told name no path, flag or command.
    assert.doesNotMatch(r.text, /\/|--|edit\.js|restyle/);
    w.t.done();
  });
  it("with --apply rewrites only Studio's style files in that project, and says to ask the app's agent to apply the new style", async () => {
    const w = world({ design: CHANGED_TEXT });
    const before = treeOf(w.work);
    const r = await on(w.t.ctx.deps, "restyle", FOLDER, "--apply");
    assert.deepEqual([r.code, r.said], [0, [DONE(NAME)]]);
    assert.deepEqual(changedIn(before, treeOf(w.work)), [`${MAIN_PROJECT}/brimm/design.md`, `${MAIN_PROJECT}/brimm/style-change.md`]);
    assert.equal(readFileSync(join(w.main, "brimm/design.md"), "utf8"), CHANGED_TEXT);
    assert.ok(readFileSync(join(w.main, "brimm/style-change.md"), "utf8").includes("- `accent`: Lavender `#B9A6D8` is now `#A08CC8`."));
    // Once brought up, it has the new style already.
    const again = await on(w.t.ctx.deps, "restyle", FOLDER, "--apply");
    assert.deepEqual([again.code, again.said], [1, [CURRENT(NAME)]]);
    w.t.done();
  });
  it("brings Reel 2's project up when it is asked for, and main or explainer is the main video's", async () => {
    const w = world({ design: CHANGED_TEXT });
    const before = treeOf(w.work);
    assert.deepEqual((await on(w.t.ctx.deps, "restyle", FOLDER, "reel", "2")).said, [WOULD(`Reel 2 of ${NAME}`)]);
    const r = await on(w.t.ctx.deps, "restyle", FOLDER, "reel", "2", "--apply");
    assert.deepEqual([r.code, r.said], [0, [DONE(`Reel 2 of ${NAME}`)]]);
    assert.deepEqual(changedIn(before, treeOf(w.work)), [`${REEL_PROJECT}/brimm/design.md`, `${REEL_PROJECT}/brimm/style-change.md`]);
    for (const part of ["main", "explainer"]) assert.deepEqual((await on(w.t.ctx.deps, "restyle", FOLDER, part)).said, [WOULD(NAME)], part);
    w.t.done();
  });
  it("says in one line that a project with the new style has it already, and writes nothing", async () => {
    const w = world();
    const before = treeOf(w.work);
    for (const words of [[FOLDER], [FOLDER, "--apply"]]) assert.deepEqual(Object.values(await on(w.t.ctx.deps, "restyle", ...words)).slice(0, 2), [1, [CURRENT(NAME)]], words.join(" "));
    assert.deepEqual(treeOf(w.work), before);
    w.t.done();
  });
  it("brings a project made in version 1.0 up, and says it is a bigger change", async () => {
    const w = world({ projects: [project("main", MAIN_PROJECT)] });
    rmSync(w.main, { recursive: true, force: true });
    madeBefore(w.main);
    const before = treeOf(w.work);
    const would = await on(w.t.ctx.deps, "restyle", FOLDER);
    const changes = "8 colours (primary and text: Navy to Evergreen; background: Smoke to Cream; surface-soft: Mist to Lilac; accent: Sand to Lavender; text-accent: Sand on light grounds to Plum; text-muted: Fog to Pine; line: Dune to Lavender)";
    assert.deepEqual([would.code, would.said], [0, [`Bringing ${NAME} up to the new style would change ${changes}, add Bodoni Moda 400, 500 and 600 and drop Josefin Sans 400 italic. ${BIGGER} ${ONLY_STYLE} Say yes to bring it up.`]]);
    assert.deepEqual(treeOf(w.work), before);
    const done = await on(w.t.ctx.deps, "restyle", FOLDER, "--apply");
    assert.deepEqual([done.code, done.said], [0, [`${NAME} is brought up to the new style, which changes ${changes}, adds Bodoni Moda 400, 500 and 600 and drops Josefin Sans 400 italic. ${BIGGER} ${AGENT}`]]);
    for (const rel of changedIn(before, treeOf(w.work))) assert.match(rel.slice(MAIN_PROJECT.length + 1), STYLE_FILE, rel);
    assert.equal(readFileSync(join(w.main, "brimm/brand-before.md"), "utf8"), BRAND_1_0);
    w.t.done();
  });
  it("refuses in one line when the design file can't be reached or fails the check, though this Mac keeps a last good copy, and writes nothing", async () => {
    const w = world({ design: CHANGED_TEXT });
    // This Mac keeps the changed file as its last good copy, as every project made since would.
    assert.equal(currentDesign({ settings: w.t.ctx.settings, home: w.t.home }).source, "file");
    const before = treeOf(w.work);
    rmSync(designFileOf(w.t.ctx.settings));
    assert.deepEqual(Object.values(await on(w.t.ctx.deps, "restyle", FOLDER, "--apply")).slice(0, 2), [1, [UNREAD]]);
    putDesign(w.t.root, BAD_TEXT);
    assert.deepEqual(Object.values(await on(w.t.ctx.deps, "restyle", FOLDER, "--apply")).slice(0, 2), [1, [BAD]]);
    assert.deepEqual(Object.values(await on(w.t.ctx.deps, "restyle", FOLDER)).slice(0, 2), [1, [BAD]]);
    assert.deepEqual(treeOf(w.work), before);
    w.t.done();
  });
  it("refuses in one line a project made on another Mac, and one whose folder is not on this Mac, and writes nothing", async () => {
    const elsewhere = world({ design: CHANGED_TEXT, projects: [project("main", MAIN_PROJECT, { on: "MacBook" })] });
    assert.deepEqual(Object.values(await on(elsewhere.t.ctx.deps, "restyle", FOLDER, "--apply")).slice(0, 2), [1, [`The HyperFrames project of ${NAME} is on the MacBook. Carry on there.`]]);
    assert.ok(!existsSync(join(elsewhere.work, MAIN_PROJECT)));
    elsewhere.t.done();
    const gone = world({ design: CHANGED_TEXT });
    rmSync(gone.main, { recursive: true, force: true });
    const before = treeOf(gone.work);
    assert.deepEqual(Object.values(await on(gone.t.ctx.deps, "restyle", FOLDER, "--apply")).slice(0, 2), [1, [NO_PROJECT(NAME)]]);
    assert.deepEqual(treeOf(gone.work), before);
    gone.t.done();
  });
  it("points a Reel Kit edit to carrying her style over, in one line", async () => {
    const kit = entryOf({ key: "main", name: `${MAIN_PROJECT} main 3fa9c1 Reel Kit v1`, mode: "lofi", version: 1, at: AT, machine: "Mac Studio", from: FROM, workingCopy: COPY });
    const w = world({ design: CHANGED_TEXT, record: { ...RAW, answer: { ...ANSWERED, seen: "upright, 0:40" } }, projects: [kit] });
    const r = await on(w.t.ctx.deps, "restyle", FOLDER, "--apply");
    assert.deepEqual([r.code, r.said], [1, [REEL_KIT(NAME)]]);
    w.t.done();
  });
  it("refuses a finished video's main project and a short video's Reels as app does", async () => {
    const finished = world({ record: { ...RAW, kind: "finished" }, projects: [] });
    assert.deepEqual(Object.values(await on(finished.t.ctx.deps, "restyle", FOLDER)).slice(0, 2), [1, [`${NAME} was finished by your editor, so it has no HyperFrames project: a finished video is not edited in HyperFrames.`]]);
    finished.t.done();
    const short = world({ record: { ...RAW, kind: "short video" }, projects: [project("main", MAIN_PROJECT)] });
    assert.deepEqual(Object.values(await on(short.t.ctx.deps, "restyle", FOLDER, "reel", "2")).slice(0, 2), [1, ["A short video has no Reels."]]);
    short.t.done();
  });
  it("says in one line that a project whose style folder is a link is not as it was made, and writes nothing there or where it leads", async () => {
    const w = world({ design: CHANGED_TEXT });
    const elsewhere = join(w.t.dir, "elsewhere");
    mkdirSync(elsewhere);
    nodeFs.renameSync(join(w.main, "brimm"), join(elsewhere, "brimm"));
    nodeFs.symlinkSync(join(elsewhere, "brimm"), join(w.main, "brimm"));
    const before = [treeOf(join(w.main, "assets")), treeOf(elsewhere)];
    for (const words of [[FOLDER], [FOLDER, "--apply"]]) {
      const r = await on(w.t.ctx.deps, "restyle", ...words);
      assert.deepEqual([r.code, r.said], [1, [`The folder for ${NAME} on this Mac is not as it was made, so nothing was changed. Ask Jason.`]], words.join(" "));
    }
    assert.deepEqual([treeOf(join(w.main, "assets")), treeOf(elsewhere)], before);
    w.t.done();
  });
  it("says in one line that its style files couldn't be read, and writes nothing", async () => {
    const w = world({ design: CHANGED_TEXT });
    rmSync(join(w.main, "brimm/design.md"));
    mkdirSync(join(w.main, "brimm/design.md"));
    const before = treeOf(w.work);
    const r = await on(w.t.ctx.deps, "restyle", FOLDER, "--apply");
    assert.deepEqual([r.code, r.said], [1, [`The style files of ${NAME} couldn't be read (EISDIR), so nothing was changed. Ask Jason.`]]);
    assert.deepEqual(treeOf(w.work), before);
    w.t.done();
  });
  it("says in one line that a file couldn't be written, leaves the design as it was, and the next run brings it up", async () => {
    const w = world({ design: CHANGED_TEXT });
    const brimm = join(w.main, "brimm");
    nodeFs.chmodSync(brimm, 0o555);
    try {
      const r = await on(w.t.ctx.deps, "restyle", FOLDER, "--apply");
      assert.deepEqual([r.code, r.said], [1, [`${NAME} couldn't be brought up to the new style: a file in its project couldn't be written (EACCES). Say it again; if it says this again, ask Jason.`]]);
      assert.equal(readFileSync(join(brimm, "design.md"), "utf8"), FIXTURE_TEXT);
      assert.ok(!readdirSync(brimm).some((name) => name.endsWith(".tmp")));
    } finally {
      nodeFs.chmodSync(brimm, 0o755);
    }
    assert.deepEqual((await on(w.t.ctx.deps, "restyle", FOLDER, "--apply")).said, [DONE(NAME)]);
    w.t.done();
  });
  it("says the help for a flag it does not know, a Reel with no number, or no episode, and writes nothing", async () => {
    const w = world({ design: CHANGED_TEXT });
    const before = treeOf(w.work);
    for (const words of [[FOLDER, "--yes"], [FOLDER, "--apply", "--now"], [FOLDER, "reel"], [], ["--apply"]]) {
      const r = await on(w.t.ctx.deps, "restyle", ...words);
      assert.deepEqual([r.code, r.said], [2, [HELP]], words.join(" "));
    }
    assert.deepEqual(treeOf(w.work), before);
    w.t.done();
  });
});

describe("node edit.js restyle, for a planned video's project", () => {
  const TITLE = "Why SKUs sink you";
  const PLAN_FOLDER = "2026-11-04 Why SKUs sink you (Mac Studio)";
  /** A HeyGen explainer planned on this Mac, its package set, and (with `made`) its project made by `app` before its voice, on `on`. */
  function planWorld({ made = true, on: where = "Mac Studio" } = {}) {
    const t = setup();
    writeSettings(t.home, { app: "hyperframes" });
    putDesign(t.root, CHANGED_TEXT);
    const planned = newPlannedEpisode({ id: "e-20261104-4aa9c2", machine: "Mac Studio", at: AT, title: TITLE, route: "explainer", voice: "heygen", writer: { commit: "c709b57", on: "Mac Studio" } });
    const record = { ...planned, rev: 1, planned: { ...planned.planned, set: AT, lines: ["Too many SKUs will sink a small shop."], ...(made ? { project: { name: TITLE, madeAt: AT, on: where, opened: [] } } : {}) } };
    const folder = join(t.root, "Episodes", PLAN_FOLDER);
    mkdirSync(join(folder, "record"), { recursive: true });
    writeFileSync(recordFile(folder, 1), recordText(record));
    const dir = join(episodeWork(t.home, PLAN_FOLDER), TITLE);
    if (made && where === "Mac Studio") madeWith(dir, FIXTURE);
    return { t, dir };
  }
  it("brings the plan's project up, by its title, with or without the word explainer", async () => {
    const { t, dir } = planWorld();
    const before = treeOf(dir);
    assert.deepEqual((await on(t.ctx.deps, "restyle", TITLE)).said, [WOULD(`"${TITLE}"`)]);
    const r = await on(t.ctx.deps, "restyle", TITLE, "explainer", "--apply");
    assert.deepEqual([r.code, r.said], [0, [DONE(`"${TITLE}"`)]]);
    assert.deepEqual(changedIn(before, treeOf(dir)), ["brimm/design.md", "brimm/style-change.md"]);
    t.done();
  });
  it("refuses a plan's Reel, a plan with no project yet, and a project on another Mac, in one line each", async () => {
    const made = planWorld();
    assert.deepEqual(Object.values(await on(made.t.ctx.deps, "restyle", TITLE, "reel", "2")).slice(0, 2), [1, [`"${TITLE}" is a planned video, and it isn't made from its footage yet.`]]);
    made.t.done();
    const none = planWorld({ made: false });
    assert.deepEqual(Object.values(await on(none.t.ctx.deps, "restyle", TITLE, "--apply")).slice(0, 2), [1, [`"${TITLE}" has no HyperFrames project yet, so there is nothing to bring up to the new style.`]]);
    none.t.done();
    const away = planWorld({ on: "MacBook" });
    assert.deepEqual(Object.values(await on(away.t.ctx.deps, "restyle", TITLE, "--apply")).slice(0, 2), [1, [`The HyperFrames project of "${TITLE}" is on the MacBook. Carry on there.`]]);
    away.t.done();
  });
});

describe("node edit.js restyle finds a part's project as refs use does (the review of Task 5, 2)", () => {
  const EDIT = readFileSync(new URL("../edit.js", import.meta.url), "utf8");
  /** The text of edit.js's function `name`, from its head to its closing brace at the start of a line. */
  const bodyOf = (name) => {
    const at = EDIT.search(new RegExp(`^(?:async )?function ${name}\\(`, "m"));
    assert.ok(at !== -1, `edit.js has function ${name}`);
    return EDIT.slice(at, EDIT.indexOf("\n}\n", at));
  };
  it("by one lookup, edit.js partProject, which both call: neither looks a part's project up itself, and the session-clip rule is asked in one place", () => {
    bodyOf("partProject");
    for (const name of ["refs", "restyleProject"]) {
      const body = bodyOf(name);
      assert.ok(body.includes("partProject("), `${name} finds the part's project by partProject`);
      for (const own of ["finishedHasNoProject(", "NO_REELS", "reelKitEdit(", "queuedFor(", "projectOnAnotherMac(", "clipWords(", "clipTrouble(", "byReelKit(", "reelWhy("]) {
        assert.ok(!body.includes(own), `${name} looks the project up itself (${own}), where partProject does`);
      }
    }
    assert.equal(EDIT.match(/\bclipTrouble\(/g).length, 1, "edit.js asks whether a project is a session clip's folder in one place");
  });
  it("says what refs use says of a video her editor finished, an iPhone clip's Reel, a Mac not set up, a project on another Mac and a Reel the episode does not have", async () => {
    const away = [project("main", MAIN_PROJECT, { on: "MacBook" }), project("reel 2", REEL_PROJECT, { on: "MacBook" })];
    const cases = [
      [{ record: { ...RAW, kind: "finished" }, projects: [] }, [], `${NAME} was finished by your editor, so it has no HyperFrames project: a finished video is not edited in HyperFrames.`],
      [{ record: { ...RAW, kind: "short video" }, projects: [project("main", MAIN_PROJECT)] }, ["reel", "2"], "A short video has no Reels."],
      [{ set: false }, [], NOT_SET_UP],
      [{ projects: away }, [], `The HyperFrames project of ${NAME} is on the MacBook. Carry on there.`],
      [{ projects: away }, ["reel", "2"], `The HyperFrames project of Reel 2 of ${NAME} is on the MacBook. Carry on there.`],
      [{}, ["reel", "9"], /^There is no Reel 9\. The Reels are \d+(?:, \d+)*\.$/]
    ];
    for (const [{ set = true, ...over }, part, line] of cases) {
      const w = world({ design: CHANGED_TEXT, ...over });
      if (!set) writeSettings(w.t.home, {}, ["app"]);
      const restyled = await on(w.t.ctx.deps, "restyle", FOLDER, ...part, "--apply");
      const referred = await on(w.t.ctx.deps, "refs", "use", FOLDER, "blue carousel", ...part);
      assert.equal(restyled.code, 1, restyled.text);
      assert.equal(restyled.said.length, 1, restyled.text);
      if (line instanceof RegExp) assert.match(restyled.said[0], line);
      else assert.equal(restyled.said[0], line);
      assert.deepEqual([referred.code, referred.said], [1, restyled.said], part.join(" ") || "main");
      w.t.done();
    }
  });
  it("says in its own words that a project the record gives a session clip's folder is not as it was made, and writes nothing in that folder", async () => {
    const CLIP = "Session clip 1 3fa9c1";
    const w = world({ design: CHANGED_TEXT, projects: [project("main", CLIP), project("clip 1", CLIP)] });
    const before = treeOf(join(w.work, CLIP));
    for (const words of [[FOLDER], [FOLDER, "--apply"]]) {
      const r = await on(w.t.ctx.deps, "restyle", ...words);
      assert.deepEqual([r.code, r.said], [1, [`The folder for ${NAME} on this Mac is not as it was made, so nothing was changed. Ask Jason.`]], words.join(" "));
    }
    // refs use refuses the same folder, in app's words.
    assert.deepEqual((await on(w.t.ctx.deps, "refs", "use", FOLDER, "blue carousel")).said, [`The folder for ${NAME} on this Mac is not as it was made, so it wasn't opened. Ask Jason.`]);
    assert.deepEqual(treeOf(join(w.work, CLIP)), before);
    w.t.done();
  });
  it("points a Reel whose Reel Kit edit waits in the queue to carrying her style over, in one line, and writes nothing", async () => {
    const w = world({ design: CHANGED_TEXT });
    mkdirSync(dirname(queueFile(w.t.home)), { recursive: true });
    writeFileSync(queueFile(w.t.home), JSON.stringify({ jobs: [{ episode: ID, key: "reel 2", version: 1, mode: "lofi", job: "j-1", at: AT, pid: 4242 }] }));
    const before = treeOf(w.work);
    const queued = { ...w.t.ctx.deps, alive: (pid) => pid === 4242 };
    const r = await on(queued, "restyle", FOLDER, "reel", "2", "--apply");
    assert.deepEqual([r.code, r.said], [1, [REEL_KIT(`Reel 2 of ${NAME}`)]]);
    // The main video, which has no job waiting, is brought up as ever.
    assert.deepEqual((await on(queued, "restyle", FOLDER)).said, [WOULD(NAME)]);
    assert.deepEqual(treeOf(w.work), before);
    w.t.done();
  });
});

describe("restyle in the help, the README and her skills", () => {
  const README = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const SKILLS = ["SKILL.md", "SKILL-open.md"].map((name) => [name, readFileSync(new URL(`../studio/${name}`, import.meta.url), "utf8")]);
  it("is in the help, with its parts and --apply", () => {
    assert.ok(HELP.includes('  node edit.js restyle "<episode>" [main | reel <n> | explainer] [--apply]\n'), HELP);
  });
  it("has a row in the README's table of commands", () => {
    const rows = README.split("\n").filter((line) => line.startsWith('| `restyle "<episode>"'));
    assert.equal(rows.length, 1);
    for (const words of ["`--apply`", "`brimm/style-change.md`", "`brimm/brand-before.md`", "`index.html`", "last good copy"]) assert.ok(rows[0].includes(words), words);
  });
  it("is run by both skills without --apply first, then on her yes as the same command with it, a Reel's with its Reel, and a Reel Kit edit is offered Carry my style over", () => {
    for (const [name, text] of SKILLS) {
      const rows = text.split("\n").filter((line) => line.startsWith("|") && line.includes('`restyle "<episode>"`'));
      assert.equal(rows.length, 1, name);
      const [row] = rows;
      // The project brought up is the one she was told of: a Reel's preview is followed by that Reel's --apply, never the main video's (the review of Task 5, 1).
      for (const words of ["new style", '`restyle "<episode>" reel 2` for a Reel', "it changes nothing; tell her what it says", "on her yes run the same command with `--apply`", '`restyle "<episode>" reel 2 --apply` for a Reel', "tell her its line as said", '"Carry my style over"']) assert.ok(row.includes(words), `${name}: ${words}\n${row}`);
    }
    assert.equal(SKILLS[0][1].split("\n").find((line) => line.includes('`restyle "<episode>"`')), SKILLS[1][1].split("\n").find((line) => line.includes('`restyle "<episode>"`')));
  });
});

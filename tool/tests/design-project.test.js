// A new project takes its style from the design file (spec 2026-12-15-style-from-design-file-design, "What a new project gets"; plan
// Task 4). projectFiles writes the design that passed, byte for byte, as brimm/design.md, and Studio's own rules for video as
// brimm/brand.md, by the colours' jobs and with no colour value but the shadow worked out from the design's `text`; assets/fonts/ holds
// the files of the (family, weight) pairs the design's typography names that Studio carries; the page's ground is the design's
// `background` and its headings are in the design's `headline` typeface; and the notes name the style the project was made with. A Reel Kit
// edit's notes are the one place the design file does not reach: they name the design built into Studio. Each design here is
// DESIGN-2026.md as of 15 Dec 2026 (the fixture) with a line or two changed, read by design-store.js currentDesign from a home and a
// Dropbox of the test's own, as a Mac reads it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { rgba } from "../design-file.js";
import { currentDesign } from "../design-store.js";
import { HELD_FONTS, fontsFor, projectFiles, sharedRules, styleStamp } from "../project.js";
import { reelKitNotes } from "../reel-kit-project.js";
import { BUILT_IN_DESIGN } from "./designs.js";

const fixture = readFileSync(new URL("./fixtures/design/DESIGN-2026.md", import.meta.url), "utf8");
const builtInBytes = readFileSync(new URL("../brand/design-builtin.md", import.meta.url));
const GUIDANCE = readFileSync(new URL("./fixtures/hyperframes-0.8.208/init/CLAUDE.md", import.meta.url), "utf8");
const CLI = "/Users/sallie/BRIMM Video Work/.toolchain/hyperframes-0.8.208/node_modules/hyperframes/bin/hyperframes.mjs";

/** `text` with its one line that is `from`, whole, made `to`. */
function swapped(text, from, to) {
  const lines = text.split("\n");
  assert.equal(lines.filter((line) => line === from).length, 1, `the design has one line ${from}`);
  return lines.map((line) => (line === from ? to : line)).join("\n");
}
/** `text` with the typography style `style`'s `key` made `value`, as the front matter writes it (`    fontFamily: Josefin Sans`). */
function restyled(text, style, key, value) {
  const lines = text.split("\n");
  const at = lines.indexOf(`  ${style}:`, lines.indexOf("typography:"));
  assert.ok(at > 0, `the design has the style ${style}`);
  let end = at + 1;
  while (end < lines.length && lines[end].startsWith("    ")) end += 1;
  const found = lines.slice(at + 1, end).findIndex((line) => line.startsWith(`    ${key}:`));
  assert.ok(found >= 0, `the style ${style} has a ${key}`);
  lines[at + 1 + found] = `    ${key}: ${value}`;
  return lines.join("\n");
}

/** The fixture with a warmer ground (`background` #FFFAF0), another colour for words (`text` #2B2D42), and headlines in Josefin Sans
    Medium (`headline` Josefin Sans 500) in place of Bodoni Moda Medium. */
const WARMER = restyled(swapped(swapped(fixture, '  background: "#F4EFE6"', '  background: "#FFFAF0"'), '  text: "#173B32"', '  text: "#2B2D42"'), "headline", "fontFamily", "Josefin Sans");
/** The fixture with headlines in Playfair Display, a family Studio does not carry, and the design's own stack for it in its prose. */
const PLAYFAIR = restyled(fixture, "headline", "fontFamily", "Playfair Display").replace("Font stacks: ", "Font stacks: `'Playfair Display', 'Didot', Georgia, serif`, ");

/** A home and a Dropbox of their own, with the design file where the settings name it by default (settings.js designFileOf): DESIGN-2026.md
    in BRIMM Marketing Assets › 2026 BRIMM design, beside BRIMM Video. */
function world() {
  const base = mkdtempSync(join(tmpdir(), "brimm-design-project-"));
  const home = join(base, "home");
  const root = join(base, "Dropbox", "The BRIMM DB", "BRIMM Video");
  const file = join(base, "Dropbox", "The BRIMM DB", "BRIMM Marketing Assets", "2026 BRIMM design", "DESIGN-2026.md");
  mkdirSync(home, { recursive: true });
  mkdirSync(root, { recursive: true });
  const settings = { machine: "Mac Studio", root };
  return {
    file,
    put(text) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    },
    current: () => currentDesign({ settings, home }),
    done: () => rmSync(base, { recursive: true, force: true })
  };
}
/** The design `text` as currentDesign reads it from a Mac's design file; it passes the check. */
function designOf(text) {
  const w = world();
  try {
    w.put(text);
    const design = w.current();
    assert.equal(design.source, "file");
    assert.equal(design.line, "");
    return design;
  } finally {
    w.done();
  }
}

const WORDS = [{ w: "Know", start: 0.5, end: 0.8 }, { w: "your", start: 0.8, end: 1.0 }, { w: "costs.", start: 1.0, end: 1.6 }];
/** A wide main video's project input, made with `design`. */
const main = (design, over = {}) => ({
  kind: "main", name: "Pricing talk", part: "main", id: "2026-12-15-mac-studio-3fa9c1", facts: { seconds: 6, fps: 30, width: 1920, height: 1080, bytes: 4830125 },
  words: WORDS, spellings: [], plan: null, reels: [], guidance: GUIDANCE, video: "/Users/sallie/BRIMM Video Work/E/working copy/k.mp4", cli: CLI, logos: [],
  createdAt: "2026-12-15T15:00:00.000Z", design, ...over
});
/** A planned script's project before its recording: its page is the script's, on the ground. */
const script = (design) => main(design, { video: undefined, words: [] });
/** An explainer in a HeyGen voice: its page is the explainer's, on the ground. */
const explainer = (design) => main(design, { short: true, words: [], video: undefined, facts: { seconds: 12, width: 1080, height: 1920, fps: 30 }, explainer: { voice: "heygen", teleprompter: "Know your costs.\n" } });

/** The rule a page sets its h1, h2 and h3 by. */
const headings = (html) => html.match(/ {6}h1,\n {6}h2,\n {6}h3 \{\n[^}]*\}/)[0];
/** The font files a project holds, in its order. */
const fontFiles = (files) => [...files.keys()].filter((path) => path.startsWith("assets/fonts/")).sort();

describe("a new project takes its style from the design file", () => {
  const design = designOf(WARMER);

  it("holds the design as brimm/design.md, byte for byte, and Studio's rules for video as brimm/brand.md, naming design.md and no colour by its value", () => {
    const files = projectFiles(main(design));
    assert.deepEqual(Buffer.from(files.get("brimm/design.md"), "utf8"), Buffer.from(WARMER, "utf8"));
    const brand = files.get("brimm/brand.md");
    assert.ok(brand.includes("design.md"), "brand.md names design.md");
    assert.doesNotMatch(brand, /#[0-9A-Fa-f]{6}\b/, "brand.md gives no colour as #RRGGBB");
    assert.doesNotMatch(brand, /\{\{|\}\}/, "brand.md has nothing left to fill in");
    for (const name of ["Evergreen", "Cream", "Lavender", "Plum", "Pine", "Sage", "Lilac", "Peach"]) assert.doesNotMatch(brand, new RegExp(`\\b${name}\\b`), `brand.md goes by jobs, not ${name}`);
  });

  it("sets the page's ground to the design's background and its headings in the design's headline typeface", () => {
    for (const input of [script(design), explainer(design)]) {
      const html = projectFiles(input).get("index.html");
      assert.match(html, /background: #FFFAF0;/, input.explainer ? "the explainer's page" : "the script's page");
      assert.doesNotMatch(html, /#F4EFE6/i);
    }
    for (const input of [main(design), script(design), explainer(design)]) {
      const rule = headings(projectFiles(input).get("index.html"));
      assert.match(rule, /font-family: "Josefin Sans", sans-serif;/);
      assert.match(rule, /font-weight: 500;/);
      assert.doesNotMatch(rule, /Bodoni Moda/);
    }
  });

  it("holds in assets/fonts/ exactly the files fontsFor gives for the design's typography, and declares each on the page", () => {
    const { fonts } = fontsFor(design.data);
    for (const input of [main(design), script(design), explainer(design)]) {
      const files = projectFiles(input);
      assert.deepEqual(fontFiles(files), fonts.map((font) => `assets/fonts/${font.file}`).sort());
      const html = files.get("index.html");
      for (const font of fonts) assert.ok(html.includes(`url("assets/fonts/${font.file}")`), font.file);
      assert.equal((html.match(/@font-face/g) ?? []).length, fonts.length);
    }
    // Headlines in Josefin Sans leave Bodoni Moda Medium to no style: its file is not carried into the project.
    assert.ok(!fonts.some((font) => font.file === "BodoniModa-normal-500.ttf"));
    assert.ok(fonts.some((font) => font.file === "josefin-sans-latin-500-normal.woff2"));
  });

  it("names the style the project was made with in its notes: the design's name and its short hash", () => {
    const stamp = styleStamp(design);
    assert.equal(stamp, `DESIGN-2026.md ${design.sha256.slice(0, 8)}`);
    const files = projectFiles(main(design));
    assert.ok(files.get("CLAUDE.md").includes(stamp));
    assert.equal(files.get("AGENTS.md"), files.get("CLAUDE.md"));
    assert.ok(files.get("CLAUDE.md").includes("brimm/design.md"));
    assert.ok(files.get("CLAUDE.md").includes("brimm/brand.md"));
  });

  it("works out the soft shadow over a picture from the design's text colour, at 45%", () => {
    const brand = projectFiles(main(design)).get("brimm/brand.md");
    assert.equal(rgba("#2B2D42", 0.45), "rgba(43, 45, 66, 0.45)");
    assert.ok(brand.includes(rgba(design.data.colors.text, 0.45)), "the shadow is the design's text colour at 45%");
    assert.ok(!brand.includes("rgba(23, 59, 50, 0.45)"), "not the built-in copy's");
    assert.ok(projectFiles(main(BUILT_IN_DESIGN)).get("brimm/brand.md").includes("rgba(23, 59, 50, 0.45)"));
  });
});

describe("a design naming a typeface Studio does not carry", () => {
  const design = designOf(PLAYFAIR);
  const notes = projectFiles(main(design)).get("CLAUDE.md");

  it("puts one line in the notes, saying what the page falls back to: the design's own stack for it, under the brand rule that names it", () => {
    const lines = notes.split("\n");
    const said = lines.filter((line) => line.includes("Playfair Display is not carried"));
    assert.deepEqual(said, ["  - Playfair Display is not carried by Studio: the page falls back to Didot, Georgia, serif."]);
    const brand = lines.findIndex((line) => line.startsWith("- **The brand.**"));
    assert.match(lines[brand], /Playfair Display for headlines/);
    assert.equal(lines[brand + 1], said[0]);
  });
  it("sets the headings in that stack, with no file for the family", () => {
    const files = projectFiles(main(design));
    assert.match(headings(files.get("index.html")), /font-family: "Didot", Georgia, serif;/);
    assert.ok(!fontFiles(files).some((file) => /playfair/i.test(file)));
    assert.deepEqual(fontsFor(design.data).fonts.map((font) => font.family).filter((family) => family === "Playfair Display"), []);
  });
});

describe("the design a project is made with when the file cannot be read", () => {
  it("is this Mac's last good copy, and the project is made all the same, with the copy's bytes and stamp", () => {
    const w = world();
    try {
      w.put(WARMER);
      const first = w.current();
      assert.equal(first.source, "file");
      rmSync(w.file);
      const held = w.current();
      assert.equal(held.source, "last-good");
      assert.notEqual(held.line, "");
      const files = projectFiles(main(held));
      assert.equal(files.get("brimm/design.md"), WARMER);
      assert.ok(files.get("CLAUDE.md").includes(styleStamp(first)));
      assert.match(files.get("brimm/brand.md"), /rgba\(43, 45, 66, 0\.45\)/);
    } finally {
      w.done();
    }
  });
  it("is the copy built into Studio on a Mac with none, and its project is the brand's version 2.0 as Studio carried it", () => {
    assert.equal(BUILT_IN_DESIGN.source, "built-in");
    const files = projectFiles(main(BUILT_IN_DESIGN));
    assert.deepEqual(Buffer.from(files.get("brimm/design.md"), "utf8"), builtInBytes);
    assert.deepEqual(fontFiles(files), HELD_FONTS.map((font) => `assets/fonts/${font.file}`).sort());
    assert.match(headings(projectFiles(script(BUILT_IN_DESIGN)).get("index.html")), /font-family: "Bodoni Moda", Georgia, serif;/);
    assert.match(projectFiles(script(BUILT_IN_DESIGN)).get("index.html"), /background: #F4EFE6;/);
  });
  it("must be given: a project without a design is refused, in words that say so", () => {
    assert.throws(() => projectFiles(main(undefined)), /design/);
    assert.throws(() => projectFiles(main({ text: "x" })), /design/);
  });
});

describe("fontsFor: the files a design's typography takes, and what falls back", () => {
  it("takes every file Studio carries for the built-in design, in HELD_FONTS' order, and notes the italic it has no file for", () => {
    assert.deepEqual(HELD_FONTS.map(({ family, weight, style }) => `${family} ${weight} ${style}`), [
      "Bodoni Moda 400 normal", "Bodoni Moda 500 normal", "Bodoni Moda 600 normal",
      "Josefin Sans 300 normal", "Josefin Sans 400 normal", "Josefin Sans 500 normal",
      "Allison 400 normal"
    ]);
    const { fonts, notes } = fontsFor(BUILT_IN_DESIGN.data);
    assert.deepEqual(fonts, [...HELD_FONTS]);
    assert.equal(notes.length, 1);
    assert.match(notes[0], /^Bodoni Moda italic is not carried by Studio/);
  });
  it("takes the nearest weight Studio holds of a family for a weight it lacks, and says so once", () => {
    const heavier = restyled(restyled(fixture, "label", "fontWeight", "600"), "button", "fontWeight", "600");
    const { fonts, notes } = fontsFor(designOf(heavier).data);
    assert.ok(fonts.some((font) => font.file === "josefin-sans-latin-500-normal.woff2"));
    assert.deepEqual(notes.filter((note) => note.startsWith("Josefin Sans 600")), ["Josefin Sans 600 is not carried by Studio: the page uses its nearest weight, 500."]);
  });
  it("knows a carried family whatever its case, and writes it on the page as Studio spells it", () => {
    const lower = fixture.replaceAll("    fontFamily: Bodoni Moda\n", "    fontFamily: bodoni moda\n");
    assert.notEqual(lower, fixture);
    const design = designOf(lower);
    const { fonts, notes } = fontsFor(design.data, design.body);
    assert.deepEqual(fonts.filter((font) => font.family === "Bodoni Moda").map((font) => font.weight), [400, 500, 600]);
    assert.ok(!notes.some((note) => /not carried by Studio: the page falls back/.test(note)), notes.join("\n"));
    const html = projectFiles(main(design)).get("index.html");
    assert.match(headings(html), /font-family: "Bodoni Moda", Georgia, serif;/);
    assert.doesNotMatch(html, /bodoni moda/);
  });

  it("takes no file for a family Studio does not carry, and falls back to the generic family when the design gives no stack for it", () => {
    const { fonts, notes } = fontsFor(designOf(restyled(fixture, "lead", "fontFamily", "Inter")).data);
    assert.ok(!fonts.some((font) => font.family === "Inter"));
    assert.ok(notes.includes("Inter is not carried by Studio: the page falls back to sans-serif."), notes.join("\n"));
  });
});

describe("a Reel Kit edit's notes, whose look is her own Reel Kit style", () => {
  // A Reel Kit edit is made with Sallie's own Reel Kit style, which takes a new design only through "Carry my style over" and may name only
  // the families Studio carries (spec decisions 5 and 8; reel-kit-style.js packFault). Its notes are written again at each open, so the
  // design file's typefaces there would change an edit already made without anyone asking: they name the design built into Studio.
  const edit = { key: "reel 2", name: "Pricing talk, Reel 2, hi-fi", mode: "hifi", version: 1 };
  const brandOf = (notes) => notes.split("\n").find((line) => line.startsWith("- **The brand.**"));

  it("name the typefaces of the design built into Studio, whatever design they are handed", () => {
    const design = designOf(WARMER);
    assert.match(brandOf(projectFiles(main(design)).get("CLAUDE.md")), /Josefin Sans for headlines/, "a new project of Studio's takes the file's");
    assert.equal(brandOf(reelKitNotes(edit)), "- **The brand.** The BRIMM's colours, Bodoni Moda for headlines, Josefin Sans for other words and Allison for an accent. Bodoni Moda is never set below 20px. The name on screen is Sallie Ogden.");
    assert.equal(reelKitNotes({ ...edit, design }), reelKitNotes(edit));
    assert.equal(sharedRules([], design), sharedRules());
  });
});

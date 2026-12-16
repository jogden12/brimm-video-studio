// Reel Kit's starting style held to the design file at each release (spec 2026-12-15-style-from-design-file-design, "What Jason
// decided" and "What a new project gets"; plan Task 8). tool/design-sync.js checks the starting style's style.json against the design
// file this Mac's settings name, read fresh, by the colours' jobs (reel-kit-style.js BRAND_KEYS) and the design's typefaces, never by the
// palette's names; and `patch` writes the design file's colours into style.json and STYLE.md's colour lines. Each test makes a home, a
// Dropbox and a copy of the starting style's style.json and STYLE.md of its own in the temp folder: tool/brand/reel-kit is only ever read,
// and no test reads a real home. The fixture (tests/fixtures/design/DESIGN-2026.md, the same bytes as the copy built into Studio) is the
// design the shipped starting style (brand 2.0) is in step with: when the design file changes, both change in one pull request.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readDesign } from "../design-file.js";
import { designFolder } from "../design-store.js";
import { BY_HAND, STYLE_JOBS, startingStyleFaults } from "../design-sync.js";
import { BRAND_KEYS, SHIPPED_PACK, brandColours } from "../reel-kit-style.js";
import { writeSettings } from "../settings.js";
import { DESIGN_FIXTURE, putDesign } from "./designs.js";

const DESIGN_SYNC = fileURLToPath(new URL("../design-sync.js", import.meta.url));
const CHECKOUT = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const fixture = readFileSync(DESIGN_FIXTURE, "utf8");
const SHIPPED_STYLE = readFileSync(join(SHIPPED_PACK, "style.json"), "utf8");
const SHIPPED_MD = readFileSync(join(SHIPPED_PACK, "STYLE.md"), "utf8");

/** The front matter of a design file's text, which must pass Studio's check. */
function dataOf(text) {
  const read = readDesign(text);
  assert.deepEqual(read.faults, [], "the design passes Studio's check");
  return read.data;
}
/** The fixture with the one line that is `from`, whole, made `to` (no line when `to` is null). */
function edited(from, to, text = fixture) {
  const lines = text.split("\n");
  assert.equal(lines.filter((line) => line === from).length, 1, `the design has one line ${from}`);
  return lines.flatMap((line) => (line !== from ? [line] : to === null ? [] : [to])).join("\n");
}
/** A design file that passes, with another accent than the fixture's. */
const deeper = edited('  accent: "#B9A6D8"', '  accent: "#A08CC8"');
/** A design file that fails Studio's check: it has no accent. */
const noAccent = edited('  accent: "#B9A6D8"', null);
/** The fixture with its palette renamed, in its colors and in its palette table: the jobs keep their colours. */
const renamed = [["cream", "ivory"], ["evergreen", "forest"], ["lavender", "iris"], ["plum", "damson"]].reduce(
  (text, [from, to]) => text.replaceAll(`  ${from}: "`, `  ${to}: "`).replaceAll(`| ${from[0].toUpperCase()}${from.slice(1)} |`, `| ${to[0].toUpperCase()}${to.slice(1)} |`),
  fixture,
);
/** The fixture with each of the five jobs Reel Kit's brand colours take given another colour. */
const allNew = [
  ['  background: "#F4EFE6"', '  background: "#FAF7F2"'],
  ['  primary: "#173B32"', '  primary: "#102A24"'],
  ['  text: "#173B32"', '  text: "#0F2A23"'],
  ['  accent: "#B9A6D8"', '  accent: "#A08CC8"'],
  ['  text-accent: "#675A7C"', '  text-accent: "#5A4E6E"'],
].reduce((text, [from, to]) => edited(from, to, text), fixture);
/** The fixture with its primary and its text given other colours: every colour of the starting style that takes either job changes. */
const darker = [
  ['  primary: "#173B32"', '  primary: "#102A24"'],
  ['  text: "#173B32"', '  text: "#0F2A23"'],
].reduce((text, [from, to]) => edited(from, to, text), fixture);
/** What check says of the colours that take the primary and the text, with `darker`: each one, in style.json's order. */
const DARKER_FAULTS = [
  "Reel Kit's starting style has dark #173B32, and the design file's primary is #102A24.",
  "Reel Kit's starting style has ink #173B32, and the design file's text is #0F2A23.",
  "Reel Kit's starting style has positive_on_light #173B32, and the design file's text is #0F2A23.",
  "Reel Kit's starting style has caption_box rgba(23,59,50,.92), and the design file's primary is #102A24, so it should be rgba(16,42,36,.92).",
  "Reel Kit's starting style has textbox_ink #173B32, and the design file's text is #0F2A23.",
];
/** The fixture whose type has no Bodoni Moda: Playfair Display in its place. */
const noBodoni = fixture.replaceAll("fontFamily: Bodoni Moda", "fontFamily: Playfair Display");

/** What check says when the starting style is in step: the colours set by hand, which the design file gives no job, by name. */
const IN_STEP = "Reel Kit's starting style is in step with the design file. Not checked, as they are set by hand: negative, positive, series[1] and series[2].";
/** What check says last when the starting style's colours are out of step, and nothing else is. */
const RUN_PATCH = "To bring it into step, run node tool/design-sync.js patch in a worktree, then remake brand.css and the board, as docs/setup/studio-app.md says.";
/** What patch says last, once it has written colours: brand.css and the board are Reel Kit's own tools' to make. */
const REMAKE =
  "brand.css and the board must now be remade from it with the Reel Kit worker's style job (Studio's offline style.py, reel-kit-worker-tools.js styleWrapperOf, then board.py --pack) on a working copy, as docs/setup/studio-app.md says.";

/** A home with this Mac's settings, a Dropbox whose BRIMM Video is their root, and a copy of the starting style's style.json and STYLE.md
    (`pack`). The design file is put by the test (putDesign), where the settings find it. */
function world({ settings = true, checkout = CHECKOUT } = {}) {
  const base = mkdtempSync(join(tmpdir(), "brimm-design-sync-"));
  const home = join(base, "home");
  const root = join(base, "Dropbox", "The BRIMM DB", "BRIMM Video");
  const pack = join(base, "pack");
  mkdirSync(home, { recursive: true });
  mkdirSync(root, { recursive: true });
  mkdirSync(pack);
  if (settings) writeSettings(home, { machine: "Mac Studio", root, checkout: typeof checkout === "function" ? checkout(base) : checkout });
  for (const name of ["style.json", "STYLE.md"]) copyFileSync(join(SHIPPED_PACK, name), join(pack, name));
  return {
    base,
    home,
    root,
    pack,
    style: join(pack, "style.json"),
    /** `node tool/design-sync.js <words>` on this Mac: { status, lines, stderr }. */
    run: (...words) => {
      const r = spawnSync(process.execPath, [DESIGN_SYNC, ...words], { encoding: "utf8", env: { HOME: home, BRIMM_VIDEO_HOME: home } });
      return { status: r.status, lines: r.stdout.split("\n").filter((line, i, all) => !(i === all.length - 1 && line === "")), stderr: r.stderr };
    },
    read: (name) => readFileSync(join(pack, name), "utf8"),
  };
}
/** Run `test` in a world of its own, which is taken away after. */
function inWorld(test, options) {
  const w = world(options);
  try {
    return test(w);
  } finally {
    rmSync(w.base, { recursive: true, force: true });
  }
}

describe("Reel Kit's brand colours, by the design's jobs", () => {
  it("gives each brand colour of style.json its job, and reads the colours from the design's colors, never by the palette's names", () => {
    assert.deepEqual(BRAND_KEYS, { light: "background", dark: "primary", ink: "text", accent: "accent", accent_on_light: "text-accent" });
    const brand = { light: "#F4EFE6", dark: "#173B32", ink: "#173B32", accent: "#B9A6D8", accent_on_light: "#675A7C" };
    assert.deepEqual(brandColours(dataOf(fixture)), brand);
    // A design file that renames its colours gives the same colours to the same jobs.
    assert.ok(!/\bcream:|\| Cream \|/.test(renamed), "the palette is renamed");
    assert.deepEqual(brandColours(dataOf(renamed)), brand);
    // Each colour is given in capitals, as style.json holds it.
    assert.equal(brandColours(dataOf(edited('  background: "#F4EFE6"', '  background: "#faf7f2"'))).light, "#FAF7F2");
  });
});

describe("Every colour of the starting style, by its job", () => {
  it("gives each colour of the shipped style.json a job in the design file, or names it as set by hand, never both", () => {
    const colors = JSON.parse(SHIPPED_STYLE).colors;
    const slots = Object.entries(colors).flatMap(([key, value]) => (Array.isArray(value) ? value.map((_, i) => `${key}[${i}]`) : [key]));
    assert.deepEqual(BY_HAND, ["negative", "positive", "series[1]", "series[2]"]);
    assert.deepEqual([...slots].sort(), [...Object.keys(STYLE_JOBS), ...BY_HAND].sort(), "each colour is in one list or the other");
    assert.ok(!BY_HAND.some((slot) => slot in STYLE_JOBS), "none is in both");
    // The brand colours keep the jobs Reel Kit's style is read by.
    for (const [key, job] of Object.entries(BRAND_KEYS)) assert.equal(STYLE_JOBS[key].job, job, key);
    // The copies of the same colours: the caption box at .92 and its dim words at .45, the text box, the muted words, the lines, the
    // figures on light grounds, and the first colour of series.
    assert.deepEqual(STYLE_JOBS.caption_box, { job: "primary", alpha: ".92" });
    assert.deepEqual(STYLE_JOBS.caption_dim, { job: "text-dark", alpha: ".45" });
    assert.deepEqual(
      Object.fromEntries(Object.entries(STYLE_JOBS).map(([slot, { job }]) => [slot, job])),
      {
        light: "background", dark: "primary", ink: "text", muted_light: "text-muted", muted_dark: "text-muted-dark", hair_light: "line",
        hair_dark: "line-dark", accent: "accent", accent_on_light: "text-accent", negative_on_light: "text-muted", positive_on_light: "text",
        "series[0]": "accent", caption_box: "primary", caption_ink: "text-dark", caption_dim: "text-dark", textbox_bg: "background", textbox_ink: "text",
      },
    );
  });
});

describe("startingStyleFaults", () => {
  it("finds nothing out of step in the shipped starting style (brand 2.0) and the fixture design, or a design that renames its colours", () => {
    assert.deepEqual(startingStyleFaults(dataOf(fixture), JSON.parse(SHIPPED_STYLE)), []);
    assert.deepEqual(startingStyleFaults(dataOf(renamed), JSON.parse(SHIPPED_STYLE)), []);
  });

  it("names each colour that takes the job that differs: the fixture with another accent gives accent and series[0]", () => {
    assert.deepEqual(startingStyleFaults(dataOf(deeper), JSON.parse(SHIPPED_STYLE)), [
      "Reel Kit's starting style has accent #B9A6D8, and the design file's accent is #A08CC8.",
      "Reel Kit's starting style has series[0] #B9A6D8, and the design file's accent is #A08CC8.",
    ]);
  });

  it("finds every colour that takes the primary or the text out of step when the design changes them, the caption box at its alpha", () => {
    assert.deepEqual(startingStyleFaults(dataOf(darker), JSON.parse(SHIPPED_STYLE)), DARKER_FAULTS);
  });

  it("names a colour that has no job and is not set by hand, so no new colour passes unchecked", () => {
    const style = JSON.parse(SHIPPED_STYLE);
    style.colors.glow = "#FFEE00";
    style.colors.series.push("#000000");
    // In style.json's order: series comes before glow, which was added last.
    assert.deepEqual(startingStyleFaults(dataOf(fixture), style), [
      "Reel Kit's starting style has a colour, series[3], that has no job in the design file and is not in design-sync.js's list of colours set by hand: give it one or the other.",
      "Reel Kit's starting style has a colour, glow, that has no job in the design file and is not in design-sync.js's list of colours set by hand: give it one or the other.",
    ]);
  });

  it("goes by each colour's job, never by its value: each slot of STYLE_JOBS is held to its own job's colour", () => {
    const shipped = JSON.parse(SHIPPED_STYLE).colors;
    const valueAt = (slot) => {
      const [, key, i] = /^([a-z_]+)(?:\[(\d+)\])?$/.exec(slot);
      return i === undefined ? shipped[key] : shipped[key][Number(i)];
    };
    for (const job of new Set(Object.values(STYLE_JOBS).map((j) => j.job))) {
      const data = dataOf(fixture);
      data.colors[job] = "#010203";
      const want = Object.entries(STYLE_JOBS).filter(([, j]) => j.job === job).map(([slot, j]) =>
        j.alpha
          ? `Reel Kit's starting style has ${slot} ${valueAt(slot)}, and the design file's ${job} is #010203, so it should be rgba(1,2,3,${j.alpha}).`
          : `Reel Kit's starting style has ${slot} ${valueAt(slot)}, and the design file's ${job} is #010203.`);
      assert.deepEqual(startingStyleFaults(data, JSON.parse(SHIPPED_STYLE)), want, job);
    }
    // An rgba colour in step whatever its spacing: its red, green and blue are the job's, and its alpha the same number.
    const spaced = JSON.parse(SHIPPED_STYLE);
    spaced.colors.caption_box = "rgba(23, 59, 50, 0.92)";
    assert.deepEqual(startingStyleFaults(dataOf(fixture), spaced), []);
    // A colour the starting style does not hold at all is out of step too.
    const style = JSON.parse(SHIPPED_STYLE);
    delete style.colors.ink;
    assert.deepEqual(startingStyleFaults(dataOf(fixture), style), ["Reel Kit's starting style has no ink, and the design file's text is #173B32."]);
    // So is one whose job the design gives no colour, which Studio's check of a design file refuses before it is ever compared.
    const data = dataOf(fixture);
    delete data.colors["text-accent"];
    assert.deepEqual(startingStyleFaults(data, JSON.parse(SHIPPED_STYLE)), [
      "The design file gives its text-accent no colour, so Reel Kit's starting style's accent_on_light cannot be held to it.",
    ]);
  });

  it("names each typeface of its fonts that the design's type does not name, once each, whatever its letter case", () => {
    const style = JSON.parse(SHIPPED_STYLE);
    style.fonts.text.family = "Comic Neue";
    style.fonts.mono.family = "Comic Neue";
    style.fonts.caption.family = "josefin sans";
    assert.deepEqual(startingStyleFaults(dataOf(fixture), style), ["Reel Kit's starting style uses the font Comic Neue, which the design file's type does not name."]);
    assert.deepEqual(startingStyleFaults(dataOf(noBodoni), JSON.parse(SHIPPED_STYLE)), [
      "Reel Kit's starting style uses the font Bodoni Moda, which the design file's type does not name.",
    ]);
  });
});

describe("node tool/design-sync.js check", () => {
  it("ends with 0 when the starting style is in step with the design file, the shipped one when none is named, and names the colours set by hand", () =>
    inWorld((w) => {
      putDesign(w.root);
      assert.deepEqual(w.run("check", w.style), { status: 0, lines: [IN_STEP], stderr: "" });
      assert.deepEqual(w.run("check"), { status: 0, lines: [IN_STEP], stderr: "" }, "tool/brand/reel-kit's own style.json");
      // Only the colours set by hand that the style holds are named; with none, nothing is said.
      const style = JSON.parse(SHIPPED_STYLE);
      delete style.colors.negative;
      style.colors.series = style.colors.series.slice(0, 1);
      writeFileSync(w.style, JSON.stringify(style));
      assert.deepEqual(w.run("check", w.style).lines, ["Reel Kit's starting style is in step with the design file. Not checked, as it is set by hand: positive."]);
      delete style.colors.positive;
      writeFileSync(w.style, JSON.stringify(style));
      assert.deepEqual(w.run("check", w.style), { status: 0, lines: [], stderr: "" });
      // The file was read fresh, and passed, so it is this Mac's last good copy now, as each read that passes makes it.
      assert.ok(existsSync(join(designFolder(w.home), "DESIGN.md")));
    }));

  it("ends with 1 and one line for each thing out of step, then what to run; after patch it ends with 0", () =>
    inWorld((w) => {
      putDesign(w.root, deeper);
      assert.deepEqual(w.run("check", w.style), {
        status: 1,
        lines: [
          "Reel Kit's starting style has accent #B9A6D8, and the design file's accent is #A08CC8.",
          "Reel Kit's starting style has series[0] #B9A6D8, and the design file's accent is #A08CC8.",
          RUN_PATCH,
        ],
        stderr: "",
      });
      assert.equal(w.run("patch", w.pack).status, 0);
      assert.deepEqual(w.run("check", w.style), { status: 0, lines: [IN_STEP], stderr: "" });
    }));

  it("fails on every colour that takes the primary or the text when the design changes them, and patch brings each into step", () =>
    inWorld((w) => {
      putDesign(w.root, darker);
      assert.deepEqual(w.run("check", w.style), { status: 1, lines: [...DARKER_FAULTS, RUN_PATCH], stderr: "" });
      const r = w.run("patch", w.pack);
      assert.equal(r.status, 0, r.lines.join("\n") + r.stderr);
      assert.deepEqual(r.lines, [
        "Reel Kit's starting style's dark is now #102A24, the design file's primary (it was #173B32).",
        "Reel Kit's starting style's ink is now #0F2A23, the design file's text (it was #173B32).",
        "Reel Kit's starting style's positive_on_light is now #0F2A23, the design file's text (it was #173B32).",
        "Reel Kit's starting style's caption_box is now rgba(16,42,36,.92), the design file's primary at .92 (it was rgba(23,59,50,.92)).",
        "Reel Kit's starting style's textbox_ink is now #0F2A23, the design file's text (it was #173B32).",
        "STYLE.md's colour lines now give the design file's colours.",
        REMAKE,
      ]);
      const want = JSON.parse(SHIPPED_STYLE);
      Object.assign(want.colors, { dark: "#102A24", ink: "#0F2A23", positive_on_light: "#0F2A23", caption_box: "rgba(16,42,36,.92)", textbox_ink: "#0F2A23" });
      assert.deepEqual(JSON.parse(w.read("style.json")), want, "no other key changed, the colours set by hand among them");
      assert.deepEqual(w.run("check", w.style), { status: 0, lines: [IN_STEP], stderr: "" });
    }));

  it("says that typefaces are set by hand, and colours by patch, when both are out of step", () =>
    inWorld((w) => {
      putDesign(w.root, edited('  accent: "#B9A6D8"', '  accent: "#A08CC8"', noBodoni));
      assert.deepEqual(w.run("check", w.style), {
        status: 1,
        lines: [
          "Reel Kit's starting style has accent #B9A6D8, and the design file's accent is #A08CC8.",
          "Reel Kit's starting style has series[0] #B9A6D8, and the design file's accent is #A08CC8.",
          "Reel Kit's starting style uses the font Bodoni Moda, which the design file's type does not name.",
          "To bring it into step, run node tool/design-sync.js patch in a worktree and set its fonts to the design file's typefaces, then remake brand.css and the board, as docs/setup/studio-app.md says.",
        ],
        stderr: "",
      });
      putDesign(w.root, noBodoni);
      assert.deepEqual(w.run("check", w.style).lines.at(-1),
        "To bring it into step, set its fonts to the design file's typefaces in a worktree, then remake brand.css and the board, as docs/setup/studio-app.md says.");
    }));

  it("ends with 2 and one line when the design file cannot be reached or fails Studio's check, and patch then changes nothing", () =>
    inWorld((w) => {
      for (const [text, line] of [
        [null, "DESIGN-2026.md cannot be reached, so Reel Kit's starting style was not checked against it."],
        [noAccent, "DESIGN-2026.md fails Studio's check (colors has no accent), so Reel Kit's starting style was not checked against it."],
      ]) {
        if (text !== null) putDesign(w.root, text);
        assert.deepEqual(w.run("check", w.style), { status: 2, lines: [line], stderr: "" });
        assert.deepEqual(w.run("patch", w.pack), { status: 2, lines: [line.replace("was not checked against it", "was not changed")], stderr: "" });
        assert.equal(w.read("style.json"), SHIPPED_STYLE);
        assert.equal(w.read("STYLE.md"), SHIPPED_MD);
      }
      // This Mac's last good copy never stands in for the file: a release is held to the file itself.
      putDesign(w.root, deeper);
      assert.equal(w.run("check", w.style).status, 1);
      putDesign(w.root, noAccent);
      assert.equal(w.run("check", w.style).status, 2);
    }));

  it("ends with 2 and one line on a Mac with no settings, and with 2 for a call it does not take", () =>
    inWorld(
      (w) => {
        const r = w.run("check", w.style);
        assert.equal(r.status, 2);
        assert.equal(r.lines.length, 1);
        assert.match(r.lines[0], /^This Mac has no settings for episodes \(.+\), so Reel Kit's starting style was not checked against the design file\.$/);
        assert.equal(r.stderr, "");
        for (const words of [[], ["frobnicate"], ["check", "a", "b"]]) {
          const odd = w.run(...words);
          assert.equal(odd.status, 2, words.join(" "));
          assert.deepEqual(odd.lines, []);
          assert.equal(odd.stderr, "Say check [<style.json>] or patch [<pack folder>].\n");
        }
        // A home Studio cannot use is one line too, never a stack.
        const r2 = spawnSync(process.execPath, [DESIGN_SYNC, "check", w.style], { encoding: "utf8", env: { HOME: w.home, BRIMM_VIDEO_HOME: "home" } });
        assert.deepEqual([r2.status, r2.stdout, r2.stderr], [2, "design-sync.js could not run: BRIMM_VIDEO_HOME must be a whole path: home.\n", ""]);
      },
      { settings: false },
    ));

  it("ends with 1 and one line for a style.json that does not read", () =>
    inWorld((w) => {
      putDesign(w.root);
      for (const path of [join(w.pack, "none.json"), join(w.pack, "STYLE.md")]) {
        assert.deepEqual(w.run("check", path), {
          status: 1,
          lines: ["Reel Kit's starting style.json could not be read, so it was not checked against DESIGN-2026.md."],
          stderr: "",
        });
      }
    }));
});

describe("node tool/design-sync.js patch", () => {
  it("writes the design file's colours into each colour that takes a job, in the same form, and into STYLE.md's colour lines", () =>
    inWorld((w) => {
      putDesign(w.root, allNew);
      const r = w.run("patch", w.pack);
      assert.equal(r.status, 0, r.lines.join("\n") + r.stderr);
      assert.deepEqual(r.lines, [
        "Reel Kit's starting style's light is now #FAF7F2, the design file's background (it was #F4EFE6).",
        "Reel Kit's starting style's dark is now #102A24, the design file's primary (it was #173B32).",
        "Reel Kit's starting style's ink is now #0F2A23, the design file's text (it was #173B32).",
        "Reel Kit's starting style's accent is now #A08CC8, the design file's accent (it was #B9A6D8).",
        "Reel Kit's starting style's accent_on_light is now #5A4E6E, the design file's text-accent (it was #675A7C).",
        "Reel Kit's starting style's positive_on_light is now #0F2A23, the design file's text (it was #173B32).",
        "Reel Kit's starting style's series[0] is now #A08CC8, the design file's accent (it was #B9A6D8).",
        "Reel Kit's starting style's caption_box is now rgba(16,42,36,.92), the design file's primary at .92 (it was rgba(23,59,50,.92)).",
        "Reel Kit's starting style's textbox_bg is now #FAF7F2, the design file's background (it was #F4EFE6).",
        "Reel Kit's starting style's textbox_ink is now #0F2A23, the design file's text (it was #173B32).",
        "STYLE.md's colour lines now give the design file's colours.",
        REMAKE,
      ]);
      // style.json: valid JSON, in the same form, with no key changed but the colours whose jobs changed.
      const before = JSON.parse(SHIPPED_STYLE);
      const after = JSON.parse(w.read("style.json"));
      const want = structuredClone(before);
      Object.assign(want.colors, {
        light: "#FAF7F2", dark: "#102A24", ink: "#0F2A23", accent: "#A08CC8", accent_on_light: "#5A4E6E", positive_on_light: "#0F2A23",
        caption_box: "rgba(16,42,36,.92)", textbox_bg: "#FAF7F2", textbox_ink: "#0F2A23",
      });
      want.colors.series[0] = "#A08CC8";
      assert.deepEqual(after, want);
      assert.deepEqual(Object.keys(after.colors), Object.keys(before.colors), "the keys keep their order");
      assert.equal(w.read("style.json"), JSON.stringify(want, null, 2) + (SHIPPED_STYLE.endsWith("\n") ? "\n" : ""));
      // STYLE.md: only the hexes its colour lines give the colours whose jobs changed. The lines' own colour (the design's line, which did
      // not change), and the losses' Peach (set by hand) and Pine (the design's text-muted, which did not change), are as they were.
      const md = SHIPPED_MD.replace("Accent Lavender #B9A6D8", "Accent Lavender #A08CC8")
        .replace("Plum #675A7C on the light ground", "Plum #5A4E6E on the light ground")
        .replace("Grounds: light Cream #F4EFE6, dark Evergreen #173B32", "Grounds: light Cream #FAF7F2, dark Evergreen #102A24");
      assert.notEqual(md, SHIPPED_MD);
      assert.equal(w.read("STYLE.md"), md);
      assert.ok(w.read("STYLE.md").includes("Lines 1px Lavender #B9A6D8"));
      assert.deepEqual(w.run("check", w.style), { status: 0, lines: [IN_STEP], stderr: "" });
    }));

  it("writes the hexes STYLE.md gives the lines and the losses on light when the design's line and text-muted change", () =>
    inWorld((w) => {
      putDesign(w.root, edited('  text-muted: "#314F45"', '  text-muted: "#2A443B"', edited('  line: "#B9A6D8"', '  line: "#C8B8E0"')));
      const r = w.run("patch", w.pack);
      assert.equal(r.status, 0, r.lines.join("\n") + r.stderr);
      assert.deepEqual(r.lines, [
        "Reel Kit's starting style's muted_light is now #2A443B, the design file's text-muted (it was #314F45).",
        "Reel Kit's starting style's hair_light is now #C8B8E0, the design file's line (it was #B9A6D8).",
        "Reel Kit's starting style's negative_on_light is now #2A443B, the design file's text-muted (it was #314F45).",
        "STYLE.md's colour lines now give the design file's colours.",
        REMAKE,
      ]);
      const md = SHIPPED_MD.replace("Lines 1px Lavender #B9A6D8", "Lines 1px Lavender #C8B8E0").replace("(Pine #314F45 on light)", "(Pine #2A443B on light)");
      assert.notEqual(md, SHIPPED_MD);
      assert.equal(w.read("STYLE.md"), md);
      // The losses on dark are set by hand: their Peach is as it was.
      assert.ok(md.includes("Peach #D9A992 on dark"));
    }));

  it("changes nothing, and says so, when the starting style has the design file's colours already", () =>
    inWorld((w) => {
      putDesign(w.root);
      assert.deepEqual(w.run("patch", w.pack), {
        status: 0,
        lines: ["Reel Kit's starting style has the design file's colours already, so nothing was changed."],
        stderr: "",
      });
      assert.equal(w.read("style.json"), SHIPPED_STYLE);
      assert.equal(w.read("STYLE.md"), SHIPPED_MD);
      // A colour line of STYLE.md out of step with a style.json in step is brought into step too.
      writeFileSync(join(w.pack, "STYLE.md"), SHIPPED_MD.replace("Plum #675A7C on the light ground", "Plum #000000 on the light ground"));
      assert.deepEqual(w.run("patch", w.pack), { status: 0, lines: ["STYLE.md's colour lines now give the design file's colours.", REMAKE], stderr: "" });
      assert.equal(w.read("STYLE.md"), SHIPPED_MD);
      assert.equal(w.read("style.json"), SHIPPED_STYLE);
    }));

  it("leaves its fonts to be set by hand, and says which, and says when STYLE.md gives no hex for a colour it changed", () =>
    inWorld((w) => {
      putDesign(w.root, edited('  accent: "#B9A6D8"', '  accent: "#A08CC8"', noBodoni));
      const md = SHIPPED_MD.replace("Accent Lavender #B9A6D8", "Accent Lavender");
      writeFileSync(join(w.pack, "STYLE.md"), md);
      const r = w.run("patch", w.pack);
      assert.equal(r.status, 0);
      assert.deepEqual(r.lines, [
        "Reel Kit's starting style's accent is now #A08CC8, the design file's accent (it was #B9A6D8).",
        "Reel Kit's starting style's series[0] is now #A08CC8, the design file's accent (it was #B9A6D8).",
        "STYLE.md gives no hex for accent in its colour lines, so write it there by hand.",
        "Reel Kit's starting style uses the font Bodoni Moda, which the design file's type does not name.",
        "Set its fonts in style.json to the design file's typefaces by hand.",
        REMAKE,
      ]);
      assert.equal(JSON.parse(w.read("style.json")).fonts.display.family, "Bodoni Moda", "patch writes colours only");
      assert.equal(w.read("STYLE.md"), md);
    }));

  it("finds each colour line's hex by its own words: a line that lost one hex still has the other written", () =>
    inWorld((w) => {
      putDesign(w.root, allNew);
      const md = SHIPPED_MD.replace("Grounds: light Cream #F4EFE6, dark Evergreen #173B32", "Grounds: light Cream, dark Evergreen #173B32");
      assert.notEqual(md, SHIPPED_MD);
      writeFileSync(join(w.pack, "STYLE.md"), md);
      const r = w.run("patch", w.pack);
      assert.equal(r.status, 0);
      assert.ok(r.lines.includes("STYLE.md gives no hex for light in its colour lines, so write it there by hand."), r.lines.join("\n"));
      assert.ok(!r.lines.some((line) => line.includes("no hex for dark")), r.lines.join("\n"));
      assert.ok(w.read("STYLE.md").includes("Grounds: light Cream, dark Evergreen #102A24"));
    }));

  it("refuses in one line, and changes nothing, when the pack is in the live checkout, which stays on main; a worktree inside it is not", () =>
    inWorld(
      (w) => {
        putDesign(w.root, deeper);
        /** A starting style's pack in the working tree whose top is `top`, a git checkout (`.git` a folder) or a worktree (`.git` a file). */
        const packIn = (top, git) => {
          const pack = join(top, "tool", "brand", "reel-kit");
          mkdirSync(pack, { recursive: true });
          if (git === "folder") mkdirSync(join(top, ".git"), { recursive: true });
          else writeFileSync(join(top, ".git"), "gitdir: elsewhere\n");
          for (const name of ["style.json", "STYLE.md"]) copyFileSync(join(SHIPPED_PACK, name), join(pack, name));
          return pack;
        };
        const live = packIn(join(w.base, "live"), "folder");
        const link = join(w.base, "link");
        symlinkSync(live, link);
        for (const pack of [live, link]) {
          assert.deepEqual(w.run("patch", pack), {
            status: 1,
            lines: [`${pack} is in the live checkout, which stays on main, so nothing was changed: run patch in a worktree.`],
            stderr: "",
          });
        }
        assert.equal(readFileSync(join(live, "style.json"), "utf8"), SHIPPED_STYLE);
        assert.equal(readFileSync(join(live, "STYLE.md"), "utf8"), SHIPPED_MD);
        // A worktree kept inside the live checkout's folder is a working tree of its own: patch writes there.
        const tree = packIn(join(w.base, "live", ".claude", "worktrees", "style"), "file");
        assert.equal(w.run("patch", tree).status, 0);
        assert.equal(JSON.parse(readFileSync(join(tree, "style.json"), "utf8")).colors.accent, "#A08CC8");
      },
      { checkout: (base) => join(base, "live") },
    ));

  it("ends with 1 and one line, and changes nothing, when the pack's style.json or STYLE.md does not read", () =>
    inWorld((w) => {
      putDesign(w.root, deeper);
      rmSync(join(w.pack, "STYLE.md"));
      assert.deepEqual(w.run("patch", w.pack), {
        status: 1,
        lines: [`STYLE.md in ${w.pack} could not be read, so nothing was changed.`],
        stderr: "",
      });
      assert.equal(w.read("style.json"), SHIPPED_STYLE);
      copyFileSync(join(SHIPPED_PACK, "STYLE.md"), join(w.pack, "STYLE.md"));
      for (const text of ["{ half", '{"colors": "none"}']) {
        writeFileSync(w.style, text);
        assert.deepEqual(w.run("patch", w.pack), {
          status: 1,
          lines: [`style.json in ${w.pack} could not be read, so nothing was changed.`],
          stderr: "",
        });
        assert.equal(w.read("style.json"), text);
      }
      assert.equal(w.read("STYLE.md"), SHIPPED_MD);
    }));
});

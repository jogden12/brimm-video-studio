// The BRIMM's brand for video, version 2.0 (Jason, 15 Dec 2026: navy is discontinued; Studio moves to the design system 2.0,
// DESIGN-2026.md; spec docs/superpowers/specs/2026-12-15-brand-2026-mapping.md). Since the style comes from one file (spec
// 2026-12-15-style-from-design-file-design), every project holds the design file itself as brimm/design.md, and tool/brand/brand.md is
// Studio's own rules for video beside it, by the colours' jobs; tool/brand/design-builtin.md is the design Studio carries, and
// tool/brand/fonts holds its Google Fonts files.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brandText } from "../project.js";
import { paletteOf } from "../reel-kit-style.js";
import { BOARD_RULES, SHOWCASE_NOTE, brandBoard } from "../style-board.js";
import { BUILT_IN_DESIGN } from "./designs.js";

const BRAND = join(dirname(fileURLToPath(import.meta.url)), "..", "brand");
const brand = readFileSync(join(BRAND, "brand.md"), "utf8");
const builtIn = readFileSync(join(BRAND, "design-builtin.md"), "utf8");
const flat = brand.replace(/\s+/g, " ");
const section = (from, to) => brand.slice(brand.indexOf(from), to ? brand.indexOf(to, brand.indexOf(from)) : undefined);

describe("the design built into Studio, version 2.0", () => {
  it("has the palette of DESIGN-2026, by name and hex, and no row of a colour of version 1.0", () => {
    const palette = {
      Evergreen: "#173B32",
      Pine: "#314F45",
      Sage: "#ABBAAE",
      Cream: "#F4EFE6",
      Lilac: "#E4DCEF",
      Lavender: "#B9A6D8",
      Plum: "#675A7C",
      Peach: "#D9A992",
      White: "#FFFFFF"
    };
    assert.deepEqual(paletteOf(builtIn), palette);
    assert.deepEqual(paletteOf(), palette, "her Reel Kit style's lines name colours by the same palette");
    for (const old of ["Navy", "Sand", "Dune", "Mist", "Fog", "Light gray", "Dew", "Smoke", "Sand on light"]) {
      assert.doesNotMatch(builtIn, new RegExp(`^\\| ${old} \\|`, "m"), `${old} is still a row`);
    }
  });
});

describe("brand.md: Studio's rules for video, by the colours' jobs", () => {
  it("names no colour by its value or by the palette's names, and leaves the colours, the type and the look to design.md", () => {
    assert.doesNotMatch(brand, /#[0-9A-Fa-f]{6}\b/);
    for (const name of ["Evergreen", "Pine", "Sage", "Cream", "Lilac", "Lavender", "Plum", "Peach", "Navy", "Mist", "Fog", "Dune"]) {
      assert.doesNotMatch(brand, new RegExp(`\\b${name}\\b`), `${name} is named`);
    }
    assert.match(flat, /The BRIMM's design system is `design\.md`, beside this file: the colours, the typefaces, the logos and the look all come from it\./);
    assert.match(flat, /Where the two meet, for video, these rules win: captions are never `design\.md`'s Small style, nothing is loaded from Google Fonts or anywhere else on the network/);
  });

  it("gives the words on colour by job: the Yes pairs, the large words, the Never list, and words over the picture", () => {
    const words = section("## Words on colour", "## Type on video");
    assert.match(words, /at least 4\.5 to 1/);
    assert.match(words, /\*\*Yes:\*\* `text` words on `background`, `surface-soft`, `accent` or `notice`\./);
    assert.match(words, /`on-primary`, `background` or `surface-soft` words on `primary`\./);
    assert.match(words, /On `background-dark`: `text-dark`, `text-muted-dark` for secondary words, and `text-accent-dark`/);
    assert.match(words, /\*\*Large words only\*\* \(a headline, never a caption\): `text-muted-dark`, `notice` or `accent` words on `surface-soft-dark`\./);
    assert.match(words, /\*\*Never:\*\* `accent`, `notice`, `line` or `text-muted-dark` words on `background` or `surface-soft`/);
    assert.match(words, /white words with a soft shadow \(`text-shadow: 0 1px 12px \{\{shadow\}\}`, the `text` colour at 45%\), or `text` words on a square box of `background`/);
    assert.match(words, /Never `accent`, `notice`, `text-muted-dark` or `text-accent` words over the picture\./);
  });

  it("works the soft shadow out of the design's text colour, so the built-in design's is version 2.0's", () => {
    const text = brandText(BUILT_IN_DESIGN);
    assert.ok(text.includes("`text-shadow: 0 1px 12px rgba(23, 59, 50, 0.45)`"));
    assert.ok(!text.includes("{{") && !text.includes("}}"));
    assert.equal(text, brand.replaceAll("{{shadow}}", "rgba(23, 59, 50, 0.45)"));
  });

  it("sizes type for the frame, never sets Bodoni Moda below 20px or in italic, and never slants Josefin Sans", () => {
    const type = section("## Type on video", "## Captions").replace(/\s+/g, " ");
    assert.match(type, /never from Google Fonts or anywhere else on the network, and never an `@import` or a `<link>` to fetch one/);
    assert.match(type, /`design\.md`'s sizes are for a web page: on a video frame, 1080 across or more, type is set far larger\./);
    assert.match(type, /\*\*Bodoni Moda is never set below 20px\*\*/);
    assert.match(type, /\*\*No Bodoni Moda italic\.\*\* Studio carries no italic file, so a style `design\.md` sets in italic \(its subtitle, a pull quote\) is set upright in Josefin Sans Regular instead\. Never slant a face: Josefin Sans is never italic\./);
    assert.match(type, /Allison[^.]* at 1\.5em of the headline, never below 40px, never in capitals and never a sentence/);
    assert.match(type, /\*\*A lower third:\*\* Sallie Ogden in the headline style/);
  });

  it("keeps Studio's own rules: the name, drawn and clip captions, the upright frame, logos, graphics, end cards, and HeyGen and AI", () => {
    assert.match(flat, /\*\*The name on screen is Sallie Ogden\.\*\* Never "Sallie Holder"/);
    assert.match(flat, /"Brim" or "brim" is BRIMM/);
    const captions = section("## Captions", "## Upright frames").replace(/\s+/g, " ");
    assert.match(captions, /one word at a time, each word as it is said, in Josefin Sans Medium, as spoken, with BRIMM in capitals: never `design\.md`'s Small style or its size/);
    assert.match(captions, /A session clip keeps the rule for captions its own notes give\./);
    assert.match(section("## Upright frames", "## Logos"), /Captions go in the band from 70% to 82% down \(1344 px to 1574 px\)\./);
    const logos = section("## Logos", "## Shapes").replace(/\s+/g, " ");
    assert.match(logos, /The logos chosen for this project are in `assets\/logos\/`, where it has them; their names say which mark and which colour\. Never a logo from anywhere else\./);
    assert.match(logos, /Which colour of logo goes on which ground is as `design\.md` says\./);
    const shapes = section("## Shapes").replace(/\s+/g, " ");
    assert.match(shapes, /\*\*Graphics\*\* show things and words, never people\./);
    assert.match(shapes, /square corners, as `design\.md` says/);
    assert.doesNotMatch(shapes, /rounded/i);
    assert.match(flat, /No AI avatar, no lip-sync, and no AI-generated Sallie, her face or her voice/);
    assert.match(flat, /Every AI-generated voice carries YouTube's altered or synthetic label\./);
    assert.match(flat, /A session clip never uses HeyGen's features\./);
    assert.match(flat, /Nothing is rendered in the cloud\./);
  });
});

describe("the brand's Bodoni Moda files", () => {
  it("are Google Fonts' variable TTF (sha256 550f5e34…a5cf) under each weight's name, with its OFL text", () => {
    for (const w of [400, 500, 600]) {
      const file = join(BRAND, "fonts", `BodoniModa-normal-${w}.ttf`);
      assert.ok(existsSync(file), file);
      assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), "550f5e34ee0a828d7941b1fe9bc58b34e5260d3f33a61532e6d0a0114e79a5cf");
    }
    const ofl = readFileSync(join(BRAND, "fonts", "OFL-bodoni-moda.txt"), "utf8");
    assert.match(ofl, /^Copyright 2020 The Bodoni Moda Project Authors \(https:\/\/github\.com\/indestructible-type\/Bodoni\)/);
    assert.match(ofl, /SIL OPEN FONT LICENSE Version 1\.1/);
    assert.doesNotMatch(ofl, /Allison/, "the Bodoni Moda licence names its own authors, not Allison's");
  });
});

describe("brand.md's last words of version 2.0 (review, 15 Dec)", () => {
  it("gives Allison in lower case only, as DESIGN-2026's Script style does", () => {
    assert.match(flat, /\*\*Allison\*\* is a script accent: a word or two beside a headline, at 1\.5em of the headline, never below 40px, never in capitals/);
    assert.doesNotMatch(brand, /title case/i);
  });
  it("says where each typeface's files come from: Josefin Sans' are the @fontsource package's, not Google Fonts' own", () => {
    const type = section("## Type on video", "## Captions");
    assert.doesNotMatch(type, /All three are from Google Fonts/);
    assert.match(type.replace(/\s+/g, " "), /Josefin Sans as the @fontsource\/josefin-sans 5\.3\.0 package's WOFF2 files/);
  });
  it("holds no Josefin Sans italic file: Josefin Sans is never italic", () => {
    assert.ok(!existsSync(join(BRAND, "fonts", "josefin-sans-latin-400-italic.woff2")));
  });
});

/** A colour as CSS writes it on the board: a hex, a var() of another token, or a color-mix in srgb of two hexes. */
function rgbOf(value, tokens, depth = 0) {
  assert.ok(depth < 8 && typeof value === "string", `no colour for ${value}`);
  const v = value.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return rgbOf(tokens[ref[1]], tokens, depth + 1);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  if (/^#[0-9a-f]{6}$/i.test(v)) return hex(v);
  const mix = v.match(/^color-mix\(in srgb,\s*(#[0-9a-f]{6})\s+(\d+(?:\.\d+)?)%,\s*(#[0-9a-f]{6})\)$/i);
  assert.ok(mix, `cannot read the colour ${v}`);
  const p = Number(mix[2]) / 100;
  const [a, b] = [hex(mix[1]), hex(mix[3])];
  return a.map((x, i) => Math.round(x * p + b[i] * (1 - p)));
}
/** WCAG 2.1's contrast of two sRGB colours. */
function contrast(a, b) {
  const lum = (c) => {
    const [r, g, bl] = c.map((x) => {
      const s = x / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** The board's custom properties for one theme: the plain `:root` rules, then those `dark` picks, each later rule winning. */
function boardTokens(css, dark) {
  const out = {};
  const take = (re) => {
    for (const m of css.matchAll(re)) for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  };
  take(/(?:^|[\n}])\s*:root\s*\{([^}]*)\}/g);
  if (dark) take(dark);
  return out;
}

describe("the style board as Sallie sees it (style-board.js brandBoard, which withHerBoard gives her board for the side panel)", () => {
  const kit = readFileSync(join(BRAND, "reel-kit", "board", "index.html"), "utf8");
  const page = brandBoard(kit);
  const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));

  it("has small words of 4.5:1 or more on every ground, in light and in dark (Sage only on Evergreen, never on the mixed sheet)", () => {
    for (const [theme, dark] of [
      ["light", null],
      ["dark, by the Mac's appearance", /:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/g],
      ["dark, chosen", /:root\[data-theme="dark"\]\s*\{([^}]*)\}/g]
    ]) {
      const t = boardTokens(css, dark);
      for (const words of ["--ink", "--muted"]) {
        for (const ground of ["--paper", "--sheet"]) {
          const ratio = contrast(rgbOf(t[words], t), rgbOf(t[ground], t));
          assert.ok(ratio >= 4.5, `${theme}: ${words} on ${ground} is ${ratio.toFixed(2)}:1`);
        }
      }
    }
  });

  it("is square, sets Bodoni Moda with no added tracking and Josefin Sans no bolder than Medium, after the kit's own rules", () => {
    assert.ok(page.includes(BOARD_RULES), "the brand's rules are on the page");
    const at = css.indexOf(BOARD_RULES.trim().split("\n")[0]);
    assert.ok(at > css.lastIndexOf("border-radius: 6px") && at > css.lastIndexOf("font-weight: 600"), "the brand's rules come after the kit's");
    assert.match(BOARD_RULES, /\.chip, figure img \{ border-radius: 0; \}/);
    assert.match(BOARD_RULES, /h1 \{ letter-spacing: 0; \}/);
    assert.match(BOARD_RULES, /\.t, \.chip b, figcaption b \{ font-weight: 500; \}/);
  });

  it("says the showcase picture's word is Reel Kit's own sample, and how hers is written", () => {
    const showcase = page.slice(page.indexOf('src="img/showcase.jpg"'), page.indexOf("</figure>", page.indexOf('src="img/showcase.jpg"')));
    assert.ok(showcase.includes(SHOWCASE_NOTE), showcase);
    assert.match(SHOWCASE_NOTE, /Reel Kit's own sample/);
    assert.match(SHOWCASE_NOTE, /sentence case/);
  });

  it("is made once: a board already made so is given back as it is, and a page with no style is left alone", () => {
    assert.equal(brandBoard(page), page);
    assert.equal(brandBoard("<p>no style</p>"), "<p>no style</p>");
  });
});

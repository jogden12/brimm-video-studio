// The BRIMM's brand for video, version 2.0 (Jason, 15 Dec 2026: navy is discontinued; Studio moves to the design system 2.0,
// DESIGN-2026.md; spec docs/superpowers/specs/2026-12-15-brand-2026-mapping.md). tool/brand/brand.md is the video adaptation every
// project copies as brimm/brand.md, and tool/brand/fonts holds its Google Fonts files.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brandColours } from "../reel-kit-style.js";
import { BOARD_RULES, SHOWCASE_NOTE, brandBoard } from "../style-board.js";

const BRAND = join(dirname(fileURLToPath(import.meta.url)), "..", "brand");
const brand = readFileSync(join(BRAND, "brand.md"), "utf8");
const flat = brand.replace(/\s+/g, " ");
const section = (from, to) => brand.slice(brand.indexOf(from), to ? brand.indexOf(to, brand.indexOf(from)) : undefined);

describe("brand.md, version 2.0", () => {
  it("has the palette of DESIGN-2026, by name and hex, and no colour of version 1.0", () => {
    assert.deepEqual(brandColours(brand), {
      Evergreen: "#173B32",
      Pine: "#314F45",
      Sage: "#ABBAAE",
      Cream: "#F4EFE6",
      Lilac: "#E4DCEF",
      Lavender: "#B9A6D8",
      Plum: "#675A7C",
      Peach: "#D9A992",
      White: "#FFFFFF"
    });
    for (const old of ["Navy", "Sand", "Dune", "Mist", "Fog", "Light gray", "Dew", "Smoke", "Sand on light"]) {
      assert.doesNotMatch(brand, new RegExp(`^\\| ${old} \\|`, "m"), `${old} is still a row`);
    }
    for (const hex of ["#1F2D42", "#C1AD97", "#CEBEAC", "#E8E3DA", "#5C6D7E", "#9EA9B2", "#CED3D6", "#F8F7F5", "#8A7358"]) {
      assert.ok(!brand.toUpperCase().includes(hex), `${hex} is still in brand.md`);
    }
    assert.match(flat, /Evergreen carries the words/);
    assert.match(flat, /navy is discontinued/i);
  });

  it("gives version 2.0's words on colour: its Yes pairs, its Never list, and words over the picture", () => {
    const words = section("### Words on colour", "## Typefaces");
    for (const pair of ["Evergreen on Cream (10.7)", "Pine on Cream (7.9)", "Plum on Cream (5.5)", "Cream on Evergreen (10.7)", "Lavender on Evergreen (5.6)"]) {
      assert.ok(words.includes(pair), pair);
    }
    assert.match(words, /Lavender, Peach or Sage words on Cream or Lilac/);
    assert.match(words, /White or Cream words on Lavender, Peach or Sage/);
    assert.match(words, /white words with a soft shadow \(`rgba\(23, 59, 50, 0\.45\)`\), or Evergreen words on a square Cream box/);
    assert.match(words, /Never Lavender, Peach, Sage or Plum words over the picture/);
  });

  it("sets headlines in Bodoni Moda, sentence case, never below 20px, and Josefin Sans for everything else, never italic", () => {
    const type = section("## Typefaces", "## Logos");
    assert.match(type, /Bodoni Moda/);
    for (const w of [400, 500, 600]) assert.ok(type.includes(`BodoniModa-normal-${w}.ttf`), `the typeface table omits Bodoni Moda ${w}`);
    assert.match(type, /never below 20px/);
    assert.match(type, /Josefin Sans is never italic/);
    assert.doesNotMatch(type, /Josefin Sans Regular Italic|400-italic/);
    assert.match(type, /\| Headline \| Bodoni Moda Medium 500 \| Sentence case \| None \|/);
    assert.match(type, /\| Display \| Bodoni Moda Regular 400 \|/);
    assert.match(type, /\| Section \| Bodoni Moda Semibold 600 \|/);
    assert.match(type, /\| Stat \| Bodoni Moda Semibold 600 \|/);
    assert.match(type, /\| Caption \| Josefin Sans Medium \| As spoken \| None \|/);
    assert.match(type, /\| Label \| Josefin Sans Medium \| Small capitals \| 0\.20 em \|/);
    assert.match(type, /Allison[^\n]*1\.5em of the headline/);
    assert.match(type, /never below 40px/);
    assert.match(type, /Cream, Lilac, Sage, Evergreen or Pine/);
    assert.match(type, /Sallie Ogden in Bodoni Moda/);
  });

  it("has Evergreen logos on light grounds and keeps the circles sparing", () => {
    const logos = section("## Logos", "## Shapes");
    assert.match(logos, /Evergreen on light grounds \(Cream, Lilac, Sage, Lavender or Peach\); white on Evergreen, Pine or Plum, or over the picture/);
    assert.doesNotMatch(logos, /navy/i);
  });

  it("has square corners, Lavender lines and the version 2.0 grounds", () => {
    const shapes = section("## Shapes");
    assert.match(shapes, /square corners \(0px\)/);
    assert.match(shapes, /Lavender on Cream, Evergreen or Pine; Evergreen on Lilac; Cream on Pine/);
    assert.match(shapes, /Cream, Lilac or Sage; Evergreen for a title card; Pine for a dark section/);
    assert.doesNotMatch(shapes, /rounded/i);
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
    assert.match(brand, /\| Accent \| Allison \| Lower case \| None \|/);
    assert.doesNotMatch(brand, /title case/i);
  });
  it("says where each typeface's files come from: Josefin Sans' are the @fontsource package's, not Google Fonts' own", () => {
    const type = section("## Typefaces", "### Text styles");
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

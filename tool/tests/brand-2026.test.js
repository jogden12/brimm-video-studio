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

// DESIGN-2026.md, The BRIMM's design system 2.0, as Studio reads and checks it (spec 2026-12-15-style-from-design-file-design,
// "The design file and its reader"): a strict reader of its front matter, which refuses what it does not take rather than guess,
// and the check, which goes by the colours' jobs and never by the palette's names. The fixture is a byte copy of the Dropbox file
// (The BRIMM DB/BRIMM Marketing Assets/2026 BRIMM design/DESIGN-2026.md) as of 15 Dec 2026, 09:49.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DesignRefused, REQUIRED_COLORS, REQUIRED_STYLES, checkDesign, readDesign, readFrontMatter, rgba } from "../design-file.js";
import { HELD_FONTS } from "../project.js";

const fixtureBytes = readFileSync(new URL("./fixtures/design/DESIGN-2026.md", import.meta.url));
const fixture = fixtureBytes.toString("utf8");

/** The fixture with some of its lines (counted from 1, as they are in the file) made other text, which may be several lines. */
const edited = (changes) => fixture.split("\n").map((line, i) => (Object.hasOwn(changes, i + 1) ? changes[i + 1] : line)).join("\n");
const withLine = (n, text) => edited({ [n]: text });
/** The fixture's front matter as read, a copy of its own that a test may change. */
const fresh = () => structuredClone(readFrontMatter(fixture).data);

/** The DesignRefused that readFrontMatter throws on `text`. */
function refusalOf(text) {
  try {
    readFrontMatter(text);
  } catch (e) {
    assert.ok(e instanceof DesignRefused, `not a DesignRefused: ${e && e.stack}`);
    return e;
  }
  return assert.fail("it was read, not refused");
}

/** `text` is refused at line `n`, in the one plain sentence `line`. */
function refusedAt(text, n, line) {
  const e = refusalOf(text);
  assert.equal(e.line, line);
  assert.equal(e.at, n);
  assert.equal(e.message, line);
  assert.equal(e.name, "DesignRefused");
  assert.ok(e instanceof Error);
}

describe("readFrontMatter, on DESIGN-2026.md", () => {
  it("has as its fixture the Dropbox file as of 15 Dec 09:49", () => {
    assert.equal(createHash("sha256").update(fixtureBytes).digest("hex"), "d167174851b4c4d004507d381285914272b91d58692b43c368d9eee518c6117d");
  });

  it("reads its name, its colours and its type, each key in its place", () => {
    const { data } = readFrontMatter(fixture);
    assert.deepEqual(Object.keys(data), ["name", "description", "colors", "typography", "rounded", "spacing", "components"]);
    assert.equal(data.name, "The BRIMM");
    assert.equal(data.colors.primary, "#173B32");
    assert.equal(data.colors["text-muted-dark"], "#ABBAAE");
    assert.equal(data.typography.headline.fontFamily, "Bodoni Moda");
    assert.equal(data.typography.headline.fontWeight, 500);
    assert.equal(data.typography.subtitle.fontStyle, "italic");
    assert.equal(data.components["button-primary"].backgroundColor, "{colors.primary}");
    assert.equal(data.components.sidebar.mutedTextColor, "{colors.sage}");
    assert.equal(Object.keys(data.colors).length, 60);
    assert.deepEqual(Object.keys(data.typography), ["display", "headline", "section", "title", "subtitle", "lead", "body", "ui", "small", "label", "button", "stat", "script"]);
  });

  it("makes whole numbers and decimals numbers, and everything else a string", () => {
    const { data } = readFrontMatter(fixture);
    assert.equal(data.typography.display.fontWeight, 400);
    assert.equal(data.typography.display.lineHeight, 1.1);
    assert.equal(data.typography.script.lineHeight, 1);
    assert.equal(data.typography.script.fontSize, "1.5em");
    assert.equal(data.typography.label.letterSpacing, "0.2em");
    assert.equal(data.typography.label.textTransform, "uppercase");
    assert.equal(data.rounded.arch, "9999px 9999px 0 0");
    assert.equal(data.spacing["3xs"], "4px");
    assert.equal(data.components["button-primary"].padding, "0 24px");
    assert.equal(data.components["button-secondary"].backgroundColor, "transparent");
    assert.equal(readFrontMatter(withLine(81, "    letterSpacing: -0.02")).data.typography.display.letterSpacing, -0.02);
    assert.equal(readFrontMatter(withLine(79, '    fontWeight: "400"')).data.typography.display.fontWeight, "400");
    for (const plain of ["null", "true", "~", "1e3", ".5", "+1"]) assert.equal(readFrontMatter(withLine(2, `name: ${plain}`)).data.name, plain);
  });

  it("folds the >- description to one line, with single spaces", () => {
    assert.equal(readFrontMatter(fixture).data.description,
      "Design system for The BRIMM, Sallie Ogden's business strategy for women founders. Calm, premium and warm: cream grounds, evergreen words, serif headlines, one lavender accent, square edges and generous space. Colors, headline type and corners follow growwiththebrimm.com as reviewed on December 6, 2026. Everything else carries over from version 1.0 (DESIGN.md), which is kept unchanged. Version 2.0, December 2026.");
  });

  it("keeps the prose after the front matter as text", () => {
    const { body } = readFrontMatter(fixture);
    assert.ok(body.startsWith("\n# The BRIMM design system\n"));
    assert.equal(body, fixture.slice(fixture.indexOf("\n---\n") + "\n---\n".length));
  });

  it("reads CRLF line endings and a byte order mark as the fixture", () => {
    const expected = readFrontMatter(fixture);
    assert.deepEqual(readFrontMatter(fixture.replace(/\n/g, "\r\n")), expected);
    assert.deepEqual(readFrontMatter(`\uFEFF${fixture}`), expected);
    assert.deepEqual(readFrontMatter(`\uFEFF${fixture.replace(/\n/g, "\r\n")}`), expected);
  });

  it("passes over blank lines and comments on lines of their own, at any indent", () => {
    const spaced = edited({ 10: "\ncolors:\n   # a comment of its own, three spaces in\n# and one at the edge", 75: "\ntypography:\n\n    # deeper\n", 157: "rounded:\n" });
    assert.deepEqual(readFrontMatter(spaced), readFrontMatter(fixture));
  });

  it("makes a blank line inside folded text a line break, and drops blank lines at its end", () => {
    const broken = readFrontMatter(withLine(5, "  founders. Calm, premium and warm: cream grounds, evergreen words, serif\n")).data.description;
    assert.deepEqual(broken.split("\n").map((part) => [part.slice(0, 20), part.slice(-10)]), [["Design system for Th", "rds, serif"], ["headlines, one laven", "mber 2026."]]);
    assert.deepEqual(readFrontMatter(withLine(9, "  which is kept unchanged. Version 2.0, December 2026.\n\n")), readFrontMatter(fixture));
  });

  it("folds >- text at the third level too", () => {
    const { data } = readFrontMatter(withLine(187, "    padding: 0 24px\n    note: >-\n      Square, as\n      every button is."));
    assert.equal(data.components["button-primary"].note, "Square, as every button is.");
    assert.equal(data.components["button-primary"].padding, "0 24px");
  });

  it("takes only text", () => {
    assert.throws(() => readFrontMatter(fixtureBytes), TypeError);
  });
});

describe("readFrontMatter refuses what it does not take, in one sentence naming the line", () => {
  const cases = [
    ["a tab", withLine(12, '  evergreen:\t"#173B32"'), 12, "Line 12 has a tab: the front matter takes spaces only."],
    ["a tab for an indent", withLine(12, '\tevergreen: "#173B32"'), 12, "Line 12 has a tab: the front matter takes spaces only."],
    ["a list (- item)", withLine(12, "  - evergreen"), 12, "Line 12 has a list item (-): the front matter has no lists."],
    ["an anchor (&a)", withLine(12, '  evergreen: &green "#173B32"'), 12, "Line 12 has an anchor or alias (& or *): the front matter takes neither."],
    ["an alias (*a)", withLine(30, "  text: *green"), 30, "Line 30 has an anchor or alias (& or *): the front matter takes neither."],
    ["{a: 1} outside quotes", withLine(30, "  text: {a: 1}"), 30, "Line 30 opens { or [ outside double quotes: put the value in double quotes."],
    ["[ ] outside quotes", withLine(30, '  text: ["#173B32"]'), 30, "Line 30 opens { or [ outside double quotes: put the value in double quotes."],
    ["'single' quotes", withLine(30, "  text: '#173B32'"), 30, "Line 30 has single quotes: the front matter takes double quotes only."],
    ["a tag (!!str x)", withLine(30, "  text: !!str x"), 30, "Line 30 has a tag (!): the front matter takes none."],
    ["a duplicate key", withLine(31, '  text: "#314F45"'), 31, "Line 31 gives colors.text a second time."],
    ["a 6-space indent", withLine(79, "      fontWeight: 400"), 79, "Line 79 is indented 6 spaces: the front matter goes 3 levels deep at most, at 0, 2 or 4 spaces."],
    ["no closing ---", `${fixture.split("\n").slice(0, 200).join("\n")}\n`, 200, "The front matter does not close with --- before the file ends at line 200: the file may be only half synced."],
    ["no closing --- in a file cut mid-line", fixture.slice(0, fixture.indexOf('  accent: "#B9A6D8"') + 12), 43, "The front matter does not close with --- before the file ends at line 43: the file may be only half synced."]
  ];
  for (const [what, text, n, line] of cases) it(`refuses ${what}`, () => refusedAt(text, n, line));
});

describe("readFrontMatter refuses what YAML would read some other way, or only by a guess", () => {
  const cases = [
    ["a colour not in quotes, which YAML reads as a comment", withLine(30, "  text: #173B32"), 30, `Line 30's value starts with #, which makes it a comment: put it in double quotes, as "#173B32".`],
    ["a comment after a quoted value", withLine(30, '  text: "#173B32" # evergreen'), 30, "Line 30 has a comment after its value: comments go on lines of their own."],
    ["a comment after a plain value", withLine(2, "name: The BRIMM # the business"), 2, "Line 2 has a comment after its value: comments go on lines of their own."],
    ["a double quote that does not close", withLine(30, '  text: "#173B32'), 30, "Line 30 opens a double quote that does not close on that line."],
    ["a backslash inside double quotes", withLine(30, '  text: "\\u0023173B32"'), 30, "Line 30 has a backslash inside double quotes: the front matter takes no escapes."],
    ["more after the closing quote", withLine(30, '  text: "#173B32" "#314F45"'), 30, "Line 30 has more after its closing double quote."],
    ["a folded block with >", withLine(3, "description: >"), 3, "Line 3 starts a block with >: the front matter takes >- only."],
    ["a literal block with |", withLine(3, "description: |"), 3, "Line 3 starts a block with |: the front matter takes >- only."],
    ["an odd indent", withLine(30, '   text: "#173B32"'), 30, "Line 30 is indented 3 spaces: each level steps in by 2."],
    ["a step in of 4 spaces", withLine(12, '    evergreen: "#173B32"'), 12, "Line 12 is indented 4 spaces: each level steps in by 2."],
    ["an indent under a key that has a value", withLine(31, '    text-muted: "#314F45"'), 31, "Line 31 is indented further than the key above it allows."],
    ["a first line indented", withLine(2, "  name: The BRIMM"), 2, "Line 2 is indented 2 spaces, but the first key must start at the beginning of its line."],
    ["a first line indented 1 space", withLine(2, " name: The BRIMM"), 2, "Line 2 is indented 1 space: each level steps in by 2."],
    ["a comment after >-", withLine(3, "description: >- # note"), 3, "Line 3 has a comment after its value: comments go on lines of their own."],
    ["a key with no value and nothing under it", withLine(30, "  text:"), 30, "Line 30 gives colors.text no value."],
    ["a key with no value at the end", withLine(326, "    activeBackgroundColor:"), 326, "Line 326 gives components.sidebar.activeBackgroundColor no value."],
    ["a key of two words", withLine(30, '  text colour: "#173B32"'), 30, "Line 30 does not start with a key and a colon: a key is letters, digits, hyphens and underscores."],
    ["a key in double quotes", withLine(30, '  "text": "#173B32"'), 30, "Line 30 does not start with a key and a colon: a key is letters, digits, hyphens and underscores."],
    ["a complex key (?)", withLine(2, "? name"), 2, "Line 2 does not start with a key and a colon: a key is letters, digits, hyphens and underscores."],
    ["no space after the colon", withLine(30, '  text:"#173B32"'), 30, "Line 30 has no space after its colon."],
    ["a character that is not text", withLine(2, "name: The\u0000BRIMM"), 2, "Line 2 has a character that is not text."],
    ["a character Dropbox could not read", withLine(2, "name: The \uFFFD BRIMM"), 2, "Line 2 has a character that is not text."],
    ["a colon and a space inside a plain value", withLine(2, "name: The BRIMM: 2.0"), 2, "Line 2 has a colon in its value: put the value in double quotes."],
    ["a colon at the end of a plain value", withLine(2, "name: The BRIMM:"), 2, "Line 2 has a colon in its value: put the value in double quotes."],
    ["a space that is not a space before a value", withLine(30, '  text:\u00A0"#173B32"'), 30, "Line 30 has no space after its colon."],
    ["a value that starts with @", withLine(2, "name: @thebrimm"), 2, "Line 2's value starts with @: put it in double quotes."],
    ["a value that is a list item", withLine(2, "name: - The BRIMM"), 2, "Line 2 has a list item (-): the front matter has no lists."],
    ["folded text indented 1 space", withLine(4, " Design system for The BRIMM"), 4, "Line 4 is indented 1 space, but the folded text it belongs to sits 2 spaces in."],
    ["folded text indented further than its first line", withLine(5, "    founders. Calm, premium and warm: cream grounds, evergreen words, serif"), 5, "Line 5 is indented 4 spaces, but the folded text it belongs to sits 2 spaces in."],
    ["a file that does not start with ---", fixture.slice(fixture.indexOf("\n") + 1), 1, "Line 1 is not ---, so the file has no front matter."]
  ];
  for (const [what, text, n, line] of cases) it(`refuses ${what}`, () => refusedAt(text, n, line));

  it("refuses an empty file, naming no line", () => {
    for (const text of ["", "\n\n", "\uFEFF", "  \r\n"]) {
      const e = refusalOf(text);
      assert.equal(e.line, "The file is empty: it may be only half synced.");
      assert.equal(e.at, null);
    }
  });
});

describe("checkDesign", () => {
  it("names the colours and styles Studio uses, by their jobs", () => {
    assert.deepEqual(REQUIRED_COLORS, ["background", "text", "text-muted", "accent", "text-accent", "line", "notice", "surface-soft", "primary", "on-primary",
      "background-dark", "text-dark", "text-muted-dark", "accent-dark", "text-accent-dark", "line-dark", "notice-dark", "surface-soft-dark", "primary-dark", "on-primary-dark"]);
    assert.deepEqual(REQUIRED_STYLES, ["display", "headline", "section", "title", "lead", "body", "ui", "label", "stat", "script"]);
  });

  it("passes the fixture, with nothing to note", () => {
    assert.deepEqual(checkDesign(fresh()), { faults: [], notes: [] });
  });

  it("names each colour Studio uses that is missing", () => {
    for (const key of REQUIRED_COLORS) {
      const data = fresh();
      delete data.colors[key];
      assert.deepEqual(checkDesign(data), { faults: [`colors has no ${key}.`], notes: [] }, key);
    }
  });

  it("names the key and the value of a colour that is not #RRGGBB, and takes lower case", () => {
    const faultOf = (value) => {
      const data = fresh();
      data.colors.accent = value;
      return checkDesign(data).faults;
    };
    assert.deepEqual(faultOf("#17B32"), ['colors.accent is "#17B32", not a colour like "#173B32".']);
    assert.deepEqual(faultOf("B9A6D8"), ['colors.accent is "B9A6D8", not a colour like "#173B32".']);
    assert.deepEqual(faultOf("#B9A6D8FF"), ['colors.accent is "#B9A6D8FF", not a colour like "#173B32".']);
    assert.deepEqual(faultOf("#B9A6DG"), ['colors.accent is "#B9A6DG", not a colour like "#173B32".']);
    assert.deepEqual(faultOf("{colors.lavender}"), ['colors.accent is "{colors.lavender}", not a colour like "#173B32".']);
    assert.deepEqual(faultOf(173032), ['colors.accent is 173032, not a colour like "#173B32".']);
    assert.deepEqual(faultOf({ light: "#B9A6D8" }), ['colors.accent is a set of keys, not a colour like "#173B32".']);
    assert.deepEqual(faultOf("lavender, the soft accent of the whole brand, used sparingly"), ['colors.accent is "lavender, the soft accent of the whole b…", not a colour like "#173B32".']);
    assert.deepEqual(faultOf("#b9a6d8"), []);
  });

  it("names each style Studio uses that is missing", () => {
    for (const style of REQUIRED_STYLES) {
      const data = fresh();
      delete data.typography[style];
      assert.deepEqual(checkDesign(data), { faults: [`typography has no ${style}.`], notes: [] }, style);
    }
  });

  it("wants each style to have a font's name and a whole-number weight", () => {
    const faultOf = (change) => {
      const data = fresh();
      change(data.typography);
      return checkDesign(data).faults;
    };
    assert.deepEqual(faultOf((t) => { t.stat.fontWeight = "bold"; }), ['typography.stat.fontWeight is "bold", not a whole number from 1 to 1000.']);
    assert.deepEqual(faultOf((t) => { t.stat.fontWeight = "600"; }), ['typography.stat.fontWeight is "600", not a whole number from 1 to 1000.']);
    assert.deepEqual(faultOf((t) => { t.stat.fontWeight = 600.5; }), ["typography.stat.fontWeight is 600.5, not a whole number from 1 to 1000."]);
    assert.deepEqual(faultOf((t) => { t.stat.fontWeight = 0; }), ["typography.stat.fontWeight is 0, not a whole number from 1 to 1000."]);
    assert.deepEqual(faultOf((t) => { t.stat.fontWeight = 1001; }), ["typography.stat.fontWeight is 1001, not a whole number from 1 to 1000."]);
    assert.deepEqual(faultOf((t) => { delete t.stat.fontWeight; }), ["typography.stat has no fontWeight."]);
    assert.deepEqual(faultOf((t) => { delete t.stat.fontFamily; }), ["typography.stat has no fontFamily."]);
    assert.deepEqual(faultOf((t) => { t.stat.fontFamily = 400; }), ["typography.stat.fontFamily is 400, not a font's name."]);
    assert.deepEqual(faultOf((t) => { t.stat.fontFamily = ""; }), ['typography.stat.fontFamily is "", not a font\'s name.']);
    assert.deepEqual(faultOf((t) => { t.stat = "big"; }), ["typography.stat is not a style with a fontFamily and a fontWeight."]);
    assert.deepEqual(faultOf((t) => { t.stat.fontWeight = 1000; t.label.fontWeight = 1; }), []);
  });

  it("lists every fault at once, the colours first", () => {
    const data = fresh();
    delete data.typography.stat;
    data.colors.accent = "#17B32";
    delete data.colors["notice-dark"];
    assert.deepEqual(checkDesign(data).faults, ['colors.accent is "#17B32", not a colour like "#173B32".', "colors has no notice-dark.", "typography has no stat."]);
  });

  it("wants colors and typography as sets of named values", () => {
    assert.deepEqual(checkDesign({}), { faults: ["The front matter has no colors.", "The front matter has no typography."], notes: [] });
    assert.deepEqual(checkDesign({ colors: "red", typography: 3 }), { faults: ["colors is not a set of named colours.", "typography is not a set of named styles."], notes: [] });
    assert.deepEqual(checkDesign(null).faults, ["The front matter has no colors.", "The front matter has no typography."]);
  });

  it("never asks for the palette's names: evergreen renamed forest passes, and so does no palette at all", () => {
    const renamed = fresh();
    renamed.colors = Object.fromEntries(Object.entries(renamed.colors).map(([key, value]) => [key === "evergreen" ? "forest" : key, value]));
    assert.deepEqual(checkDesign(renamed), { faults: [], notes: [] });
    const jobsOnly = fresh();
    jobsOnly.colors = Object.fromEntries(REQUIRED_COLORS.map((key) => [key, jobsOnly.colors[key]]));
    assert.deepEqual(checkDesign(jobsOnly), { faults: [], notes: [] });
  });

  it("notes a family Studio does not carry, once, and does not fault it", () => {
    const data = fresh();
    data.typography.headline.fontFamily = "Playfair Display";
    data.typography.section.fontFamily = "Playfair Display";
    assert.deepEqual(checkDesign(data), { faults: [], notes: ["Playfair Display is not carried by Studio, so videos use a fallback font for it until a release adds it."] });
  });

  it("knows a carried family whatever its case, and names it as Studio spells it", () => {
    const data = fresh();
    for (const style of Object.values(data.typography)) if (style.fontFamily === "Bodoni Moda") style.fontFamily = "bodoni moda";
    assert.deepEqual(checkDesign(data), { faults: [], notes: [] });
    data.typography.title = { ...data.typography.title, fontFamily: "JOSEFIN SANS", fontWeight: 700 };
    assert.deepEqual(checkDesign(data).notes, ["Josefin Sans 700 is not carried by Studio, so videos use its nearest weight until a release adds it."]);
  });

  it("notes each weight of a carried family that Studio has no file for, and none of those project.js carries", () => {
    const carried = new Map();
    for (const font of HELD_FONTS.filter((f) => f.style === "normal")) carried.set(font.family, [...(carried.get(font.family) || []), font.weight]);
    assert.deepEqual([...carried.keys()].sort(), ["Allison", "Bodoni Moda", "Josefin Sans"]);
    for (const [family, weights] of carried) {
      for (let weight = 100; weight <= 900; weight += 100) {
        const data = fresh();
        data.typography.title = { ...data.typography.title, fontFamily: family, fontWeight: weight };
        const expected = weights.includes(weight) ? [] : [`${family} ${weight} is not carried by Studio, so videos use its nearest weight until a release adds it.`];
        assert.deepEqual(checkDesign(data), { faults: [], notes: expected }, `${family} ${weight}`);
      }
    }
  });
});

describe("readDesign", () => {
  it("reads and checks the fixture", () => {
    const { data, body } = readFrontMatter(fixture);
    assert.deepEqual(readDesign(fixture), { data, body, faults: [], notes: [] });
  });

  it("makes a refusal its one fault, and lets any other error through", () => {
    assert.deepEqual(readDesign(withLine(12, '  evergreen:\t"#173B32"')), { data: null, body: null, faults: ["Line 12 has a tab: the front matter takes spaces only."], notes: [] });
    assert.throws(() => readDesign(fixtureBytes), TypeError);
  });

  it("gives a file that reads but fails the check, with its faults and notes", () => {
    const read = readDesign(edited({ 43: '  accent: "#17B32"', 83: "    fontFamily: Playfair Display" }));
    assert.equal(read.data.colors.accent, "#17B32");
    assert.deepEqual(read.faults, ['colors.accent is "#17B32", not a colour like "#173B32".']);
    assert.deepEqual(read.notes, ["Playfair Display is not carried by Studio, so videos use a fallback font for it until a release adds it."]);
  });
});

describe("rgba", () => {
  it("writes a colour with its alpha as CSS does", () => {
    assert.equal(rgba("#173B32", 0.45), "rgba(23, 59, 50, 0.45)");
    assert.equal(rgba("#ffffff", 1), "rgba(255, 255, 255, 1)");
    assert.equal(rgba("#000000", 0), "rgba(0, 0, 0, 0)");
  });

  it("throws on a colour that is not #RRGGBB, or an alpha that is not from 0 to 1", () => {
    for (const hex of ["#17B32", "173B32", "#173B3G", "", undefined]) assert.throws(() => rgba(hex, 0.5), Error, String(hex));
    for (const alpha of [-0.1, 1.5, "0.5", Number.NaN, undefined]) assert.throws(() => rgba("#173B32", alpha), Error, String(alpha));
  });
});

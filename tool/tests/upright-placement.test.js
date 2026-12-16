// Where captions and graphics go on an upright 1080 by 1920 frame (spec 2026-12-14 caption placement, approved by Jason 14 Dec).
// One rule, said once in project.js and used by every upright project: a Reel, an upright main video, an upright explainer and a Reel
// Kit edit. A page that is upright at another size has the same rule in its own pixels; a page that is not upright (a wide main video, a
// planned script before its recording) has it as a condition, for an upright version; a session clip has none. brand.md and Reel Kit's
// STYLE.md say the same figures, and the style pack's caption places keep Reel Kit's caption boxes inside the caption band.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { UPRIGHT_RULE, projectFiles } from "../project.js";
import { reelKitNotes } from "../reel-kit-project.js";
import { BUILT_IN_DESIGN } from "./designs.js";

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const GUIDANCE = read("./fixtures/hyperframes-0.8.208/init/CLAUDE.md");
const CLI = "/Users/sallie/BRIMM Video Work/.toolchain/hyperframes-0.8.208/node_modules/hyperframes/bin/hyperframes.mjs";
const WIDE = { seconds: 6, fps: 30, width: 1920, height: 1080, bytes: 4830125 };
const TALL = { ...WIDE, width: 1080, height: 1920 };
const WORDS = [{ w: "Know", start: 0.5, end: 0.8 }, { w: "your", start: 0.8, end: 1.0 }, { w: "costs.", start: 1.0, end: 1.6 }];
const main = (over = {}) => ({
  kind: "main", name: "Pricing talk", part: "main", id: "2026-12-14-mac-studio-3fa9c1", facts: WIDE, words: WORDS, spellings: [], plan: null, reels: [],
  guidance: GUIDANCE, video: "/Users/sallie/BRIMM Video Work/E/working copy/k.mp4", cli: CLI, logos: [], createdAt: "2026-12-14T15:00:00.000Z", design: BUILT_IN_DESIGN, ...over
});
const reel = (over = {}) => main({ kind: "reel", part: { reel: 2 }, stretch: { start: 0.5, end: 1.6 }, ...over });
const clip = (over = {}) => main({ kind: "clip", clip: 3, name: undefined, part: undefined, ...over });
const TELEPROMPTER = "Know your costs.\n";
const hers = (over = {}) => main({ short: true, facts: { ...TALL, sound: true }, video: "/Users/sallie/BRIMM Video Work/E/working copy/v.m4a", explainer: { voice: "sallie", teleprompter: TELEPROMPTER }, ...over });
const heygen = (over = {}) => main({ short: true, words: [], video: undefined, facts: { seconds: 12, width: 1080, height: 1920, fps: 30 }, explainer: { voice: "heygen", teleprompter: TELEPROMPTER }, ...over });

/** The rule's line in a project's notes, or undefined. */
const uprightLine = (files) => files.get("CLAUDE.md").split("\n").find((line) => line.startsWith("- **Upright frame.**"));

/** The figures the rule gives, as each text that states it writes them. */
const FIGURES = ["15%", "288 px", "82%", "1574 px", "8%", "86 px", "60%", "1152 px", "885 px", "70%", "1344 px", "81%", "1555 px", "bottom: 365px", "690 px", "68%", "1306 px"];
const says = (text, figure) => new RegExp(`(?<![\\d.])${figure.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);

describe("the rule for an upright frame, in a project's notes", () => {
  it("is in a Reel's notes, an upright main video's, a short upright video's and an upright explainer's, in either voice, once, the same line in each", () => {
    const lines = [reel(), reel({ facts: TALL }), main({ facts: TALL }), main({ facts: TALL, short: true }), hers(), heygen(), hers({ video: undefined })].map((input) => {
      const files = projectFiles(input);
      assert.equal(files.get("CLAUDE.md").split("\n").filter((line) => line.startsWith("- **Upright frame.**")).length, 1, JSON.stringify(input.kind));
      assert.equal(files.get("AGENTS.md"), files.get("CLAUDE.md"));
      return uprightLine(files);
    });
    assert.equal(new Set(lines).size, 1);
  });
  it("is not in a session clip's notes, whatever its shape", () => {
    for (const input of [clip(), clip({ facts: TALL })]) assert.equal(uprightLine(projectFiles(input)), undefined, JSON.stringify(input.facts));
  });
  it("is in a page's notes that is not upright, a wide main video's, a short one's, a square one's and a planned script's before its recording, as a condition for an upright version, with the 1080 by 1920 figures and the word to scale them", () => {
    const lines = [main(), main({ short: true }), main({ facts: { ...WIDE, width: 1080, height: 1080 } }), main({ video: undefined, words: [] }), main({ video: undefined, words: [], facts: TALL })].map((input) => {
      const files = projectFiles(input);
      assert.equal(files.get("CLAUDE.md").split("\n").filter((line) => line.startsWith("- **Upright frame.**")).length, 1, JSON.stringify(input.facts));
      return uprightLine(files);
    });
    assert.equal(new Set(lines).size, 1);
    const [line] = lines;
    assert.match(line, /^- \*\*Upright frame\.\*\* This frame is not upright\. If she films it upright, or asks for an upright version, these places go on that frame/);
    assert.doesNotMatch(line, /This frame is upright/);
    assert.match(line, /scale/);
    for (const figure of FIGURES) assert.ok(says(line, figure), figure);
  });
  it("is in every project's notes whose rule about captions sends captions to it", () => {
    for (const input of [main(), main({ short: true }), main({ video: undefined, words: [] }), main({ facts: TALL }), reel(), hers(), heygen()]) {
      const notes = projectFiles(input).get("CLAUDE.md");
      assert.ok(notes.includes("where the rule **Upright frame** says"), JSON.stringify(input.facts));
      assert.ok(uprightLine(projectFiles(input)), JSON.stringify(input.facts));
    }
  });
  it("gives an upright page of another size the same rule in that page's own pixels, never 1080 by 1920's", () => {
    // An iPhone screen recording's working copy (1179 by 2556 made 884 by 1920), a downloaded 720 by 1280, a 3:4 clip's 1440 by 1920, and
    // `workcopy --4k`'s 2160 by 3840: each page is the working copy's own size (indexHtml).
    const want = {
      "884x1920": ["884 by 1920", "288 px", "1574 px", "71 px", "1152 px", "724 px", "1344 px", "1555 px", "bottom: 365px", "564 px", "x 160 to 724", "x 71 to 724", "maxWidth: 564", "1306 px"],
      "720x1280": ["720 by 1280", "192 px", "1050 px", "58 px", "768 px", "590 px", "896 px", "1037 px", "bottom: 243px", "460 px", "x 130 to 590", "maxWidth: 460", "870 px"],
      "1440x1920": ["1440 by 1920", "288 px", "1574 px", "115 px", "1180 px", "1555 px", "bottom: 365px", "920 px", "x 260 to 1180", "maxWidth: 920"],
      "2160x3840": ["2160 by 3840", "576 px", "3149 px", "173 px", "2304 px", "1771 px", "2688 px", "3110 px", "bottom: 730px", "1382 px", "maxWidth: 1382", "2611 px"]
    };
    for (const [size, figures] of Object.entries(want)) {
      const [width, height] = size.split("x").map(Number);
      const files = projectFiles(main({ facts: { ...WIDE, width, height } }));
      const line = uprightLine(files);
      assert.ok(line, size);
      assert.match(line, new RegExp(`This frame is upright, ${width} by ${height}\\.`), size);
      assert.ok(!line.includes("1080 by 1920"), `${size}: ${line}`);
      for (const figure of figures) assert.ok(line.includes(figure), `${size} does not say ${figure}: ${line}`);
      for (const percent of ["15%", "82%", "8%", "60%", "70%", "81%", "68%"]) assert.ok(says(line, percent), `${size}: ${percent}`);
      // The page is the size the rule says.
      assert.match(files.get("index.html"), new RegExp(`width=${width}, height=${height}`));
    }
  });
  it("is, on a 1080 by 1920 page, the line project.js exports, which a Reel Kit edit's notes hold too", () => {
    assert.equal(uprightLine(projectFiles(reel())), UPRIGHT_RULE);
    const notes = reelKitNotes({ key: "reel 2", name: "Pricing talk, Reel 2, hi-fi", mode: "hifi", version: 1 });
    assert.equal(notes.split("\n").filter((line) => line === UPRIGHT_RULE).length, 1);
    // Ahead of the Reel Kit line and the last rule, as sharedRules places its own.
    const lines = notes.split("\n");
    assert.ok(lines.indexOf(UPRIGHT_RULE) < lines.findIndex((line) => line.startsWith("- **When she is done.**")));
  });
  it("keeps a wide main video's words: it has no captions drawn on it", () => {
    const captions = projectFiles(main()).get("CLAUDE.md").split("\n").find((line) => line.startsWith("- **Captions.**"));
    assert.match(captions, /^- \*\*Captions\.\*\* A wide main video has no captions drawn on it\./);
  });
  it("gives every figure of the rule, says it replaces HyperFrames' own for a portrait frame, and fits a caption with fitTextFontSize's maxWidth: 690", () => {
    const line = uprightLine(projectFiles(reel()));
    for (const figure of FIGURES) assert.ok(says(line, figure), figure);
    assert.match(line, /replace[s]? HyperFrames' own/);
    assert.match(line, /captions guide/);
    assert.match(line, /`fitTextFontSize`/);
    assert.match(line, /`maxWidth: 690`/);
    assert.match(line, /never over her face/);
    assert.match(line, /chin/);
    assert.match(line, /top corner/);
    assert.match(line, /carries the words being said/);
  });
  it("leaves the old figures, Meta's ad zone, out of every rule an upright project's notes hold", () => {
    for (const input of [reel(), main({ facts: TALL }), hers()]) {
      const notes = projectFiles(input).get("CLAUDE.md");
      const rules = notes.slice(0, notes.indexOf("\n# This project"));
      assert.doesNotMatch(rules, /14%|35%/, JSON.stringify(input.kind));
    }
  });
});

describe("the figures for an upright frame are the same in project.js, brand.md and Reel Kit's STYLE.md", () => {
  const texts = {
    "project.js (a Reel's notes)": uprightLine(projectFiles(reel())),
    "brand.md": read("../brand/brand.md"),
    "STYLE.md": read("../brand/reel-kit/STYLE.md")
  };
  it("each gives every figure", () => {
    for (const [name, text] of Object.entries(texts)) for (const figure of FIGURES) assert.ok(says(text, figure), `${name} does not say ${figure}`);
  });
  it("none keeps the top 14% and the bottom 35% as the rule", () => {
    for (const [name, text] of Object.entries(texts)) {
      assert.doesNotMatch(text, /top 14%/, name);
      assert.doesNotMatch(text, /out of the top|bottom 35% (?:of the frame|kept clear)|and bottom 35%/, name);
    }
  });
  it("STYLE.md says it overrides the kit's own safe zones, and that a top set item by item is 288 px or lower", () => {
    const flat = texts["STYLE.md"].replace(/\s+/g, " ");
    assert.match(flat, /overrides? the kit's own safe zones/);
    assert.match(flat, /288 px or lower/);
    for (const mode of ["Captions", "Lo-fi", "Showcase", "Hi-fi"]) assert.ok(flat.includes(mode), mode);
  });
});

describe("Reel Kit's caption places in the shipped style pack", () => {
  const pack = JSON.parse(read("../brand/reel-kit/style.json"));
  const BAND = { top: 1344, floor: 1574 };
  // The kit's caption boxes (reel-kit 1.2.0, kit/reel.css .cap and kit/reel-lofi.css .kc): each hangs from the pack's y, and is its type's
  // size times its line height, plus its padding above and below. Hi-fi's plain caption and lo-fi's take the pack's size; the other styles
  // keep the kit's own. Estimates, as the research's were: within a few pixels.
  const HIFI = { plain: { size: null, lineHeight: 1.1, padding: 12 + 15 }, big: { size: 84, lineHeight: 1.1, padding: 10 + 14 }, strike: { size: 84, lineHeight: 1.1, padding: 10 + 14 }, thesis: { size: 112, lineHeight: 1, padding: 6 + 18 }, huge: { size: 150, lineHeight: 1.1, padding: 6 + 16 } };
  const LOFI = { plain: { size: null, lineHeight: 1.08, padding: 4 + 9 }, huge: { size: 124, lineHeight: 1.08, padding: 2 + 12 } };
  const box = (y, packSize, style) => ({ top: y, bottom: y + (style.size ?? packSize) * style.lineHeight + style.padding });

  it("are hi-fi 1430 and lo-fi 1420, with lo-fi lines of 20 characters at most", () => {
    assert.equal(pack.captions.hifi.y, 1430);
    assert.equal(pack.captions.lofi.y, 1420);
    assert.equal(pack.modes.lofi.max_chars, 20);
  });
  it("keep every hi-fi caption the pack uses, plain and each emphasis, inside the band from 70% to 82% down", () => {
    const { y, size } = pack.captions.hifi;
    for (const name of ["plain", ...pack.modes.hifi.emphasis]) {
      assert.ok(HIFI[name], `no box known for the hi-fi style ${name}`);
      const b = box(y, size, HIFI[name]);
      assert.ok(b.top >= BAND.top && b.bottom <= BAND.floor, `${name}: ${b.top}-${b.bottom.toFixed(1)}`);
    }
  });
  it("keep every lo-fi caption, plain and the karaoke's huge lines, inside the band from 70% to 82% down (lo-fi and showcase)", () => {
    const { y, size } = pack.captions.lofi;
    for (const [name, style] of Object.entries(LOFI)) {
      const b = box(y, size, style);
      assert.ok(b.top >= BAND.top && b.bottom <= BAND.floor, `${name}: ${b.top}-${b.bottom.toFixed(1)}`);
    }
  });
});

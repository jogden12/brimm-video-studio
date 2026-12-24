// Studio's prompt guide page (spec 2026-12-10-prompt-guide-design, "The page and its flowchart"): one HTML document built from the one list
// in prompts.js, a flowchart of the workflow with a box per step, then every prompt at its step and what Studio doesn't do. Pure: nothing is
// read or written, so the tests read the string.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NOT_HERE, PROMPTS, STEPS } from "../prompts.js";
import { pageHtml } from "../prompts-page.js";

const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const PAGE = pageHtml({ version: "1.2.0" });

/** One step's section of the page: from its opening tag to its close. */
function sectionOf(html, id) {
  const start = html.indexOf(`<section id="step-${id}"`);
  assert.notEqual(start, -1, `a section for the step "${id}"`);
  return html.slice(start, html.indexOf("</section>", start));
}

const count = (text, part) => text.split(part).length - 1;

describe("the prompt guide page", () => {
  it("is one whole HTML document", () => {
    assert.match(PAGE, /^<!DOCTYPE html>\n<html lang="en">/);
    assert.match(PAGE, /<\/html>\n$/);
    assert.match(PAGE, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  });

  it("holds every step, every prompt and every \"not here\" line", () => {
    for (const step of STEPS) {
      const section = sectionOf(PAGE, step.id);
      assert.ok(section.includes(`<h2>${esc(step.title)}</h2>`), `the title of "${step.id}"`);
      assert.ok(section.includes(esc(step.line)), `the line of "${step.id}"`);
    }
    for (const p of PROMPTS) {
      for (const id of p.steps) {
        const section = sectionOf(PAGE, id);
        assert.ok(section.includes(`<q>${esc(p.say)}</q>`), `"${p.say}" at the step "${id}"`);
        for (const also of p.also) assert.ok(section.includes(`<q>${esc(also)}</q>`), `"${also}" beside "${p.say}" at "${id}"`);
        assert.ok(section.includes(esc(p.does)), `what "${p.say}" does, at "${id}"`);
      }
    }
    const notHere = PAGE.slice(PAGE.indexOf('<section id="not-here"'));
    assert.ok(notHere.includes("<h2>What Studio doesn't do</h2>"));
    for (const n of NOT_HERE) assert.ok(notHere.includes(esc(n.line)), `the "not here" line for "${n.key}"`);
    assert.ok(notHere.includes(esc("Do it in the library window: choose the video, then Free up space.")), "freeing space is said to be the library window's");
    assert.ok(notHere.includes(esc("Do it in the library window: choose the video, then Move to Trash….")), "the Trash is said to be the library window's");
    assert.ok(notHere.includes(esc("To delete a video, use the library window: choose the video. Delete from Dropbox… takes its recording out of Dropbox; Move to Trash… takes this Mac's files.")), "deleting a video is said to be the library window's");
  });

  it("shows a placeholder as written, escaped", () => {
    assert.ok(PAGE.includes("<q>Show me the plan for &lt;title&gt;</q>"));
    assert.ok(PAGE.includes("<q>Call it …</q>"));
    assert.ok(!PAGE.includes("<title>Show"), "no placeholder left raw");
  });

  it("the flowchart has a box per step, in order, each linking to its section", () => {
    const flow = PAGE.slice(PAGE.indexOf('<nav class="flow"'), PAGE.indexOf("</nav>"));
    const boxes = [...flow.matchAll(/<a class="step[^"]*" href="#step-([a-z0-9-]+)">([^<]*)<\/a>/g)];
    assert.deepEqual(boxes.map((m) => m[1]), STEPS.map((s) => s.id));
    assert.deepEqual(boxes.map((m) => m[2]), STEPS.map((s) => esc(s.title)));
    const sections = [...PAGE.matchAll(/<section id="step-([a-z0-9-]+)"/g)].map((m) => m[1]);
    assert.deepEqual(sections, STEPS.map((s) => s.id));
  });

  it("splits after choosing how to edit it, three ways, and joins again at the hand-off", () => {
    const flow = PAGE.slice(PAGE.indexOf('<nav class="flow"'), PAGE.indexOf("</nav>"));
    const branches = flow.slice(flow.indexOf('<div class="branches">'));
    const at = (id) => flow.indexOf(`href="#step-${id}"`);
    assert.ok(at("edit") < flow.indexOf('<div class="branches">'), "the split comes after choosing how to edit it");
    for (const name of ["HyperFrames", "Reel Kit", "As it is"]) assert.ok(branches.includes(`<p class="branch-name">${name}</p>`), name);
    const start = flow.indexOf('<div class="branches">');
    const end = flow.indexOf('<div class="apart-row">');
    assert.ok(start < end && end < at("handoff"), "the steps that stand apart come after the branches join, before the hand-off");
    for (const id of ["hyperframes", "reel-kit", "reel-kit-storyboard", "reel-kit-render"]) {
      assert.ok(at(id) > start && at(id) < end, `"${id}" sits in a branch`);
    }
    const inBranches = flow.slice(start, end);
    assert.ok(!inBranches.includes("apart"), "no branch ends in a step that stands apart, so each runs on to the hand-off");
    assert.equal(count(inBranches, '<span class="rest" aria-hidden="true"></span>'), 3, "each of the three branches runs down to where they join");
    assert.ok(!PAGE.includes(":has("), "no branch's line is hidden");
    const apart = flow.slice(end, at("handoff"));
    assert.match(apart, /<a class="step apart" href="#step-reel-kit-style">Your Reel Kit style<\/a>/, "the style is still a box linking to its section");
  });

  it("marks each Reel Kit prompt, and no other", () => {
    for (const p of PROMPTS) {
      for (const id of p.steps) {
        const section = sectionOf(PAGE, id);
        const marked = count(section, `<li class="kit"><q>${esc(p.say)}</q>`);
        const plain = count(section, `<li><q>${esc(p.say)}</q>`);
        assert.deepEqual([marked, plain], p.reelKit ? [1, 0] : [0, 1], `"${p.say}" at "${id}"`);
      }
    }
    const entries = PROMPTS.filter((p) => p.reelKit).reduce((sum, p) => sum + p.steps.length, 0);
    assert.equal(count(PAGE, 'class="kit"'), entries, "the mark is on Reel Kit's entries only");
  });

  it("has no script and nothing from the internet", () => {
    assert.ok(!/<script/i.test(PAGE));
    assert.ok(!/https?:\/\//i.test(PAGE));
    assert.ok(!/@import/i.test(PAGE));
    assert.ok(!/<link\b/i.test(PAGE));
    assert.ok(!/\bsrc=/i.test(PAGE));
    assert.deepEqual([...PAGE.matchAll(/url\(\s*([^)]*)\)/gi)].filter((m) => !m[1].startsWith("#")), []);
  });

  it("uses the brand's version 2.0 colours, square corners, and names Bodoni Moda and Josefin Sans without loading them", () => {
    for (const hex of ["#173B32", "#F4EFE6", "#E4DCEF", "#B9A6D8", "#675A7C", "#314F45"]) assert.ok(PAGE.includes(hex), hex);
    for (const hex of ["#1F2D42", "#E8E3DA", "#F8F7F5", "#CEBEAC", "#C1AD97", "#5C6D7E", "#8A7358"]) assert.ok(!PAGE.includes(hex), `${hex} is version 1.0's`);
    assert.doesNotMatch(PAGE, /--(navy|sand|dune|mist|fog|smoke)\b/);
    assert.ok(PAGE.includes('font-family: "Josefin Sans", -apple-system, sans-serif;'));
    assert.ok(!/@font-face/i.test(PAGE));
    for (const m of PAGE.matchAll(/border-radius:\s*([^;]+);/g)) assert.equal(m[1].trim(), "0", "every box is square");
    // Headlines: Bodoni Moda by name (Bodoni 72 and Didot are the Mac's own), sentence case, no tracking, never below 20px.
    const heads = PAGE.match(/h1, h2 \{([^}]*)\}/)[1];
    assert.match(heads, /font-family: "Bodoni Moda", "Bodoni 72", Didot, Georgia, serif;/);
    assert.doesNotMatch(heads, /text-transform|letter-spacing:\s*0\.\d/);
    for (const tag of ["h1", "h2"]) {
      const size = PAGE.match(new RegExp(`\\n${tag} \\{ font-size: ([\\d.]+)rem;`));
      assert.ok(size && Number(size[1]) * 16 >= 24, `${tag} is 24px or more`);
    }
    // Nothing bolder than Medium in Josefin Sans; Bodoni Moda's Section style is Semibold.
    const josefin = PAGE.replace(/h1, h2 \{[^}]*\}|\nh2 \{[^}]*\}/g, "");
    assert.ok(!/font-weight:\s*(bold|[6-9]00)/i.test(josefin), "nothing bolder than Medium");
  });

  it("names Studio's version, escaped", () => {
    assert.ok(PAGE.includes("1.2.0"));
    const odd = pageHtml({ version: '1.2.0 <beta> & "4"' });
    assert.ok(odd.includes("1.2.0 &lt;beta&gt; &amp; &quot;4&quot;"));
    assert.ok(!odd.includes("<beta>"));
  });

  it("escapes a step title or prompt holding < > & \"", () => {
    const list = {
      STEPS: [
        { id: "drop", title: 'Drop <it> & "in"', line: "Line <b> & \"c\"", lane: "main", stages: [] },
        { id: "edit", title: "Edit", line: "Choose.", lane: "main", stages: [] },
        { id: "handoff", title: "Hand off", line: "Done.", lane: "main", stages: [] },
        { id: "odd", title: "Odd <lane>", line: "Beside.", lane: "elsewhere", stages: [] }
      ],
      PROMPTS: [
        { say: 'Say <x> & "y"', also: ["Or <z>"], does: "Does <w> & \"v\"", steps: ["drop", "odd"], reelKit: true, card: true, when: {}, leads: [] }
      ],
      NOT_HERE: [{ key: "k", asks: ["a"], line: "Not <here> & \"there\"" }]
    };
    const page = pageHtml({ version: "1", list });
    for (const raw of ["<it>", "<b>", "<x>", "<z>", "<w>", "<here>", "<lane>"]) assert.ok(!page.includes(raw), `${raw} is escaped`);
    for (const text of ['Drop <it> & "in"', 'Line <b> & "c"', 'Say <x> & "y"', "Or <z>", 'Does <w> & "v"', 'Not <here> & "there"', "Odd <lane>"]) {
      assert.ok(page.includes(esc(text)), `${text} appears escaped`);
    }
    assert.equal(count(page, 'class="kit"'), 2);
  });

  it("builds from a list with no edit step: every step still a box and a section", () => {
    const list = { STEPS: [{ id: "a", title: "A", line: "a", lane: "main", stages: [] }, { id: "b", title: "B", line: "b", lane: "reel-kit", stages: [] }], PROMPTS: [], NOT_HERE: [] };
    const page = pageHtml({ version: "1", list });
    assert.deepEqual([...page.matchAll(/href="#step-([a-z]+)"/g)].map((m) => m[1]), ["a", "b"]);
    assert.deepEqual([...page.matchAll(/<section id="step-([a-z]+)"/g)].map((m) => m[1]), ["a", "b"]);
  });
});

// Today's page, from the function as it stood before a step could be put first (320dbea4, 13 Dec): the sha-256 of pageHtml({ version: "1.2.1" }).
// A change meant to change the page (prompts.js's list, or how prompts-page.js draws it) sets it anew, as the test's message says.
// Set anew on 15 Dec for the brand's version 2.0 (its colours, square boxes and Bodoni Moda headings); before it, e28b2c76….
// Set anew on 23 Dec for the "not here" line of freeing space (the library window, plan L4b); before it, e617568b….
// Set anew on 23 Dec for the "not here" line of deleting a video (Delete from Dropbox…, plan L4c); before it, a5b156c3….
// Set anew on 23 Dec for the two storyboard prompts, which name no side panel (her chat in the app, plan L5 part 3); before it, c19c7619….
const TODAY_SHA = "2369964b3923565290fc87f38dcbe1607430dfe0d9bcf381da661ba7afbde519";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** The rule a page with a step first adds at the end of its style, and only such a page: room between that step's section and the flowchart. */
const GAP = "section + .flow { margin-top: 1.25rem; }\n";

/** A page with a step first, put back as the whole page has it: the gap's rule taken out of its style, and the step's section moved from above
    the flowchart to its place in the list's order. Anything else `first` changed is still there, and shows against the whole page. */
function putBack(html, id) {
  const page = html.replace(`${GAP}</style>`, "</style>");
  const start = page.indexOf(`<section id="step-${id}"`);
  assert.ok(start !== -1 && start < page.indexOf('<nav class="flow"'), `the section "${id}" is above the flowchart`);
  const end = page.indexOf("</section>\n", start) + "</section>\n".length;
  const rest = page.slice(0, start) + page.slice(end);
  const next = STEPS[STEPS.findIndex((s) => s.id === id) + 1];
  const at = rest.indexOf(next ? `<section id="step-${next.id}"` : '<section id="not-here">');
  return rest.slice(0, at) + page.slice(start, end) + rest.slice(at);
}

describe("the guide with one step first: a how-to question's step, in a side panel that opens at the page's top (13 Dec)", () => {
  const WHOLE = pageHtml({ version: "1.2.1" });

  it("with no step first, or first null, is today's page byte for byte", () => {
    for (const [name, page] of [["no first", WHOLE], ["first null", pageHtml({ version: "1.2.1", first: null })]]) {
      const now = sha256(page);
      assert.equal(now, TODAY_SHA, `${name}: the guide page with no step first changed. If prompts.js or prompts-page.js was changed to change it, set TODAY_SHA to ${now}.`);
    }
  });

  it("puts the step she asked about before the flowchart, once: under the page's title, and not again below", () => {
    const page = pageHtml({ version: "1.2.1", first: "drop" });
    assert.equal(count(page, 'id="step-drop"'), 1, "its section is on the page once");
    const at = page.indexOf('id="step-drop"');
    assert.ok(page.indexOf("</header>") < at && at < page.indexOf('id="flow"'), "between the page's title and the flowchart");
    assert.equal(sectionOf(page, "drop"), sectionOf(WHOLE, "drop"), "the section as the whole page has it: its id, its prompts, its link to the flowchart");
    const flow = page.slice(page.indexOf('<nav class="flow"'), page.indexOf("</nav>"));
    assert.ok(flow.includes('<a class="step" href="#step-drop">Drop it in</a>'), "its box in the flowchart still leads to it");
    const below = [...page.slice(page.indexOf("</nav>")).matchAll(/<section id="step-([a-z0-9-]+)"/g)].map((m) => m[1]);
    assert.deepEqual(below, STEPS.map((s) => s.id).filter((id) => id !== "drop"), "below the flowchart, every other step in the list's order");
  });

  it("for each step, moves its section and nothing else: put back, with the gap's rule out, it is the whole page", () => {
    for (const step of STEPS) {
      const page = pageHtml({ version: "1.2.1", first: step.id });
      assert.equal(count(page, `id="step-${step.id}"`), 1, `"${step.id}" once`);
      assert.equal(putBack(page, step.id), WHOLE, `"${step.id}" first`);
    }
  });

  it("gives the flowchart under a step put first the room the whole page's intro gives it, by a rule no other page has", () => {
    const page = pageHtml({ version: "1.2.1", first: "edit" });
    assert.equal(count(page, GAP), 1, "the rule, once");
    assert.ok(page.includes(`${GAP}</style>`), "at the end of the style");
    assert.ok(page.includes(`</section>\n<nav class="flow" id="flow"`), "the flowchart right after the step's section, which the rule's selector names");
    assert.ok(!WHOLE.includes("section + .flow"), "the whole page has no such rule");
  });

  it("refuses a step that is not in the guide's list", () => {
    for (const first of ["nope", "", "Drop", 'drop"><script>']) {
      assert.throws(() => pageHtml({ version: "1.2.1", first }), /is not a step of the guide/, JSON.stringify(first));
    }
    const list = { STEPS: [{ id: "a", title: "A", line: "a", lane: "main", stages: [] }], PROMPTS: [], NOT_HERE: [] };
    assert.throws(() => pageHtml({ version: "1", list, first: "drop" }), /is not a step of the guide/, "a step of prompts.js, not of the list given");
    assert.equal(count(pageHtml({ version: "1", list, first: "a" }), 'id="step-a"'), 1, "a step of the list given");
  });
});

describe("a step's page beside the guide: gone (13 Dec)", () => {
  it("is no longer made: a how-to question's step comes first in the guide itself, in the side panel", async () => {
    const page = await import("../prompts-page.js");
    assert.equal(page.stepPageHtml, undefined);
  });
});

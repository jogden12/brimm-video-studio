// Studio's prompt guide page (spec 2026-12-10-prompt-guide-design, "The page and its flowchart"): one HTML document built from the one list
// in prompts.js, a flowchart of the workflow with a box per step, then every prompt at its step and what Studio doesn't do. Pure: nothing is
// read or written, so the tests read the string.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NOT_HERE, PROMPTS, STEPS } from "../prompts.js";
import { pageHtml, stepPageHtml } from "../prompts-page.js";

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

  it("uses the brand's colours and names Josefin Sans without loading it", () => {
    for (const hex of ["#1F2D42", "#E8E3DA", "#F8F7F5", "#CEBEAC", "#C1AD97", "#5C6D7E", "#8A7358"]) assert.ok(PAGE.includes(hex), hex);
    assert.ok(PAGE.includes('font-family: "Josefin Sans", -apple-system, sans-serif;'));
    assert.ok(!/@font-face/i.test(PAGE));
    assert.ok(!/font-weight:\s*(bold|[6-9]00)/i.test(PAGE), "nothing bolder than Medium");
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

describe("a step's page: the guide opened at one step (a how-to question, 11 Dec)", () => {
  it("sends the browser to that step's section of the guide, with no script and nothing loaded", () => {
    for (const step of STEPS) {
      const html = stepPageHtml(step.id);
      assert.ok(html.startsWith("<!DOCTYPE html>"), step.id);
      assert.ok(html.includes(`<meta http-equiv="refresh" content="0; url=index.html#step-${step.id}">`), step.id);
      assert.ok(html.includes(`<a href="index.html#step-${step.id}">`), step.id);
      assert.ok(PAGE.includes(`id="step-${step.id}"`), `the guide has the section ${step.id}`);
      assert.doesNotMatch(html, /<script|https?:|\bsrc=/i, step.id);
    }
  });

  it("is refused for a step not in the guide", () => {
    assert.throws(() => stepPageHtml("nope"));
    assert.throws(() => stepPageHtml('drop"><script>'));
  });
});

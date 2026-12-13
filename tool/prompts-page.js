// Studio's prompt guide page (spec 2026-12-10-prompt-guide-design, "The page and its flowchart"): the page Sallie's chat opens for "Show me
// the guide". One HTML document built from the one list in prompts.js: a flowchart of the workflow with a box per step, each a link to its
// section; one section per step with every prompt said there; then what Studio doesn't do. It names the Studio it describes.
//   pageHtml({ version, list, first })   the whole document; `list` is { STEPS, PROMPTS, NOT_HERE }, prompts.js's own unless a test gives one;
//                                        `first`, a step's id, puts that step's section before the flowchart (a how-to question's step)
//   stepPageHtml(id)                     a page beside it that opens the guide at one step, for a how-to question
// Pure: nothing is read or written (edit.js writes and opens it). No script, nothing from the internet, no font loaded: Josefin Sans by name,
// then the Mac's own sans-serif. Colours from tool/brand/brand.md, each pairing of words and ground one its contrast list allows.

import { NOT_HERE, PROMPTS, STEPS } from "./prompts.js";

/** Text made safe for HTML, in an element or a double-quoted attribute. */
const esc = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// The words a lane's column carries in the flowchart; a lane without a name here has none ("any" is its one box, "Any time").
const LANE_NAMES = { main: "Start to finish", session: "Client or group sessions", script: "From a script", "reel-kit": "Reel Kit" };
// Steps that are not a stage on the way: drawn apart, with no arrow into them.
const APART = new Set(["reel-kit-style"]);

const ARROW = '<span class="arrow" aria-hidden="true"></span>';

const box = (step) => `<a class="step${APART.has(step.id) ? " apart" : ""}" href="#step-${esc(step.id)}">${esc(step.title)}</a>`;

/** A column of boxes, an arrow between each and the next unless the next stands apart. */
const column = (steps) => `<div class="column">${steps.map((s, i) => (i > 0 && !APART.has(s.id) ? ARROW : "") + box(s)).join("")}</div>`;

const laneName = (lane) => (LANE_NAMES[lane] ? `<p class="lane-name">${esc(LANE_NAMES[lane])}</p>` : "");

/** Reel Kit's steps that are no stage on the way, beside the arrow from where the branches join to "Hand it off": a note, not a branch, so
    every branch runs on to the hand-off. With none, the arrow alone. */
function apartRow(apart, onward) {
  if (!apart.length) return onward ? ARROW : "";
  return (
    `<div class="apart-row">${onward ? ARROW : "<span></span>"}` +
    `<div class="apart-note"><p class="apart-name">Reel Kit, any time</p>${apart.map(box).join("")}</div></div>`
  );
}

/** The flowchart: the main lane down the middle, splitting after "Choose how to edit it" into HyperFrames, Reel Kit and "As it is", which
    join again at "Hand it off"; the other lanes beside it (below it on a narrow screen). Boxes come in the list's order. */
function flowchart(steps) {
  const main = steps.filter((s) => s.lane === "main");
  const edit = main.findIndex((s) => s.id === "edit");
  const kit = steps.filter((s) => s.lane === "reel-kit");
  let mainHtml;
  if (edit === -1) {
    mainHtml = column(main);
  } else {
    const handoff = main.findIndex((s, i) => i > edit && s.id === "handoff");
    const end = handoff === -1 ? main.length : handoff;
    const branch = (name, inner, more = "") =>
      `<div class="branch${more}">${ARROW}<p class="branch-name">${esc(name)}</p>${inner}<span class="rest" aria-hidden="true"></span></div>`;
    mainHtml =
      column(main.slice(0, edit + 1)) +
      ARROW +
      '<div class="branches">' +
      branch("HyperFrames", column(main.slice(edit + 1, end))) +
      branch("Reel Kit", column(kit.filter((s) => !APART.has(s.id))), " branch-kit") +
      branch("As it is", '<span class="pass">No edit</span>', " branch-pass") +
      "</div>" +
      apartRow(kit.filter((s) => APART.has(s.id)), end < main.length) +
      (end < main.length ? column(main.slice(end)) : "");
  }
  const beside = steps.filter((s) => s.lane !== "main" && (edit === -1 || s.lane !== "reel-kit"));
  const lanes = [...new Set(beside.map((s) => s.lane))];
  const side = lanes.map((lane) => `<div class="lane lane-${esc(lane)}">${laneName(lane)}${column(beside.filter((s) => s.lane === lane))}</div>`).join("");
  return (
    '<nav class="flow" id="flow" aria-label="The workflow">' +
    `<div class="lane lane-main">${laneName("main")}${mainHtml}</div>` +
    (side ? `<div class="side">${side}</div>` : "") +
    "</nav>"
  );
}

/** One prompt at a step: its words in quotes, a Reel Kit mark if it is Reel Kit's, its other wordings, and what it does. */
function entry(p) {
  const also = p.also.length ? `<span class="also">Also: ${p.also.map((a) => `<q>${esc(a)}</q>`).join(", ")}</span>` : "";
  const mark = p.reelKit ? ' <span class="mark">Reel Kit</span>' : "";
  return `<li${p.reelKit ? ' class="kit"' : ""}><q>${esc(p.say)}</q>${mark}${also}<span class="does">${esc(p.does)}</span></li>`;
}

function section(step, prompts) {
  const here = prompts.filter((p) => p.steps.includes(step.id));
  return (
    `<section id="step-${esc(step.id)}" class="lane-${esc(step.lane)}">` +
    `<h2>${esc(step.title)}</h2><p class="line">${esc(step.line)}</p>` +
    (here.length ? `<ul class="prompts">${here.map(entry).join("")}</ul>` : "") +
    '<a class="back" href="#flow">Back to the flowchart</a>' +
    "</section>"
  );
}

const CSS = `
:root {
  --navy: #1F2D42;
  --sand: #C1AD97;
  --dune: #CEBEAC;
  --mist: #E8E3DA;
  --fog: #5C6D7E;
  --smoke: #F8F7F5;
  --sand-line: #8A7358;
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--smoke);
  color: var(--navy);
  font-family: "Josefin Sans", -apple-system, sans-serif;
  font-weight: 400;
  line-height: 1.35;
}
main { max-width: 60rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1, h2 { font-weight: 500; text-transform: uppercase; letter-spacing: 0.10em; margin: 0; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.1rem; }
q { quotes: "\\201C" "\\201D" "\\2018" "\\2019"; }
a { color: var(--navy); }
a:focus-visible { outline: 2px solid var(--navy); outline-offset: 2px; }
.version { margin: 0.35rem 0 0; color: var(--fog); font-size: 0.9rem; }
.intro { margin: 0.75rem 0 1.25rem; }

.flow { display: grid; gap: 1.5rem; padding: 1rem 0.75rem; background: var(--mist); border-radius: 12px; }
@media (min-width: 48rem) { .flow { grid-template-columns: 2fr 1fr; align-items: start; padding: 1.25rem; } }
.side { display: grid; gap: 1.25rem; }
.lane-name, .branch-name, .apart-name { margin: 0 0 0.5rem; text-align: center; font-weight: 500; font-variant-caps: all-small-caps; letter-spacing: 0.20em; overflow-wrap: break-word; }
.branch-name, .apart-name { margin: 0.25rem 0; font-size: 0.85rem; letter-spacing: 0.10em; }
.column { display: flex; flex-direction: column; }
.step {
  display: block;
  padding: 0.6rem 0.5rem;
  background: var(--dune);
  border-radius: 8px;
  color: var(--navy);
  text-align: center;
  text-decoration: none;
  font-weight: 500;
  font-size: 0.95rem;
  overflow-wrap: break-word;
}
.step:hover { text-decoration: underline; }
.lane-reel-kit .step, .branch-kit .step { background: var(--sand); }
.step.apart { margin-top: 0.75rem; background: transparent; border: 2px dashed var(--sand-line); }
.arrow { position: relative; display: block; width: 2px; height: 1.1rem; margin: 0 auto 7px; background: var(--fog); }
.arrow::after {
  content: "";
  position: absolute;
  left: -5px;
  bottom: -7px;
  border-left: 6px solid transparent;
  border-right: 6px solid transparent;
  border-top: 7px solid var(--fog);
}
.branches { display: flex; gap: 0.5rem; border-top: 2px solid var(--fog); border-bottom: 2px solid var(--fog); }
.branch { display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; }
.branch-kit { flex-grow: 1.4; }
.branch-pass { flex-grow: 0.7; }
.branches .step { padding: 0.5rem 0.3rem; font-size: 0.8rem; }
.rest { flex: 1 0 1rem; width: 2px; margin: 0 auto; background: var(--fog); }
.apart-row { display: grid; grid-template-columns: 1fr auto 1fr; column-gap: 0.5rem; }
.apart-row > :first-child { grid-column: 2; align-self: stretch; height: auto; min-height: 1.1rem; }
.apart-note { grid-column: 3; padding: 0.5rem 0 0.75rem; }
.apart-note .step { margin-top: 0; font-size: 0.8rem; padding: 0.5rem 0.3rem; }
.pass { display: block; padding: 0.5rem 0.3rem; border: 2px dashed var(--fog); border-radius: 8px; text-align: center; font-size: 0.8rem; }

.more { margin: 1rem 0 0; }
section { margin-top: 2rem; padding-top: 1rem; border-top: 2px solid var(--mist); }
.line { margin: 0.4rem 0 0.75rem; }
.prompts { list-style: none; margin: 0; padding: 0; }
.prompts li { margin: 0 0 0.75rem; padding-left: 0.75rem; border-left: 3px solid var(--dune); }
.prompts li.kit { border-left-color: var(--sand-line); }
.prompts q { font-weight: 500; }
.mark {
  margin-left: 0.35rem;
  padding: 0 0.35rem;
  background: var(--sand);
  border-radius: 4px;
  font-size: 0.85rem;
  font-weight: 500;
  font-variant-caps: all-small-caps;
  letter-spacing: 0.10em;
  white-space: nowrap;
}
.also, .does { display: block; }
.also { color: var(--fog); font-size: 0.9rem; }
.also q { font-weight: 400; }
.back { display: inline-block; margin-top: 0.25rem; font-size: 0.9rem; color: var(--fog); }
#not-here ul { margin: 0.75rem 0 0; padding-left: 1.25rem; }
#not-here li { margin-bottom: 0.5rem; }
@media print { .flow { break-inside: avoid; } .back { display: none; } }
`;

/** What a page with a step first adds to its style, and only such a page: the room between that step's section and the flowchart under it that
    the intro gives the flowchart on the whole page. */
const FIRST_CSS = "section + .flow { margin-top: 1.25rem; }\n";

/** The whole page, for this Studio's version, from the list (prompts.js's, unless a test gives another). With `first`, a step's id, that step's
    section comes under the page's title, before the flowchart, and not again below it: a page in the side panel opens at its top, not partway
    down. With no `first` (or null), the page is the whole guide as it always was. A `first` that is not a step of the list is refused. */
export function pageHtml({ version, list = { STEPS, PROMPTS, NOT_HERE }, first = null } = {}) {
  const { STEPS: steps, PROMPTS: prompts, NOT_HERE: notHere } = list;
  const top = first == null ? null : steps.find((s) => s.id === first);
  if (first != null && !top) throw new Error(`${JSON.stringify(first)} is not a step of the guide.`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio guide</title>
<style>${CSS}${top ? FIRST_CSS : ""}</style>
</head>
<body>
<main>
<header>
<h1>Studio guide</h1>
<p class="version">BRIMM Video Studio ${esc(version)}</p>
<p class="intro">What to say in your Studio chat, step by step. Tap a step to see what you can say there.</p>
</header>
${top ? `${section(top, prompts)}\n` : ""}${flowchart(steps)}
<p class="more"><a href="#not-here">What Studio doesn't do</a></p>
${steps.filter((s) => s !== top).map((s) => section(s, prompts)).join("\n")}
<section id="not-here">
<h2>What Studio doesn't do</h2>
<ul>${notHere.map((n) => `<li>${esc(n.line)}</li>`).join("")}</ul>
<a class="back" href="#flow">Back to the flowchart</a>
</section>
</main>
</body>
</html>
`;
}

/** A step's page, beside the guide in its folder: it sends the browser on to that step's section of the guide, since `open` on a file keeps no
    #part of an address. No script and nothing loaded, as the guide; a link for a browser that does not move on by itself. A step not in the
    guide is refused. */
export function stepPageHtml(id) {
  if (!STEPS.some((s) => s.id === id)) throw new Error(`${id} is not a step of the guide.`);
  const to = `index.html#step-${id}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${to}">
<title>The guide</title>
</head>
<body>
<p><a href="${to}">Open the guide</a></p>
</body>
</html>
`;
}

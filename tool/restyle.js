// Bringing a project up to the new style, on request (spec 2026-12-15-style-from-design-file-design, "Projects already made"; plan Task 5).
//
// A project carries the style it was made with: brimm/design.md (the design file's bytes as they were), brimm/brand.md (Studio's rules for
// video), the font files its typography takes in assets/fonts/, and the @font-face lines of its page, which the app's agent has since built
// on. When Jason changes the design file, a project made before keeps its style until she or Jason asks to bring it up. Then Studio
// rewrites only its own style files there: brimm/design.md, brimm/brand.md, the font files, and a new brimm/style-change.md that says, by
// the colours' jobs, what changed and how to carry it into the page. It never touches index.html, the compositions or anything else the
// app's agent made: she asks the agent to "apply the new style from brimm/style-change.md".
//
// A project made before Studio took its style from the design file has no brimm/design.md. Its brimm/brand.md is the combined one of then:
// the brand's version 1.0 (Navy, Sand and Mist, which names #1F2D42), or version 2.0 as Studio carried it in the days between the two
// (navy discontinued). Its old brand.md is kept as brimm/brand-before.md, and its colours are mapped to the new ones by their jobs, from
// a fixed table of 1.0's (OLD_JOBS) or of 2.0's (TWO_JOBS, the 15 Dec values, never the copy built into Studio, which changes with the
// design file); the change list gives every @font-face line the page should have, since Studio does not touch it.
//
// The writes go one at a time, each to a temp name beside its file and renamed into place, with brimm/design.md last: a run that stopped
// leaves the project not yet current, and the next run finishes it. Nothing here decides which project, or says anything to her: edit.js
// `restyle` does (its words are here, for it to say).
import { createHash, randomUUID } from "node:crypto";
import * as nodeFs from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REQUIRED_COLORS, readDesign } from "./design-file.js";
import { brandText, fontsFor, styleStamp } from "./project.js";

/** The paths in a project that restyle may write: Studio's own style files, and nothing else. */
const STYLE_FILE = /^(brimm\/(design|brand|brand-before|style-change)\.md|assets\/fonts\/[^/]+)$/;
/** The style files, by their paths in a project. */
const DESIGN_MD = "brimm/design.md";
const BRAND_MD = "brimm/brand.md";
const BRAND_BEFORE_MD = "brimm/brand-before.md";
const STYLE_CHANGE_MD = "brimm/style-change.md";
const FONTS_DIR = "assets/fonts";

/** The brand's version 1.0, by the colours' jobs that Studio's rules use (tool/brand/brand.md at 13fce33e): the colour each job had then.
    `text-accent` is Sand as 1.0 set it on light grounds; `surface-soft` is Mist, the box behind words over the picture. */
export const OLD_JOBS = Object.freeze({ primary: "#1F2D42", text: "#1F2D42", background: "#F8F7F5", "surface-soft": "#E8E3DA", accent: "#C1AD97", "text-accent": "#8A7358", "text-muted": "#5C6D7E", line: "#CEBEAC" });
/** Version 1.0's names for its colours, as its brand.md named them, by their values. */
const OLD_NAMES = new Map([["#1F2D42", "Navy"], ["#F8F7F5", "Smoke"], ["#E8E3DA", "Mist"], ["#C1AD97", "Sand"], ["#8A7358", "Sand on light grounds"], ["#5C6D7E", "Fog"], ["#CEBEAC", "Dune"]]);
/** Version 1.0's faces, as a project of then held them and its page declared them (project.js FONTS at 13fce33e). Its italic Josefin Sans
    is no longer one of Studio's files. */
export const OLD_FONTS = Object.freeze([
  { file: "josefin-sans-latin-300-normal.woff2", family: "Josefin Sans", weight: 300, style: "normal", format: "woff2" },
  { file: "josefin-sans-latin-400-normal.woff2", family: "Josefin Sans", weight: 400, style: "normal", format: "woff2" },
  { file: "josefin-sans-latin-400-italic.woff2", family: "Josefin Sans", weight: 400, style: "italic", format: "woff2" },
  { file: "josefin-sans-latin-500-normal.woff2", family: "Josefin Sans", weight: 500, style: "normal", format: "woff2" },
  { file: "Allison-Regular.ttf", family: "Allison", weight: 400, style: "normal", format: "truetype" }
].map((font) => Object.freeze(font)));
/** A project made in version 1.0, as a look (styleOf): no stamp, its era, its colours by their jobs, its names and its faces. */
export const OLD_STYLE = Object.freeze({ stamp: null, era: "1.0", colors: OLD_JOBS, names: OLD_NAMES, fonts: OLD_FONTS });

/** One of Studio's own files, by its path from this file. */
const own = (path) => fileURLToPath(new URL(path, import.meta.url));
const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hex = (value) => String(value).toUpperCase();
/** "a", "a and b", "a, b and c". */
const inWords = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** A design as restyle compares it, its look: `stamp` (project.js styleStamp, or null), `era` (null for a design, "1.0" or "2.0" for a project
    made before the design file), `colors` by their jobs (null when the design cannot be read), `names` (each colour's name as the design's
    palette gives it, by its value, as project.js lookOf reads it from the prose), and `fonts` (the faces of HELD_FONTS its typography takes,
    fontsFor's; null when it cannot be read). `design` is { data, body, faults } as design-file.js readDesign gives them, with `name` and
    `sha256` for a stamp. */
export function styleOf(design) {
  const names = new Map();
  for (const [, name, value] of String(design?.body ?? "").matchAll(/^\| ([A-Za-z][A-Za-z ]*?) \| `(#[0-9A-Fa-f]{6})`/gm)) if (!names.has(hex(value))) names.set(hex(value), name);
  const stamp = typeof design?.name === "string" && typeof design?.sha256 === "string" ? styleStamp(design) : null;
  const whole = design && design.data !== null && typeof design.data === "object" && !(Array.isArray(design.faults) && design.faults.length > 0);
  if (!whole) return { stamp, era: null, colors: null, names, fonts: null };
  return { stamp, era: null, colors: design.data.colors, names, fonts: fontsFor(design.data, design.body).fonts };
}

/** The brand's version 2.0 as Studio carried it before the design file, by every colour's job (design-file.js REQUIRED_COLORS): the
    colour each job had then, the values of tool/brand/design-builtin.md on 15 Dec 2026. Fixed here, as OLD_JOBS fixes 1.0's: the built-in
    copy is brought up to each newer design file, and a 2.0 project compared with it would show no change while its page keeps these. */
export const TWO_JOBS = Object.freeze({
  background: "#F4EFE6", text: "#173B32", "text-muted": "#314F45", accent: "#B9A6D8", "text-accent": "#675A7C", line: "#B9A6D8", notice: "#D9A992",
  "surface-soft": "#E4DCEF", primary: "#173B32", "on-primary": "#FFFFFF", "background-dark": "#173B32", "text-dark": "#F4EFE6",
  "text-muted-dark": "#ABBAAE", "accent-dark": "#B9A6D8", "text-accent-dark": "#B9A6D8", "line-dark": "#B9A6D8", "notice-dark": "#314F45",
  "surface-soft-dark": "#314F45", "primary-dark": "#B9A6D8", "on-primary-dark": "#173B32"
});
/** Version 2.0's names for its colours, as its palette named them, by their values. */
const TWO_NAMES = new Map([["#173B32", "Evergreen"], ["#314F45", "Pine"], ["#ABBAAE", "Sage"], ["#F4EFE6", "Cream"], ["#E4DCEF", "Lilac"], ["#B9A6D8", "Lavender"], ["#675A7C", "Plum"], ["#D9A992", "Peach"], ["#FFFFFF", "White"]]);
/** Version 2.0's faces, as a project of then held them and its page declared them (Studio's HELD_FONTS on 15 Dec 2026). */
const TWO_FONTS = Object.freeze([
  { file: "BodoniModa-normal-400.ttf", family: "Bodoni Moda", weight: 400, style: "normal", format: "truetype" },
  { file: "BodoniModa-normal-500.ttf", family: "Bodoni Moda", weight: 500, style: "normal", format: "truetype" },
  { file: "BodoniModa-normal-600.ttf", family: "Bodoni Moda", weight: 600, style: "normal", format: "truetype" },
  { file: "josefin-sans-latin-300-normal.woff2", family: "Josefin Sans", weight: 300, style: "normal", format: "woff2" },
  { file: "josefin-sans-latin-400-normal.woff2", family: "Josefin Sans", weight: 400, style: "normal", format: "woff2" },
  { file: "josefin-sans-latin-500-normal.woff2", family: "Josefin Sans", weight: 500, style: "normal", format: "woff2" },
  { file: "Allison-Regular.ttf", family: "Allison", weight: 400, style: "normal", format: "truetype" }
].map((font) => Object.freeze(font)));
/** A project made in version 2.0 before the design file, as a look (styleOf): no stamp, its era, its colours by their jobs, its names and
    its faces, all as they were on 15 Dec 2026. */
export const TWO_STYLE = Object.freeze({ stamp: null, era: "2.0", colors: TWO_JOBS, names: TWO_NAMES, fonts: TWO_FONTS });

/** An error for a project's folder, or one of its style folders, that is not a plain folder: a link, a file or anything else. Nothing is
    read through it or written into it. */
const notAsMade = (path) => Object.assign(new Error(`${path} is not a folder as Studio made it`), { code: "NOTASMADE" });

/** Whether `path` is a plain folder (never a link to one); false when nothing is there. Throws notAsMade for anything else there. */
function plainFolder(fs, path) {
  let st;
  try {
    st = fs.lstatSync(path);
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
  if (st.isSymbolicLink() || !st.isDirectory()) throw notAsMade(path);
  return true;
}

/** The bytes of the file at `path`, or null when nothing is there. */
function bytesOf(fs, path) {
  try {
    return fs.readFileSync(path);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

/** The colours whose job changed from `before` to `after`, each { job, from, to, fromName, toName }: the jobs of version 1.0 for an era of
    1.0 (OLD_JOBS, in its order), else every job a design names (design-file.js REQUIRED_COLORS, in its order). null when `before` cannot
    be read. A name is null where the palette names none. */
function coloursChanged(before, after) {
  if (!before.colors || !after.colors) return null;
  const jobs = before.era === "1.0" ? Object.keys(OLD_JOBS) : REQUIRED_COLORS;
  return jobs
    .filter((job) => before.colors[job] !== undefined && hex(before.colors[job]) !== hex(after.colors[job]))
    .map((job) => ({ job, from: hex(before.colors[job]), to: hex(after.colors[job]), fromName: before.names.get(hex(before.colors[job])) ?? null, toName: after.names.get(hex(after.colors[job])) ?? null }));
}

/** The faces `of` has that `than` has not, by family, weight and slant. */
const facesOnlyIn = (of, than) => of.filter((f) => !than.some((g) => g.family === f.family && g.weight === f.weight && g.style === f.style));
/** Faces in words, a family once with its weights: "Bodoni Moda 400, 500 and 600", "Josefin Sans 400 italic". */
function facesInWords(faces) {
  const families = new Map();
  for (const f of faces) families.set(f.family, [...(families.get(f.family) ?? []), f.style === "normal" ? String(f.weight) : `${f.weight} ${f.style}`]);
  const each = [...families].map(([family, weights]) => `${family} ${inWords(weights)}`);
  return each.length < 3 ? each.join(each.length === 2 && each[0].includes(" and ") ? ", and " : " and ") : `${each.slice(0, -1).join(", ")}, and ${each[each.length - 1]}`;
}

/** A page's @font-face line for `font`, as project.js writes it into a page's <style>, without its indent. */
const faceLine = (f) => `@font-face { font-family: "${f.family}"; src: url("assets/fonts/${f.file}") format("${f.format}"); font-weight: ${f.weight}; font-style: ${f.style}; }`;
/** A colour as the change list says it: its name, when its palette gives one, and its value. */
const colourText = (name, value) => `${name ? `${name} ` : ""}\`${value}\``;

/** What a project was made with, in the change list's words. */
function madeWith(before) {
  if (before.era === "1.0") return "the brand's version 1.0 (Navy, Sand and Mist), before Studio took its style from the design file";
  if (before.era === "2.0") return "the brand's version 2.0 as Studio carried it, before Studio took its style from the design file";
  return before.stamp ?? "an earlier design";
}

/** The text of brimm/style-change.md: what bringing a project from the look `before` up to the look `after` changes, for the app's agent to
    carry into what it made. By the colours' jobs: each job whose colour changed, its old name and value and its new; for version 1.0 also
    the ground Mist was, and the jobs its table has no colour for. Then the faces added and dropped, and, when the faces changed or the
    earlier design can't be read, every @font-face line the page should have (its <style> is the agent's to change). `kept`: whether the
    old brimm/brand.md is kept as brimm/brand-before.md. */
export function styleChange(before, after, { kept = before.era !== null } = {}) {
  const colours = coloursChanged(before, after);
  const added = before.fonts ? facesOnlyIn(after.fonts, before.fonts) : [];
  const dropped = before.fonts ? facesOnlyIn(before.fonts, after.fonts) : [];
  const facesChanged = !before.fonts || added.length > 0 || dropped.length > 0;
  const lines = [
    "# The new style",
    "",
    `This project was made with ${madeWith(before)}, and was brought up to ${after.stamp} on request.`,
    "",
    "Studio changed only its own style files: `brimm/design.md`, `brimm/brand.md`, the fonts in `assets/fonts/` and this file. It did not touch `index.html`, the compositions or anything else made in HyperFrames: carry the change into them as this file says, and follow `brimm/design.md` for the rest of the design (its type sizes, spacing and corners), which may have changed too. Where a page and `brimm/design.md` differ, `brimm/design.md` wins, and `brimm/brand.md`, Studio's rules for video, wins over both. The project's notes (CLAUDE.md and AGENTS.md) still name the style it was made with. Where the notes name a colour, typeface or corner, this file, `brimm/design.md` and `brimm/brand.md` win.",
    ...(kept ? ["", "Its rules from before, the combined `brimm/brand.md` of then, are kept as `brimm/brand-before.md`."] : []),
    "",
    "## Colours, by their jobs",
    "",
    "Each colour is named by its job, as `brimm/design.md` names it. Where a page uses the old colour for a job, use the new one."
  ];
  if (colours === null) {
    lines.push("", "The design the project was made with can't be read, so here is every colour as it is now:", "");
    for (const job of REQUIRED_COLORS) if (after.colors[job] !== undefined) lines.push(`- \`${job}\`: ${colourText(after.names.get(hex(after.colors[job])), hex(after.colors[job]))}.`);
  } else if (colours.length === 0) lines.push("", "No colour changed in its job.");
  else {
    lines.push("");
    for (const c of colours) lines.push(`- \`${c.job}\`: ${colourText(c.fromName, c.from)} is now ${colourText(c.toName, c.to)}.`);
  }
  if (before.era === "1.0") {
    const ground = after.colors.background;
    lines.push("", `Mist \`#E8E3DA\` was also version 1.0's usual ground, and the box behind words over the picture: as a ground, its job is \`background\` now, ${colourText(after.names.get(hex(ground)), hex(ground))}.`);
    const lacked = ["notice", "on-primary"].filter((job) => after.colors[job] !== undefined).map((job) => `\`${job}\` (${colourText(after.names.get(hex(after.colors[job])), hex(after.colors[job]))})`);
    lines.push("", `Version 1.0's table has no colour for these jobs, which the design gives: ${inWords([...lacked, "each job's `-dark` colour, for a dark ground"])}.`);
  }
  lines.push("", "## Type", "");
  if (added.length) lines.push(`Added: ${facesInWords(added)}.`);
  if (dropped.length) lines.push(`Dropped: ${facesInWords(dropped)}. Their files stay in \`assets/fonts/\`, unused.`);
  if (facesChanged) {
    if (added.length || dropped.length) lines.push("");
    lines.push("Put these in the `<style>` of `index.html`, in place of the `@font-face` lines it has (Studio does not touch `index.html`):", "", "```css", ...after.fonts.map(faceLine), "```");
  } else lines.push("The fonts are the same.");
  return `${lines.join("\n")}\n`;
}

/** What bringing the project in `projectDir` up to `design` (design-store.js freshDesign's) would write, without writing it:
    - { state: "current", writes: [], change: "" } when its brimm/design.md has the design's bytes already;
    - else state "update" (its brimm/design.md is another design's) or "old" (it has none: it was made before the design file), with
      `writes`, each { path, bytes } in the order they go, and `change`, the text of brimm/style-change.md. They are: for "old", the old
      brimm/brand.md kept as brimm/brand-before.md, when no brand-before.md is there yet; each font file the design's typography takes that
      the project lacks or holds other bytes of; brimm/brand.md when it is not the design's rules (project.js brandText); the change list;
      and brimm/design.md, last. `era` ("1.0", "2.0" or null), `colours` (the jobs whose colour changed, or null when the earlier design
      cannot be read), `added` and `dropped` (faces) say what changes, for edit.js's words.
    The era of an "old" project is told by its old rules (brimm/brand-before.md, else brimm/brand.md): those that name #1F2D42, or none, are
    1.0's; others are 2.0's. Throws for a folder that is not a plain one (code NOTASMADE) and for a file that cannot be read. `fs` is
    node:fs unless a test gives another. */
export function restylePlan(projectDir, design, { fs = nodeFs } = {}) {
  const after = styleOf(design);
  if (typeof design?.text !== "string" || after.colors === null) throw new Error("restylePlan: a project is brought up to a design that passes the check, as design-store.js freshDesign gives it");
  if (!plainFolder(fs, projectDir)) throw Object.assign(new Error(`${projectDir} is not there`), { code: "ENOENT" });
  for (const folder of ["brimm", "assets", FONTS_DIR]) plainFolder(fs, join(projectDir, folder));
  const bytes = Buffer.from(design.text, "utf8");
  const held = bytesOf(fs, join(projectDir, DESIGN_MD));
  if (held && held.equals(bytes)) return { state: "current", writes: [], change: "" };
  const writes = [];
  let before;
  let kept = false;
  if (held) {
    const text = held.toString("utf8");
    before = styleOf({ ...readDesign(text), name: design.name, sha256: sha256Of(held) });
  } else {
    const brand = bytesOf(fs, join(projectDir, BRAND_MD));
    const beforeMd = bytesOf(fs, join(projectDir, BRAND_BEFORE_MD));
    const old = beforeMd ?? brand;
    before = old === null || /#1F2D42/i.test(old.toString("utf8")) ? OLD_STYLE : TWO_STYLE;
    if (!beforeMd && brand) writes.push({ path: BRAND_BEFORE_MD, bytes: brand });
    kept = Boolean(beforeMd || brand);
  }
  for (const font of after.fonts) {
    const ours = nodeFs.readFileSync(own(`./brand/fonts/${font.file}`));
    const theirs = bytesOf(fs, join(projectDir, FONTS_DIR, font.file));
    if (!theirs || !theirs.equals(ours)) writes.push({ path: `${FONTS_DIR}/${font.file}`, bytes: ours });
  }
  const rules = Buffer.from(brandText(design), "utf8");
  const brandNow = bytesOf(fs, join(projectDir, BRAND_MD));
  if (!brandNow || !brandNow.equals(rules)) writes.push({ path: BRAND_MD, bytes: rules });
  const change = styleChange(before, after, { kept });
  writes.push({ path: STYLE_CHANGE_MD, bytes: Buffer.from(change, "utf8") }, { path: DESIGN_MD, bytes });
  return {
    state: held ? "update" : "old",
    writes,
    change,
    era: before.era,
    colours: coloursChanged(before, after),
    added: before.fonts ? facesOnlyIn(after.fonts, before.fonts) : [],
    dropped: before.fonts ? facesOnlyIn(before.fonts, after.fonts) : []
  };
}

/** Write restylePlan's `writes` into the project in `projectDir`, in their order: each to a temp name beside its file (made new, never over
    anything), then renamed into place. A missing style folder is made; one that is not a plain folder, a path that is not one of Studio's
    style files, and a project folder that is not a plain one are refused before anything is written. A write that fails takes its temp file
    away and throws: what was written before it stays, and brimm/design.md, written last, is not yet the design's, so the next run finishes
    the rest. Nothing is ever deleted, and nothing but the style files is read or written. `fs` is node:fs unless a test gives another. */
export function applyRestyle(projectDir, writes, { fs = nodeFs } = {}) {
  for (const { path, bytes } of writes) {
    if (typeof path !== "string" || !STYLE_FILE.test(path) || path.split("/").some((part) => part === "." || part === "..") || !Buffer.isBuffer(bytes)) {
      throw new Error(`restyle writes only Studio's style files in a project, and ${JSON.stringify(path)} is not one`);
    }
  }
  if (!plainFolder(fs, projectDir)) throw Object.assign(new Error(`${projectDir} is not there`), { code: "ENOENT" });
  // Each folder on the way to a file, from the project's own: checked, all of them, before anything is written; made, when missing, as the writes reach it.
  const foldersOf = (path) => dirname(path).split("/").map((_, i, parts) => join(projectDir, ...parts.slice(0, i + 1)));
  for (const { path } of writes) for (const folder of foldersOf(path)) plainFolder(fs, folder);
  for (const { path, bytes } of writes) {
    for (const folder of foldersOf(path)) if (!plainFolder(fs, folder)) fs.mkdirSync(folder);
    const file = join(projectDir, path);
    const temp = join(dirname(file), `.${basename(file)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
    let written = false;
    try {
      fs.writeFileSync(temp, bytes, { flag: "wx" });
      written = true;
      fs.renameSync(temp, file);
    } catch (e) {
      // This run's temp file, written or cut short as it was written, is taken away; a file of that name that was there before (EEXIST) is not this run's.
      try {
        if (written || e.code !== "EEXIST") fs.rmSync(temp, { force: true });
      } catch {
        // A temp file that cannot be taken away is left: it is hidden, and no project reads it.
      }
      throw e;
    }
  }
}

// --- What edit.js `restyle` says ---

/** The colours that change, in a line's words, grouped by what they change from and to: "1 colour (accent: Lavender to #A08CC8)",
    "8 colours (primary and text: Navy to Evergreen; …)". A colour is said by its name, else its value. "" when none changes. */
function coloursInWords(colours) {
  if (!colours || colours.length === 0) return "";
  const groups = [];
  for (const c of colours) {
    const pair = `${c.fromName ?? c.from} to ${c.toName ?? c.to}`;
    const group = groups.find((g) => g.pair === pair);
    if (group) group.jobs.push(c.job);
    else groups.push({ pair, jobs: [c.job] });
  }
  return `${colours.length} colour${colours.length === 1 ? "" : "s"} (${groups.map((g) => `${inWords(g.jobs)}: ${g.pair}`).join("; ")})`;
}

/** What the plan changes, as the verbs of a line say it: `change` the colours, `add` and `drop` the faces, each in its form ("change" or
    "changes"). A plan whose earlier design cannot be read changes "its colours and fonts to the design file's". */
function changesInWords(plan, { change, add, drop }) {
  if (plan.colours === null) return `${change} its colours and fonts to the design file's`;
  const colours = coloursInWords(plan.colours);
  const faces = [...(plan.added.length ? [`${add} ${facesInWords(plan.added)}`] : []), ...(plan.dropped.length ? [`${drop} ${facesInWords(plan.dropped)}`] : [])];
  if (!colours && !faces.length) return `${change} no colour and no font`;
  if (!colours) return faces.join(" and ");
  return [`${change} ${colours}`, faces.join(" and ")].filter(Boolean).join(", ");
}

/** What a project made before the design file is told: the change is bigger. Said of version 1.0's alone, whose colours and faces all change. */
const BIGGER = "It was made before Studio took its style from the design file, so this is a bigger change, and the app's agent will redo more.";
const bigger = (plan) => (plan.era === "1.0" ? ` ${BIGGER}` : "");

/** What `restyle` without --apply says of `who` (the episode's name, "Reel 2 of <name>", or a plan's title in quotes): what bringing it up would change. */
export const restyleWould = (who, plan) =>
  `Bringing ${who} up to the new style would ${changesInWords(plan, { change: "change", add: "add", drop: "drop" })}.${bigger(plan)} Studio changes only its own style files in the project, never what was made in HyperFrames. Say yes to bring it up.`;
/** What `restyle --apply` says once it has: what changed, and what to ask the app's agent. */
export const restyleDone = (who, plan) =>
  `${who} is brought up to the new style, which ${changesInWords(plan, { change: "changes", add: "adds", drop: "drops" })}.${bigger(plan)} In HyperFrames, ask the app's agent to "apply the new style from brimm/style-change.md".`;
/** What it says of a project with the new style already. */
export const restyleCurrent = (who) => `${who} has the new style already, so nothing was changed.`;
/** What it says of a part with no HyperFrames project on this Mac, and of a plan with no project yet. */
export const restyleNoProject = (who) => `${who} has no HyperFrames project on this Mac, so there is nothing to bring up to the new style.`;
export const restyleNoProjectYet = (who) => `${who} has no HyperFrames project yet, so there is nothing to bring up to the new style.`;
/** What it says of a Reel Kit edit: its style is Reel Kit's, which she carries over there. */
export const restyleReelKit = (who) => `${who} is a Reel Kit edit, so it takes its style from Reel Kit: say "carry my style over" instead.`;
/** What it says of a project folder that is not as Studio made it, of style files that can't be read, and of a write that failed: the last two
    with the error's code, as references.js says one, so that Jason has something to go on. */
export const restyleNotAsMade = (who) => `The folder for ${who} on this Mac is not as it was made, so nothing was changed. Ask Jason.`;
export const restyleUnreadable = (who, code = "an error") => `The style files of ${who} couldn't be read (${code}), so nothing was changed. Ask Jason.`;
export const restyleFailed = (who, code = "an error") => `${who} couldn't be brought up to the new style: a file in its project couldn't be written (${code}). Say it again; if it says this again, ask Jason.`;
/** What it says when the design file is not fresh: `design` is design-store.js currentDesign's, whose line names the file and why ("DESIGN-2026.md
    cannot be reached, so Studio uses …"); its first half is said. A file that fails the check is Jason's to put right; one that cannot be
    reached may be on its way down from Dropbox. Never a last good copy: restyle brings a project up to the file itself or to nothing. */
export function restyleNotFresh(design) {
  const line = String(design?.line ?? "");
  const cut = line.indexOf(", so Studio uses");
  const head = cut > 0 ? line.slice(0, cut) : `${design?.name ?? "The design file"} cannot be reached`;
  return design?.reason === "bad" ? `${head}, so nothing was changed. Ask Jason.` : `${head}, so nothing was changed. Say it again in a few minutes; if it says this again, ask Jason.`;
}

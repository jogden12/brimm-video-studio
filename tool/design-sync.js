// Reel Kit's starting style (tool/brand/reel-kit) held to the design file, DESIGN-2026.md in Dropbox, at each release (spec
// 2026-12-15-style-from-design-file-design, "What Jason decided" and "What a new project gets"). `check` compares the starting style's
// style.json with the design file this Mac's settings name, read fresh, never this Mac's last good copy: each brand colour of style.json
// (reel-kit-style.js BRAND_KEYS) with the colour of its job in the design, and each typeface its fonts name with the design's type, never
// by the palette's names. It prints nothing and ends with 0 when the two are in step; one line for each thing out of step, then what to
// run, and ends with 1 when they are not; one line, and 2, when the design file cannot be reached or fails Studio's check, or this Mac has
// no settings. ship.sh's step 1 runs it on the starting style of the commit being released, so a release never takes a starting style out
// of step with the file. `patch` writes the design file's colours into a pack's style.json and the hex values of STYLE.md's colour lines;
// brand.css and the board are then remade from them with Reel Kit's own tools, as docs/setup/studio-app.md says, and typefaces are set by
// hand. Her own pack is never touched: it takes a new starting style only when she carries hers over. Neither command writes into
// Dropbox: the design file is only read, and a read that passes keeps it as this Mac's last good copy, as every read of it does
// (design-store.js).
//
//   node tool/design-sync.js check [<style.json>]      the starting style's own style.json when none is named
//   node tool/design-sync.js patch [<pack folder>]     tool/brand/reel-kit when none is named: run it in a worktree
import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { currentDesign, freshDesign } from "./design-store.js";
import { studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { BRAND_KEYS, SHIPPED_PACK, brandColours } from "./reel-kit-style.js";
import { readSettings } from "./settings.js";

/** What a call it does not take is told. */
const USAGE = "Say check [<style.json>] or patch [<pack folder>].";
/** What patch says once it has written colours, or when typefaces are left to be set by hand: brand.css and the board are made by Reel
    Kit's own tools, never by Studio's code. */
const REMAKE =
  "brand.css and the board must now be remade from it with the Reel Kit worker's style job (Studio's offline style.py, reel-kit-worker-tools.js styleWrapperOf, then board.py --pack) on a working copy, as docs/setup/studio-app.md says.";
/** Where STYLE.md's colour lines give each brand colour's hex, in its "## Colour" section, as the named group `hex`: a hex that follows
    its own words and at most three words of its name, so a line that lost its hex never gives another colour's, nor keeps another
    colour's from being found. ink has no hex there (its line says "Evergreen words"), so patch has none to write. */
const MD_HEX = {
  light: /\bGrounds: light (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  dark: /\bGrounds: light [^\n]*?, dark (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  accent: /\bAccent (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  accent_on_light: /(?<hex>#[0-9A-Fa-f]{6}) on the light ground\b/d,
};

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** The typefaces a design's type names: each style's fontFamily, as Studio reads it, in lower case. */
const typefacesOf = (data) => new Set(Object.values(isMap(data?.typography) ? data.typography : {}).flatMap((s) => (isMap(s) && typeof s.fontFamily === "string" && s.fontFamily.trim() ? [s.fontFamily.trim().toLowerCase()] : [])));
/** The typefaces a style.json's fonts name, in order, as written. */
const familiesOf = (style) => Object.values(isMap(style?.fonts) ? style.fonts : {}).flatMap((f) => (isMap(f) && typeof f.family === "string" && f.family.trim() ? [f.family.trim()] : []));

/** What is out of step between a starting style's style.json (`style`, as read) and a design (`data`, readDesign's), by kind:
    `colours`, each brand colour whose colour is not its job's in the design, in any letter case; `fonts`, each typeface its fonts name,
    once, that the design's type does not. */
function outOfStep(data, style) {
  const want = brandColours(data);
  const colors = isMap(style?.colors) ? style.colors : {};
  const colours = [];
  for (const [key, job] of Object.entries(BRAND_KEYS)) {
    const has = typeof colors[key] === "string" ? colors[key].trim() : "";
    if (want[key] === undefined) colours.push(`The design file gives its ${job} no colour, so Reel Kit's starting style's ${key} cannot be held to it.`);
    else if (!has) colours.push(`Reel Kit's starting style has no ${key}, and the design file's ${job} is ${want[key]}.`);
    else if (has.toUpperCase() !== want[key]) colours.push(`Reel Kit's starting style has ${key} ${has}, and the design file's ${job} is ${want[key]}.`);
  }
  const typefaces = typefacesOf(data);
  const said = new Set();
  const fonts = [];
  for (const family of familiesOf(style)) {
    const key = family.toLowerCase();
    if (typefaces.has(key) || said.has(key)) continue;
    said.add(key);
    fonts.push(`Reel Kit's starting style uses the font ${family}, which the design file's type does not name.`);
  }
  return { colours, fonts };
}

/** What is out of step between Reel Kit's starting style (`style`, its style.json as read) and a design (`data`, design-file.js
    readDesign's), as plain lines: each brand colour (BRAND_KEYS) that is not the colour of its job in the design, then each typeface its
    fonts name that the design's type does not. [] when they are in step. */
export function startingStyleFaults(data, style) {
  const { colours, fonts } = outOfStep(data, style);
  return [...colours, ...fonts];
}

/** What to run to bring the starting style into step, as check's last line, for colours and fonts out of step. */
function toRun(colours, fonts) {
  const what = colours.length && fonts.length ? "run node tool/design-sync.js patch in a worktree and set its fonts to the design file's typefaces"
    : colours.length ? "run node tool/design-sync.js patch in a worktree"
      : "set its fonts to the design file's typefaces in a worktree";
  return `To bring it into step, ${what}, then remake brand.css and the board, as docs/setup/studio-app.md says.`;
}

/** How each command's line ends when it cannot go on: with no settings on this Mac, and with no design file that passes. */
const NOT_DONE = {
  check: { settings: ", so Reel Kit's starting style was not checked against the design file.", design: ", so Reel Kit's starting style was not checked against it." },
  patch: { settings: ", so Reel Kit's starting style was not changed.", design: ", so Reel Kit's starting style was not changed." },
};

/** This Mac's design file, read fresh, for `verb`: { design } when it passes Studio's check, else { line }, one sentence that says
    why there is none and what was not done. This Mac's last good copy never stands in for the file. */
function designOn(home, verb) {
  const got = readSettings(home);
  if (!got.settings) return { line: `${String(got.why).replace(/\.$/, "")}${NOT_DONE[verb].settings}` };
  const design = freshDesign({ settings: got.settings, home });
  if (design) return { design };
  // The words come from currentDesign's line, as restyle's do: the file's name and why it is not used.
  const said = currentDesign({ settings: got.settings, home });
  const cut = said.line.indexOf(", so Studio uses");
  const head = cut > 0 ? said.line.slice(0, cut) : `${said.name} cannot be reached`;
  return { line: `${head}${NOT_DONE[verb].design}` };
}

/** style.json at `path`, as read: the object it holds, or null when it is not there, or not JSON, or not an object. */
function styleAt(path) {
  try {
    const doc = JSON.parse(readFileSync(path, "utf8"));
    return isMap(doc) ? doc : null;
  } catch {
    return null;
  }
}

/** `check`: the starting style's style.json at `path` against this Mac's design file. */
function check(path, home) {
  const on = designOn(home, "check");
  if (on.line) return { status: 2, lines: [on.line] };
  const style = styleAt(path);
  if (!style) return { status: 1, lines: [`Reel Kit's starting style.json could not be read, so it was not checked against ${on.design.name}.`] };
  const { colours, fonts } = outOfStep(on.design.data, style);
  if (!colours.length && !fonts.length) return { status: 0, lines: [] };
  return { status: 1, lines: [...colours, ...fonts, toRun(colours, fonts)] };
}

/** STYLE.md's text with each brand colour's hex in its colour lines made `want`'s: { text, missing }, where `missing` is each key whose
    hex its colour lines do not give. Only the "## Colour" section is looked in, and only the hexes are changed. */
function colourLines(md, want) {
  const start = md.search(/^## Colour\b/m);
  const from = start < 0 ? md.length : start;
  const next = start < 0 ? -1 : md.slice(from + 1).search(/^## /m);
  const to = next < 0 ? md.length : from + 1 + next;
  let section = md.slice(from, to);
  const missing = [];
  for (const [key, pattern] of Object.entries(MD_HEX)) {
    if (want[key] === undefined) continue;
    const m = pattern.exec(section);
    if (!m) {
      missing.push(key);
      continue;
    }
    const [at, end] = m.indices.groups.hex;
    if (section.slice(at, end).toUpperCase() !== want[key]) section = `${section.slice(0, at)}${want[key]}${section.slice(end)}`;
  }
  return { text: `${md.slice(0, from)}${section}${md.slice(to)}`, missing };
}

/** `files` ({ path: text }) written in place, each to a temp name beside it first and then renamed in, so none is left half written.
    The temp files are taken away when a write fails, which is thrown. */
function writeAll(files) {
  const temps = [];
  try {
    for (const [path, text] of Object.entries(files)) {
      const temp = join(dirname(path), `.${basename(path)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
      temps.push([temp, path]);
      writeFileSync(temp, text);
    }
    for (const [temp, path] of temps) renameSync(temp, path);
  } catch (e) {
    for (const [temp] of temps) rmSync(temp, { force: true });
    throw e;
  }
}

/** `patch`: the design file's colours written into the pack at `pack`: its style.json's brand colours, in the same form, every other
    key as it was, and the hexes of STYLE.md's colour lines. Its fonts are left for a person to set. */
function patch(pack, home) {
  const on = designOn(home, "patch");
  if (on.line) return { status: 2, lines: [on.line] };
  const stylePath = join(pack, "style.json");
  const mdPath = join(pack, "STYLE.md");
  let styleText;
  let doc;
  try {
    styleText = readFileSync(stylePath, "utf8");
    doc = JSON.parse(styleText);
  } catch {
    doc = null;
  }
  if (!isMap(doc) || !isMap(doc.colors)) return { status: 1, lines: [`style.json in ${pack} could not be read, so nothing was changed.`] };
  let md;
  try {
    md = readFileSync(mdPath, "utf8");
  } catch {
    return { status: 1, lines: [`STYLE.md in ${pack} could not be read, so nothing was changed.`] };
  }

  const want = brandColours(on.design.data);
  const { fonts } = outOfStep(on.design.data, doc);
  const lines = [];
  const changed = [];
  for (const [key, job] of Object.entries(BRAND_KEYS)) {
    if (want[key] === undefined) continue;
    const was = doc.colors[key];
    if (typeof was === "string" && was.trim().toUpperCase() === want[key]) continue;
    doc.colors[key] = want[key];
    changed.push(key);
    lines.push(`Reel Kit's starting style's ${key} is now ${want[key]}, the design file's ${job} (it was ${typeof was === "string" ? was : "none"}).`);
  }
  const lined = colourLines(md, want);
  const files = {};
  // The same form as the file was written in: two spaces, and a last newline only when it had one.
  if (changed.length) files[stylePath] = `${JSON.stringify(doc, null, 2)}${styleText.endsWith("\n") ? "\n" : ""}`;
  if (lined.text !== md) files[mdPath] = lined.text;
  if (files[mdPath] !== undefined) lines.push("STYLE.md's colour lines now give the design file's colours.");
  for (const key of lined.missing.filter((k) => changed.includes(k))) lines.push(`STYLE.md gives no hex for ${key} in its colour lines, so write it there by hand.`);
  if (fonts.length) lines.push(...fonts, "Set its fonts in style.json to the design file's typefaces by hand.");
  if (!Object.keys(files).length && !fonts.length) {
    return { status: 0, lines: ["Reel Kit's starting style has the design file's colours already, so nothing was changed."] };
  }
  try {
    writeAll(files);
  } catch {
    return { status: 1, lines: [`Reel Kit's starting style in ${pack} could not be written, so nothing was changed.`] };
  }
  return { status: 0, lines: [...lines, REMAKE] };
}

/** Runs `args` on the Mac whose Studio home is `home`: { status, lines } to print, or { fault } for a call it does not take. */
export function designSync(args, { home = studioHome() } = {}) {
  const [verb, path, ...rest] = args;
  if (rest.length || (verb !== "check" && verb !== "patch")) return { fault: USAGE };
  return verb === "check" ? check(path ?? join(SHIPPED_PACK, "style.json"), home) : patch(path ?? SHIPPED_PACK, home);
}

if (isMain(import.meta.url)) {
  let out;
  try {
    out = designSync(process.argv.slice(2));
  } catch (e) {
    // One plain line, never a stack: a home Studio cannot use, or a fault of its own.
    out = { status: 2, lines: [`design-sync.js could not run: ${String(e?.message ?? e).split("\n")[0]}`] };
  }
  if (out.fault) {
    process.stderr.write(`${out.fault}\n`);
    process.exitCode = 2;
  } else {
    if (out.lines.length) process.stdout.write(`${out.lines.join("\n")}\n`);
    process.exitCode = out.status;
  }
}

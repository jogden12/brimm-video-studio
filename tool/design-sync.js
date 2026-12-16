// Reel Kit's starting style (tool/brand/reel-kit) held to the design file, DESIGN-2026.md in Dropbox, at each release (spec
// 2026-12-15-style-from-design-file-design, "What Jason decided" and "What a new project gets"). `check` compares the starting style's
// style.json with the design file this Mac's settings name, read fresh, never this Mac's last good copy: each colour of style.json that
// has a job in the design (STYLE_JOBS) with the colour of its job, at its alpha where it is an rgba, and each typeface its fonts name with
// the design's type, never by the palette's names. The colours set by hand (BY_HAND) have no job in the design and are not checked: check
// names them. A colour in neither list is out of step until it is put in one. check ends with 0 when the two are in step, and says which
// colours it did not check; it says one line for each thing out of step, then what to run, and ends with 1 when they are not; one line,
// and 2, when the design file cannot be reached or fails Studio's check, or this Mac has no settings. ship.sh's step 1 runs it on the
// starting style of the commit being released, so a release never takes a starting style whose typefaces, or colours with a job, are out
// of step with the file. `patch` writes the design file's colours into each colour of a pack's style.json that has a job, and into the hex
// values of STYLE.md's colour lines; brand.css and the board are then remade from them with Reel Kit's own tools, as
// docs/setup/studio-app.md says, and typefaces are set by hand. It never writes into the live checkout, which stays on main. Her own pack
// is never touched: it takes a new starting style only when she carries hers over. Neither command writes into Dropbox: the design file
// is only read, and a read that passes keeps it as this Mac's last good copy, as every read of it does (design-store.js).
//
//   node tool/design-sync.js check [<style.json>]      the starting style's own style.json when none is named
//   node tool/design-sync.js patch [<pack folder>]     tool/brand/reel-kit when none is named: run it in a worktree
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { currentDesign, freshDesign } from "./design-store.js";
import { studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { SHIPPED_PACK } from "./reel-kit-style.js";
import { readSettings } from "./settings.js";

/** Every colour of Reel Kit's starting style's style.json that has a job in the design file, by its place in style.json's colors (a key,
    or an entry of a list, as series[0]): `job`, the design's colour it takes, and `alpha`, as written, where style.json holds it as an
    rgba of that colour. The brand colours (reel-kit-style.js BRAND_KEYS) keep their jobs; the rest are copies of the same colours: the
    muted words, the lines, gains and losses on light grounds (Evergreen and Pine, the words' own colours there), the first colour of
    series, the caption box and its words, and the text box. In style.json's order. */
export const STYLE_JOBS = Object.freeze({
  light: { job: "background" },
  dark: { job: "primary" },
  ink: { job: "text" },
  muted_light: { job: "text-muted" },
  muted_dark: { job: "text-muted-dark" },
  hair_light: { job: "line" },
  hair_dark: { job: "line-dark" },
  accent: { job: "accent" },
  accent_on_light: { job: "text-accent" },
  negative_on_light: { job: "text-muted" },
  positive_on_light: { job: "text" },
  "series[0]": { job: "accent" },
  caption_box: { job: "primary", alpha: ".92" },
  caption_ink: { job: "text-dark" },
  caption_dim: { job: "text-dark", alpha: ".45" },
  textbox_bg: { job: "background" },
  textbox_ink: { job: "text" },
});
/** The colours of the starting style set by hand: the design file gives them no job, so check does not hold them to it, and says so by
    name, and patch never changes them. STYLE.md says why: gains and losses have no brand colours, so on dark grounds losses are Peach and
    gains white, and series' second and third colours are the same two. When the design file's colours change, look at these by hand. */
export const BY_HAND = Object.freeze(["negative", "positive", "series[1]", "series[2]"]);

/** What a call it does not take is told. */
const USAGE = "Say check [<style.json>] or patch [<pack folder>].";
/** What patch says once it has written colours, or when typefaces are left to be set by hand: brand.css and the board are made by Reel
    Kit's own tools, never by Studio's code. */
const REMAKE =
  "brand.css and the board must now be remade from it with the Reel Kit worker's style job (Studio's offline style.py, reel-kit-worker-tools.js styleWrapperOf, then board.py --pack) on a working copy, as docs/setup/studio-app.md says.";
/** Where STYLE.md's colour lines give each brand colour's hex, in its "## Colour" section, as the named group `hex`: a hex that follows
    its own words and at most three words of its name, so a line that lost its hex never gives another colour's, nor keeps another
    colour's from being found. The other colours have no hex there (ink's line says "Evergreen words"), so patch has none to write. */
const MD_HEX = {
  light: /\bGrounds: light (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  dark: /\bGrounds: light [^\n]*?, dark (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  hair_light: /\bLines 1px (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  accent: /\bAccent (?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6})\b/d,
  accent_on_light: /(?<hex>#[0-9A-Fa-f]{6}) on the light ground\b/d,
  negative_on_light: /\bon dark \((?:[A-Za-z]+ ){0,3}(?<hex>#[0-9A-Fa-f]{6}) on light\)/d,
};

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** The typefaces a design's type names: each style's fontFamily, as Studio reads it, in lower case. */
const typefacesOf = (data) => new Set(Object.values(isMap(data?.typography) ? data.typography : {}).flatMap((s) => (isMap(s) && typeof s.fontFamily === "string" && s.fontFamily.trim() ? [s.fontFamily.trim().toLowerCase()] : [])));
/** The typefaces a style.json's fonts name, in order, as written. */
const familiesOf = (style) => Object.values(isMap(style?.fonts) ? style.fonts : {}).flatMap((f) => (isMap(f) && typeof f.family === "string" && f.family.trim() ? [f.family.trim()] : []));

/** A place in style.json's colors (a key, or a list's entry, as series[0]): its key and, for a list's entry, its index. */
const placeOf = (slot) => {
  const [, key, i] = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[(\d+)\])?$/.exec(slot);
  return { key, i: i === undefined ? null : Number(i) };
};
/** The colour at `slot` in `colors`, trimmed, or "" when there is none. */
function colourAt(colors, slot) {
  const { key, i } = placeOf(slot);
  const value = i === null ? colors[key] : Array.isArray(colors[key]) ? colors[key][i] : undefined;
  return typeof value === "string" ? value.trim() : "";
}
/** Each place in `colors` that holds a colour: each key, and each entry of a list, as series[1]. */
const placesIn = (colors) => Object.entries(colors).flatMap(([key, value]) => (Array.isArray(value) ? value.map((_, i) => `${key}[${i}]`) : [key]));
/** The colour of `hex` (#RRGGBB) at `alpha` (as written, ".92"), in style.json's own form: rgba(23,59,50,.92). */
const rgbaOf = (hex, alpha) => `rgba(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(",")},${alpha})`;
/** Whether the colour `has` is `want` ({ hex, alpha }): the same #RRGGBB in any letter case, or, with an alpha, an rgba of the same red,
    green and blue and the same alpha as a number, however it is spaced. */
function sameColour(has, { hex, alpha }) {
  if (!alpha) return has.toUpperCase() === hex;
  const m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9]*\.?[0-9]+)\s*\)$/i.exec(has);
  return Boolean(m) && rgbaOf(hex, alpha) === `rgba(${m[1]},${m[2]},${m[3]},${alpha})` && Number(m[4]) === Number(alpha);
}
/** What each colour of STYLE_JOBS should be in a design (`data`, readDesign's), by its place: { job, alpha, hex, value }, `hex` its job's
    colour in capitals (undefined when the design gives its job no colour like #173B32) and `value` what style.json should hold. */
function wanted(data) {
  const colors = isMap(data?.colors) ? data.colors : {};
  const out = {};
  for (const [slot, { job, alpha }] of Object.entries(STYLE_JOBS)) {
    const raw = typeof colors[job] === "string" ? colors[job].trim().toUpperCase() : "";
    const hex = /^#[0-9A-F]{6}$/.test(raw) ? raw : undefined;
    out[slot] = { job, alpha, hex, value: hex && alpha ? rgbaOf(hex, alpha) : hex };
  }
  return out;
}

/** What is out of step between a starting style's style.json (`style`, as read) and a design (`data`, readDesign's), by kind:
    `colours`, each colour of STYLE_JOBS that is not its job's colour in the design (at its alpha), in any letter case, and each colour that
    is neither in STYLE_JOBS nor set by hand (BY_HAND); `fonts`, each typeface its fonts name, once, that the design's type does not;
    `byHand`, each colour set by hand that the style holds, which is not checked. */
function outOfStep(data, style) {
  const want = wanted(data);
  const colors = isMap(style?.colors) ? style.colors : {};
  const colours = [];
  for (const [slot, { job, alpha, hex, value }] of Object.entries(want)) {
    const has = colourAt(colors, slot);
    const should = alpha ? `, so it should be ${value}` : "";
    if (hex === undefined) colours.push(`The design file gives its ${job} no colour, so Reel Kit's starting style's ${slot} cannot be held to it.`);
    else if (!has) colours.push(`Reel Kit's starting style has no ${slot}, and the design file's ${job} is ${hex}${should}.`);
    else if (!sameColour(has, { hex, alpha })) colours.push(`Reel Kit's starting style has ${slot} ${has}, and the design file's ${job} is ${hex}${should}.`);
  }
  const places = placesIn(colors);
  for (const slot of places.filter((s) => !(s in STYLE_JOBS) && !BY_HAND.includes(s))) {
    colours.push(`Reel Kit's starting style has a colour, ${slot}, that has no job in the design file and is not in design-sync.js's list of colours set by hand: give it one or the other.`);
  }
  const byHand = BY_HAND.filter((slot) => places.includes(slot));
  const typefaces = typefacesOf(data);
  const said = new Set();
  const fonts = [];
  for (const family of familiesOf(style)) {
    const key = family.toLowerCase();
    if (typefaces.has(key) || said.has(key)) continue;
    said.add(key);
    fonts.push(`Reel Kit's starting style uses the font ${family}, which the design file's type does not name.`);
  }
  return { colours, fonts, byHand };
}

/** What is out of step between Reel Kit's starting style (`style`, its style.json as read) and a design (`data`, design-file.js
    readDesign's), as plain lines: each colour with a job (STYLE_JOBS) that is not the colour of its job in the design, and each colour
    that has no job and is not set by hand, then each typeface its fonts name that the design's type does not. [] when they are in step. */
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

/** What check says when the starting style is in step: the colours set by hand that it did not check, by name. */
const inStepBut = (slots) => {
  const names = slots.length < 2 ? slots[0] : `${slots.slice(0, -1).join(", ")} and ${slots.at(-1)}`;
  return `Reel Kit's starting style is in step with the design file. Not checked, as ${slots.length < 2 ? "it is" : "they are"} set by hand: ${names}.`;
};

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
  const { colours, fonts, byHand } = outOfStep(on.design.data, style);
  if (!colours.length && !fonts.length) return { status: 0, lines: byHand.length ? [inStepBut(byHand)] : [] };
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

/** The top of the working tree that holds `path`: the nearest folder at or above it with a .git in it (a folder for a checkout, a file
    for a worktree), or null. */
function workingTreeOf(path) {
  for (let dir = path; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return null;
  }
}
/** `path` with its links followed, as far as it is there. */
const realOf = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
};
/** Whether the pack at `pack` is in the live checkout (`checkout`, this Mac's settings'), which stays on main: its working tree's top is
    the checkout's own. A worktree kept inside the checkout's folder has a working tree of its own. */
const inLiveCheckout = (pack, checkout) => typeof checkout === "string" && workingTreeOf(realOf(pack)) === realOf(checkout);

/** `patch`: the design file's colours written into the pack at `pack`: each colour of its style.json with a job (STYLE_JOBS), in the
    same form, every other key as it was, and the hexes of STYLE.md's colour lines. Its fonts are left for a person to set, and the
    colours set by hand (BY_HAND) as they are. A pack in the live checkout is refused, and nothing is written. */
function patch(pack, home) {
  const got = readSettings(home);
  if (got.settings && inLiveCheckout(pack, got.settings.checkout)) {
    return { status: 1, lines: [`${pack} is in the live checkout, which stays on main, so nothing was changed: run patch in a worktree.`] };
  }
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

  const want = wanted(on.design.data);
  const { fonts } = outOfStep(on.design.data, doc);
  const lines = [];
  const changed = [];
  for (const [slot, { job, alpha, hex, value }] of Object.entries(want)) {
    if (hex === undefined) continue;
    const was = colourAt(doc.colors, slot);
    if (was && sameColour(was, { hex, alpha })) continue;
    const { key, i } = placeOf(slot);
    if (i === null) doc.colors[key] = value;
    else {
      if (!Array.isArray(doc.colors[key])) doc.colors[key] = [];
      doc.colors[key][i] = value;
    }
    changed.push(slot);
    lines.push(`Reel Kit's starting style's ${slot} is now ${value}, the design file's ${job}${alpha ? ` at ${alpha}` : ""} (it was ${was || "none"}).`);
  }
  const lined = colourLines(md, Object.fromEntries(Object.entries(want).filter(([, w]) => !w.alpha && w.hex !== undefined).map(([slot, w]) => [slot, w.hex])));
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

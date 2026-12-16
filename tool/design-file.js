// The design file, DESIGN-2026.md in Dropbox: The BRIMM's style in one file, which Jason or the designer edits, and which Studio
// reads and checks each time it makes a HyperFrames project (spec 2026-12-15-style-from-design-file-design, "The design file and its
// reader"). This module reads no file and nothing from the network: it is given the file's text.
//
// The reader takes only what DESIGN-2026.md's front matter uses: --- fences, key: maps at 2-space steps and at most 3 levels deep,
// double-quoted strings without escapes, plain values, comments on lines of their own, and >- folded text. Anything else (a tab, a
// list, an anchor or alias, { } or [ ] outside quotes, single quotes, a tag, a key given twice, a deeper indent, a front matter that
// never closes) is refused in one plain sentence naming its line, and never guessed at: a file Studio cannot read for certain never
// reaches a project. The prose after the front matter is kept as text.
//
// The check goes by the colours' jobs (the semantic keys: background, text, accent and the rest), never by the palette's names, so
// a file that renames its colours still passes. A family, or a weight of one, that Studio carries no file for is noted, not faulted:
// it falls back until a release adds it (spec, "Fonts").

/** Why the design file's front matter could not be read: `line` is one plain sentence, naming the place in the file, that Studio can
    say as it is; `at` is that line's number in the file, counted from 1, or null when no one line is at fault (an empty file). */
export class DesignRefused extends Error {
  constructor(line, at = null) {
    super(line);
    this.name = "DesignRefused";
    this.line = line;
    this.at = at;
  }
}

/** The jobs of the colours Studio uses. */
const JOBS = ["background", "text", "text-muted", "accent", "text-accent", "line", "notice", "surface-soft", "primary", "on-primary"];
/** The colours a design file must give, by their jobs, each in the light theme and then the dark (`-dark`). */
export const REQUIRED_COLORS = Object.freeze([...JOBS, ...JOBS.map((job) => `${job}-dark`)]);
/** The type styles a design file must give, each with a fontFamily and a whole-number fontWeight. */
export const REQUIRED_STYLES = Object.freeze(["display", "headline", "section", "title", "lead", "body", "ui", "label", "stat", "script"]);

/** The type Studio carries in tool/brand/fonts/: each family's upright weights, as project.js HELD_FONTS names their files (a test keeps
    the two in step). The check's notes are measured against it. */
const CARRIED = new Map([["Bodoni Moda", [400, 500, 600]], ["Josefin Sans", [300, 400, 500]], ["Allison", [400]]]);
/** A family Studio carries, as CARRIED spells it, for a name given in any case and with spaces around it (as design-sync.js matches
    them), or null. */
function carriedName(family) {
  const wanted = family.trim().toLowerCase();
  return [...CARRIED.keys()].find((name) => name.toLowerCase() === wanted) ?? null;
}

/** A fence of the front matter: three dashes, and nothing after them but spaces. */
const FENCE = /^---[ ]*$/;
/** A line that gives a key: the key (letters, digits, hyphens and underscores, starting with a letter or a digit), its colon, and
    what follows the colon. */
const KEY = /^([A-Za-z0-9][A-Za-z0-9_-]*):(.*)$/;
/** A plain value that is read as a number: a whole number or a decimal. */
const NUMBER = /^-?\d+(\.\d+)?$/;
/** A character that is not text: a control character (the tab is refused on its own), a line separator, or the replacement
    character, which stands for bytes that could not be read as text. */
const NOT_TEXT = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\uFFFD]/;
/** A colour as the check takes it. */
const HEX = /^#[0-9A-Fa-f]{6}$/;

const refused = (at, line) => new DesignRefused(line, at);
const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isWeight = (value) => Number.isInteger(value) && value >= 1 && value <= 1000;
/** `text` without the spaces at its start and its end (spaces only: YAML takes no other character for one). */
const unspaced = (text) => text.replace(/^ +| +$/g, "");
/** A number of spaces in words: "1 space", "2 spaces". */
const spaces = (n) => (n === 1 ? "1 space" : `${n} spaces`);

/** A value as a sentence shows it: a string in double quotes, cut after 40 characters; a set of keys as that; anything else as it is. */
function shown(value) {
  if (typeof value === "string") return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value);
  return isMap(value) ? "a set of keys" : String(value);
}

/** The refusal of a key or a value that starts with a sign of what the front matter does not take (a list, an anchor or alias, a tag,
    single quotes, { } or [ ]), or null. */
function refusedSign(at, text) {
  const [first, second = " "] = text;
  if (first === "-" && second === " ") return refused(at, `Line ${at} has a list item (-): the front matter has no lists.`);
  if (first === "&" || first === "*") return refused(at, `Line ${at} has an anchor or alias (& or *): the front matter takes neither.`);
  if (first === "!") return refused(at, `Line ${at} has a tag (!): the front matter takes none.`);
  if (first === "'") return refused(at, `Line ${at} has single quotes: the front matter takes double quotes only.`);
  if (first === "{" || first === "[") return refused(at, `Line ${at} opens { or [ outside double quotes: put the value in double quotes.`);
  return null;
}

/** A double-quoted value: what is between its quotes, which must close on its line, with no backslash and nothing after them. */
function quoted(value, at) {
  const end = value.indexOf('"', 1);
  const inside = end < 0 ? value.slice(1) : value.slice(1, end);
  if (inside.includes("\\")) throw refused(at, `Line ${at} has a backslash inside double quotes: the front matter takes no escapes.`);
  if (end < 0) throw refused(at, `Line ${at} opens a double quote that does not close on that line.`);
  const after = value.slice(end + 1).replace(/^ +/, "");
  if (after.startsWith("#")) throw refused(at, `Line ${at} has a comment after its value: comments go on lines of their own.`);
  if (after) throw refused(at, `Line ${at} has more after its closing double quote.`);
  return inside;
}

/** A value on line `at`, given without the spaces around it: a double-quoted string, or a plain value, which is a number when it is a
    whole number or a decimal and a string otherwise. What YAML would read as something else, or only by rules the front matter does
    not use, is refused. */
function scalar(value, at) {
  if (value.startsWith('"')) return quoted(value, at);
  const sign = refusedSign(at, value);
  if (sign) throw sign;
  const [first, second = " "] = value;
  if (first === "#") throw refused(at, `Line ${at}'s value starts with #, which makes it a comment: put it in double quotes, as "#173B32".`);
  if (value.startsWith(">- ") && value.includes(" #")) throw refused(at, `Line ${at} has a comment after its value: comments go on lines of their own.`);
  if (first === "|" || first === ">") throw refused(at, `Line ${at} starts a block with ${value.split(" ")[0]}: the front matter takes >- only.`);
  if (",]}%@`".includes(first) || ("?:".includes(first) && second === " ")) throw refused(at, `Line ${at}'s value starts with ${first}: put it in double quotes.`);
  if (value.includes(" #")) throw refused(at, `Line ${at} has a comment after its value: comments go on lines of their own.`);
  if (value.includes(": ") || value.endsWith(":")) throw refused(at, `Line ${at} has a colon in its value: put the value in double quotes.`);
  return NUMBER.test(value) ? Number(value) : value;
}

/** The lines of >- folded text made one, as YAML makes them: lines are joined by a space, the blank lines between two lines are each a
    line break, blank lines at its start are kept as line breaks, and blank lines at its end are dropped. A line's own trailing
    spaces are dropped, so that lines join with single spaces. */
function folded(parts) {
  let end = parts.length;
  while (end > 0 && parts[end - 1] === "") end -= 1;
  let text = "";
  let blanks = 0;
  let started = false;
  for (const part of parts.slice(0, end)) {
    if (!part) {
      blanks += 1;
      continue;
    }
    text += started && !blanks ? " " : "\n".repeat(blanks);
    text += part;
    started = true;
    blanks = 0;
  }
  return text;
}

/** The front matter's lines, which are the file's from line 2, as nested objects. */
function readMaps(lines) {
  const root = {};
  // The maps open around the line being read, the innermost last: the indent of their keys, and the path of keys that leads to them.
  const levels = [{ indent: 0, map: root, path: "" }];
  // A key with nothing after its colon, whose keys are to come on the lines under it.
  let open = null;
  // The >- folded text being read, and the key it is for.
  let fold = null;
  for (let i = 0; i < lines.length; i += 1) {
    const at = i + 2;
    const line = lines[i];
    if (line.includes("\t")) throw refused(at, `Line ${at} has a tab: the front matter takes spaces only.`);
    if (NOT_TEXT.test(line)) throw refused(at, `Line ${at} has a character that is not text.`);
    const indent = /^ */.exec(line)[0].length;
    const rest = line.slice(indent);
    if (fold) {
      if (!rest) {
        fold.parts.push("");
        continue;
      }
      if (indent > fold.indent) {
        if (indent !== fold.indent + 2) throw refused(at, `Line ${at} is indented ${spaces(indent)}, but the folded text it belongs to sits ${spaces(fold.indent + 2)} in.`);
        fold.parts.push(rest.replace(/ +$/, ""));
        continue;
      }
      fold.map[fold.key] = folded(fold.parts);
      fold = null;
    }
    if (!rest || rest.startsWith("#")) continue;
    if (indent % 2 !== 0) throw refused(at, `Line ${at} is indented ${spaces(indent)}: each level steps in by 2.`);
    if (indent > 4) throw refused(at, `Line ${at} is indented ${spaces(indent)}: the front matter goes 3 levels deep at most, at 0, 2 or 4 spaces.`);
    if (open) {
      if (indent > open.indent + 2) throw refused(at, `Line ${at} is indented ${spaces(indent)}: each level steps in by 2.`);
      if (indent < open.indent + 2) throw refused(open.at, `Line ${open.at} gives ${open.path} no value.`);
      const map = {};
      open.map[open.key] = map;
      levels.push({ indent, map, path: open.path });
      open = null;
    }
    while (levels.at(-1).indent > indent) levels.pop();
    const level = levels.at(-1);
    if (level.indent !== indent && level.map === root && !Object.keys(root).length) throw refused(at, `Line ${at} is indented ${spaces(indent)}, but the first key must start at the beginning of its line.`);
    if (level.indent !== indent) throw refused(at, `Line ${at} is indented further than the key above it allows.`);
    const found = KEY.exec(rest);
    if (!found) throw refusedSign(at, rest) || refused(at, `Line ${at} does not start with a key and a colon: a key is letters, digits, hyphens and underscores.`);
    const [, key, after] = found;
    const path = level.path ? `${level.path}.${key}` : key;
    if (Object.hasOwn(level.map, key)) throw refused(at, `Line ${at} gives ${path} a second time.`);
    const value = unspaced(after);
    if (!value) {
      open = { indent, map: level.map, key, path, at };
      continue;
    }
    if (!after.startsWith(" ")) throw refused(at, `Line ${at} has no space after its colon.`);
    if (value === ">-") fold = { indent, map: level.map, key, parts: [] };
    else level.map[key] = scalar(value, at);
  }
  if (fold) fold.map[fold.key] = folded(fold.parts);
  if (open) throw refused(open.at, `Line ${open.at} gives ${open.path} no value.`);
  return root;
}

/** The design file's text as its front matter, read (`data`), and the prose after it (`body`). A byte order mark at its start is
    passed over, and CRLF (or a lone CR) is read as LF. What the reader does not take throws DesignRefused; text that is not a string
    throws a TypeError. */
export function readFrontMatter(text) {
  if (typeof text !== "string") throw new TypeError("readFrontMatter: the design file's text is not a string");
  const whole = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/^[ \n]*$/.test(whole)) throw refused(null, "The file is empty: it may be only half synced.");
  const lines = whole.split("\n");
  if (!FENCE.test(lines[0])) throw refused(1, "Line 1 is not ---, so the file has no front matter.");
  const close = lines.findIndex((line, i) => i > 0 && FENCE.test(line));
  if (close < 0) {
    const last = whole.endsWith("\n") ? lines.length - 1 : lines.length;
    throw refused(last, `The front matter does not close with --- before the file ends at line ${last}: the file may be only half synced.`);
  }
  return { data: readMaps(lines.slice(1, close)), body: lines.slice(close + 1).join("\n") };
}

/** The faults of one style Studio uses, `name`, in `typography`. */
function styleFaults(typography, name) {
  if (!Object.hasOwn(typography, name)) return [`typography has no ${name}.`];
  const style = typography[name];
  if (!isMap(style)) return [`typography.${name} is not a style with a fontFamily and a fontWeight.`];
  const faults = [];
  if (!Object.hasOwn(style, "fontFamily")) faults.push(`typography.${name} has no fontFamily.`);
  else if (typeof style.fontFamily !== "string" || !style.fontFamily.trim()) faults.push(`typography.${name}.fontFamily is ${shown(style.fontFamily)}, not a font's name.`);
  if (!Object.hasOwn(style, "fontWeight")) faults.push(`typography.${name} has no fontWeight.`);
  else if (!isWeight(style.fontWeight)) faults.push(`typography.${name}.fontWeight is ${shown(style.fontWeight)}, not a whole number from 1 to 1000.`);
  return faults;
}

/** What to note about the type of every style in `typography`, once each: a family Studio does not carry, and a weight of a carried
    family that Studio has no file for. An italic style is not noted: Studio's own rules for video (brand/brand.md) say what to use
    until Studio carries Bodoni Moda's italic file, so a note would only repeat on every project. */
function typeNotes(typography) {
  const notes = [];
  for (const style of Object.values(typography)) {
    if (!isMap(style) || typeof style.fontFamily !== "string" || !style.fontFamily.trim()) continue;
    const family = carriedName(style.fontFamily) ?? style.fontFamily;
    const weights = CARRIED.get(family);
    const note = !weights ? `${family} is not carried by Studio, so videos use a fallback font for it until a release adds it.`
      : isWeight(style.fontWeight) && !weights.includes(style.fontWeight) ? `${family} ${style.fontWeight} is not carried by Studio, so videos use its nearest weight until a release adds it.`
        : "";
    if (note && !notes.includes(note)) notes.push(note);
  }
  return notes;
}

/** The check of a design file's front matter, as read: `faults`, each one plain sentence, for every colour Studio uses (REQUIRED_COLORS)
    that is missing or not #RRGGBB, and every style it uses (REQUIRED_STYLES) that is missing or lacks a font's name or a whole-number
    weight; and `notes` on type that falls back. The file passes when `faults` is empty. The palette's names are never asked for. */
export function checkDesign(data) {
  const faults = [];
  const given = (key) => (isMap(data) && Object.hasOwn(data, key) ? data[key] : undefined);
  const colors = given("colors");
  if (colors === undefined) faults.push("The front matter has no colors.");
  else if (!isMap(colors)) faults.push("colors is not a set of named colours.");
  else {
    for (const key of REQUIRED_COLORS) {
      if (!Object.hasOwn(colors, key)) faults.push(`colors has no ${key}.`);
      else if (typeof colors[key] !== "string" || !HEX.test(colors[key])) faults.push(`colors.${key} is ${shown(colors[key])}, not a colour like "#173B32".`);
    }
  }
  const typography = given("typography");
  if (typography === undefined) faults.push("The front matter has no typography.");
  else if (!isMap(typography)) faults.push("typography is not a set of named styles.");
  else for (const name of REQUIRED_STYLES) faults.push(...styleFaults(typography, name));
  return { faults, notes: isMap(typography) ? typeNotes(typography) : [] };
}

/** A #RRGGBB colour with an alpha from 0 to 1, as CSS writes it: rgba("#173B32", 0.45) is "rgba(23, 59, 50, 0.45)". Anything else
    throws. */
export function rgba(hex, alpha) {
  const found = typeof hex === "string" ? /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex) : null;
  if (!found) throw new Error(`rgba: ${shown(hex)} is not a colour like "#173B32"`);
  if (typeof alpha !== "number" || !(alpha >= 0 && alpha <= 1)) throw new Error(`rgba: the alpha ${shown(alpha)} is not a number from 0 to 1`);
  const [red, green, blue] = found.slice(1).map((pair) => Number.parseInt(pair, 16));
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** The design file's text read and checked: its front matter (`data`), its prose (`body`), and the check's `faults` and `notes`. A
    front matter the reader refuses gives no data and no body, and its refusal as the one fault. */
export function readDesign(text) {
  let read;
  try {
    read = readFrontMatter(text);
  } catch (e) {
    if (e instanceof DesignRefused) return { data: null, body: null, faults: [e.line], notes: [] };
    throw e;
  }
  return { data: read.data, body: read.body, ...checkDesign(read.data) };
}

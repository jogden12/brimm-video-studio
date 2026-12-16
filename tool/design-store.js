// The design file Studio takes the style from, and this Mac's last good copy of it (spec 2026-12-15-style-from-design-file-design,
// "The design file and its reader": Last good copy). The settings name the file (settings.js designFileOf: DESIGN-2026.md in Dropbox
// unless they name another), and Studio reads it each time it makes a project. A file that cannot be read or fails the check never
// reaches a project, and Studio never stalls for it: this Mac's last good copy stands in, or, on a Mac that has none yet, the copy
// built into Studio (tool/brand/design-builtin.md, the 2.0 values of 15 Dec 2026), and one line names the file and why.
//
// The last good copy is kept in Application Support, on this Mac's own disk, beside the settings: design/DESIGN.md, the file byte for
// byte, and design/design.json, { sha256, name, at }, its sha256, its name and when it was kept. Each is written to a temp name beside
// it and renamed into place, whenever the file passes and is not the copy held. A copy is used only when its record vouches for its
// bytes and it passes the check again, and a copy that cannot be written is passed over: the file is used all the same.
//
// Studio reads only the file the settings name, its last good copy and its own built-in copy. It never looks in the file's folder,
// so a conflicted copy Dropbox makes beside the file is never read. The sha256 is over the file's bytes as they are read, and a
// file whose bytes are not all UTF-8 text fails the check, so a design's text always gives back its bytes.
import { isUtf8 } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import * as nodeFs from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readDesign } from "./design-file.js";
import { designFileOf, settingsFile } from "./settings.js";

/** The name of the design file whose copy is built into Studio. */
const BUILT_IN_NAME = "DESIGN-2026.md";
/** The copy built into Studio: a byte copy of DESIGN-2026.md as of 15 Dec 2026, 09:49 (tests/fixtures/design/DESIGN-2026.md). It is
    one of Studio's own files, so it is always read through node:fs, whatever `fs` a test gives. */
const BUILT_IN = fileURLToPath(new URL("./brand/design-builtin.md", import.meta.url));

/** Where this Mac keeps its last good copy of the design file: beside its settings, in Application Support, on its own disk. */
export const designFolder = (home) => join(dirname(settingsFile(home)), "design");
const copyFile = (home) => join(designFolder(home), "DESIGN.md");
const recordFile = (home) => join(designFolder(home), "design.json");

/** The fault of a file whose bytes are not all UTF-8 text. */
const NOT_TEXT = "The file has bytes that are not UTF-8 text.";

const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isSha256 = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

/** `bytes` as a design: its text, its sha256, and its front matter read and checked ({ data, body, faults, notes }). */
function designOf(bytes) {
  const text = bytes.toString("utf8");
  const read = isUtf8(bytes) ? readDesign(text) : { data: null, body: null, faults: [NOT_TEXT], notes: [] };
  return { text, sha256: sha256Of(bytes), ...read };
}

/** A fault as the words in the brackets of a line, which read on from the words before them: without its full stop, and with the
    capital of a first word such as Line or The made small (a key, as colors, starts small already). */
const faultWords = (fault) => fault.replace(/\.$/, "").replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());

/** The bytes of the file at `path`. A pipe is not waited on, and what is there must be a file. Throws when it cannot be read: not
    there, a folder, refused, or a placeholder Dropbox has not brought down and this program may not wait for (EDEADLK). */
function bytesAt(fs, path) {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error(`${path} is not a file`);
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/** The design file the settings name, read and checked: its `name`, and when it passes, its `bytes` and `design`; else `reason`,
    "unread" when it cannot be read and "bad" when it fails the check, and `why`, the words of the line that say so. */
function readNamed(settings, fs) {
  const path = designFileOf(settings);
  const name = basename(path);
  let bytes;
  try {
    bytes = bytesAt(fs, path);
  } catch {
    return { name, reason: "unread", why: "cannot be reached" };
  }
  const design = designOf(bytes);
  if (design.faults.length) return { name, reason: "bad", why: `fails Studio's check (${faultWords(design.faults[0])})` };
  return { name, bytes, design };
}

/** This Mac's last good copy, `{ bytes, name, sha256 }`, when its record (design.json) is there, names it and gives a sha256 that its
    bytes (DESIGN.md) have; else null. */
function heldCopy(home, fs) {
  try {
    const record = JSON.parse(fs.readFileSync(recordFile(home), "utf8"));
    if (!isSha256(record?.sha256) || typeof record.name !== "string" || !record.name) return null;
    const bytes = fs.readFileSync(copyFile(home));
    return sha256Of(bytes) === record.sha256 ? { bytes, name: record.name, sha256: record.sha256 } : null;
  } catch {
    return null;
  }
}

/** Keep `bytes`, the design file of `name` that passed, as this Mac's last good copy, unless it is the copy held: the copy, then its
    record, each written to a temp name beside it and renamed into place. A copy that cannot be written is passed over, and the temp
    files are taken away. Never throws. */
function keep(home, fs, { bytes, name, sha256 }) {
  const held = heldCopy(home, fs);
  if (held && held.sha256 === sha256 && held.name === name) return;
  const record = `${JSON.stringify({ sha256, name, at: new Date().toISOString() }, null, 2)}\n`;
  const temps = [];
  try {
    fs.mkdirSync(designFolder(home), { recursive: true });
    for (const [file, content] of [[copyFile(home), bytes], [recordFile(home), record]]) {
      const temp = join(dirname(file), `.${basename(file)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
      temps.push(temp);
      fs.writeFileSync(temp, content);
      fs.renameSync(temp, file);
    }
  } catch {
    for (const temp of temps) {
      try {
        fs.rmSync(temp, { force: true });
      } catch {
        // A temp file that cannot be taken away is left.
      }
    }
  }
}

/** A design as currentDesign and freshDesign give it. */
const given = ({ text, data, body, sha256, notes }, { name, source, line, reason }) => ({ text, data, body, sha256, name, source, line, notes, reason });

/** The design file the settings name when it passes the check, kept as this Mac's last good copy, with `source` "file" and `line`
    "". When it cannot be read or fails the check, this Mac's last good copy stands in ("last-good"), or, on a Mac with none, the copy
    built into Studio ("built-in"), and `line` is one sentence that names the file and why, which the caller says. `reason` is ""
    for the file, else "unread" or "bad". `name` is the base name of the file whose bytes these are: the file's own, as the settings
    name it; the last good copy's, as it was kept; DESIGN-2026.md for the copy built into Studio. `text`, `sha256`, `data`, `body` and
    `notes` are those bytes', read and checked. `fs` is node:fs unless a test gives another. Nothing the file or the last good copy
    holds, or lacks, makes it throw: only a built-in copy that is missing or fails the check, which its tests rule out for a release. */
export function currentDesign({ settings, home, fs = nodeFs }) {
  const named = readNamed(settings, fs);
  if (named.design) {
    keep(home, fs, { bytes: named.bytes, name: named.name, sha256: named.design.sha256 });
    return given(named.design, { name: named.name, source: "file", line: "", reason: "" });
  }
  const held = heldCopy(home, fs);
  const copy = held ? designOf(held.bytes) : null;
  if (copy && !copy.faults.length) {
    const of = held.name === named.name ? "it" : held.name;
    return given(copy, { name: held.name, source: "last-good", line: `${named.name} ${named.why}, so Studio uses this Mac's last good copy of ${of}.`, reason: named.reason });
  }
  const built = designOf(nodeFs.readFileSync(BUILT_IN));
  if (built.faults.length) throw new Error(`Studio's built-in copy of ${BUILT_IN_NAME} fails its own check: ${built.faults[0]}`);
  const of = BUILT_IN_NAME === named.name ? "" : ` of ${BUILT_IN_NAME}`;
  return given(built, { name: BUILT_IN_NAME, source: "built-in", line: `${named.name} ${named.why}, so Studio uses its built-in copy${of}.`, reason: named.reason });
}

/** The design file the settings name, `{ name, sha256 }`, when it passes the check; else null. Unlike currentDesign and freshDesign it
    only reads: nothing is kept, so `node kit-check.js` writes nothing. `fs` is node:fs unless a test gives another. */
export function readOnlyDesign({ settings, fs = nodeFs }) {
  const named = readNamed(settings, fs);
  return named.design ? { name: named.name, sha256: named.design.sha256 } : null;
}

/** The design file the settings name, as currentDesign gives it, only when it passes the check (and then it is kept as this Mac's
    last good copy); else null. Nothing stands in for it: restyle brings a project up to the file itself or to nothing. */
export function freshDesign({ settings, home, fs = nodeFs }) {
  const named = readNamed(settings, fs);
  if (!named.design) return null;
  keep(home, fs, { bytes: named.bytes, name: named.name, sha256: named.design.sha256 });
  return given(named.design, { name: named.name, source: "file", line: "", reason: "" });
}

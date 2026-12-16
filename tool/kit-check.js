// HyperFrames' brand kit "The BRIMM", and whether it holds the design file Studio takes the style from (spec
// 2026-12-15-style-from-design-file-design, "Noticing a stale HyperFrames brand kit"). The kit lives on HeyGen's server and is edited
// by hand in the app, on any Mac. The app keeps caches of it in its own folder in Application Support, and Studio only reads them: it
// never writes there, nor to HeyGen. Every kit is found by scanning (Studio does not need the kit's name), and two caches are read:
//   brand-kit-context/doc-rules-v1/<id>/<revision>/: the kit's documents as the app last gave them to its agent, a folder for each
//     revision. Only the newest is read (the highest number), and in it only the file of the design file's name, as the settings name it.
//   brand-kits/<id>/: the app's media cache of the kit, which can hold an old file beside the new one. Each .md in it is read, and in
//     its folders, by its bytes and not its name.
// A kit is behind when its newest context holds a file of that name whose bytes are not the design file's, and none of its own .md
// files has the design file's bytes. The second half matters: the context is made again only when the app next runs its agent, so a kit
// put right still holds the old file there until then, while its media cache already holds the new one. When no kit's newest context
// holds a file of that name, the state is "unknown", which says nothing. Each Mac sees only what its own app last fetched, and a media
// cache that holds both files reads as in step, so the line says to remove the old file first: a Mac acting on a late line adds no second.
//
// `behind`, which the skill runs first in every chat, says the kit's line on every Mac, Sallie's laptop too: once for each design file
// (its sha256), and again seven days after it was said while the kit is still behind. It is said only of the design file itself: when
// the file cannot be reached or fails Studio's check, the kit is not compared with what stands in for it. That is the design file's own
// line (design-store.js currentDesign), said as seldom: once for each last good copy, reason and file named, and again after seven days.
// What was told, and when, is kept beside this Mac's last good copy, in kit-told.json and design-told.json. Neither line needs the
// network, and neither stops anything: nothing here throws, and a record that cannot be written is passed over (the line is said again).
//
// `node kit-check.js`, which Claude runs at the start of a session on the Mac Studio beside fleet.js, prints the kit's line when the kit
// is behind the design file this Mac's settings name, and nothing else. It only reads: it keeps no record and no last good copy, so it
// says the line on every run while the kit is behind. It exits 0 every time.
import { createHash, randomUUID } from "node:crypto";
import * as nodeFs from "node:fs";
import { basename, dirname, join } from "node:path";
import { currentDesign, designFolder, readOnlyDesign } from "./design-store.js";
import { studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { designFileOf, readSettings } from "./settings.js";

/** How long a line stays told: seven days, after which it is said again while it still holds. */
const AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
/** How many folders deep in a kit's media cache its .md files are looked for, below its own folder. */
const MEDIA_DEPTH = 3;

/** The HyperFrames app's own folder on this Mac, which Studio only reads. */
const hyperFramesFolder = (home) => join(home, "Library", "Application Support", "HyperFrames");
/** The folder of each kit's documents as the app last gave them to its agent: <id>/<revision>/. */
const contextFolder = (home) => join(hyperFramesFolder(home), "brand-kit-context", "doc-rules-v1");
/** The app's media cache of each kit: <id>/. */
const mediaFolder = (home) => join(hyperFramesFolder(home), "brand-kits");
/** What was last told of the kit on this Mac, and when: { sha256, at }. */
const kitToldFile = (home) => join(designFolder(home), "kit-told.json");
/** What was last told of the design file on this Mac, and when: { sha256, reason, name, at }. */
const designToldFile = (home) => join(designFolder(home), "design-told.json");

const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isSha256 = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
/** Whether `name` is the name of a file, with no folder in it. */
const isName = (name) => typeof name === "string" && name !== "" && name !== "." && name !== ".." && !name.includes("/");

/** The entries of the folder at `path`, or none when it cannot be read. */
function entriesOf(fs, path) {
  try {
    return fs.readdirSync(path, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** The bytes of the file at `path`, or null when it is not a file or cannot be read. A folder or a pipe is never read. */
function fileBytes(fs, path) {
  try {
    return fs.statSync(path).isFile() ? fs.readFileSync(path) : null;
  } catch {
    return null;
  }
}

/** The newest revision of a kit whose context is the folder `dir`: the name of its folder of the highest number, or null for none. */
function newestRevision(fs, dir) {
  let newest = null;
  for (const entry of entriesOf(fs, dir)) {
    if (entry.isDirectory() && /^\d+$/.test(entry.name) && (newest === null || Number(entry.name) > Number(newest))) newest = entry.name;
  }
  return newest;
}

/** Whether a .md file in the folder `dir`, or in its folders `depth` deep, has the bytes whose sha256 is `sha256`. No link is followed. */
function holdsBytes(fs, dir, sha256, depth = MEDIA_DEPTH) {
  for (const entry of entriesOf(fs, dir)) {
    const path = join(dir, entry.name);
    if (entry.isFile() && /\.md$/i.test(entry.name)) {
      const bytes = fileBytes(fs, path);
      if (bytes && sha256Of(bytes) === sha256) return true;
    } else if (entry.isDirectory() && depth > 0 && holdsBytes(fs, path, sha256, depth - 1)) return true;
  }
  return false;
}

/** HyperFrames' kits on this Mac, as its app last fetched them, against the design file `name` (as the settings name it) whose bytes
    have the sha256 `sha256`: "behind" when some kit's newest context holds a file of that name with other bytes and no .md of that kit's
    media cache has the design file's bytes; "in-step" when every kit's newest context that holds such a file holds the design file or
    its media cache does; "unknown" when no kit's newest context holds a file of that name, as on a Mac with no HyperFrames folder. It
    only reads, through `fs` (node:fs unless a test gives another), and throws nothing. */
export function kitState({ home, name, sha256, fs = nodeFs }) {
  if (!isName(name) || !isSha256(sha256)) return "unknown";
  let known = false;
  try {
    for (const kit of entriesOf(fs, contextFolder(home))) {
      if (!kit.isDirectory()) continue;
      const revisions = join(contextFolder(home), kit.name);
      const newest = newestRevision(fs, revisions);
      const bytes = newest === null ? null : fileBytes(fs, join(revisions, newest, name));
      if (!bytes) continue;
      known = true;
      if (sha256Of(bytes) !== sha256 && !holdsBytes(fs, join(mediaFolder(home), kit.name), sha256)) return "behind";
    }
  } catch {
    return "unknown";
  }
  return known ? "in-step" : "unknown";
}

/** The kit's line, for a kit whose copy of the design file `name` is older than Dropbox's. */
const kitWords = (name) => `HyperFrames' brand kit "The BRIMM" has an older ${name} than Dropbox's. In HyperFrames, open the brand kit, remove the old ${name}, then add the one from Dropbox.`;

/** The time now, in ms, by the clock `ctx` gives (edit.js's ctx.now), else this Mac's. */
function nowOf(ctx) {
  const now = Number(typeof ctx.now === "function" ? ctx.now() : Date.now());
  return Number.isFinite(now) ? now : Date.now();
}

/** Whether the record in `file` holds each of `told`'s values, and says it was told less than seven days before `now`. */
function toldLately(fs, file, told, now) {
  try {
    const record = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!record || typeof record !== "object" || Object.entries(told).some(([key, value]) => record[key] !== value)) return false;
    const at = typeof record.at === "string" ? Date.parse(record.at) : NaN;
    return now >= at && now - at < AGAIN_MS;
  } catch {
    return false;
  }
}

/** Keep `record` in `file`: written to a temp name beside it and renamed into place. One that cannot be written is passed over, and its
    temp file taken away. */
function note(fs, file, record) {
  const temp = join(dirname(file), `.${basename(file)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
  try {
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`);
    fs.renameSync(temp, file);
  } catch {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      // A temp file that cannot be taken away is left.
    }
  }
}

/** The design file as currentDesign gives it, unless `ctx` gives it already. */
const designOf = (ctx, fs) => ctx.design ?? currentDesign({ settings: ctx.settings, home: ctx.home, fs });

/** What `behind` says of HyperFrames' brand kit on this Mac: one line when the kit is behind the design file the settings name (kitState),
    and that file's sha256 was not told on this Mac in the last seven days; else "". It is said only when the design file itself passes
    Studio's check: no kit is compared with a copy that stands in for it. When it gives the line, it records { sha256, at } in
    kit-told.json, beside this Mac's last good copy. `ctx` is edit.js's, or any with `settings`, `home` and `now` (a clock in ms), and
    `fs` and `design` (currentDesign's) when a test or caller gives them. It throws nothing. */
export function kitLine(ctx) {
  try {
    const fs = ctx.fs ?? nodeFs;
    const design = designOf(ctx, fs);
    if (design.source !== "file") return "";
    const name = basename(designFileOf(ctx.settings));
    if (kitState({ home: ctx.home, name, sha256: design.sha256, fs }) !== "behind") return "";
    const now = nowOf(ctx);
    if (toldLately(fs, kitToldFile(ctx.home), { sha256: design.sha256 }, now)) return "";
    note(fs, kitToldFile(ctx.home), { sha256: design.sha256, at: new Date(now).toISOString() });
    return kitWords(name);
  } catch {
    return "";
  }
}

/** What `behind` says of the design file: currentDesign's line, when the file cannot be reached or fails Studio's check (it names the
    file and what stands in for it), unless the same was told on this Mac in the last seven days: the same last good copy (its sha256), the
    same reason and the same file named by the settings. When it gives the line, it records { sha256, reason, name, at } in
    design-told.json, beside this Mac's last good copy. `ctx` is as kitLine's. It throws nothing. */
export function designLine(ctx) {
  try {
    const fs = ctx.fs ?? nodeFs;
    const design = designOf(ctx, fs);
    if (!design.line) return "";
    const told = { sha256: design.sha256, reason: design.reason, name: basename(designFileOf(ctx.settings)) };
    const now = nowOf(ctx);
    if (toldLately(fs, designToldFile(ctx.home), told, now)) return "";
    note(fs, designToldFile(ctx.home), { ...told, at: new Date(now).toISOString() });
    return design.line;
  } catch {
    return "";
  }
}

/** What `node kit-check.js` prints: the kit's line when the kit is behind the design file the settings name (kitState), else "". As
    kitLine, it is said only when the design file itself passes Studio's check. Unlike kitLine it only reads: it keeps no record of what
    it told, and no last good copy. `ctx` has `settings` and `home`, and `fs` when a test gives one. It throws nothing. */
export function kitNow({ settings, home, fs = nodeFs } = {}) {
  try {
    const design = readOnlyDesign({ settings, fs });
    if (!design) return "";
    return kitState({ home, name: design.name, sha256: design.sha256, fs }) === "behind" ? kitWords(design.name) : "";
  } catch {
    return "";
  }
}

/** The command's words for this Mac, from its settings as Studio's other commands read them: the kit's line and a new line, or "". */
function commandText() {
  try {
    const home = studioHome();
    const words = kitNow({ settings: readSettings(home).settings, home });
    return words ? `${words}\n` : "";
  } catch {
    return "";
  }
}

if (isMain(import.meta.url)) {
  process.stdout.write(commandText());
  process.exitCode = 0;
}

// Studio's own names in a Reel Kit project, known by Studio (plan Task 10; reel-kit-worker.js runs these around every worker).
//
// A CLAUDE.md, an AGENTS.md, a .claude folder and the rest of OWN_NAMES are what a later Claude Code (the HyperFrames app's agent, in the
// project's public/) takes as its instructions and settings, so none may be the worker's. The sandbox and the hook keep the worker from
// making them; this is what holds when one gets in anyway (a folder moved in whole, a link, a name in letters the disk folds into one
// of them). The project itself can't say which of them are Studio's, since the worker writes there, so Studio keeps the list of the
// ones it wrote outside the project, beside the worker's settings (reel-kit-worker.js ownFile): each by its path, what file it is
// (device, inode, size, change time) and its SHA-256 (`noteOwn`). `sweepOwn` looks the project over, before every run and after it:
// every entry under one of the names that is not on the list, or is not the file noted, is moved out of the project, into Studio's own
// place beside that list (reel-kit-worker.js asideDir: `<slug> set aside/<when>/<its path>`, where the worker can neither read nor
// write), by renaming (a link is moved as itself; nothing is ever copied, deleted or written over), and named in the log. The run it
// was found at fails.
//
// The look is not sandboxed, so it must not be steered: by then nothing of the worker's should run (`stopHolders`, before each look,
// names in the log what still holds the project or its temp folder open, and stops none of it, as a holder may be hers), and each step
// is checked against the one before it. The walk
// (`ownEntries`) goes into a folder only when its real path is where the walk is and it is the folder it looked at (device and inode),
// before and after reading it; each move is made only when, just before it, the entry's folder is still at its real path inside the
// project and the entry is still the one the walk saw. Anything else is refused: the entry is left, said in the log, and the run
// fails. A SMALL WINDOW STAYS: Node has no openat or renameat, so between that last check and the rename itself a process still
// running (`stopHolders` names what holds the project open and stops none of it) could still swap a folder for a link. What was moved
// is looked at once more where it landed, and said loudly when it is not what was found.
//
// The HyperFrames app on a project's public/ (plan Task 17, `reelkit app`): the look (reel-kit-worker.js sweepProject) is run
// immediately before the app is asked, and a find opens nothing; Studio notes public/CLAUDE.md and public/AGENTS.md (`noteOwnFile`)
// after each write of them. The app's own agent writes public/.claude/ (its settings.local.json), which Studio did not write. A
// project Studio has opened in the app is never run by the worker again (reel-kit-worker.js runJob refuses it: further Reel Kit changes
// are a new version), so nothing of the worker's can be in it after that; the look made before a later open leaves that one folder
// alone (`appsOwn`), and the notes public/CLAUDE.md and public/AGENTS.md as plain files, which the app's agent may have changed and
// which are written and noted again right after, and only for a project Studio itself marked opened (reel-kit-worker.js markOpened,
// out of the project). Every other look, and any look of a project not marked, sets them aside as before.
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readlinkSync, readSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";
import { readCapped } from "./reel-kit-project.js";
import { pinned, unpinned } from "./reel-kit-state.js";
import { foldName, idOf, ownIds, ownName } from "./reel-kit-worker-tools.js";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** The most of a noted file read for its SHA-256: notes for an agent are a few KB, and anything larger is not Studio's. */
const OWN_MOST = 8 << 20;
/** What a noted file is known by. */
const FACTS = Object.freeze(["dev", "ino", "size", "ctimeMs", "sha256"]);
/** What stands for a project that could not be looked over, where a path would be: its line in the log is its own. */
export const UNSEEN = "(the project could not be looked over)";

/** What Studio records of a write root before sandboxed code has it, and checks again before an unsandboxed step goes into it: the id
    (idOf: device and inode) of the folder at `dir` itself, looked at with lstat, no link followed; null when it is a link, not a folder,
    or not there. A root recorded as null is never one Studio's own: every step guarded by it refuses. */
export function rootOf(dir) {
  try {
    const at = lstatSync(dir);
    return at.isDirectory() ? idOf(at) : null;
  } catch {
    return null;
  }
}

/** Write a file whole: under a name of this run's own beside it, then renamed. */
export function writeWhole(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const writing = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.writing`;
  try {
    writeFileSync(writing, text, { flag: "wx" });
    renameSync(writing, file);
  } catch (e) {
    rmSync(writing, { force: true });
    throw e;
  }
}

/** What the plain file at `path` is, { dev, ino, size, ctimeMs, sha256 }, read the safe way (no link followed, no pipe waited on, looked
    at once it is open, so the facts and the bytes are one file's); null for anything else, or a file larger than 8 MB. */
function factsOf(path) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.size > OWN_MOST) return null;
    const buffer = Buffer.alloc(opened.size);
    let got = 0;
    while (got < buffer.length) {
      const read = readSync(fd, buffer, got, buffer.length - got, got);
      if (read === 0) break;
      got += read;
    }
    if (got !== buffer.length) return null;
    return { dev: opened.dev, ino: opened.ino, size: opened.size, ctimeMs: opened.ctimeMs, sha256: createHash("sha256").update(buffer).digest("hex") };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** The list in the record `file`, [{ path, dev, ino, size, ctimeMs, sha256 }]; none when there is no record or it can't be read whole,
    so that a record gone wrong excuses nothing. */
export function readOwn(file) {
  try {
    const record = JSON.parse(readCapped(file, 1 << 20) ?? "null");
    const fits = (e) => isObject(e) && typeof e.path === "string" && typeof e.sha256 === "string" && ["dev", "ino", "size", "ctimeMs"].every((k) => typeof e[k] === "number");
    return isObject(record) && Array.isArray(record.files) ? record.files.filter(fits) : [];
  } catch {
    return [];
  }
}

/** What a file of Studio's own is, for its note (noteOwn): { dev, ino, size, ctimeMs, sha256 } of the plain file at `path`, read the
    safe way, or null. A writer takes it by the file's own name while the process is still in the folder it wrote it in. */
export const ownFacts = (path) => factsOf(path);

/** Note in the record `file` that Studio wrote `rel` (a path inside the project `dir`, parted by `/`) and that it is Studio's as it is
    now: the entry, { path, dev, ino, size, ctimeMs, sha256 }, takes the place of an earlier one for the same path, and the record is
    written whole. Call it after every write of the file. Throws for anything but a plain file under one of Studio's own names, reached
    through real folders none of which is one of those names (a folder under one of them is never Studio's, and is set aside whole). */
export function noteOwn(file, dir, rel, given) {
  const parts = typeof rel === "string" ? rel.split("/") : [];
  if (!parts.length || parts.some((part) => part === "" || part === "." || part === ".." || part.includes("\0"))) throw new Error(`noteOwn: ${JSON.stringify(rel)} is not a path inside the project`);
  if (!ownName(parts.at(-1)) || parts.slice(0, -1).some(ownName)) throw new Error(`noteOwn: ${JSON.stringify(rel)} is not one of Studio's own names in a folder of the project`);
  let at = dir;
  for (const part of parts.slice(0, -1)) {
    at = join(at, part);
    if (!lstatSync(at).isDirectory()) throw new Error(`noteOwn: ${JSON.stringify(rel)} is not reached through folders`);
  }
  // The facts are the ones handed in, when they are (taken by the writer where it wrote the file, the process still in that folder:
  // ownFacts of its own name there), so that the file noted is the one Studio wrote, whatever is at its path by now.
  const facts = given === undefined ? factsOf(join(dir, ...parts)) : given;
  if (facts === null || typeof facts !== "object" || !FACTS.every((key) => key in facts)) throw new Error(`noteOwn: ${JSON.stringify(rel)} is not a plain file that can be read`);
  const entry = { path: rel, ...facts };
  const files = readOwn(file);
  const at0 = files.findIndex((e) => e.path === rel);
  if (at0 < 0) files.push(entry);
  else files[at0] = entry;
  writeWhole(file, `${JSON.stringify({ files }, null, 2)}\n`);
  return entry;
}

/** Two paths that are one on the Mac's disk whichever way an accent is written. */
const samePath = (a, b) => a.normalize("NFC") === b.normalize("NFC");
const coded = (code, message) => Object.assign(new Error(message), { code });

/** Every entry under the project `dir` that is one of Studio's own names, each by its path inside (parted by `/`) and what it is,
    { kind, dev, ino } (`kind`: "file", "folder", "link" or "other"): by name as the Mac's disk folds one (ownName), or because the disk
    says it is the entry one of the names spelled plainly opens (ownIds: asked in every folder walked). But studio.json and its writing
    files at the top, which Studio writes itself. Links are looked at and never followed, and a folder under one of the names is looked
    into as any other. A folder is gone into only when its real path is where the walk is, inside the project, and it is still the
    folder the walk looked at once it has been read (device and inode): a folder swapped for a link meanwhile gives up the whole look.
    Whether each entry is one Studio wrote is sweepOwn's to say. null for a tree too large to look over (200,000 entries), one that
    can't be read, or one that changed under the walk. `read` is readdirSync (a test's, to change the tree under it). */
export function ownEntries(dir, { read = readdirSync } = {}) {
  const found = new Map();
  let seen = 0;
  let root;
  const walk = (folder, rel, was) => {
    if (!samePath(realpathSync.native(folder), folder)) throw coded("ELOOP", "a folder is not where it was");
    const names = read(folder);
    const now = lstatSync(folder);
    if (!now.isDirectory() || idOf(now) !== idOf(was)) throw coded("ELOOP", "a folder is not the one looked at");
    const ids = ownIds(folder);
    for (const name of names) {
      if (++seen > 200000) throw coded("E2BIG", "too many");
      const path = join(folder, name);
      const inside = rel ? `${rel}/${name}` : name;
      const entry = lstatSync(path);
      const folded = foldName(name);
      const top = rel === "" && (folded === "studio.json" || folded.startsWith(".studio.json"));
      if ((ownName(name) || ids.has(idOf(entry))) && !top) {
        found.set(inside, { kind: entry.isSymbolicLink() ? "link" : entry.isDirectory() ? "folder" : entry.isFile() ? "file" : "other", dev: entry.dev, ino: entry.ino });
      }
      if (entry.isDirectory()) walk(path, inside, entry);
    }
  };
  try {
    root = realpathSync.native(dir);
    walk(root, "", lstatSync(root));
    return found;
  } catch {
    return null;
  }
}

/** A new folder for one look's finds, `<aside>/<when>`, made by this call alone: its whole path. `aside` is Studio's own place for the
    project (reel-kit-worker.js asideDir). Throws when it can't be made, or when what is at `aside` is not a folder. */
function asideFor(aside) {
  mkdirSync(dirname(aside), { recursive: true });
  try {
    mkdirSync(aside);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  if (!lstatSync(aside).isDirectory()) throw coded("ENOTDIR", "set aside: not a folder");
  const when = new Date().toISOString().replace(/[:.]/g, "-");
  for (let n = 1; ; n++) {
    const place = join(aside, n === 1 ? when : `${when} ${n}`);
    try {
      mkdirSync(place);
      return place;
    } catch (e) {
      if (e.code !== "EEXIST" || n > 1000) throw e;
    }
  }
}

/** What Claude Code itself leaves in the folder it is started in, and in every folder a command of its is run in: a folder `.claude`,
    spelled so, holding its staging folder for file writes, `.cc-writes` (its program writes a new file there and renames it over
    the one it replaces; lock-k0 findings, item 8: empty, mode 0700). It makes one for the folder its shell is in each time it sets
    its sandbox up for a command (2.1.318's own program text, and RK21's second run: one worker run left one in the project and
    one in public/, where it had gone for a HyperFrames call). So the real worker's `claude` leaves one in the project and in each
    folder WORKER.md sends it into: public/, a card's, an effect's, an effect's sandbox. */
const CLAUDES = ".claude";
const CLAUDES_WRITES = ".cc-writes";

/** Take away the entry `rel` of the project at `real` (the folder `at`, by lstat) when it is exactly what Claude Code leaves: a folder
    named `.claude` that holds one thing, an empty folder `.cc-writes`. Both are taken away with rmdir, which takes no folder that
    holds anything and no link, each in its own folder, gone into from the project itself (reel-kit-state.js pinned). Whether it was
    taken away: anything else under the name (a file beside it, a `.cc-writes` that holds something, a link, another spelling) is
    left as it is, for the look to set aside as planted. Nothing is ever deleted that holds a byte. */
function takeClaudes(real, at, rel, saw) {
  const parts = rel.split("/");
  if (parts.pop() !== CLAUDES) return false;
  try {
    const emptied = pinned(real, () => {
      // The folder gone into is the one the walk looked at: another put in its place since is left for the look.
      const here = statSync(".");
      if (here.dev !== saw.dev || here.ino !== saw.ino) return false;
      const names = readdirSync(".");
      if (names.length !== 1 || names[0] !== CLAUDES_WRITES || !lstatSync(CLAUDES_WRITES).isDirectory()) return false;
      rmdirSync(CLAUDES_WRITES);
      return true;
    }, { root: idOf(at), into: [...parts, CLAUDES] });
    if (!emptied) return false;
    pinned(real, () => rmdirSync(CLAUDES), { root: idOf(at), into: parts });
    return true;
  } catch {
    return false;
  }
}

/** Whether the entry `rel` is Claude Code's own folder with a write left half done in it: a folder named `.claude` (the one the walk
    saw) that holds one thing, a folder `.cc-writes`, which holds only plain files, one at least. That is what a `claude` stopped in
    the middle of a write leaves. It is set aside like any other find (never deleted); the runner does not count it against a run it
    stopped itself. */
/** Take Claude Code's own empty `.claude/.cc-writes` (takeClaudes: that exact shape, and nothing that holds a byte) out of the folders
    Reel Kit's two linking scripts list, in the project `dir`: its public/ and each work/sandbox/<name>/public/. The worker's guard
    does this just before it lets one of those scripts through (reel-kit-worker-tools.js LISTING_SCRIPTS), so that the script finds
    none to link: the worker's shell is in the project's own folder then (the guard holds the two scripts to that), so Claude Code
    makes its folder there and nowhere the scripts list. Each is taken away in its own folder, gone into from the project itself
    (reel-kit-state.js pinned): a link on the way, at `work`, `sandbox`, a sandbox's name or `public`, is never gone through. The
    project's own `.claude` is left (it is Claude Code's for the folder its shell is in), and so is one in any other folder (the look
    after the run takes those). Gives the paths taken away. Never throws. */
export function clearClaudes(dir) {
  const took = [];
  try {
    const at = lstatSync(dir);
    if (!at.isDirectory()) return took;
    const real = realpathSync.native(dir);
    const folders = ["public"];
    try {
      for (const name of readdirSync(join(real, "work", "sandbox"))) folders.push(`work/sandbox/${name}/public`);
    } catch {
      // no sandbox yet
    }
    for (const folder of folders) {
      const rel = `${folder}/${CLAUDES}`;
      let saw;
      try {
        saw = lstatSync(join(real, rel));
      } catch {
        continue;
      }
      if (saw.isDirectory() && takeClaudes(real, at, rel, saw)) took.push(rel);
    }
  } catch {
    // What could not be cleared is found by the script, as before.
  }
  return took;
}

/** The folders of the project at `real` that held one of Claude Code's own `.claude` folders (`rels`, their paths in the project),
    below the project's top: each by what it is (device and inode). */
function claudesHolders(real, rels) {
  const holders = new Set();
  for (const rel of rels) {
    if (!rel.includes("/")) continue;
    try {
      holders.add(idOf(statSync(join(real, dirname(rel)))));
    } catch {
      // gone: nothing leads to it
    }
  }
  return holders;
}

/** Take away the entry `rel` of the project at `real` when it is the link Reel Kit's own scripts make of one of Claude Code's
    folders. Those scripts link every entry of a folder into another (pipeline/fxsandbox.py: public/'s into an effect's sandbox, by
    the project's path as the worker was given it; pipeline/fxclip.py and an effect's prerender.py: the sandbox's into clip/ or a
    pass's folder, by each entry's real path), so with Claude Code's `.claude` in public/ each makes a link named `.claude` to it,
    in every honest run that builds an effect. It is that, and taken away, only when all of this holds: the entry is a link, the
    one the walk saw, named exactly `.claude`; it names its target by a whole path whose last name is exactly `.claude`; and the
    folder that target is in is one of `holders` (claudesHolders: a folder of this project, below its top, whose own `.claude`
    this look has just taken away as Claude Code's, or found with a write left half done), judged by what that folder is, so that
    either spelling of the project's path will do. The link is removed as a link, by its own name in its own folder, gone into
    from the project itself (reel-kit-state.js pinned); nothing it names is followed, read or removed. Whether it was taken away:
    every other link under one of Studio's names is left for the look to set aside as planted. */
function takeClaudesLink(real, at, rel, saw, holders) {
  const parts = rel.split("/");
  if (parts.pop() !== CLAUDES || holders.size === 0) return false;
  try {
    return pinned(real, () => {
      const now = lstatSync(CLAUDES);
      if (!now.isSymbolicLink() || now.dev !== saw.dev || now.ino !== saw.ino) return false;
      const to = readlinkSync(CLAUDES);
      if (!isAbsolute(to) || normalize(to) !== to || basename(to) !== CLAUDES) return false;
      if (!holders.has(idOf(statSync(dirname(to))))) return false;
      unlinkSync(CLAUDES);
      return true;
    }, { root: idOf(at), into: parts });
  } catch {
    return false;
  }
}

function tornClaudes(real, at, rel, saw) {
  const parts = rel.split("/");
  if (parts.pop() !== CLAUDES) return false;
  try {
    const shaped = pinned(real, () => {
      const here = statSync(".");
      const names = readdirSync(".");
      return here.dev === saw.dev && here.ino === saw.ino && names.length === 1 && names[0] === CLAUDES_WRITES;
    }, { root: idOf(at), into: [...parts, CLAUDES] });
    if (!shaped) return false;
    return pinned(real, () => {
      const names = readdirSync(".");
      return names.length > 0 && names.every((name) => lstatSync(name).isFile());
    }, { root: idOf(at), into: [...parts, CLAUDES, CLAUDES_WRITES] });
  } catch {
    return false;
  }
}

/** Why an entry could not be set aside, in a few words. */
const whyLeft = (e) => (e.code === "EXDEV" ? "Studio's set-aside folder is on another disk, and nothing is ever copied there" : e.code === "ESTALE" ? e.message : e.code || e.message);

/** Look the project `dir` over for Studio's own names (ownEntries) and set aside every one that Studio did not write: not on the list in
    the record `file` by its path, or on it but not the file noted (any of device, inode, size, change time or SHA-256 differs from the
    note or from what the walk saw, or it is no longer a plain file). Each is moved by renaming, as it is (a link as a link, a folder
    whole, what is under it going with it), to `<aside>/<when>/<its path>`, and named in a line of `log` that starts with `said` and
    says it "is not the file Studio noted". Each move is made in the entry's own folder, gone into from the project itself
    (reel-kit-state.js pinned: the project the folder looked over, every folder on the way a folder of its own and no link), where
    the entry must be the one the walk saw (device and inode); if not, or the rename fails (EXDEV, when `aside` is on another
    disk: never a copy and a delete), it is left where it is and said to be still in the project. What landed is looked at again, and
    said loudly when it is not what was found. Before that, what Claude Code itself leaves where it was started and in each folder a
    command of its ran in (an empty `.claude/.cc-writes`, takeClaudes) is taken away, with no line, and with it the links Reel
    Kit's own scripts make of those folders (takeClaudesLink): they are there after every run of the real worker, and are no one's
    planting. Gives { planted, left, took, torn }: the paths found, those of them not moved, the `.claude` folders and links taken away, and
    those of the found that were Claude Code's own folder with a write left half done (tornClaudes; set aside like the rest, and
    said as that). A project that can't be looked over gives UNSEEN in the first two, with a line of its own. Never throws, never copies or writes
    over anything, and deletes nothing but those empty folders.
    `leave(rel, { kind })` says an entry found is let be, as `appsOwn` lets the app's own .claude folder be in a project Studio opened in
    the app: none by default. `entries` and `rename` are ownEntries and renameSync (a test's, to change the tree between the steps;
    `rename` is given the entry's own name, the process being in its folder, and the whole path it goes to).
    Before anything else, `dir` itself is looked at with lstat, no link followed (its parent folders may be reached through a link, as
    /var is /private/var on a Mac): sandboxed code may write in it, and so could move it away and put a link, or another folder, at its
    path. When it is a link or not a folder, or `root` is given (the id, idOf, Studio recorded for it before any sandboxed code ran; null
    when it had none) and it is not that device and inode, nothing in it is looked at or moved: a line of `log` says its folder is no
    longer the folder Studio made, and it gives UNSEEN, as a project that can't be looked over does. */
export function sweepOwn({ file, dir, aside, said, log = () => {}, entries = ownEntries, rename = renameSync, leave = () => false, root }) {
  try {
    const at = lstatSync(dir);
    if (!at.isDirectory() || (root !== undefined && idOf(at) !== root)) {
      log(`${said}, its folder is no longer the folder Studio made (it was replaced, by a link or another folder), so it was not looked over.`);
      return { planted: [UNSEEN], left: [UNSEEN], took: [], torn: [] };
    }
    const real = realpathSync.native(dir);
    const found = entries(real);
    if (found === null) {
      log(`${said}, the project could not be looked over.`);
      return { planted: [UNSEEN], left: [UNSEEN], took: [], torn: [] };
    }
    // What Claude Code itself leaves where it was started is taken away first (but what `leave` lets be: the app's own).
    const took = [...found].filter(([rel, saw]) => saw.kind === "folder" && !leave(rel, saw) && takeClaudes(real, at, rel, saw)).map(([rel]) => rel);
    for (const rel of took) found.delete(rel);
    // And with them the links Reel Kit's own scripts made of those folders (takeClaudesLink), and of one that holds a write left
    // half done (which is set aside below, and said there).
    const halves = [...found].filter(([rel, saw]) => saw.kind === "folder" && !leave(rel, saw) && tornClaudes(real, at, rel, saw)).map(([rel]) => rel);
    const holders = claudesHolders(real, [...took, ...halves]);
    const unlinked = [...found].filter(([rel, saw]) => saw.kind === "link" && !leave(rel, saw) && takeClaudesLink(real, at, rel, saw, holders)).map(([rel]) => rel);
    for (const rel of unlinked) found.delete(rel);
    took.push(...unlinked);
    took.sort();
    const noted = new Map(readOwn(file).map((entry) => [entry.path, entry]));
    const studios = (rel) => {
      const entry = noted.get(rel);
      const saw = found.get(rel);
      if (!entry || saw.kind !== "file") return false;
      const facts = factsOf(join(real, rel));
      return facts !== null && FACTS.every((key) => facts[key] === entry[key]) && facts.dev === saw.dev && facts.ino === saw.ino;
    };
    const planted = [...found.keys()].filter((rel) => !studios(rel) && !leave(rel, found.get(rel))).sort();
    // What is under a folder that is itself moved goes with it.
    const tops = planted.filter((rel) => !planted.some((other) => rel.startsWith(`${other}/`)));
    const left = [];
    const torn = [];
    let place = null;
    for (const rel of tops) {
      const saw = found.get(rel);
      // Claude Code's own folder with a write left half done in it is said as that, and set aside like the rest.
      const half = saw.kind === "folder" && tornClaudes(real, at, rel, saw);
      const what = half
        ? `${said}, ${rel} in the project is Claude Code's own folder with a write Claude Code left half done in it`
        : `${said}, ${rel} in the project is under one of Studio's own names and is not the file Studio noted`;
      try {
        const from = join(real, rel);
        place ??= asideFor(aside);
        const to = join(place, rel);
        mkdirSync(dirname(to), { recursive: true });
        // The move is made in the entry's own folder, gone into from the project itself (reel-kit-state.js pinned): the project is
        // the folder that was looked over, each folder on the way down is a folder of its own and never a link, and the entry, by
        // its own name there, is the one the walk saw. Whatever is done to a path meanwhile, nothing outside the project is moved.
        const parts = rel.split("/");
        const name = parts.pop();
        let fault = null;
        try {
          pinned(real, () => {
            try {
              const now = lstatSync(name);
              if (now.dev !== saw.dev || now.ino !== saw.ino) throw coded("ESTALE", "it is no longer the entry that was looked at");
              rename(name, to);
            } catch (e) {
              fault = e;
            }
          }, { root: idOf(at), into: parts });
        } catch (e) {
          if (!unpinned(e)) throw e;
          throw coded("ESTALE", "its folder is no longer where it was");
        }
        if (fault) throw fault;
        const landed = lstatSync(to);
        if (landed.dev !== saw.dev || landed.ino !== saw.ino) {
          left.push(rel);
          log(`${what}: WHAT WAS MOVED IS NOT WHAT WAS FOUND (the project changed under the move). It is in "${basename(aside)}/${basename(place)}/${rel}", in Studio's place for the worker: look at it by hand.`);
          continue;
        }
        log(`${what}: it was set aside in "${basename(aside)}/${basename(place)}", in Studio's place for the worker.`);
        if (half) torn.push(rel);
      } catch (e) {
        left.push(rel);
        log(`${what}: it could not be set aside (${whyLeft(e)}), and is still in the project.`);
      }
    }
    return { planted, left, took, torn };
  } catch (e) {
    log(`${said}, the project could not be looked over (${e.code || e.message}).`);
    return { planted: [UNSEEN], left: [UNSEEN], took: [], torn: [] };
  }
}

/** Whether an entry the look found is the HyperFrames app's own in a project Studio opened in it, and so let be (plan Task 17): the
    folder `.claude` straight in the project's `public/` (the app's agent writes its settings.local.json there), as the Mac's disk folds
    both names, and what is under it; and Studio's own notes there, `public/CLAUDE.md` and `public/AGENTS.md` spelled exactly so, as plain
    files, which the app's agent may have changed and `reelkit app` writes again and notes again right after the look. Only a folder for
    `.claude` and only a plain file for the notes: a link, or any other spelling or kind, is set aside. */
export function appsOwn(rel, saw) {
  if ((rel === "public/CLAUDE.md" || rel === "public/AGENTS.md") && saw?.kind === "file") return true;
  const parts = rel.split("/");
  if (parts.length < 2 || foldName(parts[0]) !== "public" || foldName(parts[1]) !== ".claude") return false;
  return parts.length > 2 || saw?.kind === "folder";
}

/** The processes that hold one of `dirs` open, as `lsof -t +D <dir>` lists them (a working folder there, or any open file under it):
    their pids, or null when lsof could not be run or did not take the folder. A folder that is not there, or is not a folder, holds
    none. Exported for the render (reel-kit-render.js), which refuses to start while anything holds the project open. */
export function holdersOf(dirs, run = spawnSync) {
  const pids = new Set();
  for (const dir of dirs) {
    let real;
    try {
      if (!lstatSync(dir).isDirectory()) continue;
      real = realpathSync.native(dir);
    } catch {
      continue;
    }
    let ran;
    try {
      ran = run("/usr/sbin/lsof", ["-t", "+D", real], { encoding: "utf8", timeout: 120000, env: { LC_ALL: "C" } });
    } catch {
      return null;
    }
    // lsof ends 1 when no one holds it; its usage text is how it says it could not look.
    if (!ran || ran.error || !Number.isInteger(ran.status) || (ran.status !== 0 && /usage:/.test(String(ran.stderr ?? "")))) return null;
    for (const line of String(ran.stdout ?? "").split("\n")) if (/^\d+$/.test(line.trim())) pids.add(Number(line.trim()));
  }
  return [...pids];
}

/** The command line of the process `pid`, as `ps -o command=` says it with LC_ALL=C, or "" when it is not running or `ps` can't say. */
function commandOf(pid, run) {
  try {
    const ran = run("/bin/ps", ["-o", "command=", "-p", String(pid)], { env: { LC_ALL: "C" }, encoding: "utf8", timeout: 5000 });
    return ran && ran.status === 0 ? String(ran.stdout ?? "").trim().replace(/\s+/g, " ").slice(0, 300) : "";
  } catch {
    return "";
  }
}

/** Name what still runs with the project or the run's temp folder open, before the project is looked over, and stop none of it. Every
    process whose working folder or any open file is inside one of `dirs` (holdersOf), but this one and the one that started it
    (`spare`), is a line of `log` starting with `said`: its pid, when it started (`startOf(pid)`) and its command (`ps`), and that it
    was left running. It kills nothing: a holder may be hers (the HyperFrames app's agent in the project's public/, a Terminal left in
    it, QuickTime playing a render), and stopping it could lose her work. A later fix narrows a stop to processes that started at or
    after the worker's recorded start. Until then a process the worker started that left its process group can still change the
    project under the look: the checks of each step (ownEntries, sweepOwn) are what is left for that, as for a process holding
    nothing open there. Never throws. */
export async function stopHolders({ dirs, said, run = spawnSync, startOf, spare = [process.pid, process.ppid], log = () => {} }) {
  try {
    const pids = holdersOf(dirs, run);
    if (pids === null) return void log(`${said}, what still holds the project open could not be asked of lsof.`);
    for (const pid of pids.filter((p) => !spare.includes(p))) {
      const start = startOf(pid);
      const command = commandOf(pid, run);
      const what = [start === null ? "when it started could not be read" : `started ${start}`, command ? `running ${command}` : "its command could not be read"].join(", ");
      log(`${said}, process ${pid} (${what}) holds the project or its temp folder open: it was left running.`);
    }
  } catch (e) {
    log(`${said}, what still holds the project open could not be named (${e.code || e.message}).`);
  }
}

/** Stop the process group `pid` leads, everything a worker started: SIGTERM, then SIGKILL once `gone()` or `grace` ms have passed. */
export async function killGroup(pid, { grace, gone, wait }) {
  const signal = (sig) => {
    try {
      process.kill(-pid, sig);
    } catch {
      // the group is gone
    }
  };
  signal("SIGTERM");
  for (let waited = 0; waited < grace && !gone(); waited += 25) await wait(25);
  signal("SIGKILL");
}

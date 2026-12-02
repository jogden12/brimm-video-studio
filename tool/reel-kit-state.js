// A Reel Kit edit's own record and what its composition is (spec 2026-11-23 Reel Kit in Studio; plan Decisions 5 and 6), split from
// reel-kit-project.js (which re-exports all of it) so that exports.js can judge a Reel Kit render by its edit with no import cycle
// (plan Task 15, fix round 1): it imports only reel-kit.js and node.
//   - pinned: the one way Studio goes into a project to write, delete or read what it trusts (the RK21 branch review's A1);
//   - stateFile, readCapped, readState, readStateHere: studio.json, Studio's own, read the safe way (reel-kit-project.js writeState
//     writes it);
//   - compositionFingerprint: what the edit is as Reel Kit built it (Decision 6).
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ODD_INSIDE, entryKind, filesUnder, foldName, manifestFingerprint } from "./reel-kit.js";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// --- A folder pinned ---

/** The code of the error `pinned` throws for a folder Studio does not go into: a link at its path, something there that is no folder,
    a folder that is not the one recorded, or a step inside that is not a folder of its own. (A folder or a step that is not there at
    all is ENOENT.) */
export const UNPINNED = "EUNPINNED";
/** A test's hooks into a pin: `afterCheck(dir)` is called once the folder has been checked and before anything runs in it, the moment
    a swap of its path would matter most; `afterRun(dir)` once what ran in it is done; `beforeStep(name)` between the look at a step
    inside (`into`) and the going into it, the moment a swap of that step would matter. Never set outside tests. */
export const pinHooks = { afterCheck: null, afterRun: null, beforeStep: null };

const coded = (code, message) => Object.assign(new Error(message), { code });
const sameEntry = (a, b) => a.dev === b.dev && a.ino === b.ino;
/** Not there (ENOENT), or not gone into (UNPINNED), by what the Mac said. */
const pinFault = (e, what) => coded(e?.code === "ENOENT" ? "ENOENT" : UNPINNED, `${what}: ${e?.code || e?.message}`);
/** One name of a folder's own: no path, no way up. */
const oneName = (name) => typeof name === "string" && name !== "" && name !== "." && name !== ".." && !name.includes("/") && !name.includes("\0");
let pinnedNow = false;

/** Put the process in the folder at `full` itself, then in each folder of `into` under it, checking each. */
function enter(full, root, into) {
  try {
    process.chdir(full);
  } catch (e) {
    throw pinFault(e, "the folder could not be gone into");
  }
  let here;
  let there;
  try {
    here = statSync(".");
    there = lstatSync(full);
  } catch (e) {
    throw coded(UNPINNED, `the folder could not be looked at: ${e.code || e.message}`);
  }
  if (!there.isDirectory() || !sameEntry(here, there)) throw coded(UNPINNED, "what is at the folder's path is a link, or not that folder");
  if (root !== undefined && `${here.dev}:${here.ino}` !== root) throw coded(UNPINNED, "the folder is not the one recorded");
  for (const name of into) {
    if (!oneName(name)) throw coded(UNPINNED, "a step into the folder is one name of its own");
    let step;
    try {
      step = lstatSync(name);
    } catch (e) {
      throw pinFault(e, "a folder inside could not be looked at");
    }
    if (!step.isDirectory()) throw coded(UNPINNED, "a folder inside is a link, or no folder");
    pinHooks.beforeStep?.(name);
    try {
      process.chdir(name);
      if (!sameEntry(statSync("."), step)) throw coded(UNPINNED, "a folder inside is not the one looked at");
    } catch (e) {
      throw e?.code === UNPINNED ? e : pinFault(e, "a folder inside could not be gone into");
    }
  }
}

/** Run `fn` with the process inside the folder `dir` itself, and give what it gives. This is how Studio writes, deletes or reads what
    it trusts in a Reel Kit project: the project is a write root of the worker's sandbox (and a render's copy of the render's), so code
    in that sandbox can move the folder away and put a link, or another folder, at its path, and it can do so between any look at the
    path and the write that follows the look. Node has no way to open a file "in this folder" by the folder's handle, so the folder is
    pinned instead: the process goes into it once (chdir resolves the path once), the folder it is then in must be the one at the path
    (lstat of the path: a folder, no link, the same device and inode; folders above it may be reached through a link, as /var is
    /private/var on a Mac, since no sandboxed code can write those) and, when `root` is given, the one Studio recorded (rootOf's id:
    "<device>:<inode>"; null refuses everything). From then on `.` is that folder whatever is done to its path, so `fn` uses only
    names relative to it, and nothing it writes can land anywhere else. `into` steps further in, one name at a time (["work"]), each
    step a folder of its own and never a link, looked at before it is gone into and checked again once in.
    All of it is synchronous, so nothing else of Studio's runs while the process is somewhere else, and the folder it was in is put
    back whatever happened. Never inside another pin (putting the outer one back would go through its path again): it throws, a
    mistake in Studio's own code. Throws UNPINNED for a folder not gone into, ENOENT for one that is not there. */
export function pinned(dir, fn, { root, into = [] } = {}) {
  if (pinnedNow) throw new Error("pinned: never taken inside another pin (use the names of the folder the process is in)");
  const full = resolve(dir);
  let was = null;
  try {
    was = process.cwd();
  } catch {
    // The folder the process was in is gone: it is put in the root afterwards.
  }
  pinnedNow = true;
  let checked = false;
  try {
    enter(full, root, into);
    checked = true;
    pinHooks.afterCheck?.(full);
    return fn();
  } finally {
    try {
      if (checked) pinHooks.afterRun?.(full);
    } finally {
      pinnedNow = false;
      try {
        process.chdir(was ?? "/");
      } catch {
        try {
          process.chdir("/");
        } catch {
          // nowhere to go back to
        }
      }
    }
  }
}
/** Whether an error is a pin's own: the folder was not gone into, or is not there. */
export const unpinned = (e) => e?.code === UNPINNED || e?.code === "ENOENT";

// --- studio.json ---

/** The project's status file, Studio's own (Decision 5): what the edit is, and how far it has got. */
export const stateFile = (dir) => join(dir, "studio.json");
/** The most of studio.json read: it is a few lines, and anything larger is not Studio's. */
const STATE_MOST = 1 << 20;
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const NON_BLOCK = constants.O_NONBLOCK ?? 0;

/** The text of a plain file at `path` of at most `most` bytes, read the safe way: no link followed, no pipe waited on, looked at once it
    is open. null for anything else, or a file that cannot be read whole now. */
export function readCapped(path, most) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | NO_FOLLOW | NON_BLOCK);
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.size > most) return null;
    const buffer = Buffer.alloc(opened.size);
    let got = 0;
    while (got < buffer.length) {
      const read = readSync(fd, buffer, got, buffer.length - got, got);
      if (read === 0) break;
      got += read;
    }
    return got === buffer.length ? buffer.toString("utf8") : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** What the project the process is pinned in says of itself (`pinned`): its studio.json, or null when there is none, or what is there
    is not a plain file of its size holding an object. */
export function readStateHere() {
  const text = readCapped("studio.json", STATE_MOST);
  if (text === null) return null;
  try {
    const state = JSON.parse(text);
    return isObject(state) ? state : null;
  } catch {
    return null;
  }
}

/** What the project in `dir` says of itself (its studio.json), read in the folder itself (`pinned`), or null when there is none, what
    is there is not a plain file of its size holding an object, or what is at `dir` is a link or no folder: another folder's
    studio.json is never read as this project's. */
export function readState(dir) {
  try {
    return pinned(dir, readStateHere);
  } catch (e) {
    if (unpinned(e)) return null;
    throw e;
  }
}

// --- The composition's fingerprint (Decision 6) ---

/** The folders of a project that, with its edit.py, are the composition Reel Kit renders. */
const COMPOSITION = Object.freeze(["fx", "cards", "public"]);
/** What is left out of public/, at its top, by name as the Mac's disk folds it: HyperFrames' snapshots and renders, the app's own
    folder (its transcripts and history), the notes for its agent and its agent's own settings (`.claude/`, where it writes its
    settings.local.json once the app has the project open: plan Task 17, Review Focus 3). None of them is the composition. */
const NOT_COMPOSITION = Object.freeze(["snapshots", "renders", ".hyperframes", "CLAUDE.md", "AGENTS.md", ".claude"]);

/** The fingerprint of the composition in the project `dir`, "sha256-<hex>": the SHA-256 of the sorted manifest of `(path, sha256)`
    (reel-kit.js manifestFingerprint, as a dropped Reel Kit's is made) of its edit.py, and every file under fx/, cards/ and public/,
    leaving out public/'s snapshots/, renders/, .hyperframes/, CLAUDE.md, AGENTS.md and .claude/ (in any spelling the disk takes for them), and
    `.DS_Store` and `._*` anywhere. A link anywhere it looks (edit.py itself, one of the three folders, or inside them), or anything
    that is neither a file nor a folder, throws (the error's `code` reel-kit.js LINK_INSIDE or ODD_INSIDE): no fingerprint is made of
    what a link leads to, so a caller fails closed. A folder that is not there is left out, as is an edit.py that is not. */
export function compositionFingerprint(dir) {
  const files = [];
  const odd = (rel) => Object.assign(new Error(`${rel} is not what a composition holds there`), { code: ODD_INSIDE });
  const edit = join(dir, "edit.py");
  const editKind = entryKind(edit, "edit.py");
  if (editKind === "folder") throw odd("edit.py");
  if (editKind === "file") files.push({ path: edit, rel: "edit.py" });
  const notComposition = new Set(NOT_COMPOSITION.map(foldName));
  for (const top of COMPOSITION) {
    const at = join(dir, top);
    const kind = entryKind(at, top);
    if (kind === "none") continue;
    if (kind !== "folder") throw odd(top);
    const skip = top === "public" ? (rel) => rel.split("/").length === 2 && notComposition.has(foldName(rel.slice("public/".length))) : () => false;
    files.push(...filesUnder(at, { under: top, skip }));
  }
  return manifestFingerprint(files);
}

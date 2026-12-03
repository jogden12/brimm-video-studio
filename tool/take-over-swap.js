// The take-over's swap (take-over.js, design 8): the new copy of BRIMM Video Studio put in place of the old one in an Applications
// folder, the old one kept safe at every step, and what a stopped run left mended by the next run before it swaps.
// The copy comes first, and is checked before any rename. The copy (ditto, in the take-over) puts the new copy in the folder under
// a hidden name, NEW_NAME; it takes a while, and can stop part way (a full disk, a copy cut short). The check (the take-over's: its
// signature against the requirement of the copy it replaces) then proves it whole and Studio's own while the old copy is still in
// place. Only then come two renames in the one folder, each done at once by the disk: the old copy aside to OLD_NAME, then the new
// one over. So the Mac is without a copy in place only between those two renames, or, when the rename over fails and putting the
// old copy back is refused too, until the line is pasted again, since the next run's mendSwap puts it back; when even that is
// refused, the take-over stops there and says where the old copy is hidden.
// Before the copy, the swap makes its own NEW_NAME in the folder and removes it again. The copy answers only true or false, and a
// copy into a folder this account may not change fails like any other. So an account that may not change the folder (a standard
// account, with Studio in /Applications) is refused there with EACCES, and a folder macOS guards with EPERM, before anything is
// copied, and the take-over says the sentence that gives the way through rather than that the swap failed.
// The temporary names never end in .app, but for the one move into the Trash. A folder whose name ends in .app is taken for an app,
// as Mover.swift's hidden ".moving" copy knows: macOS may register it and open it in Studio's place, and the take-over's own look
// for copies (take-over-copies.js) would count it as one. A copy goes to the Trash under the app's own name, from TRASH_STAGE, so
// that it is there as the app, where a person can see it and put it back.
// Nothing found on the Mac is removed: an old copy goes to the Trash (trashCopy) or is renamed. Only the swap's own NEW_NAME is
// removed, and the Trash's staging folder once it is empty.
// An old copy the Trash refuses is set aside under a numbered hidden name, oldAside(n), so that OLD_NAME is free for the next swap,
// whose rename aside would otherwise fail on it every time; hidden, so that nobody opens it by chance; and numbered, so that more
// than one can wait. Each run's mendSwap tries the Trash for them again.
// The mend works only on folders at the old copy's hidden names and at TRASH_STAGE. A link at one of those, which could lead out of
// the two Applications folders, is left where it is: never looked into, renamed or Trashed. Whatever is at NEW_NAME, a link
// included, is removed: the link itself, never what it leads to.
import { lstatSync, mkdirSync, readdirSync, renameSync, rmSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { APP_FILE, TRASH_STAGE, trashCopy } from "./take-over-copies.js";

/** The new copy's hidden name beside the app's file, while it is copied and checked. */
export const NEW_NAME = ".BRIMM Video Studio.app.new";

/** The old copy's hidden name between the two renames, until it goes to the Trash. */
export const OLD_NAME = ".BRIMM Video Studio.app.old";

/** The hidden name an old copy the Trash refused is set aside under, n from 2 to 99, so that OLD_NAME is free again. */
export const oldAside = (n) => `${OLD_NAME} ${n}`;

/** The codes of a rename that mean its new name is taken: the next name is tried. */
const TAKEN = new Set(["EEXIST", "ENOTEMPTY", "ENOTDIR"]);

/** The codes of a rename that was refused: by macOS, which guards the app (EPERM), or because this account may not change the
    folder (EACCES). The take-over says a different sentence for each. */
const REFUSED = new Set(["EPERM", "EACCES"]);

/** Whether something is at `path`, a link that leads nowhere included: the link itself is looked at, never followed, as a rename
    moves the link and not what it leads to. */
function somethingAt(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** Whether a folder is at `path` itself, and not a link to one: the link itself is looked at, never followed. */
function plainFolder(path) {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** The file calls the swap and the mend make: node's own of each name (`list` is readdirSync), but `exists`, which is somethingAt,
    and `folder`, which is plainFolder. A test gives its own, whole: swapIn calls `exists`, `mkdir`, `rename` and `rm`; mendSwap
    `exists`, `folder`, `rename`, `rm`, `rmdir` and `list`. */
const NODE_FS = { exists: somethingAt, folder: plainFolder, mkdir: mkdirSync, rename: renameSync, rm: rmSync, rmdir: rmdirSync, list: readdirSync };

/** Whether `fs.exists` says something is at `path`; false when it throws. Whether a copy is at the app's file is asked of the path
    itself, never of a listed name, since on a Mac's usual disk a copy named in other letters is the same folder. */
function there(fs, path) {
  try {
    return Boolean(fs.exists(path));
  } catch {
    return false;
  }
}

/** Whether `fs.folder` says a folder is at `path` itself, and not a link to one; false when it throws. The mend works only on what
    is a folder at its hidden names: a link there, which could lead out of the two Applications folders, is left as it is. */
function folderAt(fs, path) {
  try {
    return fs.folder(path) === true;
  } catch {
    return false;
  }
}

/** The code of a file call's error, or `none` when it has none. */
const codeOf = (e, none) => (typeof e?.code === "string" && e.code ? e.code : none);

/** Renames `from` to `to`: "" once it is done, else the error's code ("ERENAME" when it has none). */
function renamed(fs, from, to) {
  try {
    fs.rename(from, to);
    return "";
  } catch (e) {
    return codeOf(e, "ERENAME");
  }
}

/** Removes the swap's own NEW_NAME at `path`, a folder whole, when it is there. One that cannot be removed stays for the next
    run's mendSwap. */
function removeNew(fs, path) {
  try {
    fs.rm(path, { recursive: true, force: true });
  } catch {
    // It stays: the next run's mendSwap removes it.
  }
}

/** Makes the swap's own NEW_NAME at `path`, an empty folder, and removes it again, to learn whether this account may change the
    folder before anything is copied into it: "" when it could, else the error's code ("EMKDIR" when it has none). */
function tryFolder(fs, path) {
  try {
    fs.mkdir(path);
  } catch (e) {
    return codeOf(e, "EMKDIR");
  }
  removeNew(fs, path);
  return "";
}

/** Whether `f(...args)` answers true: false for any other answer, and when it throws. */
function yes(f, ...args) {
  try {
    return f(...args) === true;
  } catch {
    return false;
  }
}

/** Puts the old copy at `path` in the Trash under the app's own name: true once it is there. When it is not, the copy is where it
    was, or, when even trashCopy's rename back was refused, in TRASH_STAGE, from which the next run's mendSwap sets it aside. */
function intoTrash(trash, path, home) {
  try {
    return trash(path, { home, as: APP_FILE })?.trashed === true;
  } catch {
    return false;
  }
}

/** Renames `path` to the first free oldAside(n) in `dir`, n from 2 to 99: true once it is there. A name something is at is passed
    over, and so is one whose rename fails with a code that says it is taken; any other error, or every name taken, gives false,
    and `path` is where it was. */
function setAside(fs, dir, path) {
  for (let n = 2; n <= 99; n++) {
    const to = join(dir, oldAside(n));
    if (there(fs, to)) continue;
    const code = renamed(fs, path, to);
    if (!code) return true;
    if (!TAKEN.has(code)) return false;
  }
  return false;
}

/** Sets aside the copy a stopped Trash left in TRASH_STAGE in `dir`, renamed to the first free oldAside(n), and removes the folder
    once it is empty: false when a copy is there that could not be set aside, else true. A TRASH_STAGE that is not a folder itself,
    a link among them, is never looked into. */
function recoverStage(fs, dir) {
  const stage = join(dir, TRASH_STAGE);
  if (!folderAt(fs, stage)) return true;
  const staged = join(stage, APP_FILE);
  const ok = !there(fs, staged) || setAside(fs, dir, staged);
  try {
    fs.rmdir(stage);
  } catch {
    // Not empty: the copy that could not be set aside is still in it.
  }
  return ok;
}

/** Mends what a stopped run left in `dir`, an Applications folder, and gives "", "put-back", "trashed", "kept", "stranded" or
    "failed". In order:
    1. A copy a stop left in TRASH_STAGE is renamed to the first free oldAside(n), and the folder, then empty, is removed
       (recoverStage).
    2. A NEW_NAME, only ever the swap's own, is removed whole.
    3. An OLD_NAME with nothing at APP_FILE beside it is renamed back to APP_FILE ("put-back"). When that rename fails, the old copy
       stays hidden at OLD_NAME with nothing at APP_FILE ("stranded").
    4. An OLD_NAME beside a copy at APP_FILE goes to the Trash under the app's own name ("trashed"), or, when the Trash fails, is
       renamed to the first free oldAside(n) ("kept"), so that the swap's own name is free again: from OLD_NAME, or, when even
       trashCopy's rename back out of TRASH_STAGE was refused, from there, as in 1.
    5. Each oldAside(n) that `fs.list(dir)` names goes to the Trash under the app's own name; one the Trash refuses stays, hidden,
       for the next run.
    Only a folder at TRASH_STAGE, OLD_NAME or an oldAside(n) is worked on (`fs.folder`): a link at any of them, which could lead out
    of the two Applications folders, is left where it is, never looked into, renamed or Trashed.
    "stranded" comes first, whatever else failed. Else a rename refused in 1 or 4 gives "failed", and what it would have moved stays
    as it was; else the outcome of 3 or 4, else "". `fs` and `trash` are a test's stand-ins: by default the real files and trashCopy,
    which runs Apple's own trash program. It never throws. */
export function mendSwap({ dir, home, fs = NODE_FS, trash = trashCopy } = {}) {
  try {
    let refused = false;
    let stranded = false;
    let outcome = "";
    const app = join(dir, APP_FILE);
    if (!recoverStage(fs, dir)) refused = true;
    const made = join(dir, NEW_NAME);
    if (there(fs, made)) removeNew(fs, made);
    const old = join(dir, OLD_NAME);
    if (folderAt(fs, old)) {
      if (!there(fs, app)) {
        if (renamed(fs, old, app)) stranded = true;
        else outcome = "put-back";
      } else if (intoTrash(trash, old, home)) outcome = "trashed";
      // The Trash failed: the copy is back at OLD_NAME, or, when even trashCopy's rename back was refused, still in TRASH_STAGE.
      else if (folderAt(fs, old) ? setAside(fs, dir, old) : recoverStage(fs, dir)) outcome = "kept";
      else refused = true;
    }
    let names = [];
    try {
      names = fs.list(dir);
    } catch {
      // Nothing set aside is tried this run.
    }
    const listed = new Set(Array.isArray(names) ? names : []);
    for (let n = 2; n <= 99; n++) {
      const aside = join(dir, oldAside(n));
      if (listed.has(oldAside(n)) && folderAt(fs, aside)) intoTrash(trash, aside, home);
    }
    if (stranded) return "stranded";
    return refused ? "failed" : outcome;
  } catch {
    return "failed";
  }
}

/** Puts the copy at `from` in place at APP_FILE in `dir`, and gives { state: "done", old: "none" | "trashed" | "left" },
    { state: "refused", code } (`code` EPERM or EACCES), { state: "failed" } or { state: "stranded" }. In order:
    1. `dir` is made when it is not there (a new Mac's own Applications folder). NEW_NAME is made there and removed again, to learn
       whether this account may change the folder: refused (EPERM, EACCES), "refused" with that code, and nothing is copied; any
       other error, "failed". Then `copy(from, NEW_NAME)` copies the new copy in (true once it is whole). A folder that cannot be
       made, or a copy that fails: NEW_NAME removed, "failed".
    2. `verify(NEW_NAME)` checks it (true when it may be put in place). Anything else: NEW_NAME removed, "failed", so that a short
       copy or a full disk never puts a damaged copy in place.
    3. A copy at APP_FILE is renamed aside to OLD_NAME. Refused (EPERM, EACCES): NEW_NAME removed, "refused" with that code; any
       other error: NEW_NAME removed, "failed".
    4. NEW_NAME is renamed to APP_FILE. An error: the old copy renamed back from OLD_NAME, NEW_NAME removed, and "refused" with the
       code (EPERM, EACCES), else "failed". A put-back that fails too: NEW_NAME removed, "stranded": nothing is at APP_FILE, and
       the old copy is hidden at OLD_NAME until the next run's mendSwap puts it back.
    5. The old copy goes to the Trash under the app's own name ("trashed"), or, when the Trash fails, stays hidden at OLD_NAME, or
       in TRASH_STAGE, for the next run's mendSwap ("left"). Nothing more is renamed.
    A part copy a stopped run left at NEW_NAME is removed before the copy, so that the new copy is never mixed into it. `fs` and
    `trash` are a test's stand-ins, as for mendSwap. It never throws. */
export function swapIn({ from, dir, home, copy, verify, fs = NODE_FS, trash = trashCopy } = {}) {
  let app;
  let made;
  let old;
  try {
    app = join(dir, APP_FILE);
    made = join(dir, NEW_NAME);
    old = join(dir, OLD_NAME);
  } catch {
    return { state: "failed" };
  }
  const failed = () => {
    removeNew(fs, made);
    return { state: "failed" };
  };
  try {
    if (!there(fs, dir)) fs.mkdir(dir, { recursive: true });
  } catch {
    return failed();
  }
  removeNew(fs, made);
  const code = tryFolder(fs, made);
  if (code) return REFUSED.has(code) ? { state: "refused", code } : failed();
  if (!yes(copy, from, made)) return failed();
  if (!yes(verify, made)) return failed();
  const had = there(fs, app);
  if (had) {
    const aside = renamed(fs, app, old);
    if (aside) {
      removeNew(fs, made);
      return REFUSED.has(aside) ? { state: "refused", code: aside } : { state: "failed" };
    }
  }
  const over = renamed(fs, made, app);
  if (over) {
    const back = !had || !renamed(fs, old, app);
    removeNew(fs, made);
    if (!back) return { state: "stranded" };
    return REFUSED.has(over) ? { state: "refused", code: over } : { state: "failed" };
  }
  if (!had) return { state: "done", old: "none" };
  return { state: "done", old: intoTrash(trash, old, home) ? "trashed" : "left" };
}

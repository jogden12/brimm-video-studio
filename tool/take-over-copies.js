// The copies of BRIMM Video Studio that the take-over works on (take-over.js, design 8), and how one goes to the Trash. A copy is a
// bundle whose Info.plist names Studio's bundle identifier, whatever its file is called ("BRIMM Video Studio 2.app" is one; "BRIMM
// Ops.app" is not), and its build is the one its Info.plist gives. The take-over reads them to refuse a step down (a copy newer
// than the one it would put in place), to choose the folder the new copy goes into, and to put the older ones in the Trash, so that
// nobody opens one by chance.
// Copies are looked for in the two Applications folders only, /Applications and the home's own, by listing them (Jason, 2 December:
// "Only Applications"). macOS guards the Desktop and Downloads, and a look there could make it ask the person whether to allow it,
// with nobody there to answer; Spotlight is not asked either. A copy anywhere else, the one the settings name included, is never
// read, moved or named, and neither is a link. Only a folder whose name ends in .app and holds "brimm", in any case, is read, by
// plutil, so that no app but BRIMM's own has its Info.plist opened.
// A copy goes to the Trash by Apple's own program, /usr/bin/trash (macOS 15 and later): it is the system's own way to put an item in
// the Trash, the Trash of the item's own disk as Finder does it, and node has none. It runs as a child of its own, killed once it
// has taken TRASH_CHILD_MS, so that a Trash that hangs never holds up the take-over, whose update marker lapses unless it is
// written again within two minutes. Where that program is not there (macOS 13 and 14), the copy is renamed into the home's Trash
// under the first free name. Nothing is ever deleted outright, and a copy on another disk is never copied and deleted.
// The swap sets the old copy aside under a hidden name (".BRIMM Video Studio.app.old"), and a copy keeps its name in the Trash, so
// it would be hidden there too, where nobody could see it to put it back. Its visible name in Applications is the new copy's by
// then, so a copy whose name is not the one it should have in the Trash is first renamed, within its own folder, into a hidden
// staging folder (TRASH_STAGE) under that name, and is renamed back to where it was if it could not be put in the Trash.
import { lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import { settingsFile } from "./settings.js";

/** Studio's bundle identifier, as studio-app/build-info.js gives it (a test holds the two together). It is not imported from
    there, since build-info.js loads more than the take-over needs. */
export const BUNDLE_ID = "com.thebrimm.video-studio";

/** The app's file in an Applications folder. */
export const APP_FILE = "BRIMM Video Studio.app";

/** Studio's install folder, beside settings.json, where get-studio.sh downloads and unpacks each run's copy. */
export const installRoot = (home) => join(dirname(settingsFile(home)), "install");

/** The take-over's result file, whose lines get-studio.sh prints as they come. */
export const resultFile = (home) => join(installRoot(home), "take-over.txt");

/** The name of a run's folder in the install folder, as get-studio.sh makes it: `<build>-<pid>-<random>`. */
export const RUN_FOLDER = /^[1-9]\d{0,8}-\d{1,9}-\d{1,9}$/;

/** The folder that holds the running copy, given that copy's Studio folder (`<app>/Contents/Resources/Studio`), when it is a run's
    folder in the install folder; else null, as for a copy in Applications. */
export function ownRunFolder(checkout, home) {
  const folder = resolve(checkout, "..", "..", "..", "..");
  return dirname(folder) === resolve(installRoot(home)) && RUN_FOLDER.test(basename(folder)) ? folder : null;
}

/** The two places copies are looked for, each with the words a person reads for it. */
export const placesOf = ({ home, applications = "/Applications" }) => [
  { dir: applications, words: "Applications" },
  { dir: join(home, "Applications"), words: "your own Applications folder" }
];

/** The bundle identifier and build of the copy at `app`, read from its Info.plist by plutil (`run`), or null when plutil fails or
    gives no object. `id` is the plist's as it is; `build` is a whole number only when CFBundleVersion is one written plainly, as
    Studio's builds are, and null otherwise. */
export function infoOf(app, { run }) {
  const read = run("/usr/bin/plutil", ["-convert", "json", "-o", "-", "--", join(app, "Contents", "Info.plist")], { encoding: "utf8", timeout: 10000, killSignal: "SIGKILL" });
  if (read?.status !== 0) return null;
  let plist;
  try {
    plist = JSON.parse(String(read.stdout));
  } catch {
    return null;
  }
  if (plist === null || typeof plist !== "object" || Array.isArray(plist)) return null;
  const version = plist.CFBundleVersion;
  return { id: plist.CFBundleIdentifier, build: typeof version === "string" && /^[1-9]\d{0,8}$/.test(version) ? Number(version) : null };
}

/** The real path of `path`, or null when it does not resolve. */
function realPath(path) {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** Whether `path` is the running copy `me`: the same real path where both resolve, else the same path. */
function isMe(path, me) {
  if (typeof me !== "string" || !me) return false;
  const real = realPath(path);
  const mine = realPath(me);
  return real !== null && mine !== null ? real === mine : resolve(path) === resolve(me);
}

/** Whether `path` is a folder itself, and not a link to one. */
function isFolder(path) {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Studio's copies in the two Applications folders, each { path, build, place }, `place` the folder's words, in the order the
    folders and then their listings give them. A copy is a folder, not a link, whose name ends in .app and holds "brimm" in any
    case, and whose Info.plist (`readInfo`) names BUNDLE_ID. A place that is not there, or that cannot be listed, adds nothing.
    `me`, the running copy, is left out. Nothing else is looked at. */
export function findCopies({ home, applications, me, run, list = readdirSync, readInfo = (app) => infoOf(app, { run }) }) {
  const copies = [];
  for (const { dir, words } of placesOf({ home, applications })) {
    let names;
    try {
      names = list(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (typeof name !== "string" || !name.endsWith(".app") || !/brimm/i.test(name)) continue;
      const path = join(dir, name);
      if (!isFolder(path) || isMe(path, me)) continue;
      const info = readInfo(path);
      if (info?.id === BUNDLE_ID) copies.push({ path, build: info.build ?? null, place: words });
    }
  }
  return copies;
}

/** The build of the newest copy when it is newer than `build`, so that putting `build` in place would be a step down; else 0. A
    copy whose build could not be read counts as 0, older than any. */
export function stepDown(copies, build) {
  const newest = copies.reduce((most, copy) => Math.max(most, copy.build ?? 0), 0);
  return newest > build ? newest : 0;
}

/** Where the new copy goes, { dir, path, words }: the folder of the copy the settings name (`inUse`, whose program the launch
    agents start) when it is one of `copies` at APP_FILE in either Applications folder; else the Applications folder where one of
    `copies` is at APP_FILE, /Applications first; else /Applications when it can be written to (`writable`), and the home's own
    otherwise, as the app moves itself there (Core.swift's moveTarget). */
export function targetOf({ home, applications, copies, writable, inUse = null }) {
  const places = placesOf({ home, applications });
  const at = (place) => join(place.dir, APP_FILE);
  const held = (path) => copies.some((copy) => resolve(copy.path) === resolve(path));
  const named = typeof inUse === "string" && held(inUse) ? places.find((place) => resolve(at(place)) === resolve(inUse)) : undefined;
  const place = named ?? places.find((p) => held(at(p))) ?? (writable(places[0].dir) ? places[0] : places[1]);
  return { dir: place.dir, path: at(place), words: place.words };
}

/** How long Apple's trash program may take with one copy before it is killed. */
export const TRASH_CHILD_MS = 30000;

/** The hidden folder, beside a copy, that holds it under its visible name while it goes to the Trash. */
export const TRASH_STAGE = ".BRIMM Video Studio.trash";

/** The codes of a rename into the Trash that mean the name is taken there: the next name is tried. macOS shields the Trash, so
    nothing looks first. */
const TAKEN = new Set(["EEXIST", "ENOTEMPTY", "ENOTDIR"]);

/** An error's code, or "ETRASH" when it has none. */
const codeOf = (error) => (typeof error?.code === "string" && error.code ? error.code : "ETRASH");

/** Puts the copy at `path` in the Trash under the name `as`, its own unless said, and gives { trashed: true }, or { trashed: false,
    code } with the copy where it was (unless even the rename back from the staging folder is refused: then the copy stays there,
    and so does the folder). It never throws. A copy whose name is not `as` is first renamed into TRASH_STAGE beside it, as `as`
    (a staging folder already there stops it, EEXIST, before anything moves), renamed back if it was not trashed, and the staging
    folder is removed either way, when it is empty. Apple's trash program comes first; where it is not there, a rename into the
    home's Trash. `run` and `fs` are a test's stand-ins: by default they reach the real /usr/bin/trash and the real files. */
export function trashCopy(path, { home, as = basename(path), run = spawnSync, fs = { rename: renameSync, mkdir: mkdirSync, rmdir: rmdirSync, lstat: lstatSync } } = {}) {
  const stage = as === basename(path) ? null : join(dirname(path), TRASH_STAGE);
  let target = path;
  if (stage) {
    try {
      fs.mkdir(stage);
    } catch (e) {
      return { trashed: false, code: codeOf(e) };
    }
    try {
      fs.rename(path, join(stage, as));
      target = join(stage, as);
    } catch (e) {
      removeStage(stage, fs);
      return { trashed: false, code: codeOf(e) };
    }
  }
  const code = throughTrash(target, { home, as, run, fs });
  if (stage) {
    if (code) {
      try {
        fs.rename(target, path);
      } catch {
        // Refused too: the copy stays in the staging folder, which removeStage then leaves, since it is not empty.
      }
    }
    removeStage(stage, fs);
  }
  return code ? { trashed: false, code } : { trashed: true };
}

/** Apple's trash program on `target`: null when the copy has gone, else the code, ETIMEDOUT when the time limit stopped it and
    ETRASH otherwise. Where the program is not there, a rename into the home's Trash instead. */
function throughTrash(target, { home, as, run, fs }) {
  let ran;
  try {
    ran = run("/usr/bin/trash", ["-s", target], { stdio: "ignore", timeout: TRASH_CHILD_MS, killSignal: "SIGKILL", env: { PATH: "/usr/bin:/bin" } });
  } catch (e) {
    ran = { error: e };
  }
  if (gone(target, fs)) return null;
  if (ran?.error?.code === "ENOENT") return intoTrash(target, { home, as, fs });
  return ran?.error?.code === "ETIMEDOUT" || ran?.signal ? "ETIMEDOUT" : "ETRASH";
}

/** Whether nothing is at `path` any more. */
function gone(path, fs) {
  try {
    fs.lstat(path);
    return false;
  } catch (e) {
    return e?.code === "ENOENT";
  }
}

/** Renames `target` into the home's Trash, made if need be, as `as`, or else as the first of `<stem> 2.app` to `<stem> 99.app`
    whose name is not taken: null once it is there, else the code. Any error but a taken name gives its code at once, EXDEV among
    them, since a copy on another disk is never copied and deleted; with every name taken, the last name's code. */
function intoTrash(target, { home, as, fs }) {
  let trash;
  try {
    trash = join(home, ".Trash");
    fs.mkdir(trash, { recursive: true, mode: 0o700 });
  } catch (e) {
    return codeOf(e);
  }
  const stem = as.replace(/\.app$/, "");
  const names = [as];
  for (let n = 2; n <= 99; n++) names.push(`${stem} ${n}.app`);
  let code = "ETRASH";
  for (const name of names) {
    try {
      fs.rename(target, join(trash, name));
      return null;
    } catch (e) {
      code = codeOf(e);
      if (!TAKEN.has(code)) return code;
    }
  }
  return code;
}

/** Removes the staging folder if it is empty. */
function removeStage(stage, fs) {
  try {
    fs.rmdir(stage);
  } catch {
    // Not empty: a copy that could not be renamed back is still in it.
  }
}

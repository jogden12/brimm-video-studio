// Videos dropped into the app, put into this Mac's drop folder (spec 2026-12-16-library-window-design 5.9, plan L2). Only the app runs it:
// it refuses under Claude Code, and is in no gate.js list and in no lock of her chat's.
// It answers where a dropped file really is, links followed, and whether it is moved or copied by default; it holds every line add.js can
// say, each on the approval list (tests/fixtures/library-words.json, `add`), which Jason approves word for word; `look` gives the sheet's
// lines for the files the window was given, with no name of a file or a folder in any of them; and `add` puts each file in the drop folder,
// written whole in a hidden folder of its own there and then given its own name, never through a link and never over a name another file
// takes meanwhile (giveName). A Move on the drop folder's own disk is the original itself, given its name there and its old one taken away;
// any other Move puts the original in the Trash once its copy is whole, never unlinked, and nothing in Dropbox is ever moved, renamed,
// trashed or unlinked.
//   node add.js look    reads one line, {"paths":[…]}, and prints one line, {"add":1,…} (look), or {"add":1,"error":{code,words}}
//   node add.js add     reads one line, {"files":[{index,path,key,bytes,how,anyway}]}, and prints one event a line, `done` last
import { spawn } from "node:child_process";
import {
  closeSync, constants, existsSync, fstatSync, linkSync, lstatSync, mkdirSync, openSync, read, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, rmdirSync, statSync, statfsSync, unlinkSync, write
} from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { promisify } from "node:util";
import { chainUp, claudeAbove, processTable, readProcesses } from "./chain.js";
import { dropKey } from "./drop-key.js";
import { cloneFile, cloneIn, isWhole, readThrough } from "./dropbox.js";
import { episodeIndex, knownMacsOf, sessionHoldOf, spendMark, writeMark } from "./duplicates.js";
import { ZOOM_HELD, holdsZoom } from "./filing.js";
import { linksOf } from "./finish.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { sizeText, unlabelled } from "./kinds.js";
import { isMedia } from "./lib.js";
import { lengthWords, nameOf, rowKey } from "./library.js";
import { realOf } from "./places.js";
import { pinned } from "./reel-kit-state.js";
import { footageSeconds } from "./reel-kit-hf.js";
import { isRunning, takeLock } from "./run.js";
import { cloudFolder, downloadsFolder, dropFolderOf, isLocal, readSettings, runsFolder, settingsFile, workFolder } from "./settings.js";
import { jsonLine, readerOf } from "./setup/protocol.js";
import { trashCopy } from "./take-over-copies.js";
import { findPrograms } from "./unedited.js";

/** Deeply frozen: no caller changes a line. */
const frozen = (value) => {
  for (const v of Object.values(value)) if (v && typeof v === "object") frozen(v);
  return Object.freeze(value);
};

/** Every line add.js can say. Places and Move lines by place id, failures by code; the ones with a count, a part or a name are functions. */
export const ADD_WORDS = frozen({
  places: {
    downloads: "From Downloads",
    desktop: "From the Desktop",
    dropbox: "From Dropbox",
    drive: "From a drive",
    other: "From another folder"
  },
  count: (n) => (n === 1 ? "1 video" : `${n} videos`),
  lengthLater: "length when it's here",
  dropboxNote: "Files in Dropbox are always copied.",
  already: (name) => `Already in your library as ${name}`,
  // The import's own line, said where the import says it (filing.js), so it lives in one place (the plan's ruling F3).
  zoom: ZOOM_HELD,
  onlyVideos: "Only videos can be added.",
  inStudio: "This one is already in Studio's folders.",
  cantRead: "Studio can't read this video.",
  moveNote: {
    downloads: "Move: Studio takes it out of Downloads once its own copy is whole.",
    desktop: "Move: Studio takes it off the Desktop once its own copy is whole.",
    drive: "Move: Studio puts the original in the drive's Trash once its own copy is whole.",
    other: "Move: Studio takes it out of its folder once its own copy is whole."
  },
  copyNote: "Copy: the original stays where it is.",
  adding: (part) => `Adding · ${part}`,
  bringing: (part) => `Bringing it from Dropbox · ${part}`,
  added: "Added",
  addedKept: "Added. The original is still on the drive.",
  stopped: "Stopped.",
  failed: {
    room: "Couldn't add it: there isn't room on this Mac.",
    changed: "Couldn't add it: it changed while it was being added.",
    dropbox: "Couldn't add it: Dropbox didn't bring it to this Mac.",
    drop: "Couldn't add it: your drop folder can't be reached.",
    read: "Couldn't add it: Studio can't read it."
  },
  lookFailed: {
    drop: "Couldn't look at these videos: your drop folder can't be reached.",
    settings: "Couldn't look at these videos. Ask Jason.",
    internal: "Couldn't look at these videos. Ask Jason."
  }
});

/** Whether the real path `real` is the folder `dir` or inside it. */
const under = (real, dir) => real === dir || real.startsWith(`${dir}/`);

/** The top folder of the Dropbox that holds BRIMM Video (settings.root), by its real path: the nearest folder up from it whose parent is
    CloudStorage and whose own name starts "Dropbox", or ~/Dropbox; null when BRIMM Video is in neither. It finds a Dropbox kept on another
    volume, which cloudFolder, looking only in the home, does not. */
export function dropboxTop({ home, settings }) {
  if (typeof settings?.root !== "string" || !settings.root) return null;
  const own = realOf(join(home, "Dropbox"));
  for (let at = realOf(settings.root); ; at = dirname(at)) {
    if (at === own || (basename(dirname(at)) === "CloudStorage" && basename(at).startsWith("Dropbox"))) return at;
    if (dirname(at) === at) return null;
  }
}

/** Whether `e` is an error the system gave, with a code (ENOENT, EPERM, …): one a file or folder can meet. Anything else is a fault of
    Studio's own, which nothing here says (an error's message may hold a path). */
const coded = (e) => e !== null && typeof e === "object" && typeof e.code === "string";

/** The place of the real path `real`, in this order: "dropbox" (Dropbox in the home, or the Dropbox that holds BRIMM Video), "downloads",
    "desktop", "drive" (under /Volumes, or on another device than the home) and "other". A device that cannot be looked at is taken as the
    home's, so a file that cannot be read is still placed by where it is. `ctx.deps.stat` is a test's stand-in. */
function placeOf(real, ctx) {
  const { home } = ctx;
  const stat = ctx.deps?.stat || statSync;
  const devOf = (path) => {
    try {
      return stat(path).dev;
    } catch (e) {
      if (coded(e)) return null;
      throw e;
    }
  };
  const top = dropboxTop(ctx);
  if (cloudFolder(real, home) === "Dropbox" || (top && under(real, top))) return "dropbox";
  if (under(real, realOf(downloadsFolder(home)))) return "downloads";
  if (under(real, realOf(join(home, "Desktop")))) return "desktop";
  if (real.startsWith("/Volumes/")) return "drive";
  const [dev, own] = [devOf(real), devOf(home)];
  return dev !== null && own !== null && dev !== own ? "drive" : "other";
}

/** Where the file at `path` really is: { place, real, link }. `real` is its real path, links followed, and every check is of it; `link`
    is whether the item dropped is itself a link. The place is placeOf's. `ctx.deps.stat` and `ctx.deps.realpath` are a test's stand-ins. */
export function sourcePlace(path, ctx) {
  const real = (ctx.deps?.realpath || realpathSync.native)(path);
  const link = lstatSync(path).isSymbolicLink();
  return { place: placeOf(real, ctx), real, link };
}

/** How a file from `place` is added by default, and whether she may change it: { how: "move"|"copy", fixed }. Move from Downloads and the
    Desktop, Copy from anywhere else. Only Copy, fixed, for a file in Dropbox (nothing is ever removed from Dropbox), for a link dropped (no
    link is ever moved), and for a drive whose Trash can't take the original (it is never unlinked). */
export function how(place, { link = false, canTrash = true } = {}) {
  if (place === "dropbox" || link || (place === "drive" && !canTrash)) return { how: "copy", fixed: true };
  return { how: place === "downloads" || place === "desktop" ? "move" : "copy", fixed: false };
}

// --- look: the sheet's lines (5.9) ---

/** The places, in the order the sheet gives their lines. */
const PLACE_ORDER = ["downloads", "desktop", "dropbox", "drive", "other"];

/** What joins the parts of a line's detail. */
const SEP = " · ";

/** Whether the Trash can take a file from a drive: macOS's own `trash` is there (macOS 15 on). Without it, a drive's line is Copy only. */
const trashThere = () => existsSync("/usr/bin/trash");

/** The error line of `look` with the code `code`: "drop", "settings" or "internal", in lookFailed's words. */
const lookError = (code) => ({ add: 1, error: { code, words: ADD_WORDS.lookFailed[code] } });

/** A line's detail for the files `of` (look's items): the count, the length in all and the size in all, when every length is known; else the
    count and the size, and "length when it's here" only when a file whose length is not known is not here yet (`arriving`, the items not whole
    on this Mac): a whole file ffprobe can't read, or one on a Mac with no ffprobe, will never have its length, and every line must be true
    when she reads it. */
function detailOf(of, arriving) {
  const bytes = of.reduce((sum, item) => sum + item.bytes, 0);
  if (of.every((item) => item.seconds !== null)) return [ADD_WORDS.count(of.length), lengthWords(of.reduce((sum, item) => sum + item.seconds, 0)), sizeText(bytes)].join(SEP);
  const later = of.some((item) => item.seconds === null && arriving.has(item));
  return [ADD_WORDS.count(of.length), sizeText(bytes), ...(later ? [ADD_WORDS.lengthLater] : [])].join(SEP);
}

/** What the sheet says of the episode `match` (duplicates.js matchingEpisode) that already holds a dropped video: { name, show }. The name is
    the library's (library.js nameOf), by the one rule that holds an answered video as a session or is unsure of it (duplicates.js
    sessionHoldOf, as edit.js episodeAt asks it), so that a gated video is named by its label, and a record a newer Studio wrote by its
    folder's day and its Mac alone (duplicates.js knownMacsOf, as edit.js passedOverRows names it); `show` is its row's key (library.js
    rowKey). `root` is BRIMM Video's folder and `machine` this Mac's name, from its settings; `shared.links` holds linksOf's answer for
    every duplicate of one look, each match of which comes from one walk with one set of folders set aside. */
function duplicateOf(match, { root, machine, shared = { links: null } }) {
  const show = rowKey(match.record.id, match.name, match.twins);
  // A record a newer Studio wrote is named as the library names it: by its folder's day and its Mac alone, since its label and its gating are
  // in a layout this Studio cannot read (edit.js passedOverRows).
  if (match.newer) return { name: nameOf({ kind: "unread", folder: match.name, knownMacs: knownMacsOf({ machine, root }, match.read) }), show };
  const linked = () => (shared.links = shared.links || linksOf(root, { skip: match.skip }));
  const hold = sessionHoldOf({ records: match.records, newer: match.newer, folder: match.folder, linked });
  return { name: nameOf({ kind: "video", record: match.record, held: hold.held || hold.unsure }), show };
}

/** The sheet's lines for the files at `paths` (spec 5.9; plan L2 Task 5): { add: 1, videos, items, lines, copy }, or { add: 1, error: { code:
    "drop", words } } when the drop folder cannot be reached. Nothing in it names a file or a folder: a file is said by its index in `paths`, by
    what it is and its size (kinds.js unlabelled), and by its key (dropKey of its device and inode); a duplicate by the library's name and row
    key. No file is opened or changed: each is looked at (realpath, lstat, stat), and ffprobe reads the length of one whole on this Mac.
    - `items[i]`: { key, name, bytes, seconds }, `seconds` null when the file is not whole here, is turned away or ffprobe can't read it; null
      for a path that is no regular file, or one whose device and inode an earlier path had (one file dropped twice, or a file and a link to
      it: Review Focus 5), which is on no line.
    - `lines`: { place, words, detail, note, how, fixed, move, items, duplicate, refused }, in the order of their places (PLACE_ORDER); for
      each place the files to add, one line for those whose default she may change and one for those only copied (a link dropped), then each
      duplicate and each file turned away, a line each, in the order dropped. A file is turned away, before its length is read, when its own
      file's name is no video's or it is a folder (onlyVideos), it is already in the drop folder, BRIMM Video Work or BRIMM Video (inStudio),
      it cannot be looked at (cantRead), or it is a Zoom download (the import's own rule and line). A refused line has no detail, Copy fixed,
      no Move and no duplicate. A duplicate's line says "1 video" and the library's name.
    - `move` is the place's Move line, or "" on a fixed line; `note` is the Dropbox line's "always copied", a duplicate's or a refusal's line,
      else "".
    - `videos` counts the items whose own file's name is a video's (lib.js isMedia); `copy` is the Copy line.
    `ctx` is { home, settings, env, deps }: `deps.stat`, `deps.realpath`, `deps.isWhole`, `deps.canTrash`, `deps.ffprobe` and `deps.run` are
    a test's stand-ins. An error that is no file's or folder's is thrown. */
export function look(paths, ctx) {
  const { home, settings } = ctx;
  const deps = ctx.deps || {};
  const stat = deps.stat || statSync;
  const realpath = deps.realpath || realpathSync.native;
  const whole = deps.isWhole || ((path) => isWhole(path));
  const canTrash = (deps.canTrash || trashThere)();
  let dropReal;
  try {
    const drop = dropFolderOf(settings, home);
    if (!stat(drop).isDirectory()) return lookError("drop");
    dropReal = realpath(drop);
  } catch (e) {
    if (coded(e)) return lookError("drop");
    throw e;
  }
  const studio = [dropReal, realOf(workFolder(home)), realOf(settings.root)];
  let ffprobe = deps.ffprobe;
  const lengthOf = (real) => {
    if (ffprobe === undefined) ffprobe = findPrograms().ffprobe;
    return ffprobe ? footageSeconds(real, { ffprobe, ...(deps.run ? { run: deps.run } : {}) }) : null;
  };

  const seen = new Set();
  const items = [];
  /** The items not whole on this Mac, whose length is read once they are here (detailOf). */
  const arriving = new Set();
  /** Episodes, walked once for every file (duplicates.js episodeIndex), the first time a file is asked of; and finish.js linksOf's answer,
      read once for every duplicate (duplicateOf). */
  let index = null;
  const shared = { links: null };
  let videos = 0;
  /** What each path came to: { i, place, by, refused } or { i, place, by, duplicate }, or { i, place, by } for one to add. */
  const placed = [];
  for (const [i, path] of paths.entries()) {
    let real = null;
    try {
      real = realpath(path);
    } catch (e) {
      if (!coded(e)) throw e;
    }
    const spelled = real || realOf(path);
    const name = basename(spelled);
    let s = null;
    if (real) {
      try {
        s = stat(real);
      } catch (e) {
        if (!coded(e)) throw e;
      }
    }
    if (s) {
      const id = `${s.dev}:${s.ino}`;
      if (seen.has(id)) {
        items.push(null);
        continue;
      }
      seen.add(id);
    }
    let link = false;
    try {
      link = lstatSync(path).isSymbolicLink();
    } catch (e) {
      if (!coded(e)) throw e;
    }
    const item = s && s.isFile() ? { key: dropKey(s), name: unlabelled(name, s.size), bytes: s.size, seconds: null } : null;
    items.push(item);
    if (item && isMedia(name)) videos += 1;
    const place = placeOf(spelled, ctx);
    const refused = !isMedia(name) || (s && !s.isFile()) ? ADD_WORDS.onlyVideos
      : studio.some((dir) => under(spelled, dir)) ? ADD_WORDS.inStudio
      : !item ? ADD_WORDS.cantRead
      : holdsZoom(name) ? ADD_WORDS.zoom
      : "";
    if (refused) {
      placed.push({ i, place, by: { how: "copy", fixed: true }, refused });
      continue;
    }
    const by = how(place, { link, canTrash });
    if (whole(real)) item.seconds = lengthOf(real);
    else arriving.add(item);
    index = index || episodeIndex({ root: settings.root, whole });
    const match = index(item.bytes, item.seconds);
    // { unknown: true } is no match here: the import's own check comes later.
    placed.push(match && !match.unknown ? { i, place, by, duplicate: duplicateOf(match, { root: settings.root, machine: settings.machine, shared }) } : { i, place, by });
  }

  const lineOf = ({ place, by }, fields) => ({ place, words: ADD_WORDS.places[place], detail: "", note: "", how: by.how, fixed: by.fixed, move: by.fixed ? "" : ADD_WORDS.moveNote[place] || "", items: [], duplicate: null, refused: false, ...fields });
  const lines = [];
  for (const place of PLACE_ORDER) {
    const here = placed.filter((one) => one.place === place);
    for (const fixed of [false, true]) {
      const group = here.filter((one) => !one.refused && !one.duplicate && one.by.fixed === fixed);
      if (group.length === 0) continue;
      lines.push(lineOf(group[0], { detail: detailOf(group.map((one) => items[one.i]), arriving), note: fixed && place === "dropbox" ? ADD_WORDS.dropboxNote : "", items: group.map((one) => one.i) }));
    }
    for (const one of here.filter((each) => each.duplicate)) lines.push(lineOf(one, { detail: ADD_WORDS.count(1), note: ADD_WORDS.already(one.duplicate.name), items: [one.i], duplicate: one.duplicate }));
    for (const one of here.filter((each) => each.refused)) lines.push(lineOf(one, { note: one.refused, items: [one.i], refused: true }));
  }
  return { add: 1, videos, items, lines, copy: ADD_WORDS.copyNote };
}

// --- add: each video whole in the drop folder (5.9) ---

/** What is kept free on the drop folder's disk beyond a copy: 1 GiB. */
export const ROOM_SPARE = 1024 ** 3;
/** How often a copy says how far it has got, at most: every 64 MiB, and at its end. */
export const PROGRESS_BYTES = 64 * 1024 ** 2;
/** How much a stream copy reads and writes at a time. */
const CHUNK = 8 * 1024 ** 2;
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const readAt = promisify(read);
const writeAt = promisify(write);

/** A half-made folder's name, `.brimm-adding-<pid>-<n>`: a dotname, so the import, the library and the guide all pass it over (lib.js isMedia). */
const HALF = /^\.brimm-adding-(\d+)-(\d+)$/;
/** A run's work folder in runsFolder, for a drop folder in Dropbox: `add-<pid>`. */
const WORK = /^add-(\d+)$/;
/** The one name a file has in a half-made folder: `video<ext>`. */
const HALF_FILE = /^video(\.[^/]*)?$/;
/** How many names a file may take in the drop folder: its own, then "<stem> 2<ext>" and so on, up to "<stem> 99<ext>". */
const NAMES = 99;
/** The code of the error addFiles throws when another add holds adding.lock. */
const BUSY = "EADDBUSY";
/** The code of an error of add.js's own: a folder or a file it made is no longer the one it made. */
const NOT_OURS = "EUNPINNED";

/** A file's device and inode, "<dev>:<ino>". */
const idOf = (s) => `${s.dev}:${s.ino}`;
/** An error with the code `code`. */
const fault = (code) => Object.assign(new Error(code), { code });

/** How far a copy has got, as a row says it: "1.2 of 4.2 GB", both in the unit of the total, each as kinds.js sizeText writes a size. */
export function partWords(done, total) {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let u = 0;
  for (let n = total; n >= 1024 && u < units.length - 1; n /= 1024) u += 1;
  const number = (bytes) => {
    const n = bytes / 1024 ** u;
    return u === 0 ? `${n}` : `${n < 10 ? n.toFixed(1) : Math.round(n)}`;
  };
  return `${number(done)} of ${number(total)} ${units[u]}`;
}

/** The folder at `dir` as add.js writes in it: { dir, id }, its device and inode, when lstat shows a folder and no link at its path; else
    null (not there, a link, or no folder). */
function folderAt(dir) {
  try {
    const s = lstatSync(dir);
    return s.isDirectory() ? { dir, id: idOf(s) } : null;
  } catch (e) {
    if (coded(e)) return null;
    throw e;
  }
}

/** Run `fn`, letting an error the system gave go: what it was doing is left as it is. */
const quietly = (fn) => {
  try {
    fn();
  } catch (e) {
    if (!coded(e)) throw e;
  }
};

/** Inside a pin: whether the half-made folder `half` ({ name, id }) is still the folder add.js made, no link. Throws NOT_OURS if not. */
function checkHalf(half) {
  const s = lstatSync(half.name);
  if (!s.isDirectory() || idOf(s) !== half.id) throw fault(NOT_OURS);
}

/** Inside a pin: whether the file at `name` is still the file add.js made, `id`, a regular file and no link. Throws NOT_OURS if not. */
function checkMade(name, id) {
  const s = lstatSync(name);
  if (!s.isFile() || idOf(s) !== id) throw fault(NOT_OURS);
}

/** Inside a pin: remove the half-made folder at `path` when lstat shows a folder, not a link, holding only regular files named video<ext>:
    each is unlinked, if it is still the file looked at, and the folder rmdir'd. Anything else is left. */
function removeHalf(path) {
  if (!lstatSync(path).isDirectory()) return;
  const inside = readdirSync(path).map((name) => [`${path}/${name}`, name, lstatSync(`${path}/${name}`)]);
  if (!inside.every(([, name, s]) => HALF_FILE.test(name) && s.isFile())) return;
  for (const [at, , s] of inside) {
    checkMade(at, idOf(s));
    unlinkSync(at);
  }
  rmdirSync(path);
}

/** The sweep, at the start of every add: what a run that is no longer running left half-made. In a drop folder of this Mac's own (never one
    in Dropbox, where none is made: the plan's ruling F9), each `.brimm-adding-<pid>-*` folder whose pid is not running is removed by
    removeHalf; in runsFolder, each `add-<pid>` folder whose pid is not running has its half-made folders removed the same way, and is then
    rmdir'd. Nothing else is touched. */
function sweep(run) {
  const dead = (pid) => pid !== process.pid && !run.alive(pid);
  if (run.drop && run.local) {
    quietly(() =>
      pinned(run.drop.dir, () => {
        for (const name of readdirSync(".")) {
          const m = HALF.exec(name);
          if (m && dead(Number(m[1]))) quietly(() => removeHalf(name));
        }
      }, { root: run.drop.id })
    );
  }
  const runs = folderAt(runsFolder(run.home));
  if (!runs) return;
  quietly(() =>
    pinned(runs.dir, () => {
      for (const name of readdirSync(".")) {
        const m = WORK.exec(name);
        if (!m || !dead(Number(m[1]))) continue;
        quietly(() => {
          if (!lstatSync(name).isDirectory()) return;
          for (const inner of readdirSync(name)) if (HALF.test(inner)) quietly(() => removeHalf(`${name}/${inner}`));
          rmdirSync(name);
        });
      }
    }, { root: runs.id })
  );
}

/** Inside a pin: the first name in the folder the process is in that nothing has: `name` itself, then "<stem> 2<ext>" up to "<stem>
    99<ext>". lstat, so a link, even one to nothing, takes its name. Throws EEXIST when all are taken. Only a look: giveName makes the name. */
function freeName(name) {
  const ext = extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  for (let n = 1; n <= NAMES; n++) {
    const candidate = n === 1 ? name : `${stem} ${n}${ext}`;
    try {
      lstatSync(candidate);
    } catch (e) {
      if (e?.code === "ENOENT") return candidate;
      throw e;
    }
  }
  throw fault("EEXIST");
}

/** What link(2) gives on a disk that makes no hard link: there, a file is renamed in, as before. */
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "EOPNOTSUPP", "EMLINK"]);

/** Inside a pin: give the file at `from` the first free name for `name` in the folder the process is in (freeName), made exclusively. Node
    has no RENAME_EXCL, and a rename would replace a file that took the name between the look and it, as one Finder moves in meanwhile: so
    the file is hard-linked under the name, which link(2) refuses (EEXIST) when the name is taken, and the next free name is tried. Gives
    { free, linked }: `linked` true when `from` still has its own name too, for the caller to take away once it has checked the file; false
    on a disk that makes no hard link, where the file is renamed in, a name taken in that instant being the known risk there. */
function giveName(from, name) {
  for (let n = 1; n <= NAMES; n++) {
    const free = freeName(name);
    try {
      linkSync(from, free);
      return { free, linked: true };
    } catch (e) {
      if (e?.code === "EEXIST") continue;
      if (!NO_HARD_LINKS.has(e?.code)) throw e;
      renameSync(from, free);
      return { free, linked: false };
    }
  }
  throw fault("EEXIST");
}

/** Inside a pin: a new private half-made folder, `.brimm-adding-<pid>-<n>`, made by mkdirSync (which is exclusive: a name taken is passed
    over) and looked at: { name, id }. */
function makeHalf(next) {
  for (;;) {
    const name = `.brimm-adding-${process.pid}-${next()}`;
    try {
      mkdirSync(name, { mode: 0o700 });
    } catch (e) {
      if (e?.code === "EEXIST") continue;
      throw e;
    }
    const s = lstatSync(name);
    if (!s.isDirectory()) throw fault(NOT_OURS);
    return { name, id: idOf(s) };
  }
}

/** A stream copy of the file at `real` into `to`, a name in the half-made folder `half` of the folder `into` pins: the original is opened
    O_RDONLY|O_NOFOLLOW and must be `own` (its fstat's device and inode), and the copy is made O_CREAT|O_EXCL|O_NOFOLLOW inside the pin and
    written through its descriptor after it, to the original's end, so a file that grows is copied whole and its size then tells. `made(s)`
    is given the new file's fstat once it is made, so that what is removed afterwards is only it. `tell(done)` is called as it goes; `stopping()`
    is asked between reads. Gives "copied", "stopped", or the failure's code: "changed" (the original is not the one looked at), `readCode` (it
    could not be read), "room" (the disk filled) or "drop" (the copy could not be written). */
async function streamCopy({ real, own, into, half, to, made, tell, stopping, readCode }) {
  let src = null;
  let dst = null;
  try {
    try {
      src = openSync(real, constants.O_RDONLY | NO_FOLLOW);
    } catch (e) {
      if (!coded(e)) throw e;
      return e.code === "ENOENT" || e.code === "ELOOP" ? "changed" : readCode;
    }
    const s = fstatSync(src);
    if (s.dev !== own.dev || s.ino !== own.ino) return "changed";
    into(() => {
      checkHalf(half);
      dst = openSync(to, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NO_FOLLOW, 0o600);
      made(fstatSync(dst));
    });
    const buffer = Buffer.allocUnsafe(CHUNK);
    let done = 0;
    for (;;) {
      if (stopping()) return "stopped";
      let got;
      try {
        ({ bytesRead: got } = await readAt(src, buffer, 0, CHUNK, null));
      } catch (e) {
        if (coded(e)) return readCode;
        throw e;
      }
      if (got === 0) break;
      for (let at = 0; at < got; ) {
        try {
          at += (await writeAt(dst, buffer, at, got - at, null)).bytesWritten;
        } catch (e) {
          if (coded(e)) return e.code === "ENOSPC" ? "room" : "drop";
          throw e;
        }
      }
      done += got;
      tell(done);
    }
    tell(done, true);
    return "copied";
  } finally {
    if (src !== null) closeSync(src);
    if (dst !== null) closeSync(dst);
  }
}

/** Whether the file at `real` may be renamed or put in the Trash: a regular file, no link, still `own` (its device and inode as first seen),
    and not in Dropbox, from which nothing is ever removed. */
function stillOwn(real, own, ctx) {
  if (placeOf(real, ctx) === "dropbox") return false;
  try {
    const s = lstatSync(real);
    return s.isFile() && idOf(s) === idOf(own);
  } catch (e) {
    if (coded(e)) return false;
    throw e;
  }
}

/** Move with no copy (plan L2 Task 7): the original, on the drop folder's own disk, given the first free name in the drop folder (this Mac's
    own) inside the pin (giveName: hard-linked there, so that no file that takes the name meanwhile is replaced, and its own name in its
    folder then taken away), so it keeps its inode and no half-made file is made. With `anyway`, the mark is written first, keyed by the
    original's own inode, which the move keeps. The original is looked at once more inside the pin, just before it is linked, and again
    before its old name goes: a file put in its place in between is left where it is. Gives "added" or "failed". */
function moveIn({ file, run, real, own, name, into, failed }) {
  const { ctx, deps, emit } = run;
  // The key of `own`, the real stat: step 2 proved look's key is file.key, and the inode check before this proved `own` is that file, so on
  // a Mac (where look's stat is this statSync) it is look's key. Only a stand-in stat that fakes a device could make the two differ.
  const key = dropKey(own);
  const marked = file.anyway;
  if (marked && !writeMark(run.home, key, { now: deps.now ? deps.now() : Date.now() })) return failed("drop");
  let moved = false;
  let changed = false;
  try {
    into(() => {
      if (!stillOwn(real, own, ctx)) {
        changed = true;
        return;
      }
      const { free, linked } = giveName(real, name);
      // The link keeps the inode: what is in the drop folder now is the file that was looked at. One that is not, swapped in just before it
      // was linked, is not added: its new name, made just now and no other file's, is taken away, and it stays where it was.
      if (dropKey(lstatSync(free)) !== key) {
        if (!linked) {
          moved = true;
          throw fault(NOT_OURS);
        }
        unlinkSync(free);
        changed = true;
        return;
      }
      moved = true;
      // The original's own name goes only while it is still the file linked in: one inode under its new name, as a rename leaves it.
      if (linked && stillOwn(real, own, ctx)) unlinkSync(real);
    });
  } catch (e) {
    if (!moved && marked) quietly(() => spendMark(run.home, key));
    if (!coded(e)) throw e;
    if (!moved) return failed(e.code === "ENOENT" ? "changed" : "drop");
    // In, and no longer the file it was: it is not said to be added under a key that is not its own.
    return failed("changed");
  }
  if (changed) {
    if (marked) quietly(() => spendMark(run.home, key));
    return failed("changed");
  }
  emit({ event: "progress", index: file.index, done: file.bytes, total: file.bytes, words: ADD_WORDS.adding(partWords(file.bytes, file.bytes)) });
  emit({ event: "added", index: file.index, key, words: ADD_WORDS.added });
  return "added";
}

/** Whether nothing is at `real` now (lstat, no link followed): a file gone since it was copied, deleted or its drive ejected. Any other
    answer the system gives is taken as something still there. */
function goneFrom(real) {
  try {
    lstatSync(real);
    return false;
  } catch (e) {
    if (!coded(e)) throw e;
    return e.code === "ENOENT" || e.code === "ENOTDIR";
  }
}

/** The added row's words for a Move whose original stays: a drive's row says so; any other place's reads "Added". */
const keptWords = (line) => (line.place === "drive" ? ADD_WORDS.addedKept : ADD_WORDS.added);

/** Move, once the copy is whole and in the drop folder (plan L2 Task 7): the original, looked at again (stillOwn), is put in the Trash
    (take-over-copies.js trashCopy, or `deps.trash`), never unlinked. Gives the added row's words: "Added" when it went, when it is gone
    already (deleted, or its drive ejected, during the copy), or when it is not a drive's (a file of this Mac's own disk always reaches the
    home's Trash); "Added. The original is still on the drive." when a drive's original stays, because its Trash refused it or the file
    there now is not the one copied. The original is checked by device and inode just before the Trash, which then takes it by path; a
    swap in that instant sends the swapped file to the Trash (a known risk, as there is no RENAME_EXCL: only ever the Trash, never an
    unlink, and never a file in Dropbox, which stillOwn turns away). */
function trashOriginal({ run, line, real, own }) {
  const { ctx, deps } = run;
  const kept = keptWords(line);
  if (!stillOwn(real, own, ctx)) return goneFrom(real) ? ADD_WORDS.added : kept;
  let gone;
  try {
    gone = (deps.trash || ((path) => trashCopy(path, { home: run.home })))(real);
  } catch (e) {
    // trashCopy never throws; anything else that does has left the original, which is kept.
    gone = { trashed: false };
  }
  return gone?.trashed === true ? ADD_WORDS.added : kept;
}

/** Add one file of the request, `file` ({ index, path, key, bytes, how, anyway }), by the steps of plan L2 Task 6, telling the window as it
    goes. Gives "added", "failed" or "stopped". A Move (Task 7) on the drop folder's own disk, into a drop folder of this Mac's own, is the
    original itself given its new name (moveIn); any other Move is the Copy, and then the original goes to the Trash (trashOriginal). */
async function addOne(file, run) {
  const { ctx, deps, emit } = run;
  const { index } = file;
  const failed = (code, words = ADD_WORDS.failed[code]) => {
    emit({ event: "failed", index, code, words });
    return "failed";
  };
  const stopped = () => {
    emit({ event: "stopped", index, words: ADD_WORDS.stopped });
    return "stopped";
  };

  // 1. Look again, as the sheet looked: what look would turn away, a duplicate not added anyway, and a Move its line could not offer.
  let seen;
  let real;
  let own;
  try {
    seen = look([file.path], ctx);
    if (!seen.error) {
      real = (deps.realpath || realpathSync.native)(file.path);
      own = statSync(real);
    }
  } catch (e) {
    // Gone since the look, or anything else: nothing is said of it but that it changed, or can't be read.
    return failed(e?.code === "ENOENT" ? "changed" : "read");
  }
  if (seen.error) return failed("drop");
  const [line] = seen.lines;
  const [item] = seen.items;
  if (!line || line.refused || (line.duplicate && !file.anyway) || (file.how === "move" && line.fixed)) return failed("refused", line ? line.note : "");
  // 2. The file the look saw, at the size it saw: a file still growing is not taken.
  if (!item || item.key !== file.key || item.bytes !== file.bytes) return failed("changed");
  if (!run.drop) return failed("drop");
  const base = run.local ? run.drop : run.workFolder();
  if (!base) return failed("drop");

  const fromDropbox = line.place === "dropbox";
  // Nothing in Dropbox is ever moved: its line is Copy only, so a Move of it is refused above; this asks again of the file itself.
  const moving = file.how === "move";
  if (moving && (fromDropbox || placeOf(real, ctx) === "dropbox")) return failed("refused", ADD_WORDS.dropboxNote);
  const readCode = fromDropbox ? "dropbox" : "read";
  const stat = deps.stat || statSync;
  const whole = deps.isWhole || ((path) => isWhole(path));
  const sameDisk = () => stat(real).dev === stat(base.dir).dev;
  const roomy = () => {
    const s = (deps.statfs || statfsSync)(run.drop.dir);
    return s.bavail * s.bsize >= file.bytes + ROOM_SPARE;
  };
  const every = deps.progressBytes || PROGRESS_BYTES;
  let saidAt = -1;
  let saidWords = "";
  let saidSay = null;
  /** Say how far `say`'s step has got, at most every `every` bytes: a new step's words (a copy after Dropbox brought the file down), or
      progress that went back (a copy that starts after a read), are said at once. */
  const tell = (done, say, force = false) => {
    const at = Math.max(0, Math.min(done, file.bytes));
    const words = say(partWords(at, file.bytes));
    if (at === saidAt && words === saidWords) return;
    const fresh = say !== saidSay || at < saidAt;
    if (!force && !fresh && saidAt >= 0 && at < file.bytes && at - saidAt < every) return;
    [saidAt, saidWords, saidSay] = [at, words, say];
    emit({ event: "progress", index, done: at, total: file.bytes, words });
  };

  // 3. Room, before a reader starts or a byte is written: a clone of a whole file on the drop folder's own disk needs none.
  // The original gone as its disk is looked at has changed; any other error the system gives is the drop folder's.
  let here;
  let room;
  try {
    here = whole(real);
    room = (here && sameDisk()) || roomy();
  } catch (e) {
    if (!coded(e)) throw e;
    return failed(existsSync(real) ? "drop" : "changed");
  }
  if (!room) return failed("room");
  tell(0, here || !fromDropbox ? ADD_WORDS.adding : ADD_WORDS.bringing);

  // 4. A file not whole here is read through first: Dropbox brings it down, with its own words; any other is being added.
  if (!here) {
    const say = fromDropbox ? ADD_WORDS.bringing : ADD_WORDS.adding;
    let reader = null;
    const tapped = (program, args, options) => {
      const child = (reader = (deps.spawn || spawn)(program, args, options));
      let held = "";
      child.stdout?.on("data", (chunk) => {
        const lines = (held + chunk).split("\n");
        held = lines.pop();
        for (const one of lines) if (/^\s*\d+\s*$/.test(one)) tell(Number(one), say);
      });
      return child;
    };
    // A stop ends the reader: nothing is made yet, so nothing is left behind.
    const off = run.onStop(() => {
      try {
        reader?.kill("SIGTERM");
      } catch (e) {
        // A reader that cannot be signalled has ended already.
      }
    });
    try {
      await (deps.readAll || readThrough)(real, { spawn: tapped });
    } catch (e) {
      return run.stopping() ? stopped() : failed(readCode);
    } finally {
      off();
    }
    if (run.stopping()) return stopped();
    if (!whole(real)) return failed(readCode);
  }
  // The original is still the file looked at, just before anything is made from it.
  try {
    if (idOf(statSync(real)) !== idOf(own)) return failed("changed");
  } catch (e) {
    if (!coded(e)) throw e;
    return failed("changed");
  }

  const into = (fn) => pinned(base.dir, fn, { root: base.id });
  const name = basename(real);
  // Move, the original on the drop folder's own disk, the drop folder this Mac's own: the original itself goes in, with no copy (moveIn).
  if (moving && run.local) {
    let near;
    try {
      near = sameDisk();
    } catch (e) {
      if (!coded(e)) throw e;
      return failed(existsSync(real) ? "drop" : "changed");
    }
    if (near) return moveIn({ file, run, real, own, name, into, failed });
  }

  // 5-9. Made whole in a private half-made folder, checked, then renamed in (or, for a drop folder in Dropbox, cloned in); for a Move, the
  // original then goes to the Trash.
  const to = () => `${half.name}/video${extname(name)}`;
  let half = null;
  let made = null;
  /** What was made and not given over is removed: the file only when it is still the one made, and the folder only when it is empty. */
  const cleanUp = () => {
    if (!half) return;
    quietly(() =>
      into(() => {
        checkHalf(half);
        if (made) {
          quietly(() => {
            checkMade(to(), idOf(made));
            unlinkSync(to());
          });
        }
        rmdirSync(half.name);
      })
    );
    [half, made] = [null, null];
  };
  try {
    into(() => {
      half = makeHalf(run.next);
    });

    // 6. A clone on the same disk, into a name that is not there; else, or when the clone fails, a stream copy, once there is room (F8).
    let copied = false;
    if (sameDisk()) {
      try {
        into(() => {
          checkHalf(half);
          try {
            (deps.clone || cloneFile)(real, to());
          } finally {
            quietly(() => {
              const s = lstatSync(to());
              if (s.isFile()) made = { dev: s.dev, ino: s.ino };
            });
          }
        });
        copied = made !== null;
      } catch (e) {
        if (e?.code === NOT_OURS || e?.code === "ENOENT") throw e;
      }
      if (!copied) {
        cleanUp();
        into(() => {
          half = makeHalf(run.next);
        });
        if (!roomy()) {
          cleanUp();
          return failed("room");
        }
      } else tell(file.bytes, ADD_WORDS.adding, true);
    }
    if (!copied) {
      const ended = await streamCopy({
        real, own, into, half, to: to(), readCode, stopping: run.stopping,
        made: (s) => (made = { dev: s.dev, ino: s.ino }),
        tell: (done, force) => tell(done, ADD_WORDS.adding, force)
      });
      if (ended === "stopped") {
        cleanUp();
        return stopped();
      }
      if (ended !== "copied") {
        cleanUp();
        return failed(ended);
      }
    }

    // 7. The made file, opened with no link followed: still the one made, and of the size the look saw.
    let size = -1;
    into(() => {
      checkHalf(half);
      const fd = openSync(to(), constants.O_RDONLY | NO_FOLLOW);
      try {
        const s = fstatSync(fd);
        if (idOf(s) !== idOf(made)) throw fault(NOT_OURS);
        size = s.size;
      } finally {
        closeSync(fd);
      }
    });
    if (size !== file.bytes) {
      cleanUp();
      return failed("changed");
    }
    // A stop that came as it was made, a clone (which cannot be stopped part way) or the last of a copy: it is removed the same way. The
    // clone (`cp -c`, spawnSync) and every step since are synchronous, so a signal or stdin line that came meanwhile is only heard once
    // add.js yields: one turn of the event loop here hears it, as addFiles does between files.
    await new Promise((resolve) => setImmediate(resolve));
    if (run.stopping()) {
      cleanUp();
      return stopped();
    }

    const now = deps.now ? deps.now() : Date.now();
    let key;
    if (run.local) {
      // 8. Added anyway: the mark, on the made file's own inode, which the rename keeps, before the import can see it.
      // A mark that can't be written fails the file now, while nothing has entered the drop folder: added without it, the import would
      // hold it as a copy, and "Add it anyway" would have done nothing.
      if (file.anyway && !writeMark(run.home, dropKey(made), { now })) {
        cleanUp();
        return failed("drop");
      }
      // 9. Given the first free name (giveName: a name taken meanwhile is never replaced), and the half-made folder emptied and removed.
      into(() => {
        checkHalf(half);
        checkMade(to(), idOf(made));
        const { free, linked } = giveName(to(), name);
        const given = idOf(made);
        made = null;
        const s = lstatSync(free);
        if (idOf(s) !== given) throw fault(NOT_OURS);
        key = dropKey(s);
        // Its name in the private half-made folder, which only this run writes in, goes; one left by a failure is the sweep's.
        if (linked) quietly(() => unlinkSync(to()));
        quietly(() => rmdirSync(half.name));
      });
      half = null;
    } else {
      // A drop folder in Dropbox: the whole work copy is cloned in under the first free name (dropbox.js cloneIn), the mark keyed by the
      // clone's own inode, and the work copy then removed.
      const drop = folderAt(run.drop.dir);
      if (!drop || drop.id !== run.drop.id) {
        cleanUp();
        return failed("drop");
      }
      let free = null;
      pinned(drop.dir, () => {
        free = freeName(name);
      }, { root: drop.id });
      into(() => {
        checkHalf(half);
        checkMade(to(), idOf(made));
      });
      // The mark is keyed by the clone's inode, which only the clone gives, and nothing is ever removed from Dropbox: so that the marks
      // file is known to take a mark before anything is cloned in, the work copy's own key is marked first, and spent once the clone's is.
      const workKey = dropKey(made);
      if (file.anyway && !writeMark(run.home, workKey, { now })) {
        cleanUp();
        return failed("drop");
      }
      const at = join(drop.dir, free);
      try {
        (deps.cloneIn || cloneIn)(join(base.dir, to()), at);
      } catch (e) {
        // cloneIn says why in its own words, with no code, and leaves nothing under the name: the drop folder's failure.
        if (file.anyway) spendMark(run.home, workKey);
        cleanUp();
        return failed("drop");
      }
      key = dropKey(lstatSync(at));
      const marked = !file.anyway || writeMark(run.home, key, { now });
      if (file.anyway) spendMark(run.home, workKey);
      cleanUp();
      // The clone is in, and stays (nothing is removed from Dropbox), but unmarked the import holds it as a copy: not added as asked.
      if (!marked) return failed("drop");
    }
    // Move: only now, the copy whole and in, the original goes to the Trash (trashOriginal). After a stop it is kept, and a drive's row
    // says so (plan L2 Task 8). Today nothing yields between the stop check after step 7 and here, so a stop is heard either there (the
    // made file is removed) or after the Trash (the Move is whole); the `run.stopping()` branch is a guard, reachable only if an await is
    // ever added before the Trash.
    const words = !moving ? ADD_WORDS.added : run.stopping() ? keptWords(line) : trashOriginal({ run, line, real, own });
    emit({ event: "added", index, key, words });
    return "added";
  } catch (e) {
    cleanUp();
    // A fault of Studio's own is no drop folder's: it ends the run (addMain ends 1), so it is not hidden behind a line that isn't true.
    if (!coded(e)) throw e;
    // Every other error the system gave is the drop folder's, freeName's EEXIST among them (all 99 names taken), which has no line of its own.
    return failed(e.code === "ENOSPC" ? "room" : "drop");
  }
}

/** Add the files of `request` ({ files: [{ index, path, key, bytes, how, anyway }] }, each `key` and `bytes` look's) to this Mac's drop
    folder, one after another, telling `emit` of each in add's events (plan L2 Task 6), with `done` last. It first takes adding.lock, in Studio's
    support folder, so that one add runs at a time (throwing BUSY when another holds it), and sweeps what a dead run left (sweep). Between
    files, and as it copies, it asks `stopping()`; once it is true, no other file is begun. `onStop(fn)` calls `fn` once a stop comes (at
    once if it has come) and gives back what takes `fn` off: a reader bringing a Dropbox file down is stopped by it. `ctx` is { home,
    settings, env, deps }: look's, and `deps.isRunning`, `deps.statfs`, `deps.clone`, `deps.cloneIn`, `deps.readAll`, `deps.spawn`, `deps.progressBytes` and `deps.now` are a
    test's stand-ins. */
export async function addFiles(request, ctx, { emit, stopping = () => false, onStop = () => () => {} } = {}) {
  const { home, settings } = ctx;
  const deps = ctx.deps || {};
  const alive = deps.isRunning || isRunning;
  const lock = join(dirname(settingsFile(home)), "adding.lock");
  mkdirSync(dirname(lock), { recursive: true });
  if (takeLock(lock, alive)) {
    // BUSY only when another add, still running, holds the lock; a lock that can't be written at all is no other add's, and ends 1.
    let pid = 0;
    try {
      pid = Number(readFileSync(lock, "utf8")) || 0;
    } catch (e) {
      if (!coded(e)) throw e;
    }
    throw pid && alive(pid) ? fault(BUSY) : new Error("adding.lock could not be taken");
  }
  let n = 0;
  // `local`: the drop folder is this Mac's own (isLocal) and not in Dropbox, which is told once the folder is found, below.
  const run = { ctx, deps, emit, stopping, onStop, home, alive, local: isLocal(settings), drop: null, work: null, next: () => (n += 1) };
  run.workFolder = () => {
    if (run.work) return run.work;
    const dir = join(runsFolder(home), `add-${process.pid}`);
    quietly(() => mkdirSync(dir, { recursive: true, mode: 0o700 }));
    return (run.work = folderAt(dir));
  };
  try {
    quietly(() => {
      run.drop = folderAt(dropFolderOf(settings, home));
    });
    // A drop folder of this Mac's own is still in Dropbox when its dropPath is there (settings.js allows one, with a note): it is written as
    // one in Dropbox is, by where it really is and not by the setting alone, so that no half-made file is made in it, nothing in it is ever
    // renamed over, unlinked or swept, and a Move goes in through cloneIn (spec 5.9).
    run.local = run.local && run.drop !== null && placeOf(realOf(run.drop.dir), ctx) !== "dropbox";
    sweep(run);
    const counts = { added: 0, failed: 0 };
    let stopped = false;
    for (const file of request.files) {
      // What came in while the last file was added (a cancel line, the end of stdin, a signal) is heard before the next is begun.
      await new Promise((resolve) => setImmediate(resolve));
      if (stopping()) {
        stopped = true;
        break;
      }
      const outcome = await addOne(file, run);
      if (outcome === "stopped") {
        stopped = true;
        break;
      }
      counts[outcome] += 1;
    }
    if (run.work) quietly(() => rmdirSync(run.work.dir));
    // A stop that came during the last file, after it was given over, is a stop too: its run did not end as asked.
    emit({ event: "done", added: counts.added, failed: counts.failed, stopped: stopped || stopping() });
  } finally {
    quietly(() => {
      if (readFileSync(lock, "utf8") === String(process.pid)) rmSync(lock, { force: true });
    });
  }
}

/** The files of an add request, each { index, path, key, bytes, how, anyway } and nothing else: null for a line that is no such request. */
function filesOf(request) {
  if (!request || !Array.isArray(request.files)) return null;
  const shaped = (f) =>
    f !== null && typeof f === "object" && Number.isInteger(f.index) && f.index >= 0 && typeof f.path === "string" && f.path !== "" &&
    typeof f.key === "string" && Number.isInteger(f.bytes) && f.bytes >= 0 && (f.how === "move" || f.how === "copy") && typeof f.anyway === "boolean";
  return request.files.every(shaped) ? request.files.map(({ index, path, key, bytes, how, anyway }) => ({ index, path, key, bytes, how, anyway })) : null;
}

/** `node add.js add` once it may run: reads the request from `stdin` and adds its files (addFiles), each event a line through `say`. A line
    that is no request adds nothing; settings that cannot be read fail each file with "drop". After the request, stdin is read on: a line
    {"cancel":true}, or its end, is a stop (`stop`, stopperOf), as SIGTERM and SIGINT are; a stop before any request ends at once with
    `done` `stopped: true`. Resolves to the exit code: 0, or 3 when another add holds adding.lock (nothing is said). */
async function addCommand(home, { env, stdin, say, deps, stop }) {
  const reader = readerOf(stdin);
  const cancels = (line) => line === null || line.cancel === true;
  let off = () => {};
  const first = await Promise.race([reader.next(), new Promise((resolve) => (off = stop.on(() => resolve(null))))]);
  off();
  const done = { event: "done", added: 0, failed: 0, stopped: false };
  if (stop.stopping || cancels(first)) {
    stop.set();
    say({ ...done, stopped: true });
    return 0;
  }
  // The rest of stdin, heard as the files are added: the app sends {"cancel":true}, or closes stdin when it quits or crashes.
  (async () => {
    for (;;) {
      const line = await reader.next();
      if (cancels(line)) return stop.set();
    }
  })();
  const files = filesOf(first);
  if (!files) {
    say(done);
    return 0;
  }
  const { settings } = readSettings(home);
  if (!settings) {
    for (const { index } of files) say({ event: "failed", index, code: "drop", words: ADD_WORDS.failed.drop });
    say({ ...done, failed: files.length });
    return 0;
  }
  try {
    await addFiles({ files }, { home, settings, env, deps }, { emit: say, stopping: () => stop.stopping, onStop: stop.on });
    return 0;
  } catch (e) {
    if (e?.code === BUSY) return 3;
    throw e;
  }
}

// --- addMain: the command the app runs ---

/** A stop, which a cancel line, the end of stdin, SIGTERM and SIGINT all make: { stopping, set(), on(fn) }. `set()` makes `stopping` true
    and calls, once, each `fn` given to `on`; `on(fn)` calls `fn` at once when the stop has come, and gives back what takes `fn` off. */
function stopperOf() {
  const waiting = new Set();
  const stop = {
    stopping: false,
    set() {
      if (stop.stopping) return;
      stop.stopping = true;
      for (const fn of [...waiting]) fn();
      waiting.clear();
    },
    on(fn) {
      if (stop.stopping) {
        fn();
        return () => {};
      }
      waiting.add(fn);
      return () => waiting.delete(fn);
    }
  };
  return stop;
}

/** Whether add.js runs under Claude Code: `env`'s CLAUDECODE is "1", or a `claude` is above this process in its chain (chain.js), since a
    command can take CLAUDECODE out of its own environment, as loosened.js lockLoosened asks. `deps.ps` and `deps.pid` are a test's stand-ins
    for the process table and this process. */
function underClaude(env, deps) {
  if (env.CLAUDECODE === "1") return true;
  const table = (deps.ps || readProcesses)();
  return table !== null && claudeAbove(chainUp(processTable(table), deps.pid !== undefined ? deps.pid : process.pid)) !== null;
}

/** What `node add.js` does: resolves to its exit code. Only the app runs it.
    - Under Claude Code (underClaude) it prints nothing and ends 2.
    - `add`: reads one line from `stdin`, {"files":[…]}, and adds them (addFiles), printing each event as one line to `stdout`, `done` last,
      and ends 0; it ends 3, printing nothing, when another add is at work, and 1, with no done, on anything it did not expect. A line
      {"cancel":true}, the end of stdin, and SIGTERM or SIGINT on `deps.signals` (this process when not given) stop it (addCommand): the file
      under way is removed, no other is begun, and it ends 0 with `done` `stopped: true`. Its handlers are set before anything is awaited,
      and taken off when it ends. An error on `stdout` (an EPIPE once the app has gone) is let go, so that it still cleans up.
    - `look`: reads one line from `stdin`, {"paths":[…]}, and prints one line to `stdout`, look's, and ends 0. An error prints
      { add: 1, error: { code, words } } and ends 0: "drop" when the drop folder cannot be reached, "settings" when this Mac's settings cannot
      be read, and "internal" for a line that is no request or anything else that goes wrong, of which nothing is said, on stdout or stderr.
    - A BRIMM_VIDEO_HOME that is not a whole path (home.js homeRefusal), and a command that is not one of add.js's, print the error line
      ("settings", "internal"; nothing for add) and end 2.
    `home` is Studio's home (home.js studioHome of `env` when not given); `deps` are a test's stand-ins, as look takes them. */
export async function addMain(argv, { home, env = process.env, stdin = process.stdin, stdout = process.stdout, deps = {} } = {}) {
  const command = argv.length === 1 && (argv[0] === "look" || argv[0] === "add") ? argv[0] : null;
  if (command !== "add") return commandMain(argv, command, { home, env, stdin, stdout, deps });
  // Set before the first await (the plan's ruling F2): a SIGTERM that comes later is a stop, not the end of the process.
  const stop = stopperOf();
  const signals = deps.signals || process;
  const onSignal = () => stop.set();
  signals.on("SIGTERM", onSignal);
  signals.on("SIGINT", onSignal);
  // Left on once it ends: a pipe's EPIPE comes after the write that met it, which may be the last.
  if (typeof stdout.on === "function") stdout.on("error", () => {});
  try {
    return await commandMain(argv, command, { home, env, stdin, stdout, deps, stop });
  } finally {
    signals.off("SIGTERM", onSignal);
    signals.off("SIGINT", onSignal);
  }
}

/** What addMain does once add's stop is set up: `command` is "look", "add" or null, and `stop` (stopperOf) is add's. */
async function commandMain(argv, command, { home, env, stdin, stdout, deps, stop }) {
  const say = (value) => {
    try {
      stdout.write(`${jsonLine(value)}\n`);
    } catch (e) {
      // Nothing more can be said: the app has gone.
    }
  };
  try {
    if (underClaude(env, deps)) return 2;
  } catch (e) {
    return 2;
  }
  try {
    if (home === undefined && homeRefusal(env)) {
      if (command !== "add") say(lookError("settings"));
      return 2;
    }
    const at = home !== undefined ? home : studioHome(env);
    if (!command) {
      say(lookError("internal"));
      return 2;
    }
    if (command === "add") return await addCommand(at, { env, stdin, say, deps, stop });
    const request = await readerOf(stdin).next();
    const paths = request && Array.isArray(request.paths) && request.paths.every((p) => typeof p === "string") ? request.paths : null;
    if (!paths) {
      say(lookError("internal"));
      return 0;
    }
    const { settings } = readSettings(at);
    if (!settings) {
      say(lookError("settings"));
      return 0;
    }
    say(look(paths, { home: at, settings, env, deps }));
    return 0;
  } catch (e) {
    // Of add, nothing is said: an end with no done tells the window its rows did not finish.
    if (command === "add") return 1;
    say(lookError("internal"));
    return 0;
  }
}

if (isMain(import.meta.url)) {
  addMain(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
    process.stdin.destroy();
  });
}

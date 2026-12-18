// Videos dropped into the app, put into this Mac's drop folder (spec 2026-12-16-library-window-design 5.9, plan L2). Only the app runs it:
// it refuses under Claude Code, and is in no gate.js list and in no lock of her chat's.
// It answers where a dropped file really is, links followed, and whether it is moved or copied by default; it holds every line add.js can
// say, each on the approval list (tests/fixtures/library-words.json, `add`), which Jason approves word for word; and `look` gives the sheet's
// lines for the files the window was given, with no name of a file or a folder in any of them.
//   node add.js look    reads one line, {"paths":[…]}, and prints one line, {"add":1,…} (look), or {"add":1,"error":{code,words}}
import { existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { chainUp, claudeAbove, processTable, readProcesses } from "./chain.js";
import { dropKey } from "./drop-key.js";
import { isWhole } from "./dropbox.js";
import { matchingEpisode, sessionHoldOf } from "./duplicates.js";
import { ZOOM_HELD, holdsZoom } from "./filing.js";
import { linksOf } from "./finish.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { sizeText, unlabelled } from "./kinds.js";
import { isMedia } from "./lib.js";
import { lengthWords, nameOf, rowKey } from "./library.js";
import { realOf } from "./places.js";
import { footageSeconds } from "./reel-kit-hf.js";
import { cloudFolder, downloadsFolder, dropFolderOf, readSettings, workFolder } from "./settings.js";
import { readerOf } from "./setup/protocol.js";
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
    count, the size and "length when it's here". */
function detailOf(of) {
  const bytes = of.reduce((sum, item) => sum + item.bytes, 0);
  if (of.every((item) => item.seconds !== null)) return [ADD_WORDS.count(of.length), lengthWords(of.reduce((sum, item) => sum + item.seconds, 0)), sizeText(bytes)].join(SEP);
  return [ADD_WORDS.count(of.length), sizeText(bytes), ADD_WORDS.lengthLater].join(SEP);
}

/** What the sheet says of the episode `match` (duplicates.js matchingEpisode) that already holds a dropped video: { name, show }. The name is
    the library's (library.js nameOf), by the one rule that holds an answered video as a session or is unsure of it (duplicates.js
    sessionHoldOf, as edit.js episodeAt asks it), so that a gated video is named by its label; `show` is its row's key (library.js rowKey). */
function duplicateOf(match, root) {
  let links = null;
  const linked = () => (links = links || linksOf(root, { skip: match.skip }));
  const hold = sessionHoldOf({ records: match.records, newer: match.newer, folder: match.folder, linked });
  return { name: nameOf({ kind: "video", record: match.record, held: hold.held || hold.unsure }), show: rowKey(match.record.id, match.name, match.twins) };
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
    item.seconds = whole(real) ? lengthOf(real) : null;
    const match = matchingEpisode({ root: settings.root, bytes: item.bytes, seconds: item.seconds, whole });
    // { unknown: true } is no match here: the import's own check comes later.
    placed.push(match && !match.unknown ? { i, place, by, duplicate: duplicateOf(match, settings.root) } : { i, place, by });
  }

  const lineOf = ({ place, by }, fields) => ({ place, words: ADD_WORDS.places[place], detail: "", note: "", how: by.how, fixed: by.fixed, move: by.fixed ? "" : ADD_WORDS.moveNote[place] || "", items: [], duplicate: null, refused: false, ...fields });
  const lines = [];
  for (const place of PLACE_ORDER) {
    const here = placed.filter((one) => one.place === place);
    for (const fixed of [false, true]) {
      const group = here.filter((one) => !one.refused && !one.duplicate && one.by.fixed === fixed);
      if (group.length === 0) continue;
      lines.push(lineOf(group[0], { detail: detailOf(group.map((one) => items[one.i])), note: fixed && place === "dropbox" ? ADD_WORDS.dropboxNote : "", items: group.map((one) => one.i) }));
    }
    for (const one of here.filter((each) => each.duplicate)) lines.push(lineOf(one, { detail: ADD_WORDS.count(1), note: ADD_WORDS.already(one.duplicate.name), items: [one.i], duplicate: one.duplicate }));
    for (const one of here.filter((each) => each.refused)) lines.push(lineOf(one, { note: one.refused, items: [one.i], refused: true }));
  }
  return { add: 1, videos, items, lines, copy: ADD_WORDS.copyNote };
}

// --- addMain: the command the app runs ---

/** The characters JSON.stringify writes as they are and that some readers take as a line's end (setup/protocol.js emitter). */
const SEPARATORS = /[\u0085\u2028\u2029]/g;

/** `value` as one line of JSON, U+0085, U+2028 and U+2029 written as JSON's escapes of them, as setup/protocol.js emitter writes an event,
    so that the app, reading a line at a time, reads one line. (Task 6 exports emitter's own as protocol.js jsonLine; this gives way to it.) */
const oneLine = (value) => JSON.stringify(value).replace(SEPARATORS, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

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
    - `look`: reads one line from `stdin`, {"paths":[…]}, and prints one line to `stdout`, look's, and ends 0. An error prints
      { add: 1, error: { code, words } } and ends 0: "drop" when the drop folder cannot be reached, "settings" when this Mac's settings cannot
      be read, and "internal" for a line that is no request or anything else that goes wrong, of which nothing is said, on stdout or stderr.
    - A BRIMM_VIDEO_HOME that is not a whole path (home.js homeRefusal), and a command that is not one of add.js's, print the error line
      ("settings", "internal") and end 2.
    `home` is Studio's home (home.js studioHome of `env` when not given); `deps` are a test's stand-ins, as look takes them. */
export async function addMain(argv, { home, env = process.env, stdin = process.stdin, stdout = process.stdout, deps = {} } = {}) {
  const say = (value) => {
    try {
      stdout.write(`${oneLine(value)}\n`);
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
      say(lookError("settings"));
      return 2;
    }
    const at = home !== undefined ? home : studioHome(env);
    if (argv.length !== 1 || argv[0] !== "look") {
      say(lookError("internal"));
      return 2;
    }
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

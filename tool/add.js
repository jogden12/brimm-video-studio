// Videos dropped into the app, put into this Mac's drop folder (spec 2026-12-16-library-window-design 5.9, plan L2). Only the app runs it.
// This part answers where a dropped file really is, links followed, and whether it is moved or copied by default; and it holds every line
// add.js can say, each on the approval list (tests/fixtures/library-words.json, `add`), which Jason approves word for word.
import { lstatSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { ZOOM_HELD } from "./filing.js";
import { realOf } from "./places.js";
import { cloudFolder, downloadsFolder } from "./settings.js";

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

/** Where the file at `path` really is: { place, real, link }. `real` is its real path, links followed, and every check is of it; `link`
    is whether the item dropped is itself a link. The place is, in this order: "dropbox" (Dropbox in the home, or the Dropbox that holds
    BRIMM Video), "downloads", "desktop", "drive" (under /Volumes, or on another device than the home) and "other". `ctx.deps.stat` and
    `ctx.deps.realpath` are a test's stand-ins. */
export function sourcePlace(path, ctx) {
  const { home } = ctx;
  const stat = ctx.deps?.stat || statSync;
  const real = (ctx.deps?.realpath || realpathSync.native)(path);
  const link = lstatSync(path).isSymbolicLink();
  const placed = (place) => ({ place, real, link });
  const top = dropboxTop(ctx);
  if (cloudFolder(real, home) === "Dropbox" || (top && under(real, top))) return placed("dropbox");
  if (under(real, realOf(downloadsFolder(home)))) return placed("downloads");
  if (under(real, realOf(join(home, "Desktop")))) return placed("desktop");
  if (real.startsWith("/Volumes/") || stat(real).dev !== stat(home).dev) return placed("drive");
  return placed("other");
}

/** How a file from `place` is added by default, and whether she may change it: { how: "move"|"copy", fixed }. Move from Downloads and the
    Desktop, Copy from anywhere else. Only Copy, fixed, for a file in Dropbox (nothing is ever removed from Dropbox), for a link dropped (no
    link is ever moved), and for a drive whose Trash can't take the original (it is never unlinked). */
export function how(place, { link = false, canTrash = true } = {}) {
  if (place === "dropbox" || link || (place === "drive" && !canTrash)) return { how: "copy", fixed: true };
  return { how: place === "downloads" || place === "desktop" ? "move" : "copy", fixed: false };
}

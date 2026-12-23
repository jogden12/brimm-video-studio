// A file copied whole into a hidden half-made folder beside where it goes, checked, then given its name, never over another file. Moved here from
// add.js, which copies a video into this Mac's drop folder, so that copyout.js, which copies one into a folder she picks (spec
// 2026-12-16-library-window-design 5.11; plan 2026-12-22-library-window-l4b, Task 5), does it the same way. Each function that writes runs inside a
// pin (reel-kit-state.js pinned), on names in the folder the process is then in. Nothing here says a word, and nothing is imported but node's own,
// so that add.js and copyout.js can each take it in (app-only.js imports add.js).
import {
  closeSync, constants, fstatSync, linkSync, lstatSync, mkdirSync, openSync, read, readdirSync, renameSync, rmdirSync, unlinkSync, write
} from "node:fs";
import { extname } from "node:path";
import { promisify } from "node:util";

/** How much a stream copy reads and writes at a time. */
const CHUNK = 8 * 1024 ** 2;
export const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const readAt = promisify(read);
const writeAt = promisify(write);

/** The one name a file has in a half-made folder: `video<ext>`. */
const HALF_FILE = /^video(\.[^/]*)?$/;
/** How many names a file may take in the folder it goes into: its own, then "<stem> 2<ext>" and so on, up to "<stem> 99<ext>". */
const NAMES = 99;
/** The code of the error of a folder or a file made here, or by add.js, that is no longer the one made. */
export const NOT_OURS = "EUNPINNED";

/** A file's device and inode, "<dev>:<ino>". */
export const idOf = (s) => `${s.dev}:${s.ino}`;
/** An error with the code `code`. */
export const fault = (code) => Object.assign(new Error(code), { code });

/** Whether `e` is an error the system gave, with a code (ENOENT, EPERM, …): one a file or folder can meet. Anything else is a fault of
    Studio's own, which nothing here says (an error's message may hold a path). */
export const coded = (e) => e !== null && typeof e === "object" && typeof e.code === "string";

/** Run `fn`, letting an error the system gave go: what it was doing is left as it is. */
export const quietly = (fn) => {
  try {
    fn();
  } catch (e) {
    if (!coded(e)) throw e;
  }
};

/** Inside a pin: whether the half-made folder `half` ({ name, id }) is still the folder made, no link. Throws NOT_OURS if not. */
export function checkHalf(half) {
  const s = lstatSync(half.name);
  if (!s.isDirectory() || idOf(s) !== half.id) throw fault(NOT_OURS);
}

/** Inside a pin: whether the file at `name` is still the file made, `id`, a regular file and no link. Throws NOT_OURS if not. */
export function checkMade(name, id) {
  const s = lstatSync(name);
  if (!s.isFile() || idOf(s) !== id) throw fault(NOT_OURS);
}

/** Inside a pin: remove the half-made folder at `path` when lstat shows a folder, not a link, holding only regular files named video<ext>, or
    "._video<ext>", where a disk with no extended attributes of its own (exFAT: a USB stick) keeps that file's: each is unlinked, if it is still
    the file looked at, and the folder rmdir'd. A "._" file sorts before the file it is of, and goes first: unlinking that file would take it along.
    Anything else is left. */
export function removeHalf(path) {
  if (!lstatSync(path).isDirectory()) return;
  const inside = readdirSync(path).sort().map((name) => [`${path}/${name}`, name, lstatSync(`${path}/${name}`)]);
  if (!inside.every(([, name, s]) => HALF_FILE.test(name.replace(/^\._/, "")) && s.isFile())) return;
  for (const [at, , s] of inside) {
    checkMade(at, idOf(s));
    unlinkSync(at);
  }
  rmdirSync(path);
}

/** Inside a pin: the first name in the folder the process is in that nothing has: `name` itself, then "<stem> 2<ext>" up to "<stem>
    99<ext>". lstat, so a link, even one to nothing, takes its name. Throws EEXIST when all are taken. Only a look: Node has no RENAME_EXCL,
    so a copy is given its name by giveName, which refuses a name taken since; a Move by one rename (add.js moveIn) is given the name looked at. */
export function freeName(name) {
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

/** What a hard link fails with on a disk that makes none: there the copy is renamed in, as before. */
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "EOPNOTSUPP", "EMLINK"]);

/** Inside a pin: put Studio's own finished copy, `temp` in its half-made folder, in place under the first free name for `name` (freeName) in the
    folder the process is in, which holds that half-made folder: add.js in the drop folder (Jason, 18 Dec 2026: the hard link allowed), and
    copyout.js in the folder she picked (Jason, 23 Dec 2026: the same). A rename would write over a file Finder moved in under that name since the
    look; a hard link refuses a taken name (EEXIST), and the next free name is tried. Both names are in that folder, on its one disk. Gives
    { free, linked }: `linked` true when `temp` keeps its name too, for the caller to take away once it has checked the file; false on a disk that
    makes no hard link (many USB sticks), where the copy is renamed in, a name taken in that instant being the known risk there. */
export function giveName(temp, name) {
  for (let n = 1; n <= NAMES; n++) {
    const free = freeName(name);
    try {
      linkSync(temp, free);
      return { free, linked: true };
    } catch (e) {
      if (e?.code === "EEXIST") continue;
      if (!NO_HARD_LINKS.has(e?.code)) throw e;
      renameSync(temp, free);
      return { free, linked: false };
    }
  }
  throw fault("EEXIST");
}

/** Inside a pin: a new private half-made folder, `<prefix><pid>-<n>`, made by mkdirSync (which is exclusive: a name taken is passed over) and
    looked at: { name, id }. add.js's prefix is ".brimm-adding-" and copyout.js's ".brimm-copying-". */
export function makeHalf(next, prefix) {
  for (;;) {
    const name = `${prefix}${process.pid}-${next()}`;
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
    is given the new file's fstat once it is made, and again as it is closed, so that what is removed afterwards is only it: a disk with no file
    numbers of its own (exFAT, FAT) gives an empty file a made-up one, which changes once it holds data. `tell(done)` is called as it goes;
    `stopping()` is asked between reads. Gives "copied", "stopped", or the failure's code: "changed" (the original is not the one looked at),
    `readCode` (it could not be read), "room" (the disk filled) or "drop" (the copy could not be written). */
export async function streamCopy({ real, own, into, half, to, made, tell, stopping, readCode }) {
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
    if (dst !== null) {
      quietly(() => made(fstatSync(dst)));
      closeSync(dst);
    }
  }
}

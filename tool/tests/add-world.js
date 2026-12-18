// A made-up Mac for the tests of add.js (plan L2, lane B): episodes.js' setup(), with BRIMM Video kept in a made-up Dropbox in the home
// (~/Library/CloudStorage/Dropbox-Test, as health-world.js keeps it), a drop folder of this Mac's own in BRIMM Video Work as makeLocal gives
// one, and the places a video is dropped from: Downloads, the Desktop, another folder and a drive. Nothing here touches the real home,
// Downloads, the Desktop, Dropbox, a drive, a drop folder, the Trash, ps, a program or this process's signals. Not a test: node --test
// runs only *.test.js.
import { EventEmitter } from "node:events";
import { mkdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { cloneIn } from "../dropbox.js";
import { realOf } from "../places.js";
import { downloadsFolder, dropFolderOf, episodesFolder, readSettings, workFolder, writeSettings } from "../settings.js";
import { putDesign } from "./designs.js";
import { setup } from "./episodes.js";

/** A start time as `ps -o lstart=` gives it, for the stand-in process table. */
const START = "Thu Dec 17 09:00:00 2026";

/** Whether the real path `real` is the folder `dir` or inside it. */
const under = (real, dir) => real === dir || real.startsWith(`${dir}/`);

/** A Stats like `s`, on the device `dev`: the same methods (isFile, isDirectory, …), the same inode and size. */
const onDev = (s, dev) => Object.assign(Object.create(Object.getPrototypeOf(s)), s, { dev });

/** A made-up Mac for add.js. With `dropbox` (the default), BRIMM Video is in a made-up Dropbox in the home, and `t.put("dropbox", …)`
    puts a file in that Dropbox; without it, BRIMM Video is setup()'s, outside the home, and there is no Dropbox. With `local` (the default),
    this Mac has a drop folder of its own, ~/BRIMM Video Work/Drop (settings `dropPath`); without it, its drop folder is its folder in BRIMM
    Video (the plan's ruling F7). `dropDev`, when given, is the device the stand-in `stat` gives for the drop folder.
    It gives setup()'s `t` with:
    - `root`, BRIMM Video, and `drop`, this Mac's drop folder, both made;
    - `put(place, name, bytes)`: a small file of `bytes` bytes (a number, 64 by default, or the bytes themselves) in `place`, one of
      downloads, desktop, elsewhere, drive, dropbox and drop, or a folder's path; `name` may hold folders. Gives its path;
    - `ctx`, add.js's context { home, settings, env, deps }; setup()'s own ctx stays as `editCtx`, with the same settings;
    - `driveDev`, the device the stand-in `stat` gives for paths under ~/Drive, and `onDevice(folder, dev)`, which gives another folder one;
    - what the stand-ins saw: `probed` (each file ffprobe was asked of), `trashed`, `read` (each file the reader read), `clonedIn` ([from,
      to] of each cloneIn), and setup()'s `clones`; and what they give: `seconds` (a Map of real path to length, 48 by default), `free`
      (the drop folder's free bytes, 1 TiB by default). */
export function addWorld({ dropbox = true, dropDev = null, local = true } = {}) {
  const t = setup();
  const home = t.home;
  const editCtx = t.ctx;

  // BRIMM Video in the made-up Dropbox, with the design file beside it, as each Mac's Dropbox holds them.
  const dropboxFolder = join(home, "Library", "CloudStorage", "Dropbox-Test");
  const root = dropbox ? join(dropboxFolder, "The BRIMM DB", "BRIMM Video") : t.root;
  if (dropbox) {
    mkdirSync(episodesFolder(root), { recursive: true });
    putDesign(root);
  }
  writeSettings(home, local ? { root, drop: "Drop", dropPath: join(workFolder(home), "Drop") } : { root, drop: "Drop" }, local ? [] : ["dropPath"]);
  const { settings } = readSettings(home);
  const drop = dropFolderOf(settings, home);
  mkdirSync(drop, { recursive: true });

  const places = {
    downloads: downloadsFolder(home),
    desktop: join(home, "Desktop"),
    elsewhere: join(home, "Elsewhere"),
    drive: join(home, "Drive"),
    drop,
    ...(dropbox ? { dropbox: join(dropboxFolder, "Camera Uploads") } : {})
  };
  for (const dir of Object.values(places)) mkdirSync(dir, { recursive: true });

  // Devices: the stand-in stat gives a folder's own device to each path under it, the deepest folder first.
  const devices = [];
  const onDevice = (folder, dev) => {
    devices.push([realOf(folder), dev]);
    devices.sort((a, b) => b[0].length - a[0].length);
  };
  const driveDev = statSync(home).dev + 7;
  onDevice(places.drive, driveDev);
  if (dropDev !== null) onDevice(drop, dropDev);
  const stat = (path, opts) => {
    const s = statSync(path, opts);
    const real = realOf(path);
    const hit = devices.find(([dir]) => under(real, dir));
    return hit ? onDev(s, hit[1]) : s;
  };

  const probed = [];
  const trashed = [];
  const read = [];
  const clonedIn = [];
  const seconds = new Map();
  t.free = 1024 ** 4;
  const put = (place, name, bytes = 64) => {
    const at = join(places[place] || place, name);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, typeof bytes === "number" ? "x".repeat(bytes) : bytes);
    return at;
  };

  const deps = {
    stat,
    realpath: realpathSync.native,
    isWhole: () => true,
    ffprobe: "FFPROBE",
    // ffprobe as footageSeconds runs it: the file is its last argument, and it prints the length in seconds.
    run: (cmd, args) => {
      const file = args[args.length - 1];
      probed.push(file);
      const real = realOf(file);
      return { status: 0, stdout: `${seconds.has(real) ? seconds.get(real) : 48}\n`, stderr: "" };
    },
    statfs: () => ({ bsize: 4096, bavail: Math.floor(t.free / 4096), blocks: Math.floor((t.free * 2) / 4096) }),
    clone: editCtx.deps.clone,
    cloneIn: (from, to, opts = {}) => {
      clonedIn.push([from, to]);
      return cloneIn(from, to, { clone: editCtx.deps.clone, sameDisk: () => true, ...opts });
    },
    // The Trash, as trashCopy reaches it: the file goes into the home's Trash, and is not removed.
    trash: (path) => {
      trashed.push(path);
      const bin = join(home, ".Trash");
      mkdirSync(bin, { recursive: true });
      renameSync(path, join(bin, basename(path)));
      return { trashed: true };
    },
    canTrash: () => true,
    // Dropbox's reader, as readThrough runs it: it reads the file to its end, and Dropbox is then said to have brought it down.
    readAll: async (path) => {
      read.push(path);
    },
    // The process table, as ps gives it: this process under launchd, with no claude above it.
    ps: () => [`    1     0 ${START} /sbin/launchd`, `${String(process.pid).padStart(5)}     1 ${START} node add.js`, ""].join("\n"),
    now: () => t.now(),
    // The signals add.js listens for, SIGTERM and SIGINT: a stand-in, so that a test never sets a handler on this process.
    signals: new EventEmitter()
  };

  t.root = root;
  editCtx.settings = { ...editCtx.settings, ...settings };
  if (editCtx.deps.settings) editCtx.deps.settings = { ...editCtx.deps.settings, ...settings };
  return Object.assign(t, {
    put,
    editCtx,
    ctx: { home, settings, env: {}, deps },
    drop,
    places,
    dropboxFolder: dropbox ? dropboxFolder : null,
    driveDev,
    onDevice,
    probed,
    trashed,
    read,
    clonedIn,
    seconds
  });
}

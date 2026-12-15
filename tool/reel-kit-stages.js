// The stages of Reel Kit's install (spec 2026-11-23 Reel Kit in Studio, section 2; plan Task 5). reel-kit-install.js plans them and
// runs them in order; this file says, for each, what it makes, whether that is already there as the pin has it ("here already"),
// and how it is made.
//
// Every stage builds what it makes beside the thing in use, under a `.new` name, and swaps it in last (reel-kit-swap.js): the old one is set aside under
// `.old` (the journal remembers it) until the whole install has passed Reel Kit's own check, and put back if anything after it fails.
// A venv can't be moved once it is made unless uv made it relocatable, so both venvs are made with `uv venv --relocatable`. Every
// download is checked against its pinned SHA-256 (npm's HyperFrames against Studio's own lock file for it, tool/hyperframes-lock, and its
// pinned integrity) and taken away when it is not the
// pin's. Each comes down into a part of its own, `.downloads/<sha256>.part`, kept from one run to the next, so that a download that
// was cut goes on from where it stopped; it is given its place only once its SHA-256 is the pin's. A runner with nobody there
// (quietStep, setUpCutout) keeps a whole part too, until what it is for is kept, so that a run cut after it never fetches it again.
// Nothing here reaches the network by itself: the runner's `fetch` and `run` do, and only for what the pin names.
//
// What is made, all in the work folder (never in Dropbox): KIT, `.toolchain/reel-kit-<version>/`, and its licence beside it,
// `.toolchain/reel-kit-<version>.LICENSE` (so the kit's fingerprint is the drop's); Reel Kit's own HyperFrames in
// `.toolchain/hyperframes-<version>/`; and in REEL_KIT_HOME (`.reel-kit/`): `tools/uv/uv`, `tools/python/` (uv's Python, with
// Studio's stamp), `.venv/` and `.venv-mp/` (each with `reel-kit.pth` and Studio's stamp), `vendor/gsap.min.js`, `models/<name>`,
// `hf/hub/models--Systran--faster-whisper-medium/` (Hugging Face's cache layout), `tools/cutout/` (the cutout's model and onnxruntime-node,
// laid out as HyperFrames looks for them under a home: reel-kit.js cutoutLayout), `tools/ffmpeg-<version>/` (only when Studio's ffmpeg
// has no libvpx-vp9), `tools/bin/` (links, and the `npx` file), `.setup-version`, which only a check that ends READY writes, and
// `.downloads/` (the parts of downloads not yet whole).
import { chmodSync, closeSync, copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readlinkSync, renameSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { cloneFile, onSameDisk } from "./dropbox.js";
import { binDir, cutoutHome, cutoutLayout, filesUnder, folderFingerprint, hfCli, hfDir, kitDir, leftover, manifestFingerprint, npxShim, reelKitEnv, reelKitHome } from "./reel-kit.js";
import { PIN as HF_PIN, lockDir } from "./hyperframes.js";
import { sha256Of } from "./setup/install.js";
import { workFolder } from "./settings.js";
import { fresh, kindOf, swapIn, takeAway } from "./reel-kit-swap.js";

/** The folder this file is in, `tool/`: the pin's lock files are named relative to it, and Studio's own GSAP is in its vendor/. */
const TOOL = fileURLToPath(new URL("./", import.meta.url));
/** The file of Studio's own GSAP, the one hyperframes.pin.json pins by integrity. */
const STUDIO_GSAP = join(TOOL, "vendor", "gsap.min.js");
/** Studio's note, in what it made, of the pin it made it from: how "here already" is known without running anything. */
const STAMP = ".studio-pin.json";

/** Why a step stopped, one line each, in her words: never a path or a command for her to type. */
export const INSTALL_WHY = Object.freeze({
  noDrop: "There's no Reel Kit here to set up. Drag it into this chat again.",
  untested: "This Reel Kit hasn't been tested yet: ask Jason.",
  sameVersion: (version) => `That Reel Kit says it is ${version}, the version in use, but it isn't the same as the one Studio pins, so it wasn't taken in: ask Jason.`,
  noPinYet: "That Reel Kit is a version Studio has no pin for yet: ask Jason.",
  kept: (words) => `${words}: kept for the version in use until this one is pinned`,
  hyperframes: "That Reel Kit renders with a HyperFrames Studio has no pin for yet: ask Jason.",
  gsap: "That Reel Kit animates with a GSAP Studio has no pin for yet: ask Jason.",
  notPinned: (what) => `What came down for ${what} isn't what Studio expects, so it wasn't kept.`,
  notFetched: (what) => `${what} couldn't be downloaded. Check this Mac's internet connection, then try again.`,
  failed: (words) => `${words} couldn't be set up. Check this Mac's internet connection, then try again.`,
  // A tar or ditto that ends other than 0 says it in place of failed's line, which blames the internet (CI-5).
  unpacked: (words) => `${words} couldn't be unpacked on this Mac. Check that it has room, then try again.`,
  hyperframesWrong: "What came down for Reel Kit's HyperFrames isn't the pinned one, so it wasn't kept: ask Jason.",
  hyperframesLock: "Studio has no lock file for the HyperFrames this Reel Kit renders with: ask Jason.",
  kitChanged: "That Reel Kit changed while it was being copied, so it wasn't kept. Drag it into this chat again.",
  notReady: "Reel Kit's own check didn't say it's ready.",
  lockWrong: "Studio's list of Reel Kit's Python packages isn't as its pin says: ask Jason.",
  studioGsapWrong: "Studio's own GSAP isn't as its pin says: ask Jason.",
  leftAsWas: "The Reel Kit in use was left as it was.",
  // A first install whose cutout alone fails keeps everything else (Jason's decision, CI-6).
  withoutCutout: "Reel Kit's cutout couldn't be set up, so Reel Kit works without it for now; it is set up later, by itself, while the Mac is quiet.",
  notPutBack: "Not all of it could be put back as it was: ask Jason.",
  stopped: "Setting up Reel Kit was stopped.",
});

/** A stage's stop: `line` is what she reads. `more` is what a caller may act on: `curl`, the exit code of a download that failed, and
    `stale: true` when what came down is not what the pin names (a host that no longer serves it so, which only a new build follows). */
export const fault = (line, more = {}) => Object.assign(new Error(line), { code: "reel-kit-install", line, ...more });
const stopped = () => fault(INSTALL_WHY.stopped);

/** Where each piece goes, for a home, a pin and the version being installed. */
export function pathsOf(home, pin, version) {
  const rkh = reelKitHome(home);
  const tools = join(rkh, "tools");
  return {
    work: workFolder(home),
    rkh,
    tools,
    downloads: join(rkh, ".downloads"),
    kit: kitDir(home, version),
    license: join(workFolder(home), ".toolchain", `reel-kit-${version}.LICENSE`),
    uvDir: join(tools, "uv"),
    pythonDir: join(tools, "python"),
    venv: join(rkh, ".venv"),
    mp: join(rkh, ".venv-mp"),
    hf: hfDir(home, pin.hyperframes.version),
    committed: join(workFolder(home), ".toolchain", "reel-kit-install.committed"),
    gsap: join(rkh, "vendor", "gsap.min.js"),
    models: join(rkh, "models"),
    whisper: join(rkh, "hf", "hub", `models--${pin.whisper.repo.replace("/", "--")}`),
    ffmpeg: join(tools, `ffmpeg-${pin.ffmpeg.version}`),
    cutout: cutoutHome(home),
    bin: binDir(home),
    setupVersion: join(rkh, ".setup-version"),
  };
}

/** A file's SHA-256, read a block at a time, or "" when it can't be read. */
function sha256Sync(path) {
  let fd;
  try {
    fd = openSync(path, "r");
    const hash = createHash("sha256");
    const block = Buffer.alloc(1 << 20);
    for (let n; (n = readSync(fd, block, 0, block.length, null)) > 0; ) hash.update(block.subarray(0, n));
    return hash.digest("hex");
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** A file's npm-style integrity, `sha512-<base64>`, or "". */
function integrityOf(path) {
  try {
    return `sha512-${createHash("sha512").update(readFileSync(path)).digest("base64")}`;
  } catch {
    return "";
  }
}

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};
/** Whether the stamp in `dir` says exactly `want`. */
const stamped = (dir, want) => kindOf(dir) === "folder" && JSON.stringify(readJson(join(dir, STAMP))) === JSON.stringify(want);
const stamp = (dir, value) => writeFileSync(join(dir, STAMP), `${JSON.stringify(value)}\n`);

/** A file's size in bytes, or 0 when there is no file. */
function sizeOf(path) {
  try {
    return kindOf(path) === "file" ? statSync(path).size : 0;
  } catch {
    return 0;
  }
}

/** Gives a whole part, with the pin's SHA-256, its place at `dest`. When the runner keeps the parts of a stage until the stage is kept
    (`ctx.parts`: quietStep's and setUpCutout's), the part keeps its own name, and its place is a clone of it, made by dropbox.js's
    cloneFile (`/bin/cp -c`, which calls clonefile(2), so no more room is used on one APFS disk, and a disk that cannot clone gets a
    full copy; Node's COPYFILE_FICLONE made a full copy on the Mac Studio, as dropbox.js's head comment says) once onSameDisk says the
    part and the place's folder are on one disk: across disks cp -c copies byte for byte. A clone is a file of its own, not a second
    name for the part: brimm-video makes no hard link here (rule K1, tests/no-hard-link.test.js). The part is noted in `ctx.parts` for
    the runner to take away once the stage is kept: a stage cut or failed after it takes its place away with the rest of what it built,
    and the next try finds the part whole and asks the host nothing. Otherwise (onSameDisk saying two disks, or a clone that fails)
    the part itself is renamed into the place and is not noted, as by a runner that keeps no parts. No rename crosses disks: on two
    disks it is refused (EXDEV) and placed throws, so the stage fails and the part stays where it was. `.downloads` and every place
    are under BRIMM Video Work, so they share a disk unless a folder in it leads to another. `ctx.clone` and `ctx.sameDisk` are
    cloneFile and onSameDisk unless a test gives others. */
export function placed(ctx, part, dest) {
  if (Array.isArray(ctx.parts)) {
    const { clone = cloneFile, sameDisk = onSameDisk } = ctx;
    try {
      if (sameDisk(part, dirname(dest))) {
        clone(part, dest);
        ctx.parts.push(part);
        return;
      }
    } catch {
      // A clone that can't be made: the part itself takes the place, over whatever a clone that failed part way left there, as for a
      // runner that keeps no parts.
    }
  }
  renameSync(part, dest);
}

/** Downloads `url` with the runner's fetch into its part, `<downloads>/<sha256>.part`, which is kept from one call to the next: the
    fetch is asked to go on from what the part holds (`resume`) and, when the pin gives a size (`bytes`), to refuse a larger file. The
    part is given its place at `dest` only when its SHA-256 is `sha256` (placed). A part already whole with it, one a stage that did not
    end kept, is given its place without asking the host. A stop keeps the part, for the next call to go on from. A fetch that ends 0
    with another SHA-256 takes the part away (notPinned, and stale: the host serves something else); one that ends 33, a range the
    host refuses, takes it away too, so that the next try starts again from nothing; any other fault keeps it, unless it is already
    whole with the pin's SHA-256 (a host answering a range past its end with 416), and then it is taken. But a fetch that went on
    from bytes a part already held may have been misled by them (a part a crash left half written, or one of a file the host has
    changed since): when what it leaves is not the pin's, and it ended 0 or the part is as long as the pin says or longer (no good
    beginning of the file), the part is taken away and the file fetched once more from nothing, in the same call. So only what comes
    down from nothing is called stale. Each fault carries the fetch's exit code (`curl`). Whatever else is at the part's name (a
    folder, a link) is taken away first, never followed. */
async function fetchChecked(ctx, { url, sha256, dest, what, bytes }) {
  takeAway(ctx, dest);
  mkdirSync(ctx.paths.downloads, { recursive: true });
  const part = join(ctx.paths.downloads, `${sha256}.part`);
  if (kindOf(part) !== "" && kindOf(part) !== "file") takeAway(ctx, part);
  const pinned = async () => kindOf(part) === "file" && (await sha256Of(part)) === sha256;
  if (await pinned()) return placed(ctx, part, dest);
  // Whether this fetch goes on from bytes the part already holds.
  let went = sizeOf(part) > 0;
  for (;;) {
    const got = await ctx.fetch(url, part, { signal: ctx.signal, resume: true, bytes });
    if (ctx.signal?.aborted) throw stopped();
    const code = got?.code ?? null;
    if (code === 0) {
      if (await pinned()) return placed(ctx, part, dest);
      const came = kindOf(part) === "file";
      takeAway(ctx, part);
      if (came && went) {
        went = false;
        continue;
      }
      throw came ? fault(INSTALL_WHY.notPinned(what), { curl: 0, stale: true }) : fault(INSTALL_WHY.notFetched(what), { curl: 0 });
    }
    if (code === 33) {
      takeAway(ctx, part);
      throw fault(INSTALL_WHY.notFetched(what), { curl: 33 });
    }
    if (await pinned()) return placed(ctx, part, dest);
    if (went && bytes && sizeOf(part) >= bytes) {
      takeAway(ctx, part);
      went = false;
      continue;
    }
    throw fault(INSTALL_WHY.notFetched(what), { curl: code });
  }
}

/** Runs a program with the runner's `run`; a stop ends the stage. */
async function run(ctx, program, args, env) {
  const got = await ctx.run(program, args, { env, signal: ctx.signal });
  if (ctx.signal?.aborted) throw stopped();
  return got;
}

/** Reel Kit's quiet environment (reel-kit.js reelKitEnv), and the same with some of its offline variables taken out. */
const quietEnv = (ctx) => reelKitEnv({ home: ctx.home, node: ctx.programs.node, base: { HOME: ctx.home } });
const withNetwork = (ctx, names) => {
  const env = quietEnv(ctx);
  for (const name of names) delete env[name];
  return env;
};
/** uv's environment: the network on for uv alone (UV_OFFLINE out), its Python only one it installed in `pythonDir`, no uv.toml. */
const uvEnv = (ctx, pythonDir, more) => ({ ...withNetwork(ctx, ["UV_OFFLINE"]), UV_PYTHON_INSTALL_DIR: pythonDir, UV_PYTHON_PREFERENCE: "only-managed", UV_NO_CONFIG: "1", ...more });
const plainEnv = (ctx) => ({ HOME: ctx.home, PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8" });

const minor = (pin) => pin.python.split(".").slice(0, 2).join(".");
const pythonWant = (pin) => ({ uv: pin.uv.version, uvSha256: pin.uv.sha256, python: pin.python });
/** The Python uv installed, by the stamp in tools/python, or "". */
const interpreterOf = (ctx) => {
  const rel = readJson(join(ctx.paths.pythonDir, STAMP))?.interpreter;
  return typeof rel === "string" && rel !== "" && !rel.startsWith("..") ? join(ctx.paths.pythonDir, rel) : "";
};

/** Whether the kit in the folder `dir` has the fingerprint `fingerprint`, by the kit stage's own look, which upkeep's chore shares to
    find the kit already on this Mac (reel-kit-install.js pinnedDropOf). Reel Kit's own check imports its Python, which leaves
    __pycache__ folders in the kit; only this look leaves them out (C11), and only real folders by that name, never a link. The
    fingerprint itself keeps them, since it checks a download against its pin and a .pyc can be loaded without its .py. False when the
    kit can't be read whole. Never throws. */
export function kitMatches(dir, fingerprint) {
  const pycache = (rel) => basename(rel) === "__pycache__" && kindOf(join(dir, rel)) === "folder";
  try {
    return manifestFingerprint(filesUnder(dir, { skip: pycache })) === fingerprint;
  } catch {
    return false;
  }
}

const kit = {
  id: "kit",
  words: (ctx) => `Reel Kit ${ctx.version}'s files`,
  targets: (ctx) => [ctx.paths.kit, ctx.paths.license],
  here(ctx) {
    if (kindOf(ctx.paths.kit) !== "folder" || kindOf(ctx.paths.license) !== "file" || kindOf(ctx.drop.license) !== "file") return false;
    if (!readFileSync(ctx.paths.license).equals(readFileSync(ctx.drop.license))) return false;
    return kitMatches(ctx.paths.kit, ctx.drop.fingerprint);
  },
  async make(ctx) {
    const made = fresh(ctx, ctx.paths.kit, { folder: false });
    // Finder's leftovers are not the kit's (its fingerprint leaves them out): never copied.
    cpSync(ctx.drop.kit, made, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true, filter: (src) => !leftover(basename(src)) });
    // A download can change between being read and being copied: what is copied must be what was read.
    let print = "";
    try {
      print = folderFingerprint(made);
    } catch {
      print = "";
    }
    if (print !== ctx.drop.fingerprint) {
      takeAway(ctx, made);
      throw fault(INSTALL_WHY.kitChanged);
    }
    if (kindOf(ctx.drop.license) !== "file") {
      takeAway(ctx, made);
      throw fault(INSTALL_WHY.kitChanged);
    }
    const license = fresh(ctx, ctx.paths.license, { folder: false });
    copyFileSync(ctx.drop.license, license);
    swapIn(ctx, made, ctx.paths.kit);
    swapIn(ctx, license, ctx.paths.license);
  },
};

const python = {
  id: "python",
  words: (ctx) => `Python ${minor(ctx.pin)} for Reel Kit`,
  targets: (ctx) => [ctx.paths.uvDir, ctx.paths.pythonDir],
  here(ctx) {
    const held = readJson(join(ctx.paths.pythonDir, STAMP)) ?? {};
    const want = pythonWant(ctx.pin);
    return kindOf(join(ctx.paths.uvDir, "uv")) === "file" && Object.keys(want).every((k) => held[k] === want[k]) && existsSync(interpreterOf(ctx));
  },
  async make(ctx) {
    const what = "Reel Kit's Python installer";
    const uvNew = fresh(ctx, ctx.paths.uvDir);
    const archive = join(uvNew, basename(ctx.pin.uv.url));
    await fetchChecked(ctx, { url: ctx.pin.uv.url, sha256: ctx.pin.uv.sha256, dest: archive, what });
    const unpacked = basename(ctx.pin.uv.url).replace(/\.tar\.gz$/, "");
    const untar = await run(ctx, ctx.programs.tar, ["-xzf", archive, "-C", uvNew], plainEnv(ctx));
    if (untar.code !== 0) throw fault(INSTALL_WHY.unpacked(this.words(ctx)));
    if (kindOf(join(uvNew, unpacked, "uv")) !== "file") throw fault(INSTALL_WHY.failed(this.words(ctx)));
    renameSync(join(uvNew, unpacked, "uv"), join(uvNew, "uv"));
    takeAway(ctx, join(uvNew, unpacked));
    takeAway(ctx, archive);
    chmodSync(join(uvNew, "uv"), 0o755);

    const pyNew = fresh(ctx, ctx.paths.pythonDir);
    const uv = join(uvNew, "uv");
    const installed = await run(ctx, uv, ["python", "install", ctx.pin.python], uvEnv(ctx, pyNew, { UV_PYTHON_INSTALL_BIN: "0" }));
    const found = installed.code === 0 ? await run(ctx, uv, ["python", "find", ctx.pin.python], uvEnv(ctx, pyNew)) : { code: 1, out: "" };
    const where = String(found.out ?? "").split("\n").map((l) => l.trim()).filter(Boolean).at(-1) ?? "";
    if (found.code !== 0 || !where.startsWith(`${pyNew}/`) || !existsSync(where)) throw fault(INSTALL_WHY.failed(this.words(ctx)));
    stamp(pyNew, { ...pythonWant(ctx.pin), interpreter: relative(pyNew, where) });
    swapIn(ctx, uvNew, ctx.paths.uvDir);
    swapIn(ctx, pyNew, ctx.paths.pythonDir);
  },
};

/** A venv of Reel Kit's: made by uv from the pinned lock, relocatable, with `reel-kit.pth` naming KIT's pipeline. */
function venvStage(id, words, key, lockKey) {
  const want = (ctx) => ({ lock: ctx.pin.locks[lockKey].sha256, python: ctx.pin.python, pipeline: join(ctx.paths.kit, "pipeline"), relocatable: true });
  return {
    id,
    words: () => words,
    targets: (ctx) => [ctx.paths[key]],
    here: (ctx) => stamped(ctx.paths[key], want(ctx)) && existsSync(join(ctx.paths[key], "bin", "python")),
    async make(ctx) {
      const lock = join(TOOL, ctx.pin.locks[lockKey].file);
      if (kindOf(lock) !== "file" || sha256Sync(lock) !== ctx.pin.locks[lockKey].sha256) throw fault(INSTALL_WHY.lockWrong);
      const base = interpreterOf(ctx);
      if (!existsSync(base)) throw fault(INSTALL_WHY.failed(words));
      const made = fresh(ctx, ctx.paths[key], { folder: false });
      const uv = join(ctx.paths.uvDir, "uv");
      const env = uvEnv(ctx, ctx.paths.pythonDir, { UV_PYTHON_DOWNLOADS: "never" });
      const venv = await run(ctx, uv, ["venv", "--relocatable", "--python", base, made], env);
      const pip = venv.code === 0 ? await run(ctx, uv, ["pip", "install", "--python", join(made, "bin", "python"), "--require-hashes", "--no-deps", "-r", lock], env) : venv;
      const site = join(made, "lib", `python${minor(ctx.pin)}`, "site-packages");
      if (pip.code !== 0 || kindOf(site) !== "folder") {
        takeAway(ctx, made);
        throw fault(INSTALL_WHY.failed(words));
      }
      // What models.py's pth writes, pointing at this version's KIT: an effect's gen.py can `import fxlib` from any folder.
      writeFileSync(join(site, "reel-kit.pth"), `${join(ctx.paths.kit, "pipeline")}\n`);
      stamp(made, want(ctx));
      swapIn(ctx, made, ctx.paths[key]);
    },
  };
}

/** Studio's own lock folder for the pin's HyperFrames (hyperframes.js lockDir), or "" when the pin names no version it can be for. */
const lockOf = (pin) => {
  try {
    return lockDir(pin.hyperframes.version);
  } catch {
    return "";
  }
};

/** Whether two files hold the same bytes: false when either cannot be read. */
function sameBytes(a, b) {
  try {
    return readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}

/** What npm left in a HyperFrames folder, as install.sh's toolchain_holds reads it: is it the pin's version, integrity and program,
    and is its lock file Studio's own for that version, byte for byte, as npm ci leaves it? A folder npm install left before Studio
    had lock files is not, so it is made again, once. */
function hyperframesHeld(dir, pin) {
  const version = readJson(join(dir, "node_modules", "hyperframes", "package.json"))?.version;
  const integrity = readJson(join(dir, "package-lock.json"))?.packages?.["node_modules/hyperframes"]?.integrity;
  const lock = lockOf(pin);
  return version === pin.hyperframes.version && integrity === pin.hyperframes.integrity && kindOf(join(dir, "node_modules", "hyperframes", "bin", "hyperframes.mjs")) === "file" &&
    lock !== "" && sameBytes(join(dir, "package-lock.json"), join(lock, "package-lock.json"));
}

const hyperframes = {
  id: "hyperframes",
  words: (ctx) => `HyperFrames ${ctx.pin.hyperframes.version} for Reel Kit`,
  targets: (ctx) => [ctx.paths.hf],
  here: (ctx) => hyperframesHeld(ctx.paths.hf, ctx.pin),
  // npm ci, from Studio's package.json and lock file for the pin's version, put in the new folder first: every part of HyperFrames comes
  // at the version and integrity string that lock file names, and none of the package's own scripts are run.
  async make(ctx) {
    const lock = lockOf(ctx.pin);
    const files = ["package.json", "package-lock.json"];
    if (lock === "" || !files.every((file) => kindOf(join(lock, file)) === "file")) throw fault(INSTALL_WHY.hyperframesLock);
    const made = fresh(ctx, ctx.paths.hf);
    try {
      for (const file of files) copyFileSync(join(lock, file), join(made, file));
    } catch {
      takeAway(ctx, made);
      throw fault(INSTALL_WHY.hyperframesLock);
    }
    const env = { HOME: ctx.home, PATH: `${dirname(ctx.programs.node)}:/usr/bin:/bin`, LANG: "en_US.UTF-8", HYPERFRAMES_NO_TELEMETRY: "1", NPM_CONFIG_UPDATE_NOTIFIER: "false" };
    const args = ["ci", "--prefix", made, "--ignore-scripts", "--no-fund", "--no-audit"];
    const got = await run(ctx, ctx.programs.npm, args, env);
    if (got.code !== 0) {
      takeAway(ctx, made);
      throw fault(INSTALL_WHY.failed(this.words(ctx)));
    }
    if (!hyperframesHeld(made, ctx.pin)) {
      takeAway(ctx, made);
      throw fault(INSTALL_WHY.hyperframesWrong, { stale: true });
    }
    swapIn(ctx, made, ctx.paths.hf);
  },
};

const chrome = {
  id: "chrome",
  words: () => "The Chrome Reel Kit renders with",
  targets: () => [],
  // HyperFrames finds its own Chrome and fetches one only when it has none (as Studio's stageChrome); Studio holds no pin for it.
  here: () => false,
  async make(ctx) {
    const env = withNetwork(ctx, ["HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE"]);
    const got = await run(ctx, ctx.programs.node, [hfCli(ctx.home, ctx.pin.hyperframes.version), "browser", "ensure"], env);
    if (got.code !== 0) throw fault(INSTALL_WHY.failed(this.words()));
  },
};

/** Whether the GSAP comes from Studio's own copy (the same version) or from the pin's address. */
const gsapFromStudio = (pin) => pin.gsap.version === HF_PIN.gsap.version;
/** Whether a GSAP file is the one wanted: by Studio's integrity or the pin's SHA-256, and saying `GSAP <version>` in its first 400 bytes (setup.py's check). */
function gsapGood(path, pin) {
  if (kindOf(path) !== "file") return false;
  const pinned = gsapFromStudio(pin) ? integrityOf(path) === HF_PIN.gsap.integrity : sha256Sync(path) === pin.gsap.sha256;
  return pinned && readFileSync(path).subarray(0, 400).toString("latin1").includes(`GSAP ${pin.gsap.version}`);
}

const gsap = {
  id: "gsap",
  words: (ctx) => `GSAP ${ctx.pin.gsap.version} for Reel Kit`,
  targets: (ctx) => [ctx.paths.gsap],
  here: (ctx) => gsapGood(ctx.paths.gsap, ctx.pin),
  async make(ctx) {
    const made = fresh(ctx, ctx.paths.gsap, { folder: false });
    if (gsapFromStudio(ctx.pin)) {
      if (integrityOf(STUDIO_GSAP) !== HF_PIN.gsap.integrity) throw fault(INSTALL_WHY.studioGsapWrong);
      copyFileSync(STUDIO_GSAP, made);
    } else {
      await fetchChecked(ctx, { url: ctx.pin.gsap.url, sha256: ctx.pin.gsap.sha256, dest: made, what: this.words(ctx) });
    }
    if (!gsapGood(made, ctx.pin)) {
      takeAway(ctx, made);
      throw fault(INSTALL_WHY.notPinned(this.words(ctx)), { stale: true });
    }
    swapIn(ctx, made, ctx.paths.gsap);
  },
};

const modelHere = (ctx, m) => {
  const path = join(ctx.paths.models, m.name);
  return kindOf(path) === "file" && m.sources.some((s) => s.sha256 === sha256Sync(path));
};

const models = {
  id: "models",
  words: () => "Reel Kit's tracking and depth models",
  targets: (ctx) => ctx.pin.models.map((m) => join(ctx.paths.models, m.name)),
  here: (ctx) => ctx.pin.models.every((m) => modelHere(ctx, m)),
  async make(ctx) {
    const what = this.words();
    for (const m of ctx.pin.models) {
      if (modelHere(ctx, m)) continue;
      const target = join(ctx.paths.models, m.name);
      const made = fresh(ctx, target, { folder: false });
      // Each source in its order, as models.py tries them: the first that downloads and matches its SHA-256 is kept. Only when
      // every source served something else is it stale (CI-5); one that could not be reached may answer on a later try, so then it
      // is notFetched, with that download's exit code.
      let kept = false;
      let wrong = 0;
      let curl = null;
      for (const source of m.sources) {
        try {
          await fetchChecked(ctx, { url: source.url, sha256: source.sha256, dest: made, what });
          kept = true;
          break;
        } catch (e) {
          if (e.line === INSTALL_WHY.stopped) throw e;
          if (e.stale) wrong += 1;
          else curl = e.curl ?? null;
        }
      }
      if (!kept) throw wrong === m.sources.length ? fault(INSTALL_WHY.notPinned(what), { curl: 0, stale: true }) : fault(INSTALL_WHY.notFetched(what), { curl });
      swapIn(ctx, made, target);
    }
  },
};

/** The relative link Hugging Face's cache puts in a snapshot for a file: from its folder in snapshots/<revision>/ to blobs/<sha256>. */
const blobLink = (path, sha256) => relative(dirname(join("snapshots", "r", path)), join("blobs", sha256));

const whisper = {
  id: "whisper",
  words: () => "Reel Kit's transcription model",
  targets: (ctx) => [ctx.paths.whisper],
  here(ctx) {
    const { revision, files } = ctx.pin.whisper;
    const repo = ctx.paths.whisper;
    if (kindOf(join(repo, "refs", "main")) !== "file" || readFileSync(join(repo, "refs", "main"), "utf8") !== revision) return false;
    return files.every((f) => {
      const link = join(repo, "snapshots", revision, f.path);
      return kindOf(link) === "link" && readlinkSync(link) === blobLink(f.path, f.sha256) && kindOf(join(repo, "blobs", f.sha256)) === "file";
    });
  },
  async make(ctx) {
    const { repo, revision, files } = ctx.pin.whisper;
    const made = fresh(ctx, ctx.paths.whisper);
    mkdirSync(join(made, "blobs"));
    mkdirSync(join(made, "refs"));
    for (const f of files) {
      const blob = join(made, "blobs", f.sha256);
      if (kindOf(blob) !== "file") {
        // A blob the model in use already holds, with its SHA-256, is copied rather than downloaded again.
        const held = join(ctx.paths.whisper, "blobs", f.sha256);
        // Any other comes down into its kept part and is given its place only once its SHA-256 is the pin's (fetchChecked).
        if (kindOf(held) === "file" && (await sha256Of(held)) === f.sha256) copyFileSync(held, blob);
        else await fetchChecked(ctx, { url: `https://huggingface.co/${repo}/resolve/${revision}/${f.path}`, sha256: f.sha256, dest: blob, what: this.words() });
      }
      const link = join(made, "snapshots", revision, f.path);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(blobLink(f.path, f.sha256), link);
    }
    writeFileSync(join(made, "refs", "main"), revision);
    swapIn(ctx, made, ctx.paths.whisper);
  },
};

/** What Studio notes in the cutout's folder: the pin's model and packages it was made from. */
const cutoutWant = (pin) => ({ model: pin.cutout.model.sha256, packages: pin.cutout.packages.map((p) => `${p.name}@${p.version} ${p.sha256}`) });

/** Whether the folder `dir` holds the cutout as `pin` has it: a folder (no link) with Studio's note of that pin, the model where
    HyperFrames looks, of the pin's size and SHA-256, and each package's manifest naming it at the pin's version. */
export function cutoutHeld(dir, pin) {
  if (!stamped(dir, cutoutWant(pin))) return false;
  const { model, modules } = cutoutLayout(dir, pin);
  try {
    if (kindOf(model) !== "file" || statSync(model).size !== pin.cutout.model.bytes || sha256Sync(model) !== pin.cutout.model.sha256) return false;
  } catch {
    return false;
  }
  return pin.cutout.packages.every((p) => {
    const manifest = readJson(join(modules, p.name, "package.json"));
    return kindOf(join(modules, p.name)) === "folder" && manifest?.name === p.name && manifest?.version === p.version;
  });
}

// HyperFrames' background removal, which cutout.py asks for (Jason, 2026-12-02: "Build it, after this merge"): its model and
// onnxruntime-node, each pinned by SHA-256, in REEL_KIT_HOME's tools/cutout/, laid out as HyperFrames 0.8.139 looks for them under a
// home (reel-kit.js cutoutLayout), so that it finds both and fetches neither. Each npm tarball is unpacked by the pinned tar into a
// folder of the stage's own, and its package/ taken whole; none of the packages' own scripts is run (onnxruntime-node's postinstall
// fetches only Linux's CUDA libraries; its macOS libraries are in the tarball). Its runtime needs only onnxruntime-common beside it.
// A model the folder in use already holds, with the pin's SHA-256, is copied rather than downloaded again.
const cutout = {
  id: "cutout",
  words: () => "Reel Kit's cutout model",
  targets: (ctx) => [ctx.paths.cutout],
  here: (ctx) => cutoutHeld(ctx.paths.cutout, ctx.pin),
  async make(ctx) {
    const words = this.words();
    const { model: pinned, packages } = ctx.pin.cutout;
    const made = fresh(ctx, ctx.paths.cutout);
    const { model, modules } = cutoutLayout(made, ctx.pin);
    mkdirSync(dirname(model), { recursive: true });
    mkdirSync(modules, { recursive: true });
    const held = cutoutLayout(ctx.paths.cutout, ctx.pin).model;
    if (kindOf(ctx.paths.cutout) === "folder" && kindOf(held) === "file" && (await sha256Of(held)) === pinned.sha256) copyFileSync(held, model);
    else await fetchChecked(ctx, { url: pinned.url, sha256: pinned.sha256, dest: model, what: words, bytes: pinned.bytes });
    for (const p of packages) {
      const archive = join(made, `${p.name}-${p.version}.tgz`);
      await fetchChecked(ctx, { url: p.url, sha256: p.sha256, dest: archive, what: words, bytes: p.bytes });
      const into = join(made, `${p.name}.unpacked`);
      mkdirSync(into);
      const untar = await run(ctx, ctx.programs.tar, ["-xzf", archive, "-C", into], plainEnv(ctx));
      if (untar.code !== 0) throw fault(INSTALL_WHY.unpacked(words));
      const pkg = join(into, "package");
      const manifest = readJson(join(pkg, "package.json"));
      if (kindOf(pkg) !== "folder" || manifest?.name !== p.name || manifest?.version !== p.version) throw fault(INSTALL_WHY.failed(words));
      renameSync(pkg, join(modules, p.name));
      takeAway(ctx, into);
      takeAway(ctx, archive);
    }
    stamp(made, cutoutWant(ctx.pin));
    swapIn(ctx, made, ctx.paths.cutout);
  },
};

/** The names tools/bin holds: links to programs, and the npx file. */
const LINKS = ["node", "ffmpeg", "ffprobe", "python3"];
const ffmpegWant = (pin) => ({ ffmpeg: pin.ffmpeg.ffmpeg.sha256, ffprobe: pin.ffmpeg.ffprobe.sha256 });
const npxText = (ctx, node) => npxShim({ node, cli: hfCli(ctx.home, ctx.pin.hyperframes.version), version: ctx.pin.hyperframes.version });
/** Whether tools/bin holds exactly `want` (name -> link target) and the npx for `node`. */
function binHolds(ctx, want, node) {
  const npx = join(ctx.paths.bin, "npx");
  if (kindOf(npx) !== "file" || (statSync(npx).mode & 0o777) !== 0o755 || readFileSync(npx, "utf8") !== npxText(ctx, node)) return false;
  return LINKS.every((name) => {
    const link = join(ctx.paths.bin, name);
    return kindOf(link) === "link" && readlinkSync(link) === want[name] && existsSync(link);
  });
}

/** Whether Reel Kit's own ffmpeg and ffprobe are already in tools/ffmpeg-<version>/, stamped with the pin's: then the bin stage fetches
    nothing even when Studio's ffmpeg has no libvpx-vp9. */
export const ownFfmpegHere = (ctx) => stamped(ctx.paths.ffmpeg, ffmpegWant(ctx.pin)) && ["ffmpeg", "ffprobe"].every((name) => kindOf(join(ctx.paths.ffmpeg, name)) === "file");

/** Reel Kit's own ffmpeg and ffprobe 9.0.2, each from its pinned zip, in tools/ffmpeg-<version>/. */
async function ownFfmpeg(ctx, words) {
  const dir = ctx.paths.ffmpeg;
  const want = ffmpegWant(ctx.pin);
  if (ownFfmpegHere(ctx)) return dir;
  const made = fresh(ctx, dir);
  for (const name of ["ffmpeg", "ffprobe"]) {
    const zip = join(made, `${name}.zip`);
    await fetchChecked(ctx, { url: ctx.pin.ffmpeg[name].url, sha256: ctx.pin.ffmpeg[name].sha256, dest: zip, what: "Reel Kit's ffmpeg" });
    const got = await run(ctx, ctx.programs.unzip, ["-x", "-k", zip, made], plainEnv(ctx));
    if (got.code !== 0 || kindOf(join(made, name)) !== "file") {
      takeAway(ctx, made);
      throw fault(got.code !== 0 ? INSTALL_WHY.unpacked(words) : INSTALL_WHY.failed(words));
    }
    chmodSync(join(made, name), 0o755);
    takeAway(ctx, zip);
  }
  stamp(made, want);
  swapIn(ctx, made, dir);
  return dir;
}

const bin = {
  id: "bin",
  words: () => "The programs Reel Kit runs",
  targets: (ctx) => [ctx.paths.bin, ctx.paths.ffmpeg],
  // Planning knows no programs: tools/bin is here already when each link leads to a file and its npx serves the pin, and, when it
  // leads to Reel Kit's own ffmpeg, that ffmpeg is the pin's (so a pin that changes only it, within Reel Kit's version, makes bin
  // again, and Reel Kit's own check runs again on it). A run asks Studio's ffmpeg about its encoders and compares every link exactly
  // (make says "skipped" when they are all as they should be).
  here(ctx) {
    if (ctx.programs) return false;
    const leadsTo = (name) => {
      try {
        return readlinkSync(join(ctx.paths.bin, name));
      } catch {
        return "";
      }
    };
    const want = Object.fromEntries(LINKS.map((name) => [name, leadsTo(name)]));
    const own = ["ffmpeg", "ffprobe"];
    if (own.some((name) => want[name].startsWith(join(ctx.paths.tools, "ffmpeg-")))) {
      if (!ownFfmpegHere(ctx) || !own.every((name) => want[name] === join(ctx.paths.ffmpeg, name))) return false;
    }
    return want.python3 === interpreterOf(ctx) && binHolds(ctx, want, want.node);
  },
  async make(ctx) {
    const { programs } = ctx;
    const encoders = await run(ctx, programs.ffmpeg, ["-hide_banner", "-encoders"], plainEnv(ctx));
    const vp9 = encoders.code === 0 && /\blibvpx-vp9\b/.test(String(encoders.out ?? ""));
    const own = vp9 ? "" : await ownFfmpeg(ctx, this.words());
    const want = {
      node: programs.node,
      ffmpeg: vp9 ? programs.ffmpeg : join(own, "ffmpeg"),
      ffprobe: vp9 ? programs.ffprobe : join(own, "ffprobe"),
      python3: interpreterOf(ctx),
    };
    if (!existsSync(want.python3)) throw fault(INSTALL_WHY.failed(this.words()));
    if (binHolds(ctx, want, programs.node)) return "skipped";
    const made = fresh(ctx, ctx.paths.bin);
    for (const name of LINKS) symlinkSync(want[name], join(made, name));
    writeFileSync(join(made, "npx"), npxText(ctx, programs.node), { mode: 0o755 });
    chmodSync(join(made, "npx"), 0o755);
    swapIn(ctx, made, ctx.paths.bin);
    return "done";
  },
};

/** The line of Reel Kit's check that credits its maker, passed on once. */
const CREDIT = /^Reel Kit is part of/;

const check = {
  id: "check",
  words: () => "Reel Kit's own check",
  targets: (ctx) => [ctx.paths.setupVersion],
  here: () => false,
  // Only ever with --check: without it setup.sh and setup.py pip install unpinned packages and fetch what they like.
  async make(ctx) {
    const got = await run(ctx, ctx.programs.sh, [join(ctx.paths.kit, "setup", "setup.sh"), "--check"], quietEnv(ctx));
    const lines = String(got.out ?? "").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim() !== "");
    if (got.code !== 0 || lines.at(-1) !== "READY") throw fault(INSTALL_WHY.notReady);
    const made = fresh(ctx, ctx.paths.setupVersion, { folder: false });
    writeFileSync(made, `${ctx.version}\n`);
    swapIn(ctx, made, ctx.paths.setupVersion);
    return { credit: lines.find((l) => CREDIT.test(l)) ?? "" };
  },
};

/** The stages, in the order they run. */
export const STAGES = Object.freeze([
  kit,
  python,
  venvStage("venv", "Reel Kit's Python packages", "venv", "main"),
  venvStage("mp", "Reel Kit's tracking packages", "mp", "mp"),
  hyperframes,
  chrome,
  gsap,
  models,
  whisper,
  cutout,
  bin,
  check,
]);

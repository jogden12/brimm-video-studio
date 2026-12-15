// Reel Kit's local storyboard page, started under Studio's own sandbox (the RK21 fix wave's W3). `reelkit storyboard … local`
// (reel-kit-commands.js localPage) and the RK21 harness's `page` (spikes/2026-12-01-rk21-second-run/rk21.mjs) both start it through
// pageStart, so that what is tried by hand is the very thing a real edit gets: the same look over the folder, the same profile from the
// same inputs, the same command and the same environment. The page is KIT's storyboard/serve.py, Python's own http.server on
// `<project>/storyboard`: it follows links, what it serves is the worker's making, and her browser has the network. So it never runs
// bare. And it runs behind Studio's own guard (tool/reel-kit/serve-guard.py; Jason's decision of 15 Dec 2026), which refuses a request
// for any address but the page's own, and a note that is not JSON from the page itself: serve.py on its own takes a note from any page.
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { foldName, kitDir, reelKitEnv, reelKitHome, venvPython } from "./reel-kit.js";
import { pageProfile, sandboxProgram } from "./reel-kit-profile.js";
import { pinned } from "./reel-kit-state.js";
import { writeWhole } from "./reel-kit-worker-own.js";

/** Studio's guard in front of serve.py, in Studio's checkout `checkout` (tool/reel-kit/serve-guard.py): the page's Python runs it, and it
    runs serve.py, Reel Kit's file as it is, behind its checks. */
export const guardOf = (checkout) => join(checkout, "tool", "reel-kit", "serve-guard.py");

/** The local page's port and address: one page at a time on a Mac (serve.py serves 127.0.0.1 alone). */
export const PAGE_PORT = 8765;
export const PAGE_URL = `http://127.0.0.1:${PAGE_PORT}/`;

/** Whether everything under the folder `dir` is a plain file of its own or a real folder: no link, no file that is another name of a
    file elsewhere (a hard link, which is a plain file to any check of its path), no pipe, socket or device. At most 20,000 entries. */
export function plainTree(dir) {
  let seen = 0;
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      if (++seen > 20000) return false;
      const at = lstatSync(join(folder, name));
      if (at.isDirectory() ? !walk(join(folder, name)) : !at.isFile() || at.nlink !== 1) return false;
    }
    return true;
  };
  try {
    return walk(dir);
  } catch {
    return false;
  }
}

/** What starts the local page of the project `dir`, or why it is not started. Given `home`, `checkout` and this Mac's `facts` (what the
    profile is written from), `sandboxExec` (the sandbox program: macOS's own on a Mac, a test's stand-in in a test; reel-kit-profile.js
    sandboxProgram throws when it is not given, and for macOS's own under node's test runner), `profileFile` (where the profile is
    written whole, in Studio's own place) and `base` (the environment's base: HOME and LANG). In this order:
    - KIT's storyboard/serve.py must be there: `{ why: "kit" }` when it is not;
    - Studio's guard (guardOf `checkout`) must be a plain file there: `{ why: "guard" }` when it is not, and serve.py never runs bare;
    - the storyboard folder is found by going into it from the project itself (reel-kit-state.js pinned): only a real folder there,
      reached by no link, with a notes file that is a plain file or none yet, no entry named `storyboard` (which the page program
      would serve in its place), and looked over there by its own names (plainTree).
      Its real path is taken there, in the folder, never by resolving its path, which sandboxed code could have pointed at any other
      folder just after it was looked at (that folder would then be the page's to read, and its notes file to write). `{ why:
      "folder" }` otherwise;
    - the profile (reel-kit-profile.js pageProfile: that folder by the real path just taken, used as it is and refused when what is
      at that path is no longer it; its notes.json to write; the guard, by itself, to read; its own port and no other network) is
      written to `profileFile`: `{ why: "profile" }` when it can't be.
    Gives `{ program, args, env, storyboard }`: `program` and `args` are `sandbox-exec -f <profile> <Reel Kit's Python> -I <the guard>
    <serve.py> <storyboard> --port 8765` (the folder's real path, never the project: serve.py serves the folder it is given, as it holds
    no `storyboard` of its own), `env` Reel Kit's quiet environment, `storyboard` the folder's real path. Nothing is started here. */
export function pageStart({ home, dir, checkout, facts, sandboxExec, profileFile, base }) {
  const python = venvPython(home);
  const serve = join(kitDir(home), "storyboard", "serve.py");
  try {
    if (!lstatSync(serve).isFile()) return { why: "kit" };
  } catch {
    return { why: "kit" };
  }
  // Studio's own file, in its checkout, which no worker writes: its real path is taken for the profile, as Python's is.
  const guard = guardOf(checkout);
  let guardReal;
  try {
    if (!lstatSync(guard).isFile()) return { why: "guard" };
    guardReal = realpathSync(guard);
  } catch {
    return { why: "guard" };
  }
  let storyboard;
  try {
    storyboard = pinned(dir, () => {
      let notes = null;
      try {
        notes = lstatSync("notes.json");
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      if (notes !== null && !notes.isFile()) throw new Error("its notes file is not a plain file");
      // The page program is handed this folder, and serves its `storyboard` instead when it has one (its own look, which folds
      // case on the Mac's disk): that inner folder's page would be served, and her notes there, which the profile does not let it
      // write, lost. So any entry of that name, of whatever kind, refuses the start. It is read from the folder's own list of names,
      // each folded as Studio folds a name (foldName), so that it holds on a disk that does not fold case too.
      if (readdirSync(".").some((name) => foldName(name) === "storyboard")) throw new Error("it holds a storyboard of its own");
      // Looked over from inside it, by its own names.
      if (!plainTree(".")) throw new Error("it holds what is no plain file or folder of its own");
      return realpathSync.native(".");
    }, { into: ["storyboard"] });
  } catch {
    return { why: "folder" };
  }
  const program = sandboxProgram(sandboxExec, "the local storyboard page");
  let real = python;
  try {
    real = realpathSync(python);
  } catch {
    // The profile then names it as it is: a Python that is not there does not start.
  }
  try {
    writeWhole(profileFile, pageProfile({ checkout, kit: kitDir(home), rkHome: reelKitHome(home), facts, storyboard, programs: [python, real], scripts: [guard, guardReal], port: PAGE_PORT }));
  } catch {
    return { why: "profile" };
  }
  // The page program is handed the folder's own real path, never the project: given the project it would resolve the path again at
  // every request, and serve the project's own root once its storyboard was gone. It is run by the guard, with its own arguments.
  return { program, args: ["-f", profileFile, python, "-I", guard, serve, storyboard, "--port", String(PAGE_PORT)], env: reelKitEnv({ home, node: process.execPath, base }), storyboard };
}

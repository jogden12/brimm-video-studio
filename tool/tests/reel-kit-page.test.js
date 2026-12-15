// The sandbox-exec profile Reel Kit's local storyboard page runs in (reel-kit-profile.js pageProfile; the RK21 fix wave's W3). The page
// is Python's own http.server on <project>/storyboard, which follows links, and what it serves was made by the worker and is opened in
// her browser. No test runs the real sandbox-exec: the profile is text, read here rule by rule, the last match holding.
import { describe, it, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { pageStart } from "../reel-kit-page.js";
import { pageProfile } from "../reel-kit-profile.js";
import { pinHooks } from "../reel-kit-state.js";
import { factsOf } from "../settings.js";

const FIXED = "/Users/sallie";
const facts = factsOf(FIXED, { root: `${FIXED}/Dropbox/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
const project = `${FIXED}/BRIMM Video Work/Pricing/Pricing, Reel 2 Reel Kit v1`;
const storyboard = `${project}/storyboard`;
const python = `${reelKitHome(FIXED)}/tools/python/cpython-3.12.14-macos-aarch64-none/bin/python3.12`;
/** Studio's guard in front of serve.py (tool/reel-kit/serve-guard.py), which the page's Python runs first: read by itself, from Studio's checkout. */
const guard = `${FIXED}/Studio/tool/reel-kit/serve-guard.py`;
const given = { checkout: `${FIXED}/Studio`, kit: kitDir(FIXED), rkHome: reelKitHome(FIXED), facts, storyboard, programs: [python], scripts: [guard], port: 8765 };

/** The paths a rule's filters name: [kind, path] for each `(literal "…")`, `(subpath "…")` and `(regex "…")` of one line. */
const filtersOf = (line) => [...line.matchAll(/\((literal|subpath|regex) "((?:[^"\\]|\\.)*)"\)/g)].map(([, kind, path]) => [kind, path.replace(/\\(.)/g, "$1")]);
const matches = ([kind, at], path) => (kind === "literal" ? path === at : kind === "subpath" ? path === at || path.startsWith(`${at}/`) : new RegExp(at).test(path));
/** Whether `op` (a rule's start: "file-read*", "file-write*") is allowed for `path` under the profile: the last rule that names it. */
function allowed(text, op, path) {
  let verdict = false;
  for (const line of text.split("\n")) {
    const rule = /^\((allow|deny) (\S+)/.exec(line);
    if (!rule) continue;
    const covers = rule[2] === op || (op === "file-read*" && rule[2] === "file-read*") || (op === "file-write*" && rule[2] === "file-write*");
    if (covers && filtersOf(line).some((filter) => matches(filter, path))) verdict = rule[1] === "allow";
  }
  return verdict;
}

describe("the profile of the local storyboard page", () => {
  const text = pageProfile(given);

  it("allows nothing it does not name, and reads the storyboard, Reel Kit's own page program and its Python, and no more of the home", () => {
    assert.ok(text.startsWith("(version 1)\n(deny default)\n"));
    for (const path of [`${storyboard}/index.html`, `${storyboard}/frames/f001.jpg`, `${storyboard}/notes.json`, `${kitDir(FIXED)}/storyboard/serve.py`, python, `${reelKitHome(FIXED)}/.venv/pyvenv.cfg`, guard]) {
      assert.ok(allowed(text, "file-read*", path), path);
    }
    // Of Studio's checkout, the guard alone: not the folder it is in, nor anything beside it.
    for (const path of [
      `${project}/source/clip.mp4`, `${project}/edit.py`, `${project}/studio.json`, `${FIXED}/.ssh/id_ed25519`, `${FIXED}/Documents/taxes.pdf`,
      `${FIXED}/Dropbox/BRIMM Video/notes.txt`, `${FIXED}/Studio/tool/settings.js`, `${FIXED}/Studio/tool/reel-kit/style-offline.py`, `${FIXED}/Studio/tool/reel-kit`,
      `${reelKitHome(FIXED)}/tools/studio/hf-answers/x/out`, `${reelKitHome(FIXED)}/style/STYLE.md`
    ]) {
      assert.ok(!allowed(text, "file-read*", path), path);
    }
    assert.ok(!allowed(text, "file-read*", `${storyboard}/.env`), "a .env in the storyboard is not read, so not served");
  });

  it("writes the storyboard's notes file and nothing else of hers", () => {
    assert.ok(allowed(text, "file-write*", `${storyboard}/notes.json`));
    for (const path of [`${storyboard}/index.html`, `${storyboard}/notes.json.bak`, `${storyboard}/frames/f001.jpg`, `${project}/studio.json`, `${FIXED}/Documents/x`, `${kitDir(FIXED)}/storyboard/serve.py`]) {
      assert.ok(!allowed(text, "file-write*", path), path);
    }
  });

  it("listens on its own port on this Mac and has no other network", () => {
    assert.deepEqual(text.split("\n").filter((line) => /network/.test(line)), [
      "(deny network*)", '(allow network-bind (local ip "localhost:8765"))', '(allow network-inbound (local ip "localhost:8765"))'
    ]);
    assert.ok(!/network-outbound/.test(text), "it reaches nothing, on this Mac or off it");
    assert.throws(() => pageProfile({ ...given, port: 80 }), /port/);
    assert.throws(() => pageProfile({ ...given, port: "8765; (allow default)" }), /port/);
  });

  it("holds exactly these process and Mach rules: it runs its Python and nothing else, starts no process, and asks no Launch Services", () => {
    // Nor reads any preference domain: only HyperFrames' Chrome does (RENDER-3), and the page's exact lists below filter by rule.
    assert.doesNotMatch(text, /user-preference-read/);
    const held = text.split("\n").filter((line) => /^\(allow (signal|process|mach)/.test(line));
    assert.deepEqual(held, [
      `(allow process-exec (literal "${python}"))`, "(allow process-info* (target same-sandbox))", "(allow signal (target same-sandbox))",
      '(allow mach-lookup (global-name "com.apple.system.logger") (global-name "com.apple.logd") (global-name "com.apple.system.notification_center") (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.system.opendirectoryd.membership") (global-name "com.apple.cfprefsd.daemon") (global-name "com.apple.cfprefsd.agent"))'
    ]);
  });

  it("reads exactly these places of the system, and of hers only the storyboard, Reel Kit's page program and its Python (after RK21's run of it under the real sandbox)", () => {
    const D = "/System/Volumes/Data";
    const K = kitDir(FIXED);
    const R = reelKitHome(FIXED);
    const lines = text.split("\n");
    assert.deepEqual(lines.filter((line) => /^\((allow|deny) (file-read\*|file-write|process-exec)/.test(line)).filter((line) => !line.startsWith("(deny file-read* (subpath")), [
      `(allow process-exec (literal "${python}"))`,
      '(allow file-read* (literal "/") (subpath "/System/Library") (subpath "/System/Cryptexes/OS") (subpath "/System/Volumes/Preboot/Cryptexes/OS") (subpath "/usr/lib") (subpath "/usr/share") (subpath "/private/var/db/timezone") (literal "/dev/null") (literal "/dev/zero") (literal "/dev/random") (literal "/dev/urandom") (literal "/dev/autofs_nowait") (literal "/dev/dtracehelper"))',
      `(allow file-read* (literal "${python}"))`,
      `(allow file-read* (literal "${guard}"))`,
      `(allow file-read* (subpath "${storyboard}") (subpath "${D}${storyboard}") (subpath "${K}/storyboard") (subpath "${D}${K}/storyboard") (subpath "${R}/.venv") (subpath "${D}${R}/.venv") (subpath "${R}/tools/python") (subpath "${D}${R}/tools/python"))`,
      '(deny file-read* (regex "/\\\\.[eE][nN][vV](\\\\.[^/]*)?$"))',
      `(allow file-write* (literal "${storyboard}/notes.json") (literal "${D}${storyboard}/notes.json"))`,
      '(allow file-write-data (literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper"))'
    ]);
    // Only the names of the folders on the way to those, and of the system's own links: never what is in them.
    const looks = lines.filter((line) => line.startsWith("(allow file-read-metadata"));
    assert.equal(looks.length, 1);
    const ways = (path) => {
      const all = [];
      for (let at = dirname(path); at !== "/"; at = dirname(at)) all.push(at);
      return all;
    };
    const expected = new Set(["/", "/etc", "/tmp", "/var", "/private", "/private/var", "/private/var/db", "/private/etc", "/private/etc/localtime", "/System", "/System/Cryptexes",
      "/System/Volumes", "/System/Volumes/Preboot", "/System/Volumes/Preboot/Cryptexes", "/System/Volumes/Data", "/System/Volumes/Data/private", "/usr", "/dev",
      ...[storyboard, `${K}/storyboard`, `${R}/.venv`, `${R}/tools/python`].flatMap((path) => [...ways(path), ...ways(`${D}${path}`)]), ...ways(python), ...ways(guard)]);
    assert.deepEqual(new Set(filtersOf(looks[0]).map(([kind, path]) => (assert.equal(kind, "literal"), path))), expected);
  });

  it("serves nothing of the system a link could lead to that the page does not need: its settings, its other programs, Homebrew's, the Mac's own Library", () => {
    for (const path of ["/etc/hosts", "/private/etc/hosts", "/private/etc/passwd", "/private/etc/ssh/ssh_config", "/Library/Preferences/com.apple.loginwindow.plist", "/Library/Keychains/System.keychain",
      "/opt/homebrew/etc/my.cnf", "/bin/sh", "/sbin/mount", "/usr/local/etc/x", "/usr/bin/ssh", "/private/var/db/dyld/x", "/private/var/select/sh", "/dev/tty", "/dev/disk0", "/System/Volumes/Data/private/etc/hosts",
      "/System/Volumes/Data/Library/Keychains/System.keychain"]) {
      assert.ok(!allowed(text, "file-read*", path), path);
    }
    for (const path of ["/System/Library/Frameworks/CoreFoundation.framework/Versions/A/CoreFoundation", "/usr/lib/dyld", "/usr/share/locale/en_US.UTF-8/LC_CTYPE",
      "/private/var/db/timezone/zoneinfo/America/Chicago", "/System/Volumes/Preboot/Cryptexes/OS/System/Library/dyld/dyld_shared_cache_arm64e", "/dev/urandom"]) {
      assert.ok(allowed(text, "file-read*", path), path);
    }
    assert.ok(!/\(allow process-fork\)/.test(text), "it starts no process of its own: its server answers on threads");
    assert.ok(!/\(allow process-exec\)/.test(text), "it runs no program but its Python");
  });

  it("refuses a storyboard that is no whole path, and a path the profile can't hold", () => {
    assert.throws(() => pageProfile({ ...given, storyboard: "storyboard" }));
    assert.throws(() => pageProfile({ ...given, scripts: ["serve-guard.py"] }), /whole path/);
    assert.throws(() => pageProfile({ ...given, storyboard: `${project}/story"board\n` }));
  });
});

describe("the start of the local storyboard page", () => {
  const homes = [];
  after(() => {
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  });
  afterEach(() => {
    pinHooks.afterRun = null;
    pinHooks.beforeStep = null;
  });
  /** A made-up Mac with Reel Kit's page program in place and one project with a storyboard; and what pageStart is given. */
  function world() {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "rk page-")));
    homes.push(home);
    mkdirSync(join(kitDir(home), "storyboard"), { recursive: true });
    writeFileSync(join(kitDir(home), "storyboard", "serve.py"), "# made up\n");
    mkdirSync(dirname(venvPython(home)), { recursive: true });
    writeFileSync(venvPython(home), "#!/bin/sh\n");
    // Studio's checkout, with its guard in front of serve.py.
    mkdirSync(join(home, "Studio", "tool", "reel-kit"), { recursive: true });
    writeFileSync(join(home, "Studio", "tool", "reel-kit", "serve-guard.py"), "# made up\n");
    const project = join(home, "BRIMM Video Work", "Pricing", "Pricing, Reel 2 Reel Kit v1");
    mkdirSync(join(project, "storyboard", "frames"), { recursive: true });
    writeFileSync(join(project, "storyboard", "index.html"), "<!doctype html><title>the storyboard</title>");
    writeFileSync(join(project, "storyboard", "frames", "f001.jpg"), "a frame");
    const profileFile = join(home, "Library", "Application Support", "BRIMM Video", "storyboard-local.sb");
    const given = {
      home, dir: project, checkout: join(home, "Studio"), facts: factsOf(home, { root: join(home, "Dropbox", "BRIMM Video"), machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} }),
      sandboxExec: join(home, "sandbox-exec"), profileFile, base: { HOME: home }
    };
    return { home, project, storyboard: join(project, "storyboard"), profileFile, given };
  }
  /** Run `swap` once, right after pageStart has left the storyboard folder it went into (the pin that steps into `storyboard`). */
  const afterThePin = (swap) => {
    let inside = false;
    let done = false;
    pinHooks.beforeStep = (name) => {
      if (name === "storyboard") inside = true;
    };
    pinHooks.afterRun = () => {
      if (!inside || done) return;
      done = true;
      swap();
    };
  };

  it("hands the page program the storyboard folder's own real path, and writes a profile that names that folder alone", () => {
    const w = world();
    const start = pageStart(w.given);
    assert.equal(start.why, undefined);
    assert.equal(start.storyboard, w.storyboard);
    // Reel Kit's serve.py runs behind Studio's guard: the page's Python runs the guard, which runs serve.py as it is.
    const guarding = join(w.home, "Studio", "tool", "reel-kit", "serve-guard.py");
    assert.deepEqual(start.args, ["-f", w.profileFile, venvPython(w.home), "-I", guarding, join(kitDir(w.home), "storyboard", "serve.py"), w.storyboard, "--port", "8765"]);
    assert.ok(!start.args.includes(w.project), "never the project, which the page program would resolve again, and fall back to when its storyboard is gone");
    const profile = readFileSync(w.profileFile, "utf8");
    assert.ok(profile.includes(`(subpath "${w.storyboard}")`));
    assert.ok(profile.includes(`(allow file-write* (literal "${w.storyboard}/notes.json")`));
    assert.ok(profile.includes(`(allow file-read* (literal "${guarding}"))`), "and reads the guard by itself");
  });

  it("starts nothing when Studio's guard is not in its checkout: serve.py never runs bare", () => {
    const w = world();
    rmSync(join(w.home, "Studio", "tool", "reel-kit", "serve-guard.py"));
    assert.equal(pageStart(w.given).why, "guard");
    assert.ok(!existsSync(w.profileFile));
    mkdirSync(join(w.home, "Studio", "tool", "reel-kit", "serve-guard.py"));
    assert.equal(pageStart(w.given).why, "guard", "a folder of that name is no guard");
  });

  it("writes no profile for another folder when a link is put at the storyboard's real path just after it was gone into", () => {
    // Two swaps a worker's left-over process would time: to another folder of hers that holds a page, and to her whole home.
    for (const target of ["another folder", "the home"]) {
      const w = world();
      const other = join(w.home, "Her other folder");
      mkdirSync(other);
      writeFileSync(join(other, "index.html"), "<!doctype html><title>hers</title>");
      writeFileSync(join(other, "private.txt"), "hers\n");
      const to = target === "the home" ? w.home : other;
      afterThePin(() => {
        renameSync(w.storyboard, `${w.storyboard} away`);
        symlinkSync(to, w.storyboard);
      });
      const start = pageStart(w.given);
      assert.equal(start.why, "profile", `${target}: nothing is started`);
      assert.ok(!existsSync(w.profileFile), `${target}: no profile was written`);
    }
  });

  it("starts nothing when the folder holds an entry named storyboard, in any case: the page program would serve that one instead, and her notes there could not be saved", () => {
    // Read from the folder's own list of names, folded as Studio folds a name (reel-kit.js foldName), so that the check holds on a disk
    // that does not fold case too (Linux's, in CI): one in other letters, or in letters only that folding takes for the same, is refused.
    for (const [name, make] of [["storyboard", "folder"], ["storyboard", "file"], ["Storyboard", "folder"], ["STORYBOARD", "file"], ["\uff53\uff54\uff4f\uff52\uff59\uff42\uff4f\uff41\uff52\uff44", "folder"]]) {
      const w = world();
      const at = join(w.storyboard, name);
      if (make === "folder") {
        mkdirSync(at);
        writeFileSync(join(at, "index.html"), "<!doctype html><title>another page</title>");
      } else writeFileSync(at, "not a folder");
      assert.equal(pageStart(w.given).why, "folder", `${name}, a ${make}`);
      assert.ok(!existsSync(w.profileFile), `${name}, a ${make}`);
    }
  });

  it("looks the folder over from inside it: a link, or a file with a second name, starts nothing", () => {
    const w = world();
    symlinkSync(w.home, join(w.storyboard, "frames", "h"));
    assert.equal(pageStart(w.given).why, "folder");
    assert.ok(!existsSync(w.profileFile));
  });
});

describe("the page's profile is given its folder by the folder's own real path", () => {
  it("throws for a path that is not its own real path: a link is never resolved into the profile", () => {
    const top = realpathSync(mkdtempSync(join(tmpdir(), "rk page link-")));
    try {
      mkdirSync(join(top, "home", "real"), { recursive: true });
      symlinkSync(join(top, "home", "real"), join(top, "home", "storyboard"));
      const facts2 = factsOf(join(top, "home"), { root: join(top, "home", "Dropbox", "BRIMM Video"), machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
      const more = { checkout: join(top, "Studio"), kit: join(top, "kit"), rkHome: join(top, "rk"), facts: facts2, programs: [], port: 8765 };
      assert.throws(() => pageProfile({ ...more, storyboard: join(top, "home", "storyboard") }), /real path/);
      const text = pageProfile({ ...more, storyboard: join(top, "home", "real") });
      assert.ok(text.includes(`(subpath "${join(top, "home", "real")}")`));
    } finally {
      rmSync(top, { recursive: true, force: true });
    }
  });
});

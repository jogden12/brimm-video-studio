// The sandbox-exec profile Reel Kit's local storyboard page runs in (reel-kit-profile.js pageProfile; the RK21 fix wave's W3). The page
// is Python's own http.server on <project>/storyboard, which follows links, and what it serves was made by the worker and is opened in
// her browser. No test runs the real sandbox-exec: the profile is text, read here rule by rule, the last match holding.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { kitDir, reelKitHome } from "../reel-kit.js";
import { pageProfile } from "../reel-kit-profile.js";
import { factsOf } from "../settings.js";

const FIXED = "/Users/sallie";
const facts = factsOf(FIXED, { root: `${FIXED}/Dropbox/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
const project = `${FIXED}/BRIMM Video Work/Pricing/Pricing, Reel 2 Reel Kit v1`;
const storyboard = `${project}/storyboard`;
const python = `${reelKitHome(FIXED)}/tools/python/cpython-3.12.14-macos-aarch64-none/bin/python3.12`;
const given = { checkout: `${FIXED}/Studio`, kit: kitDir(FIXED), rkHome: reelKitHome(FIXED), facts, storyboard, programs: [python], port: 8765 };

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
    for (const path of [`${storyboard}/index.html`, `${storyboard}/frames/f001.jpg`, `${storyboard}/notes.json`, `${kitDir(FIXED)}/storyboard/serve.py`, python, `${reelKitHome(FIXED)}/.venv/pyvenv.cfg`]) {
      assert.ok(allowed(text, "file-read*", path), path);
    }
    for (const path of [
      `${project}/source/clip.mp4`, `${project}/edit.py`, `${project}/studio.json`, `${FIXED}/.ssh/id_ed25519`, `${FIXED}/Documents/taxes.pdf`,
      `${FIXED}/Dropbox/BRIMM Video/notes.txt`, `${FIXED}/Studio/tool/settings.js`, `${reelKitHome(FIXED)}/tools/studio/hf-answers/x/out`, `${reelKitHome(FIXED)}/style/STYLE.md`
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

  it("holds exactly these process and Mach rules: no Launch Services, nothing that starts a program outside it", () => {
    const held = text.split("\n").filter((line) => /^\(allow (signal|process|mach)/.test(line));
    assert.deepEqual(held, [
      "(allow process-fork)", "(allow process-exec)", "(allow process-info* (target same-sandbox))", "(allow signal (target same-sandbox))",
      '(allow mach-lookup (global-name "com.apple.system.logger") (global-name "com.apple.logd") (global-name "com.apple.system.notification_center") (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.system.opendirectoryd.membership") (global-name "com.apple.cfprefsd.daemon") (global-name "com.apple.cfprefsd.agent"))'
    ]);
  });

  it("refuses a storyboard that is no whole path, and a path the profile can't hold", () => {
    assert.throws(() => pageProfile({ ...given, storyboard: "storyboard" }));
    assert.throws(() => pageProfile({ ...given, storyboard: `${project}/story"board\n` }));
  });
});

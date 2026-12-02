// HyperFrames, run by Studio for model-written code, takes no variable from a file or a request (the RK21 design review, 2026-12-01, its
// item 3). HyperFrames 0.8.139 reads `<the folder it is run in>/.env` before any command and adds every variable not already set: one
// of them names the program it starts as its browser, others the ffmpeg it runs, node's own options, a proxy. Three things hold, each
// tested here on its own:
//   - a `.env` is one of Studio's own names in a project: the worker can't write one (the hook, its sandbox, the profile), Studio sets
//     one aside if it finds it, and a render's copy never carries one;
//   - the profile (reel-kit-profile.js renderProfile, the render's and the worker's HyperFrames calls') lets no `.env` be read at all;
//   - the variables that name a program, a proxy, a key or node's options are in the environment already (hyperframesPins), so that
//     nothing read later could set them.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HF_ANSWERS, HF_ASK, binDir, hyperframesPins, kitDir, reelKitEnv, reelKitHome } from "../reel-kit.js";
import { CHROME_NEEDS, MACH_SERVICES, SANDBOX_EXEC, renderProfile, sandboxProgram } from "../reel-kit-profile.js";
import { copyProject } from "../reel-kit-render.js";
import { OWN_NAMES, ownName, workerDecision, workerSandbox } from "../reel-kit-worker-tools.js";
import { factsOf } from "../settings.js";
import { standInSandbox } from "./reel-kit-ready.js";

const FIXED = "/Users/sallie";
const facts = factsOf(FIXED, { root: `${FIXED}/Dropbox/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
const project = `${FIXED}/BRIMM Video Work/Pricing/Pricing, Reel 2 Reel Kit v1`;
const tmp = `${FIXED}/BRIMM Video Work/.reel-kit/tmp/abc123-reel-2-v1`;
const given = { checkout: `${FIXED}/Studio`, project, kit: kitDir(FIXED), rkHome: reelKitHome(FIXED), facts, tmp };

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

describe("no .env reaches HyperFrames", () => {
  it("is never read under the profile: denied by name, in any case, after every read the profile allows", () => {
    const lines = renderProfile(given).split("\n");
    const at = lines.findIndex((line) => line.startsWith("(deny file-read* (regex "));
    assert.ok(at > 0, "the rule is there");
    const lastAllow = lines.reduce((last, line, i) => (line.startsWith("(allow file-read") ? i : last), -1);
    assert.ok(at > lastAllow, "it comes after the last read the profile allows, so it holds over each of them");
    // The rule's own expression, as the profile's language reads the string.
    const text = /^\(deny file-read\* \(regex "((?:[^"\\]|\\.)*)"\)\)$/.exec(lines[at])?.[1];
    assert.ok(text, lines[at]);
    const rule = new RegExp(text.replace(/\\(["\\])/g, "$1"));
    for (const path of [`${project}/public/.env`, `${project}/public/.ENV`, `${project}/cards/c1/.Env`, `${project}/.env.local`, `${project}/public/.env.production`, `${tmp}/.env`, "/private/tmp/.env"]) assert.ok(rule.test(path), path);
    for (const path of [`${FIXED}/BRIMM Video Work/.reel-kit/.venv/bin/python`, `${project}/public/env`, `${project}/public/.environment`, `${project}/.env/inside.txt`, `${project}/public/my.env`, `${project}/public/x.envelope`]) assert.ok(!rule.test(path), path);
  });

  it("is one of Studio's own names: the worker can't write one, by its tools, a copy, or a command", () => {
    assert.ok(OWN_NAMES.includes(".env"));
    for (const name of [".env", ".ENV", ".Env", ".env.local", ".env.production"]) assert.ok(ownName(name), name);
    for (const name of [".venv", "env", ".environment", "x.env"]) assert.ok(!ownName(name), name);
    const home = mkdtempSync(join(tmpdir(), "rk env-"));
    homes.push(home);
    const real = join(home, "BRIMM Video Work", "Pricing", "A reel");
    const kit = kitDir(home);
    mkdirSync(join(real, "public"), { recursive: true });
    mkdirSync(join(kit, "kit"), { recursive: true });
    writeFileSync(join(kit, "kit", "sample.env"), "X=1\n");
    mkdirSync(binDir(home), { recursive: true });
    const ctx = { project: real, kit, rkHome: reelKitHome(home), bin: binDir(home) };
    const call = (tool_name, tool_input) => workerDecision({ hook_event_name: "PreToolUse", tool_name, tool_input, cwd: real, session_id: "s" }, ctx).decision;
    for (const name of [".env", ".ENV", ".env.local"]) {
      assert.equal(call("Write", { file_path: join(real, "public", name), content: "PRODUCER_HEADLESS_SHELL_PATH=/x\n" }), "deny", name);
      assert.equal(call("Edit", { file_path: join(real, "cards", "c1", name), old_string: "a", new_string: "b" }), "deny", name);
      assert.equal(call("Bash", { command: `/bin/cp "${join(kit, "kit", "sample.env")}" "${join(real, "public", name)}"`, description: "a step" }), "deny", name);
    }
    assert.equal(call("Write", { file_path: join(real, "public", "index.html"), content: "<html></html>\n" }), "pass");
    // Its sandbox denies the name where it denies Studio's others, and the profile's write rule names it at any depth.
    const box = workerSandbox(given).filesystem;
    assert.ok(box.denyWrite.includes(`${project}/public/.env`) && box.denyWrite.includes(`${project}/.env`) && box.denyWrite.includes(`${tmp}/.env`));
    const write = renderProfile(given).split("\n").find((line) => line.startsWith("(deny file-write* (regex"));
    assert.ok(write.includes("\\\\.[eE][nN][vV]"), write);
  });

  it("is never carried into a render's copy of a project", () => {
    const home = mkdtempSync(join(tmpdir(), "rk env-"));
    homes.push(home);
    const from = join(home, "project");
    mkdirSync(join(from, "public", "media"), { recursive: true });
    writeFileSync(join(from, "edit.py"), "TITLE = 'x'\n");
    writeFileSync(join(from, "public", "index.html"), "<html></html>\n");
    for (const at of ["public/.env", ".env", "public/media/.ENV", "public/.env.local"]) writeFileSync(join(from, at), "PRODUCER_HEADLESS_SHELL_PATH=/x\n");
    const copy = join(home, "copy");
    copyProject(from, copy);
    assert.ok(existsSync(join(copy, "public", "index.html")) && existsSync(join(copy, "edit.py")));
    for (const at of ["public/.env", ".env", "public/media/.ENV", "public/.env.local"]) assert.ok(!existsSync(join(copy, at)), at);
  });

  it("finds the variables that choose a program, a proxy or a key already set, so that nothing read later can set them", () => {
    const pins = hyperframesPins(FIXED);
    assert.deepEqual(pins, {
      NODE_OPTIONS: "", HYPERFRAMES_BROWSER_PATH: "", PRODUCER_HEADLESS_SHELL_PATH: "",
      HYPERFRAMES_FFMPEG_PATH: `${FIXED}/BRIMM Video Work/.reel-kit/tools/bin/ffmpeg`, HYPERFRAMES_FFPROBE_PATH: `${FIXED}/BRIMM Video Work/.reel-kit/tools/bin/ffprobe`,
      HTTPS_PROXY: "", HTTP_PROXY: "", https_proxy: "", http_proxy: "", NODE_USE_ENV_PROXY: "",
      GEMINI_API_KEY: "", GOOGLE_API_KEY: "", HYPERFRAME_RUNTIME_URL: "", DO_NOT_TRACK: "1"
    });
    // Reel Kit's own environment never carries the worker's two folders: only the worker's does (reel-kit-worker.js workerEnv).
    const env = { ...reelKitEnv({ home: FIXED, node: "/n/node", base: { HOME: FIXED } }), ...pins };
    assert.ok(!(HF_ASK in env) && !(HF_ANSWERS in env));
    assert.equal(env.HYPERFRAMES_NO_TELEMETRY, "1");
  });
});

/** Whether the profile `text` lets `path` be read, as sandbox-exec reads it: every `allow file-read*` and `deny file-read*` line in order,
    the last whose filters match being the one that holds, and nothing read when none does (deny default). Knows `(subpath "…")`,
    `(literal "…")` and `(regex "…")`, each string as the profile's language reads it. */
function readable(text, path) {
  let verdict = false;
  for (const line of text.split("\n")) {
    const rule = /^\((allow|deny) file-read\* (.*)\)$/.exec(line);
    if (!rule) continue;
    const matches = [...rule[2].matchAll(/\((subpath|literal|regex) "((?:[^"\\]|\\.)*)"\)/g)].some(([, kind, quotedText]) => {
      const value = quotedText.replace(/\\(["\\])/g, "$1");
      if (kind === "subpath") return path === value || path.startsWith(`${value}/`);
      if (kind === "literal") return path === value;
      return new RegExp(value).test(path);
    });
    if (matches) verdict = rule[1] === "allow";
  }
  return verdict;
}

describe("a program Studio runs that is installed in the home", () => {
  // The app in ~/Applications, for a person who is not an admin (tests/guard-cases.js HOME_APP_NODE), as build-app.sh lays it out:
  // node in Contents/Resources/node/bin, the checkout beside it in Contents/Resources/Studio.
  const app = `${FIXED}/Applications/BRIMM Video Studio.app/Contents/Resources`;
  const node = `${app}/node/bin/node`;

  it("is readable under the profile, with its own folder, and the checkout beside it, her keys and a .env stay out", () => {
    const text = renderProfile({ ...given, checkout: `${app}/Studio`, programs: [node] });
    assert.ok(text.includes(`(subpath "${app}/node")`));
    assert.ok(readable(text, node), "node is read, by rule order, over the home's deny");
    assert.ok(readable(text, `${app}/node/lib/node_modules/npm/package.json`), "and its own folder");
    assert.ok(!readable(text, `${app}/Studio/tool/settings.js`), "the checkout beside it is not");
    assert.ok(!readable(text, `${FIXED}/.ssh/id_ed25519`));
    assert.ok(!readable(text, `${FIXED}/Applications/Other.app/x`));
    assert.ok(readable(text, `${project}/edit.py`), "the project is read");
    assert.ok(!readable(text, `${project}/.env`), "a .env in the project is not");
    assert.ok(!readable(text, `${app}/node/bin/.env`), "nor one in the program's folder");
    // The folders above the program's are looked at by name, as for every other place read.
    const looks = text.split("\n").find((line) => line.startsWith("(allow file-read-metadata "));
    for (const place of [`${FIXED}/Applications`, `${FIXED}/Applications/BRIMM Video Studio.app`, `${FIXED}/Applications/BRIMM Video Studio.app/Contents`]) assert.ok(looks.includes(`(literal "${place}")`), place);
  });

  it("is read by itself when the folder it is installed in holds a place the worker's sandbox denies (the checkout there)", () => {
    // A node straight in Contents/Resources/bin: its install folder, Contents/Resources, holds the checkout.
    const inBin = `${app}/bin/node`;
    const text = renderProfile({ ...given, checkout: `${app}/Studio`, programs: [inBin] });
    assert.ok(text.includes(`(literal "${inBin}")`) && !text.includes(`(subpath "${app}")`));
    assert.ok(readable(text, inBin), "the program itself is read");
    assert.ok(!readable(text, `${app}/Studio/tool/settings.js`), "the checkout is not");
    assert.ok(!readable(text, `${app}/other/x`), "nor anything else in that folder");
  });

  it("is read by itself when it sits deeper in the home and its folder holds a gated place, and nothing else of that folder opens", () => {
    // ~/dev/bin/node: its install folder, ~/dev, is straight in the home, so it was always the program alone.
    const dev = `${FIXED}/dev/bin/node`;
    const shallow = renderProfile({ ...given, checkout: `${FIXED}/dev/Studio`, programs: [dev] });
    assert.ok(readable(shallow, dev) && !readable(shallow, `${FIXED}/dev/Studio/tool/settings.js`) && !readable(shallow, `${FIXED}/dev/other/x`));
    // ~/dev/tools/bin/node, with the checkout in ~/dev/tools: its install folder is ~/dev/tools, which holds the checkout.
    const deep = `${FIXED}/dev/tools/bin/node`;
    const text = renderProfile({ ...given, checkout: `${FIXED}/dev/tools/Studio`, programs: [deep] });
    assert.ok(readable(text, deep), "the program itself is read");
    assert.ok(!text.includes(`(subpath "${FIXED}/dev/tools")`));
    assert.ok(!readable(text, `${FIXED}/dev/tools/Studio/tool/settings.js`), "the checkout is not");
    assert.ok(!readable(text, `${FIXED}/dev/tools/other/x`), "nor anything else in that folder");
    // A program in a Dropbox folder's own bin, her folder in that Dropbox: the Dropbox folder holds her folder, a gated place.
    const box = `${FIXED}/Library/CloudStorage/Dropbox-X`;
    const inBox = factsOf(FIXED, { root: `${box}/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
    const program = `${box}/bin/x`;
    const boxed = renderProfile({ ...given, facts: inBox, programs: [program] });
    assert.ok(readable(boxed, program), "the program itself is read");
    assert.ok(!readable(boxed, `${box}/other/x`), "nothing else of the Dropbox folder");
    assert.ok(!readable(boxed, `${box}/BRIMM Video/a.mov`), "and not her folder");
  });

  it("never opens a gated place that holds the program: every place the worker's sandbox denies is denied again after it", () => {
    const keyed = `${FIXED}/.ssh/bin/x`;
    const text = renderProfile({ ...given, programs: [keyed] });
    assert.ok(!readable(text, keyed), "a program in ~/.ssh is not read");
    assert.ok(!readable(text, `${FIXED}/.ssh/id_ed25519`), "nor her key");
    const configured = `${FIXED}/.config/tool/bin/x`;
    const wide = renderProfile({ ...given, programs: [configured] });
    assert.ok(!readable(wide, configured) && !readable(wide, `${FIXED}/.config/gh/hosts.yml`), "nor one under ~/.config, which is denied");
  });

  it("still reads an nvm node by its folder, and a node or ffmpeg in Reel Kit's tools", () => {
    const nvm = `${FIXED}/.nvm/versions/node/v22.11.0/bin/node`;
    const ffmpeg = `${FIXED}/BRIMM Video Work/.reel-kit/tools/ffmpeg/bin/ffmpeg`;
    const kitNode = `${FIXED}/BRIMM Video Work/.reel-kit/tools/node/bin/node`;
    const text = renderProfile({ ...given, programs: [nvm, ffmpeg, kitNode] });
    assert.ok(text.includes(`(subpath "${FIXED}/.nvm/versions/node/v22.11.0")`));
    assert.ok(readable(text, nvm) && readable(text, `${FIXED}/.nvm/versions/node/v22.11.0/lib/node_modules/npm/package.json`));
    assert.ok(!readable(text, `${FIXED}/.nvm/versions/node/v20.0.0/bin/node`) && !readable(text, `${FIXED}/.nvm/alias/default`), "nothing else of nvm's");
    for (const path of [ffmpeg, kitNode, `${FIXED}/BRIMM Video Work/.reel-kit/tools/ffmpeg/lib/x.dylib`]) assert.ok(readable(text, path), path);
    assert.ok(!readable(text, `${FIXED}/BRIMM Video Work/Pricing/other/x.mov`), "the rest of her work folder stays out");
  });

  it("is read by itself when the folder it is installed in is the home or above it", () => {
    const direct = `${FIXED}/bin/node`;
    const text = renderProfile({ ...given, programs: [direct] });
    assert.ok(text.includes(`(literal "${direct}")`) && !text.includes(`(subpath "${FIXED}/bin")`));
    assert.ok(readable(text, direct), "the program itself is read");
    assert.ok(!readable(text, `${FIXED}/bin/other`) && !readable(text, `${FIXED}/Documents/x`), "nothing else beside it");
    // A program in a folder that is itself straight in the home (~/.local/bin, where many tools put theirs): its "install folder"
    // would be all of ~/.local, which is no one program's. The program alone is read.
    const local = `${FIXED}/.local/bin/node`;
    const wide = renderProfile({ ...given, programs: [local] });
    assert.ok(readable(wide, local), "the program itself is read");
    assert.ok(!wide.includes(`(subpath "${FIXED}/.local")`));
    assert.ok(!readable(wide, `${FIXED}/.local/share/keys.json`) && !readable(wide, `${FIXED}/.local/bin/other`), "nothing else in ~/.local");
  });
});

describe("the profile's process and Mach rules", () => {
  it("are exactly these, and none is wider: any program may be started, signals and looks at its own processes alone, and only the named services and Chrome's rendezvous", () => {
    // The bare `(allow process-exec)` starts any program on the Mac, under this same profile (cutout-serve-5): HyperFrames' Chrome
    // starts its helpers, the npx its shell, sleep and mktemp, and the render's Python its children. The cutout's profile names its
    // three programs (tests/reel-kit-cutout.test.js); the render's does not yet.
    // Written out here, not taken from MACH_SERVICES, so that a name added there fails this test.
    const services = [
      "com.apple.system.logger", "com.apple.logd", "com.apple.diagnosticd", "com.apple.system.notification_center", "com.apple.distributed_notifications@Uv3",
      "com.apple.system.opendirectoryd.libinfo", "com.apple.system.opendirectoryd.membership", "com.apple.cfprefsd.daemon", "com.apple.cfprefsd.agent",
      "com.apple.fonts", "com.apple.FontObjectsServer", "com.apple.SecurityServer", "com.apple.CARenderServer", "com.apple.MTLCompilerService",
      "com.apple.gpumemd.source", "com.apple.PowerManagement.control", "com.apple.audio.coreaudiod", "com.apple.audio.audiohald"
    ];
    // Every line that allows or denies a signal, a process operation or a Mach one, whatever follows: a new `(allow mach*)` or
    // `(allow process*)` is one of them, and fails the comparison.
    const lines = renderProfile(given).split("\n").filter((line) => /^\((allow|deny) (signal|process|mach)/.test(line));
    assert.deepEqual(lines, [
      "(allow process-fork)",
      "(allow process-exec)",
      "(allow process-info* (target same-sandbox))",
      "(allow signal (target same-sandbox))",
      `(allow mach-lookup ${services.map((name) => `(global-name "${name}")`).join(" ")})`,
      '(allow mach-register (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))',
      '(allow mach-lookup (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))'
    ]);
  });
});

describe("the profile of the final render's own Python (chrome: false)", () => {
  // Reel Kit's render.py imports the edit.py the worker wrote. Python is not held by a browser's CORS, and a local server on this Mac
  // with no login for local requests could be told to post (the 2 December review of the two servers). So the render's Python has no
  // network at all, as the worker's own sandbox has none: its HyperFrames calls go through Studio's broker, which runs HyperFrames
  // under the profile with Chrome's needs.
  it("is the render's profile line for line, with none of what HyperFrames' Chrome needs: no network, no Mach rendezvous, no priority", () => {
    const chrome = renderProfile(given).split("\n");
    const python = renderProfile({ ...given, chrome: false }).split("\n");
    assert.deepEqual(python, chrome.filter((line) => !CHROME_NEEDS.includes(line)));
    for (const line of CHROME_NEEDS) assert.ok(chrome.includes(line), `the default keeps ${line}`);
    // Written out here, not taken from CHROME_NEEDS, so that a network line added anywhere fails this test.
    assert.deepEqual(python.filter((line) => /network|system-sched|MachPortRendezvous|mach-register/.test(line)), ["(deny network*)"]);
    assert.ok(!python.some((line) => /localhost|\(remote |\(local /.test(line)), "no address of any kind is let through");
  });

  it("reads no preference domain of hers: only HyperFrames' Chrome is given them (RENDER-3)", () => {
    // Through cfprefsd, `(allow user-preference-read)` let the code under the profile read any of her preference domains whose name it
    // knew, in process or with /usr/bin/defaults: Finder's recent folders among them, though that plist is a gated place (the 2
    // December review: 96,830 bytes). The render's Python needs none: Python, the kit's libraries and an ffmpeg encode ran without it.
    const line = "(allow user-preference-read)";
    assert.ok(!renderProfile({ ...given, chrome: false }).split("\n").includes(line), "the final render's Python reads none");
    assert.ok(renderProfile(given).split("\n").includes(line), "HyperFrames' Chrome keeps it until a real check and render run without it");
    // cfprefsd's two services stay named (the process and Mach rules above): with the line gone they answer nothing.
    assert.ok(MACH_SERVICES.includes("com.apple.cfprefsd.daemon") && MACH_SERVICES.includes("com.apple.cfprefsd.agent"));
  });
});

describe("Studio's own names under the profile's write roots", () => {
  it("include a .env.<something> at any depth, in any case, and no other name like it", () => {
    const line = renderProfile(given).split("\n").find((l) => l.startsWith("(deny file-write* (regex"));
    const rules = [...line.matchAll(/\(regex "((?:[^"\\]|\\.)*)"\)/g)].map(([, text]) => new RegExp(text.replace(/\\(["\\])/g, "$1")));
    const denied = (path) => rules.some((rule) => rule.test(path));
    for (const path of [`${project}/public/.env.local`, `${project}/a/b/.ENV.production`, `${project}/public/.env`, `${project}/x/CLAUDE.md`, `${tmp}/.Env.x`]) assert.ok(denied(path), path);
    for (const path of [`${project}/public/.venv/x`, `${project}/public/env.txt`, `${project}/my.env`]) assert.ok(!denied(path), path);
  });

  it("include a .studio.json.<something> at any depth, in any case, as ownName counts it, and no other name like it", () => {
    const line = renderProfile(given).split("\n").find((l) => l.startsWith("(deny file-write* (regex"));
    const rules = [...line.matchAll(/\(regex "((?:[^"\\]|\\.)*)"\)/g)].map(([, text]) => new RegExp(text.replace(/\\(["\\])/g, "$1")));
    const denied = (path) => rules.some((rule) => rule.test(path));
    for (const name of [".studio.json.123", ".STUDIO.JSON.x", ".studio.json"]) assert.ok(ownName(name), name);
    for (const path of [`${project}/public/.studio.json.123`, `${project}/a/b/.studio.json.4.5`, `${tmp}/.STUDIO.JSON.x`, `${project}/.studio.json.1`]) assert.ok(denied(path), path);
    for (const path of [`${project}/public/x.studio.json.1`, `${project}/public/studio.jsonx`]) assert.ok(!ownName(path.split("/").pop()) && !denied(path), path);
  });
});

describe("the sandbox program a caller gives (sandboxProgram)", () => {
  it("is never taken by default: none given, or an empty one, is refused", () => {
    assert.throws(() => sandboxProgram(undefined, "renderReelKit"), /renderReelKit: the sandbox program is given by the caller/);
    assert.throws(() => sandboxProgram(null, "runJob"), /runJob: the sandbox program is given by the caller/);
    assert.throws(() => sandboxProgram("", "serveHyperframes"), /serveHyperframes: the sandbox program is given by the caller/);
  });

  it("is never macOS's own under the test runner, and a stand-in's path comes back as given", () => {
    assert.ok(process.env.NODE_TEST_CONTEXT, "run by node's test runner");
    assert.throws(() => sandboxProgram(SANDBOX_EXEC, "renderReelKit"), /a test gives a stand-in for sandbox-exec, never macOS's own/);
    const home = mkdtempSync(join(tmpdir(), "rk-sandbox-"));
    homes.push(home);
    const stand = standInSandbox(home);
    assert.equal(sandboxProgram(stand, "renderReelKit"), stand);
    assert.equal(sandboxProgram("/made/up/sandbox-exec", "runJob"), "/made/up/sandbox-exec");
  });
});

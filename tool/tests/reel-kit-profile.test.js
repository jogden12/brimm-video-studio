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
import { renderProfile } from "../reel-kit-profile.js";
import { copyProject } from "../reel-kit-render.js";
import { OWN_NAMES, ownName, workerDecision, workerSandbox } from "../reel-kit-worker-tools.js";
import { factsOf } from "../settings.js";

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

// The one table for HyperFrames (reel-kit-worker-tools.js hfDecision, and the guard hook's workerDecision built on it): shapes the
// review of RK21's branch (2026-12-01) found no test held. A long storyboard's snapshot, an output that reads as an option, a folder
// deeper than an effect's sandbox's own, and the worker's allow list for `--in` saying what the hook does.
// Nothing is run: the table reads only the made-up folders below. Each home has a space in its name, as BRIMM Video Work has.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PIN, binDir, kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { workFolder } from "../settings.js";
import { WORKER_TOOLS, hfDecision, workerDecision } from "../reel-kit-worker-tools.js";

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

/** A Mac with Reel Kit in place and one edit's project, with a showcase effect's sandbox as Reel Kit's fxsandbox.py makes one (as the
    table tests in reel-kit-hf.test.js build it). */
function world() {
  const home = mkdtempSync(join(tmpdir(), "rk table-"));
  homes.push(home);
  const kit = kitDir(home);
  mkdirSync(join(kit, "pipeline"), { recursive: true });
  const rkHome = reelKitHome(home);
  mkdirSync(dirname(venvPython(home)), { recursive: true });
  const bin = binDir(home);
  mkdirSync(bin, { recursive: true });
  const project = join(workFolder(home), "Pricing", "Pricing, Reel 2 Reel Kit v1");
  for (const folder of ["public", "cards/c1", "fx/f1", "work/sandbox/s1/public", "work/sandbox/s1/clip", "work/sandbox/s1/clips"]) mkdirSync(join(project, folder), { recursive: true });
  return { home, kit, rkHome, bin, project, ctx: { project, kit, rkHome, bin } };
}
const said = (w, at, args) => hfDecision({ cwd: at, args }, w.ctx).decision;
const why = (w, at, args) => hfDecision({ cwd: at, args }, w.ctx).why;
/** The worker's own command for the same words, as the hook is handed it: Reel Kit's npx by its whole path, the folder named with
    `--in`, then each word, one with anything but plain letters in double quotes. The worker's shell is in the project's own folder,
    as it always is: it never changes folder. */
const hooked = (w, at, args) => {
  const word = (text) => (/^[A-Za-z0-9_./:,=+@%-]+$/.test(text) ? text : `"${text}"`);
  const command = [`"${join(w.bin, "npx")}"`, "--in", `"${at}"`, "-y", `hyperframes@${PIN.hyperframes.version}`, ...args.map(word)].join(" ");
  return workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "a step" }, cwd: w.project, session_id: "s" }, w.ctx).decision;
};
/** The hook's answer to a `cd` into `to`: the worker never changes folder. */
const cd = (w, to) => workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: `cd "${to}"`, description: "a step" }, cwd: w.project, session_id: "s" }, w.ctx).decision;
const CARD = ["render", "-q", "delivery", "--quiet", "-o"];
const CLIP = ["render", "-q", "looks", "--quiet", "-w", "3", "-o"];
/** A snapshot's `--at` of `n` times, as storyboard.py writes them: seconds to three places, a comma between. */
const times = (n) => Array.from({ length: n }, (_, i) => (i * 0.4).toFixed(3)).join(",");
const snap = (n) => ["snapshot", "--at", times(n), "--no-end", "--describe", "false"];

describe("the table takes a long storyboard's snapshot", () => {
  it("admits 300 times, and up to 1,999, in the project's public/: the hook and Studio alike", () => {
    const w = world();
    const pub = join(w.project, "public");
    for (const n of [300, 1999]) {
      assert.equal(said(w, pub, snap(n)), "run", `${n} times`);
      assert.equal(hooked(w, pub, snap(n)), "pass", `the hook: ${n} times`);
    }
  });

  it("refuses one time past 1,999, by its words", () => {
    const w = world();
    const pub = join(w.project, "public");
    assert.equal(said(w, pub, snap(2000)), "refuse");
    assert.equal(why(w, pub, snap(2000)), "words");
    assert.equal(hooked(w, pub, snap(2000)), "deny");
  });
});

describe("the table holds what no test held before", () => {
  it("refuses an output that reads as an option", () => {
    const w = world();
    const card = join(w.project, "cards", "c1");
    for (const args of [[...CARD, "-x.mp4"], ["render", "-o", "--docker.mp4"]]) {
      assert.equal(said(w, card, args), "refuse", args.join(" "));
      assert.equal(why(w, card, args), "words", args.join(" "));
      assert.equal(hooked(w, card, args), "deny", `the hook: ${args.join(" ")}`);
    }
  });

  it("refuses a folder deeper than an effect's sandbox's own public/ and clip/, for Studio and for the hook's --in", () => {
    const w = world();
    const sb = join(w.project, "work", "sandbox", "s1");
    // Made first: a folder that is not there is refused for that alone.
    mkdirSync(join(sb, "public", "deeper"));
    mkdirSync(join(sb, "clip", "sub"));
    const tries = [
      [join(sb, "public", "deeper"), ["check"]],
      [join(sb, "clip", "sub"), [...CLIP, join(sb, "clips", "a.silent.mp4")]]
    ];
    for (const [at, args] of tries) {
      assert.equal(said(w, at, args), "refuse", `${args.join(" ")} in ${at}`);
      assert.equal(why(w, at, args), "folder", at);
      assert.equal(hooked(w, at, args), "deny", `the hook: ${args.join(" ")} in ${at}`);
    }
  });
});

describe("never the video's own render: what the table holds of it, and what it leaves to the prompt and Studio's review", () => {
  it("refuses the video's own folder, but judges a card's folder by where it is, never by what it holds", () => {
    const w = world();
    const pub = join(w.project, "public");
    writeFileSync(join(pub, "index.html"), "<!doctype html><title>the video</title>\n");
    assert.equal(said(w, pub, [...CARD, "video.mp4"]), "refuse");
    // A copy of the video's composition in a card's folder renders: the comment on the table and WORKER.md say so, and no copy rule is made.
    cpSync(pub, join(w.project, "cards", "vid"), { recursive: true });
    assert.equal(said(w, join(w.project, "cards", "vid"), [...CARD, "vid.mp4"]), "run");
  });
});

describe("the worker's allow list for --in says what the hook does", () => {
  it("names an effect's sandbox's public/ alone, never the sandbox's other folders, and no cd at all", () => {
    const w = world();
    const sb = join(w.project, "work", "sandbox", "s1");
    const { allowed } = WORKER_TOOLS(w.ctx);
    const npx = `"${join(w.bin, "npx")}"`;
    const pin = `-y hyperframes@${PIN.hyperframes.version}`;
    assert.ok(allowed.includes(`Bash(${npx} --in "${w.project}/work/sandbox/*/public" ${pin} check)`), allowed.join("\n"));
    assert.deepEqual([...new Set(allowed.filter((rule) => rule.includes(" --in ") && rule.includes("/work/")).map((rule) => rule.split(" --in ")[1].split(" -y ")[0]))], [`"${w.project}/work/sandbox/*/public"`], "its public/ alone");
    assert.deepEqual(allowed.filter((rule) => rule.startsWith("Bash(cd")), [], "no cd: the worker never changes folder");
    assert.deepEqual(allowed.filter((rule) => rule.startsWith(`Bash(${npx} -y`)), [], "and no HyperFrames call without its folder named");
    // The hook, beside it: the worker's own call in an effect's sandbox's public/, and in no other folder of the sandbox, though
    // Studio's table runs Reel Kit's own clip render there (fxclip.py asks for it; the worker never does).
    assert.equal(hooked(w, join(sb, "public"), ["check"]), "pass");
    for (const to of [sb, join(sb, "clip"), join(sb, "clips")]) assert.equal(hooked(w, to, ["check"]), "deny", to);
    assert.equal(said(w, join(sb, "clip"), [...CLIP, join(sb, "clips", "a.silent.mp4")]), "run", "Studio's table, for fxclip.py's own call");
    assert.equal(hooked(w, join(sb, "clip"), [...CLIP, join(sb, "clips", "a.silent.mp4")]), "deny", "never the worker's own");
    // And every cd is refused, into the project's own folder too, in a line that says how a folder is named.
    for (const to of [w.project, join(w.project, "public"), join(sb, "public"), join(w.project, "cards", "c1")]) {
      assert.equal(cd(w, to), "deny", to);
      assert.match(workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: `cd "${to}"`, description: "a step" }, cwd: w.project, session_id: "s" }, w.ctx).reason, /--in "<folder>"/);
    }
  });
});

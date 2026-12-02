// Studio runs every HyperFrames call of its Reel Kit worker (reel-kit-hf.js, reel-kit-worker-tools.js hfDecision; RK21, option 1, as Jason
// chose on 2026-12-01: "A: Studio runs every call"). HyperFrames' Chrome can't run inside the worker's Claude Code sandbox, so the
// worker's npx leaves Studio a request and Studio's job runner, outside any sandbox, judges it by the guard's own table and runs it under
// its own sandbox-exec profile.
// No test runs the real HyperFrames, a real Chrome or the real sandbox-exec: tests/stand-ins/sandbox-exec.mjs stands in for the sandbox,
// and a small script for HyperFrames' program. Every test builds a temp home with a space in its name, as BRIMM Video Work has.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PIN, binDir, kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { workFolder } from "../settings.js";
import { STYLE_WORK, hfDecision, workerDecision } from "../reel-kit-worker-tools.js";

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

/** A Mac with Reel Kit in place, one edit's project (with a showcase effect's sandbox, as Reel Kit's fxsandbox.py makes one) and a style
    job's working copy. */
function world() {
  const home = mkdtempSync(join(tmpdir(), "rk hf-"));
  homes.push(home);
  const kit = kitDir(home);
  mkdirSync(join(kit, "pipeline"), { recursive: true });
  const rkHome = reelKitHome(home);
  mkdirSync(dirname(venvPython(home)), { recursive: true });
  const bin = binDir(home);
  mkdirSync(bin, { recursive: true });
  const project = join(workFolder(home), "Pricing", "Pricing, Reel 2 Reel Kit v1");
  for (const folder of ["public", "cards/c1", "cards/c2", "fx/f1", "work/sandbox/s1/public", "work/sandbox/s1/clip", "work/sandbox/s1/clips", "style/board/_work/hifi"]) mkdirSync(join(project, folder), { recursive: true });
  const style = join(rkHome, STYLE_WORK, "change-1");
  for (const folder of ["style/board/_work/hifi", "style/board/_work/card-scissors", "public"]) mkdirSync(join(style, folder), { recursive: true });
  const outside = join(home, "Outside");
  mkdirSync(outside, { recursive: true });
  return { home, kit, rkHome, bin, project, style, outside, ctx: { project, kit, rkHome, bin }, styleCtx: { project: style, kit, rkHome, bin } };
}
const said = (w, at, args, ctx = w.ctx) => hfDecision({ cwd: at, args }, ctx).decision;

describe("what Studio runs of HyperFrames for the worker: the guard's table, and what Reel Kit's own scripts ask", () => {
  it("runs check, lint and snapshot in public/, a card's folder and an effect's", () => {
    const w = world();
    for (const at of ["public", "cards/c1", "fx/f1"]) {
      for (const command of ["check", "lint", "snapshot"]) assert.equal(said(w, join(w.project, at), [command]), "run", `${command} in ${at}`);
    }
    // As Reel Kit's storyboard.py asks for its frames, and a card's brief for its stills.
    assert.equal(said(w, join(w.project, "public"), ["snapshot", "--at", "0.500,1.250,7.033", "--no-end", "--describe", "false"]), "run");
    const d = hfDecision({ cwd: join(w.project, "public"), args: ["check"] }, w.ctx);
    assert.equal(d.cwd.endsWith("/public"), true);
    assert.equal(d.reason, "");
  });

  it("runs what Reel Kit's fxsandbox.py and fxclip.py ask in an effect's sandbox: its snapshots, and its clip's render into clips/", () => {
    const w = world();
    const sb = join(w.project, "work", "sandbox", "s1");
    assert.equal(said(w, join(sb, "public"), ["snapshot", "--at", "0.500", "--no-end", "--describe", "false"]), "run");
    assert.equal(said(w, join(sb, "public"), ["check"]), "run");
    const clip = ["render", "-q", "looks", "--quiet", "-w", "3", "-o"];
    assert.equal(said(w, join(sb, "clip"), [...clip, join(sb, "clips", "0.50-1.20.silent.mp4")]), "run");
    // Only into that sandbox's own clips/, and only run in its clip/.
    assert.equal(said(w, join(sb, "clip"), [...clip, join(w.project, "public", "clip.mp4")]), "refuse");
    assert.equal(said(w, join(sb, "clip"), [...clip, join(w.project, "renders", "abc123-reel-2-v1.mp4")]), "refuse");
    assert.equal(said(w, join(sb, "clip"), [...clip, join(w.outside, "clip.mp4")]), "refuse");
    assert.equal(said(w, join(sb, "public"), [...clip, join(sb, "clips", "a.mp4")]), "refuse");
    assert.equal(said(w, join(sb, "clips"), ["check"]), "refuse");
    assert.equal(said(w, join(w.project, "work"), ["check"]), "refuse");
    assert.equal(said(w, join(w.project, "work", "sandbox"), ["check"]), "refuse");
  });

  it("renders a card only, in its own folder and into it: never the video", () => {
    const w = world();
    const card = ["render", "-q", "delivery", "--quiet", "-o"];
    assert.equal(said(w, join(w.project, "cards", "c1"), [...card, "c1.mp4"]), "run");
    assert.equal(said(w, join(w.project, "cards", "c1"), [...card, join(w.project, "cards", "c2", "c1.mp4")]), "refuse");
    assert.equal(said(w, join(w.project, "public"), [...card, "video.mp4"]), "refuse", "the video is Studio's to render");
    assert.equal(said(w, join(w.project, "public"), ["render", "-q", "delivery", "--quiet", "-o", join(w.project, "renders", "abc123-reel-2-v1.mp4")]), "refuse");
    assert.equal(said(w, join(w.project, "fx", "f1"), [...card, "f1.mp4"]), "refuse");
    assert.equal(said(w, join(w.project, "cards", "c1"), ["render"]), "refuse", "no output named");
  });

  it("never publishes, shares or reaches a cloud, whatever the folder", () => {
    const w = world();
    for (const at of ["public", "cards/c1", "work/sandbox/s1/clip"]) {
      for (const command of ["publish", "cloud", "lambda", "cloudrun", "share", "upload", "login", "browser", "init", "open", "preview", "upgrade", "history", "mcp", "telemetry", "RENDER", "Check"]) {
        assert.equal(said(w, join(w.project, at), [command]), "refuse", `${command} in ${at}`);
      }
    }
    const card = join(w.project, "cards", "c1");
    for (const word of ["--cloud", "--publish", "--lambda", "--cloudrun", "--upload", "--share", "--provider=lambda"]) assert.equal(said(w, card, ["render", word, "-o", "c1.mp4"]), "refuse", word);
    for (const command of ["check", "snapshot", "render"]) {
      assert.equal(said(w, card, [command, "--url", "https://example.com", "-o", "c1.mp4"]), "refuse");
      assert.equal(said(w, card, [command, "--url=http://127.0.0.1:17600/", "-o", "c1.mp4"]), "refuse");
    }
    assert.equal(said(w, join(w.project, "public"), ["snapshot", "https://example.com"]), "refuse");
  });

  it("runs nothing outside the project, through a link out of it, or for a word that names a file outside it or one of Studio's own", () => {
    const w = world();
    assert.equal(said(w, w.project, ["check"]), "refuse", "the project's top is not a composition");
    assert.equal(said(w, w.outside, ["check"]), "refuse");
    assert.equal(said(w, w.kit, ["check"]), "refuse");
    assert.equal(said(w, join(w.project, "public", "none"), ["check"]), "refuse", "a folder that is not there");
    assert.equal(said(w, `${w.project}/cards/../public`, ["check"]), "refuse", "a path that climbs");
    assert.equal(said(w, "public", ["check"]), "refuse", "not a whole path");
    symlinkSync(w.outside, join(w.project, "cards", "out"));
    assert.equal(said(w, join(w.project, "cards", "out"), ["check"]), "refuse");
    const pub = join(w.project, "public");
    assert.equal(said(w, pub, ["snapshot", "--out", join(w.outside, "frames")]), "refuse");
    assert.equal(said(w, pub, ["snapshot", "--out", "../../../Outside"]), "refuse");
    assert.equal(said(w, pub, ["snapshot", "--out", join(w.project, "studio.json")]), "refuse");
    assert.equal(said(w, pub, ["snapshot", "--out", "CLAUDE.md"]), "refuse");
    assert.equal(said(w, pub, ["snapshot", "--out", join(w.project, ".claude", "x")]), "refuse");
    assert.equal(said(w, join(w.project, "cards", "c1"), ["render", "-o", "AGENTS.md"]), "refuse");
  });

  it("refuses a request it can't read as one: no words, too many, a word that is not text or holds a control character", () => {
    const w = world();
    const pub = join(w.project, "public");
    assert.equal(said(w, pub, []), "refuse");
    assert.equal(said(w, pub, ["check", 7]), "refuse");
    assert.equal(said(w, pub, ["check", "a\nb"]), "refuse");
    assert.equal(said(w, pub, ["check", "a\u0000b"]), "refuse");
    assert.equal(said(w, pub, ["snapshot", ...Array.from({ length: 300 }, () => "--no-end")]), "refuse");
    assert.equal(hfDecision({ cwd: pub }, w.ctx).decision, "refuse");
    assert.equal(hfDecision(null, w.ctx).decision, "refuse");
    assert.equal(hfDecision({ cwd: pub, args: ["check"] }, { ...w.ctx, project: "relative" }).decision, "refuse");
    assert.match(hfDecision({ cwd: pub, args: ["publish"] }, w.ctx).reason, /Studio/);
  });

  it("runs a style board's frames only in a style job, as Reel Kit's board.py asks for them", () => {
    const w = world();
    const snap = ["snapshot", "--at", "0.500", "--no-end", "--describe", "false"];
    for (const name of ["hifi", "card-scissors"]) assert.equal(said(w, join(w.style, "style", "board", "_work", name), snap, w.styleCtx), "run", name);
    assert.equal(said(w, join(w.style, "style", "board", "_work"), snap, w.styleCtx), "refuse");
    assert.equal(said(w, join(w.style, "style", "board"), snap, w.styleCtx), "refuse");
    assert.equal(said(w, join(w.style, "style", "board", "_work", "hifi"), ["render", "-o", "x.mp4"], w.styleCtx), "refuse");
    // An edit has no board: the same folder in an edit's project is refused.
    assert.equal(said(w, join(w.project, "style", "board", "_work", "hifi"), snap), "refuse");
  });

  it("leaves the guard's own table as it was: the worker's own commands are no wider than before", () => {
    const w = world();
    const npx = `"${join(w.bin, "npx")}" -y hyperframes@${PIN.hyperframes.version}`;
    const bash = (command, cwd) => workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "a step" }, cwd, session_id: "s" }, w.ctx).decision;
    writeFileSync(join(w.project, "cards", "c1", "index.html"), "<html></html>\n");
    assert.equal(bash(`${npx} check`, join(w.project, "public")), "pass");
    assert.equal(bash(`${npx} render -q delivery --quiet -o c1.mp4`, join(w.project, "cards", "c1")), "pass");
    const sb = join(w.project, "work", "sandbox", "s1");
    assert.equal(bash(`${npx} check`, join(sb, "public")), "deny");
    assert.equal(bash(`${npx} render -q looks --quiet -w 3 -o "${join(sb, "clips", "a.mp4")}"`, join(sb, "clip")), "deny");
    assert.equal(bash(`${npx} render -o video.mp4`, join(w.project, "public")), "deny");
    assert.equal(bash(`${npx} publish`, join(w.project, "public")), "deny");
  });
});

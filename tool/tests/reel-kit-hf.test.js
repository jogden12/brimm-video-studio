// Studio runs every HyperFrames call of its Reel Kit worker (reel-kit-hf.js, reel-kit-worker-tools.js hfDecision; RK21, option 1, as Jason
// chose on 2026-12-01: "A: Studio runs every call"). HyperFrames' Chrome can't run inside the worker's Claude Code sandbox, so the
// worker's npx leaves Studio a request and Studio's job runner, outside any sandbox, judges it by the guard's own table and runs it under
// its own sandbox-exec profile.
// No test runs the real HyperFrames, a real Chrome or the real sandbox-exec: tests/stand-ins/sandbox-exec.mjs stands in for the sandbox,
// and a small script for HyperFrames' program. Every test builds a temp home with a space in its name, as BRIMM Video Work has.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { realOf as realOfPlace } from "../places.js";
import { HF_ANSWERS, HF_ASK, PIN, binDir, cutoutHome, kitDir, reelKitEnv, reelKitHome, venvPython } from "../reel-kit.js";
import { HF_MS, CUTOUT_MS, cutoutLimitFor, footageSeconds } from "../reel-kit-hf.js";
import { answersDirOf, askDirOf, clearAnswers, groupsIn, groupsUnder, killLeft, processesNow, readAsk, serveHyperframes, stopCall, stopLeft } from "../reel-kit-hf.js";
import { processStart } from "../reel-kit-worker.js";
import { isRunning } from "../run.js";
import { factsOf, workFolder } from "../settings.js";
import { CUTOUT_WORDS, HF_REFUSED, STYLE_WORK, WORKER_TOOLS, hfDecision, hfRefusal, hfSaid, workerDecision, workerSandbox } from "../reel-kit-worker-tools.js";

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
const why = (w, at, args, ctx = w.ctx) => hfDecision({ cwd: at, args }, ctx).why;
/** The worker's own command for the same words, as the hook is handed it: Reel Kit's npx by its whole path, the folder named with
    `--in`, then each word, one with anything but plain letters in double quotes. Its shell is in the project's own folder, as always. */
const hooked = (w, at, args, ctx = w.ctx) => {
  const word = (text) => (/^[A-Za-z0-9_./:,=+@%-]+$/.test(text) ? text : `"${text}"`);
  const command = [`"${join(w.bin, "npx")}"`, "--in", `"${at}"`, "-y", `hyperframes@${PIN.hyperframes.version}`, ...args.map(word)].join(" ");
  return workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "a step" }, cwd: ctx.project, session_id: "s" }, ctx).decision;
};
const SNAP = ["snapshot", "--at", "0.500,1.250,7.033", "--no-end", "--describe", "false"];
const CARD = ["render", "-q", "delivery", "--quiet", "-o"];
const CLIP = ["render", "-q", "looks", "--quiet", "-w", "3", "-o"];

describe("the one table for HyperFrames: the hook's and Studio's own, exactly the shapes Reel Kit makes", () => {
  it("the hook and Studio answer every shape of the worker's own alike, and both allow it", () => {
    const w = world();
    const sb = join(w.project, "work", "sandbox", "s1");
    const shapes = [
      // The worker's and its builders' own, as WORKER.md, CARD_BRIEF and FX_BRIEF spell them: the folder named with --in for the
      // hook, and the same folder in the request the npx leaves Studio.
      ...["public", "cards/c1", "fx/f1"].flatMap((at) => [["check"], ["lint"], SNAP].map((args) => [join(w.project, at), args])),
      [join(w.project, "cards", "c1"), [...CARD, "c1.mp4"]],
      [join(w.project, "cards", "c1"), ["render", "--quality", "draft", "--output", join(w.project, "cards", "c1", "c1.mp4")]],
      // storyboard.py's frames (public/ above), fxsandbox.py's, and the brief's check there.
      [join(sb, "public"), ["snapshot", "--at", "0.500", "--no-end", "--describe", "false"]],
      [join(sb, "public"), ["check"]]
    ];
    for (const [at, args] of shapes) {
      const d = hfDecision({ cwd: at, args }, w.ctx);
      assert.deepEqual([d.decision, d.why, d.reason], ["run", "", ""], `${args.join(" ")} in ${at}`);
      assert.equal(d.cwd, realpathSync(at));
      assert.equal(hooked(w, at, args), "pass", `the hook: ${args.join(" ")} in ${at}`);
    }
    // fxclip.py's clip is Reel Kit's own script's to ask for: Studio's table runs it, and the worker's own command never names
    // that folder (it could never go there before either).
    const clip = [join(sb, "clip"), [...CLIP, join(sb, "clips", "0.50-2.00.silent.mp4")]];
    assert.equal(hfDecision({ cwd: clip[0], args: clip[1] }, w.ctx).decision, "run");
    assert.equal(hooked(w, ...clip), "deny");
    // The worker reaches an effect's sandbox by naming its public/, and no other folder of it; it never changes folder.
    assert.equal(hooked(w, join(sb, "clips"), ["check"]), "deny");
    assert.equal(hooked(w, join(w.project, "work"), ["check"]), "deny");
    const cd = (to) => workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: `cd "${to}"`, description: "a step" }, cwd: w.project, session_id: "s" }, w.ctx).decision;
    for (const to of [join(sb, "public"), join(w.project, "public"), w.project]) assert.equal(cd(to), "deny", to);
    const { allowed } = WORKER_TOOLS({ ...w.ctx });
    assert.ok(allowed.some((rule) => rule.includes(` --in "${w.project}/work/sandbox/*/public" `)), "the list says what the hook does: its public/ alone");
    assert.ok(!allowed.some((rule) => rule.startsWith("Bash(cd")), "and holds no cd");
  });

  it("serves a clip's render whatever letters the project's name holds", () => {
    const w = world();
    // A title as hers may be: an apostrophe, brackets, a semicolon. Nothing here goes through a shell.
    const odd = join(dirname(w.project), "Don't undercharge [v2]; final");
    for (const folder of ["work/sandbox/s1/clip", "work/sandbox/s1/clips", "public"]) mkdirSync(join(odd, folder), { recursive: true });
    const ctx = { ...w.ctx, project: odd };
    const sb = join(odd, "work", "sandbox", "s1");
    assert.equal(said(w, join(sb, "clip"), [...CLIP, join(sb, "clips", "0.50-2.00.silent.mp4")], ctx), "run");
    assert.equal(said(w, join(odd, "public"), SNAP, ctx), "run");
  });

  it("takes no folder but the one it is run in: never the video's render from a card's folder", () => {
    const w = world();
    const card = join(w.project, "cards", "c1");
    const pub = join(w.project, "public");
    const tries = [
      [card, ["render", pub, "-o", "c1.mp4"]],
      [card, ["render", "-q", "delivery", "--quiet", "-o", "c1.mp4", pub]],
      [card, ["render", "../../public", "-o", "c1.mp4"]],
      [card, ["render", "--", pub, "-o", "c1.mp4"]],
      [card, ["check", pub]],
      [card, ["lint", "."]],
      [card, ["check", "--", pub]],
      [card, [...SNAP, pub]],
      [pub, [...CARD, "video.mp4"]],
      [pub, ["render", "-q", "delivery", "--quiet", "-o", join(w.project, "renders", "abc123-reel-2-v1.mp4")]],
      [pub, ["render", "-q", "delivery", "--quiet", "-o", join(card, "c1.mp4")]],
      [join(w.project, "fx", "f1"), [...CARD, "f1.mp4"]]
    ];
    for (const [at, args] of tries) {
      assert.equal(said(w, at, args), "refuse", `${args.join(" ")} in ${at}`);
      assert.equal(hooked(w, at, args), "deny", `the hook: ${args.join(" ")}`);
    }
  });

  it("admits only the options Reel Kit gives, each once, with the values it gives", () => {
    const w = world();
    const pub = join(w.project, "public");
    const card = join(w.project, "cards", "c1");
    const sb = join(w.project, "work", "sandbox", "s1");
    const out = join(sb, "clips", "a.silent.mp4");
    const no = [
      // check and lint take no word at all.
      [pub, ["check", "--json"]], [pub, ["check", "--snapshots"]], [pub, ["check", "--help"]], [pub, ["lint", "--verbose"]], [pub, ["check", ""]],
      // snapshot: its times, --no-end, and --describe false said outright (left out, HyperFrames describes the frames with a model on the web).
      [pub, ["snapshot", "--at", "0.5", "--no-end"]],
      [pub, ["snapshot", "--at", "0.5", "--no-end", "--describe", "true"]],
      [pub, ["snapshot", "--at", "0.5", "--no-end", "--describe"]],
      [pub, ["snapshot", "--no-end", "--describe", "false"]],
      [pub, [...SNAP, "--at", "1"]],
      [pub, ["snapshot", "--at", "0.5;x", "--describe", "false"]],
      [pub, ["snapshot", "--at", "-1", "--describe", "false"]],
      [pub, ["snapshot", "--at=0.5", "--describe", "false"]],
      [pub, [...SNAP, "--output", "frames"]], [pub, [...SNAP, "-o", "frames"]], [pub, [...SNAP, "--output=-/../../../../Outside"]],
      [pub, [...SNAP, "--against", "clean.mp4"]], [pub, [...SNAP, "--url", "https://example.com"]], [pub, [...SNAP, "--url=http://127.0.0.1:17600/"]],
      [pub, [...SNAP, "--frames", "3"]], [pub, [...SNAP, "--browser-gpu"]],
      // render: quality, --quiet, workers, one output.
      [card, ["render", "-q", "delivery", "--quiet"]],
      [card, [...CARD, "c1.mp4", "-o", "c2.mp4"]],
      [card, ["render", "-q", "best", "-o", "c1.mp4"]],
      [card, ["render", "-q", "-o", "c1.mp4"]],
      [card, [...CARD, "c1.mp4", "--docker"]], [card, [...CARD, "c1.mp4", "--composition", "other.html"]], [card, [...CARD, "c1.mp4", "-c", "other.html"]],
      [card, [...CARD, "c1.mp4", "--variables-file", "v.json"]], [card, [...CARD, "c1.mp4", "--batch", "b.json"]], [card, [...CARD, "c1.mp4", "--frames-cache-dir", "x"]],
      [card, [...CARD, "c1.mp4", "--debug"]], [card, [...CARD, "c1.mp4", "--skill", "x"]], [card, [...CARD, "c1.mp4", "--resume"]],
      [card, [...CARD, "c1.mp4", "--cloud"]], [card, [...CARD, "c1.mp4", "--publish"]], [card, [...CARD, "c1.mp4", "--upload"]], [card, [...CARD, "c1.mp4", "--provider=lambda"]],
      [card, [...CARD, "c1.mp4", "--url", "https://example.com"]],
      [card, ["render", "-o=c1.mp4"]], [card, ["render", "--output=c1.mp4"]],
      [join(sb, "clip"), ["render", "-q", "looks", "--quiet", "-w", "0", "-o", out]],
      [join(sb, "clip"), ["render", "-q", "looks", "--quiet", "-w", "99", "-o", out]],
      [join(sb, "clip"), ["render", "-q", "looks", "--quiet", "-w", "auto", "-o", out]]
    ];
    for (const [at, args] of no) {
      assert.equal(said(w, at, args), "refuse", `${args.join(" ")} in ${at}`);
      assert.equal(why(w, at, args), "words", args.join(" "));
      assert.equal(hooked(w, at, args), "deny", `the hook: ${args.join(" ")}`);
    }
    // The png-sequence format in a card's folder: served in a pass's folder of layer-explode's alone, so the folder is what is wrong (E2).
    const frames = ["render", "--format", "png-sequence", "--quiet", "-w", "3", "-o", "frames"];
    assert.deepEqual([said(w, card, frames), why(w, card, frames), hooked(w, card, frames)], ["refuse", "folder", "deny"]);
    // What it does admit beyond the bare shapes: the long names, any order, a card's workers, and --no-end left out.
    for (const [at, args] of [
      [pub, ["snapshot", "--describe", "false", "--at", "0,1.5"]],
      [card, ["render", "--output", "c1.mp4", "--quiet", "--workers", "2", "--quality", "looks"]],
      [card, ["render", "-o", "c1.mp4"]]
    ]) assert.equal(said(w, at, args), "run", args.join(" "));
  });

  it("lets a render write only where its shape says: a card's own folder, or its sandbox's clips, and never over a folder or a link", () => {
    const w = world();
    const card = join(w.project, "cards", "c1");
    const sb = join(w.project, "work", "sandbox", "s1");
    mkdirSync(join(w.project, "work", "sandbox", "n2", "clips"), { recursive: true });
    mkdirSync(join(card, "a-folder.mp4"));
    symlinkSync(join(w.outside, "x.mp4"), join(card, "a-link.mp4"));
    symlinkSync(w.outside, join(sb, "clips", "out"));
    const no = [
      [card, [...CARD, join(w.project, "cards", "c2", "c1.mp4")]],
      [card, [...CARD, "../c2/c1.mp4"]],
      [card, [...CARD, join(w.outside, "c1.mp4")]],
      [card, [...CARD, "sub/c1.mp4"]],
      [card, [...CARD, "c1.mov"]],
      [card, [...CARD, "AGENTS.md"]], [card, [...CARD, "studio.json"]], [card, [...CARD, ".claude.mp4/../x.mp4"]],
      [card, [...CARD, "a-folder.mp4"]],
      [card, [...CARD, "a-link.mp4"]],
      [join(sb, "clip"), [...CLIP, join(w.project, "work", "sandbox", "n2", "clips", "a.silent.mp4")]],
      [join(sb, "clip"), [...CLIP, join(w.project, "public", "clip.mp4")]],
      [join(sb, "clip"), [...CLIP, join(w.project, "renders", "abc123-reel-2-v1.mp4")]],
      [join(sb, "clip"), [...CLIP, join(w.outside, "clip.mp4")]],
      [join(sb, "clip"), [...CLIP, join(sb, "clips", "out", "a.silent.mp4")]],
      [join(sb, "clip"), [...CLIP, join(sb, "clips", "sub", "a.silent.mp4")]],
      [join(sb, "public"), [...CLIP, join(sb, "clips", "a.silent.mp4")]],
      [join(sb, "clips"), ["check"]]
    ];
    for (const [at, args] of no) {
      assert.equal(said(w, at, args), "refuse", `${args.join(" ")} in ${at}`);
      assert.equal(hooked(w, at, args), "deny", `the hook: ${args.join(" ")}`);
    }
    assert.equal(why(w, card, [...CARD, join(w.outside, "c1.mp4")]), "output");
  });

  it("runs no other command, and says which of two it can't run yet: the cutout, and a browser of an effect's own", () => {
    const w = world();
    for (const at of ["public", "cards/c1", "work/sandbox/s1/clip"]) {
      for (const command of ["publish", "cloud", "lambda", "cloudrun", "share", "upload", "auth", "open", "preview", "play", "present", "init", "add", "capture", "history", "clean", "upgrade", "skills", "feedback", "telemetry", "tts", "models", "doctor", "RENDER", "Check", "--version", "-V", "--help"]) {
        assert.equal(said(w, join(w.project, at), [command]), "refuse", `${command} in ${at}`);
        assert.equal(why(w, join(w.project, at), [command]), "command", command);
        assert.equal(hooked(w, join(w.project, at), [command]), "deny", command);
      }
    }
    // cutout.py's own call, in the project's top, with no picture cut there to cut out: refused in the line for a cut that is not there
    // yet (M6; the shapes the cutout runs in are tests/reel-kit-cutout.test.js's).
    const cutout = hfDecision({ cwd: w.project, args: ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best"] }, w.ctx);
    assert.deepEqual([cutout.decision, cutout.why], ["refuse", "cutoutFiles"]);
    assert.match(hfRefusal("cutout"), /cutout/);
    assert.match(hfRefusal("cutout"), /^Studio's Reel Kit worker /);
    const browser = hfDecision({ cwd: join(w.project, "fx", "f1"), args: ["browser", "path"] }, w.ctx);
    assert.deepEqual([browser.decision, browser.why], ["refuse", "browser"]);
    assert.match(hfRefusal("browser"), /browser/);
    assert.equal(hfRefusal("command"), HF_REFUSED);
    assert.equal(hfRefusal(undefined), HF_REFUSED);
    assert.equal(hfRefusal("__proto__"), HF_REFUSED);
    for (const line of [HF_REFUSED, hfRefusal("cutout"), hfRefusal("browser")]) assert.ok(!line.includes("\n") && line.length < 220);
  });

  it("names a refusal in the log by a fixed reason and a command HyperFrames has, never by the request's own words", () => {
    assert.match(hfSaid(["publish", "S3CRET"], "command"), /publish/);
    assert.doesNotMatch(hfSaid(["publish", "S3CRET"], "command"), /S3CRET/);
    assert.doesNotMatch(hfSaid(["S3CRET-command"], "command"), /S3CRET/);
    assert.doesNotMatch(hfSaid(["render", "-o", "/Users/sallie/S3CRET.mp4"], "output"), /S3CRET|Users/);
    assert.match(hfSaid(["render", "-o", "x"], "output"), /render/);
    assert.doesNotMatch(hfSaid([7, {}], undefined), /undefined|object/);
    assert.equal(typeof hfSaid(undefined, "words"), "string");
    for (const reason of ["command", "folder", "words", "output", "cutout", "browser", "request", "nonsense"]) assert.ok(hfSaid(["check"], reason).length < 200);
  });

  it("runs nothing outside the project, through a link out of it, or in a folder that is no composition's", () => {
    const w = world();
    for (const at of [w.project, w.outside, w.kit, join(w.project, "work"), join(w.project, "work", "sandbox"), join(w.project, "work", "sandbox", "s1"), join(w.project, "public", "none"), `${w.project}/cards/../public`, "public"]) {
      assert.equal(said(w, at, ["check"]), "refuse", at);
      assert.equal(why(w, at, ["check"]), "folder", at);
    }
    symlinkSync(w.outside, join(w.project, "cards", "out"));
    assert.equal(said(w, join(w.project, "cards", "out"), ["check"]), "refuse");
    symlinkSync(join(w.project, "public"), join(w.project, "cards", "video"));
    assert.equal(said(w, join(w.project, "cards", "video"), [...CARD, "v.mp4"]), "refuse", "a card's name that leads to the video's folder");
  });

  it("refuses a request it can't read as one: no words, too many, a word that is not text or holds a control character", () => {
    const w = world();
    const pub = join(w.project, "public");
    assert.equal(said(w, pub, []), "refuse");
    assert.equal(said(w, pub, ["check", 7]), "refuse");
    assert.equal(said(w, pub, ["snapshot", "--at", "1\n2", "--describe", "false"]), "refuse");
    assert.equal(said(w, pub, ["check\u0000"]), "refuse");
    assert.equal(said(w, pub, ["snapshot", ...Array.from({ length: 300 }, () => "--no-end")]), "refuse");
    assert.equal(hfDecision({ cwd: pub }, w.ctx).decision, "refuse");
    assert.equal(hfDecision(null, w.ctx).decision, "refuse");
    assert.equal(hfDecision(null, w.ctx).why, "request");
    assert.equal(hfDecision({ cwd: pub, args: ["check"] }, { ...w.ctx, project: "relative" }).decision, "refuse");
    assert.equal(hfDecision({ cwd: pub, args: ["publish"] }, w.ctx).reason, HF_REFUSED);
  });

  it("runs a style board's frames only in a style job, as Reel Kit's board.py asks for them", () => {
    const w = world();
    const snap = ["snapshot", "--at", "0.500", "--no-end", "--describe", "false"];
    for (const name of ["hifi", "card-scissors"]) assert.equal(said(w, join(w.style, "style", "board", "_work", name), snap, w.styleCtx), "run", name);
    assert.equal(said(w, join(w.style, "style", "board", "_work"), snap, w.styleCtx), "refuse");
    assert.equal(said(w, join(w.style, "style", "board"), snap, w.styleCtx), "refuse");
    assert.equal(said(w, join(w.style, "style", "board", "_work", "hifi"), ["render", "-o", "x.mp4"], w.styleCtx), "refuse");
    // board.py's own cutout of a frame is refused (Studio makes only cutout.py's), and board.py goes on without it.
    assert.equal(why(w, join(w.style, "style", "board", "_work", "hifi"), ["remove-background", "frame.jpg", "-o", "subject.png"], w.styleCtx), "cutout");
    // An edit has no board: the same folder in an edit's project is refused.
    assert.equal(said(w, join(w.project, "style", "board", "_work", "hifi"), snap), "refuse");
  });
});

// --- Studio serves the requests ---

const SANDBOX = fileURLToPath(new URL("./stand-ins/sandbox-exec.mjs", import.meta.url));
const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const SLUG = "abc123-reel-2-v1";
const lines = (path) => (existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const until = async (test, what = "it happened in time") => {
  for (let i = 0; i < 800 && !test(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(test(), what);
};
/** The pid a stand-in wrote in `dir`'s file `name`, or 0 while it has not: the file may be there and still empty for a moment. */
const pidIn = (dir, name) => {
  try {
    return Number(readFileSync(join(dir, name), "utf8")) || 0;
  } catch {
    return 0;
  }
};
/** That pid, waited for. */
const pidOnceIn = async (dir, name) => {
  await until(() => pidIn(dir, name) > 0, `the stand-in wrote its pid in ${name}`);
  return pidIn(dir, name);
};
/** Every name under `dir`, links as links (never followed), as paths from it. */
const tree = (dir, rel = "") => readdirSync(join(dir, rel)).flatMap((name) => {
  const at = rel ? `${rel}/${name}` : name;
  const kind = lstatSync(join(dir, at));
  return kind.isDirectory() ? [at, ...tree(dir, at)] : [at];
}).sort();
/** A process of the test's own that stands for the command that asked (the worker's npx): alive until `end()`. */
function asker() {
  const child = spawn("/bin/sleep", ["120"], { stdio: "ignore" });
  const gone = new Promise((done) => child.on("close", done));
  return { pid: child.pid, end: async () => (child.kill("SIGKILL"), await gone) };
}
/** End one process of the test's own. Never pid 0 or below: that would be this very run's whole process group. */
const kill = (pid) => {
  if (!Number.isInteger(pid) || pid <= 1) return;
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // gone already
  }
};

/** A made-up Mac with Studio serving one run's requests: a stand-in for HyperFrames' program (it writes each run to a log: its words, its
    folder and its whole environment; `check` prints a line, `lint` fails with 3, `snapshot` writes a frame in its folder). A file in the
    folder it is run in steers it, never a word, as the table admits only Reel Kit's own shapes: `stand-in-wait` makes it write its pid
    (pid.txt) and stay until it is stopped, SIGTERM ignored; `stand-in-orphan` makes it first start a "browser" in a session of its own,
    as puppeteer starts Chrome, its pid in orphan.txt; `stand-in-die` makes it end as a crash does, a while after it started;
    `stand-in-holder` makes it start one that keeps its output open (holder.txt), then end at once; `stand-in-child` makes it leave a
    child in its own group (child.txt) and end at once; `stand-in-fail` makes it end 7. It is started through the stand-in
    sandbox-exec. */
function serving(more = {}) {
  const w = world();
  const hfLog = join(w.home, "hyperframes.log");
  const sandboxLog = join(w.home, "sandbox-exec.log");
  const cli = join(w.home, "hyperframes.mjs");
  writeFileSync(cli, `import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(hfLog)}, JSON.stringify({ args, cwd: process.cwd(), env: process.env }) + "\\n");
const here = (name) => existsSync(name);
if (here("stand-in-orphan")) {
  const browser = spawn("/bin/sleep", ["120"], { stdio: "ignore", detached: true });
  browser.unref();
  writeFileSync("orphan.txt", String(browser.pid));
}
if (here("stand-in-onnx")) {
  // Leaves what onnxruntime's CoreML leaves in macOS's per-user temp folder when it is stopped before it can clear it: its compiled
  // model by its own name, with the pid of the node sandbox-exec runs (here, the stand-in sandbox-exec's).
  const at = process.env.STAND_IN_USER_TEMP + "/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-" + process.ppid + "-000010FE7023EC77.model";
  writeFileSync(at + ".mlmodel", "a compiled part");
  mkdirSync(at + ".mlmodelc", { recursive: true });
  writeFileSync(at + ".mlmodelc/coremldata.bin", "a compiled part");
  // And what else a cutout could make there under its profile: a model by onnxruntime's name with another pid in it, and CoreML's
  // compiler's working folder.
  mkdirSync(process.env.STAND_IN_USER_TEMP + "/onnxruntime-0F2104A0-BD4C-4122-9C02-487F3EF45DDB-424242-0000111116490BF6.model.mlmodelc", { recursive: true });
  mkdirSync(process.env.STAND_IN_USER_TEMP + "/TemporaryItems/NSIRD_node_abc123/m.mlmodelc", { recursive: true });
}
if (here("stand-in-fail")) process.exit(7);
if (here("stand-in-child")) {
  // Ends at once and well, leaving a child in its own group that holds nothing of its output open.
  const child = spawn("/bin/sleep", ["120"], { stdio: "ignore" });
  child.unref();
  writeFileSync("child.txt", String(child.pid));
  process.exit(0);
}
if (here("stand-in-die")) {
  // Ends as a crash does (no exit handler runs), a while after it started its "browser".
  writeFileSync("pid.txt", String(process.pid));
  setTimeout(() => process.kill(process.pid, "SIGKILL"), 600);
  setInterval(() => {}, 1000);
} else if (here("stand-in-holder")) {
  const holder = spawn("/bin/sleep", ["120"], { stdio: ["ignore", "inherit", "inherit"], detached: true });
  holder.unref();
  writeFileSync("holder.txt", String(holder.pid));
  process.stdout.write("done\\n");
  process.exit(0);
}
if (here("stand-in-wait") || here("stand-in-orphan")) {
  writeFileSync("pid.txt", String(process.pid));
  process.on("SIGTERM", () => {});
  setInterval(() => {}, 1000);
} else if (args[0] === "lint") {
  process.stderr.write("1 error\\n");
  process.exit(3);
} else if (args[0] === "snapshot") {
  mkdirSync("snapshots", { recursive: true });
  writeFileSync("snapshots/frame-0.png", "a frame");
  process.stdout.write("1 frame\\n");
} else if (args[0] === "check" && process.env.LOUD) {
  process.stdout.write("x".repeat(3 << 20));
} else process.stdout.write("9 layout samples\\n");
`);
  const sandboxExec = join(w.home, "sandbox-exec");
  writeFileSync(sandboxExec, `#!/bin/sh\nSANDBOX_EXEC_LOG='${sandboxLog}' exec '${process.execPath}' '${SANDBOX}' "$@"\n`);
  chmodSync(sandboxExec, 0o755);
  const tmp = join(w.rkHome, "tmp", SLUG);
  mkdirSync(tmp, { recursive: true });
  more.before?.({ ...w, tmp });
  const ask = askDirOf(tmp);
  const answers = answersDirOf(w.rkHome, SLUG);
  const profile = join(w.home, "Library", "Application Support", "BRIMM Video", "reel-kit-worker", `${SLUG}.hf.sb`);
  mkdirSync(dirname(profile), { recursive: true });
  writeFileSync(profile, "(version 1)\n(deny default)\n; a made-up profile\n");
  const said = [];
  const kept = [];
  const env = { ...reelKitEnv({ home: w.home, node: process.execPath, base: { HOME: w.home } }), TMPDIR: tmp, ...more.env };
  // The cutout's own profile and home, when the test sets one up (`more.cutout`, given the world): Studio's to run cutout.py's call in.
  const cutout = more.cutout?.({ ...w, tmp, env }) ?? null;
  const server = serveHyperframes({
    ask, answers, profile, node: process.execPath, cli, env, tools: more.tools ?? w.ctx, sandboxExec, every: 10, grace: 200, settle: 200,
    wait: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))), log: (line) => said.push(line), running: (list) => kept.push(list), ...(cutout ? { cutout } : {}), ...more.deps
  });
  let n = 0;
  /** Leave a request as the worker's npx does: whole, under another name first: its folder, the asking command's pid, its words. Its id. */
  const request = (cwd, args, { id = `Req${String(++n).padStart(9, "0")}`, pid = process.pid } = {}) => {
    writeFileSync(join(ask, `new.${id}`), [cwd, pid, ...args].map((line) => `${line}\n`).join(""));
    renameSync(join(ask, `new.${id}`), join(ask, `${id}.ask`));
    return id;
  };
  const answered = (id) => existsSync(join(answers, id, "code"));
  const answer = (id) => ({ out: readFileSync(join(answers, id, "out"), "utf8"), err: readFileSync(join(answers, id, "err"), "utf8"), code: readFileSync(join(answers, id, "code"), "utf8") });
  /** Everything Studio wrote for the worker to read, as one text. */
  const allAnswers = () => tree(answers).map((at) => (lstatSync(join(answers, at)).isFile() ? readFileSync(join(answers, at), "utf8") : "")).join("\n");
  return { ...w, server, ask, answers, profile, tmp, cli, env, cutout, sandboxExec, said, kept, request, answered, answer, allAnswers, hfRuns: () => lines(hfLog), sandboxRuns: () => lines(sandboxLog) };
}
/** The cutout set up for `serving`: a profile file of its own beside the run's, and an environment whose HOME is the cutout's home. */
const cutoutSetUp = ({ home, tmp, env }) => {
  const profile = join(home, "Library", "Application Support", "BRIMM Video", "reel-kit-worker", `${SLUG}.cutout.sb`);
  mkdirSync(dirname(profile), { recursive: true });
  writeFileSync(profile, "(version 1)\n(deny default)\n; the cutout's own made-up profile\n");
  return { profile, env: { ...env, HOME: cutoutHome(home), TMPDIR: tmp } };
};
/** An edit cut as cut.py leaves it: its J-cut picture in assets/. */
const cut = (s) => {
  mkdirSync(join(s.project, "assets"), { recursive: true });
  writeFileSync(join(s.project, "assets", "aroll.mp4"), "the J-cut picture");
};

describe("Studio serves the worker's HyperFrames requests, outside the worker's sandbox and inside its own profile", () => {
  it("runs an allowed request through sandbox-exec with its profile, in the folder asked, and answers with what it printed and how it ended", async () => {
    const s = serving();
    try {
      const pub = join(s.project, "public");
      const id = s.request(pub, ["snapshot", "--at", "0.500,1.250", "--no-end", "--describe", "false"]);
      await until(() => s.answered(id));
      assert.deepEqual(s.answer(id), { out: "1 frame\n", err: "", code: "0" });
      const [ran] = s.sandboxRuns();
      assert.deepEqual(ran.args, ["-f", s.profile, process.execPath, s.cli, "snapshot", "--at", "0.500,1.250", "--no-end", "--describe", "false"]);
      assert.match(ran.profile, /a made-up profile/);
      const [hf] = s.hfRuns();
      assert.equal(hf.cwd, realpathSync(pub));
      assert.ok(existsSync(join(pub, "snapshots", "frame-0.png")));
      // Exactly the environment Studio gave, and never the two folders: HyperFrames run by Studio asks Studio for nothing, and takes
      // no variable from the request or from the command that asked.
      // (But for what the stand-in sandbox-exec's own shell adds, and macOS's own.)
      const given = Object.fromEntries(Object.entries(hf.env).filter(([name]) => !["__CF_USER_TEXT_ENCODING", "PWD", "OLDPWD", "SHLVL", "_", "SANDBOX_EXEC_LOG"].includes(name)));
      assert.deepEqual(given, s.env);
      assert.deepEqual(Object.keys(hf.env).filter((name) => name === HF_ASK || name === HF_ANSWERS || /ANTHROPIC|CLAUDE|NODE_OPTIONS/.test(name)), []);
      const failed = s.request(join(s.project, "cards", "c1"), ["lint"]);
      await until(() => s.answered(failed));
      assert.deepEqual(s.answer(failed), { out: "", err: "1 error\n", code: "3" });
      // fxclip's own shape, from a project whose path has spaces in it, word for word.
      const sb = join(s.project, "work", "sandbox", "s1");
      const words = ["render", "-q", "looks", "--quiet", "-w", "3", "-o", join(sb, "clips", "0.50-2.00.silent.mp4")];
      const clip = s.request(join(sb, "clip"), words);
      await until(() => s.answered(clip));
      assert.equal(s.answer(clip).code, "0");
      assert.deepEqual(s.hfRuns().at(-1).args, words);
      assert.equal(s.hfRuns().at(-1).cwd, realpathSync(join(sb, "clip")));
    } finally {
      await s.server.stop();
    }
  });

  it("refuses what the table refuses at once, running nothing, with one fixed line and none of the request's own words", async () => {
    const s = serving();
    try {
      const pub = join(s.project, "public");
      const ids = [
        s.request(pub, ["render", "-q", "delivery", "--quiet", "-o", "S3CRET-video.mp4"]),
        s.request(pub, ["publish", "S3CRET-word"]),
        s.request(s.outside, ["check"]),
        s.request(pub, ["snapshot", "--out", join(s.outside, "S3CRET-frames")]),
        // Words that would write over a terminal's screen, or start a line of their own, if a log printed them as they are.
        s.request(pub, ["check", "S3CRET\u001b[2Jb\rc\u0007", "x".repeat(900)]),
        s.request(pub, ["S3CRET-command"])
      ];
      const began = Date.now();
      await until(() => ids.every(s.answered));
      assert.ok(Date.now() - began < 5000, "a refusal is answered at once");
      for (const id of ids) {
        const a = s.answer(id);
        assert.equal(a.code, "126", id);
        assert.equal(a.out, "");
        assert.match(a.err, /^Studio's Reel Kit worker [^\n]+\n$/, "one line");
      }
      assert.deepEqual(s.sandboxRuns(), []);
      assert.deepEqual(s.hfRuns(), []);
      assert.equal(s.said.filter((line) => /refused/.test(line)).length, 6);
      // The log names a command HyperFrames has by its name, and why, never the request's own bytes.
      assert.ok(s.said.some((line) => /publish/.test(line)), s.said.join(" | "));
      for (const text of [...s.said, s.allAnswers()]) {
        assert.doesNotMatch(text, /S3CRET|xxxxxxxx/, text.slice(0, 300));
        assert.doesNotMatch(text.replace(/\n/g, ""), /\p{Cc}/u);
      }
      for (const line of s.said) assert.ok(line.length <= 400, String(line.length));
    } finally {
      await s.server.stop();
    }
  });

  it("says in plain words what it can't run yet: the cutout, and a browser of an effect's own", async () => {
    const s = serving();
    try {
      const cutout = s.request(s.project, ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best"]);
      const browser = s.request(join(s.project, "fx", "f1"), ["browser", "path"]);
      await until(() => s.answered(cutout) && s.answered(browser));
      assert.equal(s.answer(cutout).code, "126");
      assert.match(s.answer(cutout).err, /cut ?out|behind the head/i);
      assert.equal(s.answer(browser).code, "126");
      assert.match(s.answer(browser).err, /browser/);
      assert.deepEqual(s.hfRuns(), []);
    } finally {
      await s.server.stop();
    }
  });

  it("runs cutout.py's call under the cutout's own profile and with its home, and every other call as before", async () => {
    const s = serving({ cutout: cutoutSetUp, deps: { name: SLUG } });
    try {
      cut(s);
      const id = s.request(s.project, [...CUTOUT_WORDS]);
      const check = s.request(join(s.project, "public"), ["check"]);
      await until(() => s.answered(id) && s.answered(check));
      assert.equal(s.answer(id).code, "0");
      const runs = s.sandboxRuns();
      const of = (command) => runs.find((r) => r.args[4] === command);
      assert.deepEqual(of("remove-background").args, ["-f", s.cutout.profile, process.execPath, s.cli, ...CUTOUT_WORDS]);
      assert.match(of("remove-background").profile, /the cutout's own made-up profile/);
      assert.deepEqual(of("check").args.slice(0, 2), ["-f", s.profile]);
      const own = ["__CF_USER_TEXT_ENCODING", "PWD", "OLDPWD", "SHLVL", "_", "SANDBOX_EXEC_LOG"];
      const envOf = (command) => Object.fromEntries(Object.entries(s.hfRuns().find((r) => r.args[0] === command).env).filter(([name]) => !own.includes(name)));
      assert.deepEqual(envOf("remove-background"), s.cutout.env);
      assert.equal(envOf("remove-background").HOME, cutoutHome(s.home));
      assert.deepEqual(envOf("check"), s.env);
      assert.equal(s.hfRuns().find((r) => r.args[0] === "remove-background").cwd, realpathSync(s.project));
    } finally {
      await s.server.stop();
    }
  });

  it("clears every entry of CoreML's the cutout made in macOS's per-user temp folder once it ends, and nothing else there (review of #94)", async () => {
    // RK7, the cutout on the Neural Engine: the cutout's profile lets onnxruntime write its compiled model there by its own name, with
    // its pid in it. It clears its own when it ends well; a cutout stopped past its limit leaves them, so Studio clears that call's.
    let userTemp = null;
    const s = serving({
      cutout: (w) => {
        userTemp = join(w.home, "var-folders", "T");
        mkdirSync(userTemp, { recursive: true });
        const set = cutoutSetUp(w);
        return { ...set, userTemp, env: { ...set.env, STAND_IN_USER_TEMP: userTemp } };
      },
      deps: { name: SLUG }
    });
    try {
      cut(s);
      writeFileSync(join(s.project, "stand-in-onnx"), "");
      // Another process's model (another pid), and a file of someone else's: neither is Studio's to clear.
      const others = [`onnxruntime-11111111-2222-3333-4444-555555555555-999999-0000000000000001.model.mlmodel`, "other.txt", "onnxruntime-notes.txt", "TemporaryItems"];
      mkdirSync(join(userTemp, "TemporaryItems"), { recursive: true });
      for (const name of others.filter((n) => n !== "TemporaryItems")) writeFileSync(join(userTemp, name), "not ours");
      const otherItems = ["NSIRD_node_zzz999", "NSIRD_Finder_aaaaaa"];
      for (const name of otherItems) mkdirSync(join(userTemp, "TemporaryItems", name));
      const id = s.request(s.project, [...CUTOUT_WORDS]);
      await until(() => s.answered(id));
      assert.equal(s.answer(id).code, "0");
      await until(() => readdirSync(userTemp).sort().join("|") === [...others].sort().join("|"));
      assert.deepEqual(readdirSync(userTemp).sort(), [...others].sort());
      await until(() => readdirSync(join(userTemp, "TemporaryItems")).length === otherItems.length);
      assert.deepEqual(readdirSync(join(userTemp, "TemporaryItems")).sort(), [...otherItems].sort());
    } finally {
      await s.server.stop();
    }
  });

  it("refuses cutout.py's call in one plain line on a Mac whose cutout isn't set up, running nothing", async () => {
    const s = serving({ deps: { name: SLUG } });
    try {
      cut(s);
      const id = s.request(s.project, [...CUTOUT_WORDS]);
      await until(() => s.answered(id));
      assert.deepEqual(s.answer(id), { out: "", err: `${hfRefusal("cutoutMissing")}\n`, code: "126" });
      assert.deepEqual(s.sandboxRuns(), []);
      assert.ok(s.said.some((line) => line === `A HyperFrames request of Reel Kit's worker for ${SLUG} was refused: ${hfSaid(["remove-background"], "cutoutMissing")}.`), s.said.join(" | "));
    } finally {
      await s.server.stop();
    }
  });

  it("stops a cutout past a limit of its own, long before any other call's, and answers 124 in Studio's line (cutout-serve-6)", async () => {
    // A cutout's asker no longer ends at ten minutes (Claude Code 2.1.334 moves its command to the background, where it runs on: RK7-1),
    // and the asker is whatever pid the request names: Studio's own limit is what stops it.
    const { CUTOUT_MS, HF_MS } = await import("../reel-kit-hf.js");
    assert.ok(CUTOUT_MS > 10 * 60 * 1000 && CUTOUT_MS < 15 * 60 * 1000, "a little over the ten minutes a worker's command may ask for");
    assert.ok(CUTOUT_MS < HF_MS);
    const s = serving({ cutout: cutoutSetUp, deps: { cutoutLimit: 1500 } });
    try {
      cut(s);
      const pub = join(s.project, "public");
      writeFileSync(join(s.project, "stand-in-wait"), "");
      writeFileSync(join(pub, "stand-in-wait"), "");
      const check = s.request(pub, ["check"]);
      const id = s.request(s.project, [...CUTOUT_WORDS]);
      await until(() => s.answered(id));
      assert.equal(s.answer(id).code, "124");
      assert.match(s.answer(id).err, /Studio stopped HyperFrames: it ran too long\.\n$/);
      const pid = await pidOnceIn(s.project, "pid.txt");
      await until(() => !isRunning(pid));
      // Every other call keeps the job's limit: the check, started beside it, still runs.
      assert.ok(!s.answered(check));
      assert.ok(isRunning(await pidOnceIn(pub, "pid.txt")));
    } finally {
      await s.server.stop();
    }
  });

  it("gives a cutout a limit that grows with its footage, read by Studio's own ffprobe (Jason, 4 Dec 2026: \"Yes, scale it\")", async () => {
    // 15 seconds for each second of footage, and 3 minutes more, never past HF_MS; 11 minutes when the length can't be read.
    assert.equal(cutoutLimitFor(86.6), Math.round((86.6 * 15 + 180) * 1000), "the 2:06 clip's 86.6-second cut: about 25 minutes");
    assert.equal(cutoutLimitFor(44), (44 * 15 + 180) * 1000);
    assert.equal(cutoutLimitFor(1e6), HF_MS);
    for (const unknown of [null, 0, -3, NaN, Infinity]) assert.equal(cutoutLimitFor(unknown), CUTOUT_MS, String(unknown));
    assert.equal(CUTOUT_MS, 11 * 60 * 1000);
    // The serve sets that limit for the cutout from the footage of its own call, and the job's for every other call.
    const limits = [];
    const clock = (ms) => {
      limits.push(ms);
      return () => {};
    };
    const asked = [];
    const s = serving({ cutout: cutoutSetUp, deps: { clock, cutoutSeconds: (cwd) => (asked.push(cwd), 86.6) } });
    try {
      cut(s);
      const id = s.request(s.project, [...CUTOUT_WORDS]);
      await until(() => s.answered(id));
      assert.deepEqual(asked.map((d) => realpathSync(d)), [realpathSync(s.project)]);
      assert.deepEqual(limits, [cutoutLimitFor(86.6)]);
    } finally {
      await s.server.stop();
    }
  });

  it("reads the footage's length with ffprobe from the file itself, never through a link, and says null when it can't", () => {
    const dir = mkdtempSync(join(tmpdir(), "rk-footage-"));
    try {
      const file = join(dir, "aroll.mp4");
      writeFileSync(file, "the cut");
      const calls = [];
      const run = (program, args, options) => (calls.push({ program, args, options }), { status: 0, stdout: "86.600000\n", stderr: "" });
      assert.equal(footageSeconds(file, { ffprobe: "/kit/bin/ffprobe", run }), 86.6);
      assert.equal(calls[0].program, "/kit/bin/ffprobe");
      assert.equal(calls[0].args.at(-1), file);
      assert.ok(calls[0].args.includes("-protocol_whitelist") && calls[0].args[calls[0].args.indexOf("-protocol_whitelist") + 1] === "file", "nothing but the file is opened");
      assert.ok(calls[0].options.timeout > 0, "given a time limit");
      for (const said of [{ status: 1, stdout: "", stderr: "x" }, { status: 0, stdout: "N/A\n", stderr: "" }, { status: 0, stdout: "", stderr: "" }, { error: new Error("ENOENT") }]) {
        assert.equal(footageSeconds(file, { ffprobe: "/kit/bin/ffprobe", run: () => said }), null, JSON.stringify(said));
      }
      const link = join(dir, "link.mp4");
      symlinkSync(file, link);
      calls.length = 0;
      assert.equal(footageSeconds(link, { ffprobe: "/kit/bin/ffprobe", run }), null, "a link is never followed");
      assert.equal(footageSeconds(join(dir, "gone.mp4"), { ffprobe: "/kit/bin/ffprobe", run }), null);
      assert.deepEqual(calls, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs one cutout at a time: a second waits its turn while one runs, and every other call goes past it (cutout-serve-6)", async () => {
    // Each is a background removal on every core, about 1.5 GB by HyperFrames' own figure: eight at once (HF_AT_ONCE) would leave the
    // Mac slow for as long as the job lives.
    const s = serving({ cutout: cutoutSetUp });
    const first = asker();
    try {
      cut(s);
      const pub = join(s.project, "public");
      writeFileSync(join(s.project, "stand-in-wait"), "");
      s.request(s.project, [...CUTOUT_WORDS], { pid: first.pid });
      await until(() => existsSync(join(s.project, "pid.txt")));
      const second = s.request(s.project, [...CUTOUT_WORDS]);
      const check = s.request(pub, ["check"]);
      await until(() => s.answered(check));
      assert.equal(s.answer(check).code, "0", "a check goes past the cutout waiting its turn");
      await new Promise((r) => setTimeout(r, 200));
      assert.ok(!s.answered(second));
      const cutouts = () => s.hfRuns().filter((r) => r.args[0] === "remove-background").length;
      assert.equal(cutouts(), 1, "the second has not started");
      // The first's asker ends: the first is stopped, and the second's turn comes.
      rmSync(join(s.project, "stand-in-wait"));
      await first.end();
      await until(() => s.answered(second));
      assert.equal(s.answer(second).code, "0");
      assert.equal(cutouts(), 2);
    } finally {
      await first.end();
      await s.server.stop();
    }
  });

  it("judges the cutout again when its turn comes: a picture swapped for a link to hers by then is not cut out", async () => {
    const s = serving({ cutout: cutoutSetUp, deps: { atOnce: 1 } });
    const first = asker();
    try {
      cut(s);
      const pub = join(s.project, "public");
      writeFileSync(join(pub, "stand-in-wait"), "");
      s.request(pub, ["check"], { pid: first.pid });
      await until(() => existsSync(join(pub, "pid.txt")));
      const waiting = s.request(s.project, [...CUTOUT_WORDS]);
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(!s.answered(waiting));
      writeFileSync(join(s.outside, "hers.mp4"), "hers");
      rmSync(join(s.project, "assets", "aroll.mp4"));
      symlinkSync(join(s.outside, "hers.mp4"), join(s.project, "assets", "aroll.mp4"));
      await first.end();
      await until(() => s.answered(waiting));
      assert.equal(s.answer(waiting).code, "126");
      assert.equal(s.answer(waiting).err, `${hfRefusal("cutoutFiles")}\n`);
      assert.equal(s.hfRuns().length, 1);
    } finally {
      await first.end();
      await s.server.stop();
    }
  });

  it("says in one fixed line that the cutout ended badly", async () => {
    const s = serving({ cutout: cutoutSetUp, deps: { name: SLUG } });
    try {
      cut(s);
      writeFileSync(join(s.project, "stand-in-fail"), "");
      const id = s.request(s.project, [...CUTOUT_WORDS]);
      await until(() => s.answered(id));
      assert.equal(s.answer(id).code, "7");
      assert.ok(s.said.includes(`A HyperFrames remove-background of Reel Kit's worker for ${SLUG} ended 7.`), s.said.join(" | "));
    } finally {
      await s.server.stop();
    }
  });

  it("answers every request once, takes one only as a plain file of its own, and is never held up by what is left in the folder", async () => {
    const s = serving();
    try {
      const pub = join(s.project, "public");
      const secret = join(s.outside, "secret.json");
      writeFileSync(secret, `${pub}\n${process.pid}\ncheck\nS3CRET\n`);
      // Not requests at all: a name still being written, another ending, an id of the wrong shape. They get no answer.
      writeFileSync(join(s.ask, "new.Abcdefghijkl"), `${pub}\n${process.pid}\ncheck\n`);
      writeFileSync(join(s.ask, "Abcdefghijkl.txt"), `${pub}\n${process.pid}\ncheck\n`);
      writeFileSync(join(s.ask, "short.ask"), `${pub}\n${process.pid}\ncheck\n`);
      // Requests by name, and nothing Studio reads: a folder, a link to a request elsewhere, a link to a file that never ends, a pipe
      // that would hold a reader for ever, a second name for a file elsewhere (a hard link), no line's end, nothing at all, far too
      // large, no pid, a pid that is no number.
      mkdirSync(join(s.ask, "Folderfolder.ask"));
      symlinkSync(secret, join(s.ask, "Linkedlinked.ask"));
      symlinkSync("/dev/zero", join(s.ask, "Zerozerozero.ask"));
      assert.equal(spawnSync("/usr/bin/mkfifo", [join(s.ask, "Pipepipepipe.ask")]).status, 0);
      linkSync(secret, join(s.ask, "Hardhardhard.ask"));
      writeFileSync(join(s.ask, "Cutcutcutcut.ask"), `${pub}\n${process.pid}\ncheck`);
      writeFileSync(join(s.ask, "Emptyempty00.ask"), "");
      writeFileSync(join(s.ask, "Largelarge00.ask"), `${pub}\n${process.pid}\ncheck\n${"x\n".repeat(60000)}`);
      writeFileSync(join(s.ask, "Nopidnopid00.ask"), `${pub}\ncheck\n`);
      writeFileSync(join(s.ask, "Oddpidoddpid.ask"), `${pub}\n-1\ncheck\n`);
      const odd = ["Folderfolder", "Linkedlinked", "Zerozerozero", "Pipepipepipe", "Hardhardhard", "Cutcutcutcut", "Emptyempty00", "Largelarge00", "Nopidnopid00", "Oddpidoddpid"];
      const good = s.request(pub, ["check"]);
      await until(() => s.answered(good) && odd.every(s.answered));
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(s.hfRuns().length, 1, "only the one good request ran, once");
      assert.deepEqual(s.hfRuns()[0].args, ["check"]);
      for (const id of odd) assert.equal(s.answer(id).code, "126", id);
      assert.deepEqual(readdirSync(s.answers).sort(), [...odd, good].sort(), "one answer each, and none for what is no request");
      // Nothing of a file reached through a link, or under a second name, is told to the worker or kept in the log.
      for (const text of [...s.said, s.allAnswers()]) assert.doesNotMatch(text, /S3CRET/);
      // Studio takes nothing away from the folder the worker writes, and writes nothing there: it only reads.
      assert.ok(existsSync(join(s.ask, `${good}.ask`)) && readFileSync(secret, "utf8").includes("S3CRET"));
    } finally {
      await s.server.stop();
    }
  });

  it("writes nothing in the worker's temp folder, whatever links are planted there", async () => {
    // What a worker's code can do before it asks: links, in its temp folder, at names a careless server might write.
    let victim;
    const s = serving({
      before: ({ tmp, outside }) => {
        victim = join(outside, "victim.txt");
        writeFileSync(victim, "keep");
        mkdirSync(join(outside, "folder"));
        for (const name of ["hf-answers", "answers", "hf", "out", "err", "code", "Req000000001"]) symlinkSync(join(outside, "folder"), join(tmp, name));
        for (const name of ["Req000000001.out", "Req000000001.code", "answer.json"]) symlinkSync(victim, join(tmp, name));
      }
    });
    try {
      const was = { ino: lstatSync(victim).ino, tmp: tree(s.tmp), outside: tree(s.outside) };
      const pub = join(s.project, "public");
      const ids = [s.request(pub, ["check"]), s.request(pub, ["publish"])];
      for (const name of ["out", "err", "code"]) symlinkSync(victim, join(s.ask, `Req000000001.${name}`));
      await until(() => ids.every(s.answered));
      assert.equal(readFileSync(victim, "utf8"), "keep");
      assert.equal(lstatSync(victim).ino, was.ino);
      assert.deepEqual(tree(s.outside), was.outside, "nothing new where the links lead");
      assert.deepEqual(tree(s.tmp).filter((at) => !at.startsWith("hf-ask/")), was.tmp.filter((at) => !at.startsWith("hf-ask/")), "nothing of Studio's in the temp folder");
      assert.deepEqual(readdirSync(s.ask).sort(), ["Req000000001.ask", "Req000000001.code", "Req000000001.err", "Req000000001.out", "Req000000002.ask"]);
      // The answers are where only Studio writes.
      assert.equal(s.answers, join(s.rkHome, "tools", "studio", "hf-answers", SLUG));
      assert.equal(s.answer(ids[0]).out, "9 layout samples\n");
    } finally {
      await s.server.stop();
    }
  });

  it("stops serving, and says so, once the requests' folder is no longer the folder it made", async () => {
    const s = serving();
    try {
      const pub = join(s.project, "public");
      const first = s.request(pub, ["check"]);
      await until(() => s.answered(first));
      // The worker may write its temp folder: it moves the folder away and puts a link to another in its place.
      const planted = join(s.outside, "asks");
      mkdirSync(planted);
      writeFileSync(join(planted, "Plantedplant.ask"), `${pub}\n${process.pid}\ncheck\n`);
      renameSync(s.ask, `${s.ask}.moved`);
      symlinkSync(planted, s.ask);
      await until(() => s.said.some((line) => /no longer/.test(line)));
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(!s.answered("Plantedplant"));
      assert.equal(s.hfRuns().length, 1);
    } finally {
      await s.server.stop();
    }
    // Nor a new folder of the worker's own making at that path: it is a folder, and no link, but not the one Studio made.
    const t = serving();
    try {
      const pub = join(t.project, "public");
      const first = t.request(pub, ["check"]);
      await until(() => t.answered(first));
      renameSync(t.ask, `${t.ask}.old`);
      mkdirSync(t.ask);
      const late = t.request(pub, ["check"]);
      await until(() => t.said.some((line) => /no longer/.test(line)));
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(!t.answered(late));
      assert.equal(t.hfRuns().length, 1);
    } finally {
      await t.server.stop();
    }
  });

  it("writes its answers where the worker can't write, and makes that folder fresh", async () => {
    const w = world();
    assert.equal(answersDirOf(w.rkHome, SLUG), join(w.rkHome, "tools", "studio", "hf-answers", SLUG));
    assert.equal(askDirOf("/a/tmp"), "/a/tmp/hf-ask");
    assert.throws(() => answersDirOf(w.rkHome, "../x"));
    const facts = factsOf(w.home, { root: join(w.home, "Dropbox", "BRIMM Video"), machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
    const box = workerSandbox({ checkout: CHECKOUT, project: w.project, kit: w.kit, rkHome: w.rkHome, facts, tmp: join(w.rkHome, "tmp", SLUG) }).filesystem;
    const inside = (roots, path) => roots.some((root) => path === root || path.startsWith(`${root}/`));
    const answers = realOfPlace(answersDirOf(w.rkHome, SLUG));
    assert.ok(inside(box.allowRead, answers), "the worker reads Studio's answers");
    assert.ok(!inside(box.allowWrite, answers), "and never writes them");
    assert.ok(inside(box.allowWrite, realOfPlace(askDirOf(join(w.rkHome, "tmp", SLUG)))), "it writes its requests");
    // An answer an earlier run left is gone when the next one starts serving.
    const s = serving();
    try {
      const id = s.request(join(s.project, "public"), ["check"]);
      await until(() => s.answered(id));
    } finally {
      await s.server.stop();
    }
    rmSync(s.ask, { recursive: true });
    // As a runner that died before it stopped serving would leave it: an answer of the earlier run's still there.
    mkdirSync(join(s.answers, "Old000000001"), { recursive: true });
    writeFileSync(join(s.answers, "Old000000001", "out"), "what HyperFrames printed for another project");
    writeFileSync(join(s.answers, "Old000000001", "code"), "0");
    const again = serveHyperframes({ ask: s.ask, answers: s.answers, profile: s.profile, node: process.execPath, cli: s.cli, env: {}, tools: s.ctx, sandboxExec: s.sandboxExec, every: 10 });
    try {
      assert.deepEqual(readdirSync(s.answers), []);
    } finally {
      await again.stop();
    }
  });

  it("runs several at once, the rest in turn, and keeps a list of what runs for the next job to stop", async () => {
    const s = serving({ deps: { atOnce: 2 } });
    try {
      const folders = ["public", "cards/c1", "cards/c2"].map((name) => join(s.project, name));
      for (const folder of folders) writeFileSync(join(folder, "stand-in-wait"), "");
      const ids = folders.map((folder) => s.request(folder, ["check"]));
      await until(() => folders.slice(0, 2).every((folder) => existsSync(join(folder, "pid.txt"))));
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(!existsSync(join(folders[2], "pid.txt")), "the third waits its turn");
      assert.equal(s.kept.at(-1).length, 2);
      for (const one of s.kept.at(-1)) assert.ok(Number.isInteger(one.pid) && one.pid > 0);
      const pids = folders.slice(0, 2).map((folder) => Number(readFileSync(join(folder, "pid.txt"), "utf8")));
      await s.server.stop();
      await until(() => pids.every((pid) => !isRunning(pid)), "stopping takes what it runs with it, SIGTERM ignored or not");
      assert.deepEqual(s.kept.at(-1), []);
      assert.ok(!ids.some(s.answered), "a request cut short by the stop gets no answer: nothing waits for it");
      assert.ok(!existsSync(join(folders[2], "pid.txt")), "and nothing more is started");
    } finally {
      await s.server.stop();
    }
  });

  it("stops a call once the command that asked for it has gone, and never starts one whose asker went while it waited its turn", async () => {
    const s = serving({ deps: { atOnce: 1 } });
    const first = asker();
    const second = asker();
    try {
      const pub = join(s.project, "public");
      const card = join(s.project, "cards", "c1");
      writeFileSync(join(pub, "stand-in-wait"), "");
      const running = s.request(pub, ["check"], { pid: first.pid });
      const waiting = s.request(card, ["check"], { pid: second.pid });
      const pid = await pidOnceIn(pub, "pid.txt");
      // The worker's command ran out of time, say: its npx is gone, and so is the one still waiting its turn.
      await second.end();
      await first.end();
      await until(() => !isRunning(pid), "the call went with the command that asked for it");
      await until(() => s.said.some((line) => /had ended/.test(line)));
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(!s.answered(running) && !s.answered(waiting), "no one waits for an answer");
      assert.equal(s.hfRuns().length, 1, "the one waiting its turn was never started");
      // The server is none the worse: the next request is served.
      rmSync(join(pub, "stand-in-wait"));
      const next = s.request(card, ["check"]);
      await until(() => s.answered(next));
      assert.equal(s.answer(next).code, "0");
    } finally {
      await first.end();
      await second.end();
      await s.server.stop();
    }
  });

  it("judges a call again when its turn comes, and takes its answers away when it stops", async () => {
    const s = serving({ deps: { atOnce: 1 } });
    const first = asker();
    try {
      const pub = join(s.project, "public");
      const card = join(s.project, "cards", "c1");
      writeFileSync(join(pub, "stand-in-wait"), "");
      const running = s.request(pub, ["check"], { pid: first.pid });
      await until(() => existsSync(join(pub, "pid.txt")));
      // Judged while it waits its turn: a card's render, in the card's own folder. Then the worker's code swaps that folder for a link
      // to the video's.
      const waiting = s.request(card, ["render", "-q", "delivery", "--quiet", "-o", "c1.mp4"]);
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(!s.answered(waiting));
      renameSync(card, `${card}.moved`);
      symlinkSync(pub, card);
      await first.end();
      await until(() => s.answered(waiting));
      assert.equal(s.answer(waiting).code, "126", "the video is not rendered through a card's name");
      assert.equal(s.hfRuns().length, 1);
      assert.ok(!s.answered(running));
      assert.ok(existsSync(s.answers));
      await s.server.stop();
      assert.ok(!existsSync(s.answers), "what HyperFrames printed for this run is not left for the next project's worker to read");
    } finally {
      await first.end();
      await s.server.stop();
    }
  });

  it("refuses a call whose folder became another card's while it waited its turn", async () => {
    const s = serving({ deps: { atOnce: 1 } });
    const first = asker();
    try {
      const pub = join(s.project, "public");
      const card = join(s.project, "cards", "c1");
      writeFileSync(join(pub, "stand-in-wait"), "");
      s.request(pub, ["check"], { pid: first.pid });
      await until(() => existsSync(join(pub, "pid.txt")));
      const waiting = s.request(card, ["render", "-q", "delivery", "--quiet", "-o", "c1.mp4"]);
      await new Promise((r) => setTimeout(r, 100));
      // The table would allow the same words in the other card's folder too: only the folder first judged is run in.
      renameSync(card, `${card}.moved`);
      symlinkSync(join(s.project, "cards", "c2"), card);
      await first.end();
      await until(() => s.answered(waiting));
      assert.equal(s.answer(waiting).code, "126");
      assert.equal(s.hfRuns().length, 1);
      assert.ok(!existsSync(join(s.project, "cards", "c2", "c1.mp4")));
    } finally {
      await first.end();
      await s.server.stop();
    }
  });

  it("stops what a call started in a session of its own even when the call itself dies with no clean-up", async () => {
    const s = serving({ deps: { track: 30, startOf: processStart } });
    const pub = join(s.project, "public");
    let browser = 0;
    try {
      writeFileSync(join(pub, "stand-in-orphan"), "");
      writeFileSync(join(pub, "stand-in-die"), "");
      const id = s.request(pub, ["check"]);
      browser = await pidOnceIn(pub, "orphan.txt");
      assert.ok(isRunning(browser));
      // While it runs, the record names the browser's own group beside the call's, each with when it started.
      await until(() => s.kept.some((list) => list.some((one) => one.pid === browser && one.start === processStart(browser))), "the browser's group is noted");
      await until(() => s.answered(id));
      assert.notEqual(s.answer(id).code, "0", "HyperFrames died as a crash does");
      await until(() => !isRunning(browser), "the browser it left is gone with it");
    } finally {
      kill(browser);
      await s.server.stop();
    }
  });

  it("stops the browser a call started in a session of its own, as puppeteer starts Chrome", async () => {
    const s = serving();
    const pub = join(s.project, "public");
    let browser = 0;
    try {
      writeFileSync(join(pub, "stand-in-orphan"), "");
      s.request(pub, ["check"]);
      browser = await pidOnceIn(pub, "orphan.txt");
      const hf = await pidOnceIn(pub, "pid.txt");
      assert.ok(isRunning(browser) && isRunning(hf));
      await s.server.stop();
      await until(() => !isRunning(hf) && !isRunning(browser), "HyperFrames and the browser it started are both gone");
    } finally {
      kill(browser);
      await s.server.stop();
    }
  });

  it("answers once HyperFrames has ended, even while something it started still holds its output open", async () => {
    const s = serving();
    const pub = join(s.project, "public");
    try {
      writeFileSync(join(pub, "stand-in-holder"), "");
      const began = Date.now();
      const id = s.request(pub, ["check"]);
      await until(() => s.answered(id));
      assert.ok(Date.now() - began < 5000, "the answer does not wait for the one that holds the output");
      assert.deepEqual(s.answer(id), { out: "done\n", err: "", code: "0" });
    } finally {
      if (existsSync(join(pub, "holder.txt"))) kill(Number(readFileSync(join(pub, "holder.txt"), "utf8")));
      await s.server.stop();
    }
  });

  it("stops a call that runs too long and answers 124, and keeps only the end of a very long output", async () => {
    const s = serving({ deps: { limit: 3000 }, env: { LOUD: "1" } });
    try {
      const pub = join(s.project, "public");
      const card = join(s.project, "cards", "c1");
      writeFileSync(join(pub, "stand-in-wait"), "");
      const slow = s.request(pub, ["check"]);
      await until(() => existsSync(join(pub, "pid.txt")));
      assert.ok(!s.answered(slow), "no answer while it runs");
      await until(() => s.answered(slow));
      assert.equal(s.answer(slow).code, "124");
      assert.match(s.answer(slow).err, /too long/);
      const pid = await pidOnceIn(pub, "pid.txt");
      await until(() => !isRunning(pid));
      const loud = s.request(card, ["check"]);
      await until(() => s.answered(loud));
      assert.equal(s.answer(loud).code, "0");
      assert.ok(s.answer(loud).out.length <= 1 << 20);
    } finally {
      await s.server.stop();
    }
  });

  it("serves no more once a run has asked more times than a run may, or filled its folder, and says so once", async () => {
    const s = serving({ deps: { most: 2 } });
    try {
      const pub = join(s.project, "public");
      const first = [s.request(pub, ["check"]), s.request(pub, ["publish"])];
      await until(() => first.every(s.answered));
      const more = [s.request(pub, ["check"]), s.request(pub, ["check"])];
      await until(() => s.said.some((line) => /more times than/.test(line)));
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(!more.some(s.answered), "past the most, nothing is answered or run");
      assert.equal(s.hfRuns().length, 1);
      assert.equal(s.said.filter((line) => /more times than/.test(line)).length, 1);
    } finally {
      await s.server.stop();
    }
    // A folder filled with files that are no requests is not read over and over.
    const f = serving({ deps: { most: 2 } });
    try {
      for (let i = 0; i < 2 * 2 + 101; i++) writeFileSync(join(f.ask, `junk-${i}`), "");
      await until(() => f.said.some((line) => /more files than/.test(line)));
      const late = f.request(join(f.project, "public"), ["check"]);
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(!f.answered(late));
      assert.equal(f.said.filter((line) => /more files than/.test(line)).length, 1);
    } finally {
      await f.server.stop();
    }
  });

  it("refuses the one request whose handling goes wrong, and serves the next", async () => {
    let calls = 0;
    const s = serving({ deps: { decide: (request, tools) => (++calls === 1 ? (() => { throw new Error("a fault in the table"); })() : hfDecision(request, tools)) } });
    try {
      const pub = join(s.project, "public");
      const bad = s.request(pub, ["check"]);
      await until(() => s.answered(bad));
      assert.equal(s.answer(bad).code, "126");
      const good = s.request(pub, ["check"]);
      await until(() => s.answered(good));
      assert.equal(s.answer(good).code, "0");
      assert.ok(s.said.some((line) => /could not be judged/.test(line)));
    } finally {
      await s.server.stop();
    }
  });

  it("never stops again a call that has ended, when the command that asked for it goes while its output is still waited for", async () => {
    const sent = [];
    const s = serving({ deps: { settle: 1500, track: 1 << 30, kill: (target, signal) => (sent.push([target, signal]), process.kill(target, signal)) } });
    const first = asker();
    const pub = join(s.project, "public");
    let holder = 0;
    try {
      writeFileSync(join(pub, "stand-in-holder"), "");
      const id = s.request(pub, ["check"], { pid: first.pid });
      holder = await pidOnceIn(pub, "holder.txt");
      // HyperFrames has ended; what it started holds its output open, so its answer waits. Its asker goes meanwhile.
      await new Promise((r) => setTimeout(r, 300));
      assert.ok(!s.answered(id), "its output is still waited for");
      await first.end();
      await until(() => s.answered(id));
      assert.deepEqual(s.answer(id), { out: "done\n", err: "", code: "0" }, "it is answered as it ended");
      assert.ok(!s.said.some((line) => /was stopped/.test(line)), s.said.join(" | "));
      assert.deepEqual(sent.filter(([, signal]) => signal === "SIGTERM"), [], "nothing was asked to stop: its number may be another process's by then");
    } finally {
      kill(holder);
      await first.end();
      await s.server.stop();
    }
  });

  it("never stops again a call that has ended, at its time limit or when serving stops, while its output is still waited for", async () => {
    // HyperFrames ends at once and well; what it started holds its output open, so its answer waits for `settle`.
    for (const how of ["its time limit passes", "serving stops"]) {
      const sent = [];
      // The limit passes when the test says so (no clock is raced): once the call itself has ended.
      let passLimit = null;
      const clock = (ms, fn) => {
        passLimit = fn;
        return () => (passLimit = null);
      };
      const s = serving({ deps: { settle: 2500, track: 1 << 30, clock, kill: (target, signal) => (sent.push([target, signal]), process.kill(target, signal)) } });
      const pub = join(s.project, "public");
      let holder = 0;
      try {
        writeFileSync(join(pub, "stand-in-holder"), "");
        const id = s.request(pub, ["check"]);
        holder = await pidOnceIn(pub, "holder.txt");
        const call = s.kept.find((list) => list.length)[0].pid;
        await until(() => !isRunning(call), "the call itself has ended");
        // The runner hears of the end a moment after it happens.
        await new Promise((r) => setTimeout(r, 150));
        assert.ok(!s.answered(id), `${how}: its output is still waited for`);
        if (how === "serving stops") {
          await s.server.stop();
          assert.deepEqual(sent.filter(([, signal]) => signal === "SIGTERM"), [], "nothing was asked to stop: the call had ended, and its number may be another process's");
        } else {
          assert.equal(typeof passLimit, "function", "its limit was still to come");
          passLimit();
          await until(() => s.answered(id));
          assert.deepEqual(s.answer(id), { out: "done\n", err: "", code: "0" }, "it is answered as it ended, not as one that ran too long");
          assert.deepEqual(sent.filter(([, signal]) => signal === "SIGTERM"), []);
          assert.ok(!s.said.some((line) => /running too long/.test(line)), s.said.join(" | "));
        }
      } finally {
        kill(holder);
        await s.server.stop();
      }
    }
  });

  it("takes with a call the child it left in its own group", async () => {
    const s = serving();
    const pub = join(s.project, "public");
    let child = 0;
    try {
      writeFileSync(join(pub, "stand-in-child"), "");
      const id = s.request(pub, ["check"]);
      await until(() => s.answered(id));
      child = await pidOnceIn(pub, "child.txt");
      assert.equal(s.answer(id).code, "0");
      await until(() => !isRunning(child), "the child it left is gone with it");
    } finally {
      kill(child);
      await s.server.stop();
    }
  });

  it("never signals a group noted under a call once its number is another process's", async () => {
    // The listing is the real one while HyperFrames lives. Once it has died, the "browser"'s row says it started at another time, as
    // a number given to a new process would: that is the listing the call's end looks at.
    let browser = 0;
    let hyperframes = 0;
    const run = (program, args, options) => {
      const ran = spawnSync(program, args, options);
      if (!browser || !hyperframes || !args.includes("-A") || ran.status !== 0) return ran;
      const rows = String(ran.stdout).split("\n");
      if (rows.some((line) => Number(line.trim().split(/\s+/)[0]) === hyperframes)) return ran;
      return { ...ran, stdout: rows.map((line) => (Number(line.trim().split(/\s+/)[0]) === browser ? line.replace(/\d\d:\d\d:\d\d \d{4}\s*$/, "00:00:01 1999") : line)).join("\n") };
    };
    const s = serving({ deps: { track: 100, startOf: processStart, run } });
    const pub = join(s.project, "public");
    try {
      writeFileSync(join(pub, "stand-in-orphan"), "");
      writeFileSync(join(pub, "stand-in-die"), "");
      const id = s.request(pub, ["check"]);
      // The stand-in writes the "browser"'s pid, then its own: each is waited for until it holds a pid.
      browser = await pidOnceIn(pub, "orphan.txt");
      hyperframes = await pidOnceIn(pub, "pid.txt");
      await until(() => s.kept.some((list) => list.some((one) => one.pid === browser)), "the browser's group is noted");
      await until(() => s.answered(id));
      await new Promise((r) => setTimeout(r, 200));
      assert.ok(isRunning(browser), "what has that number now was not signalled");
    } finally {
      kill(browser);
      await s.server.stop();
    }
  });

  it("notes no more groups under one call than its cap, by one listing a look, however many there are", async () => {
    // A call under which three thousand processes each lead a group of their own (numbers no Mac gives a process), in every listing.
    let call = 0;
    let listings = 0;
    const run = (program, args, options) => {
      const ran = spawnSync(program, args, options);
      if (!args.includes("-A") || ran.status !== 0) return ran;
      listings++;
      if (!call) return ran;
      const made = Array.from({ length: 3000 }, (_, i) => `${900000 + i} ${call} ${900000 + i} Tue Dec  1 10:00:00 2026`).join("\n");
      return { ...ran, stdout: `${ran.stdout}\n${made}\n` };
    };
    const sent = [];
    // Nothing is ever signalled by one of the made-up numbers.
    const safe = (target, signal) => (Math.abs(target) >= 900000 ? void sent.push([target, signal]) : process.kill(target, signal));
    const s = serving({ deps: { track: 30, under: 5, startOf: processStart, run, kill: safe } });
    const pub = join(s.project, "public");
    try {
      writeFileSync(join(pub, "stand-in-wait"), "");
      s.request(pub, ["check"]);
      await until(() => existsSync(join(pub, "pid.txt")));
      call = s.kept.at(-1)[0].pid;
      await until(() => s.said.some((line) => /more process groups than Studio notes/.test(line)), "the cap is said");
      const before = listings;
      await new Promise((r) => setTimeout(r, 200));
      assert.ok(listings - before <= 12, `one listing a look, not one for each group (${listings - before} in 200 ms)`);
      assert.ok(s.kept.every((list) => list.length <= 1 + 5), "the call and five groups under it at most");
      assert.equal(s.kept.at(-1).length, 6);
      assert.equal(s.said.filter((line) => /more process groups than Studio notes/.test(line)).length, 1, "said once");
    } finally {
      await s.server.stop();
    }
    assert.ok(sent.every(([, signal]) => signal === "SIGKILL" || signal === "SIGTERM"));
  });

  it("stops once: asked to stop again, it gives the same promise, and every caller waits for the end", async () => {
    const s = serving();
    const pub = join(s.project, "public");
    writeFileSync(join(pub, "stand-in-wait"), "");
    s.request(pub, ["check"]);
    const pid = await pidOnceIn(pub, "pid.txt");
    const first = s.server.stop();
    const second = s.server.stop();
    assert.equal(second, first);
    await second;
    assert.ok(!isRunning(pid), "what ran is stopped by the time the second caller goes on");
    assert.ok(!existsSync(s.answers), "and the answers are gone");
  });

  it("takes away only its own project's answers as it starts: another server's, in the same place, are left to it", async () => {
    let other = "";
    const s = serving({
      before: (w) => {
        other = join(dirname(answersDirOf(w.rkHome, SLUG)), "another-project-v1", "Old000000001");
        mkdirSync(other, { recursive: true });
        writeFileSync(join(other, "out"), "what HyperFrames printed for another project");
        // And one of its own, left by a run that died.
        mkdirSync(join(answersDirOf(w.rkHome, SLUG), "Old000000002"), { recursive: true });
      }
    });
    // A second server for another project in the same home (the RK21 harness beside a job, say): starting it leaves the first's alone.
    const tmp2 = join(s.rkHome, "tmp", "second");
    mkdirSync(tmp2, { recursive: true });
    const second = serveHyperframes({
      ask: askDirOf(tmp2), answers: answersDirOf(s.rkHome, "second-v1"), profile: s.profile, node: process.execPath, cli: s.cli, env: s.env, tools: s.ctx,
      sandboxExec: s.sandboxExec, every: 10, wait: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20)))
    });
    try {
      assert.ok(existsSync(join(other, "out")), "another project's answers are not this server's to take away");
      assert.ok(!existsSync(join(s.answers, "Old000000002")), "its own are made fresh");
      const id = s.request(join(s.project, "public"), ["check"]);
      await until(() => s.answered(id));
      assert.equal(s.answer(id).code, "0", "the first server still answers after the second started");
    } finally {
      await second.stop();
      await s.server.stop();
    }
    assert.ok(existsSync(join(other, "out")), "and a stop takes away only its own");
  });

  it("serves nothing when Studio's place for answers is a link: nothing is taken away or written through it", () => {
    const w = world();
    const elsewhere = join(w.home, "elsewhere");
    mkdirSync(join(elsewhere, SLUG, "Kept00000001"), { recursive: true });
    const place = dirname(answersDirOf(w.rkHome, SLUG));
    mkdirSync(dirname(place), { recursive: true });
    symlinkSync(elsewhere, place);
    const tmp = join(w.rkHome, "tmp", SLUG);
    mkdirSync(tmp, { recursive: true });
    assert.throws(() => serveHyperframes({
      ask: askDirOf(tmp), answers: answersDirOf(w.rkHome, SLUG), profile: join(w.home, "p.sb"), node: process.execPath, cli: join(w.home, "cli.mjs"), env: {}, tools: w.ctx,
      sandboxExec: join(w.home, "sandbox-exec")
    }), /not a folder of Studio's own/);
    assert.ok(existsSync(join(elsewhere, SLUG, "Kept00000001")), "what the link leads to is as it was");
    assert.ok(!existsSync(askDirOf(tmp)), "and nothing was set up to serve");
  });

  it("clears every project's leftover answers when asked to, and never through a link", () => {
    const w = world();
    const place = dirname(answersDirOf(w.rkHome, SLUG));
    for (const slug of [SLUG, "another-project-v1"]) mkdirSync(join(place, slug, "Old000000001"), { recursive: true });
    clearAnswers(w.rkHome);
    assert.deepEqual(readdirSync(place), []);
    // A link in its place: nothing is taken away where it leads.
    const elsewhere = join(w.home, "elsewhere");
    mkdirSync(join(elsewhere, "kept"), { recursive: true });
    rmSync(place, { recursive: true });
    symlinkSync(elsewhere, place);
    clearAnswers(w.rkHome);
    assert.ok(existsSync(join(elsewhere, "kept")));
    // None there: nothing to do.
    rmSync(place);
    clearAnswers(w.rkHome);
  });

  it("says in one fixed line that a snapshot or a render ended badly, and never for a check or a lint", async () => {
    const s = serving({ deps: { name: SLUG } });
    try {
      const pub = join(s.project, "public");
      const card = join(s.project, "cards", "c1");
      const lint = s.request(card, ["lint"]);
      await until(() => s.answered(lint));
      assert.equal(s.answer(lint).code, "3");
      writeFileSync(join(pub, "stand-in-fail"), "");
      writeFileSync(join(card, "stand-in-fail"), "");
      const check = s.request(pub, ["check"]);
      const snap = s.request(pub, ["snapshot", "--at", "0.500", "--no-end", "--describe", "false"]);
      const render = s.request(card, ["render", "-q", "delivery", "--quiet", "-o", "S3CRET.mp4"]);
      await until(() => s.answered(check) && s.answered(snap) && s.answered(render));
      assert.deepEqual([s.answer(check).code, s.answer(snap).code, s.answer(render).code], ["7", "7", "7"]);
      const ended = s.said.filter((line) => /ended \d+\.$/.test(line)).sort();
      assert.deepEqual(ended, [`A HyperFrames render of Reel Kit's worker for ${SLUG} ended 7.`, `A HyperFrames snapshot of Reel Kit's worker for ${SLUG} ended 7.`]);
      assert.ok(!s.said.some((line) => /S3CRET/.test(line)));
    } finally {
      await s.server.stop();
    }
  });

  it("reads a request only as a plain file of its own and of a request's size, however good what a link leads to is", async () => {
    const s = serving();
    try {
      const pub = join(s.project, "public");
      const good = [pub, String(process.pid), "check"].map((line) => `${line}\n`).join("");
      // Each of the two leads to a file that is, by itself, a perfectly good request.
      writeFileSync(join(s.tmp, "good-one"), good);
      writeFileSync(join(s.tmp, "good-two"), good);
      symlinkSync(join(s.tmp, "good-one"), join(s.ask, "Linked000001.ask"));
      linkSync(join(s.tmp, "good-two"), join(s.ask, "Hardlink0001.ask"));
      // And one good but for its size: a snapshot with more times than fit a request.
      const times = Array.from({ length: 4000 }, (_, i) => `${i}.500`).join(",");
      const big = s.request(pub, ["snapshot", "--at", times, "--no-end", "--describe", "false"], { id: "Toolarge0001" });
      await until(() => ["Linked000001", "Hardlink0001", big].every((id) => s.answered(id)));
      for (const id of ["Linked000001", "Hardlink0001", big]) assert.equal(s.answer(id).code, "126", id);
      assert.equal(s.said.filter((line) => /not a request Studio reads/.test(line)).length, 3, s.said.join(" | "));
      assert.deepEqual(s.hfRuns(), [], "nothing ran");
      // The reader itself: a folder is no request, a plain file of its own is. (A folder gives none either way, as reading one
      // fails: nothing here shows the reader's "is it a plain file" look by itself. That look is for what opens and reads without
      // being a file, a device or a socket, and each of those is refused by another check too: it holds nothing alone.)
      mkdirSync(join(s.tmp, "a folder"));
      assert.equal(readAsk(join(s.tmp, "a folder")), null);
      assert.deepEqual(readAsk(join(s.tmp, "good-one")), { cwd: pub, pid: process.pid, args: ["check"] });
      assert.equal(readAsk(join(s.ask, "Linked000001.ask")), null);
      assert.equal(readAsk(join(s.ask, "Hardlink0001.ask")), null);
    } finally {
      await s.server.stop();
    }
  });

  it("answers 126 when the sandbox program can't be started, never running HyperFrames without it", async () => {
    const s = serving({ deps: { sandboxExec: "/nowhere/sandbox-exec" } });
    try {
      const id = s.request(join(s.project, "public"), ["check"]);
      await until(() => s.answered(id));
      assert.equal(s.answer(id).code, "126");
      assert.deepEqual(s.hfRuns(), []);
      await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(s.said.filter((line) => /could not be answered/.test(line)), [], "it is answered once");
      assert.equal(s.said.filter((line) => /could not be started/.test(line)).length, 1);
    } finally {
      await s.server.stop();
    }
  });
});

// --- What is under a call, and what is stopped with it ---

describe("what runs under a call, and what is stopped with it", () => {
  const WHEN = "Tue Dec  1 10:00:00 2026";
  const LATER = "Tue Dec  1 10:30:00 2026";
  /** A stand-in `ps`: each listing in turn (the last one again after that), rows as [pid, parent, group, start]. */
  const psOf = (...listings) => {
    let asked = 0;
    const run = () => {
      const rows = listings[Math.min(asked++, listings.length - 1)];
      if (rows === null) return { status: 1, stdout: "" };
      return { status: 0, stdout: rows.map((row) => (typeof row === "string" ? row : `${String(row[0]).padStart(5)} ${String(row[1]).padStart(5)} ${String(row[2]).padStart(5)} ${row[3] ?? WHEN}    `)).join("\n") };
    };
    return Object.assign(run, { asked: () => asked });
  };
  /** What stopCall would signal, in order: [target, signal]. `absent` are the numbers no process has. */
  const signals = () => {
    const sent = [];
    return { sent, kill: (target, signal) => void sent.push([target, signal]) };
  };
  const mine = () => processesNow().find((row) => row.pid === process.pid).group;

  it("lists every process once, with when it started as the worker's processStart reads it", () => {
    const rows = processesNow();
    const me = rows.find((row) => row.pid === process.pid);
    assert.equal(me.parent, process.ppid);
    assert.equal(me.start, processStart(process.pid));
    assert.equal(processesNow(() => ({ status: 1, stdout: "" })), null);
    assert.equal(processesNow(() => { throw new Error("no ps"); }), null);
  });

  it("finds the groups under a call, never the runner's own group, group 0 or 1, or a row that is not a process", () => {
    const group = mine();
    const run = psOf([
      [process.pid, 1, group], [4000, process.pid, 4000], [4001, 4000, group], [4002, 4000, 1], [4003, 4000, 0],
      [4004, 4000, 4004, LATER], [4005, 4004, 4004], [4006, 4005, 4006], [6000, 1, 6000], [6001, 6000, 6001], "not a row at all", "7 8"
    ]);
    assert.deepEqual(groupsUnder(4000, run), [4000, 4004, 4006]);
    assert.deepEqual(groupsIn(processesNow(run), 4000), [{ group: 4000, start: WHEN }, { group: 4004, start: LATER }, { group: 4006, start: WHEN }]);
    // When ps can't be asked: the call's own group alone.
    assert.deepEqual(groupsUnder(4000, psOf(null)), [4000]);
    assert.deepEqual(groupsUnder(4000, () => { throw new Error("no ps"); }), [4000]);
  });

  it("asks every group to stop before it kills any, and kills what the call started since", async () => {
    const { sent, kill } = signals();
    const run = psOf(
      [[4000, process.pid, 4000], [4004, 4000, 4004]],
      [[4000, process.pid, 4000], [4004, 4000, 4004], [4007, 4000, 4007]]
    );
    await stopCall(4000, { grace: 50, gone: () => false, wait: async () => {}, run, kill });
    assert.deepEqual(sent, [[-4000, "SIGTERM"], [-4004, "SIGTERM"], [-4000, "SIGKILL"], [-4004, "SIGKILL"], [-4007, "SIGKILL"]]);
    assert.equal(run.asked(), 2, "two listings, however many groups");
  });

  it("kills a group of its first look that is no longer under the call only while it is still that group", async () => {
    // The call's browser, 5001, was under it at the first look. By the second it is under launchd: the call died without closing it.
    const first = [[4000, process.pid, 4000], [5001, 4000, 5001]];
    const cases = [
      ["its leader is the same process: killed", [[5001, 1, 5001]], true],
      ["no process has its number: what is left of the group is killed", [[5002, 1, 5001]], true],
      ["its number is another process's now: never signalled", [[5001, 1, 5001, LATER]], false]
    ];
    for (const [what, second, killed] of cases) {
      const { sent, kill } = signals();
      await stopCall(4000, { grace: 50, gone: () => true, wait: async () => {}, run: psOf(first, second), kill });
      assert.equal(sent.some(([target, signal]) => target === -5001 && signal === "SIGKILL"), killed, what);
      assert.ok(sent.some(([target, signal]) => target === -4000 && signal === "SIGKILL"), "the call's own group, which no process has the number of, goes");
    }
  });

  it("never looks under, or kills, a call's number once it is another process's", async () => {
    const { sent, kill } = signals();
    // The call has ended and been reaped; by the second look its number leads another process, with a child in a group of its own.
    const run = psOf([[4000, process.pid, 4000]], [[4000, 1, 4000, LATER], [4009, 4000, 4009]]);
    await stopCall(4000, { grace: 50, gone: () => true, wait: async () => {}, run, kill });
    assert.deepEqual(sent, [[-4000, "SIGTERM"]], "only the first look's own signal, while it was still the call");
    // While it has not ended, its number is the runner's own child's: its groups are looked for again and killed.
    const live = signals();
    await stopCall(4000, { grace: 50, gone: () => false, wait: async () => {}, run: psOf([[4000, process.pid, 4000]], [[4000, process.pid, 4000], [4009, 4000, 4009]]), kill: live.kill });
    assert.deepEqual(live.sent, [[-4000, "SIGTERM"], [-4000, "SIGKILL"], [-4009, "SIGKILL"]]);
    // A start handed in (a record's) is what its number is checked against.
    const record = signals();
    await stopCall(4000, { grace: 50, gone: () => true, wait: async () => {}, run: psOf([[4000, 1, 4000]], [[4000, 1, 4000], [4009, 4000, 4009]]), start: LATER, kill: record.kill });
    assert.deepEqual(record.sent, [], "the process there never was the one recorded: nothing is sent to it, not even a first ask");
  });

  it("kills only the call's own group, and only while it has not ended, when ps can't be asked again", async () => {
    const running = signals();
    await stopCall(4000, { grace: 50, gone: () => false, wait: async () => {}, run: psOf([[4000, process.pid, 4000], [4004, 4000, 4004]], null), kill: running.kill });
    assert.deepEqual(running.sent, [[-4000, "SIGTERM"], [-4004, "SIGTERM"], [-4000, "SIGKILL"]]);
    const ended = signals();
    await stopCall(4000, { grace: 50, gone: () => true, wait: async () => {}, run: psOf([[4000, process.pid, 4000]], null), kill: ended.kill });
    assert.deepEqual(ended.sent, [[-4000, "SIGTERM"]]);
    // A process another runner left (no child of this one), surely the one its record names a moment ago, and still there after the
    // grace: it is killed all the same, as it was before any listing was asked for. Gone by then, it is not.
    const left = signals();
    await stopCall(4000, { grace: 50, gone: () => false, wait: async () => {}, run: psOf([[4000, 1, 4000]], null), start: WHEN, child: false, kill: left.kill });
    assert.deepEqual(left.sent, [[-4000, "SIGTERM"], [-4000, "SIGKILL"]]);
    const went = signals();
    await stopCall(4000, { grace: 50, gone: () => true, wait: async () => {}, run: psOf([[4000, 1, 4000]], null), start: WHEN, child: false, kill: went.kill });
    assert.deepEqual(went.sent, [[-4000, "SIGTERM"]]);
  });

  it("signals nothing of a number that is another process's by the first look: neither it nor what runs under it", async () => {
    // The record named 4000, started at WHEN. By the time the listing is taken (after a look at every entry, one ps each), 4000 is
    // another process, started later, with a child in a group of its own: none of that is the dead runner's.
    const reused = [[4000, 1, 4000, LATER], [4009, 4000, 4009, LATER]];
    const left = signals();
    await stopLeft([{ pid: 4000, start: WHEN }], { grace: 50, alive: () => true, wait: async () => {}, run: psOf(reused, reused), kill: left.kill });
    assert.deepEqual(left.sent, [], "nothing is asked to stop, and nothing killed");
    const call = signals();
    await stopCall(4000, { grace: 50, gone: () => false, wait: async () => {}, run: psOf(reused, reused), start: WHEN, child: false, kill: call.kill });
    assert.deepEqual(call.sent, []);
    // One whose leader has gone keeps its own group (a gone leader's group can only be its own), and nothing is looked for under it.
    const gone = signals();
    await stopLeft([{ pid: 4000, start: WHEN }, { pid: 5000, start: WHEN }], {
      grace: 50, alive: () => false, wait: async () => {}, kill: gone.kill,
      run: psOf([[4001, 1, 4000], [5000, 1, 5000], [5001, 5000, 5001]], [[4001, 1, 4000]])
    });
    assert.deepEqual(gone.sent, [[-4000, "SIGTERM"], [-5000, "SIGTERM"], [-5001, "SIGTERM"], [-4000, "SIGKILL"], [-5000, "SIGKILL"], [-5001, "SIGKILL"]]);
  });

  it("kills what a call that has just ended left in its own group even with no listing, and no group noted under it", () => {
    const none = signals();
    killLeft(null, 4000, WHEN, new Map([[5001, WHEN]]), none.kill);
    assert.deepEqual(none.sent, [[-4000, "SIGKILL"]], "its own group, as its end always did; a noted group can't be checked, so it is left");
    const listed = signals();
    killLeft(processesNow(psOf([[5001, 1, 5001], [5002, 1, 5002, LATER]])), 4000, WHEN, new Map([[5001, WHEN], [5002, WHEN]]), listed.kill);
    assert.deepEqual(listed.sent, [[-4000, "SIGKILL"], [-5001, "SIGKILL"]], "by a listing: its own group (no process has its number) and the noted group that is still that process");
    const reused = signals();
    killLeft(processesNow(psOf([[4000, 1, 4000, LATER]])), 4000, WHEN, new Map(), reused.kill);
    assert.deepEqual(reused.sent, [], "its number is another process's: nothing is signalled");
  });
});

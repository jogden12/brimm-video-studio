// Studio runs every HyperFrames call of its Reel Kit worker (reel-kit-hf.js, reel-kit-worker-tools.js hfDecision; RK21, option 1, as Jason
// chose on 2026-12-01: "A: Studio runs every call"). HyperFrames' Chrome can't run inside the worker's Claude Code sandbox, so the
// worker's npx leaves Studio a request and Studio's job runner, outside any sandbox, judges it by the guard's own table and runs it under
// its own sandbox-exec profile.
// No test runs the real HyperFrames, a real Chrome or the real sandbox-exec: tests/stand-ins/sandbox-exec.mjs stands in for the sandbox,
// and a small script for HyperFrames' program. Every test builds a temp home with a space in its name, as BRIMM Video Work has.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { realOf as realOfPlace } from "../places.js";
import { HF_ANSWERS, HF_ASK, PIN, binDir, kitDir, reelKitEnv, reelKitHome, venvPython } from "../reel-kit.js";
import { answersDirOf, askDirOf, serveHyperframes } from "../reel-kit-hf.js";
import { isRunning } from "../run.js";
import { factsOf, workFolder } from "../settings.js";
import { STYLE_WORK, hfDecision, workerDecision, workerSandbox } from "../reel-kit-worker-tools.js";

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

// --- Studio serves the requests ---

const SANDBOX = fileURLToPath(new URL("./stand-ins/sandbox-exec.mjs", import.meta.url));
const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const SLUG = "abc123-reel-2-v1";
const lines = (path) => (existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const until = async (test, what = "it happened in time") => {
  for (let i = 0; i < 600 && !test(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(test(), what);
};

/** A made-up Mac with Studio serving one run's requests: a stand-in for HyperFrames' program (it writes each run to a log: its words, its
    folder and the names of its environment; `check` prints a line, `lint` fails with 3, `snapshot` writes a frame in its folder, and a
    word `wait` makes it write its pid and stay until it is stopped), started through the stand-in sandbox-exec. */
function serving(more = {}) {
  const w = world();
  const hfLog = join(w.home, "hyperframes.log");
  const sandboxLog = join(w.home, "sandbox-exec.log");
  const cli = join(w.home, "hyperframes.mjs");
  writeFileSync(cli, `import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(hfLog)}, JSON.stringify({ args, cwd: process.cwd(), env: Object.keys(process.env).sort(), tmp: process.env.TMPDIR }) + "\\n");
if (args.includes("wait")) {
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
} else if (args[0] === "check" && args.includes("loud")) {
  process.stdout.write("x".repeat(3 << 20));
} else process.stdout.write("9 layout samples\\n");
`);
  const sandboxExec = join(w.home, "sandbox-exec");
  writeFileSync(sandboxExec, `#!/bin/sh\nSANDBOX_EXEC_LOG='${sandboxLog}' exec '${process.execPath}' '${SANDBOX}' "$@"\n`);
  chmodSync(sandboxExec, 0o755);
  const tmp = join(w.rkHome, "tmp", SLUG);
  mkdirSync(tmp, { recursive: true });
  const ask = askDirOf(tmp);
  const answers = answersDirOf(w.rkHome, SLUG);
  const profile = join(w.home, "Library", "Application Support", "BRIMM Video", "reel-kit-worker", `${SLUG}.hf.sb`);
  mkdirSync(dirname(profile), { recursive: true });
  writeFileSync(profile, "(version 1)\n(deny default)\n; a made-up profile\n");
  const said = [];
  const kept = [];
  const env = { ...reelKitEnv({ home: w.home, node: process.execPath, base: { HOME: w.home } }), TMPDIR: tmp };
  const server = serveHyperframes({
    ask, answers, profile, node: process.execPath, cli, env, tools: more.tools ?? w.ctx, sandboxExec, every: 10, grace: 200,
    wait: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))), log: (line) => said.push(line), running: (list) => kept.push(list), ...more.deps
  });
  let n = 0;
  /** Leave a request as the worker's npx does: whole, under another name first. Its id. */
  const request = (cwd, args, id = `Req${String(++n).padStart(9, "0")}`) => {
    writeFileSync(join(ask, `new.${id}`), [cwd, ...args].map((line) => `${line}\n`).join(""));
    renameSync(join(ask, `new.${id}`), join(ask, `${id}.ask`));
    return id;
  };
  const answered = (id) => existsSync(join(answers, id, "code"));
  const answer = (id) => ({ out: readFileSync(join(answers, id, "out"), "utf8"), err: readFileSync(join(answers, id, "err"), "utf8"), code: readFileSync(join(answers, id, "code"), "utf8") });
  return { ...w, server, ask, answers, profile, tmp, cli, said, kept, request, answered, answer, hfRuns: () => lines(hfLog), sandboxRuns: () => lines(sandboxLog) };
}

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
      // Reel Kit's own quiet environment, and never the two folders: HyperFrames run by Studio asks Studio for nothing.
      assert.equal(hf.tmp, s.tmp);
      assert.ok(hf.env.includes("HYPERFRAMES_NO_TELEMETRY") && hf.env.includes("REEL_KIT_HOME"));
      assert.deepEqual(hf.env.filter((name) => name === HF_ASK || name === HF_ANSWERS || /ANTHROPIC|CLAUDE/.test(name)), []);
      const failed = s.request(join(s.project, "cards", "c1"), ["lint"]);
      await until(() => s.answered(failed));
      assert.deepEqual(s.answer(failed), { out: "", err: "1 error\n", code: "3" });
    } finally {
      await s.server.stop();
    }
  });

  it("refuses what the table refuses, running nothing, and says so to the worker and in the log", async () => {
    const s = serving();
    try {
      const ids = [
        s.request(join(s.project, "public"), ["render", "-o", "video.mp4"]),
        s.request(join(s.project, "public"), ["publish"]),
        s.request(s.outside, ["check"]),
        s.request(join(s.project, "public"), ["snapshot", "--out", join(s.outside, "frames")]),
        // Words that would write over a terminal's screen, or start a line of their own, if a log printed them as they are.
        s.request(join(s.project, "public"), ["check", "a\u001b[2Jb\rc\u0007", "x".repeat(900)])
      ];
      await until(() => ids.every(s.answered));
      for (const id of ids) {
        const a = s.answer(id);
        assert.equal(a.code, "126", id);
        assert.equal(a.out, "");
        assert.match(a.err, /Studio's Reel Kit worker does not run HyperFrames that way/);
      }
      assert.deepEqual(s.sandboxRuns(), []);
      assert.deepEqual(s.hfRuns(), []);
      assert.equal(s.said.filter((line) => /refused/.test(line)).length, 5);
      assert.ok(s.said.some((line) => line.includes("publish")), "the log names what was asked");
      // What a request says is the worker's own text: the log holds it with no control character, and only its start.
      for (const line of s.said) {
        assert.doesNotMatch(line, /\p{Cc}/u, JSON.stringify(line));
        assert.ok(line.length <= 400, String(line.length));
      }
      assert.ok(s.said.some((line) => line.includes("a?[2Jb?c?")), s.said.join(" | "));
    } finally {
      await s.server.stop();
    }
  });

  it("takes a request only as a plain file of the right name, once, and never through a link", async () => {
    const s = serving();
    try {
      const pub = join(s.project, "public");
      // Not requests: a name still being written, another ending, an id of the wrong shape, a folder, a link to a request elsewhere.
      writeFileSync(join(s.ask, "new.Abcdefghijkl"), `${pub}\ncheck\n`);
      writeFileSync(join(s.ask, "Abcdefghijkl.txt"), `${pub}\ncheck\n`);
      writeFileSync(join(s.ask, "short.ask"), `${pub}\ncheck\n`);
      mkdirSync(join(s.ask, "Folderfolder.ask"));
      writeFileSync(join(s.outside, "elsewhere"), `${pub}\ncheck\n`);
      symlinkSync(join(s.outside, "elsewhere"), join(s.ask, "Linkedlinked.ask"));
      // Not readable as one: no line's end, nothing at all, far too large.
      const cut = "Cutcutcutcut";
      writeFileSync(join(s.ask, `${cut}.ask`), `${pub}\ncheck`);
      const empty = "Emptyempty00";
      writeFileSync(join(s.ask, `${empty}.ask`), "");
      const large = "Largelarge00";
      writeFileSync(join(s.ask, `${large}.ask`), `${pub}\ncheck\n${"x\n".repeat(60000)}`);
      const good = s.request(pub, ["check"]);
      await until(() => s.answered(good) && s.answered(cut) && s.answered(empty) && s.answered(large));
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(s.hfRuns().length, 1, "only the one good request ran, once");
      for (const id of [cut, empty, large]) assert.equal(s.answer(id).code, "126", id);
      assert.deepEqual(readdirSync(s.answers).sort(), [cut, empty, large, good].sort());
      // Studio takes nothing away from the folder the worker writes: it only reads there.
      assert.ok(existsSync(join(s.ask, `${good}.ask`)) && existsSync(join(s.outside, "elsewhere")));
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
      writeFileSync(join(planted, "Plantedplant.ask"), `${pub}\ncheck\n`);
      renameSync(s.ask, `${s.ask}.moved`);
      symlinkSync(planted, s.ask);
      await until(() => s.said.some((line) => /no longer/.test(line)));
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(!s.answered("Plantedplant"));
      assert.equal(s.hfRuns().length, 1);
    } finally {
      await s.server.stop();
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
    mkdirSync(s.ask, { recursive: true });
    rmSync(s.ask, { recursive: true });
    const again = serveHyperframes({ ask: s.ask, answers: s.answers, profile: s.profile, node: process.execPath, cli: s.cli, env: {}, tools: s.ctx, every: 10 });
    try {
      assert.deepEqual(readdirSync(s.answers), []);
    } finally {
      await again.stop();
    }
  });

  it("runs a few at once, the rest in turn, and keeps a list of what runs for the next job to stop", async () => {
    const s = serving({ deps: { atOnce: 2 } });
    try {
      const folders = ["public", "cards/c1", "cards/c2"].map((name) => join(s.project, name));
      const ids = folders.map((folder) => s.request(folder, ["snapshot", "--describe", "wait"]));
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

  it("serves no more once a run has asked more times than a run may, and says so once", async () => {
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
  });

  it("stops a call that runs too long and answers 124, and keeps only the end of a very long output", async () => {
    const s = serving({ deps: { limit: 3000 } });
    try {
      const pub = join(s.project, "public");
      const slow = s.request(pub, ["snapshot", "--describe", "wait"]);
      await until(() => existsSync(join(pub, "pid.txt")));
      assert.ok(!s.answered(slow), "no answer while it runs");
      await until(() => s.answered(slow));
      assert.equal(s.answer(slow).code, "124");
      assert.match(s.answer(slow).err, /too long/);
      const pid = Number(readFileSync(join(pub, "pid.txt"), "utf8"));
      await until(() => !isRunning(pid));
      const loud = s.request(pub, ["check", "loud"]);
      await until(() => s.answered(loud));
      assert.equal(s.answer(loud).code, "0");
      assert.ok(s.answer(loud).out.length <= 1 << 20);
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

// The cutout (Jason, 2026-12-02: "Build it, after this merge"): HyperFrames' background removal, which Reel Kit's cutout.py asks for so
// that type and artifacts can go behind the speaker's head. Studio runs it as it runs every HyperFrames call of its worker (reel-kit-hf.js),
// under a profile of its own that reads exactly the model and onnxruntime-node the install laid out, and has no network.
// Here: the table admits exactly cutout.py's own call (reel-kit-worker-tools.js hfDecision), and the profile (reel-kit-profile.js
// cutoutProfile) reads and writes what it says. Nothing is run: the table reads only the made-up folders below, and the profile is text.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PIN, binDir, cutoutHome, cutoutLayout, hfDir, kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { CHROME_NEEDS, MACH_SERVICES, cutoutProfile, renderProfile, userTempOf } from "../reel-kit-profile.js";
import { CUTOUT_WORDS, OWN_NAMES, STYLE_WORK, hfDecision, hfRefusal, hfSaid, workerDecision } from "../reel-kit-worker-tools.js";
import { factsOf, workFolder } from "../settings.js";

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

/** A Mac with Reel Kit in place and one edit's project, cut as cut.py leaves it (assets/aroll.mp4), and a style job's copy. */
function world() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "rk cutout-")));
  homes.push(home);
  const kit = kitDir(home);
  mkdirSync(join(kit, "pipeline"), { recursive: true });
  const rkHome = reelKitHome(home);
  mkdirSync(dirname(venvPython(home)), { recursive: true });
  const bin = binDir(home);
  mkdirSync(bin, { recursive: true });
  const project = join(workFolder(home), "Pricing", "Pricing, Reel 2 Reel Kit v1");
  for (const folder of ["public", "assets", "cards/c1", "work"]) mkdirSync(join(project, folder), { recursive: true });
  writeFileSync(join(project, "assets", "aroll.mp4"), "the J-cut picture");
  const style = join(rkHome, STYLE_WORK, "change-1");
  for (const folder of ["assets", "style/board/_work/hifi"]) mkdirSync(join(style, folder), { recursive: true });
  writeFileSync(join(style, "assets", "aroll.mp4"), "a frame's clip");
  const outside = join(home, "Outside");
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "her.mp4"), "hers");
  return { home, kit, rkHome, bin, project, style, outside, ctx: { project, kit, rkHome, bin }, styleCtx: { project: style, kit, rkHome, bin } };
}
const decide = (w, at, args, ctx = w.ctx) => hfDecision({ cwd: at, args }, ctx);
/** The worker's own command for the same words, as the hook is handed it (reel-kit-hf.test.js `hooked`). */
const hooked = (w, at, args) => {
  const command = [`"${join(w.bin, "npx")}"`, "--in", `"${at}"`, "-y", `hyperframes@${PIN.hyperframes.version}`, ...args].join(" ");
  return workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "a step" }, cwd: w.project, session_id: "s" }, w.ctx).decision;
};

describe("the table admits exactly cutout.py's own call", () => {
  it("is cutout.py's words, word for word, as Reel Kit 1.2.0 writes them", () => {
    assert.deepEqual(CUTOUT_WORDS, ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best"]);
    assert.ok(Object.isFrozen(CUTOUT_WORDS));
  });

  it("runs it in the edit's own folder, as the cutout, and nothing else as the cutout", () => {
    const w = world();
    const said = decide(w, w.project, [...CUTOUT_WORDS]);
    assert.deepEqual([said.decision, said.cwd, said.cutout], ["run", w.project, true]);
    // A cutout made before (cutout.py run again) is written over: a plain file is there.
    writeFileSync(join(w.project, "assets", "subject.webm"), "the cutout before");
    assert.equal(decide(w, w.project, [...CUTOUT_WORDS]).decision, "run");
    // Every other call Studio runs is no cutout.
    const check = decide(w, join(w.project, "public"), ["check"]);
    assert.deepEqual([check.decision, check.cutout], ["run", false]);
  });

  it("refuses any other background removal, by the cutout's own reason: other words, another folder, a style job's board", () => {
    const w = world();
    const words = [
      ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm"],
      ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "fast"],
      ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best", "--device", "cpu"],
      ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best", "--background-output", "assets/plate.webm"],
      ["remove-background", "assets/aroll.mp4", "-o", "assets/subject.mov", "--quality", "best"],
      ["remove-background", "assets/aroll.mp4", "-o", join(w.project, "assets", "subject.webm"), "--quality", "best"],
      ["remove-background", join(w.outside, "her.mp4"), "-o", "assets/subject.webm", "--quality", "best"],
      ["remove-background", "../../Outside/her.mp4", "-o", "assets/subject.webm", "--quality", "best"],
      ["remove-background", "assets/aroll.mp4", "--output", "assets/subject.webm", "--quality", "best"],
      ["remove-background", "--quality", "best", "assets/aroll.mp4", "-o", "assets/subject.webm"],
      ["remove-background", "--info"],
      ["remove-background", "frame.jpg", "-o", "subject.png"]
    ];
    for (const args of words) {
      const said = decide(w, w.project, args);
      assert.deepEqual([said.decision, said.why], ["refuse", "cutout"], args.join(" "));
    }
    for (const at of [join(w.project, "public"), join(w.project, "assets"), join(w.project, "cards", "c1"), join(w.project, "work")]) {
      assert.deepEqual([decide(w, at, [...CUTOUT_WORDS]).decision, decide(w, at, [...CUTOUT_WORDS]).why], ["refuse", "cutout"], at);
    }
    // A style job's board asks for a frame's cutout; its copy runs none.
    assert.equal(decide(w, join(w.style, "style", "board", "_work", "hifi"), ["remove-background", "frame.jpg", "-o", "subject.png"], w.styleCtx).why, "cutout");
    assert.equal(decide(w, w.style, [...CUTOUT_WORDS], w.styleCtx).why, "cutout");
  });

  it("runs it only on the edit's own picture and into its own assets: never through a link, a folder or a picture that isn't there", () => {
    const refusedFor = (change) => {
      const w = world();
      change(w);
      const said = decide(w, w.project, [...CUTOUT_WORDS]);
      return [said.decision, said.why];
    };
    const assets = (w) => join(w.project, "assets");
    // cutout.py's own call, in the edit's own folder, with the cut's files not as they must be: a word and a line of its own (M6), never
    // "only as cutout.py asks for it", which it was. No assets/ at all: cut.py has not run yet.
    assert.deepEqual(refusedFor((w) => rmSync(assets(w), { recursive: true })), ["refuse", "cutoutFiles"]);
    // assets/ a link: out of the project, or to another folder in it.
    assert.deepEqual(refusedFor((w) => (rmSync(assets(w), { recursive: true }), symlinkSync(w.outside, assets(w)))), ["refuse", "cutoutFiles"]);
    assert.deepEqual(refusedFor((w) => (rmSync(assets(w), { recursive: true }), symlinkSync(join(w.project, "public"), assets(w)))), ["refuse", "cutoutFiles"]);
    // aroll.mp4 a link to her file, a folder, or not there.
    assert.deepEqual(refusedFor((w) => (rmSync(join(assets(w), "aroll.mp4")), symlinkSync(join(w.outside, "her.mp4"), join(assets(w), "aroll.mp4")))), ["refuse", "cutoutFiles"]);
    assert.deepEqual(refusedFor((w) => (rmSync(join(assets(w), "aroll.mp4")), mkdirSync(join(assets(w), "aroll.mp4")))), ["refuse", "cutoutFiles"]);
    assert.deepEqual(refusedFor((w) => rmSync(join(assets(w), "aroll.mp4"))), ["refuse", "cutoutFiles"]);
    // A hard link is a plain file to a sandbox: aroll.mp4 with a second name (her file's) is not the edit's own picture.
    assert.deepEqual(refusedFor((w) => (rmSync(join(assets(w), "aroll.mp4")), linkSync(join(w.outside, "her.mp4"), join(assets(w), "aroll.mp4")))), ["refuse", "cutoutFiles"]);
    // subject.webm a link (HyperFrames renames its output over the name, so a link there would be replaced, but nothing is run through
    // one) or a folder.
    assert.deepEqual(refusedFor((w) => symlinkSync(join(w.outside, "her.mp4"), join(assets(w), "subject.webm"))), ["refuse", "cutoutFiles"]);
    assert.deepEqual(refusedFor((w) => mkdirSync(join(assets(w), "subject.webm"))), ["refuse", "cutoutFiles"]);
    // The project itself reached by a link is judged by its real path, as every call is: it is the project, and runs.
    const w = world();
    const link = join(w.home, "a-link");
    symlinkSync(w.project, link);
    assert.deepEqual([decide(w, link, [...CUTOUT_WORDS]).decision, decide(w, link, [...CUTOUT_WORDS]).cwd], ["run", w.project]);
  });

  it("is Reel Kit's Python's to ask for: the worker's own command is refused it", () => {
    const w = world();
    assert.equal(hooked(w, w.project, [...CUTOUT_WORDS]), "deny");
    assert.equal(hooked(w, join(w.project, "public"), [...CUTOUT_WORDS]), "deny");
  });

  it("says why in one plain line each: any other background removal, cutout.py's own before the cut is there, and a Mac whose cutout isn't set up", () => {
    assert.match(hfRefusal("cutout"), /^Studio's Reel Kit worker [^\n]+cutout\.py/);
    assert.match(hfRefusal("cutoutMissing"), /^Studio's Reel Kit worker [^\n]+set up/);
    assert.match(hfRefusal("cutoutMissing"), /install/);
    assert.match(hfRefusal("cutoutFiles"), /^Studio's Reel Kit worker makes the cutout only from the cut in assets\/: aroll\.mp4 a plain file of its own \(run cut\.py first\)/);
    const lines = [hfRefusal("cutout"), hfRefusal("cutoutMissing"), hfRefusal("cutoutFiles")];
    for (const line of lines) assert.ok(!line.includes("\n") && line.length < 220, line);
    assert.equal(new Set(lines).size, 3);
    assert.match(hfSaid(["remove-background", "S3CRET"], "cutoutFiles"), /^remove-background, the cut is not there yet, or its files are not plain ones$/);
    assert.match(hfSaid(["remove-background", "S3CRET"], "cutoutMissing"), /^remove-background, .*set up/);
    assert.doesNotMatch(hfSaid(["remove-background", "S3CRET"], "cutout"), /S3CRET/);
  });
});

// --- The cutout's profile ---

const FIXED = "/Users/sallie";
const facts = factsOf(FIXED, { root: `${FIXED}/Dropbox/BRIMM Video`, machine: "Mac Studio" }, { tmp: "/private/tmp", uid: 501, env: {} });
const project = `${FIXED}/BRIMM Video Work/Pricing/Pricing, Reel 2 Reel Kit v1`;
const tmp = `${FIXED}/BRIMM Video Work/.reel-kit/tmp/abc123-reel-2-v1`;
const rkHome = reelKitHome(FIXED);
const NODE = "/opt/homebrew/Cellar/node/26.11.1/bin/node";
const OWN_FFMPEG = `${rkHome}/tools/ffmpeg-9.0.2/ffmpeg`;
const given = { checkout: `${FIXED}/Studio`, project, kit: kitDir(FIXED), rkHome, facts, tmp, cutout: cutoutHome(FIXED), programs: [NODE, OWN_FFMPEG, `${rkHome}/tools/ffmpeg-9.0.2/ffprobe`] };
/** Every place a kind of rule names, by `(subpath …)` or `(literal …)`: `{ subpath: [...], literal: [...] }`. */
function placesOf(text, start) {
  const found = { subpath: [], literal: [] };
  for (const line of text.split("\n").filter((l) => l.startsWith(start))) {
    for (const [, kind, path] of line.matchAll(/\((subpath|literal) "((?:[^"\\]|\\.)*)"\)/g)) found[kind].push(path.replace(/\\(["\\])/g, "$1"));
  }
  return found;
}
const under = (paths, place) => paths.some((path) => place === path || place.startsWith(`${path}/`));

describe("the cutout's profile", () => {
  it("has no network at all: not even the loopback a render's Chrome is given", () => {
    const text = cutoutProfile(given);
    const lines = text.trim().split("\n");
    assert.equal(lines.at(-1), "(deny network*)");
    assert.equal(lines.filter((line) => /network/.test(line)).length, 1);
    for (const need of CHROME_NEEDS) assert.ok(!text.includes(need), need);
    assert.doesNotMatch(text, /localhost|mach-register|Chromium|system-sched/);
    assert.match(lines[0], /^\(version 1\)$/);
    assert.equal(lines[1], "(deny default)");
  });

  it("reads no preference domain of hers (RENDER-3)", () => {
    // `(allow user-preference-read)` let it read any of her preference domains through cfprefsd (the 2 December review: the same 96,830
    // bytes of Finder's as under the render's profiles, with the cutout's home as HOME). HyperFrames' background removal is node,
    // onnxruntime and ffmpeg: none of them needs one. cfprefsd's two services stay named, and answer nothing without the line.
    assert.ok(!cutoutProfile(given).split("\n").includes("(allow user-preference-read)"));
  });

  it("reads exactly the model and onnxruntime-node of the cutout's home, and none of the rest of it", () => {
    const text = cutoutProfile(given);
    const reads = placesOf(text, "(allow file-read* ");
    const { model, runtime } = cutoutLayout(cutoutHome(FIXED));
    assert.ok(reads.literal.includes(model) && reads.literal.includes(`/System/Volumes/Data${model}`), "the model, by itself, in both spellings");
    assert.ok(reads.subpath.includes(runtime) && reads.subpath.includes(`/System/Volumes/Data${runtime}`), "onnxruntime-node's folder");
    assert.ok(!under(reads.subpath, cutoutHome(FIXED)) && !reads.literal.includes(cutoutHome(FIXED)), "never the cutout's home as a whole");
    assert.ok(!under([...reads.subpath, ...reads.literal], join(cutoutHome(FIXED), ".studio-pin.json")));
    // And of the rest of Reel Kit: its own HyperFrames, which it runs, and nothing else.
    assert.ok(reads.subpath.includes(hfDir(FIXED)));
    for (const place of [kitDir(FIXED), `${rkHome}/tools`, `${rkHome}/tools/studio/hf-answers/other`, `${rkHome}/tools/bin`, `${rkHome}/.venv`, `${rkHome}/models`, `${rkHome}/style`, `${rkHome}/fx`, `${rkHome}/cards`, `${rkHome}/hf`, `${rkHome}/trials`, `${FIXED}/.cache/hyperframes/chrome`, `${FIXED}/.cache/hyperframes/background-removal/models/u2net_human_seg.onnx`]) {
      assert.ok(!under(reads.subpath, place) && !reads.literal.includes(place), place);
    }
  });

  it("reads only the programs it is given, one inside REEL_KIT_HOME by itself, and denies every gated place after them", () => {
    const text = cutoutProfile(given);
    const reads = placesOf(text, "(allow file-read* ");
    assert.ok(reads.subpath.includes("/opt/homebrew/Cellar/node/26.11.1"), "Studio's node, by the folder it is installed in");
    assert.ok(reads.literal.includes(OWN_FFMPEG) && reads.literal.includes(`${rkHome}/tools/ffmpeg-9.0.2/ffprobe`), "Reel Kit's own ffmpeg and ffprobe, each by itself");
    assert.ok(!reads.subpath.includes(`${rkHome}/tools/ffmpeg-9.0.2`) && !reads.subpath.includes(`${rkHome}/tools`));
    // HyperFrames is given ffmpeg and ffprobe by Reel Kit's links in tools/bin (hyperframesPins), and looks at each before it runs it:
    // the two links themselves are read, and nothing else of tools/bin (a scratch run under macOS's sandbox-exec, 2 Dec, found it
    // saying "ffmpeg and ffprobe are required" without them).
    for (const name of ["ffmpeg", "ffprobe"]) assert.ok(reads.literal.includes(`${rkHome}/tools/bin/${name}`) && reads.literal.includes(`/System/Volumes/Data${rkHome}/tools/bin/${name}`), name);
    for (const name of ["npx", "node", "python3"]) assert.ok(!reads.literal.includes(`${rkHome}/tools/bin/${name}`), name);
    const lines = text.split("\n");
    const programs = lines.findIndex((line) => line.startsWith("(allow file-read* ") && line.includes(NODE.split("/bin/")[0]));
    const homeDeny = lines.findIndex((line) => line.startsWith("(deny file-read* ") && line.includes(`(subpath "${FIXED}")`));
    assert.ok(homeDeny > 0 && programs > homeDeny, "the home is denied, then the programs read back");
  });

  it("starts only the programs it is given, each by its real path: no other program on the Mac (cutout-serve-5)", () => {
    // A bare `(allow process-exec)` let the code under it start any program on the Mac, one it could not even read among them
    // (/usr/bin/defaults, /usr/bin/security, a script in the project): reading a program is not what starting it needs. HyperFrames'
    // background removal starts ffmpeg and ffprobe, no shell; sandbox-exec starts Studio's node. As the local page's profile names its
    // Python.
    const lines = cutoutProfile(given).split("\n").filter((line) => /^\((allow|deny) process-exec/.test(line));
    assert.deepEqual(lines, [`(allow process-exec (literal "${NODE}") (literal "${OWN_FFMPEG}") (literal "${rkHome}/tools/ffmpeg-9.0.2/ffprobe"))`]);
    // Given none, it starts none: not even a bare line to fall back on.
    assert.ok(!cutoutProfile({ ...given, programs: [] }).split("\n").some((line) => /process-exec/.test(line)));
  });

  it("writes only the project and the run's temp folder, never Studio's own names there, and never takes either away", () => {
    const text = cutoutProfile(given);
    const writes = placesOf(text, "(allow file-write* ");
    assert.deepEqual(writes.subpath.sort(), [project, tmp, `/System/Volumes/Data${project}`, `/System/Volumes/Data${tmp}`].sort());
    assert.deepEqual(writes.literal, []);
    // Studio's own names, at any depth under either, as the render's profile denies them for the same two folders.
    const ownLine = (profile) => profile.split("\n").filter((line) => line.startsWith("(deny file-write* "));
    assert.deepEqual(ownLine(text), ownLine(renderProfile(given)));
    assert.ok(ownLine(text).some((line) => line.includes("(regex ") && line.includes("[eE][nN][vV]")) && OWN_NAMES.length > 0);
    assert.deepEqual(placesOf(text, "(deny file-write-unlink ").literal.sort(), writes.subpath.sort());
  });

  it("reads no .env, after every read it allows", () => {
    const lines = cutoutProfile(given).split("\n");
    const at = lines.findIndex((line) => line.startsWith("(deny file-read* (regex "));
    const lastAllow = lines.reduce((last, line, i) => (line.startsWith("(allow file-read") ? i : last), -1);
    assert.ok(at > lastAllow, lines.join("\n"));
  });

  it("leaves the render's profile as it was", () => {
    const render = renderProfile(given);
    for (const need of CHROME_NEEDS) assert.ok(render.includes(need), need);
    assert.notEqual(render, cutoutProfile(given));
  });

  it("throws for a cutout's home that isn't a whole path", () => {
    assert.throws(() => cutoutProfile({ ...given, cutout: "tools/cutout" }), /whole path/);
    assert.throws(() => cutoutProfile({ ...given, cutout: undefined }), /whole path/);
  });
});

// --- CoreML under the cutout's profile ---

/** This Mac's per-user temp folder as macOS gives it (`getconf DARWIN_USER_TEMP_DIR`), its real path. */
const USER_TEMP = "/private/var/folders/18/xxz1x8ln1bnfm71c5fblj1dh0000gn/T";
const coreml = { ...given, userTemp: USER_TEMP };
/** The regular expressions of the profile's lines that start `start`, as JavaScript ones. */
function regexesOf(text, start) {
  const found = [];
  for (const line of text.split("\n").filter((l) => l.startsWith(start))) {
    for (const [, body] of line.matchAll(/\(regex "((?:[^"\\]|\\.)*)"\)/g)) found.push(new RegExp(body.replace(/\\(["\\])/g, "$1")));
  }
  return found;
}
const matches = (regexes, path) => regexes.some((re) => re.test(path));
/** A path as the profile's regular expressions spell it, `.` and `/` and the rest escaped as a string of the profile's. */
const literalOf = (path) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\/g, "\\\\");

describe("CoreML under the cutout's profile (RK7: the cutout on the Neural Engine)", () => {
  // A scratch run under macOS's own sandbox-exec on the Mac Studio, 4 Dec, with a made-up 1080x1920 clip: onnxruntime 1.21.1 (HyperFrames
  // 0.8.139 asks for CoreML, with no options) writes each compiled part of the model to macOS's per-user temp folder by its own name,
  // `onnxruntime-<uuid>-<pid>-<n>.model.mlmodel` and `.mlmodelc`, whatever TMPDIR says (NSTemporaryDirectory ignores it); CoreML's
  // compiler makes its working folder in that folder's TemporaryItems, as `NSIRD_node_<random>`; and each compiled part is handed to the
  // Neural Engine's own service, `com.apple.appleneuralengine`, by a read extension issued for it. Without all four, CoreML falls back to
  // the CPU (13 s for each second of footage), or, without the service or the extension, runs at 0.3 frames a second.
  it("reads and writes, in macOS's per-user temp folder, only onnxruntime's own compiled models, and nothing else there", () => {
    const text = cutoutProfile(coreml);
    const rw = regexesOf(text, "(allow file-read* file-write* ");
    for (const path of [
      `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-40642-000010FE7023EC77.model.mlmodel`,
      `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-40642-000010FE7023EC77.model.mlmodelc`,
      `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-40642-000010FE7023EC77.model.mlmodelc/model.espresso.net`,
      `${USER_TEMP}/TemporaryItems/NSIRD_node_hum1d1`,
      `${USER_TEMP}/TemporaryItems/NSIRD_node_hum1d1/model.mlmodelc/coremldata.bin`
    ]) assert.ok(matches(rw, path), path);
    // onnxruntime's name exactly, and CoreML's compiler's (`NSIRD_node_` and six letters or digits, as the kernel's log of a scratch run
    // named it), never a name that merely starts so (review of #94, 1): no stash there outlives a run, for a later cutout to read.
    const ORT = `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-40642-000010FE7023EC77`;
    for (const path of [
      `${USER_TEMP}/onnxruntime-stash`, `${USER_TEMP}/onnxruntime-stash/secret.txt`, `${USER_TEMP}/onnxruntime-1.model.mlmodel`,
      `${USER_TEMP}/onnxruntime-1-2-3.model.mlmodelc`, `${ORT}.model.mlmodel/inside`, `${ORT}.model.mlmodelx`, `${ORT}.model.mlmodel.txt`,
      `${ORT}`, `${ORT}.mlmodelc`, `${ORT.toLowerCase().replace("/private/var/folders/18/xxz1x8ln1bnfm71c5fblj1dh0000gn/t/", `${USER_TEMP}/`)}.model.mlmodel`,
      `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-4o642-000010FE7023EC77.model.mlmodel`,
      `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-40642-000010FE7023EC7.model.mlmodel`,
      `${USER_TEMP}/TemporaryItems/NSIRD_node_stash`, `${USER_TEMP}/TemporaryItems/NSIRD_node_hum1d12`, `${USER_TEMP}/TemporaryItems/NSIRD_node_hum1d`,
      `${USER_TEMP}/TemporaryItems/NSIRD_node_hu-1d1`, `${USER_TEMP}/TemporaryItems/NSIRD_node_`, `${USER_TEMP}/TemporaryItems/NSIRD_nodes_hum1d1`
    ]) assert.ok(!matches(rw, path), path);
    for (const path of [
      USER_TEMP, `${USER_TEMP}/other.txt`, `${USER_TEMP}/com.apple.siriactionsd/Sbert.mlmodelc`, `${USER_TEMP}/x/onnxruntime-1.model.mlmodel`,
      `${USER_TEMP}/TemporaryItems`, `${USER_TEMP}/TemporaryItems/NSIRD_Finder_x`, `${USER_TEMP}/TemporaryItems/(A Document Being Saved By Pages)`,
      "/private/var/folders/18/other/T/onnxruntime-1.model.mlmodel", "/private/tmp/onnxruntime-1.model.mlmodel", `${USER_TEMP}.sb-b41c3faf-bg14OZ`
    ]) assert.ok(!matches(rw, path), path);
    // The folder itself only looked at, never read or written: CoreML's compiler looks for TemporaryItems before making its folder there.
    assert.ok(placesOf(text, "(allow file-read-metadata ").literal.includes(`${USER_TEMP}/TemporaryItems`));
    assert.ok(!placesOf(text, "(allow file-read* ").literal.includes(`${USER_TEMP}/TemporaryItems`));
    assert.ok(!under([...placesOf(text, "(allow file-read* ").subpath, ...placesOf(text, "(allow file-write* ").subpath], USER_TEMP));
  });

  it("hands the Neural Engine read access to onnxruntime's compiled models alone, and asks its service, and no other", () => {
    const text = cutoutProfile(coreml);
    const issue = text.split("\n").filter((line) => /file-issue-extension/.test(line));
    assert.equal(issue.length, 1, issue.join("\n"));
    assert.match(issue[0], /^\(allow file-issue-extension \(require-all \(extension-class "com\.apple\.app-sandbox\.read"\) \(require-any \(regex ".*"\)\)\)\)$/);
    const handed = regexesOf(text, "(allow file-issue-extension ");
    assert.ok(matches(handed, `${USER_TEMP}/onnxruntime-58285FA9-F9DF-4A0C-9468-9021817990E6-40642-000010FE7023EC77.model.mlmodelc`));
    assert.ok(!matches(handed, `${USER_TEMP}/onnxruntime-stash`) && !matches(handed, `${USER_TEMP}/onnxruntime-1-2-3.model.mlmodelc`));
    assert.ok(!matches(handed, `${USER_TEMP}/TemporaryItems/NSIRD_node_hum1d1`) && !matches(handed, `${FIXED}/BRIMM Video Work/Pricing/x.mp4`) && !matches(handed, project));
    assert.ok(text.split("\n").includes('(allow mach-lookup (global-name "com.apple.appleneuralengine"))'));
    assert.ok(!MACH_SERVICES.includes("com.apple.appleneuralengine"), "the render's list is left as it was");
    assert.ok(!renderProfile(given).includes("appleneuralengine") && !renderProfile(given).includes("file-issue-extension"));
  });

  it("puts every gated deny after them, so none of them opens a gated place, and reads no .env there", () => {
    const lines = cutoutProfile(coreml).trim().split("\n");
    const firstWriteDeny = lines.findIndex((line) => line.startsWith("(deny file-write* "));
    const env = lines.findIndex((line) => line.startsWith("(deny file-read* (regex "));
    // Every line of CoreML's, the issue-extension and NSIRD lines among them, before the .env deny and every deny of a write (review of
    // #94, 4).
    const ours = lines.map((line, i) => [line, i]).filter(([line]) => line.includes(literalOf(USER_TEMP)) || line.includes(USER_TEMP));
    assert.equal(ours.length, 4, ours.map(([line]) => line).join("\n"));
    assert.ok(ours.some(([line]) => line.includes("file-issue-extension")) && ours.some(([line]) => line.includes("NSIRD_node_")));
    for (const [line, i] of ours) assert.ok(i > 0 && i < firstWriteDeny && i < env, line);
    const lastAllowRead = lines.reduce((last, line, i) => (line.startsWith("(allow file-read") ? i : last), -1);
    assert.ok(lastAllowRead < env, lines.join("\n"));
    assert.equal(lines.at(-1), "(deny network*)");
  });

  it("gives this Mac's temp folder nothing beyond what CoreML needs: no other rule, place or service (review of #94, 4)", () => {
    const text = cutoutProfile(coreml);
    const before = cutoutProfile(given).trim().split("\n");
    const added = text.trim().split("\n").filter((line) => !before.includes(line));
    const hex = (n) => "[0-9A-F]".repeat(n);
    const ort = `onnxruntime-${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}-[0-9]+-${hex(16)}\\.model\\.(mlmodel|mlmodelc(/.*)?)`;
    const regexes = (tail) => [USER_TEMP, `/System/Volumes/Data${USER_TEMP}`].map((dir) => `(regex "^${literalOf(dir)}/${tail.replace(/\\/g, "\\\\")}$")`).join(" ");
    const models = regexes(ort);
    assert.deepEqual(added, [
      '(allow mach-lookup (global-name "com.apple.appleneuralengine"))',
      `(allow file-read* file-write* ${models})`,
      `(allow file-read-metadata (literal "${USER_TEMP}/TemporaryItems") (literal "/System/Volumes/Data${USER_TEMP}/TemporaryItems"))`,
      `(allow file-read* file-write* ${regexes(`TemporaryItems/NSIRD_node_${"[A-Za-z0-9]".repeat(6)}(/.*)?`)})`,
      `(allow file-issue-extension (require-all (extension-class "com.apple.app-sandbox.read") (require-any ${models})))`
    ]);
    // Nothing of the profile before taken away, and no service named by a prefix.
    const now = text.trim().split("\n");
    for (const line of before) assert.ok(now.includes(line), line);
    assert.doesNotMatch(text, /global-name-prefix|subpath "\/private\/var\/folders|subpath "\/System\/Volumes\/Data\/private\/var\/folders/);
  });

  it("is today's profile, CPU and all, when this Mac's temp folder isn't known", () => {
    assert.equal(cutoutProfile({ ...given, userTemp: null }), cutoutProfile(given));
    assert.doesNotMatch(cutoutProfile(given), /var.folders|NSIRD|TemporaryItems|appleneuralengine|file-issue-extension/);
  });

  it("takes only a per-user temp folder as macOS makes one", () => {
    for (const bad of ["/", "/private/tmp", "T", "/private/var/folders/18/abc", "/private/var/folders/18/abc/T/..", "/Users/sallie/T", "/private/var/folders/1\"8/abc/T"]) {
      assert.throws(() => cutoutProfile({ ...given, userTemp: bad }), /per-user temp folder/, bad);
    }
  });
});

describe("this Mac's per-user temp folder (userTempOf)", () => {
  it("is what getconf says, by its real path, without the last slash", () => {
    const asked = [];
    const run = (program, args) => (asked.push([program, ...args]), "/var/folders/18/xxz1x8ln1bnfm71c5fblj1dh0000gn/T/\n");
    assert.equal(userTempOf({ run, real: (p) => p.replace(/^\/var\//, "/private/var/") }), USER_TEMP);
    assert.deepEqual(asked, [["/usr/bin/getconf", "DARWIN_USER_TEMP_DIR"]]);
  });

  it("is null when getconf fails or says something else, so the cutout runs on the CPU as before", () => {
    assert.equal(userTempOf({ run: () => { throw new Error("no getconf"); } }), null);
    assert.equal(userTempOf({ run: () => "/tmp/\n", real: (p) => p }), null);
    assert.equal(userTempOf({ run: () => "/var/folders/18/x/T/\n", real: () => { throw new Error("gone"); } }), null);
  });
});

describe("what the worker is told of the cutout", () => {
  const text = readFileSync(new URL("../reel-kit/WORKER.md", import.meta.url), "utf8").replace(/\s+/g, " ");

  it("no longer says the cutout is refused, and runs cutout.py once, in the foreground, with the ten minutes every command has", () => {
    assert.doesNotMatch(text, /can't make the cutout yet|For now Studio refuses the background removal/);
    assert.match(text, /Every command has ten minutes/);
    assert.match(text, /Run the cutout \(`cutout\.py`\) once, in the foreground, when anything goes behind the head/);
  });

  it("says what a refusal of the cutout means, how long it takes here, and what to do when it is moved to the background (RK7-1)", () => {
    assert.match(text, /cutout isn't set up on this Mac/);
    // RK7, the cutout on the Neural Engine (4 Dec): about 5 seconds a second under the profile, against 13 on the CPU.
    assert.match(text, /Here it runs on the Neural Engine, about 5 seconds for each second of the cut, or on the CPU, up to 13, when CoreML can't start/);
    assert.match(text, /If it is moved to the background, go on to beats, and before build look for `PROJECT\/public\/subject\.webm`, which `cutout\.py` writes last/);
  });

  it("goes on with nothing behind the head when the cutout can't be made, and says so on the storyboard in one line (cutout-serve-1)", async () => {
    // Jason's call (2 Dec): "Go on without it". A cutout that was refused (a Mac where it isn't set up), failed, or wasn't there by the
    // end of build was a refused step: the edit stopped at cut, her line said "carry on", and each carry on met it again. Nobody was
    // told why.
    const { CUTOUT_LEFT_OUT } = await import("../reel-kit-worker-tools.js");
    const cut = text.slice(text.indexOf("### cut (Reel Kit's step 2)"), text.indexOf("### beats (Reel Kit's step 3)"));
    assert.ok(cut.startsWith("### cut"), cut);
    assert.doesNotMatch(cut, /refused step/);
    assert.match(cut, /A cutout that is refused, that fails, or whose `subject\.webm` is still not there when the rest of build is done stops nothing: never run it again in this job, take out of `edit\.py` everything that needs the matte \(`public\/subject\.webm`\): everything behind the head, /);
    // Her one line: at the top of the storyboard ("What I need from you") and in `reelkit status`, word for word, which one by what
    // work/cutout.log ends with; and gone again once a version has the cutout.
    assert.deepEqual(Object.keys(CUTOUT_LEFT_OUT).sort(), ["missing", "unfinished"]);
    const rule = `Put one line in \`NEEDS\`, on \`p01\`, word for word: "${CUTOUT_LEFT_OUT.missing}" when \`PROJECT/work/cutout.log\` ends with Studio's line that the cutout isn't set up on this Mac, else "${CUTOUT_LEFT_OUT.unfinished}". Take it out of a later version made with the cutout.`;
    assert.ok(cut.includes(rule), cut);
    for (const line of Object.values(CUTOUT_LEFT_OUT)) {
      // True of every mode: hi-fi's type and lo-fi's artifacts behind the head, and showcase's room and the effects that need the matte.
      assert.match(line, /^Nothing in this edit goes behind you or needs you cut out of the picture: cutting you out /);
      assert.match(line, / Ask Jason; there's nothing to send\.$/);
      assert.ok(!line.includes("\n") && line.length < 200, line);
      assert.doesNotMatch(line, /carry on/i);
    }
    assert.match(CUTOUT_LEFT_OUT.missing, /isn't set up on this Mac/);
    assert.match(CUTOUT_LEFT_OUT.unfinished, /didn't finish/);
    // The rule for a Reel Kit script stopped by a HyperFrames failure, which cutout.py is, says the cutout is the one that stops nothing.
    assert.match(text, /report the failure in your status file and stop, as for a refused step\. The cutout alone stops nothing: the cut step says how to go on without it\./);
  });

  it("in a showcase edit also leaves out the room and every effect that needs the matte, and picks none of them until it is there (cutout-serve-1)", () => {
    // The coordinating session's call under Jason's "Go on without it": without subject.webm, plate.py stops ("needs the speaker's
    // matte first"), and the effects that read the matte fail, so a showcase edit could still stop, at build, at every carry on.
    const step = (from, to) => text.slice(text.indexOf(from), text.indexOf(to));
    const cut = step("### cut (Reel Kit's step 2)", "### beats (Reel Kit's step 3)");
    const beats = step("### beats (Reel Kit's step 3)", "### build (Reel Kit's step 4, then its build)");
    const build = step("### build (Reel Kit's step 4, then its build)", "### sound (Reel Kit's step 5)");
    assert.ok(cut.includes("take out of `edit.py` everything that needs the matte (`public/subject.webm`): everything behind the head, the room (`plate.py`, `plate_finish.py`), and every effect whose supply column in `KIT/fx/LIBRARY.md` or whose README asks for the matte or `subject.webm`, any of whose files names `subject.webm`, or whose own script uses `fxlib.alpha`, `fxlib.rgba` or `fxlib.scene`; and build the edit without them."), cut);
    assert.ok(beats.includes("While `PROJECT/public/subject.webm` is not there (the cutout is still running, or can't be made), pick nothing that needs the matte: not the room, and no effect the cut step says needs it."), beats);
    assert.ok(build.includes("Layered effects (the room, tracks, depth) as Reel Kit's step 4: the room and every effect the cut step says needs the matte only once `PROJECT/public/subject.webm` is there, and never without it;"), build);
  });

  it("in a showcase edit runs tracks and depth whether or not the matte is there (cutout-serve-1, R3-6)", () => {
    // The kit's pipeline/track.py reads public/clean.mp4 and timeline.json, and pipeline/depth.py a frame or the clip: neither reads
    // subject.webm. blade-slice and predict-keys need track.py and no matte, so the build line must not hold them back with the room.
    const layered = text.slice(text.indexOf("- Layered effects"), text.indexOf("- Then `build.py"));
    assert.ok(layered.includes("tracks (the pipeline's `track.py`, not `live-markup`'s own) and depth (`depth.py`) need no matte and run either way."), layered);
    assert.doesNotMatch(layered, /none of them without it/);
  });

  it("leaves out, with no matte, every effect any of whose files names subject.webm, picture-dive among them (F-1)", () => {
    // picture-dive's fx.html plays subject.webm four times (its c0 to c3), and neither its LIBRARY.md row nor a README asks for the
    // matte, and it has no script of its own, so the cut step's other three tests miss it: a showcase edit with no cutout could pick
    // it, and its render would want a file that isn't there. live-markup's own track.py reads subject.webm unless given --head.
    const cut = text.slice(text.indexOf("### cut (Reel Kit's step 2)"), text.indexOf("### beats (Reel Kit's step 3)"));
    assert.match(cut, /every effect whose supply column in `KIT\/fx\/LIBRARY\.md` or whose README asks for the matte or `subject\.webm`, any of whose files names `subject\.webm`, or whose own script uses/);
    // The build line's tracks are the pipeline's track.py, which reads no matte; live-markup's own is one the cut step bars.
    const layered = text.slice(text.indexOf("- Layered effects"), text.indexOf("- Then `build.py"));
    assert.match(layered, /tracks \(the pipeline's `track\.py`, not `live-markup`'s own\)/);
  });

  it("says it prints only \"loading the model\" until it ends, and that its failure and Studio's line are in work/cutout.log (cutout-serve-3, RK7-9)", () => {
    // Studio's npx hands HyperFrames' output over only once a call has ended, so cutout.py, which reads its progress from its log as it
    // is written, prints its first line every 30 seconds to the end; and on any failure it ends 1 with its own words, never 126 or
    // Studio's line, which only the log holds.
    assert.match(text, /It prints "cutout: loading the model" every 30 seconds until it ends, whatever frame it is on: that is no fault, and says nothing of how far it has got\./);
    assert.match(text, /When it fails it says only "remove-background failed \(see …\/work\/cutout\.log\)" and ends 1, never 126: Studio's line \(a refusal, or the cutout not set up on this Mac\) and what HyperFrames said are in `PROJECT\/work\/cutout\.log`, written once it has ended \(it is empty while it runs\)\. Read it, and give its last line in the line you end with\./);
    // Where WORKER.md first speaks of Studio's line for the cutout, it says where that line is.
    assert.match(text, /when the cutout isn't set up on this Mac yet, Studio refuses it in a line that says so, which `cutout\.py` keeps in `PROJECT\/work\/cutout\.log` \(see the cut step\)\./);
  });
});

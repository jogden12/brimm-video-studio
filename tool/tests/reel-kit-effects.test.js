// Effects' own scripts in the Reel Kit worker (Jason, 2 December 2026: "Allow the offline ones, after merge"). Reel Kit's layered
// effects pre-render their clip with a script in the effect's own folder (`PY <project>/fx/<id>/gen.py <project> [<id>]`, FX_BRIEF),
// and so do about two dozen older ones (mkmask.py, make_grain.py, energy.py, ...). The worker may run those of the kit's 1.2.0 effects
// whose scripts work offline, in the effect's own folder under PROJECT/fx/, named after the library effect it was copied from. The
// ones that start a browser themselves or need the web stay out. layer-explode runs too (Jason, 2 December: "Serve its renders"):
// its clip is filmed in passes, each a HyperFrames render of a png sequence that Studio's table serves in that one folder and shape.
// The audit of every script is in the build ledger (docs/superpowers/notes, "Effects' own scripts").
// Nothing is run: the guard reads only the made-up folders below. Each home has a space in its name, as BRIMM Video Work has.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PIN, binDir, kitDir, reelKitHome, venvPython } from "../reel-kit.js";
import { workFolder } from "../settings.js";
import { EFFECTS_OUT, EFFECT_REFUSALS, EFFECT_SCRIPTS, EFFECT_WITHOUT, REFUSED, STYLE_WORK, WORKER_TOOLS, hfDecision, workerDecision } from "../reel-kit-worker-tools.js";

const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

/** Every effect folder of Reel Kit 1.2.0 with a script the kit says to run, as the audit of 2 December read them, and each one's scripts. */
const OFFLINE = {
  banknote: ["gen.py"], "blade-slice": ["gen.py"], "blow-away": ["gen.py"], "clone-row": ["gen.py"], "code-body": ["gen.py"], "comment-drop": ["gen.py"],
  "contact-sheet-hook": ["gen.py"], "day-dial": ["gen.py"], "dolly-zoom": ["gen.py"], "double-exposure": ["gen.py"], "eyedropper-grade": ["gen.py", "make_grain.py"],
  "file-drop": ["facts.py"], "film-look": ["make_grain.py"], "finger-draw": ["gen.py"], "follow-chip": ["gen.py"], "gravity-drop": ["gen.py"],
  "grease-pencil-sheet": ["gen.py"], "head-stack": ["gen.py", "search.py"], "impact-frame": ["gen.py"], "incoming-call": ["gen.py"], intertitle: ["mkgrain.py"],
  "kinetic-hook-front": ["mkmask.py"], "layer-explode": ["layers.py", "gen.py", "calib.py", "prerender.py"], "letter-dive": ["gen.py"], "live-cursor": ["gen.py"], "live-markup": ["track.py"], "magazine-cover": ["mask.py"],
  "mood-curtain": ["make_grain.py"], "nle-timeline": ["gen.py"], "orbit-ring": ["gen.py"], "paper-tear": ["gen.py"], "post-wall": ["gen.py"],
  "predict-keys": ["gen.py"], "projected-film": ["gen.py", "make_grain.py"], "prompt-bar": ["gen.py"], "rack-focus": ["gen.py"], "receipt-printer": ["gen.py"],
  "reel-cascade": ["mkclips.py"], "room-doors": ["gen.py"], "shape-transitions": ["handles.py"], "shockwave": ["gen.py"], "sketch-words": ["gen.py"],
  "storyboard-deck": ["gen.py"], "video-backdrop": ["mkclips.py"], "video-card": ["energy.py"], "voice-note": ["gen.py"], "word-stamp": ["mkmask.py"]
};
/** The four that stay out, each with why, and the script of each the kit runs. */
const OUT = { "press-front": ["browser", "gen.py"], "page-scroll": ["browser", "capture.py"], "icon-strike": ["web", "icons.py"], "search-suggest": ["web", "gen.py"] };

/** A Mac with Reel Kit in place and one edit's project, with a copy of each effect the tests run, its scripts made up. */
function world() {
  const home = mkdtempSync(join(tmpdir(), "rk effects-"));
  homes.push(home);
  const kit = kitDir(home);
  mkdirSync(join(kit, "pipeline"), { recursive: true });
  mkdirSync(join(kit, "fx", "blade-slice"), { recursive: true });
  writeFileSync(join(kit, "fx", "blade-slice", "gen.py"), "# the kit's own\n");
  const rkHome = reelKitHome(home);
  mkdirSync(dirname(venvPython(home)), { recursive: true });
  writeFileSync(venvPython(home), "#!/bin/sh\n");
  const bin = binDir(home);
  mkdirSync(bin, { recursive: true });
  const project = join(workFolder(home), "Pricing", "Pricing, Reel 2 Reel Kit v1");
  for (const folder of ["public", "source", "from-you", "work/fx/live-cursor", "work/layer-explode/passes/p0"]) mkdirSync(join(project, folder), { recursive: true });
  writeFileSync(join(project, "edit.py"), "TITLE = \"Pricing, plainly\"\n");
  writeFileSync(join(project, "source", "clip.mp4"), "THE 4K COPY");
  writeFileSync(join(project, "from-you", "walkthrough.mov"), "HER SCREEN");
  const effects = ["blade-slice", "orbit-ring", "orbit-ring-2", "word-stamp", "eyedropper-grade", "video-card", "file-drop", "room-doors", "voice-note",
    "double-exposure", "head-stack", "kinetic-hook-front-2", "banknote", "press-front", "press-front-2", "page-scroll", "icon-strike", "search-suggest",
    "layer-explode", "layer-explode-2", "p03", "Blade-Slice", "blade-slicer", "video-card-2"];
  for (const id of effects) {
    mkdirSync(join(project, "fx", id), { recursive: true });
    for (const script of ["gen.py", "mkmask.py", "make_grain.py", "energy.py", "facts.py", "search.py", "inkscreen.py", "capture.py", "icons.py", "prerender.py",
      "calib.py", "layers.py", "other.py"]) {
      writeFileSync(join(project, "fx", id, script), "# copied from the kit\n");
    }
  }
  writeFileSync(join(project, "fx", "gen.py"), "# not in an effect's folder\n");
  mkdirSync(join(project, "fx", "blade-slice", "sub"), { recursive: true });
  writeFileSync(join(project, "fx", "blade-slice", "sub", "gen.py"), "# deeper\n");
  mkdirSync(join(project, "work"), { recursive: true });
  writeFileSync(join(project, "work", "gen.py"), "# not under fx/\n");
  const outside = join(home, "Outside");
  mkdirSync(outside, { recursive: true });
  return { home, kit, rkHome, bin, project, outside, py: venvPython(home), ctx: { project, kit, rkHome, bin } };
}

const q = (p) => `"${p}"`;
const bash = (w, command, cwd = w.project) => workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "a step" }, cwd, session_id: "s" }, w.ctx);
const answer = (w, command, cwd) => bash(w, command, cwd).decision;
/** The worker's command for an effect's script: Reel Kit's Python, the script by its whole path, then the words. */
const run = (w, id, script, ...words) => [q(w.py), q(join(w.project, "fx", id, script)), ...words].join(" ");

/** Whether the worker's allow list (the settings file's) lets `command` through, as Claude Code reads a Bash rule: the command spelled as
    the rule, ` *` at its end any words after or none, a `*` inside it any run of characters (the matcher of reel-kit-worker.test.js). */
function listed(w, command) {
  const { allowed } = WORKER_TOOLS(w.ctx);
  return allowed.some((rule) => {
    const m = /^Bash\((.*)\)$/s.exec(rule);
    if (!m) return false;
    const loose = m[1].endsWith(" *");
    const body = (loose ? m[1].slice(0, -2) : m[1]).split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${body}${loose ? "(?: .*)?" : ""}$`).test(command);
  });
}

describe("which effects' own scripts the worker runs", () => {
  it("names the kit's offline effects with the scripts each runs, and the four that stay out, each with why", () => {
    assert.deepEqual(Object.keys(EFFECT_SCRIPTS).sort(), Object.keys(OFFLINE).sort());
    for (const [id, scripts] of Object.entries(OFFLINE)) assert.deepEqual([...EFFECT_SCRIPTS[id]].sort(), [...scripts].sort(), id);
    assert.deepEqual(Object.fromEntries(Object.entries(EFFECTS_OUT)), Object.fromEntries(Object.entries(OUT).map(([id, [why]]) => [id, why])));
    // None is both, no name is another's start before a dash (so a folder fits one effect at most), and every reason has its own line.
    for (const id of Object.keys(EFFECTS_OUT)) assert.ok(!Object.hasOwn(EFFECT_SCRIPTS, id), id);
    const names = [...Object.keys(EFFECT_SCRIPTS), ...Object.keys(EFFECTS_OUT)];
    for (const a of names) for (const b of names) assert.ok(a === b || !b.startsWith(`${a}-`), `${a} starts ${b}`);
    assert.deepEqual(Object.keys(EFFECT_REFUSALS).sort(), ["browser", "capture", "id", "name", "web"]);
    for (const why of ["browser", "web", "name", "id", "capture"]) assert.match(EFFECT_REFUSALS[why], /^Studio's Reel Kit worker /, why);
    // Two that stay out run without their script, and their lines say so (E5).
    assert.deepEqual(Object.keys(EFFECT_WITHOUT).sort(), ["icon-strike", "page-scroll"]);
    for (const id of Object.keys(EFFECT_WITHOUT)) assert.ok(Object.hasOwn(EFFECTS_OUT, id), id);
    assert.ok(Object.isFrozen(EFFECT_SCRIPTS) && Object.isFrozen(EFFECTS_OUT) && Object.isFrozen(EFFECT_REFUSALS));
  });

  it("runs an offline effect's own script in its folder under fx/, named after the library effect, with the words the kit gives it", () => {
    const w = world();
    const { project } = w;
    const passes = [
      run(w, "blade-slice", "gen.py", q(project)),
      run(w, "blade-slice", "gen.py", q(project), "blade-slice", "--check"),
      // Used twice, or the second folder orbit-ring's gen.py writes: the library's name, then a dash and more.
      run(w, "orbit-ring-2", "gen.py", q(project), "orbit-ring-2"),
      run(w, "kinetic-hook-front-2", "mkmask.py", q(project), "kinetic-hook-front-2", "--field", "0.5"),
      run(w, "word-stamp", "mkmask.py", q(project)),
      run(w, "eyedropper-grade", "make_grain.py", "512", "1729"),
      run(w, "voice-note", "gen.py", q(project), "voice-note", "--theme", "light"),
      run(w, "room-doors", "gen.py", q(project), "--stills", "3.2", "3.6", "--fresh"),
      run(w, "head-stack", "search.py", q(project), "--n", "60", "--workers", "4"),
      // The ones that take a file first: hers, or the take, inside the project.
      run(w, "video-card", "energy.py", q(join(project, "from-you", "walkthrough.mov")), "--top", "4", "--region", "0,0,0.75,1", "--cut", q(join(project, "fx", "video-card")), "--tags", "23.9", "25.6"),
      run(w, "file-drop", "facts.py", q(join(project, "source", "clip.mp4")), "--at", "12.5"),
      run(w, "double-exposure", "gen.py", "--survey", q(join(project, "from-you", "walkthrough.mov"))),
      // layer-explode, in its README's order.
      run(w, "layer-explode", "layers.py", q(project)),
      run(w, "layer-explode", "gen.py", q(project), "layer-explode"),
      run(w, "layer-explode", "calib.py", q(project), "--workers", "3"),
      run(w, "layer-explode", "prerender.py", q(project), "layer-explode", "--passes", "24", "--conc", "3")
    ];
    for (const command of passes) {
      assert.equal(answer(w, command), "pass", command);
      assert.ok(listed(w, command), `the allow list: ${command}`);
    }
  });

  it("gives layer-explode's scripts only their folder's own name as id, or none, and refuses another in a line of its own (E2)", () => {
    // Its scripts keep their passes in work/fx/<id>/passes/, and Studio serves a pass only in a folder named after layer-explode: an id
    // that is not the folder's name failed three passes later, with no reason shown (prerender.py sends the refusal to DEVNULL).
    const w = world();
    const { project } = w;
    for (const command of [
      run(w, "layer-explode", "prerender.py", q(project), "le1", "--passes", "24"),
      run(w, "layer-explode", "prerender.py", q(project), "--passes", "24", "le1"),
      run(w, "layer-explode", "calib.py", q(project), "layer-explode-2"),
      run(w, "layer-explode", "layers.py", q(project), "rack-focus"),
      run(w, "layer-explode", "gen.py", q(project), q("layer-explode-2")),
      run(w, "layer-explode-2", "gen.py", q(project), "layer-explode")
    ]) {
      const said = bash(w, command);
      assert.deepEqual([said.decision, said.reason], ["deny", EFFECT_REFUSALS.id], command);
    }
    assert.match(EFFECT_REFUSALS.id, /the same <id> both times/);
    for (const command of [
      run(w, "layer-explode", "prerender.py", q(project), q("layer-explode"), "--passes", "8"),
      run(w, "layer-explode", "prerender.py", q(project), "--passes=8", "--keep", "--nolut"),
      run(w, "layer-explode", "calib.py", "--workers", "3", q(project)),
      run(w, "layer-explode", "calib.py", q(project), "layer-explode", "--workers", "3"),
      run(w, "layer-explode-2", "gen.py", q(project), "layer-explode-2"),
      run(w, "layer-explode-2", "layers.py", q(project))
    ]) assert.equal(answer(w, command), "pass", command);
  });

  it("refuses the four that stay out, each in its own line, whatever folder they were copied into", () => {
    const w = world();
    const { project } = w;
    const out = [
      [run(w, "press-front", "gen.py", q(project)), EFFECT_REFUSALS.browser],
      [run(w, "press-front-2", "gen.py", q(project)), EFFECT_REFUSALS.browser],
      [run(w, "page-scroll", "capture.py", q(join(project, "storyboard", "index.html"))), EFFECT_WITHOUT["page-scroll"]],
      [run(w, "icon-strike", "icons.py", q(join(project, "fx", "icon-strike")), "Notion"), EFFECT_WITHOUT["icon-strike"]],
      [run(w, "search-suggest", "gen.py", q(project)), EFFECT_REFUSALS.web],
      // room-doors runs, but never its capture of a page: argparse takes any start of --capture for it.
      [run(w, "room-doors", "gen.py", q(project), "--capture"), EFFECT_REFUSALS.capture],
      [run(w, "room-doors", "gen.py", q(project), "--capture=page"), EFFECT_REFUSALS.capture],
      [run(w, "room-doors", "gen.py", q(project), "--cap"), EFFECT_REFUSALS.capture],
      [run(w, "room-doors", "gen.py", q(project), "--c"), EFFECT_REFUSALS.capture],
      [run(w, "room-doors", "gen.py", "--captu", q(project)), EFFECT_REFUSALS.capture],
      // No script of the kit's takes a bare - or --, or an empty word: each is refused with --capture (E7).
      [run(w, "room-doors", "gen.py", q(project), "-"), EFFECT_REFUSALS.capture],
      [run(w, "room-doors", "gen.py", q(project), "--"), EFFECT_REFUSALS.capture],
      [run(w, "room-doors", "gen.py", q(project), '""'), EFFECT_REFUSALS.capture],
      [run(w, "blade-slice", "gen.py", "--", q(project)), EFFECT_REFUSALS.capture]
    ];
    for (const [command, line] of out) {
      const said = bash(w, command);
      assert.equal(said.decision, "deny", command);
      assert.equal(said.reason, line, command);
    }
  });

  it("tells a refused --capture that the script runs without it, and page-scroll's and icon-strike's scripts that the effect runs without them (E5)", () => {
    // The browser line said "Pick another effect", though room-doors runs without --capture, and page-scroll and icon-strike without
    // their scripts, as WORKER.md says; it was also the line for --c after any effect's script.
    const w = world();
    const { project } = w;
    assert.equal(bash(w, run(w, "blade-slice", "gen.py", q(project), "--c")).reason, EFFECT_REFUSALS.capture);
    assert.match(EFFECT_REFUSALS.capture, /room-doors' gen\.py runs without it: put page\.png in its folder, from an image she gave, or use its placeholder\./);
    assert.match(EFFECT_WITHOUT["page-scroll"], /The effect runs without it: its placeholder, or tiles cut with "BIN\/ffmpeg" from a tall image she gave\./);
    assert.match(EFFECT_WITHOUT["icon-strike"], /The effect runs without it, on its placeholder tiles or icons she gave\./);
    for (const line of [EFFECT_REFUSALS.capture, ...Object.values(EFFECT_WITHOUT)]) assert.doesNotMatch(line, /Pick another effect/);
    assert.match(EFFECT_REFUSALS.browser, /Pick another effect/);
  });

  it("refuses a script anywhere but directly in an effect's folder named after the library, and one not spelled as itself", () => {
    const w = world();
    const { project } = w;
    const fx = join(project, "fx");
    // Linked: a script that is the kit's own file (by a name of its own, and as gen.py), and a folder that is a link to another
    // effect's, or out of the project.
    symlinkSync(join(w.kit, "fx", "blade-slice", "gen.py"), join(fx, "blade-slice", "linked.py"));
    mkdirSync(join(fx, "letter-dive"));
    symlinkSync(join(w.kit, "fx", "blade-slice", "gen.py"), join(fx, "letter-dive", "gen.py"));
    symlinkSync(join(fx, "orbit-ring"), join(fx, "orbit-ring-3"));
    symlinkSync(join(w.outside), join(fx, "shockwave"));
    const named = [
      run(w, "p03", "gen.py", q(project)),
      run(w, "Blade-Slice", "gen.py", q(project)),
      run(w, "blade-slicer", "gen.py", q(project)),
      run(w, "blade-slice", "other.py", q(project)),
      run(w, "banknote", "inkscreen.py", q(project)),
      run(w, "video-card-2", "gen.py", q(project)),
      run(w, "blade-slice", "linked.py", q(project)),
      run(w, "letter-dive", "gen.py", q(project)),
      run(w, "orbit-ring-3", "gen.py", q(project)),
      run(w, "shockwave", "gen.py", q(project)),
      run(w, "clone-row", "gen.py", q(project)),
      `${q(w.py)} ${q(join(fx, "gen.py"))} ${q(project)}`,
      `${q(w.py)} ${q(join(fx, "blade-slice"))} ${q(project)}`,
      `${q(w.py)} ${q(join(fx, "blade-slice", "gen.py", "x"))} ${q(project)}`,
      `${q(w.py)} ${q(join(fx, "blade-slice", "sub", "gen.py"))} ${q(project)}`,
      `${q(w.py)} ${q(`${fx}//blade-slice/gen.py`)} ${q(project)}`,
      `${q(w.py)} ${q(`${fx}/./blade-slice/gen.py`)} ${q(project)}`,
      `${q(w.py)} ${q(`${fx}/blade-slice/../word-stamp/mkmask.py`)} ${q(project)}`
    ];
    for (const command of named) {
      const said = bash(w, command);
      assert.equal(said.decision, "deny", command);
      assert.equal(said.reason, EFFECT_REFUSALS.name, command);
    }
    // Everything else is the plain refusal: a file of the effect's outside the project, a web address, Python's own flags, a script
    // not under fx/, one not named by its whole path, another Python, and a command run outside the project.
    const plain = [
      [run(w, "blade-slice", "gen.py", q(project), "--out", q(join(w.outside, "x.mp4"))), w.project],
      [run(w, "video-card", "energy.py", q(join(w.outside, "theirs.mov"))), w.project],
      [run(w, "double-exposure", "gen.py", "--survey", "https://example.com/a.mp4"), w.project],
      [run(w, "file-drop", "facts.py", q(join(project, "..", "x.mp4"))), w.project],
      [`${q(w.py)} -I ${q(join(fx, "blade-slice", "gen.py"))} ${q(project)}`, w.project],
      [`${q(w.py)} ${q(join(project, "work", "gen.py"))} ${q(project)}`, w.project],
      [`${q(w.py)} fx/blade-slice/gen.py ${q(project)}`, w.project],
      [`/usr/bin/python3 ${q(join(fx, "blade-slice", "gen.py"))} ${q(project)}`, w.project],
      [run(w, "blade-slice", "gen.py", q(project)), w.outside]
    ];
    for (const [command, cwd] of plain) {
      const said = bash(w, command, cwd);
      assert.equal(said.decision, "deny", command);
      assert.equal(said.reason, REFUSED, command);
    }
  });

  it("runs no effect's script in a style job", () => {
    const w = world();
    const style = join(w.rkHome, STYLE_WORK, "change-1");
    mkdirSync(join(style, "style"), { recursive: true });
    mkdirSync(join(style, "fx", "blade-slice"), { recursive: true });
    writeFileSync(join(style, "fx", "blade-slice", "gen.py"), "# copied\n");
    const ctx = { ...w.ctx, project: style };
    const command = `${q(w.py)} ${q(join(style, "fx", "blade-slice", "gen.py"))} ${q(style)}`;
    const said = workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "a step" }, cwd: style, session_id: "s" }, ctx);
    assert.equal(said.decision, "deny");
  });

  it("gives an effect's script nothing else of HyperFrames the table did not already refuse", () => {
    const w = world();
    const { project } = w;
    const ask = (at, args) => hfDecision({ cwd: at, args }, w.ctx);
    // live-cursor's wider cut (it carries on without it), room-doors' and press-front's browser: each refused, in the line Studio
    // already gave it.
    assert.equal(ask(join(project, "work", "fx", "live-cursor"), ["remove-background", "wide.mp4", "-o", "wide.webm", "--quality", "best"]).why, "cutout");
    assert.equal(ask(join(project, "fx", "room-doors"), ["browser", "path"]).why, "browser");
    assert.equal(ask(join(project, "fx", "press-front"), ["browser", "path"]).why, "browser");
    // An effect's own folder is a folder of the worker's for check, lint and a snapshot, as before, and never for a render.
    assert.equal(ask(join(project, "fx", "blade-slice"), ["check"]).decision, "run");
    assert.equal(ask(join(project, "fx", "blade-slice"), ["render", "-q", "draft", "-o", join(project, "fx", "blade-slice", "x.mp4")]).decision, "refuse");
  });

  it("tells the worker in WORKER.md which effects' scripts run, how they are run, and which stay out and why", () => {
    const worker = readFileSync(join(CHECKOUT, "tool", "reel-kit", "WORKER.md"), "utf8");
    const flat = worker.replace(/\s+/g, " ");
    assert.match(flat, /`"PY" "PROJECT\/fx\/<id>\/<script>\.py" …`/);
    assert.match(flat, /Reel Kit's own scripts that use HyperFrames \([^)]*`prerender\.py`/);
    // Every effect by its library name, the scripts of each, and the five that stay out with why.
    const start = worker.indexOf("\n## Effects with a script of their own\n");
    const end = worker.indexOf("\n## Your status file\n");
    assert.ok(start > 0 && end > start, "the section is there, before the status file");
    const section = worker.slice(start, end).replace(/\s+/g, " ");
    for (const [id, scripts] of Object.entries(OFFLINE)) {
      const named = scripts.length === 1 && scripts[0] === "gen.py" ? `\`${id}\`` : `\`${id}\` (${scripts.map((script) => `\`${script}\``).join(", ")})`;
      assert.ok(section.includes(named), named);
    }
    for (const id of Object.keys(OUT)) assert.ok(section.includes(`\`${id}\``), id);
    assert.match(section, /`press-front`[^.]*browser/);
    assert.match(section, /`search-suggest`[^.]*web/);
    // layer-explode runs: its folder's name is the id its scripts are given, in the README's order, and its passes are Studio's to render.
    assert.match(section, /`layer-explode`[^.]*`layers\.py`, then `gen\.py`, `calib\.py` once, then `prerender\.py --passes 24`/);
    assert.match(section, /`layer-explode`[^#]*the id they are given is its folder's name/);
    assert.match(section, /--capture/);
    assert.match(section, /the library effect's name, or that name then `-` and more/);
    assert.match(section, /REEL_KIT_DEPTH_CPU/);
    // A helper agent is told the same, word for word in its limits.
    const from = worker.indexOf('"Work only inside PROJECT.');
    const to = worker.indexOf('never render the video."', from);
    const limits = worker.slice(from, to).replace(/\s+/g, " ");
    // A helper can't read WORKER.md: the worker's prompt for it names which of its effects' scripts run.
    assert.match(limits, /`"PY" "PROJECT\/fx\/<id>\/<script>\.py" …` for an effect's own script, only for the effects your prompt says run theirs, in the effect's folder named after the library effect/);
    assert.match(limits, /never a `NAME=value` before a command \(`REEL_KIT_DEPTH_CPU=1` among them\)/);
    // The worker gives each effect agent its part of the section, and picks no effect that stays out.
    assert.match(flat, /Give each effect agent the part of \*\*Effects with a script of their own\*\* above that its effects need/);
    assert.match(flat, /never pick an effect that \*\*Effects with a script of their own\*\* above keeps out/);
  });
});

/** The words Reel Kit's prerender.py hands HyperFrames for pass `k` of layer-explode, run in passes/p<k>/, its frames into passes/o<k>. */
const PASS = (output, workers = "5") => ["render", "--format", "png-sequence", "--quiet", "-w", workers, "-o", output];

describe("layer-explode's film passes are Studio's to render, and nothing wider", () => {
  /** A project with a layer-explode run's passes as prerender.py makes them (two folders of the effect: the kit's name, and a second use),
      a card, an effect's sandbox, and links a worker could leave. */
  function passes() {
    const w = world();
    const { project } = w;
    const at = (id, ...more) => join(project, "work", "fx", id, "passes", ...more);
    for (const id of ["layer-explode", "layer-explode-2", "rack-focus", "layer-exploded"]) for (const p of ["p0", "p1", "p23"]) mkdirSync(at(id, p), { recursive: true });
    for (const folder of ["cards/c1", "work/sandbox/s1/clip", "work/sandbox/s1/clips", "work/fx/layer-explode/p0", "work/fx/layer-explode/passes/p00",
      "work/fx/layer-explode/passes/p100", "work/fx/layer-explode/passes/p0/deeper", "work/layer-explode/passes/p0", "work/fx/layer-explode/other/p0",
      "work/sandbox/layer-explode/passes/p0", "public/fx/layer-explode/passes/p0"]) mkdirSync(join(project, folder), { recursive: true });
    const ask = (cwd, args) => hfDecision({ cwd, args }, w.ctx);
    return { ...w, at, ask };
  }

  it("renders a pass's png sequence into its own new sibling folder, as prerender.py asks, and calib's two clips as before", () => {
    const { project, at, ask } = passes();
    for (const [id, k] of [["layer-explode", "0"], ["layer-explode", "23"], ["layer-explode-2", "1"]]) {
      const said = ask(at(id, `p${k}`), PASS(at(id, `o${k}`)));
      assert.equal(said.decision, "run", `${id} ${k}: ${said.why}`);
    }
    assert.equal(ask(at("layer-explode", "p0"), ["render", "--format", "png-sequence", "-o", at("layer-explode", "o0")]).decision, "run", "--quiet and -w may be left out");
    assert.equal(ask(at("layer-explode", "p0"), ["render", "--format", "png-sequence", "--workers", "24", "--output", at("layer-explode", "o0")]).decision, "run");
    // calib.py's two renders are fxclip.py's clip shape, already served.
    const clip = join(project, "work", "sandbox", "s1", "clip");
    assert.equal(ask(clip, ["render", "-q", "looks", "--quiet", "-w", "3", "-o", join(project, "work", "sandbox", "s1", "clips", "1.00-3.00.silent.mp4")]).decision, "run");
  });

  it("refuses any other output: another pass's, a folder or file already there, a link, one outside, one not a whole path", () => {
    const { project, outside, at, ask } = passes();
    const p0 = at("layer-explode", "p0");
    mkdirSync(at("layer-explode", "o1"), { recursive: true });
    writeFileSync(at("layer-explode", "o23"), "a file");
    symlinkSync(outside, at("layer-explode-2", "o0"));
    symlinkSync(join(outside, "nothing-yet"), at("layer-explode-2", "o1"));
    const refusals = [
      [p0, at("layer-explode", "o2"), "another pass's output"],
      [at("layer-explode", "p1"), at("layer-explode", "o1"), "a folder already there"],
      [at("layer-explode", "p23"), at("layer-explode", "o23"), "a file already there"],
      [at("layer-explode-2", "p0"), at("layer-explode-2", "o0"), "a link out"],
      [at("layer-explode-2", "p1"), at("layer-explode-2", "o1"), "a dangling link"],
      [p0, at("layer-explode-2", "o0"), "another effect's passes"],
      [p0, join(outside, "o0"), "outside the project"],
      [p0, join(p0, "o0"), "inside the pass's own folder"],
      [p0, join(project, "public", "renders", "o0"), "the video's renders"],
      [p0, "o0", "not a whole path"],
      [p0, "../o0", "climbing"],
      [p0, `${at("layer-explode")}/p1/../o0`, "climbing, written whole"],
      [p0, `${at("layer-explode", "o0")}.mp4`, "a video"]
    ];
    for (const [cwd, output, what] of refusals) {
      const said = ask(cwd, PASS(output));
      assert.deepEqual([said.decision, said.why], ["refuse", "output"], what);
    }
  });

  it("serves a pass's own new output however it is spelled: through a link, with // or /./, or a / at its end (E7)", () => {
    // newFolder judges the output by its real path, and nothing may be there: each of these is the pass's own o<k>, so each is served,
    // and HyperFrames stages it beside the path as spelled, which is the same real folder.
    const { project, at, ask } = passes();
    symlinkSync(at("layer-explode"), join(project, "work", "le-passes"));
    const p0 = at("layer-explode", "p0");
    for (const [output, what] of [
      [join(project, "work", "le-passes", "o0"), "through a link"],
      [`${at("layer-explode")}//o0`, "with //"],
      [`${at("layer-explode")}/./o0`, "with /./"],
      [`${at("layer-explode", "o0")}/`, "with a / at its end"]
    ]) {
      const said = ask(p0, PASS(output));
      assert.equal(said.decision, "run", `${what}: ${said.why}`);
    }
    // And through a link, another pass's output is still refused.
    assert.deepEqual([ask(p0, PASS(join(project, "work", "le-passes", "o1"))).why], ["output"]);
  });

  it("serves the pass shape nowhere else, and in a pass's folder nothing but it", () => {
    const { project, at, ask, ...w } = passes();
    const p0 = at("layer-explode", "p0");
    const o0 = at("layer-explode", "o0");
    // Other words in a pass's folder: no format, another format, a quality, and no other command.
    for (const [args, what] of [
      [["render", "-q", "looks", "-o", o0], "no format, with a quality"],
      [["render", "-o", o0], "no format, into the pass's output"],
      [["render", "-o", join(p0, "x.mp4")], "a video"],
      [["render", "--format", "mp4", "-o", o0], "mp4"],
      [["render", "--format", "png-sequence", "-q", "delivery", "-o", o0], "a quality"],
      [["render", "--format", "png-sequence", "--format", "png-sequence", "-o", o0], "the format twice"],
      [["check"], "check"],
      [["snapshot", "--at", "1", "--describe", "false"], "a snapshot"]
    ]) assert.equal(ask(p0, args).decision, "refuse", what);
    // The format anywhere else: a card, an effect's clip, the video's public/.
    for (const [cwd, output] of [
      [join(project, "cards", "c1"), join(project, "cards", "c1", "frames")],
      [join(project, "cards", "c1"), join(project, "cards", "c1", "c1.mp4")],
      [join(project, "work", "sandbox", "s1", "clip"), join(project, "work", "sandbox", "s1", "clips", "x.mp4")],
      [join(project, "public"), join(project, "public", "frames")]
    ]) {
      // The format is served in a pass's folder alone: asked for anywhere else, the folder is what is wrong, not the words (E2).
      const said = ask(cwd, ["render", "--format", "png-sequence", "-o", output]);
      assert.deepEqual([said.decision, said.why], ["refuse", "folder"], cwd);
    }
    // Folders that are not a layer-explode pass: another effect's name, a name that only begins like it, p00 and p100, deeper or
    // shallower, another tree, and a pass folder that is a link to the video's public/.
    symlinkSync(join(project, "public"), at("layer-explode", "p2"));
    for (const cwd of [at("rack-focus", "p0"), at("layer-exploded", "p0"), at("layer-explode", "p00"), at("layer-explode", "p100"), join(p0, "deeper"),
      join(project, "work", "fx", "layer-explode", "p0"), at("layer-explode"), join(project, "work", "layer-explode", "passes", "p0"), join(project, "work", "fx", "layer-explode", "other", "p0"),
      join(project, "work", "sandbox", "layer-explode", "passes", "p0"), join(project, "public", "fx", "layer-explode", "passes", "p0"), at("layer-explode", "p2")]) {
      const k = cwd.endsWith("p100") ? "100" : "0";
      assert.equal(ask(cwd, PASS(join(dirname(cwd), `o${k}`))).decision, "refuse", cwd);
      assert.equal(ask(cwd, PASS(at("layer-explode", `o${k}`))).decision, "refuse", `${cwd}, into the real passes`);
      assert.equal(ask(cwd, PASS(join(project, "work", "fx", "layer-explode", "passes", `o${k}`))).decision, "refuse", `${cwd}, into the effect's passes`);
    }
    // The worker's own command can never name a pass's folder: only Reel Kit's prerender.py asks for one.
    const command = `"${join(w.bin, "npx")}" --in "${p0}" -y hyperframes@${PIN.hyperframes.version} render --format png-sequence --quiet -o "${o0}"`;
    assert.equal(answer(w, command), "deny");
  });

  it("serves no pass in a style job", () => {
    const w = world();
    const style = join(w.rkHome, STYLE_WORK, "change-1");
    const p0 = join(style, "work", "fx", "layer-explode", "passes", "p0");
    mkdirSync(p0, { recursive: true });
    mkdirSync(join(style, "style"), { recursive: true });
    assert.equal(hfDecision({ cwd: p0, args: PASS(join(style, "work", "fx", "layer-explode", "passes", "o0")) }, { ...w.ctx, project: style }).decision, "refuse");
  });
});

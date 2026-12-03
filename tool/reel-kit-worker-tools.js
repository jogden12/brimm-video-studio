// What the Reel Kit worker may do (spec 2026-11-23 Reel Kit in Studio, section 4; plan Task 10, Decision 4).
//
// The worker is Studio's first headless Claude Code run with tools, so it is held four ways, each on its own (gotchas, "Claude Code's
// sandbox is not a secret store: test each layer"): the permission lists (the allow and deny lists in its settings file, and `--disallowedTools`
// on the command line: never `--allowedTools`, so a settings file Claude Code passes over leaves nothing allowed), the mode that refuses anything not on them without asking (`dontAsk`; but Claude Code itself allows a sandboxed Bash command none of whose words holds an `=`, after its deny rules, unless it calls the command too complex: `autoAllowBashIfSandboxed`, Jason's A1; ODD_SPACE, RANGE), a PreToolUse hook,
// tool/reel-kit/worker-guard.mjs, that answers every call by `workerDecision`, and Claude Code's own OS sandbox around every command
// (workerSandbox): no network, writes only in the project, the run's temp folder and its folder for Claude Code's temp files (claudeTmp),
// no reads of the gated places or, outside the home, of OUTSIDE_HOME_READS. The sandbox is the
// real limit: every pipeline script runs the project's edit.py, which the worker writes, so a script the hook lets run can do whatever
// Python can. The hook is a guardrail on top. HyperFrames' headless Chrome can't run inside this sandbox (RK21's first run, 2026-11-24),
// and nothing is let out of it: the worker's npx asks Studio, and Studio runs every HyperFrames call itself, under its own profile and
// by this same table (hfDecision below; reel-kit-hf.js). The lists and the hook's table both come from WORKER_TOOLS, so they cannot drift; the hook is the stricter of
// the two, as it judges every path by its real path. It never says "allow": a call it lets pass is still the lists' to allow, or, for a
// sandboxed Bash command with no `=` word that Claude Code does not call too complex (ODD_SPACE, RANGE), Claude Code's own (A1).
//
// What it allows, and nothing else:
//   - Read, Glob and Grep inside the project folder and the kit (KIT, read only); Write and Edit inside the project, but never Studio's own
//     files there (studio.json, the notes for the app's agent, any .claude folder; by name as the Mac's disk folds it, ownName, and by
//     what the disk itself says the entry is, ownOnDisk). Every path is judged by its real path: a link inside the
//     project that leads out is refused, a dangling one too, and a path with `..` in it is refused whole, as the system follows a link
//     before it climbs.
//   - Bash for one program and its words, nothing a shell would act on (no `;`, `&&`, `||`, `|`, backticks, `$`, redirects, a trailing `&`,
//     new lines, globs, `~`, single quotes, an assignment before the program): Reel Kit's Python with one of its pipeline scripts and the
//     project first; Studio's ffmpeg and ffprobe in Reel Kit's tools/bin; the pinned HyperFrames' check, lint and snapshot, through that
//     folder's npx, with the folder named in the command (`--in`): the project's public/, a card's or an effect's folder or an
//     effect's sandbox's public/, and its render only for a card, in the card's folder and into it (Studio renders the video
//     itself); `/bin/cp` (or `-R`) of one source from the kit, the project or REEL_KIT_HOME's vendor, style, fx or cards, into the
//     project, as Reel Kit's card brief starts a card; and Reel Kit's Python with an effect's own script, for the kit's offline
//     effects alone (EFFECT_SCRIPTS: their folder under the project's fx/ named after the library effect; EFFECTS_OUT stay out), whose
//     layer-explode asks Studio for the png-sequence renders of its film's passes, in that one folder and shape (hfWhy). Never
//     `cd`: the worker's shell stays in the project's folder (NAME_THE_FOLDER says why). Each word that names a file must be inside
//     the project (ffprobe may read the kit too).
//   - In a style job alone (its project a working copy of her pack, under REEL_KIT_HOME's style-work/: styleJob), Reel Kit's own
//     pipeline/style.py, through Studio's offline wrapper (styleWrapperOf), on the copy's style.json and onboarding/board.py with `--pack` the copy's style/, each in the shape its own help
//     gives, and none of the edit's pipeline scripts; never onboarding/refs.py, which fetches links (yt-dlp).
//   - Agent, for Reel Kit's card and FX builders only: a `general-purpose` agent in the same folder, in the foreground (said outright:
//     `run_in_background: false`), on the worker's own model, whose calls come through this same hook.
// Pure but for looking at the disk (real paths, whether a folder is there).
import { lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { PIN, foldName, hfDir } from "./reel-kit.js";
import { bashNeeds, bothSpellings, gatedPlaces, realOf as placeOf } from "./places.js";
import { ENVIRONMENT, studioFolder } from "./studio.js";
import { CLAUDE_MODEL } from "./unedited.js";

/** The model of the worker and of its card and FX helpers: Studio's pinned model. */
export const WORKER_MODEL = CLAUDE_MODEL;

/** The pipeline scripts the worker may run, by name. Never trials (posting), effect (another video's effect, from a link), render (Studio
    renders, after her go: Task 14) or matte (RK7-10: it needs PyTorch, which Studio's install of Reel Kit leaves out, so it ends at once
    and says to run setup, which is refused; cutout.py makes the same cutout). */
export const WORKER_SCRIPTS = Object.freeze(["words", "cut", "storyboard", "build", "mix", "cutout", "plate", "plate_finish", "track", "depth", "fxclip", "fxsandbox", "fxlib"]);
/** The kit's effects whose own scripts the worker may run (Jason, 2 December 2026: "Allow the offline ones, after merge"), by the
    library folder's name, each with the scripts in it Reel Kit runs: a layered effect's `PY <project>/fx/<id>/gen.py <project> [<id>]`
    (FX_BRIEF) and the older effects' helpers its LIBRARY.md names. Every script in Reel Kit 1.2.0's fx/ was read for this on 2 December
    (the build ledger, "Effects' own scripts"): these start no program but Reel Kit's Python, Studio's ffmpeg and ffprobe, and read and
    write only the project, the kit and what the worker's sandbox already lets a command read. Two ask HyperFrames for something more
    than Reel Kit's own pipeline does: live-cursor's wider drag asks for the background removal, which Studio refuses for now (the
    cutout), and it carries on without it; layer-explode's prerender.py renders its film's passes as png sequences, which Studio's
    table serves in that one folder and shape (passOutput; Jason, 2 December: "Serve its renders").
    The modules an effect imports (inkscreen.py, handmatte.py, sim.py, mk_buzz.py, mk_rip.py, rig_js.py) are not run on their own.
    Known by the library's name, not by the kit's bytes: the kit puts each video's words in constants at the top of its gen.py, which
    the builder edits, and the worker already runs any Python it writes (edit.py, which every pipeline script runs) in the same sandbox,
    which is the real limit. This list is a guardrail on what Reel Kit itself asks for. */
export const EFFECT_SCRIPTS = Object.freeze(Object.fromEntries(Object.entries({
  banknote: ["gen.py"], "blade-slice": ["gen.py"], "blow-away": ["gen.py"], "clone-row": ["gen.py"], "code-body": ["gen.py"], "comment-drop": ["gen.py"],
  "contact-sheet-hook": ["gen.py"], "day-dial": ["gen.py"], "dolly-zoom": ["gen.py"], "double-exposure": ["gen.py"], "eyedropper-grade": ["gen.py", "make_grain.py"],
  "file-drop": ["facts.py"], "film-look": ["make_grain.py"], "finger-draw": ["gen.py"], "follow-chip": ["gen.py"], "gravity-drop": ["gen.py"],
  "grease-pencil-sheet": ["gen.py"], "head-stack": ["gen.py", "search.py"], "impact-frame": ["gen.py"], "incoming-call": ["gen.py"], intertitle: ["mkgrain.py"],
  "kinetic-hook-front": ["mkmask.py"], "layer-explode": ["layers.py", "gen.py", "calib.py", "prerender.py"], "letter-dive": ["gen.py"], "live-cursor": ["gen.py"], "live-markup": ["track.py"], "magazine-cover": ["mask.py"],
  "mood-curtain": ["make_grain.py"], "nle-timeline": ["gen.py"], "orbit-ring": ["gen.py"], "paper-tear": ["gen.py"], "post-wall": ["gen.py"],
  "predict-keys": ["gen.py"], "projected-film": ["gen.py", "make_grain.py"], "prompt-bar": ["gen.py"], "rack-focus": ["gen.py"], "receipt-printer": ["gen.py"],
  "reel-cascade": ["mkclips.py"], "room-doors": ["gen.py"], "shape-transitions": ["handles.py"], "shockwave": ["gen.py"], "sketch-words": ["gen.py"],
  "storyboard-deck": ["gen.py"], "video-backdrop": ["mkclips.py"], "video-card": ["energy.py"], "voice-note": ["gen.py"], "word-stamp": ["mkmask.py"]
}).map(([name, scripts]) => [name, Object.freeze(scripts)])));
/** The kit's effects whose own scripts stay out, each with why: press-front's and page-scroll's start a browser themselves, and so does
    room-doors' `--capture` (refused by its word: argument words, below); icon-strike's and search-suggest's need the web. */
export const EFFECTS_OUT = Object.freeze({ "press-front": "browser", "page-scroll": "browser", "icon-strike": "web", "search-suggest": "web" });
/** What a run of the script of an effect that stays out but runs without it is told, by the effect (E5): its own line, as WORKER.md
    says it, never "pick another effect". */
export const EFFECT_WITHOUT = Object.freeze({
  "page-scroll": "Studio's Reel Kit worker does not run page-scroll's capture.py: it starts a browser of its own. The effect runs without it: its placeholder, or tiles cut with \"BIN/ffmpeg\" from a tall image she gave.",
  "icon-strike": "Studio's Reel Kit worker does not run icon-strike's icons.py: it needs the web. The effect runs without it, on its placeholder tiles or icons she gave."
});
/** What a run of an effect's own script is told when it is refused: by why it stays out, or `name` for a script that is not one of an
    effect's own, where and as the worker must spell it. */
export const EFFECT_REFUSALS = Object.freeze({
  browser: "Studio's Reel Kit worker does not run that effect's script: it starts a browser of its own. Pick another effect: WORKER.md lists those whose scripts run.",
  web: "Studio's Reel Kit worker does not run that effect's script: it needs the web. Pick another effect: WORKER.md lists those whose scripts run.",
  capture: "Studio's Reel Kit worker runs an effect's own script without --capture (or any start of it, a bare - or --, or an empty word): --capture starts a browser of its own. room-doors' gen.py runs without it: put page.png in its folder, from an image she gave, or use its placeholder.",
  name: "Studio's Reel Kit worker runs an effect's own script only as \"PY\" \"PROJECT/fx/<id>/<script>.py\" …: the script one WORKER.md lists for that effect, its path whole and spelled as itself, <id> the library effect's name, or that name then - and more.",
  id: "Studio's Reel Kit worker runs layer-explode's scripts only with their folder's name as the id, or none: \"PY\" \"PROJECT/fx/<id>/<script>.py\" \"PROJECT\" <id>, the same <id> both times. Studio renders its passes only in work/fx/<id>/passes/ of a folder named after layer-explode."
});
/** layer-explode's scripts' options that take a value (argparse takes any start of the name, or `--name=value`); --nolut and --keep
    take none. */
const LAYER_VALUES = Object.freeze(["--workers", "--passes", "--conc", "--crf"]);
/** The words of a run of one of layer-explode's scripts that are neither options nor their values: its project, then its id. */
function layerPositionals(rest) {
  const out = [];
  for (let i = 0; i < rest.length; i++) {
    const { text } = rest[i];
    if (!text.startsWith("-")) out.push(text);
    else if (!text.includes("=") && LAYER_VALUES.some((name) => name.startsWith(text))) i++;
  }
  return out;
}
/** The library effect a folder under the project's fx/ was copied from: the name EFFECT_SCRIPTS or EFFECTS_OUT knows that is the
    folder's name, or its start before a `-` (an effect used twice, or the second folder orbit-ring's and live-cursor's scripts write),
    or null. No name there is another's start before a `-`, so at most one fits (a test holds it). By the folder's own letters: the
    Mac's disk takes `Blade-Slice` for the same folder, the guard does not. */
const EFFECT_NAMES = Object.freeze([...Object.keys(EFFECT_SCRIPTS), ...Object.keys(EFFECTS_OUT)]);
const effectOf = (folder) => EFFECT_NAMES.find((name) => folder === name || folder.startsWith(`${name}-`)) ?? null;
/** Every script name EFFECT_SCRIPTS holds, once: the allow list names each in any effect's folder, and the hook judges which. */
const EFFECT_FILES = Object.freeze([...new Set(Object.values(EFFECT_SCRIPTS).flat())].sort());
/** room-doors' capture of a page in a browser, which no effect's script is passed: Python's argparse takes any start of an option's
    name for it, `--cap` and `--capture=…` among them. A bare `-` or `--` is refused with them: no script of the kit's takes either. */
const captures = (text) => "--capture".startsWith(text.split("=")[0]);

/** The folder of REEL_KIT_HOME the working copies of her style changes are in (reel-kit-style-chat.js): a project there is a style job's. */
export const STYLE_WORK = "style-work";
/** Whether the project `project` is a style job's working copy: a folder of its own directly under REEL_KIT_HOME's style-work/, as the
    words spell them (the hook asks it again by real paths). */
const styleProject = (project, rkHome) => typeof project === "string" && typeof rkHome === "string" && dirname(project) === join(rkHome, STYLE_WORK);

/** What the worker may ask of the pinned HyperFrames anywhere it may run it. Its render is a card's alone (cardRender); never publish or
    anything of the cloud. */
export const HF_COMMANDS = Object.freeze(["check", "lint", "snapshot"]);
/** What every ffmpeg and ffprobe call starts with, and every ffmpeg input is given: files and pipes only, never the network. */
export const PROTOCOLS = Object.freeze(["-protocol_whitelist", "file,pipe"]);
/** The formats ffmpeg and ffprobe may be told with `-f`: none that reads or writes other files (tee, concat, hls, segment), makes its own
    input (lavfi) or names the network. */
const FORMATS = new Set(["null", "mp4", "mov", "ipod", "wav", "mp3", "adts", "flac", "aiff", "image2", "mjpeg", "png", "apng", "gif", "webp", "webm", "matroska", "s16le", "f32le", "rawvideo"]);
/** Studio's own names in a project, which nothing the worker runs may write (studioOwn judges the hook's calls by them; the sandbox's
    denyWrite and the Edit() deny rules name them for everything else). A `.env` is one: HyperFrames reads the one in the folder it is
    run in before any command and takes from it the program it starts as its browser, its ffmpeg and node's own options (the RK21
    design review, 2026-12-01), for Studio's runs and, later, for the HyperFrames app's own agent, which has no profile around it. */
export const OWN_NAMES = Object.freeze(["studio.json", "CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", ".claude", ".mcp.json", ".git", ".npmrc", ".env"]);
/** A name as it is, in small letters and in capitals: the Mac's disk takes a name in any case, and a rule names one spelling. */
const cases = (name) => [...new Set([name, name.toLowerCase(), name.toUpperCase()])];
/** Deny rules for making Studio's own names anywhere under each place the worker may write (the project and, given, the run's temp
    folder), by real path in both spellings: Claude Code holds its own file tools to them and merges an Edit() deny rule into the sandbox's
    denyWrite (studio.js, C3), so a sandboxed command can't make them either. A rename is judged only at its target, never by the names
    inside a folder moved, so both writable places are covered: nothing can make the names in the temp folder to move them in whole. A
    link or a move these rules miss, and a name spelled in letters the Mac's disk folds into one of these (foldName: the rules name
    three spellings of each, never every one), is what Studio's look over the project before and after each run is for
    (reel-kit-worker-own.js sweepOwn: what Studio did not write under these names is set aside, out of the project). On the real worker
    (Claude Code 2.1.335, RK20) these rules, as Claude Code matched them, refused even `public/Studio.JSON`, a spelling they don't name,
    at the Write tool's own check before the hook ran: Claude Code took the change of case for a name they hold. So the hook's refusal of
    these names and its folding were not reached there. No change of case reaches them; a Write to a name only the hook takes for one of
    Studio's (`.env.local`) would, and so would a Bash copy onto any of them (copyAnswer), which the hook judges before Claude Code's
    rules (RK20: the `cards/c=02` copy passed the hook, then Claude Code refused it). */
const ownEditRules = (...roots) => roots.filter(Boolean).flatMap((path) => bothSpellings(placeOf(path)))
  .flatMap((root) => OWN_NAMES.flatMap((name) => cases(name).map((spelt) => `Edit(/${root}/**/${spelt})`)));
/** The copy program, by its whole path: one source, one destination, `-R` or no flag. */
const CP = "/bin/cp";
/** REEL_KIT_HOME's folders a copy may come from: GSAP, the style, her own effects and cards. */
const COPY_HOME = Object.freeze(["vendor", "style", "fx", "cards"]);
/** REEL_KIT_HOME's folders Read, Glob and Grep may look in: her own library of cards and effects, each with its LIBRARY.md, which Reel
    Kit's briefs read beside the kit's (`HOME/cards/LIBRARY.md`, `HOME/fx/LIBRARY.md`). Read only: nothing of REEL_KIT_HOME is ever
    written, and the rest of it (its trials/ holds a key) is never looked in. The sandbox already lets a command read both (HOME_READS). */
export const LIBRARY_HOME = Object.freeze(["cards", "fx"]);
/** What the refusal of an agent not in the foreground says. */
export const FOREGROUND = "Studio's Reel Kit worker runs its helper agents in the foreground only: pass run_in_background: false.";
/** The words Reel Kit's npx is asked for (its common.py), which the npx in tools/bin serves alone. */
const HF_WORDS = ["-y", `hyperframes@${PIN.hyperframes.version}`];

/** How the worker and its helper agents name the folder of a HyperFrames call of their own: two words of Studio's, before the two the
    npx serves (reel-kit.js npxShim goes into the folder itself). */
const HF_IN = "--in";
/** What a cd, and a HyperFrames call with no folder named, is told. The worker's shell never leaves the project's folder: Claude
    Code makes a folder of its own, .claude, in whatever folder a command of its is run in (reel-kit-worker-own.js), Reel Kit's
    fxsandbox.py and fxclip.py link every entry of public/ and of an effect's sandbox's public/ into another folder, and the
    sandbox refuses a link under that name, so a command run in public/ made the next effect's script die (RK21's second run).
    A helper agent's shell is put back in the project's folder after every call, so it could never get to its card's folder. */
export const NAME_THE_FOLDER = `Never cd: your shell stays in PROJECT. Name the folder of a HyperFrames call in the command itself, as itself: its whole path from PROJECT in double quotes, with no / at its end: "BIN/npx" ${HF_IN} "<folder>" ${HF_WORDS.join(" ")} <its words>.`;
/** What a Glob or a Grep is told when its pattern is a whole path, or climbs out of its folder: the folder goes in `path`. */
export const PATTERN_RELATIVE = "Glob and Grep: path is the folder's whole path and the pattern is relative to it (**/*.md), never one that starts with / or ~ or holds ..";
/** The built-in tools the worker is offered, as Claude Code's --tools takes them: what WORKER.md lists, and no other. Claude Code
    2.1.318 offers a headless run no Glob and no Grep unless the launch names them: it puts find and grep in Bash in their place
    (its own program text; the real worker's first line in RK21's second run), which the guard refuses, so the worker could list
    nothing. It also offers tools the worker never needs (ToolSearch, TaskStop, EnterWorktree and others). Naming the tools
    allows nothing: the settings file's lists and the hook decide every call. */
export const WORKER_OFFERED = Object.freeze(["Read", "Write", "Edit", "Glob", "Grep", "Bash", "Agent"]);

/** The tools the worker is never given, by name, as Claude Code's --disallowedTools takes them. */
export const NEVER_TOOLS = Object.freeze(["WebFetch", "WebSearch", "Artifact", "ArtifactComments", "ArtifactData", "mcp__*", "Skill", "NotebookEdit", "Monitor",
  "SendMessage", "RemoteTrigger", "CronCreate", "CronDelete", "CronList", "Workflow"]);

/** Where Studio puts its offline run of Reel Kit's style.py (tool/reel-kit/style-offline.py) before a style job: in REEL_KIT_HOME's tools/,
    which the worker's commands may read and nothing of the worker's may write. */
export const styleWrapperOf = (rkHome) => join(rkHome, "tools", "studio", "style-offline.py");

/** What the hook says to any call it refuses. */
export const REFUSED = "Studio's Reel Kit worker does not do that: only what tool/reel-kit/WORKER.md lists, inside this project.";

const q = (path) => `"${path}"`;

/** Every program the worker may run, by the exact spelling its command starts with. */
function programsOf({ kit, rkHome, bin }) {
  return {
    python: join(rkHome, ".venv", "bin", "python"),
    script: (name) => join(kit, "pipeline", `${name}.py`),
    // Reel Kit's style.py through Studio's offline wrapper (tool/reel-kit/style-offline.py, put here before a style job: styleWrapperOf).
    style: styleWrapperOf(rkHome),
    board: join(kit, "onboarding", "board.py"),
    ffmpeg: join(bin, "ffmpeg"),
    ffprobe: join(bin, "ffprobe"),
    npx: join(bin, "npx")
  };
}

/** The worker's tools for the project `project`, the kit `kit`, REEL_KIT_HOME `rkHome`, its tools/bin `bin`, the run's temp folder `tmp`
    and its folder for Claude Code's temp files `claudeTmp` (each, when given: its Edit() deny rules), `allowed` and `disallowed`,
    Claude Code's permission rules as the settings file's allow and deny lists hold them (only the deny list's bare tool names also go on
    the command line, as --disallowedTools: workerArgs), and `programs`, the exact spellings the hook's table checks a command against. One table for both: the hook (workerDecision) is
    built on this, never beside it. Glob and Grep are under the Read rules, as Claude Code judges them. */
export function WORKER_TOOLS({ project, kit, rkHome, bin, tmp, claudeTmp }) {
  for (const [name, path] of Object.entries({ project, kit, rkHome, bin })) {
    if (typeof path !== "string" || !isAbsolute(path)) throw new Error(`WORKER_TOOLS: ${name} must be a whole path`);
  }
  const p = programsOf({ kit, rkHome, bin });
  const both = (command) => [`Bash(${command})`, `Bash(${command} *)`];
  // A style job runs Reel Kit's onboarding steps 4 and 5 on the copy's style/, each script in its own help's shape and with no more words;
  // an edit runs the pipeline's scripts on its project.
  const scripts = styleProject(project, rkHome)
    ? [`Bash(${q(p.python)} ${q(p.style)} ${q(join(project, "style", "style.json"))})`, `Bash(${q(p.python)} ${q(p.board)} --pack ${q(join(project, "style"))})`]
    : [...WORKER_SCRIPTS.flatMap((name) => both(`${q(p.python)} ${q(p.script(name))} ${q(project)}`)),
      // An effect's own script, in any folder under fx/: the hook judges which effect, which script and its words (effectAnswer). The
      // rule's `*` is not one folder's name: Claude Code matches it to any run of characters, spaces and slashes among them, so the rule
      // alone admits any Python whose words later hold `/gen.py"` (Python's -c among them). Only the hook tells an effect's script from
      // any Python (E6).
      ...EFFECT_FILES.flatMap((file) => both(`${q(p.python)} ${q(`${project}/fx/*/${file}`)}`))];
  // Claude Code 2.1.334 judges a Write by the Edit rules (RK7-3), so `Write(...)` has no effect there and narrowing `Edit(...)` narrows
  // Write too; it stays for a Claude Code that reads Write rules of their own.
  const allowed = [
    `Read(/${project}/**)`, `Read(/${kit}/**)`, ...LIBRARY_HOME.map((name) => `Read(/${join(rkHome, name)}/**)`), `Edit(/${project}/**)`, `Write(/${project}/**)`,
    ...scripts,
    `Bash(${q(p.ffmpeg)} ${PROTOCOLS.join(" ")} *)`, `Bash(${q(p.ffprobe)} ${PROTOCOLS.join(" ")} *)`,
    // HyperFrames, its folder named: the folders the hook admits for the worker's own calls (inFolder), and a render in a card's alone.
    ...[join(project, "public"), `${project}/cards/*`, `${project}/fx/*`, `${project}/work/sandbox/*/public`]
      .flatMap((folder) => HF_COMMANDS.flatMap((command) => both(`${q(p.npx)} ${HF_IN} ${q(folder)} ${HF_WORDS.join(" ")} ${command}`))),
    `Bash(${q(p.npx)} ${HF_IN} ${q(`${project}/cards/*`)} ${HF_WORDS.join(" ")} render *)`, `Bash(${CP} *)`,
    "Agent(general-purpose)"
  ];
  return { allowed, disallowed: [...NEVER_TOOLS, ...ownEditRules(project, tmp, claudeTmp)], programs: p };
}

// --- Paths ---

/** The real path of `path`, a whole path: its nearest folder that is there, with every link followed, and the rest of it after that as it is.
    null for a path that is not whole, has `..` in it, or meets a dangling link or a file where a folder should be. */
export function realOf(path) {
  if (typeof path !== "string" || !isAbsolute(path) || path.split("/").includes("..") || path.includes("\0")) return null;
  let at = resolve(path);
  const rest = [];
  for (;;) {
    try {
      const real = realpathSync.native(at);
      return rest.length ? join(real, ...rest.reverse()) : real;
    } catch (e) {
      if (e.code !== "ENOENT") return null;
      try {
        lstatSync(at);
        return null; // there, but not to be followed: a dangling link
      } catch {
        // not there: look at its folder
      }
      const up = dirname(at);
      if (up === at) return null;
      rest.push(basename(at));
      at = up;
    }
  }
}

/** Whether the real path `real` is `root` or inside it. */
const within = (root, real) => root !== null && real !== null && (real === root || real.startsWith(`${root}${sep}`));
/** Whether the real path `real` is inside `root`, not `root` itself. */
const below = (root, real) => root !== null && real !== null && real.startsWith(`${root}${sep}`);

/** Whether a path inside the project (real) is one of Studio's own there, which the worker never writes: studio.json and the files Studio
    writes it through, the notes for the app's agent (CLAUDE.md, AGENTS.md), and what a later Claude Code or npm would take as settings (a
    .claude or .git folder, a .mcp.json, an .npmrc), as any part of the path. By name as the Mac's disk folds one (ownName: a path not
    made yet has only its name), and, for each part that is there, by what the disk says it is (ownOnDisk). */
function studioOwn(projectReal, real) {
  const parts = relative(projectReal, real).split(sep);
  if (parts.some(ownName)) return true;
  let at = projectReal;
  for (const part of parts) {
    if (ownOnDisk(at, part)) return true;
    at = join(at, part);
  }
  return false;
}

/** The roots a decision is made against, by their real paths. */
function rootsOf(ctx) {
  const project = realOf(ctx.project);
  const kit = realOf(ctx.kit);
  const home = COPY_HOME.map((name) => realOf(join(String(ctx.rkHome), name)));
  const styleWork = realOf(join(String(ctx.rkHome), STYLE_WORK));
  // A style job's project is a folder directly under REEL_KIT_HOME's style-work/, by its real path.
  const style = project !== null && styleWork !== null && dirname(project) === styleWork;
  const library = LIBRARY_HOME.map((name) => realOf(join(String(ctx.rkHome), name)));
  return { project, kit, style, public: project && join(project, "public"), cards: project && join(project, "cards"), fx: project && join(project, "fx"), copyFrom: [kit, project, ...home], readable: [project, kit, ...library] };
}

/** A glob pattern that stays where it is looked in: not whole, no `~`, no `..`. */
const tamePattern = (pattern) => typeof pattern === "string" && pattern !== "" && !pattern.startsWith("/") && !pattern.startsWith("~") && !pattern.split("/").includes("..") && !pattern.includes("\0");

// --- Bash ---

/** A word a shell takes as it is, unquoted: no character it acts on. */
const BARE = /^[A-Za-z0-9_./:,+@%-][A-Za-z0-9_./:,=+@%-]*$/;
/** What is never inside a double-quoted word: what a shell acts on there, a quote, or a control character. */
export const NOT_QUOTED = /["$`\\!\p{Cc}]/u;
/** Every space but the plain one, with the zero-width space: Claude Code 2.1.334 tests each whole command for one before anything else
    and calls it too complex ("Contains Unicode whitespace"), so that only an exact allow rule lets it run, as for RANGE. macOS puts a narrow no-break space before AM or PM in
    every screenshot's own name. */
export const ODD_SPACE = /[\u00A0\u1680\u2000-\u200B\u2028\u2029\u202F\u205F\u3000\uFEFF]/u;
/** A square bracket: Claude Code's sandbox takes a path holding one for a glob, and its Read, Edit and Write rules read one as a
    character class, so nothing under a folder so named can be read or written. */
const BRACKET = /[[\]]/u;
/** Any `=`. Under autoAllowBashIfSandboxed (F1), Claude Code 2.1.334 auto-allows a sandboxed command only when no word of it holds one
    (its QLt: a word starting with `-` aside, and a few it knows: `dd`'s operands, a setting it takes for safe, and in a command of
    python, python3, node, bun, deno, ruby or perl run by that bare name, a word after it whose part before the `=` holds a blank (a
    space, tab or new line) between two other characters), and judges any other as with the setting off. The worker runs Python by
    its whole path, so that last one never applies to it. The allow list then admits Reel Kit's Python, ffmpeg, ffprobe, HyperFrames' npx and `/bin/cp *`, but Claude Code's own
    checks refuse a copy with a flag such as `-R` or a source outside the project (F1), or a glob or brace in any path of it (a copy's
    source counts as written too; it checks only the paths of commands such as cp, mv and rm), so a library card's or effect's copy naming such a path could not run (R3-1). An `=` at the start of a command or after a space or ; & |,
    before a letter or `_`, is also one of what it calls too complex, quoted or not (its zsh check "=cmd", too-complex). */
const EQUALS = /=/u;
/** A number range in `<` `>` (`<1-5>`, `<->`): Claude Code 2.1.334 calls a command holding one too complex, quoted or not (its zsh check
    "<N-M>"), and then only an exact allow rule lets it run, so no command naming such a path could (too-complex). The other of those
    zsh checks, `~[`, holds a square bracket (BRACKET), and the "=cmd" one an `=` (EQUALS). */
const RANGE = /<(\d*-\d*)>/u;
const everyOf = (...kinds) => new RegExp(kinds.map((kind) => kind.source).join("|"), "gu");
/** `name` with each `=` a dash, then the `<` `>` of each RANGE: as dashes leave neither again. */
const tamed = (name) => name.replace(everyOf(EQUALS), "-").replace(new RegExp(RANGE.source, "gu"), "-$1-");

/** Whether no command of the worker's can spell a folder's `name` inside a whole path (RK7-4): it holds what the guard refuses in a
    quoted word (NOT_QUOTED), an odd space (ODD_SPACE), a square bracket (BRACKET), an `=` (EQUALS) or what Claude Code calls too
    complex (RANGE). */
export const unspellable = (name) => NOT_QUOTED.test(name) || ODD_SPACE.test(name) || BRACKET.test(name) || EQUALS.test(name) || RANGE.test(name);

/** `name` as a folder's name every command of the worker's can spell (RK7-4): each odd space a plain one, and each other character
    unspellable finds a dash. */
export const spellableName = (name) => tamed(String(name).replace(everyOf(ODD_SPACE), " ").replace(everyOf(NOT_QUOTED, BRACKET), "-"));

/** `name` as a file's or folder's name in from-you/ every command of the worker's can carry (RK7-4): each odd space a plain one, each
    character the guard refuses in a quoted word a dash, every `=` (EQUALS) a dash, and what Claude Code calls too complex (RANGE, and
    the `~` of a `~[`) a dash. A bracket stays, as do `?`, `*` and a brace: with autoAllowBashIfSandboxed true (F1), Claude Code checks
    no path of a sandboxed `/bin/cp` itself while no word of it holds an `=` (with the setting false, or with an `=`, 2.1.334 refuses a
    glob character or a brace in any path of the copy, its source as well, VWC-1), and the guard and the sandbox judge where a copy lands. */
export const plainFromYouName = (name) => tamed(String(name).replace(everyOf(ODD_SPACE), " ").replace(everyOf(NOT_QUOTED), "-")).replace(/~(?=\[)/gu, "-");

/** The words of a command, `[{ text, quoted }]`, when it is one program and its words and nothing a shell would act on; null otherwise.
    A word is bare (only letters, digits and `_ . / : , = + @ % -`, not starting with `=`) or in double quotes with no `$`, backtick,
    backslash, `!` or control character inside; words are parted by single spaces. */
export function commandWords(command) {
  if (typeof command !== "string" || /[\p{Cc}]/u.test(command)) return null;
  const words = [];
  let i = 0;
  const s = command.trim();
  while (i < s.length) {
    if (s[i] === " ") {
      i++;
      continue;
    }
    if (s[i] === '"') {
      const end = s.indexOf('"', i + 1);
      if (end < 0) return null;
      const text = s.slice(i + 1, end);
      if (NOT_QUOTED.test(text)) return null;
      words.push({ text, quoted: true });
      i = end + 1;
      if (i < s.length && s[i] !== " ") return null;
      continue;
    }
    let end = i;
    while (end < s.length && s[end] !== " ") end++;
    const text = s.slice(i, end);
    if (!BARE.test(text)) return null;
    words.push({ text, quoted: false });
    i = end;
  }
  return words.length ? words : null;
}

/** Whether every word in `words` that could name a file names one inside `roots` (real paths), and none of Studio's own in the project:
    a word that is a whole path is taken whole, and any other in its pieces (split at `=`, `:` and `,`, as ffmpeg's options and filters hold
    paths), each piece not a flag taken as a path from `cwd` (real). A piece with `..` in it is refused whole. */
function wordsStayIn(words, cwd, roots, projectReal) {
  const fits = (real) => roots.some((root) => within(root, real)) && !(within(projectReal, real) && studioOwn(projectReal, real));
  for (const { text } of words) {
    // A whole path is taken whole (a folder's name may hold a comma or an apostrophe), when it stays in.
    if (text.startsWith("/") && fits(realOf(text))) continue;
    // Anything else holds nothing ffmpeg or HyperFrames reads as more than one thing (a list, a quote, a stream specifier, a glob), and
    // names no protocol (`http:`, `tcp:`, `concat:`, `file:`), at its start or after a flag's `=`.
    if (/[|'[\];<>*]/.test(text) || (SCHEME.test(text) && !STREAM.test(text)) || (text.startsWith("-") && SCHEME.test(text.slice(text.indexOf("=") + 1)))) return false;
    for (const piece of text.split(/[=:,]/)) {
      if (piece === "" || piece.startsWith("-")) continue;
      if (piece.split("/").includes("..")) return false;
      if (!fits(realOf(isAbsolute(piece) ? piece : join(cwd, piece)))) return false;
    }
  }
  return true;
}

/** A protocol's name at the start of a word: letters, then `:`. */
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
/** A stream specifier by kind and number, as Reel Kit's card brief gives ffprobe (`-select_streams v:0`): one letter, then numbers. No
    protocol is named so. */
const STREAM = /^[vVasdt](?::[0-9]+)+$/;

/** Whether the words after ffmpeg's or ffprobe's program keep it to files and pipes: they start with the whitelist (PROTOCOLS); for ffmpeg
    every `-i` has the whitelist among its own options (since the input before it); no other whitelist or blacklist, no `-safe`, no option
    read from a file (`-/…`, any `*_script`), and `-f` only of FORMATS. */
function protocolsKept(args, ffmpeg) {
  if (!spelled(args[0], PROTOCOLS[0], false) || !spelled(args[1], PROTOCOLS[1], false)) return false;
  let given = false;
  for (let i = 0; i < args.length; i++) {
    const { text } = args[i];
    if (text === PROTOCOLS[0]) {
      if (!spelled(args[i + 1], PROTOCOLS[1], false) || given) return false;
      given = true;
      i++;
      continue;
    }
    if (text.startsWith("-protocol") || text === "-safe" || text.startsWith("-/") || text.includes("_script")) return false;
    if (text === "-f" || text.startsWith("-f:")) {
      if (!FORMATS.has(args[i + 1]?.text)) return false;
      i++;
      continue;
    }
    if (text === "-i" && ffmpeg) {
      if (!given) return false;
      given = false;
      i++;
    }
  }
  return true;
}

/** Whether `words[i]` is `text`, spelled as the lists spell it: quoted for a path, bare for any other word. */
const spelled = (word, text, quoted) => word !== undefined && word.text === text && word.quoted === quoted;

/** Whether a folder is one of the worker's own for HyperFrames: public/, or a folder under cards/ or fx/. */
const hfFolder = (roots, real) => real !== null && (real === roots.public || below(roots.cards, real) || below(roots.fx, real));

/** Whether a real path is a folder that is there. */
const isFolder = (real) => {
  try {
    return real !== null && statSync(real).isDirectory();
  } catch {
    return false;
  }
};

/** A name folded as the Mac's disk folds one (reel-kit.js foldName, kept there so that it has no import of this module's). */
export { foldName };
const OWN_FOLDED = Object.freeze(OWN_NAMES.map(foldName));

/** Whether a name is one of Studio's own, as the Mac's disk would fold it (foldName): the names a copy never brings into the project,
    anywhere in what it copies (a `-R` of a folder, or its contents when spelled with a trailing `/`), the ones the hook refuses a write
    to, and the ones Studio looks the project over for (reel-kit-worker-own.js ownEntries). The only test there is for a name not on the
    disk yet; for one that is, ownIds asks the disk too. */
export const ownName = (name) => {
  const n = foldName(name);
  return n.startsWith(".studio.json") || n.startsWith(".env.") || OWN_FOLDED.includes(n);
};

/** One file on the disk, by its device and inode. */
export const idOf = (stat) => `${stat.dev}:${stat.ino}`;
/** What Studio's own names, spelled plainly, are in `folder` on the disk now: the ids (idOf) of those that are there, no link followed.
    An entry of the folder with one of these ids is one of Studio's names whatever letters spell it, since the disk opened it by the
    plain spelling: the disk's own answer, which no folding of ours has to match. */
export function ownIds(folder) {
  const ids = new Set();
  for (const name of OWN_NAMES) {
    try {
      ids.add(idOf(lstatSync(join(folder, name))));
    } catch {
      // not there
    }
  }
  return ids;
}
/** Whether the entry `name` of `folder` is there and is, on the disk, one of Studio's own names spelled plainly (ownIds). */
function ownOnDisk(folder, name) {
  try {
    return ownIds(folder).has(idOf(lstatSync(join(folder, name))));
  } catch {
    return false;
  }
}

/** Whether the folder at the real path `real`, and everything under it, holds none of Studio's own names, by name (ownName) or by what
    the disk says an entry is (ownIds): links are looked at, never followed (cp -R copies a link as a link). A tree of more than 20,000
    entries is refused. */
function cleanTree(real) {
  let seen = 0;
  const walk = (dir) => {
    const ids = ownIds(dir);
    for (const name of readdirSync(dir)) {
      if (++seen > 20000 || ownName(name)) return false;
      const path = join(dir, name);
      const entry = lstatSync(path);
      if (ids.has(idOf(entry))) return false;
      if (entry.isDirectory() && !walk(path)) return false;
    }
    return true;
  };
  try {
    return !lstatSync(real).isDirectory() || walk(real);
  } catch {
    return false;
  }
}

/** The hook's answer to `/bin/cp [-R] <source> <destination>` run in `cwd` (real): one source, whose real path is in the kit, the project
    or REEL_KIT_HOME's vendor, style, fx or cards, one destination, whose real path (its nearest folder that is there) is in the project,
    no other flag, nothing of Studio's own where it lands or in what it copies. */
function copyAnswer(words, cwd, roots) {
  const recursive = words[1] !== undefined && !words[1].quoted && words[1].text === "-R";
  const paths = words.slice(recursive ? 2 : 1);
  if (paths.length !== 2 || paths.some((w) => w.text.startsWith("-") || w.text.split("/").includes(".."))) return false;
  const [from, to] = paths.map((w) => realOf(isAbsolute(w.text) ? w.text : join(cwd, w.text)));
  if (!roots.copyFrom.some((root) => within(root, from)) || !within(roots.project, to)) return false;
  const lands = isFolder(to) ? realOf(join(to, basename(from))) : to;
  if (!within(roots.project, lands) || studioOwn(roots.project, to) || studioOwn(roots.project, lands)) return false;
  return recursive ? cleanTree(from) : !ownName(basename(from)) && !ownOnDisk(dirname(from), basename(from));
}

/** The sandbox of a showcase effect that the real path `real` is the `name` folder of (Reel Kit's fxsandbox.py makes
    `<project>/work/sandbox/<sandbox>/`, with its own `public/`, and fxclip.py its `clip/` and `clips/`), or null. */
function sandboxOf(roots, real, name) {
  if (roots.project === null || real === null) return null;
  const parts = relative(roots.project, real).split(sep);
  return parts.length === 4 && parts[0] === "work" && parts[1] === "sandbox" && parts[3] === name ? join(roots.project, "work", "sandbox", parts[2]) : null;
}

/** Whether the worker's own command may name the folder at the real path `real` for a HyperFrames call (--in): one that is there,
    and is public/, a card's or an effect's folder, or an effect's sandbox's public/. These are the folders it could go into
    while it still changed folder, and no other: Studio's table also runs HyperFrames in an effect's sandbox's clip/ and, in a
    style job, in a board's folder, but only Reel Kit's own scripts ask for those. */
const inFolder = (roots, real) => isFolder(real) && (hfFolder(roots, real) || sandboxOf(roots, real, "public") !== null);

/** Whether a folder is one HyperFrames' check, lint or snapshot may run in: the worker's own (hfFolder: public/, a card's or an
    effect's folder), a showcase effect's sandbox's public/ (fxsandbox.py's snapshots, and the brief's check there), and, in a style job
    alone, a folder directly under the copy's style/board/_work/ (board.py's frames). */
const checkFolder = (roots, real) => hfFolder(roots, real) || sandboxOf(roots, real, "public") !== null
  || (roots.style && real !== null && dirname(real) === join(roots.project, "style", "board", "_work"));

/** The times a snapshot is asked for, as Reel Kit writes them: seconds, comma between, no sign, at most 1,999. storyboard.py asks for
    every beat's frames (up to three a beat) in one call, so a long edit asks for hundreds. A request may be no more than 16 KB
    (reel-kit-hf.js), which about 2,000 such times fill, so that bounds it too. */
const TIMES = /^(?:0|[1-9]\d{0,4})(?:\.\d{1,6})?(?:,(?:0|[1-9]\d{0,4})(?:\.\d{1,6})?){0,1998}$/;
/** A render's capture workers: 1 to 24, as HyperFrames itself caps them. */
const WORKERS = /^(?:[1-9]|1\d|2[0-4])$/;
/** The options of each command the table admits, by every spelling: what its value must be (a pattern, a list, or "path": the one
    output), null for one that takes none. Reel Kit's own shapes and nothing else of HyperFrames 0.8.139's (read from its code,
    2026-12-01: `docs/superpowers/notes`): its other options reach other folders (`--output`, `--against`, `--variables-file`,
    `--frames-cache-dir`), other compositions (`--composition`), other programs (`--docker`, `--browser-gpu`, `--proxy`) or the web
    (`--describe` left out or true sends a snapshot's frames to a model; `--url`). */
const HF_OPTIONS = Object.freeze({
  check: {},
  lint: {},
  snapshot: { "--at": { key: "at", value: TIMES }, "--no-end": { key: "noEnd", value: null }, "--describe": { key: "describe", value: ["false"] } },
  render: {
    "-q": { key: "quality", value: ["draft", "looks", "delivery"] }, "--quality": { key: "quality", value: ["draft", "looks", "delivery"] },
    "--quiet": { key: "quiet", value: null },
    "-w": { key: "workers", value: WORKERS }, "--workers": { key: "workers", value: WORKERS },
    "--format": { key: "format", value: ["png-sequence"] },
    "-o": { key: "output", value: "path" }, "--output": { key: "output", value: "path" }
  }
});
/** What each command must be given. */
const HF_NEEDS = Object.freeze({ check: [], lint: [], snapshot: ["at", "describe"], render: ["output"] });

/** The options `words` give the command `command`, `{ key: value }` (true for one that takes none), or null when they are not a shape
    the table admits: a word that is no option of the command's (a folder or a file named on its own, `--`, an option written with `=`,
    any option not listed), an option given twice, one in quotes, a value that is not what the option takes, or a needed one left out. */
function hfOptions(command, words) {
  const known = HF_OPTIONS[command];
  const given = {};
  for (let i = 0; i < words.length; i++) {
    const { text, quoted } = words[i];
    const option = quoted || !Object.hasOwn(known, text) ? null : known[text];
    if (option === null || Object.hasOwn(given, option.key)) return null;
    if (option.value === null) {
      given[option.key] = true;
      continue;
    }
    const value = words[++i]?.text;
    if (typeof value !== "string" || value === "") return null;
    if (option.value instanceof RegExp ? !option.value.test(value) : Array.isArray(option.value) ? !option.value.includes(value) : value.startsWith("-") || value.includes("\0")) return null;
    given[option.key] = value;
  }
  return HF_NEEDS[command].every((key) => Object.hasOwn(given, key)) ? given : null;
}

/** Whether a render's output `output`, as it was written, run in `cwd` (real), is a new or plain `.mp4` file directly inside `into`
    (real): judged by its real path, never by its letters (a project's name may hold an apostrophe or a bracket, and nothing here goes
    through a shell); no `..` in it; not one of Studio's own names; and neither a folder nor a link there already. HyperFrames 0.8.139
    renders into a staging folder of its own beside the output and renames the file over the name: whatever is there (a folder, a file,
    a link) is first renamed into that staging folder and deleted with it, no link followed. Serving only a new or plain file is stricter
    than that needs, so that a render Studio runs never deletes a folder of the worker's (E3). */
function outputInto(output, cwd, into, roots) {
  if (output.split("/").includes("..") || !/\.mp4$/.test(output)) return false;
  const path = isAbsolute(output) ? output : join(cwd, output);
  const real = realOf(path);
  if (real === null || dirname(real) !== into || studioOwn(roots.project, real)) return false;
  try {
    const there = lstatSync(path);
    return there.isFile();
  } catch (e) {
    return e.code === "ENOENT";
  }
}

/** cutout.py's one call (Reel Kit 1.2.0's pipeline/cutout.py), word for word: the speaker cut out of the J-cut picture into
    `assets/subject.webm`, run in the edit's own folder. The only background removal Studio runs (Jason, 2026-12-02: "Build it, after
    this merge"), and it runs it under a profile of its own (reel-kit-profile.js cutoutProfile). */
export const CUTOUT_WORDS = Object.freeze(["remove-background", "assets/aroll.mp4", "-o", "assets/subject.webm", "--quality", "best"]);

/** Whether a path (no link followed) is a plain file with no second name (a hard link is a plain file to a sandbox, and its bytes may
    be another file's), or nothing at all when `absent` allows it. */
function soleFile(path, absent = false) {
  try {
    const at = lstatSync(path);
    return at.isFile() && at.nlink === 1;
  } catch (e) {
    return absent && e.code === "ENOENT";
  }
}

/** Why the background removal `words` run in `cwd` (real) may NOT be run, as a fixed word, or "" when it may: "cutout" when it is not
    cutout.py's (exactly CUTOUT_WORDS, in an edit's own folder, never a style job's), and "cutoutFiles" when it is but the cut's files
    are not as they must be (M6: cutout.py asks without looking): its assets/ a folder of its own there (no link), its aroll.mp4 a plain
    file of one name (no link, no hard link), and its subject.webm a plain file of one name or not there yet (HyperFrames writes it
    beside, then renames it over the name: never a folder or a link there). */
function cutoutWhy(words, cwd, roots) {
  if (words.length !== CUTOUT_WORDS.length || words.some((word, i) => word.quoted || word.text !== CUTOUT_WORDS[i])) return "cutout";
  if (roots.style || cwd !== roots.project) return "cutout";
  const assets = join(roots.project, "assets");
  try {
    if (!lstatSync(assets).isDirectory()) return "cutoutFiles";
  } catch {
    return "cutoutFiles";
  }
  return soleFile(join(assets, "aroll.mp4")) && soleFile(join(assets, "subject.webm"), true) ? "" : "cutoutFiles";
}

/** The one output a pass of layer-explode's film may name when HyperFrames runs in the folder at the real path `real`: Reel Kit's
    prerender.py runs each pass in `<project>/work/fx/<id>/passes/p<k>/` and writes its frames into `passes/o<k>/`, <id> a folder named
    after layer-explode, k 0 to 99. null for any other folder, and in a style job. */
function passOutput(roots, real) {
  if (roots.project === null || real === null || roots.style) return null;
  const parts = relative(roots.project, real).split(sep);
  if (parts.length !== 5 || parts[0] !== "work" || parts[1] !== "fx" || effectOf(parts[2]) !== "layer-explode" || parts[3] !== "passes") return null;
  const k = /^p(0|[1-9]\d?)$/.exec(parts[4])?.[1];
  return k === undefined ? null : join(roots.project, "work", "fx", parts[2], "passes", `o${k}`);
}

/** Whether `output`, as it was written, is the whole path of `folder` (real), and nothing is there. HyperFrames 0.8.139 stages a png
    sequence in a sibling folder of its own (`passes/.o<k>.hf-transaction-XXXXXX/o<k>/`) and swaps it in: whatever is at the output (a
    folder, a file, a link to something that is there) is renamed into that staging folder and deleted with it, no link followed, and a
    link to nothing makes the rename fail. Beside the output it also makes and removes `work-<job id>-XXXXXX`, and at its start deletes
    any folder there that looks like an abandoned render's (`work-<uuid>-XXXXXX`, `hf-render-XXXXXX` or `.<name>.hf-transaction-XXXXXX`,
    with an owner.json naming a pid that is gone): all in passes/, inside the project. Only a new output is served, stricter than that
    needs, so that a render Studio runs never replaces or deletes what is there (E3). */
function newFolder(output, folder) {
  if (realOf(output) !== folder) return false;
  try {
    lstatSync(output);
    return false;
  } catch (e) {
    return e.code === "ENOENT";
  }
}

/** The one table for HyperFrames, the hook's (the worker's own command) and Studio's (what the worker's npx asks, for the worker and for
    Reel Kit's Python alike: hfDecision): why it may NOT be run with `words` (what follows `npx -y hyperframes@<pin>`: its command first)
    in the folder `cwd` (real), as a fixed word, or "" when it may. Exactly the shapes Reel Kit makes:
    - `check` and `lint`, with no other word, and `snapshot --at <times> [--no-end] --describe false`, in the project's public/, a card's
      or an effect's folder, an effect's sandbox's public/, or (a style job) a board's work folder: "folder" otherwise;
    - `render [-q draft|looks|delivery] [--quiet] [-w <1-24>] -o <file>.mp4`, for a card (run under its folder in cards/, the output
      directly in that card's own folder) or an effect's clip (run in its sandbox's clip/, the output directly in that sandbox's
      clips/): "folder" for any other folder, the video's own public/ and a link to it among them (Studio renders the video, Task 14),
      "output" for any other output;
    - `render --format png-sequence [--quiet] [-w <1-24>] -o <folder>`, for a pass of layer-explode's film alone (passOutput: run in
      its passes/p<k>/, its frames into a new passes/o<k>/, whole path): the format nowhere else ("folder" anywhere else, E2), and nothing else there ("words" for
      other words, "output" for any other output). The table judges folders, never what they hold: a card's or a pass's folder that
      holds a copy of the video's composition renders the video. That the worker never renders the video itself is held by its prompt
      (WORKER.md) and by Studio's review of the cards, not by this table;
    - "words" for anything else after a command it knows: no folder or file named on its own (HyperFrames takes one as the project to
      work on, so the video could be rendered from a card's folder), no other option;
    - `remove-background` only as cutout.py asks for it (CUTOUT_WORDS, cutoutWhy), and "cutout" for any other (board.py's frame, an
      effect's own script's), "cutoutFiles" for cutout.py's own before the cut's files are there as they must be, and "browser" for
      `browser` (an effect's own script asking where the browser is, to start it itself): each refused in its own plain line;
    - "command" for every other command (publish, cloud, lambda, cloudrun, auth, preview, open, …).
    For Studio's final render alone (`roots.final`, the render's own name, which only hfDecision takes, from the context Studio's render
    gives its broker: never the hook, whose context is its own command line), the table is finalWhy's, and nothing above applies. */
function hfWhy(words, cwd, roots) {
  if (roots.final !== undefined) return finalWhy(words, cwd, roots);
  const [command, ...rest] = words;
  if (command === undefined || command.quoted) return "command";
  if (command.text === "remove-background") return cutoutWhy(words, cwd, roots);
  if (command.text === "browser") return "browser";
  if (!Object.hasOwn(HF_OPTIONS, command.text)) return "command";
  const given = hfOptions(command.text, rest);
  if (given === null) return "words";
  if (command.text !== "render") return checkFolder(roots, cwd) ? "" : "folder";
  const pass = passOutput(roots, cwd);
  if (pass !== null) return given.format === undefined || given.quality !== undefined ? "words" : newFolder(given.output, pass) ? "" : "output";
  // The format is served in a pass's folder alone: asked for anywhere else, the folder is what is wrong (E2).
  if (given.format !== undefined) return "folder";
  const card = below(roots.cards, cwd) ? join(roots.cards, relative(roots.cards, cwd).split(sep)[0]) : null;
  const into = card ?? (sandboxOf(roots, cwd, "clip") === null ? null : join(sandboxOf(roots, cwd, "clip"), "clips"));
  if (into === null) return "folder";
  return outputInto(given.output, cwd, into, roots) ? "" : "output";
}

/** The final render's own name, as Studio's render gives it (reel-kit-render.js: `<slug>-v<n>`): letters, digits, `-` and `_`. */
const FINAL_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

/** Whether the final render's output `output`, as render.py wrote it, run in the copy's public/ (`cwd`, real), is exactly
    `../renders/<the render's name>.mp4`, letter for letter, and is, by its real path, a new or plain file directly in the copy's own
    renders/: never through a link (renders/ or the file), never over a folder. */
function finalOutput(output, cwd, roots) {
  const name = `${roots.final}.mp4`;
  if (output !== `../renders/${name}`) return false;
  const path = join(dirname(cwd), "renders", name);
  const real = realOf(path);
  if (real === null || real !== join(roots.project, "renders", name)) return false;
  try {
    return lstatSync(path).isFile();
  } catch (e) {
    return e.code === "ENOENT";
  }
}

/** The table of Studio's final render (reel-kit-render.js: Reel Kit's render.py, run with no network, asks Studio for its HyperFrames
    calls as the worker does), why it may NOT be run, or "": exactly the two calls render.py makes, in the render's copy's own public/
    (`roots.public`, the copy's), and nothing wider:
    - `check`, with no other word;
    - `render -q delivery --quiet -o ../renders/<the render's name>.mp4` (in any order, the long spellings too), its output a new or
      plain file directly in the copy's own renders/ (finalOutput): no `-w`, no other quality, no other output.
    "command" for any other command (lint, snapshot, the cutout among them), "words" for other words, "folder" for any other folder (a
    card's in the copy among them), "output" for any other output. */
function finalWhy(words, cwd, roots) {
  const [command, ...rest] = words;
  if (command === undefined || command.quoted || (command.text !== "check" && command.text !== "render")) return "command";
  const given = hfOptions(command.text, rest);
  if (given === null) return "words";
  if (cwd !== roots.public) return "folder";
  if (command.text === "check") return "";
  if (Object.keys(given).sort().join(" ") !== "output quality quiet" || given.quality !== "delivery") return "words";
  return finalOutput(given.output, cwd, roots) ? "" : "output";
}

/** The hook's answer to Reel Kit's Python running `script`, a whole path under the project's fx/ as Studio spells the project, with the
    words `rest`, run in `cwd` (real): the script one EFFECT_SCRIPTS lists for the library effect its folder is named after, directly in
    that folder, spelled as itself (its real path that same path under the real project, so no `.`, `..`, `//` or link on the way, and
    a plain file there); no word asking for room-doors' capture; and every word that could name a file inside the project
    (wordsStayIn), as for a pipeline script. True, false, or the line it is told (EFFECT_REFUSALS): an effect that stays out is told
    why, whatever its folder is called after. */
function effectAnswer(script, rest, cwd, ctx, roots) {
  const [folder, file] = script.slice(ctx.project.length + "/fx/".length).split("/");
  const effect = effectOf(folder);
  if (effect === null) return EFFECT_REFUSALS.name;
  if (Object.hasOwn(EFFECTS_OUT, effect)) return EFFECT_WITHOUT[effect] ?? EFFECT_REFUSALS[EFFECTS_OUT[effect]];
  if (!EFFECT_SCRIPTS[effect].includes(file)) return EFFECT_REFUSALS.name;
  const path = join(roots.fx, folder, file);
  if (realOf(script) !== path || !plainFile(path)) return EFFECT_REFUSALS.name;
  if (rest.some(({ text }) => captures(text))) return EFFECT_REFUSALS.capture;
  // layer-explode's scripts keep their passes in work/fx/<id>/passes/, and Studio serves a pass only in a folder named after
  // layer-explode (passOutput): an id that is not the folder's own name is refused here, in its own line, never three passes later (E2).
  if (effect === "layer-explode" && layerPositionals(rest).slice(1).some((word) => word !== folder)) return EFFECT_REFUSALS.id;
  return wordsStayIn(rest, cwd, [roots.project], roots.project);
}

/** Whether `path` is a plain file, no link followed. */
const plainFile = (path) => {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
};

/** The hook's answer to a Bash command run in `cwd`, by the table. */
function bashAnswer(command, cwd, ctx, roots) {
  const words = commandWords(command);
  if (!words) return false;
  const cwdReal = typeof cwd === "string" ? realOf(cwd) : null;
  if (!within(roots.project, cwdReal)) return false;
  const p = WORKER_TOOLS(ctx).programs;
  const [first] = words;
  // The worker never changes folder (NAME_THE_FOLDER).
  if (spelled(first, "cd", false)) return NAME_THE_FOLDER;
  if (spelled(first, CP, false)) return copyAnswer(words, cwdReal, roots);
  if (!first.quoted) return false;
  if (first.text === p.python && roots.style) {
    // A style job: style.py (Studio's offline wrapper of it) on the copy's style.json, or board.py with --pack the copy's style/, exactly, and nothing else.
    const pack = join(ctx.project, "style");
    if (!below(roots.project, realOf(pack))) return false;
    if (spelled(words[1], p.style, true)) return words.length === 3 && spelled(words[2], join(pack, "style.json"), true);
    if (spelled(words[1], p.board, true)) return words.length === 4 && spelled(words[2], "--pack", false) && spelled(words[3], pack, true);
    return false;
  }
  if (first.text === p.python) {
    const script = words[1];
    if (script && script.quoted && script.text.startsWith(`${ctx.project}/fx/`)) return effectAnswer(script.text, words.slice(2), cwdReal, ctx, roots);
    const name = script && script.quoted ? WORKER_SCRIPTS.find((n) => p.script(n) === script.text) : undefined;
    return name !== undefined && spelled(words[2], ctx.project, true) && wordsStayIn(words.slice(3), cwdReal, [roots.project], roots.project);
  }
  if (first.text === p.ffmpeg) return protocolsKept(words.slice(1), true) && wordsStayIn(words.slice(1), cwdReal, [roots.project], roots.project);
  if (first.text === p.ffprobe) return protocolsKept(words.slice(1), false) && wordsStayIn(words.slice(1), cwdReal, [roots.project, roots.kit], roots.project);
  if (first.text === p.npx) {
    // A HyperFrames call of the worker's own names its folder, and is judged by the same table against that folder, by its real
    // path, never against the folder the shell is in. Without one it is refused wherever the shell is.
    if (!spelled(words[1], HF_IN, false)) return NAME_THE_FOLDER;
    const named = words[2];
    if (named === undefined || !named.quoted || !isAbsolute(named.text)) return false;
    if (!spelled(words[3], HF_WORDS[0], false) || !spelled(words[4], HF_WORDS[1], false)) return false;
    // The folder is named as itself, as the allow rules name it: under the project as Studio spells it, with no `.`, `..`, `//` or `/`
    // at its end, in its own letters, and with no link on the way from the project to it.
    const to = realOf(named.text);
    const rest = named.text.slice(ctx.project.length + 1);
    if (named.text !== resolve(named.text) || !named.text.startsWith(`${ctx.project}/`) || to !== join(roots.project, rest)) return NAME_THE_FOLDER;
    return inFolder(roots, to) && hfWhy(words.slice(5), to, roots) === "";
  }
  return false;
}

// --- The decision ---

/** The keys each tool's input may hold: a key Claude Code adds later is refused until it is looked at. */
const KEYS = {
  Read: ["file_path", "offset", "limit", "pages", "allow_large"],
  Write: ["file_path", "content"],
  Edit: ["file_path", "old_string", "new_string", "replace_all"],
  Glob: ["pattern", "path"],
  Grep: ["pattern", "path", "glob", "output_mode", "-B", "-A", "-C", "context", "-n", "-i", "-o", "type", "head_limit", "offset", "multiline"],
  Bash: ["command", "description", "timeout", "run_in_background"],
  Agent: ["description", "prompt", "subagent_type", "run_in_background", "effort"]
};
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const onlyKeys = (tool, input) => Object.keys(input).every((key) => KEYS[tool].includes(key) && input[key] !== undefined);

/** Whether the call `input` (as Claude Code hands it to a PreToolUse hook: `tool_name`, `tool_input`, `cwd`, and for a helper agent's call
    its `agent_id` and `agent_type`, which change nothing) is one the table allows: true, false, or the reason a refusal says when it is
    not the usual one. */
function allows(input, ctx) {
  if (!isObject(input) || !isObject(input.tool_input)) return false;
  const tool = input.tool_name;
  const args = input.tool_input;
  if (!Object.hasOwn(KEYS, tool) || !onlyKeys(tool, args)) return false;
  const roots = rootsOf(ctx);
  if (roots.project === null || roots.kit === null) return false;
  switch (tool) {
    case "Read": {
      const real = realOf(args.file_path);
      return roots.readable.some((root) => within(root, real));
    }
    case "Write":
    case "Edit": {
      const real = realOf(args.file_path);
      return within(roots.project, real) && !studioOwn(roots.project, real);
    }
    case "Glob":
    case "Grep": {
      const where = realOf(args.path ?? input.cwd);
      const patterns = tool === "Glob" ? [args.pattern] : args.glob === undefined ? [] : [args.glob];
      if (tool === "Grep" && typeof args.pattern !== "string") return false;
      if (!roots.readable.some((root) => within(root, where))) return false;
      return patterns.every(tamePattern) || (patterns.every((pattern) => typeof pattern === "string") ? PATTERN_RELATIVE : false);
    }
    case "Bash":
      return typeof args.command === "string" && (args.run_in_background === undefined || args.run_in_background === false)
        && bashAnswer(args.command, input.cwd, ctx, roots);
    case "Agent":
      if (args.subagent_type !== "general-purpose" || typeof args.prompt !== "string") return false;
      // Claude Code runs an agent given no run_in_background in the background: the foreground is said outright.
      return args.run_in_background === false ? true : FOREGROUND;
    default:
      return false;
  }
}

/** The hook's answer to a tool call: `{ decision: "pass" }` when the table allows it (the hook then says nothing, and the permission lists,
    which allow the same, decide, or for a sandboxed Bash command none of whose words holds an `=` Claude Code allows it itself unless it calls the command
    too complex, A1, ODD_SPACE, RANGE),
    or `{ decision: "deny", reason }`. `ctx` is `{ project, kit, rkHome, bin }`, as WORKER_TOOLS takes it.
    Anything it cannot judge is refused. */
export function workerDecision(input, ctx) {
  try {
    const said = allows(input, ctx);
    return said === true ? { decision: "pass", reason: "" } : { decision: "deny", reason: typeof said === "string" ? said : REFUSED };
  } catch {
    return { decision: "deny", reason: REFUSED };
  }
}

// --- What Studio runs of HyperFrames for the worker ---

/** What a refused HyperFrames request is told. */
export const HF_REFUSED = "Studio's Reel Kit worker does not run HyperFrames that way: only what tool/reel-kit/WORKER.md lists, inside this project.";
/** What each refusal with a reason of its own is told, one fixed line each. */
const HF_REFUSALS = Object.freeze({
  cutout: "Studio's Reel Kit worker runs HyperFrames' background removal only as cutout.py asks for it, in the edit's own folder: no other cutout is made here.",
  cutoutMissing: "Studio's Reel Kit worker can't make the cutout yet: it isn't set up on this Mac, and Reel Kit's install sets it up. Ask Jason.",
  cutoutFiles: "Studio's Reel Kit worker makes the cutout only from the cut in assets/: aroll.mp4 a plain file of its own (run cut.py first), and subject.webm a plain file or not there yet.",
  browser: "Studio's Reel Kit worker has no browser to hand to a script: an effect whose own script starts a browser can't be made here."
});
/** The one line the worker puts on the storyboard, in `NEEDS` on p01, when it built an edit with nothing that needs the matte
    (nothing behind the head; in a showcase edit no room and no effect that reads subject.webm) because the cutout could not be made
    (cutout-serve-1, Jason's "Go on without it"): "missing" when work/cutout.log ends with cutoutMissing's line, "unfinished" for any
    other end (refused, failed, stopped for time, or not there when the rest of build was done). WORKER.md quotes both word for word;
    `reelkit status` says them as every NEEDS line, and opens no from-you/ for them, as they ask for nothing to send. */
export const CUTOUT_LEFT_OUT = Object.freeze({
  missing: "Nothing in this edit goes behind you or needs you cut out of the picture: cutting you out isn't set up on this Mac yet. Ask Jason; there's nothing to send.",
  unfinished: "Nothing in this edit goes behind you or needs you cut out of the picture: cutting you out didn't finish on this Mac. Ask Jason; there's nothing to send."
});
/** The one line a refused request is told, by the table's reason `why`. */
export const hfRefusal = (why) => (typeof why === "string" && Object.hasOwn(HF_REFUSALS, why) ? HF_REFUSALS[why] : HF_REFUSED);
/** What the log says of each reason. */
const HF_WHYS = Object.freeze({
  command: "not a command Studio runs", folder: "not in a folder it may run in", words: "not with those words", output: "its output is not where it may write",
  cutout: "not the cutout cutout.py asks for", cutoutMissing: "the cutout is not set up on this Mac", browser: "no browser is handed to a script",
  cutoutFiles: "the cut is not there yet, or its files are not plain ones",
  request: "it was not a request Studio reads"
});
/** HyperFrames 0.8.139's commands, by name: the only words of a request a log may hold. */
const HF_NAMES = Object.freeze(["check", "lint", "snapshot", "render", "remove-background", "browser", "init", "add", "catalog", "media-use", "play", "present", "preview",
  "publish", "open", "catch-up", "beats", "normalize-audio", "inspect", "keyframes", "layout", "info", "compositions", "timeline", "history", "benchmark", "transcribe",
  "usage", "models", "tts", "docs", "doctor", "clean", "upgrade", "skills", "feedback", "telemetry", "events", "validate", "media-treatment", "grade-compare", "compare",
  "capture", "lambda", "cloudrun", "cloud", "auth", "figma"]);
/** What a log says of a refused request with the words `args`, for the table's reason `why`: the reason in fixed words, and its command
    by name only when HyperFrames has a command of that name. Never the request's own bytes: they are written by code inside the
    worker's sandbox. */
export function hfSaid(args, why) {
  const command = Array.isArray(args) && typeof args[0] === "string" && HF_NAMES.includes(args[0]) ? args[0] : "another command";
  return `${command}, ${typeof why === "string" && Object.hasOwn(HF_WHYS, why) ? HF_WHYS[why] : HF_WHYS.request}`;
}
/** The most words a request may hold. */
const HF_WORDS_MOST = 200;

/** Studio's answer to a request for HyperFrames from its Reel Kit worker (reel-kit-hf.js: the worker's npx starts nothing itself, since
    HyperFrames' Chrome can't run in the worker's sandbox; RK21, option 1), by the hook's own table (hfWhy): `request` is `{ cwd, args }`,
    the folder the npx was run in and its words after `-y hyperframes@<pin>`, both written by code inside the worker's sandbox, so
    nothing in them is believed: the folder is judged by its real path and must be there, inside the project, and every word by the
    table. `{ decision: "run", cwd, cutout, why: "", reason: "" }`, `cwd` the real folder to run it in and `cutout` true for cutout.py's
    background removal (run under the cutout's own profile and home), or `{ decision: "refuse", cwd: null, cutout: false, why, reason }`,
    `why` the table's fixed word ("request" for one that is no request at all) and `reason` the one line it is told (hfRefusal). `ctx` is
    `{ project, kit, rkHome, bin }`, as WORKER_TOOLS takes it, and, for Studio's final render alone, `final`: the render's own name,
    `project` its copy, and the table finalWhy's (a `final` that is no such name refuses everything). Anything it cannot judge is
    refused. */
export function hfDecision(request, ctx) {
  const refuse = (why) => ({ decision: "refuse", cwd: null, cutout: false, why, reason: hfRefusal(why) });
  try {
    if (!isObject(request) || typeof request.cwd !== "string" || !Array.isArray(request.args)) return refuse("request");
    const { args } = request;
    if (args.length === 0 || args.length > HF_WORDS_MOST || args.some((word) => typeof word !== "string" || /\p{Cc}/u.test(word))) return refuse("request");
    const final = ctx?.final;
    if (final !== undefined && (typeof final !== "string" || !FINAL_NAME.test(final))) return refuse("request");
    const roots = { ...rootsOf(ctx), final };
    if (roots.project === null || roots.kit === null) return refuse("request");
    const cwd = realOf(request.cwd);
    if (!within(roots.project, cwd) || !isFolder(cwd)) return refuse("folder");
    const why = hfWhy(args.map((text) => ({ text, quoted: false })), cwd, roots);
    return why === "" ? { decision: "run", cwd, cutout: args[0] === CUTOUT_WORDS[0], why: "", reason: "" } : refuse(why);
  } catch {
    return refuse("request");
  }
}

// --- How claude is started ---

/** REEL_KIT_HOME's folders the worker's commands may read: its Pythons, tools, models, GSAP, the style, her effects and cards, and the
    faster-whisper model. Never its trials/ (a key lives there) or another run's tmp/. */
const HOME_READS = Object.freeze([".venv", ".venv-mp", "tools", "models", "vendor", "style", "fx", "cards", "hf"]);

/** What every user may read outside the home and no command of the worker's needs: macOS's per-user temp and cache folders, other
    disks, and the folder every user shares (worker-reads-outside-home; Jason closed it, 2 December). Only the worker's own sandbox
    denies them: the profiles built from its lists leave them out (reel-kit-profile.js). */
export const OUTSIDE_HOME_READS = Object.freeze(["/private/var/folders", "/Volumes", "/Users/Shared"]);

/** Claude Code's OS sandbox around every command the worker or its helpers run: on, or the run does not start (failIfUnavailable), with no
    command let out of it (allowUnsandboxedCommands false, so `dangerouslyDisableSandbox` does nothing; the hook refuses it too), and
    Studio's guard hook and this sandbox as the gate for every command in it no word of which holds an `=`, once Claude Code's own
    too-complex checks pass it (ODD_SPACE, RANGE: they refuse a command unless an exact allow rule names it) (autoAllowBashIfSandboxed
    true, Jason's A1, F1: with it false, Claude Code 2.1.334's own cp checks refuse every flag and every source outside the project
    before the allow list, as they still do for a command with such a word, so the names Studio makes hold no `=`, R3-1); no
    network at all (every domain denied, and no proxy port, so nothing is let through one); writes only in the project, the run's own
    temp folder (`tmp`) and, given, the run's folder for Claude Code's temp files (`claudeTmp`, reel-kit-worker.js freshClaudeTmp: short
    enough that Claude Code keeps its own temp folder for each command in it, and never gives the command the folder every Claude Code
    process of this user shares as a place it may write, RK7-7), and never Studio's own names (OWN_NAMES) at the project's top, in its
    public/ or at the top of either temp folder, in both spellings (the Edit() deny rules hold them at any depth below every writable
    place; seatbelt matches a name in any case on the Mac's disk). The shared folder can't be denied a write here as well: `claudeTmp`
    lies in it, where her chat's commands are kept from reading it (places.js gatedPlaces). Reads are an allowlist inside the home: the whole home is denied (both spellings, and
    Claude Code's own home when BRIMM_VIDEO_HOME gives Studio another), with the gated places (places.js gatedPlaces, for this Mac's
    `facts`: settings.js factsOf), the checkout, the worker settings' folder and her folder, as her folder's open lock has them (studio.js
    openSettingsOf), and outside the home OUTSIDE_HOME_READS; and only these are let back in, as the open lock's allowRead carves out of its denyRead: the project, the run's temp
    folder (and `claudeTmp`), the kit, Reel Kit's own HyperFrames, HyperFrames' Chrome (~/.cache/hyperframes/chrome alone: its history/ holds every
    HyperFrames project on the Mac; fonts/ and background-removal/ were not needed in RK21's first run), REEL_KIT_HOME's HOME_READS and the places
    Bash itself needs (places.js bashNeeds), but for the shared temp folder's subfolder for the project when `claudeTmp` is given: Claude
    Code's temp files are not there then. The app's credentials (environment.json's deny list) are taken from every command, as the
    open lock takes them. HyperFrames' headless Chrome can't run inside it (RK21's first run), and it is not widened for it: no
    `excludedCommands`, no `allowLocalBinding`, no `allowMachLookup`. Studio runs HyperFrames itself (reel-kit-hf.js), and the profile it
    runs it in reads these same lists (reel-kit-profile.js), which is why HyperFrames' places stay readable here. */
export function workerSandbox({ checkout, project, kit, rkHome, facts, tmp, claudeTmp }) {
  if (!facts || typeof facts.home !== "string" || typeof facts.root !== "string") throw new Error("workerSandbox: this Mac's facts (settings.js factsOf) are needed");
  if (typeof tmp !== "string" || !isAbsolute(tmp)) throw new Error("workerSandbox: tmp must be a whole path");
  if (claudeTmp !== undefined && (typeof claudeTmp !== "string" || !isAbsolute(claudeTmp))) throw new Error("workerSandbox: claudeTmp must be a whole path");
  const both = (path) => bothSpellings(placeOf(path));
  const homes = [...new Set([facts.home, facts.claudeHome ?? facts.home])];
  const own = [checkout, join(facts.home, "Library", "Application Support", "BRIMM Video", "reel-kit-worker"), studioFolder(facts.home)];
  const temps = claudeTmp === undefined ? [tmp] : [tmp, claudeTmp];
  const ownWrites = [...both(project).flatMap((root) => [root, join(root, "public")]), ...temps.flatMap(both)].flatMap((dir) => OWN_NAMES.flatMap((name) => cases(name).map((spelt) => join(dir, spelt))));
  const shared = placeOf(join(facts.tmp ?? "/private/tmp", `claude-${facts.uid}`));
  const needs = bashNeeds({ ...facts, folder: project }).filter((path) => claudeTmp === undefined || !(path === shared || path.startsWith(`${shared}/`)));
  return {
    enabled: true,
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
    // Studio's guard hook and the macOS sandbox are the gate for every command in it, not the allow list (F1, Jason's A1, 2 December,
    // reversing E6's value): with it false, Claude Code 2.1.334's own cp checks refuse every flag and every source outside the project
    // before the allow list, so no library card or effect could be copied in as WORKER.md says. It auto-allows a command only when no
    // word of it holds an `=` (one starting with `-` aside), and judges any other as with the setting false: the names Studio makes hold
    // no `=` (R3-1). Set, never left to 2.1.334's default, which comes from a flag of its own server's.
    autoAllowBashIfSandboxed: true,
    network: { deniedDomains: ["*"] },
    filesystem: {
      allowWrite: [placeOf(project), ...temps.map(placeOf)],
      denyWrite: ownWrites,
      denyRead: [...homes.flatMap(both), ...gatedPlaces(facts).flatMap((place) => bothSpellings(place.path)), ...own.flatMap(both), ...OUTSIDE_HOME_READS.flatMap(bothSpellings)],
      allowRead: [
        placeOf(project), ...temps.map(placeOf), placeOf(kit), placeOf(hfDir(facts.home)), placeOf(join(facts.home, ".cache", "hyperframes", "chrome")),
        ...HOME_READS.map((name) => placeOf(join(rkHome, name))), ...needs
      ]
    },
    credentials: { envVars: ENVIRONMENT.deny.map((name) => ({ name, mode: "deny" })) }
  };
}

/** The worker's settings file, as Studio writes it outside the project (reel-kit-worker.js settingsFileOf), where the worker cannot rewrite
    it: the PreToolUse hook in exec form (no shell: each path one argument as it is), blocking the call when it cannot run (onFailure, as her
    folder's guard: studio.js settingsOf); the permission lists of WORKER_TOOLS in the mode that refuses anything not on them without asking
    (but a sandboxed Bash command none of whose words holds an `=`, which Claude Code allows itself after the deny rules unless it calls
    the command too complex, A1, ODD_SPACE, RANGE);
    the bypass and auto modes off; Claude Code's /feedback and its transcript-share survey off; the helper agents on the worker's model;
    memory, dreams and skills' shell off; hooks said to be on; and every command in Claude Code's sandbox (workerSandbox). Only keys Claude Code knows: in `-p` a settings file that fails its check is
    passed over without a word; the allow rules are only here (workerArgs gives only the deny list's bare tool names), so nothing is allowed then. */
export function workerSettings({ checkout, node, project, kit, rkHome, bin, facts, tmp, claudeTmp }) {
  const { allowed, disallowed } = WORKER_TOOLS({ project, kit, rkHome, bin, tmp, claudeTmp });
  return {
    sandbox: workerSandbox({ checkout, project, kit, rkHome, facts, tmp, claudeTmp }),
    permissions: { defaultMode: "dontAsk", allow: allowed, deny: disallowed, disableBypassPermissionsMode: "disable", disableAutoMode: "disable" },
    env: { DISABLE_FEEDBACK_COMMAND: "1", CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1", CLAUDE_CODE_SUBAGENT_MODEL: WORKER_MODEL },
    autoMemoryEnabled: false,
    autoDreamEnabled: false,
    disableSkillShellExecution: true,
    disableAllHooks: false,
    hooks: {
      PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "/bin/sh", args: [join(checkout, "tool", "reel-kit", "worker-guard.sh"), node, project, kit, rkHome, bin], onFailure: "block" }] }]
    }
  };
}

/** Whether a deny rule goes on claude's command line too: a bare tool name, with no space, comma or parenthesis in it (RK7-3). Claude Code
    2.1.334 parts each value of --disallowedTools at a space or a comma outside parentheses, and the first ")" ends the parentheses, so a
    rule with a path in it came apart there (an episode's folder is "<day> <name> (<Mac>)") and each later word of the path became a rule of
    its own: one that is a tool's name, as "Read" in "How to Read your P&L", took that tool from the worker. The settings file holds every
    rule, whole (workerSettings: permissions.deny, where one string is one rule), as Claude Code's own warning for such a list says to. */
const bareRule = (rule) => !/[\s,()]/.test(rule);

/** What `claude` is run with for the worker (Decision 4): it prints and stops, on the worker's model, in the mode that refuses anything not
    allowed without asking, with no MCP server, no skill or slash command, no setting source but its own settings file (`--setting-sources ""`
    keeps out the user's, the project's and the local settings; `--settings` is loaded beside them, checked against `claude --help` 2.1.318),
    and its stream of events as JSON lines. `session` names a new session (`--session-id`, so it is known before the first event); `resume`
    carries on an earlier one (`--resume`). The deny list's bare tool names last, each one argument of its own (bareRule): every rule with a
    path in it is the settings file's alone (RK7-3). No allow list: the allow rules live only in the settings file, beside its sandbox and
    hook, so a settings file Claude Code passes over in `-p` leaves dontAsk with nothing allowed (the job ends unfinished) rather than the
    allow rules without the sandbox. The prompt goes in on standard input. */
export function workerArgs({ settingsFile, disallowed, session, resume }) {
  return [
    "-p", "--model", WORKER_MODEL, "--permission-mode", "dontAsk", "--strict-mcp-config", "--disable-slash-commands", "--setting-sources", "",
    "--settings", settingsFile, "--output-format", "stream-json", "--verbose",
    ...(resume ? ["--resume", resume] : session ? ["--session-id", session] : []),
    "--tools", WORKER_OFFERED.join(","),
    "--disallowedTools", ...disallowed.filter(bareRule)
  ];
}

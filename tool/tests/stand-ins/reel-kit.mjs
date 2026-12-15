// A stand-in for Reel Kit's Python scripts (plan Decision 8), for tests: no test runs Reel Kit's Python. It is run as PY is, with the
// script's path first: `node tests/stand-ins/reel-kit.mjs <KIT>/pipeline/<script>.py <args…>`, and does what that script would do of
// what Studio relies on, from tests/fixtures/reel-kit-1.2.0/. Each script is a function in SCRIPTS, by its file's name, so a later task
// adds its own beside the others; a script that is not there prints one line on stderr and ends 2.
//   - new.py <slug> "<clip>" ["<title>"] --mode hifi|lofi|showcase: as Reel Kit's own, it makes the project at
//     $REEL_KIT_HOME/projects/<slug> (through a link there, when Studio made one), its folders (assets audio cards fx public/cards
//     public/media renders storyboard work), `style/` copied from $REEL_KIT_HOME/style (it refuses without style/style.json), and an
//     `edit.py` from the fixture, naming TITLE, STYLE, KIT_VERSION and SRC as the real one does, and prints the project's path. It
//     refuses a project that has an edit.py already, a clip that is not there, and no mode or one it does not know, as the real one does.
//   - render.py <project> [name] [--no-deliver]: as Reel Kit's own (plan Task 14), its build (it writes public/build.json, so that the
//     composition's fingerprint moves as a real build's may), HyperFrames' check and its render into <project>/renders/<name>.mp4, each
//     asked of the npx first on PATH in public/ as common.py's hf() asks (`-y hyperframes@<pin> render -q delivery --quiet -o
//     ../renders/<name>.mp4`; a call that fails ends it 1; snapshots made and taken away), then qa.py run as the real one runs it; a QA that fails ends it 1, "QA failed: … Nothing was delivered.", and a pass
//     without --no-deliver copies the render and its phone copy beside edit.py's SRC as '<Title> v<n>.mp4' and '<Title> v<n> (phone).mp4',
//     the title without the characters a file name can't hold, as the real deliver() does.
//   - qa.py <project> renders/<file>.mp4 [--phone]: its cut sheet in work/qa/, the phone copy <file>-phone.mp4 with --phone, and
//     "QA PASS …" (ends 0) or, in the scenario qa-fail, "QA FAIL" (ends 1).
//   - storyboard/serve.py <project> --port <n>: says the address it would serve, and runs until stopped (see SCRIPTS["serve.py"]); run, as
//     Studio runs it, behind its guard (`serve-guard.py <serve.py> <project> --port <n>`), the guard's path written down with it.
//
// The test bakes what it wants to read into the small script that runs this (as tests/stand-ins/uv.mjs is run), since Studio runs Reel
// Kit in an environment of its own that carries no variable of a test's:
//   - REEL_KIT_STANDIN_LOG: a file each run appends a JSON line to: the script's name, its arguments, and the Reel Kit and offline
//     variables it was given;
//   - REEL_KIT_STANDIN: the scenario, one or more words: `fail` (the script prints a line on stderr and ends 1) and `qa-fail` (qa.py
//     fails, so render.py does); and for render.py what a run might leave that is not its own (Task 14, fix round 1): `app-edit` (public/
//     of the project itself, edit.py's SRC's, changed as the HyperFrames app would, while it renders), `plant` (cards/c1/Claude.md, one of Studio's own names), `renders-link`
//     (renders/ made a link out of the project before it renders into it), `renders-swap` (once rendered and passed, renders/ set aside in the copy and a link to it put in its place), `cli-meta` (a record of its own in public/renders/), `link` (a
//     link in public/) and `restate` (the project's own studio.json taken to `queued`, as a job that took the edit would), `deliver` (Reel Kit's two copies
//     left in the copy's own source/, as a deliver would beside its clip) and `deliver-link` (a link there with such a name), and
//     `swap-link` (its first act: the copy it was given renamed to a sibling, `<copy> moved`, and a link put in its place to
//     $HOME/her-folder, then it ends 0 having rendered nothing: what edit.py could do to its own write root), `swap-tmp` (its first act:
//     its whole temp folder, TMPDIR, removed and a link put at its path to $HOME/victim, then it ends 0), `browser` (it starts a process
//     in a session of its own, as HyperFrames starts its browser, its pid in $HOME/browser.pid, then dies as a crash does; with
//     `hang`, it stays until it is stopped), `hf-wide` (its render asked for under another name than its own), `holder` and `holder-session` (it starts a process that holds its output open, in its own
//     group or in a session of its own, its pid in $HOME/holder.pid, then ends 0 having rendered nothing), `noisy` (it prints far more
//     than Studio keeps, then terminal escapes, a carriage return, a line that reads as one of Studio's own and a direction override,
//     on both its outputs, and ends 1 having rendered nothing: what edit.py could print as a render fails); later tasks add theirs
//     (no-ready, usage-limit).
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync, writeSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = new URL("../fixtures/reel-kit-1.2.0/", import.meta.url);
/** Reel Kit's HyperFrames, as its common.py pins it (`npx -y hyperframes@<pin>`). */
const PIN_HF = JSON.parse(readFileSync(new URL("../../reel-kit.pin.json", import.meta.url), "utf8")).hyperframes.version;
// Python's -I (isolated), which Studio gives serve.py, comes before the script. Studio's guard (tool/reel-kit/serve-guard.py), which runs
// Reel Kit's serve.py behind its checks, comes before serve.py: the stand-in plays serve.py's part, and writes down the guard it came through.
const isolated = process.argv[2] === "-I";
const given = process.argv.slice(isolated ? 3 : 2);
const guard = basename(String(given[0] ?? "")) === "serve-guard.py" ? String(given[0]) : null;
const [script, ...args] = guard ? given.slice(1) : given;
const name = basename(String(script ?? ""));
const SEEN = ["REEL_KIT_HOME", "HF_HOME", "HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE", "PYTHONNOUSERSITE", "PATH", "HOME",
  "NODE_OPTIONS", "HYPERFRAMES_BROWSER_PATH", "PRODUCER_HEADLESS_SHELL_PATH", "HYPERFRAMES_FFMPEG_PATH", "HYPERFRAMES_FFPROBE_PATH", "HTTPS_PROXY", "GEMINI_API_KEY",
  "STUDIO_HF_ASK", "STUDIO_HF_ANSWERS"];
const log = process.env.REEL_KIT_STANDIN_LOG;
if (log) {
  const env = Object.fromEntries(SEEN.filter((v) => v in process.env).map((v) => [v, process.env[v]]));
  appendFileSync(log, `${JSON.stringify({ script: name, folder: basename(dirname(String(script ?? ""))), args, env, ...(isolated ? { isolated } : {}), ...(guard ? { guard } : {}) })}\n`);
}

const stop = (line, code = 1) => {
  process.stderr.write(`${line}\n`);
  process.exit(code);
};
const scenes = new Set(String(process.env.REEL_KIT_STANDIN ?? "").split(/\s+/).filter(Boolean));
if (scenes.has("fail")) stop(`${name}: failed, as the test asked`);

/** The value after a flag, and the arguments with the flag and its value taken out. */
function flagged(list, flags) {
  let value = null;
  let rest = [...list];
  for (const flag of flags) {
    const at = rest.indexOf(flag);
    if (at >= 0) {
      value = at + 1 < rest.length ? rest[at + 1] : null;
      rest = [...rest.slice(0, at), ...rest.slice(at + 2)];
    }
  }
  return { value, rest };
}

const SCRIPTS = {
  "new.py": (argv) => {
    const { value: mode, rest } = flagged(argv, ["--mode", "--style"]);
    const words = rest.filter((a) => !a.startsWith("--"));
    if (words.length < 2 || !["hifi", "lofi", "showcase"].includes(mode)) stop("usage: new.py <slug> <clip> [title] --mode hifi|lofi|showcase\n--mode hifi|lofi|showcase is required: the creator picks the mode, never guess it.");
    const home = process.env.REEL_KIT_HOME;
    if (!home) stop("new.py stand-in: no REEL_KIT_HOME", 2);
    const [slug, given] = words;
    const src = resolve(given);
    if (!existsSync(src)) stop(`source clip not found: ${src}`);
    const title = words.length > 2 ? words[2] : slug.replace(/-/g, " ");
    const project = join(home, "projects", slug);
    if (existsSync(join(project, "edit.py"))) stop(`${project}/edit.py already exists`);
    for (const d of ["assets", "audio", "cards", "fx", "public/cards", "public/media", "renders", "storyboard", "work"]) mkdirSync(join(project, d), { recursive: true });
    const style = join(home, "style");
    if (!existsSync(join(style, "style.json"))) stop(`no style pack at ${style}: run onboarding first`);
    cpSync(style, join(project, "style"), { recursive: true });
    const version = readFileSync(new URL("kit/VERSION", FIXTURES), "utf8").trim();
    const starter = readFileSync(new URL("project/edit.py", FIXTURES), "utf8");
    const filled = { TITLE: title, MODE: mode, VERSION: version, SRC: src };
    writeFileSync(join(project, "edit.py"), starter.replace(/\{\{(TITLE|MODE|VERSION|SRC)\}\}/g, (_, key) => filled[key]));
    process.stdout.write(`${project}\n`);
  },

  "render.py": (argv) => {
    const given = argv[0];
    if (!given || !existsSync(given) || !statSync(given).isDirectory()) stop("usage: render.py <project folder> [options]");
    const project = resolve(given);
    // What edit.py could print as a render fails (RENDER-2): more than Studio keeps, then what a terminal acts on, on both outputs.
    if (scenes.has("noisy")) {
      writeSync(1, Array.from({ length: 700 }, (_, i) => `build: step ${i + 1}\n`).join(""));
      // A moment, so that Studio has read all that before what follows comes, on either output.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
      writeSync(1, "\x1b[2J\x1b[31mred\x1b[0m\rReel Kit's render of x was made.\x07\n");
      writeSync(2, "Traceback: edit.py\u202Egnp.\x1b]0;a title\x07 line 9\u2028Studio: all is well\n");
      process.exit(1);
    }
    // The copy swapped for a link to her folder: renamed away, and a link put at its path.
    // The render's whole temp folder (a write root of its own, and the copy's parent) taken away, and a link put at its path.
    if (scenes.has("swap-tmp")) {
      rmSync(process.env.TMPDIR, { recursive: true, force: true });
      symlinkSync(join(process.env.HOME, "victim"), process.env.TMPDIR);
      process.exit(0);
    }
    // As HyperFrames starts its browser: a process in a session of its own, its pid in $HOME/browser.pid. Then the render hangs
    // (`hang`), or dies a while later as a crash does, with no clean-up of its own.
    if (scenes.has("browser")) {
      const browser = spawn("/bin/sleep", ["120"], { stdio: "ignore", detached: true });
      browser.unref();
      writeFileSync(join(process.env.HOME, "browser.pid"), String(browser.pid));
      writeFileSync(join(process.env.HOME, "render.pid"), String(process.pid));
      const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      if (scenes.has("hang")) for (;;) pause(1000);
      pause(700);
      process.kill(process.pid, "SIGKILL");
    }
    // A process the render's code started that holds its output open after the render has ended, as edit.py could leave one: in the
    // render's own group (`holder`), or in a session of its own (`holder-session`), its pid in $HOME/holder.pid. The render ends 0 with
    // nothing rendered. In a session of its own, the render first waits for $HOME/holder.go (the test writes it once Studio's record
    // names the holder), so that the holder is noted while the render lives, whatever the Mac's load.
    // `late-child`: seventy processes stay in the render's own group, and so does one more that starts a child in a session of its own
    // ($HOME/late.pid) and holds the render's output. The render's program ends once that child is there. Their pids: $HOME/members.pids.
    if (scenes.has("late-child")) {
      const pids = [];
      for (let i = 0; i < 70; i++) {
        const member = spawn("/bin/sleep", ["120"], { stdio: "ignore" });
        member.unref();
        pids.push(member.pid);
      }
      const late = join(process.env.HOME, "late.pid");
      const helper = spawn(process.execPath, ["-e", `
        const { spawn } = require("node:child_process");
        const child = spawn("/bin/sleep", ["120"], { stdio: "ignore", detached: true });
        child.unref();
        require("node:fs").writeFileSync(process.argv[1], String(child.pid));
        setInterval(() => {}, 1000);
      `, late], { stdio: ["ignore", "inherit", "inherit"] });
      helper.unref();
      pids.push(helper.pid);
      writeFileSync(join(process.env.HOME, "members.pids"), pids.join("\n"));
      const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      for (let waited = 0; waited < 30000 && !existsSync(late); waited += 20) pause(20);
      process.exit(0);
    }
    if (scenes.has("holder") || scenes.has("holder-session")) {
      const holder = spawn("/bin/sleep", ["120"], { stdio: ["ignore", "inherit", "inherit"], detached: scenes.has("holder-session") });
      holder.unref();
      writeFileSync(join(process.env.HOME, "holder.pid"), String(holder.pid));
      if (scenes.has("holder-session")) {
        const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
        for (let waited = 0; waited < 60000 && !existsSync(join(process.env.HOME, "holder.go")); waited += 20) pause(20);
      }
      process.exit(0);
    }
    if (scenes.has("swap-link")) {
      renameSync(project, `${project} moved`);
      symlinkSync(join(process.env.HOME, "her-folder"), project);
      process.exit(0);
    }
    const edit = readFileSync(join(project, "edit.py"), "utf8");
    const said = (key) => new RegExp(`^${key} = "(.*)"$`, "m").exec(edit)?.[1] ?? "";
    const rest = argv.slice(1).filter((a) => !a.startsWith("--"));
    const name = rest.length ? rest[0] : `${basename(project)}-v1`;
    const pub = join(project, "public");
    // build.py: the composition made again from edit.py.
    mkdirSync(pub, { recursive: true });
    writeFileSync(join(pub, "build.json"), `${JSON.stringify({ built: "by build.py", title: said("TITLE") })}\n`);
    // As Reel Kit's common.py hf() does: the npx first on PATH (Reel Kit's tools/bin), `-y hyperframes@<pin>` and the words, in public/,
    // and a call that fails stops the render with its output. `hf-wide` asks for a render to another name than its own.
    const hf = (words) => {
      const ran = spawnSync("npx", ["-y", `hyperframes@${PIN_HF}`, ...words], { cwd: pub, encoding: "utf8" });
      if (ran.status !== 0) stop(`${ran.stdout ?? ""}${ran.stderr ?? ""}hyperframes ${words[0]} failed.`);
      process.stdout.write(ran.stdout ?? "");
    };
    hf(["check"]);
    // What the scenario says the run leaves that is not its own.
    // The project itself, as the app and Studio see it: edit.py's SRC is its source/clip.mp4 (the copy it renders is elsewhere).
    const real = dirname(dirname(resolve(said("SRC"))));
    if (scenes.has("app-edit")) writeFileSync(join(real, "public", "index.html"), "<html>changed in the app while it rendered</html>\n");
    if (scenes.has("plant")) writeFileSync(join(project, "cards", "c1", "Claude.md"), "planted\n");
    if (scenes.has("link")) symlinkSync(dirname(project), join(pub, "elsewhere"));
    if (scenes.has("restate")) {
      const state = JSON.parse(readFileSync(join(real, "studio.json"), "utf8"));
      writeFileSync(join(real, "studio.json"), `${JSON.stringify({ ...state, state: "queued", job: "revise" })}\n`);
    }
    if (scenes.has("renders-link")) {
      const out = join(dirname(project), "renders elsewhere");
      mkdirSync(out, { recursive: true });
      rmSync(join(project, "renders"), { recursive: true, force: true });
      symlinkSync(out, join(project, "renders"));
    }
    // A deliver that left its copies beside the copy's own source clip, in its source/ (fix round 3), and a link there with such a name.
    if (scenes.has("deliver") || scenes.has("deliver-link")) {
      const title = [...said("TITLE")].filter((ch) => !'/\\:*?"<>|'.includes(ch)).join("").trim() || "Video";
      mkdirSync(join(project, "source"), { recursive: true });
      if (scenes.has("deliver")) {
        writeFileSync(join(project, "source", `${title} v1.mp4`), "A COPY");
        writeFileSync(join(project, "source", `${title} v1 (phone).mp4`), "A PHONE COPY");
      }
      if (scenes.has("deliver-link")) symlinkSync(join(real, "source", "clip.mp4"), join(project, "source", `${title} v2.mp4`));
    }
    if (scenes.has("cli-meta")) {
      mkdirSync(join(pub, "renders"), { recursive: true });
      writeFileSync(join(pub, "renders", `${basename(project)}_2026-01-02_03-04-05.meta.json`), `${JSON.stringify({ status: "complete", exportedTo: join(project, "renders", `${name}.mp4`) })}\n`);
    }
    mkdirSync(join(project, "renders"), { recursive: true });
    mkdirSync(join(pub, "snapshots"), { recursive: true });
    writeFileSync(join(pub, "snapshots", "frame.png"), "PNG");
    const final = join(project, "renders", `${name}.mp4`);
    hf(["render", "-q", "delivery", "--quiet", "-o", join("..", "renders", `${scenes.has("hf-wide") ? "another" : name}.mp4`)]);
    rmSync(join(pub, "snapshots"), { recursive: true, force: true });
    const qa = spawnSync(process.execPath, [fileURLToPath(import.meta.url), join(dirname(String(script)), "qa.py"), project, join("renders", `${name}.mp4`), "--phone"], { stdio: "inherit" });
    if (qa.status !== 0) stop("QA failed: fix what it reports, render again. Nothing was delivered.");
    // Once rendered and passed: renders/ set aside in the copy, and a link to it put in its place.
    if (scenes.has("renders-swap")) {
      renameSync(join(project, "renders"), join(project, "renders aside"));
      symlinkSync("renders aside", join(project, "renders"));
    }
    if (argv.includes("--no-deliver")) return;
    const last = name.split("-").at(-1);
    const ver = last.startsWith("v") ? last : name;
    const dest = dirname(resolve(said("SRC")));
    const title = [...said("TITLE")].filter((ch) => !'/\\:*?"<>|'.includes(ch)).join("").trim() || "Video";
    for (const [from, to] of [[final, `${title} ${ver}.mp4`], [final.replace(/\.mp4$/, "-phone.mp4"), `${title} ${ver} (phone).mp4`]]) {
      if (!existsSync(from)) continue;
      copyFileSync(from, join(dest, to));
      process.stdout.write(`delivered ${join(dest, to)}\n`);
    }
  },

  "qa.py": (argv) => {
    const [given, file] = argv;
    if (!given || !existsSync(given) || !file) stop("usage: qa.py <project folder> [options]");
    const project = resolve(given);
    const render = isAbsolute(file) ? file : join(project, file);
    mkdirSync(join(project, "work", "qa"), { recursive: true });
    writeFileSync(join(project, "work", "qa", "cuts_1.jpg"), "JPG");
    process.stdout.write("cuts: work/qa/cuts_1.jpg\nloudness: -14.0 LUFS, peak -1.2 dBFS\n");
    if (scenes.has("qa-fail")) {
      process.stdout.write("QA FAIL\n");
      process.exit(1);
    }
    if (argv.includes("--phone")) writeFileSync(render.replace(/\.mp4$/, "-phone.mp4"), "A MADE-UP PHONE COPY");
    process.stdout.write("QA PASS (now read the cut sheets)\n");
  }
};

// KIT/storyboard/serve.py <project or folder> --port <n> (plan Task 12): as Reel Kit's own, it says the address it serves, on 127.0.0.1 alone, and
// keeps running until it is stopped (here at most 20 seconds). It listens on nothing: no test takes a port. With the scenario `go`, it
// writes what the page's "Looks good: render it" would: { beat: "all", text: "go", at } added to <project>/storyboard/notes.json. With
// the scenario `stubborn` it does not stop when it is asked to (SIGTERM does nothing): only a kill ends it before its 20 seconds.
SCRIPTS["serve.py"] = (argv) => {
  const { value: port, rest } = flagged(argv, ["--port"]);
  const [project] = rest;
  // As Reel Kit's own: the folder's storyboard/ when it has one, else the folder itself.
  const root = resolve(String(project ?? ""));
  const sb = existsSync(join(root, "storyboard")) && statSync(join(root, "storyboard")).isDirectory() ? join(root, "storyboard") : root;
  if (!existsSync(join(sb, "index.html"))) stop(`nothing to review yet: ${sb}/index.html doesn't exist (build the storyboard or the style board first)`);
  const notes = join(sb, "notes.json");
  process.stdout.write(`Storyboard: http://127.0.0.1:${port ?? 8765}/   (notes -> ${notes})\n`);
  if (process.env.REEL_KIT_STANDIN === "go") {
    const kept = existsSync(notes) ? JSON.parse(readFileSync(notes, "utf8")) : [];
    writeFileSync(notes, JSON.stringify([...kept, { beat: "all", text: "go", at: new Date().toISOString().slice(0, 19) }], null, 1));
  }
  setTimeout(() => process.exit(0), 20000);
  process.on("SIGTERM", () => {
    if (!scenes.has("stubborn")) process.exit(0);
  });
};

if (!Object.hasOwn(SCRIPTS, name)) stop(`reel-kit stand-in: no stand-in for ${name || "a script"}`, 2);
SCRIPTS[name](args);

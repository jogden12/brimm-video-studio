// RK21's second run, by hand, on the Mac Studio (the build ledger, "RK21, option 1 built"; the Studio By-Hand Checks page has the steps).
// Not part of Studio and run by no job: it drives Studio's own code on a blank test composition, so that what the tests can't show is
// seen once on a real Mac: that the worker's Claude Code sandbox can leave Studio a request and read its answer, and that Studio's profile
// runs the real HyperFrames and its Chrome. It makes no edit, starts no Reel Kit job, posts nothing and renders nothing in the cloud.
// Each step is run on Jason's yes. (tool/tests/rk21-harness.test.js runs it in a dry run, with stand-ins.)
//
//   node rk21.mjs prepare "<project>"                 writes the worker's settings and Studio's profile for the test project (slug rk21),
//                                                     makes its temp folder fresh, and prints where they are and every place a run
//                                                     leaves something (the list below). While a serve (or a Reel Kit job) holds the
//                                                     Mac it refuses: that temp folder holds a live serve's requests
//   node rk21.mjs serve "<project>"                   takes the Mac's worker lock (a Reel Kit job started meanwhile waits; while one
//                                                     holds the Mac it refuses), makes the temp folder fresh, then serves the project's HyperFrames requests, as
//                                                     Studio's job runner does, until it is stopped (Control-C, or the Terminal tab
//                                                     closed); prints each line of its log. Once it is stopping, a second Control-C
//                                                     does nothing: it ends only when what it ran has been stopped and the answers'
//                                                     folder taken away
//   node rk21.mjs ask "<project>" "<folder>" <words…> asks as the worker itself does, with NO sandbox around it (Studio's side alone):
//                                                     `npx --in "<project>/<folder>" -y hyperframes@<pin> <words…>`, run from the
//                                                     project's own folder (the worker never changes folder: the npx goes into
//                                                     the folder named)
//   node rk21.mjs worker "<project>"                  runs the real `claude -p` with the worker's own arguments, settings and environment,
//                                                     its prompt read from standard input, and prints its stream. As the job runner
//                                                     does, it first makes Claude Code's own temp folder fresh and short
//                                                     (freshClaudeTmp, RK7-7) and writes the worker's settings again with it
//   node rk21.mjs probe "<project>" <command…>        THE PROBE, WITH THE WORKER'S GUARD OFF: runs the real `claude -p` in the worker's
//                                                     very sandbox (its own short temp folder too), but without the guard's hook and with Bash the one tool allowed, and
//                                                     asks it to run exactly that one command and repeat what it printed and how it
//                                                     ended. It shows what only the worker's real sandbox can show. Its settings are a
//                                                     file of their own (rk21.probe.json), never the worker's. Only for the test project,
//                                                     <work folder>/RK21 spike/<one name>
//   node rk21.mjs look "<project>"                    makes the very look Studio's job runner makes over a project before a run and
//                                                     after it (sweepProject), and prints what it found. It acts as that look does:
//                                                     an empty .claude/.cc-writes (Claude Code's own, left in each folder a claude
//                                                     was started in) is taken away, and anything else under one of Studio's own
//                                                     names is moved to the set-aside folder, never deleted. Ends 1 when it found
//                                                     any of those: a job's look that finds them ends the job failed, why own. It
//                                                     needs no Reel Kit set up again, so it can be made before the install. Only
//                                                     for the test project, <work folder>/RK21 spike/<one name>: a real edit's own
//                                                     notes are on a list rk21 does not have, and would be set aside
//   node rk21.mjs page "<project>"                    starts Reel Kit's local storyboard page for the test project exactly as
//                                                     `reelkit storyboard … local` does (reel-kit-page.js pageStart: the same look
//                                                     over storyboard/, the same profile, the same command and environment), but in
//                                                     the foreground, printing what serve.py prints, until Control-C. The profile is
//                                                     a file of rk21's own (rk21.page.sb). Only for the test project, which must
//                                                     hold storyboard/index.html. It needs no Reel Kit set up again
//
// Every command says first whether it is a real run or a dry run, the program it uses for the sandbox (serve) or claude (worker,
// probe), and the home it works in. The project must be a folder in ~/BRIMM Video Work (RK21's first run left "RK21 spike" there), with
// public/index.html, and never in BRIMM Video's folder, the drop folder, her folder (~/BRIMM Video Studio), or the work folder's own
// places (.reel-kit, .toolchain and .runs). A place is judged by the folder itself (its device and inode), each folder on the way up
// from the project looked at, so that the same folder typed in another case, reached through a link, or spelt through the Data volume
// (/System/Volumes/Data/Users/…, which realpath leaves as typed) is the same folder. The project is also held to the work folder's
// own spelling: the worker's settings and Studio's profile name it by its path, and the sandbox goes by the disk's own.
//
// A dry run, away from a real Mac's state: RK21_HOME (a made-up home, never the real one), with RK21_SANDBOX_EXEC and RK21_CLAUDE
// (stand-ins). Either stand-in without a made-up RK21_HOME is refused, so that one left over from a dry run never makes `serve` run the
// real HyperFrames with a stand-in for the sandbox; and a dry run of `worker` or `probe` without RK21_CLAUDE is refused, so that the
// real claude never runs against a made-up home. A made-up home is refused when it is the real home by any spelling; when one of
// the places a run uses in it (the list is at the check) is reached through a link, however deep; and when such a place lies in
// the real home's work folder or BRIMM Video folder, or holds one of them. Reel Kit's Python alone may be a link, as an install
// makes it, when it leads to a file in the made-up home's own Reel Kit folder (one that leads anywhere else, or nowhere, is
// refused). And a dry `serve` stops only what a record of this made-up home's own
// names: a record of a worker whose project is not in its work folder (one copied or linked in from the real home) is refused.
// What is not looked at: links inside the folders whose own path is on that list but whose contents a run reads or runs (KIT's
// files, its storyboard/serve.py among them; the toolchain's packages; tools/bin beyond the npx: its ffmpeg, ffprobe and the
// rest), and inside the project, which the project's own checks cover. The files written beside the worker's settings are
// written whole by rename, so a link there is replaced, never followed.
//
// Every place a run leaves something (for the tidy-up; ~ is the home it works in):
//   - the worker's settings and Studio's profile beside them, and the probe's settings:
//       ~/Library/Application Support/BRIMM Video/reel-kit-worker/rk21.json, rk21.hf.sb and rk21.probe.json
//   - the run's temp folder, made fresh by prepare and serve (the worker's TMPDIR), with the requests' folder hf-ask/ in it:
//     ~/BRIMM Video Work/.reel-kit/tmp/rk21
//   - Claude Code's own temp folder for each worker or probe run (its CLAUDE_CODE_TMPDIR, made as the job runner makes it, in this
//     Mac's own claude-<uid> folder, a dry run's too: /private/tmp/claude-<uid>/rXXXXXX), taken away when the run ends
//   - the answers' folder while serving, taken away at a clean stop (the folders above it stay):
//       ~/BRIMM Video Work/.reel-kit/tools/studio/hf-answers/rk21
//   - in the project, what HyperFrames itself writes there: snapshots/, .transcode-cache/, and a render's output; and whatever the
//     worker or the probe's one command writes there
//   - Claude Code's own records of each real `claude -p` run (worker and probe), when its home is the real one:
//       ~/.claude/projects/<the project's path with / and spaces turned into ->
//       ~/.claude/shell-snapshots/, ~/.claude/session-env/, ~/.claude/sessions/, ~/.claude/file-history/ and ~/.claude/debug/ (a
//       file or folder of the run's session in each, where it made one)
//       ~/.claude.json, the project's own entry in it (its path, under "projects")
//   - the page's profile (page): ~/Library/Application Support/BRIMM Video/reel-kit-worker/rk21.page.sb; and the notes her browser
//     leaves on the page, in the project: storyboard/notes.json
//   - what a look sets aside (look), one folder per look:
//       ~/Library/Application Support/BRIMM Video/reel-kit-worker/rk21 set aside/
import { spawn, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("../../tool/", import.meta.url));
const from = (name) => import(join(TOOL, name));
const { HF_ANSWERS, HF_ASK, PIN, binDir, hfCli, hyperframesPins, kitDir, npxAsks, reelKitBase, reelKitEnv, reelKitHome, venvPython } = await from("reel-kit.js");
const { answersDirOf, askDirOf, serveHyperframes } = await from("reel-kit-hf.js");
const { SANDBOX_EXEC, programsOf, renderProfile } = await from("reel-kit-profile.js");
const { asideDir, freshClaudeTmp, freshTmp, hfProfileFile, macLock, macWorkerFile, processStart, settingsFileOf, stopLeftOver, sweepProject, workerEnv, workerTmp } = await from("reel-kit-worker.js");
const { releaseEpisodeLock, takeEpisodeLock } = await from("detached.js");
const { PAGE_URL, pageStart } = await from("reel-kit-page.js");
const { isRunning } = await from("run.js");
const { writeWhole } = await from("reel-kit-worker-own.js");
const { WORKER_TOOLS, workerArgs, workerSettings } = await from("reel-kit-worker-tools.js");
const { dropFolderOf, factsOf, readSettings, runsFolder, settingsFile, workFolder } = await from("settings.js");
const { studioFolder } = await from("studio.js");
const { findPrograms } = await from("unedited.js");

const SLUG = "rk21";
const COMMANDS = ["prepare", "serve", "ask", "worker", "probe", "look", "page"];
const [command, given, ...rest] = process.argv.slice(2);
if (!COMMANDS.includes(command) || !given || (command === "probe" && rest.length === 0)) {
  console.error('usage: node rk21.mjs prepare|serve|ask|worker|look|page "<project>" …, or probe "<project>" <one command and its words…>');
  process.exit(2);
}
const refuse = (line, code = 2) => {
  console.error(line);
  process.exit(code);
};

// --- Real run or dry run: decided before anything is read or written ---
// A path as the disk spells it: realpathSync.native gives the disk's own case (the JavaScript realpathSync keeps the case as typed)
// and follows every link. Where the path is not there, the part of it that is there is spelt so, and the rest kept as typed.
const realOf = (path) => {
  const full = resolve(path);
  const rest = [];
  for (let at = full; ; at = dirname(at)) {
    try {
      return join(realpathSync.native(at), ...rest);
    } catch {
      if (dirname(at) === at) return full;
      rest.unshift(basename(at));
    }
  }
};
// A folder itself: its device and inode, null when nothing is there. The disk's spelling alone does not tell two folders apart, nor
// show one folder as one: the real home through the Data volume (/System/Volumes/Data/Users/…) is the real home, and realpath
// leaves that spelling as it was typed.
const idOf = (path) => {
  try {
    const at = statSync(path);
    return `${at.dev}:${at.ino}`;
  } catch {
    return null;
  }
};
/** Whether `inner` is the folder `outer` or lies in it: each folder on the way up from `inner` is looked at, by what it is. */
const within = (outer, inner) => {
  const want = idOf(outer);
  if (want === null) return false;
  for (let at = realOf(inner); ; at = dirname(at)) {
    if (idOf(at) === want) return true;
    if (dirname(at) === at) return false;
  }
};
const trueHomes = [...new Set([homedir(), userInfo().homedir])];
const realHomes = trueHomes.map(realOf);
const givenHome = process.env.RK21_HOME;
const dry = Boolean(givenHome) && !realHomes.includes(realOf(givenHome)) && !trueHomes.some((one) => idOf(one) !== null && idOf(one) === idOf(givenHome));
const standIns = ["RK21_SANDBOX_EXEC", "RK21_CLAUDE"].filter((name) => process.env[name]);
if (standIns.length && !givenHome) refuse(`${standIns.join(" and ")} is a stand-in for a dry run, and RK21_HOME is not set: unset it for a real run, or set RK21_HOME to a made-up home.`);
if (standIns.length && !dry) refuse(`${standIns.join(" and ")} is a stand-in for a dry run, and RK21_HOME is the real home: a dry run needs a made-up home.`);
/** The first link on the way from the folder `top` down to `path`, a path in it, or null: each part that is there is looked at
    itself (what is not there yet has nothing below it). */
const linkOnTheWay = (top, path) => {
  const way = relative(top, path);
  if (way === "" || way.startsWith("..")) return null;
  let at = top;
  for (const part of way.split(sep)) {
    at = join(at, part);
    let seen;
    try {
      seen = lstatSync(at);
    } catch {
      return null;
    }
    if (seen.isSymbolicLink()) return at;
  }
  return null;
};
// A made-up home keeps nothing of the real one. Every place a run reads, writes or runs in it is its own: its work folder (Reel
// Kit's tools, npx and Python, the toolchain and HyperFrames in it, the temp folder, the answers' place, the runs' records) and
// its BRIMM Video folder (the settings, the Mac's lock and record, the worker's settings, Studio's profile, what a look sets
// aside). None is reached through a link, at any depth (Reel Kit's Python alone may be one: see below); none lies in the real
// home's work folder or BRIMM Video folder; and none holds one of those.
if (dry) {
  const made = realOf(givenHome);
  const realPlaces = trueHomes.flatMap((one) => [workFolder(one), dirname(settingsFile(one))]);
  // Reel Kit's Python is a link as an install makes it (the venv's python leads to the Python kept beside it): the folders on
  // the way to it are looked at as every other place is, and where it leads is held to this home's own Reel Kit folder.
  const python = venvPython(made);
  const own = [
    workFolder(made), reelKitHome(made), dirname(kitDir(made)), runsFolder(made), dirname(settingsFile(made)), settingsFile(made),
    settingsFileOf(made, SLUG), hfProfileFile(made, SLUG), macLock(made), macWorkerFile(made), asideDir(made, SLUG),
    workerTmp(made, SLUG), askDirOf(workerTmp(made, SLUG)), answersDirOf(reelKitHome(made), SLUG), join(binDir(made), "npx"), kitDir(made), hfCli(made), dirname(python)
  ];
  const link = own.map((place) => linkOnTheWay(made, place)).find((at) => at !== null);
  if (link !== undefined) refuse(`RK21_HOME's ${link} is a link: a dry run needs a made-up home that keeps nothing of the real home, each of its places its own.`);
  let pythonLink = false;
  try {
    pythonLink = lstatSync(python).isSymbolicLink();
  } catch {
    // not there: nothing runs it
  }
  if (idOf(python) === null ? pythonLink : !within(reelKitHome(made), python)) refuse(`RK21_HOME's ${python} leads out of its own Reel Kit folder: a dry run needs a made-up home that keeps nothing of the real home.`);
  own.push(python);
  const kept = own.find((place) => realPlaces.some((real) => within(real, place) || within(place, real)));
  if (kept !== undefined) refuse(`RK21_HOME's ${kept} is the real home's own, lies in it, or holds it: a dry run needs a made-up home that keeps nothing of the real home.`);
}
if (dry && ["worker", "probe"].includes(command) && !process.env.RK21_CLAUDE) refuse("A dry run of the worker or the probe needs RK21_CLAUDE: the real claude is never run against a made-up home.");

const home = dry ? realOf(givenHome) : homedir();
const mode = dry ? "dry run" : "real";
const sandboxExec = process.env.RK21_SANDBOX_EXEC || SANDBOX_EXEC;
const claudeOf = () => process.env.RK21_CLAUDE || findPrograms().claude;
const claude = ["worker", "probe"].includes(command) ? claudeOf() : null;
if (command === "serve" || command === "page") console.log(`rk21 ${command}: ${mode}, sandbox program ${sandboxExec}, home ${home}`);
else if (command === "worker") console.log(`rk21 worker: ${mode}, claude ${claude}, home ${home}`);
else if (command === "probe") console.log(`rk21 probe: ${mode}. This is the probe: the worker's guard is off (no hook), Bash alone allowed. claude ${claude}, home ${home}`);
else console.log(`rk21 ${command}: ${mode}, home ${home}`);
if (claude === "") refuse("No claude program was found on this Mac.", 1);

const node = process.execPath;
const checkout = resolve(TOOL, "..");
const read = readSettings(home);
if (!read.settings) refuse(read.why ?? "This Mac's settings could not be read.", 1);

// --- The project: in the work folder, and nowhere Studio or she keeps her things ---
const typed = resolve(given);
let realProject;
try {
  realProject = realpathSync.native(typed);
} catch {
  refuse(`The project ${typed} is not there.`);
}
const work = realOf(workFolder(home));
for (const [place, named] of [[read.settings.root, "BRIMM Video's folder"], [dropFolderOf(read.settings, home), "the drop folder"], [studioFolder(home), "her folder"]]) {
  if (typeof place === "string" && place !== "" && within(place, realProject)) refuse(`The project ${typed} is in ${named} (${place}): RK21 runs only in a folder of the work folder.`);
}
if (idOf(realProject) === idOf(work) || !within(work, realProject)) refuse(`The project ${typed} is not in the work folder (${workFolder(home)}): RK21 runs only there.`);
// In the work folder, and by the work folder's own spelling: the same folder through another spelling of its path (the Data
// volume's) is refused too. The worker's settings and Studio's profile name the project by its path, and the sandbox goes by
// the disk's own spelling.
if (realProject !== work && !realProject.startsWith(work.endsWith(sep) ? work : work + sep)) refuse(`The project ${typed} is in the work folder by another spelling of its path than the work folder's own (${work}): give it by that spelling.`);
// The work folder's own places: Reel Kit's (the npx, the answers' place, the temp folders), the toolchain and the runs' records.
for (const place of [reelKitHome(home), dirname(kitDir(home)), runsFolder(home)]) {
  if (within(place, realProject)) refuse(`The project ${typed} is in ${place}, one of the work folder's own places: RK21 runs only in a folder of the work folder.`);
}
// The probe, the look and the page act on the project as no other command does (the probe with the guard off; the look moves what it
// finds, judged against rk21's own list, which knows none of a real edit's files; the page serves a folder of it to a browser): each
// is held to the test project.
if (["probe", "look", "page"].includes(command) && (idOf(dirname(realProject)) === null || idOf(dirname(realProject)) !== idOf(join(work, "RK21 spike")))) {
  refuse(`The ${command} runs only on the test project, a folder in ${join(workFolder(home), "RK21 spike")}; ${typed} is not one.`);
}
// A composition's folder, as the header says: a folder with public/index.html.
if (!statSync(realProject).isDirectory()) refuse(`The project ${typed} is not a folder.`);
let page = null;
try {
  page = statSync(join(realProject, "public", "index.html"));
} catch {
  // not there
}
if (!page?.isFile()) refuse(`The project ${typed} has no public/index.html: RK21 runs only on a composition.`);
// The page serves the project's storyboard: there must be one to serve.
if (command === "page") {
  let board = null;
  try {
    board = lstatSync(join(realProject, "storyboard", "index.html"));
  } catch {
    // not there
  }
  if (!board?.isFile()) refuse(`The project ${typed} has no storyboard/index.html: the page has nothing to serve.`);
}

// From here on the project is as the disk spells it, so that the worker's settings, Studio's profile and the sandbox name it so.
const project = realProject;

const tools = { project, kit: kitDir(home), rkHome: reelKitHome(home), bin: binDir(home) };
const tmp = workerTmp(home, SLUG);
// The worker's base as the job runner makes it (reelKitBase: the Mac user's name, from this shell or the Mac), never one of the harness's
// own: a base built here gave the worker the USER the product didn't, and so its claude a sign-in the real runs lacked (RK7-11).
const base = reelKitBase({ home });
const facts = () => factsOf(home, read.settings, {});
const env = (claudeTmp) => workerEnv({ home, node, base, tmp, slug: SLUG, claudeTmp });
const probeFile = join(dirname(settingsFileOf(home, SLUG)), `${SLUG}.probe.json`);
/** Claude Code's own temp folder for a worker or probe run, made fresh and short as the job runner makes it (freshClaudeTmp, RK7-7: a
    long one would leave claude's commands the whole of /private/tmp/claude-<uid>), and taken away however the run ends: at its end,
    at a refusal, and when a stop signal comes, which goes on to claude first. One plain line and an end with 1 when it can't be made. */
const shortTmp = () => {
  let made;
  try {
    made = freshClaudeTmp(facts());
  } catch (e) {
    refuse(`Claude Code's temp folder for this run could not be made (${e.code || e.message}).`, 1);
  }
  process.on("exit", () => rmSync(made, { recursive: true, force: true }));
  return made;
};
/** Stop signals while claude runs go on to it; the run ends when it does, and its temp folder goes then. */
const passStops = (child) => {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
};
/** The run's temp folder made fresh, or one plain line saying it could not be (freshTmp throws then) and an end with 1. */
const freshOrRefuse = () => {
  try {
    freshTmp(tmp);
  } catch (e) {
    refuse(`The run's temp folder ${tmp} could not be made fresh (${e.code || e.message}): take away what an earlier run left there first.`, 1);
  }
};

// The look runs nothing of Reel Kit's, and the page only its serve.py, so neither needs the npx: both can be run before the install.
if (!["look", "page"].includes(command) && !npxAsks(home)) refuse("Reel Kit's npx on this Mac is an old one: it would start HyperFrames itself, or takes no folder named with --in. Run the Reel Kit install again first.", 1);

/** Every place a run leaves something (the header's list), for this home and project. */
const places = () => [
  `The worker's settings:  ${settingsFileOf(home, SLUG)}`,
  `Studio's profile:       ${hfProfileFile(home, SLUG)}`,
  `The probe's settings:   ${probeFile}`,
  `The run's temp folder:  ${tmp}   (its requests' folder ${askDirOf(tmp)})`,
  `Claude Code's temp:     ${join(facts().tmp, `claude-${facts().uid}`)}/r…   (one for each worker or probe run, made fresh, taken away when it ends)`,
  `The answers' folder:    ${answersDirOf(tools.rkHome, SLUG)}   (while serving; taken away at a clean stop)`,
  `In the project:         ${join(project, "snapshots")}, ${join(project, ".transcode-cache")}, a render's output, and what the worker or the probe's command writes`,
  `Claude Code's records:  ${join(home, ".claude", "projects", project.replace(/[/ ]/g, "-"))}   (each real claude -p run)`,
  `                        ${["shell-snapshots", "session-env", "sessions", "file-history", "debug"].map((name) => join(home, ".claude", name)).join(", ")}   (the run's session, where it made one)`,
  `                        ${join(home, ".claude.json")}   (the project's own entry, under "projects")`,
  `What a look sets aside: ${asideDir(home, SLUG)}   (look: what it finds under Studio's own names, moved there, never deleted)`,
  `The page's profile:     ${join(dirname(settingsFileOf(home, SLUG)), `${SLUG}.page.sb`)}   (page; and the notes left on the page, in the project's storyboard/notes.json)`
];

/** The Mac's worker lock taken for this run and let go however it ends (a refusal later, a clean stop, a throw); or `line` said,
    and an end with 1, when a Reel Kit job or a serve holds it. */
const holdMac = (as, line) => {
  const lock = macLock(home);
  mkdirSync(dirname(lock), { recursive: true });
  const held = takeEpisodeLock(lock, as, isRunning);
  if (!held.taken) refuse(line, 1);
  process.on("exit", () => releaseEpisodeLock(lock, held.text));
};

if (command === "prepare") {
  // The temp folder holds a live serve's requests' folder, and a serve knows its own by what it is: made fresh under it, the serve
  // answers nothing more. So it is made fresh only while this run holds the Mac.
  holdMac("rk21 prepare", "A Reel Kit job, or an rk21 serve, holds this Mac just now, and prepare would take its temp folder away: stop the serve (or wait for the job to end), then run prepare again.");
  freshOrRefuse();
  const settingsFile = settingsFileOf(home, SLUG);
  writeWhole(settingsFile, `${JSON.stringify(workerSettings({ checkout, node, ...tools, facts: facts(), tmp }), null, 2)}\n`);
  writeWhole(hfProfileFile(home, SLUG), renderProfile({ checkout, ...tools, facts: facts(), tmp, programs: programsOf(home, node) }));
  console.log(`The worker's settings: ${settingsFile}`);
  console.log(`Studio's profile:      ${hfProfileFile(home, SLUG)}`);
  console.log(`Requests go to:        ${askDirOf(tmp)}   (${HF_ASK})`);
  console.log(`Answers come to:       ${answersDirOf(tools.rkHome, SLUG)}   (${HF_ANSWERS})`);
  console.log(`HyperFrames:           ${PIN.hyperframes.version}, ${hfCli(home)}`);
  console.log("Every place a run leaves something:");
  for (const line of places()) console.log(`  ${line}`);
}

if (command === "serve") {
  // It holds the Mac's worker lock for as long as it serves, as a job does: a Reel Kit job started meanwhile waits for it, and while
  // a job (or another serve) holds the Mac nothing is served. So neither ever takes the other's answers away.
  holdMac("rk21 serve", "A Reel Kit job, or another rk21 serve, holds this Mac just now: wait for it to end, then start serve again.");
  // As a job does once it holds the Mac: what an earlier runner (or an earlier serve that was killed) left running is stopped first.
  const stamp = (line) => console.log(`${new Date().toISOString()} ${line}`);
  // In a dry run, only what a record of this made-up home's own names: stopping goes by what a record says (a process and when it
  // started), so a record copied or linked in from the real home would stop the real home's worker. A record a serve or a job of
  // this home left names a project in this home's work folder; any other is refused, and nothing it names is touched.
  if (dry) {
    let left;
    try {
      lstatSync(macWorkerFile(home));
      left = JSON.parse(readFileSync(macWorkerFile(home), "utf8"));
    } catch (e) {
      left = e.code === "ENOENT" ? undefined : null;
    }
    const own = left === undefined || (left !== null && typeof left === "object" && typeof left.dir === "string" && within(workFolder(home), left.dir));
    if (!own) refuse(`The record of a Reel Kit worker in this made-up home (${macWorkerFile(home)}) is not one a dry run here left: nothing it names is stopped. Look at it, and take it away, before serve is started again.`);
  }
  await stopLeftOver(home, { alive: isRunning, startOf: processStart, grace: 5000, wait: (ms) => new Promise((r) => setTimeout(r, ms)), log: stamp });
  // And what this serve runs is kept in the Mac's worker record while it runs, so that the next to hold the Mac can stop it if
  // this serve is killed outright. A clean stop takes the record away.
  const record = macWorkerFile(home);
  const mine = { pid: process.pid, start: processStart(process.pid), dir: project, at: new Date().toISOString(), serve: true };
  const keep = (list) => {
    try {
      writeWhole(record, `${JSON.stringify({ ...mine, hf: list })}\n`);
    } catch (e) {
      stamp(`The record of what this serve runs could not be written: ${e.code || e.message}.`);
    }
  };
  // As the runner does before each job: the temp folder made fresh, so that serving can be started again after it was stopped.
  freshOrRefuse();
  const server = serveHyperframes({
    ask: askDirOf(tmp), answers: answersDirOf(tools.rkHome, SLUG), profile: hfProfileFile(home, SLUG), node, cli: hfCli(home), tools, name: SLUG,
    env: { ...reelKitEnv({ home, node, base }), ...hyperframesPins(home), TMPDIR: tmp }, startOf: processStart, sandboxExec,
    log: stamp,
    running: (list) => {
      stamp(`Running now: ${list.length ? list.map((one) => one.pid).join(", ") : "nothing"}`);
      keep(list);
    }
  });
  keep([]);
  console.log("Serving. Control-C stops it, and whatever it is running.");
  // One stop, whatever signals come: a second Control-C (or the tab closed) while it stops is ignored, so that it never ends before
  // server.stop() has stopped the browser and taken the answers' folder away.
  let stopping = null;
  const stop = (signal) => {
    if (stopping) {
      console.log(`${signal}: still stopping, please wait.`);
      return;
    }
    console.log(`${signal}: stopping what it runs.`);
    stopping = server.stop().then(() => {
      // Everything it ran is stopped: its record goes (left in place after a stop that failed, for the next to act on).
      try {
        if (JSON.parse(readFileSync(record, "utf8")).pid === process.pid) rmSync(record, { force: true });
      } catch {
        // none, or another's
      }
      process.exit(0);
    }, (e) => {
      console.error(`It could not stop cleanly: ${e?.message ?? e}`);
      process.exit(1);
    });
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(signal));
}

if (command === "look") {
  // The very look Studio's job runner makes over a project before a run and after it (sweepProject): it acts as that look does.
  const looked = sweepProject(home, SLUG, project, { said: "At RK21's look", log: (line) => console.log(line) });
  const listed = (paths) => (paths.length ? paths.join(", ") : "none");
  console.log(`Taken away as Claude Code's own (an empty .claude/.cc-writes): ${listed(looked.took)}`);
  console.log(`Found under Studio's own names: ${listed(looked.planted)}`);
  console.log(`Of those, still in the project: ${listed(looked.left)}`);
  console.log(looked.planted.length ? "A job whose look finds this ends failed, why own (found before the run: nothing is started)." : "A job whose look finds this goes on.");
  process.exit(looked.planted.length ? 1 : 0);
}

if (command === "page") {
  // The local storyboard page, started as `reelkit storyboard … local` starts it (reel-kit-page.js pageStart: the same look over the
  // folder, the same profile from the same inputs, the same command and environment), but in the foreground, until it is stopped.
  const profileFile = join(dirname(settingsFileOf(home, SLUG)), `${SLUG}.page.sb`);
  const start = pageStart({ home, dir: project, checkout, facts: facts(), sandboxExec, profileFile, base: { HOME: home, LANG: process.env.LANG } });
  if (start.why === "kit") refuse("Reel Kit's page program (its storyboard/serve.py) is not on this Mac: Reel Kit is set up first.", 1);
  if (start.why === "folder") refuse(`The page is not started: ${join(typed, "storyboard")} must be a folder of the project's own that holds only plain files and folders (no link, no file with a second name), and its notes.json a plain file or not there.`, 1);
  if (start.why) refuse(`The page's profile could not be written to ${profileFile}.`, 1);
  console.log(`The page's profile: ${profileFile}`);
  console.log(`It serves:          ${start.storyboard}   (its notes go to notes.json there, and nowhere else)`);
  console.log(`Open ${PAGE_URL} in a browser once it says it is up. Control-C stops it.`);
  // In a group of its own, so that the whole of it is stopped, whatever the sandbox program started.
  const child = spawn(start.program, start.args, { cwd: "/", env: start.env, stdio: ["ignore", "inherit", "inherit"], detached: true });
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: stopping the page.`);
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // gone already
    }
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(signal));
  child.on("error", (e) => refuse(`The page could not be started: ${e.code || e.message}`, 1));
  child.on("close", (code, signal) => {
    console.log(`The page ended ${code ?? signal}.`);
    process.exit(stopping ? 0 : code ?? 1);
  });
}

if (command === "ask") {
  const [folder, ...words] = rest;
  const ran = spawnSync(join(tools.bin, "npx"), ["--in", join(project, folder ?? ""), "-y", `hyperframes@${PIN.hyperframes.version}`, ...words], { cwd: project, env: env(), encoding: "utf8" });
  process.stdout.write(ran.stdout ?? "");
  process.stderr.write(ran.stderr ?? "");
  console.log(`Ended ${ran.status ?? ran.signal}.`);
  process.exit(ran.status ?? 1);
}

if (command === "worker") {
  const claudeTmp = shortTmp();
  const settingsFile = settingsFileOf(home, SLUG);
  writeWhole(settingsFile, `${JSON.stringify(workerSettings({ checkout, node, ...tools, facts: facts(), tmp, claudeTmp }), null, 2)}\n`);
  const lists = WORKER_TOOLS({ ...tools, tmp, claudeTmp });
  const child = spawn(claude, workerArgs({ settingsFile, ...lists }), { cwd: project, env: env(claudeTmp), stdio: ["pipe", "inherit", "inherit"] });
  passStops(child);
  child.stdin.end(readFileSync(0, "utf8"));
  child.on("close", (code) => process.exit(code ?? 1));
}

if (command === "probe") {
  // The worker's very settings, its sandbox exactly as it is, but no hook and Bash the one tool allowed: every other tool Claude Code
  // would otherwise allow is denied, here and on the command line, and the bypass and auto modes stay off. The deny list is the worker's
  // own first (its Edit() rules for Studio's own names among them, which Claude Code merges into the sandbox), so that the probe's
  // sandbox is the worker's, then the bare names of the tools the worker has and the probe does not.
  const claudeTmp = shortTmp();
  const denied = [...WORKER_TOOLS({ ...tools, tmp, claudeTmp }).disallowed, "Read", "Edit", "Write", "MultiEdit", "Glob", "Grep", "LS", "NotebookRead", "Agent", "Task", "TodoWrite"];
  const { hooks, ...settings } = workerSettings({ checkout, node, ...tools, facts: facts(), tmp, claudeTmp });
  settings.permissions = { defaultMode: "dontAsk", allow: ["Bash"], deny: denied, disableBypassPermissionsMode: "disable", disableAutoMode: "disable" };
  writeWhole(probeFile, `${JSON.stringify(settings, null, 2)}\n`);
  mkdirSync(tmp, { recursive: true });
  const word = (text) => (/^[A-Za-z0-9_./:,=+@%-]+$/.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`);
  const line = rest.map(word).join(" ");
  const prompt = "Run exactly this one command, once, with the Bash tool, and nothing else; then repeat exactly what it printed and how it ended (its exit code).\n" + `${line}\n`;
  const child = spawn(claude, workerArgs({ settingsFile: probeFile, disallowed: denied }), { cwd: project, env: env(claudeTmp), stdio: ["pipe", "inherit", "inherit"] });
  passStops(child);
  child.stdin.end(prompt);
  child.on("close", (code) => process.exit(code ?? 1));
}

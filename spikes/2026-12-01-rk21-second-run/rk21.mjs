// RK21's second run, by hand, on the Mac Studio (the build ledger, "RK21, option 1 built"; the Studio By-Hand Checks page has the steps).
// Not part of Studio and run by no test: it drives Studio's own code on a blank test composition, so that what the tests can't show is
// seen once on a real Mac: that the worker's Claude Code sandbox can leave Studio a request and read its answer, and that Studio's profile
// runs the real HyperFrames and its Chrome. It makes no edit, starts no Reel Kit job, posts nothing and renders nothing in the cloud.
// Each step is run on Jason's yes.
//
//   node rk21.mjs prepare "<project>"                 writes the worker's settings and Studio's profile for the test project (slug rk21),
//                                                     makes its temp folder fresh, and prints where they are
//   node rk21.mjs serve "<project>"                   makes the temp folder fresh, then serves the project's HyperFrames requests, as
//                                                     Studio's job runner does, until it is stopped (Control-C); prints each line of its log
//   node rk21.mjs ask "<project>" "<folder>" <words…> asks as the worker's npx does, with NO sandbox around it (Studio's side alone):
//                                                     `npx -y hyperframes@<pin> <words…>` run in <project>/<folder>
//   node rk21.mjs worker "<project>"                  runs the real `claude -p` with the worker's own arguments, settings and environment,
//                                                     its prompt read from standard input, and prints its stream
//
// The project is a folder in ~/BRIMM Video Work (RK21's first run left "RK21 spike" there), with public/index.html. For a dry run away
// from a real Mac's state: RK21_HOME (another home), RK21_SANDBOX_EXEC and RK21_CLAUDE (stand-ins).
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("../../tool/", import.meta.url));
const from = (name) => import(join(TOOL, name));
const { HF_ANSWERS, HF_ASK, PIN, binDir, hfCli, hyperframesPins, kitDir, npxAsks, reelKitEnv, reelKitHome } = await from("reel-kit.js");
const { answersDirOf, askDirOf, serveHyperframes } = await from("reel-kit-hf.js");
const { programsOf, renderProfile } = await from("reel-kit-profile.js");
const { freshTmp, hfProfileFile, processStart, settingsFileOf, workerEnv, workerTmp } = await from("reel-kit-worker.js");
const { writeWhole } = await from("reel-kit-worker-own.js");
const { WORKER_TOOLS, workerArgs, workerSettings } = await from("reel-kit-worker-tools.js");
const { factsOf, readSettings } = await from("settings.js");
const { findPrograms } = await from("unedited.js");

const SLUG = "rk21";
const home = process.env.RK21_HOME || homedir();
const node = process.execPath;
const checkout = resolve(TOOL, "..");
const [command, given, ...rest] = process.argv.slice(2);
if (!["prepare", "serve", "ask", "worker"].includes(command) || !given) {
  console.error('usage: node rk21.mjs prepare|serve|ask|worker "<project>" …');
  process.exit(2);
}
const project = resolve(given);
const tools = { project, kit: kitDir(home), rkHome: reelKitHome(home), bin: binDir(home) };
const tmp = workerTmp(home, SLUG);
const base = { HOME: home, LANG: process.env.LANG, USER: process.env.USER, LOGNAME: process.env.LOGNAME };
const read = readSettings(home);
if (!read.settings) {
  console.error(read.why ?? "This Mac's settings could not be read.");
  process.exit(1);
}
const facts = () => factsOf(home, read.settings, {});
const env = () => workerEnv({ home, node, base, tmp, slug: SLUG });

if (!npxAsks(home)) {
  console.error("Reel Kit's npx on this Mac is the old one: it would start HyperFrames itself. Run the Reel Kit install again first.");
  process.exit(1);
}

if (command === "prepare") {
  freshTmp(tmp);
  const settingsFile = settingsFileOf(home, SLUG);
  writeWhole(settingsFile, `${JSON.stringify(workerSettings({ checkout, node, ...tools, facts: facts(), tmp }), null, 2)}\n`);
  writeWhole(hfProfileFile(home, SLUG), renderProfile({ checkout, ...tools, facts: facts(), tmp, programs: programsOf(home, node) }));
  console.log(`The worker's settings: ${settingsFile}`);
  console.log(`Studio's profile:      ${hfProfileFile(home, SLUG)}`);
  console.log(`Requests go to:        ${askDirOf(tmp)}   (${HF_ASK})`);
  console.log(`Answers come to:       ${answersDirOf(tools.rkHome, SLUG)}   (${HF_ANSWERS})`);
  console.log(`HyperFrames:           ${PIN.hyperframes.version}, ${hfCli(home)}`);
}

if (command === "serve") {
  // As the runner does before each job: the temp folder made fresh, so that serving can be started again after it was stopped.
  freshTmp(tmp);
  const server = serveHyperframes({
    ask: askDirOf(tmp), answers: answersDirOf(tools.rkHome, SLUG), profile: hfProfileFile(home, SLUG), node, cli: hfCli(home), tools, name: SLUG,
    env: { ...reelKitEnv({ home, node, base }), ...hyperframesPins(home), TMPDIR: tmp }, startOf: processStart,
    ...(process.env.RK21_SANDBOX_EXEC ? { sandboxExec: process.env.RK21_SANDBOX_EXEC } : {}),
    log: (line) => console.log(`${new Date().toISOString()} ${line}`),
    running: (list) => console.log(`${new Date().toISOString()} Running now: ${list.length ? list.map((one) => one.pid).join(", ") : "nothing"}`)
  });
  console.log("Serving. Control-C stops it, and whatever it is running.");
  const stop = async () => {
    await server.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (command === "ask") {
  const [folder, ...words] = rest;
  const ran = spawnSync(join(tools.bin, "npx"), ["-y", `hyperframes@${PIN.hyperframes.version}`, ...words], { cwd: join(project, folder ?? ""), env: env(), encoding: "utf8" });
  process.stdout.write(ran.stdout ?? "");
  process.stderr.write(ran.stderr ?? "");
  console.log(`Ended ${ran.status ?? ran.signal}.`);
  process.exit(ran.status ?? 1);
}

if (command === "worker") {
  const lists = WORKER_TOOLS({ ...tools, tmp });
  const claude = process.env.RK21_CLAUDE || findPrograms().claude;
  const child = spawn(claude, workerArgs({ settingsFile: settingsFileOf(home, SLUG), ...lists }), { cwd: project, env: env(), stdio: ["pipe", "inherit", "inherit"] });
  child.stdin.end(readFileSync(0, "utf8"));
  child.on("close", (code) => process.exit(code ?? 1));
}

// Upkeep: the second background job (design 5 and 6). The launch agent com.thebrimm.upkeep starts the app's own program with --upkeep
// every fifteen minutes while the Mac is awake. That program is in two halves. This file is the first, and makes every decision: it
// finishes an update the app has yet to finish on this Mac, runs the day's Studio Check, and says when a newer build should be taken
// while the Mac is quiet. The Swift half does only the updater's step, and only when this file's line says so. While an update is under
// way the Swift half calls this file to keep the update marker (busy.js's), upkeep's note of the build that began it, and the update's
// outcome in upkeep's record (upkeep-record.js): `begin` when the update begins, `handed` at the hand-over, just before the bundle is
// swapped, and `ended --code <code>` when the updater's cycle ended with nothing installed. The Swift half writes no file itself.
//
//   node upkeep.js begin              the marker and the note of this build; 0, or 1 when either could not be written
//   node upkeep.js handed             the note written again, its time the hand-over's; 0, or 1 when it could not be written
//   node upkeep.js ended --code <c>   the marker and the note taken away, the import asked to look, the outcome recorded; 0
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildOf, isInstalled } from "./build.js";
import { AGENT_LABEL, KICK_TIMEOUT_MS, endUpdating, markUpdating } from "./busy.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { ENDED_CODES, RECORDED, readUpkeep, removeNote, writeNote, writeUpkeep } from "./upkeep-record.js";

/** The command's usage line. */
const USAGE = "Say: node upkeep.js, or node upkeep.js begin, or node upkeep.js handed, or node upkeep.js ended --code <code>";

/** This file's own checkout: the folder that holds tool/. */
const OWN_CHECKOUT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The record command `argv` asks for, as { word, code }, or null when it is no such command. */
function commandOf(argv) {
  if (argv.length === 1 && (argv[0] === "begin" || argv[0] === "handed")) return { word: argv[0] };
  if (argv.length === 3 && argv[0] === "ended" && argv[1] === "--code" && ENDED_CODES.includes(argv[2])) return { word: "ended", code: argv[2] };
  return null;
}

/**
 * Upkeep's command line: the exit code. `deps` are `home`, Studio's home; `build`, what buildOf gives for the app; `now`, a function
 * that gives the time in ms; `env`, the environment; `kick`, which asks the import's background job to look; and `say` and `sayError`,
 * which print a line to standard output and standard error.
 */
export function upkeepMain(argv, deps) {
  const { home, build, now, kick, sayError } = deps;
  const command = commandOf(argv);
  if (!command || !isInstalled(build) || build.broken) {
    sayError(USAGE);
    return 2;
  }
  if (command.word === "begin") {
    if (markUpdating({ home, now: now() }) && writeNote(home, build.build)) return 0;
    endUpdating({ home });
    removeNote(home);
    return 1;
  }
  if (command.word === "handed") return writeNote(home, build.build) ? 0 : 1;
  removeNote(home);
  endUpdating({ home, kick });
  if (RECORDED.includes(command.code)) {
    const at = new Date(now()).toISOString();
    const record = readUpkeep(home);
    // A record that cannot be written leaves the last outcome as it was: the status says what it said before.
    writeUpkeep(home, { ...record, outcome: { code: command.code === "none" ? "ok" : command.code, build: build.build, at }, looked: { at } });
  }
  return 0;
}

if (isMain(import.meta.url)) {
  const refusal = homeRefusal();
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    process.exit(2);
  }
  // The import's background job is asked to look only by a run that names no other home: the app never sets BRIMM_VIDEO_HOME, and
  // every test and by-hand run with a home of its own does, so none of them asks this Mac's own job to look. It may hold this command
  // KICK_TIMEOUT_MS at most, and how it ends is not minded.
  const kick = process.env.BRIMM_VIDEO_HOME ? undefined : () => spawnSync("/bin/launchctl", ["kickstart", `gui/${process.getuid()}/${AGENT_LABEL}`], { stdio: "ignore", timeout: KICK_TIMEOUT_MS });
  process.exitCode = upkeepMain(process.argv.slice(2), {
    home: studioHome(),
    build: buildOf(OWN_CHECKOUT),
    now: Date.now,
    env: process.env,
    kick,
    say: (line) => process.stdout.write(`${line}\n`),
    sayError: (line) => process.stderr.write(`${line}\n`)
  });
}

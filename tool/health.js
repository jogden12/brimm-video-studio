// Studio Check: what an installed Mac checks of itself at the end of every setup, repair and update. Each check gives "ok",
// "fail:<code>" with a code of its own list (health-status.js) or "skipped:<code>", and keeps nothing of what a program printed:
// no path, file name, episode, person's name, email or log line. Every program is reached through `deps`, so the tests give
// stand-ins. Design: docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md, section 3.
import * as nodeFs from "node:fs";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { readAccess } from "./access.js";
import { buildOf, isInstalled } from "./build.js";
import { AGENT_LABEL } from "./busy.js";
import { appVersionOf } from "./chain.js";
import { oldChat } from "./chat-move.js";
import { lastTried } from "./chat-selftest.js";
import { currentDesign } from "./design-store.js";
import { isWhole, textWriter } from "./dropbox.js";
import { runGuardCases } from "./health-guard.js";
import { runPipeline } from "./health-pipeline.js";
import { ADVISORY, CHECKS, DOTTED, STATUS_SCHEMA, hourOf, hourStart, localStatusFile, readLastRun, statusFault } from "./health-status.js";
import { UPKEEP_LABEL, upkeepCheck } from "./health-upkeep.js";
import { homeRefusal, programHome, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { kitState } from "./kit-check.js";
import { factsFor, lockFor, sources } from "./loosened.js";
import { fold, realOf } from "./places.js";
import { readSetUp, unfinishedBy } from "./set-up.js";
import { readUpkeep, updateFault } from "./upkeep-record.js";
import { claudeState, copyFault } from "./setup/checks.js";
import {
  designFileOf, dropFolderOf, episodesFolder, readSettings, rootGone, runsFolder, settingsFile, statusFileName, studioNodeOf, studioStatusFolder,
  updatesOf, keepsClaudeApp
} from "./settings.js";
import { lockBroken, studioFiles, studioFolder } from "./studio.js";
import { findPrograms } from "./unedited.js";
import { systemVersion } from "./update-check.js";

/** The system's programs the checks run, by their whole paths. */
export const PROGRAMS = { codesign: "/usr/bin/codesign", spctl: "/usr/sbin/spctl", plutil: "/usr/bin/plutil", launchctl: "/bin/launchctl" };

/** The least free space on the home's disk that will do: 10 GB. */
export const FREE_FLOOR = 10_000_000_000;

/** The bytes free to this account on the disk that holds `path`. */
const freeOf = (path) => {
  const s = statfsSync(path);
  return s.bavail * s.bsize;
};

/** The programs and checks the checks use, as they are on a Mac. */
const DEFAULT_DEPS = { run: spawnSync, copyFault, free: freeOf, uid: process.getuid() };
/** A caller's deps over the defaults, so that one it leaves out is the Mac's own and never undefined. */
const withDefaults = (deps) => ({ ...DEFAULT_DEPS, ...deps });

/** Where the parts of a copy of the app are: its checkout, its tools folder, its node and its own program. */
export function appPaths(app) {
  const tools = join(app, "Contents", "Resources", "node", "bin");
  return { checkout: join(app, "Contents", "Resources", "Studio"), tools, node: join(tools, "node"), exe: join(app, "Contents", "MacOS", "BRIMM Video Studio") };
}

/** Whether this copy is whole, by the installer's own deep check, signature and all. Only whether it found something is kept, and a
    check that throws (a file replaced while it looked) finds the copy damaged. */
export function copyCheck({ app, tools, checkout, deps = {} }) {
  try {
    const fault = withDefaults(deps).copyFault({ app, tools, checkout, programs: { codesign: PROGRAMS.codesign }, deep: true });
    return fault === "" ? "ok" : "fail:damaged";
  } catch {
    return "fail:damaged";
  }
}

/** Whether macOS takes this copy as notarized: spctl must accept it and say its source is Notarized Developer ID. When it does not,
    the code says why, so that one failed look can be told from a copy macOS refuses (Jason, 16 Dec 2026): "timeout" when spctl did
    not finish in its minute, "could-not-run" when it did not run or was stopped otherwise, "unnotarized" when its answer names an
    Unnotarized Developer ID (Gatekeeper found no notarization ticket), and "rejected" for any other answer. */
export function notarizedCheck({ app, deps = {} }) {
  let ran;
  try {
    ran = withDefaults(deps).run(PROGRAMS.spctl, ["-a", "-t", "exec", "-vv", app], { encoding: "utf8", timeout: 60000 });
  } catch {
    return "fail:could-not-run";
  }
  if (ran?.error?.code === "ETIMEDOUT") return "fail:timeout";
  if (!ran || ran.error || typeof ran.status !== "number") return "fail:could-not-run";
  const said = `${ran.stdout ?? ""}\n${ran.stderr ?? ""}`;
  if (/source=Unnotarized Developer ID/.test(said)) return "fail:unnotarized";
  return ran.status === 0 && /source=Notarized Developer ID/.test(said) ? "ok" : "fail:rejected";
}

/** Whether this copy is in an Applications folder (the system's or the home's), and not in macOS's holding place for an app that
    was opened where it was downloaded. */
export function placeCheck({ app, realHome }) {
  if (app.includes("/AppTranslocation/")) return "fail:translocated";
  const folder = dirname(app);
  return folder === "/Applications" || folder === join(realHome, "Applications") ? "ok" : "fail:elsewhere";
}

/** Whether the import's launch agent is there, runs this copy's program as the agent, watches this Mac's drop folder, and is loaded. */
export function jobCheck({ app, home, realHome, settings, deps: given = {} }) {
  const deps = withDefaults(given);
  const file = join(realHome, "Library", "LaunchAgents", `${AGENT_LABEL}.plist`);
  if (!existsSync(file)) return "fail:missing";
  const job = plistOf(file, deps);
  if (job === null) return "fail:missing";
  const args = Array.isArray(job.ProgramArguments) ? job.ProgramArguments : [];
  if (args[0] !== appPaths(app).exe || args[1] !== "--agent") return "fail:program";
  if (!Array.isArray(job.WatchPaths) || !job.WatchPaths.includes(dropFolderOf(settings, home))) return "fail:watch";
  const loaded = deps.run(PROGRAMS.launchctl, ["print", `gui/${deps.uid}/${AGENT_LABEL}`], { encoding: "utf8", timeout: 10000 });
  return loaded?.status === 0 ? "ok" : "fail:not-loaded";
}

/** A launch agent's file as an object, read by plutil as JSON, or null when plutil fails or gives no object. jobCheck and the upkeep
    check both read their agent's file with it. */
function plistOf(file, deps) {
  const read = deps.run(PROGRAMS.plutil, ["-convert", "json", "-o", "-", "--", file], { encoding: "utf8", timeout: 10000 });
  if (read?.status !== 0) return null;
  try {
    const plist = JSON.parse(String(read.stdout));
    return plist !== null && typeof plist === "object" && !Array.isArray(plist) ? plist : null;
  } catch {
    return null;
  }
}

/** The upkeep check (health-upkeep.js) with this Mac's looks: the agent's file in the real home, read by plutil, and launchctl asked
    whether its job is loaded. */
function upkeepOf({ app, realHome, deps }) {
  return upkeepCheck({
    home: realHome,
    app,
    exists: existsSync,
    read: (file) => plistOf(file, deps),
    loaded: () => deps.run(PROGRAMS.launchctl, ["print", `gui/${deps.uid}/${UPKEEP_LABEL}`], { encoding: "utf8", timeout: 10000 })?.status === 0
  });
}

/** Whether Claude Code is here, new enough for her folder's guard, and signed in, with its version (or null). Its email is never
    read out of what is known of it, and its plan only by seatCheck. `state` is claudeState's, when the caller has asked already. With `home` and the copy's `build` (b and its number), one that passes those is `fail:chat`
    when the last test of that version with that build failed (chat-selftest.js): her chat in the app is shut on it. A Mac whose
    chat was never opened has no test, and a git checkout is not asked. */
export function claudeCheck({ realHome, tools, home, build, deps = {}, state = claudeState({ home: realHome, tools, run: withDefaults(deps).run }) }) {
  const version = typeof state.version === "string" ? state.version : null;
  const result = !state.here ? "fail:missing" : !state.enough ? "fail:old" : !state.signedIn ? "fail:signed-out" : "ok";
  const shut = result === "ok" && Boolean(home) && Boolean(build) && lastTried(home, { claude: version, build }) === "failed";
  return { result: shut ? "fail:chat" : result, version };
}

/** The seat: whether this Mac's Claude, as claudeState found it, is signed in on the Team plan. "ok" on it, "fail:other" on another,
    "skipped:unknown" when it is not signed in or says no plan. The plan's name goes no further. */
export function seatCheck({ signedIn, plan }) {
  if (!signedIn || !plan) return "skipped:unknown";
  return plan === "team" ? "ok" : "fail:other";
}

const SHUT = ["refused", "locked", "missing", "error"];

/** Whether the import's last look at each of its places (drop, episodes, downloads, in that order) found it shut. Only each place's
    state is read of the import's note. Skipped when BRIMM Video's folder is gone. */
export function accessCheck({ home, settings }) {
  if (rootGone(settings.root)) return "skipped:no-root";
  const places = readAccess(home).places;
  for (const place of ["drop", "episodes", "downloads"]) {
    const state = places?.[place]?.state;
    if (SHUT.includes(state)) return `fail:${state}`;
  }
  return "ok";
}

/** Whether BRIMM Video's folder and its Episodes are there. */
export function rootCheck({ settings }) {
  return rootGone(settings.root) || rootGone(episodesFolder(settings.root)) ? "fail:gone" : "ok";
}

/** Whether the home's disk has at least FREE_FLOOR free. A disk that cannot be asked counts as low. */
export function diskCheck({ home, deps = {} }) {
  try {
    return withDefaults(deps).free(home) < FREE_FLOOR ? "fail:low" : "ok";
  } catch {
    return "fail:low";
  }
}

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/** Her folder's four files, by their paths in it, each with the code its bytes give when they are not what the installer writes, in
    the order they are compared. */
const FOLDER_FILES = [
  [".claude/settings.json", "settings"],
  [".claude/skills/brimm-edit/SKILL.md", "skill"],
  ["CLAUDE.md", "claude-md"],
  [".claude/skills/brimm-edit/script.md", "script"]
];

/** The parts of the strict lock lockBroken names, in the order the check names them. */
const LOCK_PARTS = ["hooks", "guard", "bypass", "auto"];

/** Whether anything is at `path`: a file, a folder or a link to nowhere. Anything that cannot be looked at counts as there, since then
    it is not known that nothing is. */
const somethingAt = (path) => {
  try {
    lstatSync(path);
    return true;
  } catch (e) {
    return e?.code !== "ENOENT";
  }
};

/** Whether her folder is as the installer writes it for this copy's checkout and node, under the lock in effect from this Mac's
    settings (effectiveLock, strict while OPEN_LOCK_CLAUDE is null), and nothing on this Mac
    would loosen that lock. The first that holds gives its code: a file missing; its settings not an object; a part of the lock gone
    (lockBroken); a settings.local.json beside its settings; the user's settings turning hooks off; managed settings turning hooks off
    or letting only managed hooks run; then each file's bytes. Skipped when this Mac has no folder of hers. No file's text is kept. */
export function folderCheck({ home, checkout, node, deps = {} }) {
  let folder;
  try {
    folder = realpathSync.native(studioFolder(home));
  } catch {
    return "skipped:no-folder";
  }
  // The lock the installer writes her folder with (settings.js studio): the lock in effect from this Mac's settings, strict while
  // OPEN_LOCK_CLAUDE is null, and with the open lock the facts of this Mac it is written for.
  const own = readSettings(home).settings ?? null;
  const lock = lockFor(own, deps.loosened);
  const facts = lock === "open" ? factsFor(home, own, deps.loosened) : undefined;
  const want = studioFiles({ checkout, node, folder, lock, facts });
  // Once the two weeks of the move are over, the short skill is as good as today's (chat-move.js): her chat in the app writes it then.
  const installed = isInstalled(deps.build ?? buildOf(checkout));
  const { over } = oldChat(home, { installed, keep: keepsClaudeApp(own), now: deps.now ?? Date.now(), shipped: deps.chatShipped });
  const short = over ? studioFiles({ checkout, node, folder, lock, facts, moved: true })[".claude/skills/brimm-edit/SKILL.md"] : null;
  const have = {};
  for (const [name] of FOLDER_FILES) {
    try {
      have[name] = readFileSync(join(folder, name));
    } catch {
      return "fail:missing";
    }
  }
  let settings;
  try {
    settings = JSON.parse(have[".claude/settings.json"].toString("utf8"));
  } catch {
    return "fail:settings";
  }
  if (!isObject(settings)) return "fail:settings";
  const broken = lock === "open" ? lockBroken(settings, { checkout, folder, lock, facts, node: studioNodeOf(own) }) : lockBroken(settings, { checkout, folder });
  const part = LOCK_PARTS.find((p) => broken.includes(p));
  if (part) return `fail:${part}`;
  if (somethingAt(join(folder, ".claude", "settings.local.json"))) return "fail:local";
  const [[, user], ...managed] = sources({ home, deps: deps.loosened });
  if (user?.disableAllHooks === true) return "fail:user-hooks";
  if (managed.some(([, set]) => set?.disableAllHooks === true || set?.allowManagedHooksOnly === true)) return "fail:managed-hooks";
  const asWritten = (name, text) => text !== null && have[name].equals(Buffer.from(text));
  for (const [name, code] of FOLDER_FILES) if (!asWritten(name, want[name]) && !(code === "skill" && asWritten(name, short))) return `fail:${code}`;
  return "ok";
}

/** Where this Mac keeps the highest build it has run, beside its settings. */
export const highestBuildFile = (home) => join(dirname(settingsFile(home)), "highest-build.json");

const wholeBuild = (n) => Number.isSafeInteger(n) && n > 0;

/** The highest build this Mac has run: a whole number above 0, or null when there is none that can be read. Never throws. */
export function readHighestBuild(home) {
  try {
    const build = JSON.parse(readFileSync(highestBuildFile(home), "utf8"))?.build;
    return wholeBuild(build) ? build : null;
  } catch {
    return null;
  }
}

/** Keeps the higher of `build` and the highest build kept, written to a temp name beside the file and renamed over it, so the kept
    build never goes down. Never throws. */
export function noteHighestBuild(home, build) {
  const file = highestBuildFile(home);
  const temp = `${file}.${process.pid}.tmp`;
  try {
    const kept = readHighestBuild(home);
    const highest = Math.max(kept ?? 0, wholeBuild(build) ? build : 0);
    if (highest === 0 || highest === kept) return;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temp, `${JSON.stringify({ version: 1, build: highest })}\n`);
    renameSync(temp, file);
  } catch {
    try {
      rmSync(temp, { force: true });
    } catch {}
  }
}

/** Whether this copy's update is finished and ended well, and the Mac has not gone back to an older build than one it has run: in
    this order, "fail:older", "fail:unfinished", "fail:<the last run's code>", "fail:<the code upkeep's last update of this build
    ended with>" (updateFault, which passes over a finish's own failure, since by then the finish has been made good), else "ok". */
export function updateCheck({ home, build }) {
  const highest = readHighestBuild(home);
  if (highest !== null && highest > build.build) return "fail:older";
  if (unfinishedBy(readSetUp(home), build)) return "fail:unfinished";
  const last = readLastRun(home);
  if (last !== null && last !== "ok") return `fail:${last}`;
  const upkept = updateFault(readUpkeep(home), build);
  if (upkept !== "") return `fail:${upkept}`;
  return "ok";
}

/** The flags of a file opened to write, make, cut short or add to it. */
const WRITES = nodeFs.constants.O_WRONLY | nodeFs.constants.O_RDWR | nodeFs.constants.O_CREAT | nodeFs.constants.O_TRUNC | nodeFs.constants.O_APPEND;
/** Whether `flags`, as openSync or readFileSync takes them, open a file only to read it: none, "r", or a number with none of WRITES. */
const readsOnly = (flags) => flags === undefined || flags === "r" || (typeof flags === "number" && (flags & WRITES) === 0);
/** A refusal, for a file READ_ONLY_FS would open to write. */
const refuseWrite = () => {
  throw new Error("Studio Check writes nothing.");
};
/** node:fs for reading only: the calls the design file's read and the kit's make (design-store.js, kit-check.js), each file opened
    only to read it. What reads through it keeps nothing: a call that would change a file or a folder is not there, or is refused. */
const READ_ONLY_FS = Object.freeze({
  constants: nodeFs.constants,
  openSync: (path, flags, mode) => (readsOnly(flags) ? nodeFs.openSync(path, flags, mode) : refuseWrite()),
  readFileSync: (file, options) => (readsOnly(options?.flag) ? nodeFs.readFileSync(file, options) : refuseWrite()),
  closeSync: nodeFs.closeSync,
  fstatSync: nodeFs.fstatSync,
  readdirSync: nodeFs.readdirSync,
  statSync: nodeFs.statSync
});

/** The advisory checks (health-status.js ADVISORY), each as `behind` finds it in a chat (kit-check.js designLine and kitLine): `design`,
    whether the design file the settings name can be read and passes Studio's check (design-store.js currentDesign): "ok", "fail:unread"
    or "fail:bad", whatever stands in for it; and `kit`, whether HyperFrames' brand kit, as this Mac's app last fetched it, holds that
    file (kit-check.js kitState): "ok" when in step, "fail:behind" when it holds an older one, and "skipped:unknown" when no kit is known
    to hold a file of its name, or when the file itself cannot be used, since no kit is compared with what stands in for it. Both look
    in `home`, Studio's own, as the chat's lines do, and read through READ_ONLY_FS: this Mac's last good copy is kept by a chat or a
    new project, never here, since Studio Check writes nothing. Neither stops the status: a read that throws (only a copy of Studio
    with its built-in design file missing) gives "fail:unread" and "skipped:unknown". `deps.design` may stand in for currentDesign. */
export function designChecks({ home, settings, deps = {} }) {
  const read = deps.design ?? currentDesign;
  try {
    const design = read({ settings, home, fs: READ_ONLY_FS });
    if (design.source !== "file") return { design: design.reason === "bad" ? "fail:bad" : "fail:unread", kit: "skipped:unknown" };
    const state = kitState({ home, name: basename(designFileOf(settings)), sha256: design.sha256, fs: READ_ONLY_FS });
    return { design: "ok", kit: state === "in-step" ? "ok" : state === "behind" ? "fail:behind" : "skipped:unknown" };
  } catch {
    return { design: "fail:unread", kit: "skipped:unknown" };
  }
}

/** Whether version `a` is above, the same as or below `b`, part by part as numbers: above 0, 0 or below 0. */
const compareVersions = (a, b) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/** The version of the Claude app's own Claude Code in `realHome`: the highest version folder that holds the app's copy as a file, at
    the place appVersionOf takes, and null when there is none. */
export function claudeAppVersion(realHome) {
  const root = join(realHome, "Library", "Application Support", "Claude", "claude-code");
  let versions;
  try {
    versions = readdirSync(root);
  } catch {
    return null;
  }
  let best = null;
  for (const version of versions) {
    let copies;
    try {
      copies = readdirSync(join(root, version));
    } catch {
      continue;
    }
    const holds = copies.some((copy) => {
      const exe = join(root, version, copy, "claude.app", "Contents", "MacOS", "claude");
      if (appVersionOf(exe, realHome) !== version) return false;
      try {
        return statSync(exe).isFile();
      } catch {
        return false;
      }
    });
    if (holds && (best === null || compareVersions(version, best) > 0)) best = version;
  }
  return best;
}

/** `path` with its links followed, or as it is given when that cannot be done. */
const realOr = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

/** A version of digits and dots, or null. */
const dottedOrNull = (version) => (typeof version === "string" && DOTTED.test(version) ? version : null);

/** Runs every check of this Mac and gives the status, its checks in CHECKS order and then the advisory ones (ADVISORY, designChecks
    and seatCheck).
    The app's and the tools' real paths are taken first, as the installer takes them, and every path after that is from these. The guard
    and the pipeline, the slow ones, run last. With `copyChecked`, the engine has just run the deep copy check itself, so copy is "ok" and
    is not run again. Throws when this Mac's settings cannot be read. Writes nothing. */
export async function runHealth({ home, app, build, now = Date.now(), tools, copyChecked = false, deps = {} }) {
  app = realOr(app);
  tools = realOr(tools ?? appPaths(app).tools);
  const realHome = programHome(home, deps.env ?? process.env);
  const d = {
    ...DEFAULT_DEPS,
    guard: ({ checkout, node }) => runGuardCases({ checkout, node }).result,
    runPipeline,
    // Only the app's own folder, then /opt/homebrew/bin and /usr/local/bin, are looked in, and no BRIMM_WHISPER_MODEL stands in for
    // the installed model. The pipeline's run is reached through the deps, so that a test can stand in for it while the choice of
    // programs stays this one.
    pipeline: ({ home, tools }) => d.runPipeline({ home, tools: findPrograms({ bin: tools, env: { HOME: realHome, PATH: "" } }) }),
    macos: systemVersion,
    claudeApp: claudeAppVersion,
    env: process.env,
    loosened: {},
    ...deps
  };
  const { settings } = readSettings(home);
  if (!settings) throw new Error("This Mac's BRIMM Video settings cannot be read.");
  const { checkout } = appPaths(app);
  const node = join(tools, "node");
  const copy = buildOf(checkout);
  // Claude Code is asked who is signed in once, for its check and for the seat's.
  const signed = claudeState({ home: realHome, tools, run: withDefaults(d).run });
  const claude = claudeCheck({ realHome, tools, home, build: isInstalled(copy) && !copy.broken ? `b${copy.build}` : null, deps: d, state: signed });
  // The installer leaves her folder unwritten only when Claude Code is missing or too old. With any other claude result it wrote her
  // folder, so one that is not there now is missing, not a check that could not be made.
  const folder = folderCheck({ home, checkout, node, deps: { ...d, now } });
  const checks = {
    copy: copyChecked ? "ok" : copyCheck({ app, tools, checkout, deps: d }),
    notarized: notarizedCheck({ app, deps: d }),
    place: placeCheck({ app, realHome }),
    job: jobCheck({ app, home, realHome, settings, deps: d }),
    upkeep: upkeepOf({ app, realHome, deps: d }),
    folder: folder === "skipped:no-folder" && !["fail:missing", "fail:old"].includes(claude.result) ? "fail:missing" : folder,
    claude: claude.result,
    access: accessCheck({ home, settings }),
    root: rootCheck({ settings }),
    disk: diskCheck({ home, deps: d }),
    update: updateCheck({ home, build }),
    ...designChecks({ home, settings, deps: d }),
    seat: seatCheck(signed)
  };
  // Neither of the two may stop the status: one that throws is its check's could-not-run.
  checks.guard = await Promise.resolve().then(() => d.guard({ checkout, node })).catch(() => "fail:could-not-run");
  checks.pipeline = await Promise.resolve().then(() => d.pipeline({ home, tools })).catch(() => "fail:could-not-run");
  return {
    schema: STATUS_SCHEMA,
    machine: settings.machine,
    written: hourOf(now),
    macos: dottedOrNull(d.macos()),
    app: { version: build.version, build: build.build, commit: build.short },
    setUp: readSetUp(home),
    updates: updatesOf(settings),
    claudeCode: claude.version,
    claudeApp: dottedOrNull(d.claudeApp(realHome)),
    checks: Object.fromEntries([...CHECKS, ...ADVISORY].map((name) => [name, checks[name]]))
  };
}

/** A day, in milliseconds: the shared copy is written again once it is this old, even when nothing but the hour changed. */
const DAY_MS = 86400000;

/** Writes this Mac's own copy of the status: to a temp name beside it, then renamed over it. Gives whether it was written; never
    throws. */
function writeLocal(home, text) {
  const file = localStatusFile(home);
  const temp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temp, text);
    renameSync(temp, file);
    return true;
  } catch {
    try {
      rmSync(temp, { force: true });
    } catch {}
    return false;
  }
}

/** Whether `path` is `folder` or is inside it. */
const atOrInside = (path, folder) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);

/** What became of the shared copy, in this order: "refused" for a status that does not hold to the schema (the last guard before
    Dropbox), "no-root" when BRIMM Video's folder is gone (and nothing is made), "in-drop" when its status folder would be in the drop
    folder, "unchanged" when the copy there differs only in its hour, and that hour is not still to come and is less than a day old,
    else "written" or "failed". The copy there is read only when Dropbox has brought it down (isWhole, which never brings it down): a
    read of a placeholder could hold the run, so one that is not whole is neither read nor compared, and the status is written. */
function writeShared(status, text, { home, settings, now, writer, deps = {} }) {
  const { isWhole: whole = isWhole, readFile = (path) => readFileSync(path, "utf8") } = deps;
  if (statusFault(status) !== "") return "refused";
  if (!settings || rootGone(settings.root)) return "no-root";
  const folder = studioStatusFolder(settings.root);
  if (atOrInside(fold(realOf(folder)), fold(realOf(dropFolderOf(settings, home))))) return "in-drop";
  if (!existsSync(folder)) {
    // Another Mac's Dropbox may bring the folder in between the look and the make.
    try {
      mkdirSync(folder);
    } catch (e) {
      if (e?.code !== "EEXIST") throw e;
    }
  }
  const file = join(folder, statusFileName(status.machine));
  try {
    if (whole(file)) {
      const old = JSON.parse(readFile(file));
      const age = now - hourStart(old.written);
      if (isDeepStrictEqual({ ...old, written: "" }, { ...status, written: "" }) && age >= 0 && age < DAY_MS) return "unchanged";
    }
  } catch {}
  (writer ?? textWriter({ work: runsFolder(home) }))(file, text, { replace: true });
  return "written";
}

/** Writes `status` twice, the same text in both: this Mac's own copy beside its settings, and the shared copy in BRIMM Video's status
    folder, by Dropbox's safe writer. Gives { local, shared }, `shared` as writeShared gives it, or "failed" when it threw. A status
    that does not hold to the schema is written to neither copy: { local: false, shared: "refused" }, both files left as they were.
    `deps` may stand in for isWhole and the read of the shared copy. Never throws. */
export function writeStatus(status, { home, settings, now = Date.now(), writer, deps } = {}) {
  let text;
  try {
    if (statusFault(status) !== "") return { local: false, shared: "refused" };
    text = JSON.stringify(status, null, 2) + "\n";
  } catch {
    return { local: false, shared: "refused" };
  }
  const local = writeLocal(home, text);
  try {
    if (settings === undefined) settings = readSettings(home).settings;
    return { local, shared: writeShared(status, text, { home, settings, now, writer, deps }) };
  } catch {
    return { local, shared: "failed" };
  }
}

/** Runs every check, writes the status and keeps the highest build, giving { status, written } (writeStatus's answer), or null when
    this copy is not installed, its build file is broken, or this Mac's settings cannot be read. */
async function checkAndWrite({ home, app, tools, build, now = Date.now(), copyChecked = false, deps = {} }) {
  if (!isInstalled(build) || build.broken) return null;
  const { settings } = readSettings(home);
  if (!settings) return null;
  const status = await runHealth({ home, app, tools, build, now, copyChecked, deps });
  const written = writeStatus(status, { home, settings, now });
  noteHighestBuild(home, build.build);
  return { status, written };
}

/** Studio Check: runs every check of this installed copy, writes the status twice and keeps the highest build, and gives the status.
    Gives null and writes nothing when this copy is not installed, its build file is broken, or this Mac's settings cannot be read. */
export async function studioCheck(options) {
  return (await checkAndWrite(options))?.status ?? null;
}

/** What `node health.js run` says on a checkout, which is not an installed copy. */
export const DEV_CHECK = "Studio Check runs only in BRIMM Video Studio as installed from its app. This copy is a checkout, so nothing was checked and nothing was written.";

/** What `node health.js` says to words it does not know. */
const USAGE = "Usage: node health.js run [--print]";
/** What `node health.js run` says when this copy's own build file cannot be read. */
const BROKEN_CHECK ="BRIMM Video Studio's own build file cannot be read on this Mac, so Studio Check wrote nothing. Open BRIMM Video Studio and choose Repair.";
/** What `node health.js run` says when this Mac's settings cannot be read. */
const NO_SETTINGS_CHECK ="This Mac's BRIMM Video settings cannot be read, so Studio Check wrote nothing.";

/** What `node health.js run` says of the shared copy, by writeStatus's `shared`. */
const SHARED_LINES = {
  written: "Shared copy: written.",
  unchanged: "Shared copy: not changed since it was last written.",
  refused: "Shared copy: not written, since the status does not hold to its schema.",
  "no-root": "Shared copy: not written, since BRIMM Video's folder is not there.",
  "in-drop": "Shared copy: not written, since its folder would be inside the drop folder.",
  failed: "Shared copy: could not be written."
};

/** What `node health.js` says when it stops on an error: a sentence of its own, since an error's message may name a folder. */
const STOPPED = "Studio Check stopped on an error of its own.";

/** This file's own checkout: the folder that holds tool/. */
const OWN_CHECKOUT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** `node health.js run [--print]`: { text, status } to print, or { fault } for words it does not know. With --print, the status and
    nothing written; without, the status written and a line on what became of the shared copy. */
export async function command(argv, { home = studioHome(), checkout = OWN_CHECKOUT, now = Date.now(), deps = {} } = {}) {
  const print = argv.length === 2 && argv[0] === "run" && argv[1] === "--print";
  if (!(print || (argv.length === 1 && argv[0] === "run"))) return { fault: USAGE };
  const build = buildOf(checkout);
  if (!isInstalled(build)) return { text: DEV_CHECK + "\n", status: 0 };
  if (build.broken) return { text: BROKEN_CHECK + "\n", status: 1 };
  if (!readSettings(home).settings) return { text: NO_SETTINGS_CHECK + "\n", status: 1 };
  const app = resolve(checkout, "..", "..", "..");
  if (print) return { text: JSON.stringify(await runHealth({ home, app, build, now, deps }), null, 2) + "\n", status: 0 };
  const done = await checkAndWrite({ home, app, build, now, deps });
  if (!done) return { text: NO_SETTINGS_CHECK + "\n", status: 1 };
  return { text: `${JSON.stringify(done.status, null, 2)}\n${SHARED_LINES[done.written.shared]}\n`, status: 0 };
}

if (isMain(import.meta.url)) {
  try {
    const out = await command(process.argv.slice(2));
    if (out.fault) {
      process.stderr.write(out.fault + "\n");
      process.exitCode = 2;
    } else {
      process.stdout.write(out.text);
      process.exitCode = out.status;
    }
  } catch {
    // A home that cannot be its home is said in homeRefusal's words, with the home as it was given; anything else in a sentence of
    // its own.
    process.stderr.write(`${homeRefusal(process.env) || STOPPED}\n`);
    process.exitCode = 2;
  }
}

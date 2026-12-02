// Studio Check: what an installed Mac checks of itself at the end of every setup, repair and update. Each check gives "ok",
// "fail:<code>" with a code of its own list (health-status.js) or "skipped:<code>", and keeps nothing of what a program printed:
// no path, file name, episode, person's name, email or log line. Every program is reached through `deps`, so the tests give
// stand-ins. Design: docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md, section 3.
import { existsSync, statfsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { readAccess } from "./access.js";
import { AGENT_LABEL } from "./busy.js";
import { claudeState, copyFault } from "./setup/checks.js";
import { dropFolderOf, episodesFolder, rootGone } from "./settings.js";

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

/** Where the parts of a copy of the app are: its checkout, its tools folder, its node and its own program. */
export function appPaths(app) {
  const tools = join(app, "Contents", "Resources", "node", "bin");
  return { checkout: join(app, "Contents", "Resources", "Studio"), tools, node: join(tools, "node"), exe: join(app, "Contents", "MacOS", "BRIMM Video Studio") };
}

/** Whether this copy is whole, by the installer's own deep check, signature and all. Only whether it found something is kept. */
export function copyCheck({ app, tools, checkout, deps = DEFAULT_DEPS }) {
  const fault = deps.copyFault({ app, tools, checkout, programs: { codesign: PROGRAMS.codesign }, deep: true });
  return fault === "" ? "ok" : "fail:damaged";
}

/** Whether macOS takes this copy as notarized: spctl must accept it and say its source is Notarized Developer ID. */
export function notarizedCheck({ app, deps = DEFAULT_DEPS }) {
  const ran = deps.run(PROGRAMS.spctl, ["-a", "-t", "exec", "-vv", app], { encoding: "utf8", timeout: 60000 });
  const said = `${ran?.stdout ?? ""}\n${ran?.stderr ?? ""}`;
  return ran?.status === 0 && /source=Notarized Developer ID/.test(said) ? "ok" : "fail:rejected";
}

/** Whether this copy is in an Applications folder (the system's or the home's), and not in macOS's holding place for an app that
    was opened where it was downloaded. */
export function placeCheck({ app, realHome }) {
  if (app.includes("/AppTranslocation/")) return "fail:translocated";
  const folder = dirname(app);
  return folder === "/Applications" || folder === join(realHome, "Applications") ? "ok" : "fail:elsewhere";
}

/** Whether the import's launch agent is there, runs this copy's program as the agent, watches this Mac's drop folder, and is loaded. */
export function jobCheck({ app, home, realHome, settings, deps = DEFAULT_DEPS }) {
  const file = join(realHome, "Library", "LaunchAgents", `${AGENT_LABEL}.plist`);
  if (!existsSync(file)) return "fail:missing";
  const read = deps.run(PROGRAMS.plutil, ["-convert", "json", "-o", "-", "--", file], { encoding: "utf8", timeout: 10000 });
  if (read?.status !== 0) return "fail:missing";
  let job;
  try {
    job = JSON.parse(String(read.stdout));
  } catch {
    return "fail:missing";
  }
  if (job === null || typeof job !== "object" || Array.isArray(job)) return "fail:missing";
  const args = Array.isArray(job.ProgramArguments) ? job.ProgramArguments : [];
  if (args[0] !== appPaths(app).exe || args[1] !== "--agent") return "fail:program";
  if (!Array.isArray(job.WatchPaths) || !job.WatchPaths.includes(dropFolderOf(settings, home))) return "fail:watch";
  const loaded = deps.run(PROGRAMS.launchctl, ["print", `gui/${deps.uid}/${AGENT_LABEL}`], { encoding: "utf8", timeout: 10000 });
  return loaded?.status === 0 ? "ok" : "fail:not-loaded";
}

/** Whether Claude Code is here, new enough for her folder's guard, and signed in, with its version (or null). Its email and plan are
    never read out of what is known of it. */
export function claudeCheck({ realHome, tools, deps = DEFAULT_DEPS }) {
  const state = claudeState({ home: realHome, tools, run: deps.run });
  const version = typeof state.version === "string" ? state.version : null;
  const result = !state.here ? "fail:missing" : !state.enough ? "fail:old" : !state.signedIn ? "fail:signed-out" : "ok";
  return { result, version };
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
export function diskCheck({ home, deps = DEFAULT_DEPS }) {
  try {
    return deps.free(home) < FREE_FLOOR ? "fail:low" : "ok";
  } catch {
    return "fail:low";
  }
}

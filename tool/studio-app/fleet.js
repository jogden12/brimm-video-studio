// What the Mac Studio reads of the installed Macs: the list of Macs in fleet.json in the releases folder, each Mac's Studio Check
// status file in BRIMM Video's .studio-status, the releases of shipped.json and the items of the live appcast. It judges them here
// with pure functions, which take what has already been read and checked and touch no file, clock or network. Whatever it prints
// holds no text taken from a file but the names listed in fleet.json and the values of a status that passed statusFault.
import { CHECKS, hourOf, hourStart } from "../health-status.js";
import { machineFault, statusFileName } from "../settings.js";
import { newestFor } from "../update-check.js";

/** A Mac is quiet when it has sent no report for 3 days. */
export const QUIET_MS = 259200000;
/** A week, for what has happened lately. */
export const WEEK_MS = 604800000;
/** A Mac is behind when it reports an older build more than a day after its channel's newest build reached that channel. */
export const BEHIND_MS = 86400000;
/** A build is promoted no sooner than a day after it was published. */
export const PROMOTE_WAIT_MS = 86400000;

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const MAC_KEYS = ["machine", "updates"];
const macWhole = (mac) =>
  isObject(mac) &&
  Object.keys(mac).length === MAC_KEYS.length &&
  MAC_KEYS.every((key) => Object.hasOwn(mac, key)) &&
  typeof mac.machine === "string" &&
  machineFault(mac.machine) === "" &&
  (mac.updates === "early" || mac.updates === "proven");

/** Why fleet.json's list will not do, or "": version 1, a list of Macs each with a name and early or proven, no two of one file name. */
export function fleetFault(list) {
  if (!isObject(list) || list.version !== 1 || !Array.isArray(list.macs) || list.macs.length === 0) return "fleet.json is not version 1 with a list of Macs.";
  if (!list.macs.every(macWhole)) return "A Mac in fleet.json is not a name and early or proven.";
  const names = list.macs.map((mac) => statusFileName(mac.machine));
  if (new Set(names).size !== names.length) return "Two Macs in fleet.json have one name, or names that make one file name.";
  return "";
}

/** Whether an early Mac's status proves a release: "" when it does, else the first that fails of "build", "commit", "check" and
    "hour". It proves it when it runs that build of that commit, every check passed (a skip has not), and it was written in the hour
    the build was published or later. */
export function proves(status, release) {
  if (status.app.build !== release.build) return "build";
  if (!release.commit.startsWith(status.app.commit)) return "commit";
  if (!CHECKS.every((name) => status.checks[name] === "ok")) return "check";
  if (!(hourStart(status.written) >= hourStart(hourOf(Date.parse(release.published))))) return "hour";
  return "";
}

/** Which published build promotion is for, and what it waits for: null when no release still unpromoted is in the feed; else the
    highest such build, with waits holding "canary" when no Mac listed as early has a status that proves it, then "day" when it was
    published less than a day ago, from the hour that day is up, and ready when it waits for nothing. */
export function promoteOf({ list, statuses, items, shipped, now }) {
  const inFeed = new Set(items.map((item) => item.build));
  const open = shipped.filter((release) => release.promoted === null && inFeed.has(release.build));
  if (open.length === 0) return null;
  const release = open.reduce((high, each) => (each.build > high.build ? each : high));
  const published = Date.parse(release.published);
  const proved = list.macs.some((mac) => mac.updates === "early" && statuses[mac.machine]?.status && proves(statuses[mac.machine].status, release) === "");
  const waits = [];
  if (!proved) waits.push("canary");
  if (now - published < PROMOTE_WAIT_MS) waits.push("day");
  return { build: release.build, ready: waits.length === 0, waits, from: hourOf(published + PROMOTE_WAIT_MS) };
}

/** One Mac's standing, from the list's entry and what was read of its status file (null for none, { unreadable: true } or
    { status }): healthy, unhealthy, behind or quiet, what it was before it went quiet, its reasons, its skipped checks, its
    channel's newest build and the hour that reached the channel, whether to say so at once, and whether it has been quiet a week.
    waiting is the build promotion waits on an early Mac for, or null. */
export function standing({ mac, entry, items, shipped, waiting, now }) {
  const waitedFor = mac.updates === "early" && waiting !== null;
  const none = { machine: mac.machine, verdict: "quiet", was: null, build: null, setUp: null, updates: null, listed: mac.updates, reasons: [], skipped: [], since: null, newest: null, reached: null, tell: waitedFor, week: false };
  if (entry === null) return none;
  if (!entry.status) return { ...none, verdict: "unhealthy", reasons: ["unreadable"], tell: true };
  const status = entry.status;
  const reasons = CHECKS.filter((name) => status.checks[name].startsWith("fail:")).map((name) => `${name}:${status.checks[name].slice("fail:".length)}`);
  if (status.updates !== mac.updates) reasons.push("updates");
  if (status.setUp !== null && status.app.build < status.setUp) reasons.push("build-down");
  const skipped = CHECKS.filter((name) => status.checks[name].startsWith("skipped:"));
  const newestItem = newestFor(items, { channel: mac.updates === "early" ? "beta" : "stable", system: status.macos ?? "" });
  const newest = newestItem ? newestItem.build : null;
  const release = newest === null ? undefined : shipped.find((each) => each.build === newest);
  const reachedMs = release === undefined ? -Infinity : Date.parse(mac.updates === "early" ? release.published : (release.promoted ?? release.published));
  const reached = Number.isFinite(reachedMs) ? hourOf(reachedMs) : null;
  const writtenMs = hourStart(status.written);
  const fresh = reasons.length > 0 ? "unhealthy" : newest !== null && status.app.build < newest && writtenMs - reachedMs > BEHIND_MS ? "behind" : "healthy";
  const age = now - writtenMs;
  const quiet = age > QUIET_MS;
  return {
    machine: mac.machine,
    verdict: quiet ? "quiet" : fresh,
    was: quiet ? fresh : null,
    build: status.app.build,
    setUp: status.setUp,
    updates: status.updates,
    listed: mac.updates,
    reasons,
    skipped,
    since: status.written,
    newest,
    reached,
    tell: quiet ? fresh === "unhealthy" || fresh === "behind" || waitedFor : fresh !== "healthy",
    week: quiet && age > WEEK_MS,
  };
}

/** Every listed Mac's standing, in the list's order, and what promotion waits for. */
export function report({ list, statuses, items, shipped, now }) {
  const promote = promoteOf({ list, statuses, items, shipped, now });
  const waiting = promote && promote.waits.includes("canary") ? promote.build : null;
  const macs = list.macs.map((mac) => standing({ mac, entry: statuses[mac.machine] ?? null, items, shipped, waiting, now }));
  return { macs, promote };
}

const saidOf = (mac) => (reason) => {
  if (reason === "updates") return `updates is ${mac.updates}, the list says ${mac.listed}`;
  if (reason === "build-down") return `its build went down from ${mac.setUp}`;
  return reason.replace(":", " ");
};

function lineOf(mac) {
  const { machine, verdict } = mac;
  if (verdict === "healthy") return `${machine}: healthy, build ${mac.build}.` + (mac.skipped.length > 0 ? ` Skipped: ${mac.skipped.join(", ")}.` : "");
  if (verdict === "unhealthy" && mac.build === null) return `${machine}: unhealthy: its status file cannot be read.`;
  if (verdict === "unhealthy") return `${machine}: unhealthy, build ${mac.build}: ${mac.reasons.map(saidOf(mac)).join("; ")}.`;
  if (verdict === "behind") return `${machine}: behind, build ${mac.build}; its channel has had build ${mac.newest} since ${mac.reached}.`;
  const then = mac.was === "unhealthy" || mac.was === "behind" ? ` It was ${mac.was} then.` : "";
  return (mac.since === null ? `${machine}: quiet, no status file.` : `${machine}: quiet since ${mac.since}.`) + then;
}

const WAIT_WORDS = { canary: () => "an early Mac's report", day: (from) => `the day after it was published (from ${from})` };

/** The lines Jason reads: the feed's line first when it could not be read, then one line per Mac in the list's order, then the
    promotion's line when there is one. */
export function linesOf(report, { feedRead = true } = {}) {
  const lines = [];
  if (!feedRead) lines.push("The update feed could not be read, so which build is newest is not known.");
  for (const mac of report.macs) lines.push(lineOf(mac));
  const promote = report.promote;
  if (promote !== null) lines.push(promote.ready ? `Build ${promote.build} is ready to promote.` : `Build ${promote.build} waits for: ${promote.waits.map((wait) => WAIT_WORDS[wait](promote.from)).join("; ")}.`);
  return lines;
}

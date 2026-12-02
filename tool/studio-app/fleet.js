// What the Mac Studio reads of the installed Macs: the list of Macs in fleet.json in the releases folder, each Mac's Studio Check
// status file in BRIMM Video's .studio-status, the releases of shipped.json and the items of the live appcast. It judges them here
// with pure functions, which take what has already been read and checked and touch no file, clock or network. Whatever it prints
// holds no text taken from a file but the names listed in fleet.json and the values of a status that passed statusFault.
import { CHECKS, hourOf, hourStart } from "../health-status.js";
import { machineFault, statusFileName } from "../settings.js";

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

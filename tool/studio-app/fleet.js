// What the Mac Studio reads of the installed Macs: the list of Macs in fleet.json in the releases folder, each Mac's Studio Check
// status file in BRIMM Video's .studio-status, the releases of shipped.json and the items of the live appcast, and the lowest build of
// the get-studio.sh beside this file, below which a build is never promoted (Decided 30). It judges them here
// with pure functions, which take what has already been read and checked and touch no file, clock or network; readStatuses and
// command, at the end, do the reading, through what they are given. Whatever it prints holds no text taken from a file but the
// names listed in fleet.json and the values of a status that passed statusFault. A status file is read only for a Mac on the list,
// and the folder of status files is never listed. The human report also says, in one line after the Macs, when Jason's Dropbox word
// (dropbox-word.js) is due, from this Mac's own BRIMM Video; --json and canary never carry that line.
//
//   node fleet.js [--json] [--releases <folder>] [--root <folder>] [--appcast <file>]
//   node fleet.js canary --build <n> --commit <40 hex> --published <time> [--releases <folder>] [--root <folder>]
import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isWhole, readThrough } from "../dropbox.js";
import { bringWordDown, readWordSync, WORD_SOON_DAYS, WORD_WORDS, wordState } from "../dropbox-word.js";
import { ADVISORY, CHECKS, hourOf, hourStart, statusFault } from "../health-status.js";
import { studioHome } from "../home.js";
import { isMain } from "../is-main.js";
import { machineFault, readSettings, statusFileName, studioStatusFolder } from "../settings.js";
import { APPCAST_MAX_CHARS, appcastItems, newestFor, USER_AGENT } from "../update-check.js";
import { FEED } from "./build-info.js";
import { lowestOf, readShipped } from "./ship.js";

const DAY_MS = 86400000;

/** A Mac is quiet when it has sent no report for 3 days. */
export const QUIET_MS = 259200000;
/** A week, for what has happened lately. */
export const WEEK_MS = 604800000;
/** A Mac is behind when it reports an older build more than a day after its channel's newest build reached that channel; when
    shipped.json holds no record of that build, when it reached the channel is not known and the Mac is not behind. */
export const BEHIND_MS = 86400000;
/** A build is promoted no sooner than a day after it was published. */
export const PROMOTE_WAIT_MS = 86400000;
/** A status file longer than this is not read: the schema's whole status is far shorter. */
export const STATUS_MAX_BYTES = 16384;
/** How long the live feed is waited for, the response and its body together. */
export const FEED_TIMEOUT_MS = 10000;

const HOUR_MS = 3600000;
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** What was read of `machine`'s status file, or null: only the statuses' own entries count, so that a Mac named "constructor" or
    "__proto__" reads as any other name. */
const entryOf = (statuses, machine) => (Object.hasOwn(statuses, machine) ? statuses[machine] : null);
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
    "hour". It proves it when it runs that build of that commit, every check of CHECKS passed (a skip has not), and it was written in
    the hour the build was published or later. The advisory checks are not looked at, so that they never hold a build back. */
export function proves(status, release) {
  if (status.app.build !== release.build) return "build";
  if (!release.commit.startsWith(status.app.commit)) return "commit";
  if (!CHECKS.every((name) => status.checks[name] === "ok")) return "check";
  if (!(hourStart(status.written) >= hourStart(hourOf(Date.parse(release.published))))) return "hour";
  return "";
}

/** Which published build promotion is for, and what it waits for: null when no release still unpromoted is in the feed, or when the
    highest such build is below `lowest`, get-studio.sh's lowest build, since a build that cannot install itself from the pasted line
    is never promoted (Decided 30); else that build, with waits holding "lowest" when `lowest` is null (not known), "canary" when no
    Mac listed as early has a status that proves it, then "day" when it was published less than a day ago, from the hour that day is
    up, and ready when it waits for nothing. */
export function promoteOf({ list, statuses, items, shipped, now, lowest }) {
  const inFeed = new Set(items.map((item) => item.build));
  const open = shipped.filter((release) => release.promoted === null && inFeed.has(release.build));
  if (open.length === 0) return null;
  const release = open.reduce((high, each) => (each.build > high.build ? each : high));
  const known = Number.isSafeInteger(lowest);
  if (known && release.build < lowest) return null;
  const published = Date.parse(release.published);
  const proved = list.macs.some((mac) => mac.updates === "early" && entryOf(statuses, mac.machine)?.status && proves(entryOf(statuses, mac.machine).status, release) === "");
  const waits = [];
  if (!known) waits.push("lowest");
  if (!proved) waits.push("canary");
  if (now - published < PROMOTE_WAIT_MS) waits.push("day");
  return { build: release.build, ready: waits.length === 0, waits, from: hourOf(published + PROMOTE_WAIT_MS) };
}

/** The advisory checks a status holds, in their order (a Mac on a build before them has none, or design and kit alone, and
    statusFault lets a status hold those sets whole). */
const advisoryOf = (status) => ADVISORY.filter((name) => Object.hasOwn(status.checks, name));

/** A status's failed advisory checks, each as `name:code`, in their order. */
const notesOf = (status) => advisoryOf(status).filter((name) => status.checks[name].startsWith("fail:")).map((name) => `${name}:${status.checks[name].slice("fail:".length)}`);

/** Notes as a line words them: "Note: kit behind." */
const noteWords = (notes) => `Note: ${notes.map((note) => note.replace(":", " ")).join("; ")}.`;

/** The note on Jason's Dropbox word at `now` (ms), from `read` (dropbox-word.js readWordSync), or null when there is nothing to say:
    noteSoon with the days left, rounded up (noteSoonOne for 1), once it is current and lapses in WORD_SOON_DAYS days or fewer;
    noteLapsed once it has lapsed; and noteNone when it has not been given, was taken back, can't be read on this Mac, has a conflicted
    copy beside it, or is from the future (all of which count as not given). */
export function wordNote(read, now) {
  const { state, until } = wordState(read, now);
  if (state === "lapsed") return WORD_WORDS.noteLapsed;
  if (state !== "ok") return WORD_WORDS.noteNone;
  const days = Math.ceil((until - now) / DAY_MS);
  if (days > WORD_SOON_DAYS) return null;
  return days === 1 ? WORD_WORDS.noteSoonOne : WORD_WORDS.noteSoon.replace("<n>", String(days));
}

/** One Mac's standing, from the list's entry and what was read of its status file (null for none, { unreadable: true } or
    { status }): healthy, unhealthy, behind or quiet, what it was before it went quiet, its reasons, its skipped checks, its
    channel's newest build and the hour that reached the channel, whether to say so at once, and whether it has been quiet a week.
    waiting is the build promotion waits on an early Mac for, or null. A failed advisory check is a note, never a reason: it is listed
    beside the Mac and judges nothing, so the verdict and whether to say it at once come from the other checks alone (Jason,
    16 Dec 2026: "No, just list it"). An advisory check's skip says nothing, so it is neither a note nor among the skipped checks. */
export function standing({ mac, entry, items, shipped, waiting, now }) {
  const waitedFor = mac.updates === "early" && waiting !== null;
  const none = { machine: mac.machine, verdict: "quiet", was: null, build: null, setUp: null, updates: null, listed: mac.updates, reasons: [], notes: [], skipped: [], since: null, newest: null, reached: null, tell: waitedFor, week: false };
  if (entry === null) return none;
  if (!entry.status) return { ...none, verdict: "unhealthy", reasons: ["unreadable"], tell: true };
  const status = entry.status;
  const reasons = CHECKS.filter((name) => status.checks[name].startsWith("fail:")).map((name) => `${name}:${status.checks[name].slice("fail:".length)}`);
  const notes = notesOf(status);
  if (status.updates !== mac.updates) reasons.push("updates");
  if (status.setUp !== null && status.app.build < status.setUp) reasons.push("build-down");
  const skipped = CHECKS.filter((name) => status.checks[name].startsWith("skipped:"));
  const newestItem = newestFor(items, { channel: mac.updates === "early" ? "beta" : "stable", system: status.macos ?? "" });
  const newest = newestItem ? newestItem.build : null;
  const release = newest === null ? undefined : shipped.find((each) => each.build === newest);
  const reachedMs = release === undefined ? -Infinity : Date.parse(mac.updates === "early" ? release.published : (release.promoted ?? release.published));
  const reached = Number.isFinite(reachedMs) ? hourOf(reachedMs) : null;
  const writtenMs = hourStart(status.written);
  const fresh = reasons.length > 0 ? "unhealthy" : newest !== null && status.app.build < newest && Number.isFinite(reachedMs) && writtenMs - reachedMs > BEHIND_MS ? "behind" : "healthy";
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
    notes,
    skipped,
    since: status.written,
    newest,
    reached,
    tell: quiet ? fresh === "unhealthy" || fresh === "behind" || waitedFor : fresh !== "healthy",
    week: quiet && age > WEEK_MS,
  };
}

/** Every listed Mac's standing, in the list's order, and what promotion waits for (`lowest` is promoteOf's). */
export function report({ list, statuses, items, shipped, now, lowest }) {
  const promote = promoteOf({ list, statuses, items, shipped, now, lowest });
  const waiting = promote && promote.waits.includes("canary") ? promote.build : null;
  const macs = list.macs.map((mac) => standing({ mac, entry: entryOf(statuses, mac.machine) ?? null, items, shipped, waiting, now }));
  return { macs, promote };
}

const saidOf = (mac) => (reason) => {
  if (reason === "updates") return `updates is ${mac.updates}, the list says ${mac.listed}`;
  if (reason === "build-down") return `its build went down from ${mac.setUp}`;
  return reason.replace(":", " ");
};

/** A Mac's line, with its notes after it when it is not quiet. */
function lineOf(mac) {
  const line = verdictLineOf(mac);
  return mac.verdict === "quiet" || mac.notes.length === 0 ? line : `${line} ${noteWords(mac.notes)}`;
}

function verdictLineOf(mac) {
  const { machine, verdict } = mac;
  if (verdict === "healthy") return `${machine}: healthy, build ${mac.build}.` + (mac.skipped.length > 0 ? ` Skipped: ${mac.skipped.join(", ")}.` : "");
  if (verdict === "unhealthy" && mac.build === null) return `${machine}: unhealthy: its status file cannot be read.`;
  if (verdict === "unhealthy") return `${machine}: unhealthy, build ${mac.build}: ${mac.reasons.map(saidOf(mac)).join("; ")}.`;
  if (verdict === "behind") return `${machine}: behind, build ${mac.build}; its channel has had build ${mac.newest} since ${mac.reached}.`;
  const then = mac.was === "unhealthy" || mac.was === "behind" ? ` It was ${mac.was} then.` : "";
  return (mac.since === null ? `${machine}: quiet, no status file.` : `${machine}: quiet since ${mac.since}.`) + then;
}

const WAIT_WORDS = {
  lowest: () => "get-studio.sh to name the first build that can install itself",
  canary: () => "an early Mac's report",
  day: (from) => `the day after it was published (from ${from})`
};

/** The lines Jason reads: the feed's line first when it could not be read, then one line per Mac in the list's order, then the note
    on Jason's Dropbox word when there is one (`word`, wordNote's), then the promotion's line when there is one. When shipped.json
    could not be used (`shippedFault`), its line takes promotion's place, since which builds are unpromoted is then not known. */
export function linesOf(report, { feedRead = true, shippedFault = null, word = null } = {}) {
  const lines = [];
  if (!feedRead) lines.push("The update feed could not be read, so which build is newest is not known.");
  for (const mac of report.macs) lines.push(lineOf(mac));
  if (word !== null) lines.push(word);
  const promote = report.promote;
  if (shippedFault) lines.push(`shipped.json in the releases folder cannot be used: ${shippedFault}`);
  else if (promote !== null) lines.push(promote.ready ? `Build ${promote.build} is ready to promote.` : `Build ${promote.build} waits for: ${promote.waits.map((wait) => WAIT_WORDS[wait](promote.from)).join("; ")}.`);
  return lines;
}

// MARK: reading the files, and the command

/** What was read of each listed Mac's status file, by its name: null when there is none, { unreadable: true } when it cannot be
    brought down or read, is not a regular file (a link, a folder or a device), is longer than STATUS_MAX_BYTES, is not JSON, does not hold to the schema, names another Mac or was written in
    an hour that starts more than an hour after now (a status proves nothing about the future), and
    { status } when it will do. A status holds to the schema with the advisory checks or without them, so a Mac on a build before them
    reads as it did. The file's name is the Mac's identity: a status names the listed Mac when its machine makes the
    same file name (macOS's curly apostrophe and the list's straight one alike), and fleetFault lets no two listed Macs share one.
    Only each listed Mac's own file is read; the folder is never listed. */
export async function readStatuses({ list, root, deps }) {
  const statuses = Object.create(null);
  for (const mac of list.macs) {
    const file = join(studioStatusFolder(root), statusFileName(mac.machine));
    statuses[mac.machine] = await readStatus(file, mac.machine, deps);
  }
  return statuses;
}

async function readStatus(file, machine, deps) {
  const unreadable = { unreadable: true };
  try {
    let info;
    try {
      info = deps.lstat(file);
    } catch (e) {
      return e?.code === "ENOENT" ? null : unreadable;
    }
    if (!info.isFile()) return unreadable;
    if (!deps.isWhole(file)) await deps.readThrough(file);
    if (deps.size(file) > STATUS_MAX_BYTES) return unreadable;
    const status = JSON.parse(deps.readFile(file));
    if (statusFault(status) !== "" || statusFileName(status.machine) !== statusFileName(machine)) return unreadable;
    if (!(hourStart(status.written) - deps.now <= HOUR_MS)) return unreadable;
    return { status };
  } catch {
    return unreadable;
  }
}

const USAGE = "Usage: node fleet.js [--json] [--releases <folder>] [--root <folder>] [--appcast <file>], or node fleet.js canary --build <n> --commit <40 hex> --published <time>";
const NO_ROOT = "This Mac's settings name no BRIMM Video folder: give --root.";
const NO_FLEET = "There is no fleet.json in the releases folder.";
const NO_EARLY = "No Mac in fleet.json takes new versions early.\n";
const COMMIT = /^[0-9a-f]{40}$/;
const PUBLISHED = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/;

/** The words of `argv` as { canary, json, values } with each flag's value, or null when a word is not one the command takes, a flag
    is given twice, or a flag has no value. */
function wordsOf(argv) {
  const canary = argv[0] === "canary";
  const rest = canary ? argv.slice(1) : argv;
  const takes = canary ? ["--build", "--commit", "--published", "--releases", "--root"] : ["--releases", "--root", "--appcast"];
  const values = {};
  let json = false;
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i];
    if (!canary && word === "--json" && !json) {
      json = true;
      continue;
    }
    if (!takes.includes(word) || Object.hasOwn(values, word) || i + 1 >= rest.length) return null;
    values[word] = rest[++i];
  }
  return { canary, json, values };
}

/** fleet.json in `releases`, as { list } or { fault }. */
function readList(releases, deps) {
  const file = join(releases, "fleet.json");
  if (!deps.exists(file)) return { fault: NO_FLEET };
  let list;
  try {
    list = JSON.parse(deps.readFile(file));
  } catch {
    return { fault: "fleet.json in the releases folder cannot be used: it is not JSON." };
  }
  const why = fleetFault(list);
  return why ? { fault: `fleet.json in the releases folder cannot be used: ${why}` } : { list };
}

/** Whether `text` can be an appcast: a string no longer than APPCAST_MAX_CHARS that holds "<rss". */
const feedText = (text) => typeof text === "string" && text.length <= APPCAST_MAX_CHARS && /<rss\b/.test(text);

/** The appcast's items, from `file` when one is given, else from the live feed: { items, feedRead }, with no items and feedRead
    false when it cannot be read or is not an appcast (feedText). */
async function itemsOf(file, deps) {
  if (file !== undefined) {
    try {
      const text = deps.readFile(file);
      if (!feedText(text)) return { items: [], feedRead: false };
      return { items: appcastItems(text), feedRead: true };
    } catch {
      return { items: [], feedRead: false };
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  timer.unref?.();
  try {
    const response = await deps.fetch(FEED, { headers: { "user-agent": USER_AGENT }, redirect: "error", signal: controller.signal });
    if (!response.ok) return { items: [], feedRead: false };
    const text = await response.text();
    if (!feedText(text)) return { items: [], feedRead: false };
    return { items: appcastItems(text), feedRead: true };
  } catch {
    return { items: [], feedRead: false };
  } finally {
    clearTimeout(timer);
  }
}

/** ship.sh --promote's question: whether an early Mac's status proves the release, as the text and status the command gives. When
    none does, the reason is the first early Mac's: that its status file cannot be read, or why its status does not prove it, naming
    the first of CHECKS that did not pass (proves looks at no advisory check). */
function canaryAnswer(list, statuses, release) {
  const n = release.build;
  const early = list.macs.filter((mac) => mac.updates === "early");
  if (early.length === 0) return { text: NO_EARLY, status: 1 };
  const proving = early.find((mac) => entryOf(statuses, mac.machine)?.status && proves(entryOf(statuses, mac.machine).status, release) === "");
  if (proving) {
    const notes = notesOf(entryOf(statuses, proving.machine).status);
    const passed = notes.length === 0 ? "every check passed." : `every check that can hold a build passed. ${noteWords(notes)}`;
    return { text: `${proving.machine} reports build ${n}, finished, with ${passed}\n`, status: 0 };
  }
  const { machine } = early[0];
  const entry = entryOf(statuses, machine);
  if (entry !== null && !entry.status) return { text: `${machine}'s status file cannot be read.\n`, status: 1 };
  const status = entry?.status;
  const why = status ? proves(status, release) : "build";
  if (why === "commit") return { text: `${machine} reports build ${n} from another commit.\n`, status: 1 };
  if (why === "check") {
    const check = CHECKS.find((name) => status.checks[name] !== "ok");
    return { text: `${machine} reports build ${n} with a check that did not pass: ${check} (${status.checks[check]}).\n`, status: 1 };
  }
  if (why === "hour") return { text: `${machine}'s report of build ${n} is from before it was published.\n`, status: 1 };
  return { text: `No early Mac has reported build ${n} yet.\n`, status: 1 };
}

/** The lowest build of the get-studio.sh in fleet.js's own folder (ship.js's lowestOf), or null when it cannot be read or names
    none. */
function ownLowest() {
  try {
    return lowestOf(readFileSync(new URL("./get-studio.sh", import.meta.url), "utf8"));
  } catch {
    return null;
  }
}

/** The command: { text, status } or { fault }. `deps` gives the home, the time and the ways files and the feed are read, and may give
    `lowest`, get-studio.sh's lowest build, which is else read from the get-studio.sh beside this file. */
export async function command(argv, deps = {}) {
  const words = wordsOf(argv);
  if (words === null) return { fault: USAGE };
  const { canary, json, values } = words;
  let release = null;
  if (canary) {
    const build = values["--build"];
    if (build === undefined || !/^\d+$/.test(build) || !Number.isSafeInteger(Number(build)) || Number(build) <= 0) return { fault: "--build is not a whole number above 0." };
    const commit = values["--commit"];
    if (commit === undefined || !COMMIT.test(commit)) return { fault: "--commit is not a commit's 40 letters." };
    const published = values["--published"];
    if (published === undefined || !PUBLISHED.test(published) || !Number.isFinite(Date.parse(published))) return { fault: "--published is not a time." };
    release = { build: Number(build), commit, published };
  }
  let home;
  try {
    home = deps.home ?? studioHome();
  } catch (e) {
    return { fault: e.message };
  }
  const read = {
    now: deps.now ?? Date.now(),
    readFile: deps.readFile ?? ((p) => readFileSync(p, "utf8")),
    exists: deps.exists ?? existsSync,
    lstat: deps.lstat ?? lstatSync,
    size: deps.size ?? ((p) => statSync(p).size),
    isWhole: deps.isWhole ?? ((p) => isWhole(p)),
    readThrough: deps.readThrough ?? ((p) => readThrough(p)),
    fetch: deps.fetch ?? globalThis.fetch
  };
  const releases = values["--releases"] ?? join(home, "BRIMM Video Work", "App releases");
  const root = values["--root"] ?? readSettings(home).settings?.root;
  if (typeof root !== "string" || root === "") return { fault: NO_ROOT };
  const { list, fault } = readList(releases, read);
  if (fault) return { fault };
  const statuses = await readStatuses({ list, root, deps: read });
  if (canary) return canaryAnswer(list, statuses, release);
  const ledger = readShipped(join(releases, "shipped.json"));
  const shipped = ledger.shipped?.releases ?? [];
  const shippedFault = ledger.fault ?? null;
  const { items, feedRead } = await itemsOf(values["--appcast"], read);
  const made = report({ list, statuses, items, shipped, now: read.now, lowest: deps.lowest !== undefined ? deps.lowest : ownLowest() });
  if (json) return { text: `${JSON.stringify({ feedRead, shippedFault, ...made })}\n`, status: 0 };
  // The word is read from this Mac's BRIMM Video, brought down first when Dropbox holds it here as a placeholder; a file still not whole here counts
  // as not given. Only the human report says it.
  await bringWordDown(root, { readThrough: read.readThrough, whole: read.isWhole });
  const word = wordNote(readWordSync(root, { whole: read.isWhole }), read.now);
  return { text: `${linesOf(made, { feedRead, shippedFault, word }).join("\n")}\n`, status: 0 };
}

if (isMain(import.meta.url)) {
  const made = await command(process.argv.slice(2));
  if (made.fault) {
    process.stderr.write(`${made.fault}\n`);
    process.exitCode = 2;
  } else {
    process.stdout.write(made.text);
    process.exitCode = made.status;
  }
}

// The release's and the promotion's decisions, for ship.sh (Phase 1): the next build number, shipped.json (what was published and
// promoted, and when), the promotion's one edit of the appcast, the lock's files and the verdict on a promotion. ship.sh is zsh glue
// that runs each step; every decision is here, in plain node, so that it runs and is tested on any computer. Nothing here fetches,
// signs or publishes anything. Every release's item is tagged beta, for the early Macs, and promotion takes that one tag off that one
// item, so the proven Macs take it too.
//   node ship.js next <local appcast> <live appcast> <version>          the next build number, when the releases folder's appcast and
//                                                                       the live feed agree on the newest
//   node ship.js record <shipped.json> <build> <version> <commit> <zip> <sha256> <published>
//                                                                       records the release in shipped.json
//   node ship.js release <shipped.json> <build>                         that release's commit and published time, a tab between
//   node ship.js last-promoted <shipped.json>                           the commit of the build promoted last, or nothing
//   node ship.js verdict <shipped.json> <build> <now> <ok|no|none> <canary said file or -> <changed file or -> [flag]…
//                                                                       ends with 0, or with 1 and why the build may not be promoted.
//                                                                       none means fleet.js was not asked, which only without-canary
//                                                                       allows: without that flag it counts as not proved. The changed
//                                                                       file holds git diff --no-renames --name-only's lines, or - when
//                                                                       no build was promoted before. A build below the lowest of the
//                                                                       get-studio.sh beside this file is never promoted, and one
//                                                                       that names no lowest holds every build back
//   node ship.js promote <appcast> <build> <out>                        writes the appcast with that build's beta tag taken off to <out>
//   node ship.js promoted <shipped.json> <build> <at> [flag]…           records the promotion in shipped.json
//   node ship.js launch-words <Core.swift>                              ends with 0, or with 1 when the app does not know the launch words
//   node ship.js page-kinds <storyboard-opening.js>                     ends with 0, or with 1 when that Studio does not know every kind
//                                                                       of page a Mac's storyboards.json may hold (PAGE_KINDS)
//   node ship.js notary <json file>                                     the submission's id and status from notarytool's answer, a tab
//                                                                       between; lines of progress before the answer are passed over
//   node ship.js team <file>                                            the team of the app's signature, from what codesign -dv said
//   node ship.js lowest <get-studio.sh>                                 the first build that can install itself, as get-studio.sh names it
//   node ship.js get-studio-url <sha256>                                the address on the update host of the get-studio.sh of that SHA-256
//   node ship.js pasted-line <sha256> <team> [<build> <zip sha256> [early]]
//                                                                       the line to paste into Terminal that fetches that get-studio.sh,
//                                                                       checks it and runs it
// The flags are now, without-canary and lock-checked. Times are UTC with milliseconds, 2026-12-05T14:03:22.000Z.
// A refusal is said on stdout and ends with 1. A fault in the command is said on stderr and ends with 2.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { VERSION } from "../build.js";
import { isMain } from "../is-main.js";
import { appcastItems } from "../update-check.js";
import { FEED_SIGNED, mayFault, newestBuild, zipName } from "./release.js";

/** The file in the releases folder that records each release and its promotion. */
export const SHIPPED_FILE = "shipped.json";
/** The words the laptops' launchd jobs start the app with, get-studio.sh's take-over among them, which the released commit's app must know. */
export const LAUNCH_WORDS = ["--agent", "--upkeep", "--take-over"];
/**
 * The kinds of page a Mac's storyboards.json may hold: every kind a release has staged, the guide in her side panel's among them. The
 * released commit's tool/storyboard-opening.js must know each, since a Studio that meets a page of a kind it does not know reads the whole
 * file as none, and then refuses every storyboard on that Mac (docs/memory/gotchas.md). A kind is never taken off, since a Mac keeps its
 * pages. It is kept the same as storyboard-opening.js's KINDS by a test (tests/studio-app-ship-js.test.js): a kind added there is added
 * here in the same change.
 */
export const PAGE_KINDS = ["storyboard", "style-board", "guide"];
/**
 * The lock's files: everything under LOCK_FOLDER, and LOCK_FILES. LOCK_FILES names every module the lock runs that is not under
 * LOCK_FOLDER: tool/studio.js, and each file tool/studio/guard.mjs and tool/studio.js import from a relative path, and what those import,
 * through the whole chain (node's own modules left out). It is kept sorted, and kept in step with the code by a test
 * (tests/studio-app-ship-js.test.js) that walks that chain in the repository and fails, naming the file, when a module of it is neither
 * under LOCK_FOLDER nor here: a module the lock comes to run is added here in the same change. The files of her chat in the app, which
 * holds its own lock (chat-lock.js), are here too: every chat-*.js and claude-*.js, as the same test says.
 */
export const LOCK_FOLDER = "tool/studio/";
export const LOCK_FILES = [
  "tool/build.js",
  "tool/chain.js",
  "tool/chat-claude.js",
  "tool/chat-host.js",
  "tool/chat-lock.js",
  "tool/chat-model.js",
  "tool/chat-move.js", "tool/chat-page.js",
  "tool/chat-run.js",
  "tool/chat-selftest.js",
  "tool/chat-store.js",
  "tool/claude-at.js",
  "tool/claude-tmp.js",
  "tool/cuts.js",
  "tool/dropbox.js",
  "tool/episode.js",
  "tool/fetchable.js",
  "tool/gate.js",
  "tool/held.js",
  "tool/helpers.js",
  "tool/home.js",
  "tool/is-main.js",
  "tool/lib.js",
  "tool/loosened.js",
  "tool/loudness.js",
  "tool/names.js",
  "tool/never.js",
  "tool/open-lock.js",
  "tool/places.js",
  "tool/run.js",
  "tool/scan.js",
  "tool/settings.js",
  "tool/shared/text.js",
  "tool/shared/transcript.js",
  "tool/storyboard-opening.js",
  "tool/studio.js",
  "tool/where.js",
];
/** How long after it was published a build waits before it may be promoted: a day. */
export const PROMOTE_WAIT_MS = 86400000;
/** The promotion's flags, in the order shipped.json records them. */
export const FLAGS = ["now", "without-canary", "lock-checked"];
/**
 * The versions a Mac's status can carry: health-status.js's APP_VERSION, the same pattern (a test pins it). It is not imported, because
 * health-status.js reaches the whole of tool/ through settings.js, and a release's world holds only what ship.js needs.
 */
export const APP_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}(-(alpha|beta|rc)\.\d{1,6})?$/;

const HOUR_MS = 3600000;
/** A time as shipped.json keeps it: UTC, with milliseconds. */
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
/** The keys of shipped.json and of each of its releases, in the order they are written. */
const SHIPPED_KEYS = ["version", "releases"];
const RELEASE_KEYS = ["build", "app", "commit", "zip", "sha256", "published", "promoted", "flags"];
/** The beta tag promotion takes off. */
const TAG = "<sparkle:channel>beta</sparkle:channel>";

export const NO_LIVE = "The live feed could not be read, so the next build number is not known.";
const NOT_ONE_TAG = "The promoted appcast changed more than one tag, so it was not written.";

export const notShipped = (n) => `Build ${n} is not in shipped.json, so ship.sh did not publish it.`;
export const promotedAlready = (n, at) => `Build ${n} was promoted already, at ${at}.`;
export const notProved = (n, said) => {
  const line = String(said ?? "")
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(" ");
  return `No early Mac has proved build ${n} yet: ${line === "" ? "fleet.js gave no reason." : line}`;
};
export const tooSoon = (n, hours) => `Build ${n} was published ${Math.floor(hours)} hours ago. It is promoted a day after it was published, or with --now on Jason's word.`;
export const lockChanged = (n, paths) =>
  `Build ${n} changes the lock's files since the last promoted build: ${paths.join(", ")}. It is promoted once Jason has done the by-hand pass on the MacBook, with --lock-checked.`;
export const noBase = (n) =>
  `No build was promoted before build ${n}, so its lock's files cannot be compared. It is promoted once Jason has done the by-hand pass on the MacBook, with --lock-checked.`;
export const feedsDiffer = (local, live) =>
  `The releases folder's appcast says build ${local} is the newest, and the live feed says ${live}. They must agree before a release: find out why first.`;
export const launchWordsSentence = (words) =>
  `That commit's app does not know ${words.join(", ")}, which Studio's own jobs on each Mac start it with, so those jobs would not do their work. Release a newer commit.`;
export const pageKindsSentence = (kinds) =>
  `That commit's Studio does not know pages of kind ${kinds.join(", ")}, which each Mac's storyboards.json may hold by now, so on a Mac that holds one it would refuse every storyboard. Release a newer commit, such as a revert that keeps ${kinds.join(", ")} in storyboard-opening.js's KINDS.`;
export const OPENING_UNREAD = "That commit's storyboard-opening.js could not be read, so whether its Studio knows every kind of page a Mac may hold is not known.";
export const noItem = (n) => `The appcast has no item for build ${n}.`;
export const twoItems = (n) => `The appcast has more than one item for build ${n}.`;
export const belowLowest = (n, lowest) => `Build ${n} is below build ${lowest}, the first that can install itself from the pasted line, so it is never promoted.`;
export const notTagged = (n) => `Build ${n}'s item is not tagged beta, so there is nothing to promote.`;
const taggedTwice = (n) => `Build ${n}'s item is tagged beta more than once, so it was not promoted.`;

// MARK: The next build

/** The next release's build number, { build }, or { fault }: one above the newest of the releases folder's appcast `localXml` (null when
    there is none), which must be the live feed's `liveXml` (null when it could not be read), for a release of `version`. */
export function nextBuild(localXml, liveXml, version) {
  if (liveXml === null || liveXml === undefined) return { fault: NO_LIVE };
  const local = newestBuild(localXml ?? "");
  const live = newestBuild(liveXml);
  if (local !== live) return { fault: feedsDiffer(local, live) };
  const build = local + 1;
  const fault = mayFault(localXml ?? null, { version, build, zip: zipName(version) });
  return fault ? { fault } : { build };
}

// MARK: shipped.json

export const emptyShipped = () => ({ version: 1, releases: [] });

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isTime = (value) => typeof value === "string" && TIME.test(value) && Number.isFinite(Date.parse(value));

/** The first key of `value` that is missing from `keys` or not one of them, or "". */
function wrongKey(value, keys) {
  return keys.find((key) => !Object.hasOwn(value, key)) ?? Object.keys(value).find((key) => !keys.includes(key)) ?? "";
}

/** Whether `flags` is a list of distinct flags of FLAGS, in FLAGS's order. */
function flagsAreRight(flags) {
  if (!Array.isArray(flags) || !flags.every((f) => FLAGS.includes(f))) return false;
  const inOrder = FLAGS.filter((f) => flags.includes(f));
  return inOrder.length === flags.length && inOrder.every((f, i) => f === flags[i]);
}

/** The field of one release that will not do, or "". */
function releaseField(release, seen) {
  if (!isRecord(release)) return "releases";
  const key = wrongKey(release, RELEASE_KEYS);
  if (key) return key;
  if (!Number.isSafeInteger(release.build) || release.build <= 0 || seen.has(release.build)) return "build";
  if (typeof release.app !== "string" || !VERSION.test(release.app)) return "app";
  if (typeof release.commit !== "string" || !COMMIT.test(release.commit)) return "commit";
  if (release.zip !== zipName(release.app)) return "zip";
  if (typeof release.sha256 !== "string" || !SHA256.test(release.sha256)) return "sha256";
  if (!isTime(release.published)) return "published";
  if (release.promoted !== null && !isTime(release.promoted)) return "promoted";
  if (!flagsAreRight(release.flags)) return "flags";
  return "";
}

/** Why `value` will not do as shipped.json, naming the first field that is wrong, or "". */
export function shippedFault(value) {
  const wrong = (field) => `shipped.json will not do: ${field}.`;
  if (!isRecord(value)) return wrong("version");
  const key = wrongKey(value, SHIPPED_KEYS);
  if (key) return wrong(key);
  if (value.version !== 1) return wrong("version");
  if (!Array.isArray(value.releases)) return wrong("releases");
  const seen = new Set();
  for (const release of value.releases) {
    const field = releaseField(release, seen);
    if (field) return wrong(field);
    seen.add(release.build);
  }
  return "";
}

/** shipped.json at `file`: { shipped }, emptyShipped() when the file is not there, or { fault }. */
export function readShipped(file) {
  if (!existsSync(file)) return { shipped: emptyShipped() };
  let value;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { fault: "shipped.json cannot be read." };
  }
  const fault = shippedFault(value);
  return fault ? { fault } : { shipped: value };
}

/** Writes `shipped` to `file` whole: to a temporary name beside it, then renamed over it. */
export function writeShipped(file, shipped) {
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(shipped, null, 2)}\n`);
  renameSync(temporary, file);
}

/** The release of build `build` in `shipped`, or null. */
export const releaseOf = (shipped, build) => shipped.releases.find((r) => r.build === build) ?? null;

/** The promoted release whose `promoted` time is the latest, the higher build on a tie, or null when none was promoted. */
export function lastPromoted(shipped) {
  let best = null;
  for (const r of shipped.releases) {
    if (r.promoted === null) continue;
    const at = Date.parse(r.promoted);
    const bestAt = best && Date.parse(best.promoted);
    if (!best || at > bestAt || (at === bestAt && r.build > best.build)) best = r;
  }
  return best;
}

/** `shipped` with a new release appended, not yet promoted: { shipped }, or { fault }. */
export function withRelease(shipped, { build, app, commit, zip, sha256, published }) {
  if (releaseOf(shipped, build)) return { fault: `Build ${build} is in shipped.json already.` };
  const made = { ...shipped, releases: [...shipped.releases, { build, app, commit, zip, sha256, published, promoted: null, flags: [] }] };
  const fault = shippedFault(made);
  return fault ? { fault } : { shipped: made };
}

/** `shipped` with build `build` promoted at `at` with `flags`, kept in FLAGS's order: { shipped }, or { fault }. */
export function withPromotion(shipped, build, { at, flags }) {
  const release = releaseOf(shipped, build);
  if (!release) return { fault: notShipped(build) };
  if (release.promoted !== null) return { fault: promotedAlready(build, release.promoted) };
  const given = Array.isArray(flags) ? flags : [];
  const ordered = given.every((f) => FLAGS.includes(f)) ? FLAGS.filter((f) => given.includes(f)) : given;
  const made = { ...shipped, releases: shipped.releases.map((r) => (r.build === build ? { ...r, promoted: at, flags: ordered } : r)) };
  const fault = shippedFault(made);
  return fault ? { fault } : { shipped: made };
}

// MARK: The lock, the launch words and the kinds of page

/** Those of `paths`, in order, that are the lock's files. */
export const lockPathsIn = (paths) => paths.filter((p) => p.startsWith(LOCK_FOLDER) || LOCK_FILES.includes(p));

/** The words of `words` that the body of `func launchOf(` in the Swift text `coreSwift` does not name in quotes; every word when the
    text has no launchOf. The body runs from `func launchOf(` to the next line that is only a closing brace. */
export function launchWordsMissing(coreSwift, words = LAUNCH_WORDS) {
  const text = String(coreSwift);
  const start = text.indexOf("func launchOf(");
  if (start < 0) return [...words];
  const end = text.indexOf("\n}\n", start);
  const body = text.slice(start, end < 0 ? text.length : end);
  return words.filter((word) => !body.includes(`"${word}"`));
}

/** The kinds of `kinds` that the KINDS of the JavaScript text `openingJs`, a commit's tool/storyboard-opening.js, does not name in quotes;
    every kind when the text has no KINDS. Its list runs from `const KINDS = [` to the next `]`, so a kind named elsewhere in the file does
    not count. */
export function pageKindsMissing(openingJs, kinds = PAGE_KINDS) {
  const found = /\bconst\s+KINDS\s*=\s*\[([^\]]*)\]/.exec(String(openingJs));
  return found ? kinds.filter((kind) => !found[1].includes(`"${kind}"`)) : [...kinds];
}

// MARK: get-studio.sh and the lines to paste

/** A team as Apple names one: ten capital letters or digits. */
const TEAM = /^[A-Z0-9]{10}$/;
/** The line of what codesign -dv says of a signature that names its team. */
const TEAM_LINE = /^TeamIdentifier=([A-Z0-9]{10})$/;
/** get-studio.sh's line that names the first build that can install itself: 1 to 9 digits, the first not 0, as the script's own
    numbers are. */
const LOWEST_LINE = /^lowest=([1-9]\d{0,8})$/;
const NO_TEAM = "The app's team could not be read from its signature.";
export const NO_LOWEST = "get-studio.sh names no lowest build.";
/** The get-studio.sh in ship.js's own folder, whose lowest the verdict holds a build to. */
const OWN_GET_STUDIO = new URL("./get-studio.sh", import.meta.url);
/** What a pasted line says when the script it fetched is not the one it names. */
const NOT_THE_ONE = "This installer is not the one the line names, so it was not run. Ask Jason for the newest line.";
/** What a pasted line says when the script cannot be fetched: get-studio.sh's own sentence for a host it cannot reach. */
const HOST = "The update host could not be reached, so nothing was changed. Check this Mac's internet connection, then paste the line again.";

/** The address on the update host of the get-studio.sh whose SHA-256 is `sha256`. Each script is at an address named by its own
    SHA-256, so that no put ever replaces a script a line already names. */
export const getStudioUrl = (sha256) => `https://updates.thebrimminsights.com/get-studio/${sha256}.sh`;

/** The team of an app's signature, from what codesign -dv --verbose=2 said of it, `text`: the value of the first line
    TeamIdentifier=<ten capital letters or digits>, or null. An app signed without a team says TeamIdentifier=not set. */
export function teamOf(text) {
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const found = TEAM_LINE.exec(line);
    if (found) return found[1];
  }
  return null;
}

/** The first build that can install itself from a pasted line, as the text `text` of get-studio.sh names it: the number of its one
    line lowest=<1 to 9 digits, the first not 0>, or null. Two lines that set lowest name none, since zsh would take the last. */
export function lowestOf(text) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("lowest="));
  const found = lines.length === 1 ? LOWEST_LINE.exec(lines[0]) : null;
  return found ? Number(found[1]) : null;
}

/** The line to paste into Terminal, on one line. It fetches the get-studio.sh whose SHA-256 is `sha256` into a temporary file, giving
    the host a minute to answer and two in all; runs it with /bin/zsh -f only when the file's SHA-256 is that one, and otherwise says it
    was not run; says the script's own sentence for a host it cannot reach when the fetch fails; and removes the file with its last command, which
    the person's shell runs only if it gets there: closing the window, or Control-C during the fetch, leaves the file in this Mac's
    temporary folder, which macOS clears.
    The script is given the team `team`; `build` with its zip's SHA-256 `zip`, when they are given; and early updates, when `updates`
    is "early". Its curl starts curl -q, so that no ~/.curlrc is read, and takes '=https' in quotes, since zsh takes a bare =https for
    the path of a command named https. It holds no !, which the zsh a person pastes into takes for its history. Throws for anything
    else. */
export function pastedLine({ sha256, team, build = null, zip = null, updates = null }) {
  if (typeof sha256 !== "string" || !SHA256.test(sha256)) throw new Error("The script's SHA-256 is not 64 lower-case hexadecimal characters.");
  if (typeof team !== "string" || !TEAM.test(team)) throw new Error("The team is not ten capital letters or digits.");
  if ((build === null) !== (zip === null)) throw new Error("A build is named with its zip's SHA-256, and a zip's SHA-256 with its build.");
  if (build !== null && !(Number.isSafeInteger(build) && build > 0)) throw new Error("The build is not a whole number above 0.");
  if (zip !== null && (typeof zip !== "string" || !SHA256.test(zip))) throw new Error("The zip's SHA-256 is not 64 lower-case hexadecimal characters.");
  if (updates !== null && updates !== "early") throw new Error("Only early may be given as the updates.");
  const more = `${build === null ? "" : ` --build ${build} --zip ${zip}`}${updates === "early" ? " --updates early" : ""}`;
  return `f=$(mktemp -t get-studio) && if curl -q -fsS --proto '=https' --connect-timeout 60 --max-time 120 -o "$f" ${getStudioUrl(sha256)}; then if echo "${sha256}  $f" | shasum -a 256 -c --status -; then /bin/zsh -f "$f" --team ${team}${more}; else echo "${NOT_THE_ONE}"; fi; else echo "${HOST}"; fi; rm -f "$f"`;
}

// MARK: The promotion's edit

/** Each `<item …>…</item>` span of the raw text `xml` whose text holds `<sparkle:version>${build}</sparkle:version>`: { start, end }. */
function spansOf(xml, build) {
  const found = [];
  const version = `<sparkle:version>${build}</sparkle:version>`;
  let at = 0;
  for (;;) {
    const open = xml.indexOf("<item", at);
    if (open < 0) return found;
    const next = xml[open + 5];
    if (next !== undefined && !/[\s>/]/.test(next)) {
      at = open + 5;
      continue;
    }
    const close = xml.indexOf("</item>", open);
    if (close < 0) return found;
    at = close + 7;
    if (xml.slice(open, at).includes(version)) found.push({ start: open, end: at });
  }
}

/** Where each beta tag lies inside `xml`'s span `start`..`end`. */
function tagsIn(xml, { start, end }) {
  const found = [];
  for (let at = xml.indexOf(TAG, start); at >= 0 && at + TAG.length <= end; at = xml.indexOf(TAG, at + TAG.length)) found.push(at);
  return found;
}

/** `xml` without the beta tag at `at`, and without the line break and indentation before it when the tag stands alone on its line. */
function cut(xml, at) {
  const after = at + TAG.length;
  const lineStart = xml.lastIndexOf("\n", at - 1);
  const alone = lineStart >= 0 && /^[ \t]*$/.test(xml.slice(lineStart + 1, at)) && xml[after] === "\n";
  return alone ? xml.slice(0, lineStart) + xml.slice(after) : xml.slice(0, at) + xml.slice(after);
}

/** The appcast `xml` with build `build`'s beta tag taken off, and every other byte as it was: { text }, or { fault }. */
export function promotedAppcast(xml, build) {
  const text = String(xml);
  if (/sparkle-signatures/i.test(text)) return { fault: FEED_SIGNED };
  const items = appcastItems(text).filter((it) => it.build === build);
  if (items.length === 0) return { fault: noItem(build) };
  if (items.length > 1) return { fault: twoItems(build) };
  if (items[0].channel !== "beta") return { fault: notTagged(build) };
  const spans = spansOf(text, build);
  if (spans.length === 0) return { fault: noItem(build) };
  if (spans.length > 1) return { fault: twoItems(build) };
  const tags = tagsIn(text, spans[0]);
  if (tags.length === 0) return { fault: notTagged(build) };
  if (tags.length > 1) return { fault: taggedTwice(build) };
  return { text: cut(text, tags[0]) };
}

/** Whether `after` is `before` with exactly the one beta tag of build `build`'s one item cut, as promotedAppcast cuts it. It finds the
    span and the tag afresh rather than trusting promotedAppcast, and compares whole texts: a common prefix and suffix would not do, since
    in generate_appcast's layout the next line also begins with twelve spaces and `<`. */
export function onlyTagRemoved(before, after, build) {
  const text = String(before);
  const spans = spansOf(text, build);
  if (spans.length !== 1) return false;
  const tags = tagsIn(text, spans[0]);
  return tags.length === 1 && cut(text, tags[0]) === after;
}

// MARK: The verdict

/** Why build `build` may not be promoted at `now` (milliseconds), in the design's order, or "". `flags` is a subset of FLAGS; `canary` is
    fleet.js's answer, { ok: true } or { ok: false, said }, or null when it was not asked, which only --without-canary allows; `changed`
    is the list of paths git diff --name-only gave since the last promoted build, or null when no build was promoted before; `lowest`
    is get-studio.sh's lowest build. A build below it cannot install itself from the pasted line, so it is never promoted, whatever
    the flags (Decided 30: the proven Macs' line would then find no release it may take). */
export function promotionFault({ shipped, build, now, flags, canary, changed, lowest }) {
  const release = releaseOf(shipped, build);
  if (!release) return notShipped(build);
  if (release.promoted !== null) return promotedAlready(build, release.promoted);
  if (!(build >= lowest)) return belowLowest(build, lowest);
  if (!flags.includes("without-canary")) {
    if (canary === null) return notProved(build, "");
    if (!canary.ok) return notProved(build, canary.said);
  }
  const published = Date.parse(release.published);
  // A clock before the time it was published says 0 hours, never hours below 0.
  if (!flags.includes("now") && now < published + PROMOTE_WAIT_MS) return tooSoon(build, Math.max(0, Math.floor((now - published) / HOUR_MS)));
  if (!flags.includes("lock-checked")) {
    if (changed === null) return noBase(build);
    const lock = lockPathsIn(changed);
    if (lock.length > 0) return lockChanged(build, lock);
  }
  return "";
}

// MARK: notarytool's answer

const NOT_JSON = "notarytool's answer cannot be read as JSON.";
const NO_ID = "notarytool's answer has no id and status.";

/** The value of the text `text` as JSON, or undefined when it is not JSON. */
function jsonOf(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Whether `value` is an answer with an id and a status that can be said on one line. */
const isAnswer = (value) =>
  isRecord(value) && typeof value.id === "string" && typeof value.status === "string" && value.id !== "" && !/[\t\r\n]/.test(value.id + value.status);

/** notarytool's answer in the text `text`: { id, status }, or { fault }. When the whole text is not one JSON object, a line of progress
    may come before the answer, so the last line that is a JSON object with an id and a status is taken; with no such line it is a
    fault, as a text that is not JSON is. */
export function notaryAnswer(text) {
  const whole = jsonOf(String(text));
  if (isRecord(whole)) return isAnswer(whole) ? { id: whole.id, status: whole.status } : { fault: NO_ID };
  const found = String(text)
    .split(/\r?\n/)
    .map(jsonOf)
    .filter(isAnswer)
    .at(-1);
  return found ? { id: found.id, status: found.status } : { fault: NOT_JSON };
}

// MARK: The command line

/** The text of the file `file`, or null when it is not there. Any other failure throws. */
function readIfThere(file) {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if (e && e.code === "ENOENT") return null;
    throw e;
  }
}

/** The whole number above 0 that `word` is, or null. */
function buildIn(word) {
  return typeof word === "string" && /^\d+$/.test(word) && Number.isSafeInteger(Number(word)) && Number(word) > 0 ? Number(word) : null;
}

/** Runs the command line `args`: { text, status } to print and end with, or { fault }. */
function command(args) {
  const [which, ...rest] = args;
  const counts = {
    next: [3, 3],
    record: [7, 7],
    release: [2, 2],
    "last-promoted": [1, 1],
    verdict: [6, 9],
    promote: [3, 3],
    promoted: [3, 6],
    "launch-words": [1, 1],
    "page-kinds": [1, 1],
    notary: [1, 1],
    team: [1, 1],
    lowest: [1, 1],
    "get-studio-url": [1, 1],
    "pasted-line": [2, 5],
  };
  if (!Object.hasOwn(counts, which ?? "")) {
    return { fault: "The first word is not next, record, release, last-promoted, verdict, promote, promoted, launch-words, page-kinds, notary, team, lowest, get-studio-url or pasted-line." };
  }
  const [least, most] = counts[which];
  if (rest.length < least || rest.length > most || rest.some((word) => typeof word !== "string")) return { fault: `${which} was not given what it takes.` };
  const said = (refusal) => ({ text: refusal ? `${refusal}\n` : "", status: refusal ? 1 : 0 });
  const NOT_A_BUILD = { fault: "The build is not a whole number above 0." };
  const flagsOf = (words) => (words.every((w) => FLAGS.includes(w)) ? FLAGS.filter((f) => words.includes(f)) : null);

  if (which === "next") {
    const [localFile, liveFile, version] = rest;
    // Also one a Mac's status can carry, so that Studio Check can say the Mac is on it.
    if (!VERSION.test(version) || !APP_VERSION.test(version)) return { fault: "The version is not one like 1.0.0 or 1.0.0-beta.1." };
    let local;
    try {
      local = readIfThere(localFile);
    } catch {
      return said("The appcast in the releases folder cannot be read.");
    }
    let live;
    try {
      live = readIfThere(liveFile);
    } catch {
      live = null;
    }
    const next = nextBuild(local, live, version);
    return next.fault ? said(next.fault) : { text: `${next.build}\n`, status: 0 };
  }
  if (which === "launch-words") {
    let text;
    try {
      text = readFileSync(rest[0], "utf8");
    } catch {
      return said("That commit's Core.swift could not be read, so whether its app knows the launch words is not known.");
    }
    const missing = launchWordsMissing(text);
    return said(missing.length ? launchWordsSentence(missing) : "");
  }
  if (which === "page-kinds") {
    let text;
    try {
      text = readFileSync(rest[0], "utf8");
    } catch {
      return said(OPENING_UNREAD);
    }
    const missing = pageKindsMissing(text);
    return said(missing.length ? pageKindsSentence(missing) : "");
  }
  if (which === "notary") {
    let text;
    try {
      text = readFileSync(rest[0], "utf8");
    } catch {
      return { fault: NOT_JSON };
    }
    const answer = notaryAnswer(text);
    return answer.fault ? { fault: answer.fault } : { text: `${answer.id}\t${answer.status}\n`, status: 0 };
  }
  if (which === "promote") {
    const [appcastFile, buildWord, out] = rest;
    const build = buildIn(buildWord);
    if (build === null) return NOT_A_BUILD;
    let xml;
    try {
      xml = readIfThere(appcastFile);
    } catch {
      return said("The appcast in the releases folder cannot be read.");
    }
    if (xml === null) return said("There is no appcast in the releases folder.");
    const promoted = promotedAppcast(xml, build);
    if (promoted.fault) return said(promoted.fault);
    if (!onlyTagRemoved(xml, promoted.text, build)) return said(NOT_ONE_TAG);
    try {
      writeFileSync(out, promoted.text);
    } catch {
      return said("The promoted appcast could not be written.");
    }
    return said("");
  }
  if (which === "team" || which === "lowest") {
    let text = "";
    try {
      text = readFileSync(rest[0], "utf8");
    } catch {
      // A file that cannot be read names no team and no lowest build, as one that names none does.
    }
    const found = which === "team" ? teamOf(text) : lowestOf(text);
    if (found === null) return said(which === "team" ? NO_TEAM : NO_LOWEST);
    return { text: `${found}\n`, status: 0 };
  }
  if (which === "get-studio-url") {
    if (!SHA256.test(rest[0])) return { fault: "The SHA-256 is not 64 lower-case hexadecimal characters." };
    return { text: `${getStudioUrl(rest[0])}\n`, status: 0 };
  }
  if (which === "pasted-line") {
    const [sha256, team, buildWord, zip = null, updates = null] = rest;
    const build = buildWord === undefined ? null : buildIn(buildWord);
    if (buildWord !== undefined && build === null) return NOT_A_BUILD;
    try {
      return { text: `${pastedLine({ sha256, team, build, zip, updates })}\n`, status: 0 };
    } catch (e) {
      return { fault: e.message };
    }
  }

  // The rest read shipped.json.
  const [shippedFile, ...more] = rest;
  const read = readShipped(shippedFile);
  if (read.fault) return said(read.fault);
  const { shipped } = read;
  const written = (made) => {
    if (made.fault) return said(made.fault);
    try {
      writeShipped(shippedFile, made.shipped);
    } catch {
      return said("shipped.json could not be written.");
    }
    return said("");
  };

  if (which === "last-promoted") {
    const last = lastPromoted(shipped);
    return { text: last ? `${last.commit}\n` : "", status: 0 };
  }
  const build = buildIn(more[0]);
  if (build === null) return NOT_A_BUILD;
  if (which === "release") {
    const release = releaseOf(shipped, build);
    return release ? { text: `${release.commit}\t${release.published}\n`, status: 0 } : said(notShipped(build));
  }
  if (which === "record") {
    const [, app, commit, zip, sha256, published] = more;
    return written(withRelease(shipped, { build, app, commit, zip, sha256, published }));
  }
  if (which === "promoted") {
    const [, at, ...words] = more;
    if (!isTime(at)) return { fault: "The time is not one like 2026-12-05T14:03:22.000Z." };
    const flags = flagsOf(words);
    if (flags === null) return { fault: `A flag is not one of ${FLAGS.join(", ")}.` };
    return written(withPromotion(shipped, build, { at, flags }));
  }
  // Otherwise the command is the verdict: whether the build may be promoted.
  const [, nowWord, canaryWord, saidFile, changedFile, ...words] = more;
  if (!isTime(nowWord)) return { fault: "The time is not one like 2026-12-05T14:03:22.000Z." };
  if (!["ok", "no", "none"].includes(canaryWord)) return { fault: "The canary's word is not ok, no or none." };
  const flags = flagsOf(words);
  if (flags === null) return { fault: `A flag is not one of ${FLAGS.join(", ")}.` };
  let canary = null;
  if (canaryWord === "ok") canary = { ok: true };
  if (canaryWord === "no") {
    let text = "";
    if (saidFile !== "-") {
      try {
        text = readFileSync(saidFile, "utf8");
      } catch {
        return said("What fleet.js said cannot be read.");
      }
    }
    canary = { ok: false, said: text };
  }
  let changed = null;
  if (changedFile !== "-") {
    try {
      changed = readFileSync(changedFile, "utf8")
        .split(/\r?\n/)
        .filter((line) => line !== "");
    } catch {
      return said("The list of files changed since the last promoted build cannot be read.");
    }
  }
  // The lowest of the get-studio.sh beside this ship.js: one that cannot be read, or names none, holds every build back.
  let lowest = null;
  try {
    lowest = lowestOf(readFileSync(OWN_GET_STUDIO, "utf8"));
  } catch {
    lowest = null;
  }
  if (lowest === null) return said(NO_LOWEST);
  return said(promotionFault({ shipped, build, now: Date.parse(nowWord), flags, canary, changed, lowest }));
}

if (isMain(import.meta.url)) {
  const made = command(process.argv.slice(2));
  if (made.fault) {
    process.stderr.write(`${made.fault}\n`);
    process.exitCode = 2;
  } else {
    process.stdout.write(made.text);
    process.exitCode = made.status;
  }
}

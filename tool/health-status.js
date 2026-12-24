// The status file Studio Check writes for each installed Mac: its schema, the closed lists its checks' values come from, and where
// this Mac keeps its own copy and the last run's code. The file holds codes only: no path, file name, episode, person's name,
// email or log line. statusFault says why a status will not do, naming a key and never a value, since a value may be anything.
// After the thirteen checks come the three advisory ones (ADVISORY): the design file Studio takes the style from, and whether
// HyperFrames' brand kit holds it (spec 2026-12-15-style-from-design-file-design, "The status file"), and the seat: whether this
// Mac's Claude is signed in on the Team plan, which her chat in the app is meant to use. A status holds all three, the first two or
// none, as the builds that write it do, and fleet.js reads each. fleet.js tells Jason when one fails, as for any check, but none
// proves a build or holds one back: the canary and promotion look at CHECKS only.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { machineFault, settingsFile } from "./settings.js";
import { CODES as ENGINE_CODES } from "./setup/protocol.js";

export const STATUS_SCHEMA = 1;
export const CHECKS = ["copy", "notarized", "place", "job", "upkeep", "folder", "guard", "pipeline", "claude", "access", "root", "disk", "update"];
/** The advisory checks, after CHECKS in a status that has them: design, whether the design file the settings name can be read
    ("unread" when not) and passes Studio's check ("bad" when not); kit, whether HyperFrames' brand kit is "behind" it, "skipped:unknown"
    when that is not known; seat, "fail:other" when this Mac's Claude is signed in on another plan than Team, and "skipped:unknown"
    when the plan is not known. The plan's name is never written. */
export const ADVISORY = ["design", "kit", "seat"];
export const CODES = {
  copy: ["damaged"],
  notarized: ["rejected", "unnotarized", "timeout", "could-not-run"],
  place: ["translocated", "elsewhere"],
  job: ["missing", "program", "watch", "not-loaded"],
  upkeep: ["missing", "program", "not-loaded"],
  folder: ["missing", "settings", "skill", "claude-md", "script", "hooks", "guard", "bypass", "auto", "local", "user-hooks", "managed-hooks"],
  guard: ["wrong", "could-not-run"],
  pipeline: ["ffprobe", "ffmpeg", "whisper", "model", "timeout", "no-transcript", "could-not-run"],
  claude: ["missing", "old", "signed-out", "chat"],
  access: ["refused", "locked", "missing", "error"],
  root: ["gone"],
  disk: ["low"],
  update: [...new Set(["unfinished", "stopped", "older", ...ENGINE_CODES, "not-installed", "needs-person", "timeout"])],
  design: ["unread", "bad"],
  kit: ["behind"],
  seat: ["other"]
};
export const SKIPS = ["busy", "no-root", "no-folder", "not-due", "unknown"];

export const DOTTED = /^\d{1,6}(\.\d{1,6}){0,3}$/;
export const APP_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}(-(alpha|beta|rc)\.\d{1,6})?$/;
export const HOUR = /^\d{4}-\d{2}-\d{2}T\d{2}$/;

/** The UTC hour of a time, as the status's `written` holds it: 2026-12-05T14. */
export const hourOf = (ms) => new Date(ms).toISOString().slice(0, 13);
/** The time an hour of hourOf starts, or NaN when it is no hour. */
export const hourStart = (hour) => Date.parse(`${hour}:00:00.000Z`);

const KEYS = ["schema", "machine", "written", "macos", "app", "setUp", "updates", "claudeCode", "claudeApp", "checks"];
/** The checks a status may hold, each list whole: CHECKS then ADVISORY; CHECKS then design and kit, as a Mac on a build before the
    seat writes; or CHECKS alone, as one before all three does. */
const CHECK_SETS = [[...CHECKS, ...ADVISORY], [...CHECKS, "design", "kit"], CHECKS];
const APP_KEYS = ["version", "build", "commit"];
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const sameKeys = (x, keys) => {
  const have = Object.keys(x).sort();
  const want = [...keys].sort();
  return have.length === want.length && have.every((key, i) => key === want[i]);
};
const matches = (x, pattern) => typeof x === "string" && pattern.test(x);
const versionOrNull = (x) => x === null || matches(x, DOTTED);
const buildNumber = (x) => Number.isSafeInteger(x) && x > 0;
const appWhole = (app) =>
  isObject(app) && sameKeys(app, APP_KEYS) && matches(app.version, APP_VERSION) && buildNumber(app.build) && matches(app.commit, /^[0-9a-f]{7,40}$/);
const checkWhole = (name, value) => {
  if (value === "ok") return true;
  if (typeof value !== "string") return false;
  if (value.startsWith("fail:")) return CODES[name].includes(value.slice("fail:".length));
  if (value.startsWith("skipped:")) return SKIPS.includes(value.slice("skipped:".length));
  return false;
};

/** Why a status will not do, or "": a sentence that names a key and never a value. The checks are made in the order given. Its checks
    are one of CHECK_SETS whole: never design without kit, the seat without them, nor a check of neither list. */
export function statusFault(status) {
  if (!isObject(status)) return "The status is not an object.";
  if (!sameKeys(status, KEYS)) return "The status's keys are not the schema's.";
  if (status.schema !== STATUS_SCHEMA) return "schema is not 1.";
  if (typeof status.machine !== "string" || machineFault(status.machine) !== "") return "machine is not a Mac's name.";
  // The hour must read back as itself: Date.parse also takes hour 24 and a day past the month's end, rolling them over.
  if (!matches(status.written, HOUR) || !Number.isFinite(hourStart(status.written)) || hourOf(hourStart(status.written)) !== status.written)
    return "written is not an hour.";
  if (!versionOrNull(status.macos)) return "macos is not a version or null.";
  if (!appWhole(status.app)) return "app is not version, build and commit.";
  if (!(status.setUp === null || buildNumber(status.setUp))) return "setUp is not a build number or null.";
  if (status.updates !== "early" && status.updates !== "proven") return "updates is not early or proven.";
  if (!versionOrNull(status.claudeCode)) return "claudeCode is not a version or null.";
  if (!versionOrNull(status.claudeApp)) return "claudeApp is not a version or null.";
  const names = isObject(status.checks) ? CHECK_SETS.find((set) => sameKeys(status.checks, set)) : undefined;
  if (!names) return "checks are not the checks.";
  for (const name of names) if (!checkWhole(name, status.checks[name])) return `checks.${name} is not ok, a failure of its list or a skip.`;
  return "";
}

/** Where this Mac keeps its own copy of its status, beside its settings, on its own disk. */
export const localStatusFile = (home) => join(dirname(settingsFile(home)), "status.json");
/** Where this Mac keeps the code its last setup, repair or update ended with, beside its settings. */
export const lastRunFile = (home) => join(dirname(settingsFile(home)), "last-run.json");

/** Whether `code` is one the last run may end with: "ok" or one of the update check's list. */
const lastRunCode = (code) => code === "ok" || CODES.update.includes(code);

/** Keeps the last run's code: written to a temp name beside the file and renamed over it. Gives whether it was kept, and keeps
    nothing for a code that is not "ok" or one of the update check's list; never throws. */
export function writeLastRun(home, code) {
  if (!lastRunCode(code)) return false;
  const file = lastRunFile(home);
  const temp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temp, `${JSON.stringify({ version: 1, code })}\n`);
    renameSync(temp, file);
    return true;
  } catch {
    try {
      rmSync(temp, { force: true });
    } catch {}
    return false;
  }
}

/** The last run's code when the file is version 1 and its code is "ok" or one of the update check's list, else null; never throws. */
export function readLastRun(home) {
  try {
    const kept = JSON.parse(readFileSync(lastRunFile(home), "utf8"));
    return kept?.version === 1 && lastRunCode(kept.code) ? kept.code : null;
  } catch {
    return null;
  }
}

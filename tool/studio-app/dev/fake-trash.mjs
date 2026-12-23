// A stand-in for trash.js, for looking at the library window's Move to Trash… and its sheet by hand (library window design 5.11; plan
// L4b, Task 12). A --fake-engine build copies it to tool/trash.js of an app that holds nothing else of Studio, so it imports only node's
// own modules. It reads one word, its scenario, from <TMPDIR>/brimm-fake-engine/files/scenario, which the stand-ins for cloud.js and
// copyout.js read too:
//   trash          look answers for a video with all four kinds of file (the copy for HyperFrames, the recording, the rough cut and
//                  Claude's working files);
//   trash-session  look answers for a session, named by its label alone, with its recording and Claude's working files;
// (trash when the file is not there or holds another word). `look` reads one line, {"id":"…"}, and answers in trash.js's one line;
// `take` reads {"id":"…","keys":[…]} and ends with a done line. It appends each run's argv and request as one JSON line to
// <TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl, which is all it writes. It moves, opens and reads no file of anyone's, and never
// looks at this Mac's settings or folders. Every word it says is trash.js's own, copied from tool/tests/fixtures/library-words.json
// `files`, and a test holds the two to each other; a video is named as the stand-in library names it, else "this video".
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const SCENARIO_FILE = join(tmpdir(), "brimm-fake-engine", "files", "scenario");
/** Where each run is recorded: the stand-in library's file, beside the library's watched folder, never in it. */
const RAN_FOLDER = join(tmpdir(), "brimm-fake-engine", "library-ran");
const RAN_FILE = join(RAN_FOLDER, "ran.jsonl");
const VERBS = ["look", "take"];

/** The videos of the stand-in library that offer Move to Trash…: layout A's and the gated scenario's archived session. */
const NAMES = {
  "v20261120-0900-a9": "Autumn promo",
  "v20261110-0900-l1": "Summer recap",
  "s20261118-1000-k5": "Session, 2026-11-18"
};

// --- trash.js's own words, copied from library-words.json `files` ---

const WORDS = {
  title: (name) => `Move ${name} to the Trash?`,
  button: "Move to Trash",
  these: "These go to the Trash:",
  copy: (size) => `The copy for HyperFrames, ${size}`,
  recording: (size) => `The recording, ${size}. Its original stays in Dropbox.`,
  rough: (size) => `The rough cut, ${size}`,
  words: (size) => `Claude's working files, ${size}`,
  stays: "The record and the original in Dropbox stay.",
  projects: "Its HyperFrames projects stay too.",
  warning: "To edit it again, you would need these files back from the Trash.",
  done: (name, size) => `${name}: ${size} moved to the Trash. Empty the Trash to get the room back.`,
  stopped: "Stopped. Nothing was left behind."
};

/** What each scenario's look finds: each kind of file with its made-up size, the sentences of what stays, and how much goes in all. */
const SCENARIOS = {
  trash: { files: [["copy", "210 MB"], ["recording", "160 MB"], ["rough", "40 MB"], ["words", "90 KB"]], stays: [WORDS.stays, WORDS.projects], total: "410 MB" },
  "trash-session": { files: [["recording", "3.2 GB"], ["words", "120 KB"]], stays: [WORDS.stays], total: "3.2 GB" }
};
/** Made-up keys, one for each kind of file. */
const KEYS = { copy: "0a1b2c3d4e5f", recording: "1b2c3d4e5f6a", rough: "2c3d4e5f6a7b", words: "3d4e5f6a7b8c" };

const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

function scenarioOf() {
  try {
    const word = readFileSync(SCENARIO_FILE, "utf8").trim();
    return SCENARIOS[word] ?? SCENARIOS.trash;
  } catch {
    return SCENARIOS.trash;
  }
}

/** The request's line when it is one for `verb`, else null. */
function requestOf(verb, line) {
  try {
    const value = JSON.parse(line);
    if (!value || typeof value !== "object" || typeof value.id !== "string") return null;
    if (verb === "take" && !(Array.isArray(value.keys) && value.keys.every((key) => typeof key === "string"))) return null;
    return value;
  } catch {
    return null;
  }
}

/** Appends this run's argv and its request to ran.jsonl. */
function record(argv, request) {
  mkdirSync(RAN_FOLDER, { recursive: true });
  appendFileSync(RAN_FILE, `${JSON.stringify({ argv, request })}\n`);
}

function answer(verb, request) {
  const scenario = scenarioOf();
  const name = NAMES[request.id] ?? "this video";
  if (verb === "look") {
    say({
      files: 1,
      title: WORDS.title(name),
      list: [WORDS.these, ...scenario.files.map(([role, size]) => WORDS[role](size))],
      stays: scenario.stays.join(" "),
      warning: WORDS.warning,
      button: WORDS.button,
      keys: scenario.files.map(([role]) => KEYS[role])
    });
  } else {
    say({ files: 1, event: "done", ok: true, code: "done", words: WORDS.done(name, scenario.total) });
  }
}

const argv = process.argv.slice(2);
const verb = argv.length === 1 && VERBS.includes(argv[0]) ? argv[0] : null;

// Any other command ends 2, with nothing said and stdin not read, as app-only.js's appMain does.
if (!verb) {
  record(argv, null);
  process.exitCode = 2;
  process.stdin.destroy();
} else {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let heard = false;
  input.on("line", (line) => {
    if (heard) return;
    heard = true;
    const request = requestOf(verb, line);
    record(argv, request ? (verb === "take" ? { id: request.id, keys: request.keys } : { id: request.id }) : null);
    // A line that is no request ends 1, with nothing said.
    if (request) answer(verb, request);
    else process.exitCode = 1;
    input.close();
    process.stdin.destroy();
  });
  input.on("close", () => {
    if (heard) return;
    heard = true;
    record(argv, null);
    say(verb === "look" ? { files: 1, error: { code: "stopped", words: WORDS.stopped } } : { files: 1, event: "done", ok: false, code: "stopped", words: WORDS.stopped });
    process.stdin.destroy();
  });
}

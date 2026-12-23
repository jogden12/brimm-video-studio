// A stand-in for dropdelete.js, for looking at the library window's Delete from Dropbox… and its sheet by hand (library window design
// 5.11; plan L4c, Task 5). A --fake-engine build copies it to tool/dropdelete.js of an app that holds nothing else of Studio, so it
// imports only node's own modules. It reads one word, its scenario, from <TMPDIR>/brimm-fake-engine/files/scenario, which the stand-ins
// for cloud.js, copyout.js and trash.js read too:
//   delete-copy     look answers for a video whose recording stays on this Mac;
//   delete-none     look answers for one with no other copy, whose recording is the video she posts;
//   delete-session  look answers for a session, named by its label alone, with an older copy and other files left in Dropbox;
// (delete-copy when the file is not there or holds another word). `look` reads one line, {"id":"…"}, and answers in dropdelete.js's
// one line; `take` reads {"id":"…","keys":[…]} and ends with a done line. It appends each run's argv and request as one JSON line to
// <TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl, which is all it writes. It deletes, moves, opens and reads no file of anyone's,
// and never looks at this Mac's settings or folders. It refuses under Claude as dropdelete.js does. Every word it says is
// dropdelete.js's own, copied from tool/tests/fixtures/library-words.json `files`, and a test holds the two to each other; a video is
// named as the stand-in library names it, else "this video".
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const SCENARIO_FILE = join(tmpdir(), "brimm-fake-engine", "files", "scenario");
/** Where each run is recorded: the stand-in library's file, beside the library's watched folder, never in it. */
const RAN_FOLDER = join(tmpdir(), "brimm-fake-engine", "library-ran");
const RAN_FILE = join(RAN_FOLDER, "ran.jsonl");
const VERBS = ["look", "take"];

/** The videos of the stand-in library that offer Delete from Dropbox…: layout A's and the gated scenario's session. */
const NAMES = {
  "v20261120-0900-a9": "Autumn promo",
  "v20261210-0900-b2": "Spring offer",
  "s20261118-1000-k5": "Session, 2026-11-18"
};

// --- dropdelete.js's own words, copied from library-words.json `files` ---

const WORDS = {
  title: (name) => `Delete the recording of ${name} from Dropbox?`,
  button: "Delete",
  first: (size) => `This deletes the recording (${size}) from Dropbox.`,
  here: "A copy stays on this Mac.",
  none: "No other copy is left.",
  history: "An older copy stays in Dropbox, in this video's history. Ask Jason about that one.",
  rest: "Other files of this video stay in Dropbox. Ask Jason about those.",
  toPost: "This recording is the video you post. With no copy left, there is nothing to post.",
  last: "Dropbox keeps deleted files for a while; after that it is gone.",
  done: (name) => `The recording of ${name} is deleted from Dropbox.`,
  stopped: "Stopped. Nothing was left behind."
};

/** What each scenario's look finds: the recording's made-up size, what stays, and what she should know first. */
const SCENARIOS = {
  "delete-copy": { size: "160 MB", stays: [WORDS.here], warning: [WORDS.last] },
  "delete-none": { size: "1.4 GB", stays: [WORDS.none], warning: [WORDS.toPost, WORDS.last] },
  "delete-session": { size: "3.2 GB", stays: [WORDS.history, WORDS.rest], warning: [WORDS.last] }
};
/** Made-up keys: of the recording and of the sentences. */
const KEYS = ["0a1b2c3d4e5f", "1b2c3d4e5f6a"];

const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

function scenarioOf() {
  try {
    const word = readFileSync(SCENARIO_FILE, "utf8").trim();
    return SCENARIOS[word] ?? SCENARIOS["delete-copy"];
  } catch {
    return SCENARIOS["delete-copy"];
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
      list: [WORDS.first(scenario.size)],
      stays: scenario.stays.join(" "),
      warning: scenario.warning.join(" "),
      button: WORDS.button,
      keys: KEYS
    });
  } else {
    say({ files: 1, event: "done", ok: true, code: "deleted", words: WORDS.done(name) });
  }
}

const argv = process.argv.slice(2);
const verb = argv.length === 1 && VERBS.includes(argv[0]) ? argv[0] : null;

// Another command, or a run under Claude, ends 2, with nothing said and stdin not read, as app-only.js's appMain does.
if (!verb || process.env.CLAUDECODE === "1") {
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

// A stand-in for cloud.js, for looking at the library window's Download and Keep in the cloud only by hand (library window design 5.11;
// plan L4b, Task 7). A --fake-engine build copies it to tool/cloud.js of an app that holds nothing else of Studio, so it imports only
// node's own modules. It reads one word, its scenario, from <TMPDIR>/brimm-fake-engine/files/scenario, which the stand-in copyout.js
// reads too:
//   done      each job ends well at once, a download after two steps;
//   progress  a download moves every 200 ms until stdin ends, a cancel line comes or SIGTERM, then says it stopped; Keep in the cloud
//             only, which hears no Stop, ends well 2 s later;
//   failed    a download finds no room, and Keep in the cloud only is not done;
// (done when the file is not there or holds another word). `down` and `online` each read one line, {"id":"…"}, and answer in cloud.js's
// lines, {"files":1,"event":"progress",…} and {"files":1,"event":"done",…}. It appends each run's argv and the request's id as one JSON
// line to <TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl, beside the stand-in library's runs, which is all it writes. It opens, moves
// and reads no video, and never looks at this Mac's settings or folders. Every word it says is cloud.js's own, copied from
// tool/tests/fixtures/library-words.json `files`, and a test holds the two to each other; a video is named as the stand-in library's
// layout A names it, else "this video".
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const SCENARIO_FILE = join(tmpdir(), "brimm-fake-engine", "files", "scenario");
/** Where each run is recorded: the stand-in library's file, beside the library's watched folder, never in it. */
const RAN_FOLDER = join(tmpdir(), "brimm-fake-engine", "library-ran");
const RAN_FILE = join(RAN_FOLDER, "ran.jsonl");
const SCENARIOS = ["done", "progress", "failed"];
const VERBS = ["down", "online"];
/** How often a download in progress moves, and how long Keep in the cloud only takes there. */
const TICK_MS = 200;
const ONLINE_MS = 2000;

/** The videos of the stand-in library's layout A whose files offer a job. */
const NAMES = {
  "v20261210-0900-b2": "Spring offer",
  "v20261212-1530-c3": "Holiday hours",
  "v20261205-1405-d4": "Pricing your first offer",
  "v20261201-1115-f6": "Winter workshop",
  "v20261120-0900-a9": "Autumn promo",
  "v20261110-0900-l1": "Summer recap"
};

// --- cloud.js's own words, copied from library-words.json `files` ---

const WORDS = {
  down: {
    bringing: (part) => `Bringing it from Dropbox · ${part}`,
    done: (name) => `${name} is on this Mac now.`,
    failed: (name) => `There isn't room on this Mac to bring ${name} down.`,
    failedCode: "room",
    stopped: (name) => `Stopped. ${name} is still in Dropbox.`
  },
  online: {
    done: (name) => `${name} is kept in the cloud only now.`,
    failed: (name) => `Studio hasn't finished with the original of ${name}, so it stays on this Mac.`,
    failedCode: "not-done"
  }
};
/** What any script says when it is stopped before it has a request (app-only.js appMain). */
const STOPPED_EARLY = "Stopped. Nothing was left behind.";

/** The size of the video a download brings down, and its words, "1.2 of 2.6 GB", as add.js partWords says them: in thousands, to one decimal. */
const TOTAL = Math.round(2.6 * 1000 ** 3);
const part = (done) => {
  const gb = (bytes) => Math.round((bytes / 1000 / 1000 / 1000) * 10) / 10;
  return `${gb(done)} of ${gb(TOTAL)} GB`;
};

const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const step = (done) => say({ files: 1, event: "progress", done, total: TOTAL, words: WORDS.down.bringing(part(done)) });
const end = (ok, code, words) => say({ files: 1, event: "done", ok, code, words });

function scenarioOf() {
  try {
    const word = readFileSync(SCENARIO_FILE, "utf8").trim();
    return SCENARIOS.includes(word) ? word : "done";
  } catch {
    return "done";
  }
}

/** The request's line, when it holds an id, else null. */
function requestOf(line) {
  try {
    const value = JSON.parse(line);
    return value && typeof value === "object" && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

/** Appends this run's argv and its request's id to ran.jsonl. */
function record(argv, request) {
  mkdirSync(RAN_FOLDER, { recursive: true });
  appendFileSync(RAN_FILE, `${JSON.stringify({ argv, request: request ? { id: request.id } : null })}\n`);
}

const argv = process.argv.slice(2);
const verb = argv.length === 1 && VERBS.includes(argv[0]) ? argv[0] : null;

// Any other command ends 2, with nothing said and stdin not read, as app-only.js's appMain does.
if (!verb) {
  record(argv, null);
  process.exitCode = 2;
  process.stdin.destroy();
} else {
  run(verb);
}

function run(verb) {
  const scenario = scenarioOf();
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let request = null;
  let finished = false;
  /** The download's timer while it moves. */
  let moving = null;

  /** Lets stdin go, so the process ends once its lines are out. */
  const finish = () => {
    finished = true;
    clearInterval(moving);
    input.close();
    process.stdin.destroy();
  };

  /** A cancel line, the end of stdin or a signal: said before any request, or by a download that is moving. Nothing else hears it. */
  const stop = () => {
    if (finished) return;
    if (!request) {
      end(false, "stopped", STOPPED_EARLY);
      finish();
    } else if (moving) {
      end(false, "stopped", WORDS.down.stopped(NAMES[request.id] ?? "this video"));
      finish();
    }
  };
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, stop);

  const answer = () => {
    const name = NAMES[request.id] ?? "this video";
    if (scenario === "failed") {
      end(false, WORDS[verb].failedCode, WORDS[verb].failed(name));
    } else {
      if (verb === "down") {
        step(0);
        step(TOTAL);
      }
      end(true, "done", WORDS[verb].done(name));
    }
    finish();
  };

  input.on("line", (line) => {
    if (finished) return;
    if (request) {
      if (/"cancel"\s*:\s*true/.test(line)) stop();
      return;
    }
    request = requestOf(line);
    record(argv, request);
    if (!request) {
      // A line that is no request ends 1, with nothing said.
      process.exitCode = 1;
      finish();
    } else if (scenario === "progress" && verb === "down") {
      let done = 0;
      step(done);
      // It stays short of the total, so that it is still coming down when it is stopped.
      moving = setInterval(() => {
        done = Math.min(done + Math.floor(TOTAL / 40), TOTAL - Math.floor(TOTAL / 40));
        step(done);
      }, TICK_MS);
    } else if (scenario === "progress") {
      setTimeout(answer, ONLINE_MS);
    } else {
      answer();
    }
  });
  input.on("close", () => {
    if (!finished && !request) record(argv, null);
    stop();
  });
}

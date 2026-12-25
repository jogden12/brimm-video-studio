// A stand-in for copyout.js, for looking at the library window's Copy to… by hand (library window design 5.11; plan L4b, Task 7). A
// --fake-engine build copies it to tool/copyout.js of an app that holds nothing else of Studio, so it imports only node's own modules. It
// reads the scenario the stand-in cloud.js reads, <TMPDIR>/brimm-fake-engine/files/scenario:
//   done      the copy ends well after two steps;
//   progress  the copy moves every 200 ms until stdin ends, a cancel line comes or SIGTERM, then says it stopped;
//   failed    there is no room in the folder;
// (done when the file is not there or holds another word). `copy` reads one line, {"id":"…","to":"/…","what":"original"|"final"}, and
// answers in copyout.js's lines, {"files":1,"event":"progress",…} and {"files":1,"event":"done",…}. It appends each run's argv, the id and
// what was asked, never the folder, as one JSON line to <TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl, which is all it writes. It never
// looks at the folder, copies nothing and reads no video. Every word it says is copyout.js's own, copied from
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
/** How often a copy in progress moves. */
const TICK_MS = 200;

/** The videos of the stand-in library's layout A whose files offer a job. */
const NAMES = {
  "v20261210-0900-b2": "Spring offer",
  "v20261212-1530-c3": "Holiday hours",
  "v20261205-1405-d4": "Pricing your first offer",
  "v20261201-1115-f6": "Winter workshop",
  "v20261120-0900-a9": "Autumn promo",
  "v20261110-0900-l1": "Summer recap"
};

// --- copyout.js's own words, copied from library-words.json `files` ---

const WORDS = {
  copying: (name, part) => `Copying ${name} · ${part}`,
  done: (name) => `Copied ${name}.`,
  room: (name) => `There isn't room there for ${name}. Nothing was copied.`,
  stopped: "Stopped. Nothing was left behind."
};

/** The size of the video being copied, and its words, "1.2 of 2.6 GB", as add.js partWords says them: in thousands, to one decimal. */
const TOTAL = Math.round(2.6 * 1000 ** 3);
const part = (done) => {
  const gb = (bytes) => Math.round((bytes / 1000 / 1000 / 1000) * 10) / 10;
  return `${gb(done)} of ${gb(TOTAL)} GB`;
};

const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const end = (ok, code, words) => say({ files: 1, event: "done", ok, code, words });

function scenarioOf() {
  try {
    const word = readFileSync(SCENARIO_FILE, "utf8").trim();
    return SCENARIOS.includes(word) ? word : "done";
  } catch {
    return "done";
  }
}

/** The request's line, when it holds an id, what to copy and a folder, else null. */
function requestOf(line) {
  try {
    const value = JSON.parse(line);
    const shaped =
      value && typeof value === "object" && typeof value.id === "string" && (value.what === "original" || value.what === "final") && typeof value.to === "string";
    return shaped ? value : null;
  } catch {
    return null;
  }
}

/** Appends this run's argv, the id and what was asked to ran.jsonl. */
function record(argv, request) {
  mkdirSync(RAN_FOLDER, { recursive: true });
  appendFileSync(RAN_FILE, `${JSON.stringify({ argv, request: request ? { id: request.id, what: request.what } : null })}\n`);
}

const argv = process.argv.slice(2);

// Any other command ends 2, with nothing said and stdin not read, as app-only.js's appMain does.
if (argv.length !== 1 || argv[0] !== "copy") {
  record(argv, null);
  process.exitCode = 2;
  process.stdin.destroy();
} else {
  run();
}

function run() {
  const scenario = scenarioOf();
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let request = null;
  let finished = false;
  /** The copy's timer while it moves. */
  let moving = null;

  /** Lets stdin go, so the process ends once its lines are out. */
  const finish = () => {
    finished = true;
    clearInterval(moving);
    input.close();
    process.stdin.destroy();
  };

  /** A cancel line, the end of stdin or a signal. */
  const stop = () => {
    if (finished) return;
    end(false, "stopped", WORDS.stopped);
    finish();
  };
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, stop);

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
      return;
    }
    const name = NAMES[request.id] ?? "this video";
    const step = (done) => say({ files: 1, event: "progress", done, total: TOTAL, words: WORDS.copying(name, part(done)) });
    if (scenario === "failed") {
      end(false, "room", WORDS.room(name));
      finish();
    } else if (scenario === "progress") {
      let done = 0;
      step(done);
      // It stays short of the total, so that it is still copying when it is stopped.
      moving = setInterval(() => {
        done = Math.min(done + Math.floor(TOTAL / 40), TOTAL - Math.floor(TOTAL / 40));
        step(done);
      }, TICK_MS);
    } else {
      step(0);
      step(TOTAL);
      end(true, "done", WORDS.done(name));
      finish();
    }
  });
  input.on("close", () => {
    if (!finished && !request) record(argv, null);
    stop();
  });
}

// A stand-in for add.js, for looking at the library window's sheet and its rows by hand (library window design, 5.9; plan L2, Task 11).
// A --fake-engine build copies it to tool/add.js of an app that holds nothing else of Studio, so it imports only node's own modules. It
// reads one word, its scenario, from <TMPDIR>/brimm-fake-engine/add/scenario, beside the stand-in library's folder:
//   mixed     the sketch's three lines: Downloads (Move), Dropbox online-only (Copy), and a Dropbox copy of layout A's Spring offer;
//   refused   three turned away: a Zoom download, a file that is no video, and one already in Studio's folders;
//   progress  two files, from a drive and another folder (Copy): the first moves every 200 ms until stdin ends, a cancel line
//             comes or SIGTERM, then stopped and done;
//   failed    one file from a drive, which add refuses for want of room;
// (mixed when the file is not there or holds another word). The picture hook drops as many made-up paths as the scenario has videos (3, 3,
// 2 and 1); a path past those has a null item. `look` reads one line, {"paths":[…]}, and answers in look's shape (plan Task 5); `add` reads
// the request, {"files":[…]}, and answers with add's events (Task 6). It appends each run's argv and its request's shape (look's count
// of paths; add's files without their paths, so never a file's or folder's name) as one JSON line to
// <TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl, beside the stand-in library's runs, which is all it writes. It opens, moves and reads no
// video, never looks at a path it is given, and never looks at this Mac's settings or folders. Every word it says is add's own, copied from
// tool/tests/fixtures/library-words.json `add`, and a test holds the two to each other; nothing it says names a file or a folder.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const SCENARIO_FILE = join(tmpdir(), "brimm-fake-engine", "add", "scenario");
/** Where each run is recorded: the stand-in library's file, beside the library's watched folder, never in it. */
const RAN_FOLDER = join(tmpdir(), "brimm-fake-engine", "library-ran");
const RAN_FILE = join(RAN_FOLDER, "ran.jsonl");
const SCENARIOS = ["mixed", "refused", "progress", "failed"];
/** How often the progress scenario moves its row. */
const TICK_MS = 200;

// --- add's own words, copied from library-words.json `add` ---

const WORDS = {
  places: { downloads: "From Downloads", desktop: "From the Desktop", dropbox: "From Dropbox", drive: "From a drive", other: "From another folder" },
  count: (n) => (n === 1 ? "1 video" : `${n} videos`),
  lengthLater: "length when it's here",
  dropboxNote: "Files in Dropbox are always copied.",
  already: (name) => `Already in your library as “${name}”`,
  zoom: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer.",
  onlyVideos: "Only videos can be added.",
  inStudio: "This one is already in Studio's folders.",
  moveNote: {
    downloads: "Move: Studio takes it out of Downloads once its own copy is whole.",
    desktop: "Move: Studio takes it off the Desktop once its own copy is whole.",
    drive: "Move: Studio puts the original in the drive's Trash once its own copy is whole.",
    other: "Move: Studio takes it out of its folder once its own copy is whole."
  },
  copyNote: "Copy: the original stays where it is.",
  adding: (part) => `Adding · ${part}`,
  bringing: (part) => `Bringing it from Dropbox · ${part}`,
  added: "Added",
  stopped: "Stopped.",
  failed: { room: "Couldn't add it: there isn't room on this Mac.", read: "Couldn't add it: Studio can't read it." },
  lookFailed: "Couldn't look at these videos. Ask Jason."
};

// --- Sizes and lengths, as kinds.js sizeText and library.js lengthWords say them ---

const UNITS = ["B", "KB", "MB", "GB", "TB"];
/** kinds.js sizeNumber: `bytes` as the number said of it in the unit at `u`, in thousands: whole in KB and MB, to one decimal in GB and TB. */
function number(bytes, u) {
  let n = bytes;
  for (let step = 0; step < u; step += 1) n /= 1000;
  return u === 0 ? n : u < 3 ? Math.round(n) : Math.round(n * 10) / 10;
}
/** kinds.js sizeUnit: the first unit in which the number said is below 1000, and TB from there on. */
function unitOf(bytes) {
  let u = 0;
  while (u < UNITS.length - 1 && number(bytes, u) >= 1000) u += 1;
  return u;
}
/** kinds.js sizeText: "310 MB", "4.2 GB". */
const sizeText = (bytes) => {
  const u = unitOf(bytes);
  return `${number(bytes, u)} ${UNITS[u]}`;
};
/** add.js partWords: "1.2 of 4.2 GB", both in the total's unit. */
const partWords = (done, total) => {
  const u = unitOf(total);
  return `${number(done, u)} of ${number(total, u)} ${UNITS[u]}`;
};
/** library.js lengthWords: "0:48", "1:02:03". */
function lengthWords(seconds) {
  const total = Math.round(seconds);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// --- The scenarios' made-up videos ---

const MB = 1000 ** 2;
const GB = 1000 ** 3;
/** `n` of `unit`, in whole bytes, so that sizeText says it back. */
const bytesOf = (n, unit) => Math.round(n * unit);

/**
 * Each scenario's videos, one for each dropped path in order. `place` is where the file really is; `seconds` null when its length is not
 * read (not whole here, or turned away first); `whole` false for a file Dropbox keeps online only; `media` whether its name passes
 * lib.js isMedia; `zoom` a Zoom download; `refused` the note that turns it away; `duplicate` the library's name and row key of the video
 * it copies. Keys are made-up drop keys.
 */
const VIDEOS = {
  mixed: [
    { key: "3a91c0e57b2d", place: "downloads", bytes: bytesOf(310, MB), seconds: 48 },
    { key: "8e04f6b1d9a7", place: "dropbox", bytes: bytesOf(4.2, GB), seconds: null, whole: false },
    // Spring offer is in the stand-in library's layout A, under its row key, so the sheet offers Show it.
    { key: "c57d2e8a0f13", place: "dropbox", bytes: bytesOf(2.1, GB), seconds: 542, duplicate: { name: "Spring offer", show: "v20261210-0900-b2" } }
  ],
  refused: [
    { key: "1f6b9e3c7a40", place: "downloads", bytes: bytesOf(85, MB), seconds: null, zoom: true, refused: WORDS.zoom },
    { key: "6d2a0c8f4e15", place: "desktop", bytes: bytesOf(2, MB), seconds: null, media: false, refused: WORDS.onlyVideos },
    { key: "b0e47a2d91c6", place: "other", bytes: bytesOf(1.1, GB), seconds: null, refused: WORDS.inStudio }
  ],
  progress: [
    { key: "4c8e1a7f2b90", place: "drive", bytes: bytesOf(4.2, GB), seconds: 1500 },
    { key: "e2b5d9036a8c", place: "other", bytes: bytesOf(640, MB), seconds: 72 }
  ],
  // Larger than the room the stand-in library's foot shows (layout A: 212 GB free), so that its failure agrees with the foot.
  failed: [{ key: "9b3f7c1e0d52", place: "drive", bytes: bytesOf(240, GB), seconds: 2712 }]
};

/** The places' order on the sheet. */
const PLACE_ORDER = ["downloads", "desktop", "dropbox", "drive", "other"];

/** A place's choice: Move for Downloads and the Desktop, Copy elsewhere, and Dropbox's Copy fixed. */
const howOf = (place) => ({ how: place === "downloads" || place === "desktop" ? "move" : "copy", fixed: place === "dropbox" });

/** kinds.js unlabelled: what it is and its size, never its file's name. */
const nameOf = (video) => `${video.zoom ? "a Zoom download" : "a video"} of ${sizeText(video.bytes)}`;

/** A line with every key (plan Task 5; ledger F6). */
function lineOf(place, { detail, note = "", items, duplicate = null, refused = false }) {
  const { how, fixed } = refused ? { how: "copy", fixed: true } : howOf(place);
  return {
    place,
    words: WORDS.places[place],
    detail,
    note: note || (fixed && place === "dropbox" ? WORDS.dropboxNote : ""),
    how,
    fixed,
    move: fixed ? "" : WORDS.moveNote[place],
    items,
    duplicate,
    refused
  };
}

/** A grouped line's detail: count, length and size when every length is known, else count, size and "length when it's here". */
function detailOf(videos) {
  const bytes = videos.reduce((sum, v) => sum + v.bytes, 0);
  const count = WORDS.count(videos.length);
  if (videos.every((v) => typeof v.seconds === "number")) return `${count} · ${lengthWords(videos.reduce((sum, v) => sum + v.seconds, 0))} · ${sizeText(bytes)}`;
  return `${count} · ${sizeText(bytes)} · ${WORDS.lengthLater}`;
}

/** The scenario's look at `paths`. Each video is turned away first, then a duplicate, and the rest are grouped. The lines go as add.js look
    gives them: place by place in the sheet's order, each place's videos to add first, then its duplicates, then those it turned away. */
function lookOf(scenario, paths) {
  const videos = paths.map((_, i) => VIDEOS[scenario][i] ?? null);
  const at = videos.flatMap((v, i) => (v ? [{ v, i }] : []));
  const lines = PLACE_ORDER.flatMap((place) => {
    const here = at.filter(({ v }) => v.place === place);
    const adding = here.filter(({ v }) => !v.refused && !v.duplicate);
    return [
      ...(adding.length ? [lineOf(place, { detail: detailOf(adding.map(({ v }) => v)), items: adding.map(({ i }) => i) })] : []),
      ...here.filter(({ v }) => !v.refused && v.duplicate).map(({ v, i }) => lineOf(place, { detail: WORDS.count(1), note: WORDS.already(v.duplicate.name), items: [i], duplicate: v.duplicate })),
      ...here.filter(({ v }) => v.refused).map(({ v, i }) => lineOf(place, { detail: "", note: v.refused, items: [i], refused: true }))
    ];
  });
  return {
    add: 1,
    // The videos that can be added, a duplicate among them, and none turned away, as add.js look counts them (Jason, 18 Dec 2026).
    videos: at.filter(({ v }) => !v.refused).length,
    items: videos.map((v) => (v ? { key: v.key, name: nameOf(v), bytes: v.bytes, seconds: v.seconds } : null)),
    lines,
    copy: WORDS.copyNote
  };
}

// --- add ---

/** One event, as a line on stdout. */
const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

/** A file's progress words: Dropbox's bringing-down for a Dropbox file not whole here, Adding for any other. */
const progressWords = (video, done, total) => (video?.place === "dropbox" && video.whole === false ? WORDS.bringing : WORDS.adding)(partWords(done, total));

/** A made-up drop key for a copy, which is a new file with its own inode. */
const copyKey = (key) => [...key].reverse().join("");

/** Answers each file of `files` at once in `scenario`, and then done. */
function addAtOnce(scenario, files) {
  let added = 0;
  let failed = 0;
  for (const file of files) {
    const video = VIDEOS[scenario][file.index];
    const total = Number.isInteger(file.bytes) && file.bytes > 0 ? file.bytes : video?.bytes ?? 0;
    if (!video) {
      emit({ event: "failed", index: file.index, code: "read", words: WORDS.failed.read });
      failed += 1;
    } else if (video.refused || (video.duplicate && !file.anyway)) {
      emit({ event: "failed", index: file.index, code: "refused", words: video.refused ?? WORDS.already(video.duplicate.name) });
      failed += 1;
    } else if (scenario === "failed") {
      emit({ event: "failed", index: file.index, code: "room", words: WORDS.failed.room });
      failed += 1;
    } else {
      emit({ event: "progress", index: file.index, done: 0, total, words: progressWords(video, 0, total) });
      emit({ event: "progress", index: file.index, done: total, total, words: progressWords(video, total, total) });
      // A file Dropbox brought down is then copied in, in Adding's words, as add.js says it.
      if (progressWords(video, total, total) !== WORDS.adding(partWords(total, total))) emit({ event: "progress", index: file.index, done: total, total, words: WORDS.adding(partWords(total, total)) });
      // A Move by rename keeps the file's inode, and so its key; a copy is a new file.
      const moved = file.how === "move" && video.place !== "drive";
      emit({ event: "added", index: file.index, key: moved ? file.key ?? video.key : copyKey(video.key), words: WORDS.added });
      added += 1;
    }
  }
  emit({ event: "done", added, failed, stopped: false });
}

/** The progress scenario: the first file moves every TICK_MS and never ends; `stop` ends it with stopped and done. */
function addSlowly(files) {
  const first = files[0];
  const video = VIDEOS.progress[first.index];
  const total = Number.isInteger(first.bytes) && first.bytes > 0 ? first.bytes : video?.bytes ?? 0;
  const step = Math.max(1, Math.floor(total / 40));
  let done = 0;
  emit({ event: "progress", index: first.index, done, total, words: progressWords(video, done, total) });
  const timer = setInterval(() => {
    // It stays short of the total, so the row is still adding when it is stopped.
    done = Math.min(done + step, total - step);
    emit({ event: "progress", index: first.index, done, total, words: progressWords(video, done, total) });
  }, TICK_MS);
  return () => {
    clearInterval(timer);
    emit({ event: "stopped", index: first.index, words: WORDS.stopped });
    emit({ event: "done", added: 0, failed: 0, stopped: true });
  };
}

// --- The run ---

/** The scenario's word, or mixed. */
function scenarioOf() {
  try {
    const word = readFileSync(SCENARIO_FILE, "utf8").trim();
    return SCENARIOS.includes(word) ? word : "mixed";
  } catch {
    return "mixed";
  }
}

/** The files of an add request when every one is whole in shape, as add.js filesOf asks: else null, and nothing is added. */
function filesOf(request) {
  if (!request || !Array.isArray(request.files)) return null;
  const shaped = (f) =>
    f !== null && typeof f === "object" && Number.isInteger(f.index) && f.index >= 0 && typeof f.path === "string" && f.path !== "" &&
    typeof f.key === "string" && Number.isInteger(f.bytes) && f.bytes >= 0 && (f.how === "move" || f.how === "copy") && typeof f.anyway === "boolean";
  return request.files.every(shaped) ? request.files : null;
}

/** The run's request line, parsed, or null. */
function parsed(line) {
  try {
    const value = JSON.parse(line);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** What ran.jsonl keeps of a request: look's count of paths, and add's files without their paths, so that no file's or folder's name
    is ever written; null for a request of neither shape. */
function shapeOf(request) {
  if (!request) return null;
  if (Array.isArray(request.paths)) return { paths: request.paths.length };
  if (Array.isArray(request.files)) {
    return { files: request.files.map((file) => (file !== null && typeof file === "object" && !Array.isArray(file) ? (({ path, ...rest }) => rest)(file) : null)) };
  }
  return null;
}

/** Appends this run's argv and its request's shape (shapeOf) to ran.jsonl. */
function record(argv, request) {
  mkdirSync(RAN_FOLDER, { recursive: true });
  appendFileSync(RAN_FILE, `${JSON.stringify({ argv, request: shapeOf(request) })}\n`);
}

const argv = process.argv.slice(2);
/** look or add, or null for any other command or more than one word. */
const verb = argv.length === 1 && (argv[0] === "look" || argv[0] === "add") ? argv[0] : null;
const scenario = scenarioOf();
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
/** Set once done is said, and by then stdin is let go. */
let finished = false;
/** What stops the run under way, once it has begun. */
let stopRun = null;

/** Lets stdin go, so the process ends once its lines are out. */
function finish() {
  finished = true;
  input.close();
  process.stdin.destroy();
}

/** Ends an add that is under way, or one that never had a request, with done stopped. */
function stop() {
  if (finished) return;
  if (stopRun) stopRun();
  else emit({ event: "done", added: 0, failed: 0, stopped: true });
  finish();
}

// Any other command is add.js's internal error, said at once without reading stdin, and ends 2.
if (!verb) {
  record(argv, null);
  emit({ add: 1, error: { code: "internal", words: WORDS.lookFailed } });
  process.exitCode = 2;
  finish();
}

// add.js stops on SIGTERM and SIGINT as on the end of stdin (plan Task 8): the app's Stop and quit sends SIGTERM.
if (verb === "add") for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, stop);

let first = true;
input.on("line", (line) => {
  if (finished) return;
  if (!first) {
    if (parsed(line)?.cancel === true) stop();
    return;
  }
  first = false;
  const request = parsed(line);
  record(argv, request);
  if (verb === "look") {
    const paths = Array.isArray(request?.paths) && request.paths.every((p) => typeof p === "string") ? request.paths : null;
    emit(paths ? lookOf(scenario, paths) : { add: 1, error: { code: "internal", words: WORDS.lookFailed } });
    finish();
    return;
  }
  const files = filesOf(request) ?? [];
  if (scenario === "progress" && files.length > 0) {
    stopRun = addSlowly(files);
    return;
  }
  addAtOnce(scenario, files);
  finish();
});
input.on("close", () => {
  if (finished) return;
  if (first) record(argv, null);
  if (verb === "add") return stop();
  if (first) emit({ add: 1, error: { code: "internal", words: WORDS.lookFailed } });
  finished = true;
});

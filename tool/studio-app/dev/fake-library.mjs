// A stand-in for edit.js's library, for looking at the library window by hand (library window design, section 6, "L1 (pictures)"; plan
// Task 18). A --fake-engine build copies it to tool/edit.js of an app that holds nothing else of Studio, so it imports only node's own
// modules. It reads one word, its scenario, from <TMPDIR>/brimm-fake-engine/library/scenario, beside the setup stand-in's needs file:
//   empty, layout-a, gated, three-hundred, dropbox-gone, arriving, error, other-mac, update-ready, dev or posters
// (layout A when the file is not there or holds another word). It answers `library` with that scenario's one line, `library places <id>`
// with layout A's other places (none in any other scenario), and every command the window may run with a --json reply, and appends each
// run's argv as one JSON line
// to <TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl, beside the scenario's folder, which with the two folders is all it writes. It
// opens, moves and reads no video, and never looks at this Mac's settings or folders. Every word it says is the library's own
// (tool/library.js), copied, and a test holds the two to each other. Every list's `watch` is the scenario's folder, which holds only
// `scenario` and `picture` and, in the posters scenario, the poster files it writes once under it (episode-<id>/poster/<id>.jpg, for its one video that has one
// and for two gated videos, whose files the window must still not draw), so a scenario written while the window is open shows at once; ran.jsonl is kept out of it so that a run never
// starts another look, and nothing the window makes (its pictures) may be written into it, for the same reason. `picture` in that folder
// ("light" or "dark") asks the window's picture hook for a picture of the scenario; this stand-in does not read it.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FOLDER = join(tmpdir(), "brimm-fake-engine", "library");
const SCENARIO_FILE = join(FOLDER, "scenario");
/** Where each run is recorded: beside the watched folder, never in it. */
const RAN_FOLDER = join(tmpdir(), "brimm-fake-engine", "library-ran");
const RAN_FILE = join(RAN_FOLDER, "ran.jsonl");
const SCENARIOS = ["empty", "layout-a", "gated", "three-hundred", "dropbox-gone", "arriving", "error", "other-mac", "update-ready", "dev", "posters"];
/** When every scenario's Node looked. */
const AT = "2026-12-16T10:42:00-05:00";
/** A small JPEG (72 by 44, a Lavender to Evergreen wash): the poster the posters scenario writes, once, for a row that has one. */
const POSTER_JPEG = "/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAASKADAAQAAAABAAAALAAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgALABIAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMACQkJCQkJEAkJEBYQEBAWHhYWFhYeJh4eHh4eJi4mJiYmJiYuLi4uLi4uLjc3Nzc3N0BAQEBASEhISEhISEhISP/bAEMBCwwMEhESHxERH0szKjNLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS//dAAQABf/aAAwDAQACEQMRAD8A6aSqMlXpKoyV3MplOSqUlXZKpSVDIZSkqlJV2SqUlQzNlKSqUlXZKpSVmzNlKSoamkqGpIP/0OmkqjJV6SqMldzKZTkqlJV2SqUlQyGUpKpSVdkqlJUMzZSkqlJV2SqUlZszZSkqGppKhqSD/9HppKoyVekqjJXcymU5KpSVdkqlJUMhlKSqUlXZKpSVDM2UpKpSVdkqlJWbM2UpKhqaSoakg//Z";

/** The word a client's name stands for, in the gated scenario's fields that the window never shows. */
const SENTINEL = "ZZCLIENTZZ";

// --- The library's own words, copied from tool/library.js ---

/** library.js VIEWS: the sidebar's videos views, in order. */
const VIEWS = [
  { id: "waiting", words: "Waiting on you", empty: "Nothing is waiting on you." },
  { id: "progress", words: "In progress", empty: "Nothing in progress." },
  { id: "handed", words: "Handed off", empty: "Nothing handed off yet." },
  { id: "planned", words: "Planned", empty: "No planned videos." },
  { id: "sessions", words: "Sessions", empty: "No sessions." },
  { id: "left", words: "Left alone", empty: "Nothing left alone." },
  { id: "archived", words: "Archived", empty: "Nothing archived." },
  { id: "all", words: "All", empty: "No videos yet. Drop one here, or choose Add videos." }
];

/** The stages the scenarios use, from library.js STAGES: words, view, the trail's step, and the button's rule (`say`, with "<name>" for
    the video's name; `talk`, Talk to Claude's sentence; `app`, Open in HyperFrames; `run`, a command), or none. */
const STAGES = {
  waiting: { words: "Needs your answer", view: "waiting", at: "Imported", button: { label: "Answer…", say: "What's waiting?" } },
  "held-session": { words: "Held beside a session", view: "waiting", at: "Imported", button: { label: "Talk to Claude", say: "It was a session after all" } },
  spellings: { words: "Check spellings", view: "waiting", at: "Read", button: { label: "Check spellings", say: "What did Claude find in “<name>”?" } },
  "open-app": { words: "Ready to edit", view: "waiting", at: "Named", button: { label: "Open in HyperFrames", app: true } },
  "in-app": { words: "In HyperFrames", view: "progress", at: "In HyperFrames", button: { label: "Open in HyperFrames", app: true } },
  exported: { words: "Exported", view: "waiting", at: "Exported", button: { label: "Hand it off…", say: "Hand off “<name>”" } },
  ops: { words: "Handed off 15 Dec · waiting in BRIMM Ops", view: "handed", at: "Handed off", button: { label: "Open BRIMM Ops", run: ["guide", "ops", "--json"] } },
  "session-reading": { words: "Claude is reading", view: "progress", at: "Answered", button: null },
  film: { words: "Planned", view: "planned", at: "Planned", button: { label: "Talk to Claude", talk: true } },
  archived: { words: "Archived", view: "archived", at: "Imported", button: { label: "Unarchive", unarchive: true } },
  "left-alone": { words: "Left alone", view: "left", at: "Imported", button: null },
  "record-arriving": { words: "Arriving from Dropbox…", view: "progress", at: "Imported", button: null }
};

/** library.js WORDS.talk and WORDS.openIn: the sentences a row copies, Talk to Claude's and Open in HyperFrames'. Every run carries one as its
    `say`, which the window copies when the command's reply asks her something (buttonOf, playAction, revealAction, projectRows). */
const talkSay = (name) => `What's next for “${name}”?`;
const openInSay = (name) => `Open “${name}” in HyperFrames`;

/** library.js TRAILS, and every step in one order (trailFor). */
const TRAILS = {
  video: ["Imported", "Answered", "Read", "Named", "In HyperFrames", "Exported", "Handed off"],
  session: ["Imported", "Answered", "Read", "Chosen", "Handed off"],
  plan: ["Planned", "Filmed", "In HyperFrames", "Exported", "Handed off"]
};
const STEP_ORDER = ["Planned", "Filmed", "Imported", "Answered", "Read", "Named", "Chosen", "In HyperFrames", "Exported", "Handed off"];

/** library.js ROLES: each file's role and its words. */
const ROLES = {
  original: "Original",
  recording: "Recording, for editing",
  copy: "Copy for HyperFrames",
  words: "Words and captions",
  exports: "Exports",
  record: "Record",
  final: "Final video and hand-off"
};

/** library.js FILES_JOBS and filesAction: the words of each job a file's row offers that only the app runs. */
const JOBS = { download: "Download", online: "Keep in the cloud only", "copy-original": "Copy to…", "copy-final": "Copy to…" };

/** The jobs edit.js offers on the FILES row of `role` (libraryDetails), for a video this Mac keeps that is not gated: Download while the original is online
    only, Keep in the cloud only once this Mac's own copy of the recording is gone (`macCopy`), then Copy to…; Copy to… on the recording when there is no
    original (`listed`), and on the final video. None on a row whose file is missing. */
function jobsOf(role, place, cloud, { macCopy, listed }) {
  if (place === "missing" || place === "trash" || place === "deleted") return [];
  if (role === "original") return [...(cloud ? ["download"] : macCopy ? [] : ["online"]), "copy-original"];
  if (role === "recording") return listed ? [] : ["copy-original"];
  return role === "final" ? ["copy-final"] : [];
}

/** A Mac as Studio speaks it (kinds.js spokenMac): "Sallie's laptop", "the Mac Studio". */
const spoken = (mac) => (/['’]s\b/.test(mac) ? mac : `the ${mac}`);

/** A Mac view's id, as statusFileName makes a Mac's name a file's. */
const macView = (mac) => `mac:${mac.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;

/** A file's place in words (placeOf). */
function placeWords(place, mac) {
  return { here: "This Mac", dropbox: "Dropbox", downloads: "Downloads", other: `On ${spoken(mac)}`, missing: "Missing", trash: "In the Trash", deleted: "Deleted", arriving: "Arriving from Dropbox…" }[place];
}

/** A length in seconds as the tile says it (lengthWords): "" for no length. */
function lengthWords(seconds) {
  if (typeof seconds !== "number" || !(seconds > 0)) return "";
  const total = Math.round(seconds);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const two = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The trail for a video of `kind` whose stage stands at `at` (trailFor). */
function trailOf(kind, at) {
  const steps = TRAILS[kind];
  const order = STEP_ORDER.indexOf(at);
  const before = steps.filter((s) => STEP_ORDER.indexOf(s) <= order);
  const now = before.length ? before.at(-1) : steps[0];
  const here = steps.indexOf(now);
  const end = now === steps.at(-1);
  return steps.map((words, i) => ({ words, state: end || i < here ? "done" : i === here ? "now" : "later" }));
}

/** A row's one button (buttonOf): none for another Mac's video; Open in HyperFrames runs `app` only for a video here and not gated. */
function buttonOf(stage, { id, name, gated, session, otherMac }) {
  const rule = STAGES[stage].button;
  if (!rule || otherMac) return null;
  const talk = { do: "say", label: "Talk to Claude", say: talkSay(name) };
  if (session && rule.label.startsWith("Hand")) return talk;
  if (rule.app) return gated || !id ? talk : { do: "run", label: rule.label, run: ["app", id, "--json"], say: openInSay(name) };
  if (rule.unarchive) return { do: "run", label: rule.label, run: ["unarchive", id, "--json"], say: talkSay(name) };
  if (rule.run) return { do: "run", label: rule.label, run: rule.run, say: talkSay(name) };
  if (rule.talk) return talk;
  return { do: "say", label: rule.label, say: rule.say.replace("<name>", () => name) };
}

// --- Rows and lines ---

/**
 * One row of the list, as `library` sends it. `mac` is the Mac another Mac's video is on (none for this Mac's); `line` the line's parts
 * after the stage's words; `files` each file as [role, place, bytes, cloud]; `play` and `reveal` (a role) its Play and Show in Finder;
 * `hidden` fields the window never shows (the gated scenario puts the sentinel there).
 */
function row(f, thisMac) {
  const here = f.mac === undefined;
  const mac = here ? "This Mac" : f.mac;
  const otherMac = here ? "" : f.mac;
  const session = Boolean(f.session);
  const gated = Boolean(f.gated || session);
  const known = STAGES[f.stage];
  const stage = otherMac
    ? { id: f.stage, words: `${known.words} · on ${spoken(otherMac)}`, view: known.view === "waiting" ? "progress" : known.view }
    : { id: f.stage, words: known.words, view: known.view };
  const id = f.id ?? null;
  const tile = session ? { kind: "session", words: "S" } : gated ? { kind: "unanswered", words: "?" } : { kind: "length", words: lengthWords(f.seconds) };
  // What the file rows' jobs go by (jobsOf): whether this Mac has its own copy of the recording, and whether Original files still has it (an Original
  // row she did not delete).
  const has = { macCopy: (f.files ?? []).some(([role, place]) => role === "recording" && place === "here"), listed: (f.files ?? []).some(([role, place]) => role === "original" && place !== "deleted") };
  const jobsFor = (role, place, cloud) => (id && here && !gated ? jobsOf(role, place, cloud, has).map((job) => ({ do: "files", label: JOBS[job], job, id, name: f.name })) : []);
  const actions = [];
  if (f.play && id) actions.push({ do: "run", label: "Play", run: ["which", id, "--copy-only", "--json"], say: talkSay(f.name) });
  if (f.reveal && id && !gated) actions.push({ do: "run", label: "Show in Finder", run: ["reveal", id, f.reveal, "--json"], say: talkSay(f.name) });
  // edit.js mayFree: a video with files of its own on this Mac, not gated, archived or a plan.
  if (id && here && !gated && f.stage !== "archived" && known.view !== "planned" && (f.files ?? []).some(([, place]) => place === "here")) actions.push({ do: "run", label: "Free up space", run: ["free", id, "--json"], say: talkSay(f.name) });
  if (id && here && f.stage !== "archived") actions.push({ do: "run", label: "Archive", run: ["archive", id, "--json"], say: talkSay(f.name) });
  // edit.js mayTrash: the last button, on an archived or handed-off video with a file here the Trash could take.
  const takes = ([role, place]) => place === "here" && (role === "recording" || role === "copy" || (role === "words" && f.stage === "archived"));
  if (id && here && (f.stage === "archived" || f.stage === "ops") && (f.files ?? []).some(takes)) actions.push({ do: "files", label: "Move to Trash…", job: "trash", id, name: f.name });
  // edit.js mayDropDelete: after it, on a video of this Mac that is not a plan and whose recording is in Original files, a gated one's too.
  if (id && here && known.view !== "planned" && has.listed) actions.push({ do: "files", label: "Delete from Dropbox…", job: "dropdelete", id, name: f.name });
  return {
    id,
    key: f.key ?? id,
    name: f.name,
    gated,
    session,
    ...(f.hidden ?? {}),
    tile,
    kind: f.kind ?? (session ? "Session" : "Video"),
    seconds: f.seconds ?? null,
    bytes: f.bytes ?? null,
    recorded: f.recorded ?? null,
    mac,
    here,
    stage,
    line: [stage.words, ...(f.line ?? [])].join(" · "),
    next: { text: f.next ?? "", after: "" },
    trail: trailOf(session ? "session" : stage.view === "planned" ? "plan" : "video", known.at),
    button: buttonOf(f.stage, { id, name: f.name, gated, session, otherMac }),
    actions,
    views: stage.view === "archived" ? ["archived"] : [...(stage.view ? [stage.view] : []), ...(session ? ["sessions"] : []), "all", macView(here ? thisMac : otherMac)],
    files: (f.files ?? []).map(([role, place, bytes, cloud = false]) => ({ role, words: ROLES[role], place, where: placeWords(place, mac), cloud, bytes: bytes ?? null, actions: jobsFor(role, place, cloud) })),
    projects: gated ? [] : (f.projects ?? []).map((p) => (p.action?.do === "run" ? { ...p, action: { ...p.action, say: openInSay(f.name) } } : p)),
    reelKit: gated ? [] : (f.reelKit ?? []),
    ops: f.ops ?? null,
    problem: f.problem ?? null,
    // A poster's path, as Node sends it (Task 14): only for a row that is not gated, and null for every other.
    poster: f.poster && !gated ? f.poster : null
  };
}

/** library.js OTHER_PLACES: the other places, in the sidebar's order, by their ids and words. */
const OTHER_PLACES = [
  { id: "hyperframes", words: "HyperFrames" },
  { id: "transcripts", words: "Transcript tool" },
  { id: "tests", words: "Test recordings" }
];

/** library.js WORDS.zoomCall and WORDS.videoDay: a dated folder of the transcript tool's, by its day and its kind. */
const zoomCall = (day) => `Zoom call, ${day}`;
const videoDay = (day) => `Video, ${day}`;

/** The window's Open in HyperFrames of the project `key` in HyperFrames' place (edit.js hyperframesItems). */
const openProject = (key) => ["library", "places", "hyperframes", "open", key, "--json"];

/** Layout A's other places, as `library places <id>` lists each: three projects she made in HyperFrames, and two dated folders of the
    transcript tool's. A laptop has no saved test recordings, so that place is not on it (5.7). */
const LAYOUT_A_PLACES = {
  hyperframes: [
    { key: "h-5d2a9c81e7f0", words: "Spring launch teaser", when: "2026-12-15", action: openProject("h-5d2a9c81e7f0") },
    { key: "h-0c7e4b19a6d3", words: "Brand intro, square", when: "2026-12-09", action: openProject("h-0c7e4b19a6d3") },
    { key: "h-9a41f2d07b6e", words: "Holiday card", when: "2026-11-28", action: openProject("h-9a41f2d07b6e") }
  ],
  transcripts: [
    { key: "t-2e8b5f0c91a4", words: zoomCall("14 Dec"), count: 2 },
    { key: "t-71c0d9e4a3b8", words: videoDay("13 Dec"), count: 3 }
  ]
};

/** The line's `places`: each of `listed`'s places, in OTHER_PLACES' order, with the number of its items. */
const placesOf = (listed) => OTHER_PLACES.filter(({ id }) => Object.hasOwn(listed, id)).map(({ id, words }) => ({ id, words, count: listed[id].length }));

/** One whole `library` line: the top fields, the views with their counts, then this Mac's view and each other Mac's, and the rows. */
function listOf(rows, { thisMac = "Sallie's laptop", dev = false, commit = null, ready = false, free = 212400000000, drop = { waiting: 0, words: "" }, places = [] } = {}) {
  const videos = rows.map((f) => row(f, thisMac));
  const others = [...new Set(rows.filter((f) => f.mac !== undefined).map((f) => f.mac))];
  const count = (id) => videos.filter((r) => r.views.includes(id)).length;
  const views = [
    ...VIEWS.map((v) => ({ ...v, count: count(v.id) })),
    { id: macView(thisMac), words: "This Mac", count: count(macView(thisMac)) },
    ...others.map((mac) => ({ id: macView(mac), words: spoken(mac), count: count(macView(mac)) }))
  ];
  return { library: 1, at: AT, mac: thisMac, dev, studio: { version: "1.5.0", build: 11, commit }, disk: { free }, update: { ready }, drop, views, places, notes: [], watch: [FOLDER], videos };
}

const GB = 1000000000;
/** `n` gigabytes, in whole bytes. */
const gb = (n) => Math.round(n * GB);
const app = (id, ...reel) => ({ do: "run", label: "Open", run: ["app", id, ...reel, "--json"] });

/** Layout A (design 5.1): one video of each kind, on `thisMac`, and one on `otherMac`. */
function layoutA(otherMac) {
  return [
    { id: "v20261214-1042-a1", name: "Video of 14 Dec", stage: "waiting", gated: true, seconds: 720, bytes: gb(1.2), recorded: "2026-12-14", line: ["12 min"], next: "Tell Claude what this video is.", play: true, files: [["original", "dropbox", gb(1.2), true]] },
    {
      id: "v20261210-0900-b2", name: "Spring offer", stage: "spellings", seconds: 542, bytes: gb(2.1), recorded: "2026-12-10", line: ["raw video"], next: "Check the spellings Claude found.", play: true, reveal: "recording",
      files: [["original", "dropbox", gb(2.1)], ["recording", "here", gb(2.1)], ["words", "here", 48000], ["record", "dropbox", 31000]]
    },
    {
      id: "v20261212-1530-c3", name: "Holiday hours", stage: "exported", kind: "Short video", seconds: 48, bytes: 310000000, recorded: "2026-12-12", line: ["found in Downloads", "short video"],
      next: "You have exported it. Say “hand it off” when it is right.", play: true, reveal: "recording",
      files: [["original", "dropbox", 310000000], ["copy", "here", 180000000], ["exports", "downloads", 96000000], ["record", "dropbox", 40000]],
      projects: [{ words: "Main video, exported 15 Dec", action: app("v20261212-1530-c3") }]
    },
    {
      id: "v20261205-1405-d4", name: "Pricing your first offer", stage: "in-app", seconds: 845, bytes: gb(3.3), recorded: "2026-12-05", line: ["main + 2 Reels"], next: "Edit it in HyperFrames, then export it.", play: true, reveal: "copy",
      files: [["original", "dropbox", gb(3.3)], ["copy", "here", gb(1.9)], ["record", "dropbox", 52000]],
      projects: [
        { words: "Main video", action: app("v20261205-1405-d4") },
        { words: "Reel 1", action: app("v20261205-1405-d4", "reel", "1") },
        { words: "Reel 2 suggested by Claude, not made", action: { do: "say", label: "Make this Reel…", say: "Make Reel 2 of “Pricing your first offer”" } }
      ],
      reelKit: [{ words: "Reel Kit edit: storyboard ready" }]
    },
    { id: "s20261212-1000-e5", name: "Session, 2026-12-12", stage: "session-reading", session: true, seconds: 3120, bytes: gb(4.1), recorded: "2026-12-12", line: ["52 min"], next: "Claude is reading it. Nothing to do yet.", play: true, files: [["recording", "here", gb(4.1)]] },
    {
      id: "v20261201-1115-f6", name: "Winter workshop", stage: "ops", seconds: 1260, bytes: gb(2.6), recorded: "2026-12-01", line: ["main + 1 Reel"], next: "BRIMM Ops has it.", play: true, reveal: "final",
      files: [["original", "dropbox", gb(2.6), true], ["final", "dropbox", 420000000]],
      projects: [{ words: "Main video, exported 14 Dec", action: app("v20261201-1115-f6") }, { words: "Reel 1, exported 14 Dec", action: app("v20261201-1115-f6", "reel", "1") }],
      ops: { words: "Handed off 15 Dec · waiting in BRIMM Ops", note: null }
    },
    { id: "p20261218-0000-g7", name: "Client stories", stage: "film", kind: "Planned video", line: ["2 shots"], next: "Film it, then drop the footage in." },
    { id: "v20261202-1610-h8", name: "Video of 2 Dec", stage: "left-alone", gated: true, seconds: 95, bytes: 140000000, recorded: "2026-12-02", line: ["2 min"], play: true, files: [["original", "dropbox", 140000000, true]] },
    { id: "v20261120-0900-a9", name: "Autumn promo", stage: "archived", kind: "Short video", seconds: 41, bytes: 160000000, recorded: "2026-11-20", line: ["short video"], play: true, files: [["original", "dropbox", 160000000, true], ["recording", "trash"], ["copy", "here", 210000000]] },
    // A recording she deleted from Dropbox: the Original row reads Deleted, and this Mac still has the copy (plan L4c).
    { id: "v20261110-0900-l1", name: "Summer recap", stage: "archived", kind: "Short video", seconds: 33, bytes: 120000000, recorded: "2026-11-10", line: ["short video"], play: true, files: [["original", "deleted"], ["recording", "here", 120000000]] },
    { id: "v20261211-1300-j9", name: "Studio tour", stage: "in-app", mac: otherMac, seconds: 400, bytes: 900000000, recorded: "2026-12-11", line: ["main video"], next: `It is on ${spoken(otherMac)}. Carry on there.`, files: [["original", "other", 900000000]] }
  ];
}

/** The gated scenario: a session with her own name for it, a video held beside one, one not yet answered, one left alone and a session
    handed off, each with the sentinel in what the window never shows; and one video that is not gated. */
function gatedRows() {
  const hidden = (n) => ({ aliases: [`${SENTINEL} call ${n}`], source: `Zoom with ${SENTINEL}`, poster: `${SENTINEL}-${n}`, chosenName: `Coaching ${SENTINEL}` });
  return [
    { id: "s20261212-1000-e5", name: "Session, 2026-12-12", stage: "session-reading", session: true, seconds: 3120, recorded: "2026-12-12", line: ["52 min"], next: "Claude is reading it. Nothing to do yet.", play: true, files: [["recording", "here", gb(4.1)]], hidden: hidden(1) },
    { id: "v20261212-1105-k1", name: "Video of 12 Dec", stage: "held-session", session: true, seconds: 610, recorded: "2026-12-12", line: ["10 min"], play: true, files: [["recording", "here", 900000000]], hidden: hidden(2) },
    { id: "v20261215-0930-k2", name: "Video of 15 Dec", stage: "waiting", gated: true, seconds: 300, recorded: "2026-12-15", line: ["5 min"], next: "Tell Claude what this video is.", play: true, files: [["original", "dropbox", 500000000, true]], hidden: hidden(3) },
    { id: "v20261203-1400-k3", name: "Video of 3 Dec", stage: "left-alone", gated: true, seconds: 45, recorded: "2026-12-03", line: ["1 min"], hidden: hidden(4) },
    { id: "s20261118-1000-k5", name: "Session, 2026-11-18", stage: "archived", session: true, seconds: 2700, recorded: "2026-11-18", line: ["45 min"], play: true, files: [["original", "dropbox", gb(3.2), true], ["recording", "here", gb(3.2)]], hidden: hidden(6) },
    { id: "s20261201-1000-k4", name: "Session, 2026-12-01", stage: "ops", session: true, seconds: 2900, recorded: "2026-12-01", line: ["48 min"], ops: { words: "Handed off 15 Dec · waiting in BRIMM Ops", note: null }, hidden: hidden(5) },
    {
      id: "v20261212-1530-c3", name: "Holiday hours", stage: "exported", kind: "Short video", seconds: 48, recorded: "2026-12-12", line: ["found in Downloads", "short video"], play: true, reveal: "recording",
      files: [["copy", "here", 180000000]], projects: [{ words: "Main video, exported 15 Dec", action: app("v20261212-1530-c3") }]
    }
  ];
}

/** Where the posters scenario keeps the poster of the video `id`, under its own folder: <scenario folder>/<episode>/poster/<id>.jpg. */
const posterAt = (id) => join(FOLDER, `episode-${id}`, "poster", `${id}.jpg`);

/** The poster file of the video `id`, made when it is not there (and only then, so that a look does not wake the folder's watch again). */
function writePoster(id) {
  const at = posterAt(id);
  if (existsSync(at)) return at;
  mkdirSync(join(FOLDER, `episode-${id}`, "poster"), { recursive: true });
  writeFileSync(at, Buffer.from(POSTER_JPEG, "base64"));
  return at;
}

/** The posters scenario: layout A's Spring offer, which is not gated, has its poster, and so do two gated videos' files, which Node never
    sends (a video not yet answered, a session), so that the window's tile for each is the plain one. */
function posterRows() {
  const rows = layoutA("Mac Studio").filter((f) => ["v20261214-1042-a1", "v20261210-0900-b2", "s20261212-1000-e5"].includes(f.id));
  for (const f of rows) {
    const at = writePoster(f.id);
    if (!(f.gated || f.session)) f.poster = at;
  }
  return rows;
}

/** 300 made-up videos of this Mac, at the stages a long list mostly holds. */
function threeHundred() {
  const stages = ["ops", "exported", "in-app", "open-app", "spellings"];
  return Array.from({ length: 300 }, (_, i) => {
    const id = `v20261201-${String(i).padStart(4, "0")}-z${i}`;
    const stage = stages[i % stages.length];
    return {
      id, name: `Made-up video number ${i + 1}`, stage, seconds: 30 + ((i * 37) % 1800), bytes: (i + 1) * 3000000, recorded: "2026-12-01", line: ["raw video"], next: "A made-up video, for a long list.", play: true, reveal: "recording",
      files: [["original", "dropbox", (i + 1) * 3000000], ["recording", "here", (i + 1) * 3000000]],
      ...(stage === "ops" ? { ops: { words: "Handed off 15 Dec · waiting in BRIMM Ops", note: null } } : {})
    };
  });
}

/** Two records still coming down from Dropbox, beside two videos that are here. */
function arrivingRows() {
  const coming = (key, day) => ({ key, name: `Video of ${day} (Mac Studio)`, stage: "record-arriving", mac: "Mac Studio", gated: true, problem: "arriving", files: [["record", "arriving"]] });
  const [, spring, holiday] = layoutA("Mac Studio");
  return [coming("a-3f9c2e71b0d4", "16 Dec"), coming("a-8b1e60c4f2a7", "15 Dec"), spring, holiday];
}

/** Videos kept on the Mac Studio, seen from Sallie's laptop, and one kept here. */
function otherMacRows() {
  const there = (f) => ({ mac: "Mac Studio", next: "It is on the Mac Studio. Carry on there.", ...f });
  const [, spring] = layoutA("Mac Studio");
  return [
    there({ id: "v20261214-1042-a1", name: "Video of 14 Dec (Mac Studio)", stage: "waiting", gated: true, seconds: 720, recorded: "2026-12-14", line: ["12 min"], files: [["original", "other", gb(1.2)]] }),
    there({ id: "v20261211-1300-j9", name: "Studio tour", stage: "in-app", seconds: 400, recorded: "2026-12-11", line: ["main video"], files: [["original", "other", 900000000]] }),
    there({ id: "v20261209-1000-m2", name: "New year offer", stage: "exported", seconds: 75, recorded: "2026-12-09", line: ["short video"], files: [["original", "other", 200000000]] }),
    there({ id: "v20261120-1000-m3", name: "Autumn recap", stage: "ops", seconds: 980, recorded: "2026-11-20", line: ["main video"], files: [["final", "other", 300000000]], ops: { words: "Handed off 15 Dec · waiting in BRIMM Ops", note: null } }),
    spring
  ];
}

/** Each scenario's `library` line. */
function libraryLine(scenario) {
  switch (scenario) {
    case "empty": return listOf([]);
    case "gated": return listOf(gatedRows());
    case "three-hundred": return listOf(threeHundred());
    case "dropbox-gone": return { library: 1, error: { code: "dropbox", words: "Studio can't reach your Dropbox folder." } };
    // An error nobody foresaw says only its code (design 5.2, "Errors"): the window keeps its last list and says when it is from.
    case "error": return { library: 1, error: { code: "internal" } };
    case "arriving": return listOf(arrivingRows());
    case "posters": return listOf(posterRows());
    case "other-mac": return listOf(otherMacRows(), { drop: { waiting: 1, words: "1 video is waiting in your drop folder." } });
    case "update-ready": return listOf(layoutA("Mac Studio"), { ready: true });
    // The development Mac: the Mac Studio, run from Studio's checkout at its commit.
    case "dev": return listOf(layoutA("Sallie's laptop"), { thisMac: "Mac Studio", dev: true, commit: "987decd0", free: gb(1480) });
    default: return listOf(layoutA("Mac Studio"), { places: placesOf(LAYOUT_A_PLACES) });
  }
}

// --- The commands ---

/** library.js RUNNABLE: the commands the window may run from a row, and the slots' rules (mayRun). */
const RUNNABLE = [
  ["app", "<id>", "--json"],
  ["app", "<id>", "reel", "<n>", "--json"],
  ["which", "<id>", "--copy-only", "--json"],
  ["reveal", "<id>", "<role>", "--json"],
  ["archive", "<id>", "--json"],
  ["unarchive", "<id>", "--json"],
  ["free", "<id>", "--json"],
  ["guide", "ops", "--json"],
  ["guide", "drop", "--json"],
  ["library", "fetch", "<key>", "--json"],
  ["library", "places", "hyperframes", "open", "<key>", "--json"]
];
const isWord = (w) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(w);
const SLOTS = { "<id>": isWord, "<key>": isWord, "<n>": (w) => /^[1-9]\d*$/.test(w), "<role>": (w) => ["recording", "original", "copy", "final"].includes(w) };
const mayRun = (run) => RUNNABLE.some((form) => form.length === run.length && form.every((w, i) => (Object.hasOwn(SLOTS, w) ? SLOTS[w](run[i]) : w === run[i])));
/** The other places `library places <id>` lists. */
const PLACES = OTHER_PLACES.map(({ id }) => id);
/** library fetch's line when the record could not be brought down (Task 13's WORDS.fetchFailed). */
const FETCH_FAILED = "Couldn't bring this from Dropbox yet";

/** The scenario's word, or layout A's. */
function scenarioOf() {
  try {
    const word = readFileSync(SCENARIO_FILE, "utf8").trim();
    return SCENARIOS.includes(word) ? word : "layout-a";
  } catch {
    return "layout-a";
  }
}

/** The line that answers `argv` in `scenario`, and the exit code. */
function answer(argv, scenario) {
  const reply = (ok, code, words = []) => ({ line: { ok, code, words, ask: null }, code });
  if (argv.length === 1 && argv[0] === "library") return { line: libraryLine(scenario), code: 0 };
  if (argv.length === 3 && argv[0] === "library" && argv[1] === "places" && PLACES.includes(argv[2])) {
    const items = scenario === "layout-a" ? LAYOUT_A_PLACES[argv[2]] ?? [] : [];
    return { line: { library: 1, place: argv[2], items }, code: 0 };
  }
  if (!mayRun(argv)) return reply(false, 2, ["The stand-in does not run this command."]);
  if (scenario === "arriving" && argv[0] === "library" && argv[1] === "fetch") return reply(false, 1, [FETCH_FAILED]);
  return reply(true, 0);
}

const argv = process.argv.slice(2);
// The watched folder is made too, so that `watch` never names a folder that is not there.
mkdirSync(FOLDER, { recursive: true });
mkdirSync(RAN_FOLDER, { recursive: true });
appendFileSync(RAN_FILE, `${JSON.stringify(argv)}\n`);
const { line, code } = answer(argv, scenarioOf());
process.stdout.write(`${JSON.stringify(line)}\n`);
process.exitCode = code;

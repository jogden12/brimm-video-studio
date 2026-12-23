// What the library window shows of a reply (library window design 5.4): the `words` of each form it may run (library.js RUNNABLE) under
// --json, and the names a row can carry, are on the approval list (tests/fixtures/library-words.json) word for word, with their markers, in
// `engine` or in `replies` (the L1a final fix wave, 4). Every form is run here in the made-up world, in the states a row can be in, and every
// line it says is looked for on the list part by part. No test here runs HyperFrames, the app, HeyGen or `claude`: the pinned command line is
// tests/stand-ins/hyperframes.mjs.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KEPT } from "../app.js";
import { UPDATING, UPDATING_UNTOLD, updatingFile } from "../busy.js";
import { editMain } from "../edit.js";
import { lockOf } from "../detached.js";
import { localStamp, shownName } from "../episode.js";
import { heldName } from "../gate.js";
import { labelFor, numbered, unlabelled } from "../kinds.js";
import { RUNNABLE, nameOf } from "../library.js";
import { projectName } from "../project.js";
import { downloadsFolder, dropFolderOf, episodeFilesFolder, episodeWork, writeSettings } from "../settings.js";
import { workCopyKey, workCopyLockOf, workCopyPaths } from "../workcopy.js";
import { FOLDER, episodeAs, setup } from "./episodes.js";
import { idOf, manyVideos } from "./library-world.js";
import { episode } from "./phase4.js";

const STAND_IN = fileURLToPath(new URL("./stand-ins/hyperframes.mjs", import.meta.url));
const GUIDANCE = fileURLToPath(new URL("./fixtures/hyperframes-0.8.208/init/CLAUDE.md", import.meta.url));
const LIST = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));
/** Every line of the list a reply or a name may be: `engine` and `replies`. */
const LINES = [...LIST.engine, ...(Array.isArray(LIST.replies) ? LIST.replies : [])];
/** The <what> phrases on the list: reveal's names for a file, each naming the video by <name>. */
const WHATS = LIST.engine.filter((w) => w.startsWith("the ") && w.includes("<name>"));
const capital = (w) => w[0].toUpperCase() + w.slice(1);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A line of the list as a pattern: its words as they are; <name> and <Name> as the name itself (put back as <name>, or <Name> at the start
    of a line, before it is matched), so that a line made only of a name and words around it is the row's own; <id> as an id, whole or short;
    <what> and <What> as one of the list's own <what> phrases; and any other marker as any words. */
function patternOf(line) {
  const parts = line.split(/(<[A-Za-z]+>)/);
  const source = parts.map((part) => {
    if (part === "<name>") return escape(part);
    // A name that starts with a capital is its own capital form.
    if (part === "<Name>") return "(?:<Name>|<name>)";
    if (part === "<id>") return "(?:e-\\d{8}-[0-9a-f]{6}|[0-9a-f]{6})";
    if (part === "<what>") return `(?:${WHATS.map(escape).join("|")})`;
    if (part === "<What>") return `(?:${WHATS.map((w) => escape(capital(w))).join("|")})`;
    if (/^<[A-Za-z]+>$/.test(part)) return ".+";
    return escape(part);
  }).join("");
  return new RegExp(`^${source}$`, "s");
}
/** A line that is only markers ("<Mac>", a place on its own) is a part of a line, never a reply or a name: it would match anything. */
const PATTERNS = LINES.filter((line) => line.replace(/<[A-Za-z]+>/g, "").trim() !== "").map((line) => [line, patternOf(line)]);

/** Whether `said` is a line of the list once each of `names` in it is put back as <name>. */
function onList(said, names = []) {
  const marked = names.filter(Boolean).sort((a, b) => b.length - a.length)
    .reduce((text, name) => (capital(name) === name ? text : text.replace(new RegExp(`^${escape(capital(name))}`), "<Name>")).split(name).join("<name>"), said);
  return PATTERNS.some(([, pattern]) => pattern.test(marked));
}

/** Run a form of edit.js under --json with `deps`: its one reply line, read. */
async function reply(deps, words) {
  const said = [];
  const code = await editMain(words, { ...deps, say: (line) => said.push(line) });
  assert.equal(said.length, 1, `${words.join(" ")} said one line: ${said.join("\n")}`);
  const got = JSON.parse(said[0]);
  assert.equal(got.code, code);
  return got;
}

/** The deps of the made-up world with this Mac on the light import, its drop folder Drop, and HyperFrames' stand-in. */
const depsOf = (t, over = {}) => ({
  ...t.ctx.deps,
  settings: { ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2, app: "hyperframes", ...over },
  app: { cli: STAND_IN, node: process.execPath, guidance: GUIDANCE },
  // Free up space asks whether HyperFrames is open: never this Mac's own pgrep.
  running: () => false
});

/** A video kept on this Mac in the made-up world of `t` (Kept here), its recording in its own folder, for Free up space; `over` is laid over its
    record. */
function keptHere(t, over = {}) {
  const found = episodeAs(t, { id: "e-20261214-c10014", name: "2026-12-14 Kept here (Mac Studio)", record: {
    kind: "raw", version: 6, local: { on: "Mac Studio" }, name: { text: "Kept here", placeholder: false }, imported: { on: "Mac Studio", at: "2026-10-20T10:00:00-05:00" },
    answer: { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: "2026-10-20T15:00:00-05:00", private: "no" },
    reading: { kind: "raw", model: "m", at: "2026-10-20T08:05:00-05:00", on: "Mac Studio", account: "a", outcome: "read" },
    video: { file: "Kept here.mov", bytes: 300, seconds: 60, recorded: "2026-10-14", recordedFrom: "video" }, files: { "Kept here.mov": 300 }, ...over } });
  const files = episodeFilesFolder(t.home, found.name);
  mkdirSync(files, { recursive: true });
  writeFileSync(join(files, "Kept here.mov"), "v".repeat(300));
  return { ...found, recording: join(files, "Kept here.mov") };
}

/** The run actions a row of the library offers: its button, its own actions, its files' and its projects'. */
const runsOf = (row) => [row.button, ...row.actions, ...row.files.flatMap((f) => f.actions ?? []), ...row.projects.map((p) => p.action)]
  .filter((a) => a && a.do === "run").map((a) => a.run);

/** Each word of a reply that is not on the list, by the form that said it. */
function offList(form, got, names) {
  return got.words.filter((line) => !onList(line, names)).map((line) => `${form.join(" ")}: "${line}"`);
}

describe("the library's replies, on the approval list", () => {
  it("holds a replies section", () => {
    assert.ok(Array.isArray(LIST.replies), "library-words.json has a replies section");
    assert.ok(!LIST.replies.some((w) => /undefined|NaN/.test(w)));
    assert.equal(new Set(LIST.replies).size, LIST.replies.length, "each line once");
  });

  it("holds every name a row can carry, by its markers", () => {
    const at = "2026-10-20T09:00:00-05:00";
    const label = labelFor({ seconds: 120, machine: "Mac Studio", at }).short;
    const names = [
      // A drop file, with its size and without.
      unlabelled("Talk.mov", 12 * 1024 * 1024), unlabelled("GMT20261013-142933_Recording.mp4", 12 * 1024 * 1024), unlabelled("Talk.mov"), unlabelled("GMT20261013-142933_Recording.mp4"),
      // A label, numbered and not, with a day and without.
      label, numbered(label, [label]), labelFor({ seconds: 120, machine: "Mac Studio", at: "" }).short,
      // Held beside a session with no label; a session, a video not yet answered and an episode with no name, by their short id.
      heldName({ id: "e-20261020-a1b2c3" }), shownName({ id: "e-20261020-a1b2c3", kind: null, answer: { state: "needs your answer" } }),
      nameOf({ kind: "video", record: { id: "e-20261020-a1b2c3", kind: "session", answer: { state: "answered", private: "yes" }, session: { marked: at, cleared: null } } }),
      shownName({ id: "e-20261020-a1b2c3", kind: "raw", answer: { state: "answered", private: "no" } }),
      // A folder the library cannot read the record of, by its day and its Mac.
      nameOf({ kind: "unread", folder: "2026-10-20 Talk (Mac Studio)", knownMacs: new Set(["mac-studio.json"]) }), nameOf({ kind: "unread", folder: "2026-10-20 Talk" }), nameOf({ kind: "unread", folder: "Talk" })
    ];
    assert.deepEqual(names.slice(0, 4), ["a video of 12 MB", "a Zoom download of 12 MB", "a video", "a Zoom download"]);
    for (const name of names) assert.ok(onList(name), `"${name}" is on the approval list`);
  });

  it("says only lines of the list, part by part, from every form a row offers and from each other runnable form", async () => {
    const off = [];
    const forms = new Set();
    // The many-video world, on this Mac, with an export of one video found in Downloads and an arriving folder after.
    const t = setup();
    manyVideos(t, 12);
    keptHere(t);
    const project = projectName({ name: "Talk 4", part: "main", id: idOf(3) });
    mkdirSync(join(episodeWork(t.home, "2026-10-04 Talk 4 (Mac Studio)"), project, "renders"), { recursive: true });
    mkdirSync(downloadsFolder(t.home), { recursive: true });
    writeFileSync(join(downloadsFolder(t.home), `${project} 2026-10-20 14.00.mp4`), "an export");
    const deps = depsOf(t);
    const rowsOf = async (d = deps) => JSON.parse((await (async () => {
      const said = [];
      await editMain(["library"], { ...d, say: (line) => said.push(line) });
      return said;
    })())[0]).videos;
    const rows = await rowsOf();
    // The made-up session keeps its video's label, so the row is named by that and a reply by its session name; a real one's label is its session name.
    const namesOf = (row) => [row.name, ...(row.id ? [`Talk ${Number.parseInt(row.id.slice(-2), 16) + 1}`] : []), ...(row.session ? [`Session, ${row.id.slice(2, 6)}-${row.id.slice(6, 8)}-${row.id.slice(8, 10)}`] : [])];
    const run = async (words, names, d = deps) => {
      const got = await reply(d, [...words, "--json"]);
      forms.add(words[0] === "app" && words[2] === "reel" ? "app reel" : words.slice(0, words[0] === "library" || words[0] === "guide" ? 2 : 1).join(" "));
      off.push(...offList(words, got, names));
      return got;
    };
    // Every run action a row offers (the window's buttons and its rows' actions), as the window runs them.
    for (const row of rows) for (const form of runsOf(row)) {
      assert.equal(form[form.length - 1], "--json");
      await run(form.slice(0, -1), namesOf(row));
      // Brought back at once, and each said again, so that the forms after it are tried on the row as it was.
      if (form[0] === "archive") {
        await run(["archive", row.id], namesOf(row));
        await run(["unarchive", row.id], namesOf(row));
        await run(["unarchive", row.id], namesOf(row));
      }
    }
    // Free up space, of the one video kept on this Mac: with HyperFrames closed, open, and when that can't be told.
    const freeing = rows.filter((row) => runsOf(row).some((form) => form[0] === "free"));
    assert.deepEqual(freeing.map((row) => row.name), ["Kept here"]);
    for (const running of [() => false, () => true, () => null]) await run(["free", freeing[0].id], namesOf(freeing[0]), { ...deps, running });
    // Show in Finder for every role and Play for every row, gated or not: the gate's refusals and the library's.
    for (const row of rows.filter((r) => r.id)) {
      for (const role of ["recording", "original", "copy", "final"]) await run(["reveal", row.id, role], namesOf(row));
      await run(["which", row.id, "--copy-only"], namesOf(row));
      await run(["app", row.id], namesOf(row));
      await run(["app", row.id, "reel", "1"], namesOf(row));
    }
    // Play when its copy can't be made; and an id no folder has.
    await run(["which", idOf(1), "--copy-only"], namesOf(rows.find((r) => r.id === idOf(1))), { ...deps, isWhole: () => false });
    await run(["which", "e-20261020-ffffff", "--copy-only"], []);
    await run(["reveal", "e-20261020-ffffff", "recording"], []);
    // BRIMM Ops opened, and not.
    await run(["guide", "ops"], []);
    await run(["guide", "ops"], [], { ...deps, run: async () => ({ code: 1, out: "", err: "" }) });
    // The drop folder: not there; there and empty; with a video; with an item; unreadable.
    const drop = dropFolderOf(deps.settings, t.home);
    await run(["guide", "drop"], []);
    mkdirSync(drop, { recursive: true });
    await run(["guide", "drop"], []);
    await run(["guide", "drop"], [], { ...deps, openApp: () => { throw new Error("no"); } });
    writeFileSync(join(drop, "notes.txt"), "notes");
    await run(["guide", "drop"], []);
    writeFileSync(join(drop, "Talk.mov"), "a video");
    await run(["guide", "drop"], []);
    chmodSync(drop, 0o000);
    try {
      await run(["guide", "drop"], []);
    } finally {
      chmodSync(drop, 0o755);
    }
    // Bring from Dropbox: a key no folder has, and one a folder still arriving has.
    await run(["library", "fetch", "a-000000000000"], []);
    const coming = episodeAs(t, { id: "e-20261020-c0c0c0", name: "2026-10-20 Coming (Mac Studio)", record: {} });
    const notWhole = (path) => !path.includes("2026-10-20 Coming (Mac Studio)/record");
    const arriving = { ...deps, isWhole: notWhole, readAll: async () => {} };
    const key = (await rowsOf(arriving)).find((r) => r.problem === "arriving")?.key;
    assert.ok(key, "the folder still arriving has a row");
    await run(["library", "fetch", key], [], arriving);
    // While it arrives, Show in Finder and Play of an answered video wait.
    await run(["reveal", idOf(4), "final"], namesOf(rows.find((r) => r.id === idOf(4))), arriving);
    await run(["which", idOf(1), "--copy-only"], namesOf(rows.find((r) => r.id === idOf(1))), arriving);
    assert.ok(coming.folder);
    // HyperFrames' place (plan Task 22): no row offers it, only the place's own list. A key no longer listed, a project opened, the same on a
    // Mac not set up for HyperFrames and with no command line, and any of them in a chat.
    assert.ok(!rows.some((row) => runsOf(row).some((form) => form[0] === "library" && form[1] === "places")), "no row offers library places");
    await run(["library", "places", "hyperframes", "open", "h-000000000000"], []);
    mkdirSync(join(t.home, ".hyperframes-studio", "Holiday hours"), { recursive: true });
    const listed = [];
    await editMain(["library", "places", "hyperframes"], { ...deps, say: (line) => listed.push(line) });
    const placeKey = JSON.parse(listed[0]).items[0].key;
    const placeNames = ["Holiday hours"];
    await run(["library", "places", "hyperframes", "open", placeKey], placeNames, { ...deps, settings: { ...deps.settings, app: "hyperframes" }, app: { ...deps.app, cli: STAND_IN } });
    await run(["library", "places", "hyperframes", "open", placeKey], placeNames, { ...deps, settings: { ...deps.settings, app: undefined } });
    await run(["library", "places", "hyperframes", "open", placeKey], placeNames, { ...deps, settings: { ...deps.settings, app: "hyperframes" }, app: { ...deps.app, cli: "/no/such/cli.mjs" } });
    await run(["library", "places", "hyperframes", "open", placeKey], placeNames, { ...deps, env: { CLAUDECODE: "1" } });
    // While BRIMM Video Studio is being updated (its marker live, by the made-up Mac's clock), and when whether it is cannot be told.
    const marker = updatingFile(t.home);
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, "{}");
    utimesSync(marker, new Date(deps.now()), new Date(deps.now()));
    assert.deepEqual((await run(["library", "places", "hyperframes", "open", placeKey], placeNames)).words, [UPDATING]);
    chmodSync(dirname(marker), 0o000);
    try {
      assert.deepEqual((await run(["library", "places", "hyperframes", "open", placeKey], placeNames)).words, [UPDATING_UNTOLD]);
    } finally {
      chmodSync(dirname(marker), 0o755);
    }
    rmSync(marker);
    t.done();

    // The made-up episode HyperFrames can open (phase4.js): opened, not installed, failing, exported into a folder this Mac picked, not set up,
    // with no command line; and its Reels: one not there, and one asked its name.
    for (const [open, over, cli] of [["opened", {}, STAND_IN], ["not-installed", {}, STAND_IN], ["open-failed", {}, STAND_IN], ["opened", { exportsPath: "/Users/someone/Exports" }, STAND_IN], ["opened", { app: undefined }, STAND_IN], ["opened", {}, "/no/such/cli.mjs"]]) {
      const { t: w, found } = episode({ version: 3, kind: "raw", answer: { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: "Mac Studio", at: "2026-10-20T15:00:00-05:00", private: "no" } });
      writeSettings(w.home, { app: "hyperframes" });
      writeFileSync(join(w.home, "hyperframes-stand-in.json"), JSON.stringify({ open }));
      const raw = statSync(join(found.folder, "Pricing talk.mp4"));
      const paths = workCopyPaths(w.home, FOLDER, workCopyKey({ bytes: raw.size, mtimeMs: raw.mtimeMs }));
      mkdirSync(dirname(paths.video), { recursive: true });
      writeFileSync(paths.video, "the working copy");
      writeFileSync(paths.facts, JSON.stringify({ seconds: 23.423, fps: 30, width: 1280, height: 720, bytes: 16 }));
      const d = { ...depsOf(w, over), app: { cli, node: process.execPath, guidance: GUIDANCE } };
      const id = JSON.parse(readFileSync(join(found.folder, "record", "0001.json"), "utf8")).id;
      const names = ["Pricing: what to charge?"];
      for (const words of [["app", id], ["app", id], ["app", id, "reel", "9"], ["app", id, "reel", "2"]]) {
        const got = await run(words, names, d);
        if (got.ask && Array.isArray(got.ask.questions)) {
          for (const q of got.ask.questions) for (const line of [q.question, q.header, ...q.options.map((o) => o.label)]) if (!onList(line, names)) off.push(`${words.join(" ")} asks: "${line}"`);
        }
      }
      w.done();
    }
    assert.deepEqual(off, [], `every reply's words are on the approval list:\n${off.join("\n")}`);
    // Each form RUNNABLE names was run.
    const runnable = RUNNABLE.map((form) => (form[0] === "app" && form[2] === "reel" ? "app reel" : form.slice(0, form[0] === "library" || form[0] === "guide" ? 2 : 1).join(" ")));
    for (const form of runnable) assert.ok(forms.has(form), `${form} was run`);
  });

  it("says only lines of the list of a recording she deleted from Dropbox, gone and back (plan L4c)", async () => {
    const t = setup();
    const found = keptHere(t, { originalDeleted: { at: "2026-10-20T12:00:00-05:00" } });
    rmSync(found.recording);
    const deps = depsOf(t);
    const said = new Set();
    for (const back of [false, true]) {
      if (back) {
        mkdirSync(join(found.folder, "Original files"), { recursive: true });
        writeFileSync(join(found.folder, "Original files", "Kept here.mov"), "v".repeat(300));
      }
      for (const form of [["reveal", "e-20261214-c10014", "recording"], ["reveal", "e-20261214-c10014", "original"], ["which", "e-20261214-c10014", "--copy-only"], ["app", "e-20261214-c10014"]]) {
        const got = await reply(deps, [...form, "--json"]);
        assert.deepEqual(offList(form, got, ["Kept here"]), []);
        for (const line of got.words) said.add(line);
      }
    }
    assert.equal(said.size, 2, [...said].join("\n"));
    t.done();
  });

  it("says only lines of the list from Free up space, whichever way it ends (plan L4b, Task 1)", async () => {
    const heard = new Set();
    const TOOK = Date.parse("2026-10-20T14:00:00-05:00");
    /** Free asked of a kept video with a project, its video, a draft from before the hand-off's export and a working copy; `make` changes the
        world first, and `over` the deps; `unused` is the key of a project kept for an earlier kind. Its exit code, and its first line. */
    const ends = async (make = () => {}, { over = {}, handed = true, twice = false, main = true, unused = null } = {}) => {
      const t = setup();
      const name = "Kept here main c10014";
      const reel = "Kept here reel 2 c10014";
      const work = episodeWork(t.home, "2026-12-14 Kept here (Mac Studio)");
      const recorded = new Date("2026-10-14T09:00:00-05:00");
      const project = (key, called) => ({ key, name: called, madeAt: "2026-10-20T10:00:00-05:00", on: "Mac Studio", from: { file: "Kept here.mov", bytes: 300, modified: localStamp(recorded) }, workingCopy: { bytes: 16, seconds: 60, fps: 30 }, opened: [], handover: false, fromSuggestion: null, state: key === unused ? KEPT : "opened" });
      const part = (called) => ({ v: 0, file: "final/Kept here.mp4", bytes: 9, seconds: 60, source: { bytes: 9, mtimeMs: TOOK }, project: called });
      const found = keptHere(t, { app: { toolchain: "0.8.208", projects: [...(main ? [project("main", name)] : []), project("reel 2", reel)] }, ...(handed ? { finished: { revision: 1, at: "2026-10-20T14:05:00-05:00", on: "Mac Studio", handoff: "final/Kept here.brimm-ops.json", parts: { main: part(name), "reel 2": part(reel) } } } : {}) });
      utimesSync(found.recording, recorded, recorded);
      for (const called of main ? [name, reel] : [reel]) {
        mkdirSync(join(work, called, "renders"), { recursive: true });
        mkdirSync(join(work, called, "media"), { recursive: true });
        writeFileSync(join(work, called, "media", "recording.mp4"), "the video");
        writeFileSync(join(work, called, "renders", "draft.mp4"), "a draft");
        utimesSync(join(work, called, "renders", "draft.mp4"), new Date(TOOK - 1000), new Date(TOOK - 1000));
      }
      const undo = make({ t, found, work, project: join(work, name), reel: join(work, reel) });
      const deps = { ...depsOf(t), ...over };
      let got = await reply(deps, ["free", found.record.id, "--json"]);
      if (twice) got = await reply(deps, ["free", found.record.id, "--json"]);
      if (typeof undo === "function") undo();
      t.done();
      assert.deepEqual(offList(["free"], got, ["Kept here"]), [], "on the list");
      for (const line of got.words) heard.add(line.replaceAll("Kept here", "<name>").replace(/\d+ bytes/, "<size>"));
      return [got.code, got.words[0].slice(0, 24)];
    };
    const away = (path) => rmSync(path, { recursive: true });
    const lockAt = (path) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify({ pid: process.pid, command: "read" }));
    };
    const shut = (path) => {
      chmodSync(path, 0o555);
      return () => chmodSync(path, 0o755);
    };
    const alive = { alive: () => true };
    const newer = (which) => (world) => writeFileSync(join(world[which], "renders", "new.mp4"), "since the hand-off");
    assert.deepEqual(await ends(), [0, "Took away the video made"]);
    assert.deepEqual(await ends(({ project, reel }) => [project, reel].forEach((at) => away(join(at, "renders")))), [0, "Took away the video made"]);
    assert.deepEqual(await ends(() => {}, { main: false }), [0, "Took away what HyperFram"]);
    assert.deepEqual(await ends(() => {}, { twice: true }), [0, "There is nothing to take"]);
    // A video HyperFrames rendered, of the main video and of a Reel: before the hand-off, since it, and in a project no longer in use.
    for (const main of [true, false]) assert.deepEqual(await ends(() => {}, { handed: false, main }), [1, "HyperFrames made a video"]);
    for (const [which, key] of [["project", "main"], ["reel", "reel 2"]]) {
      assert.deepEqual(await ends(newer(which)), [1, "HyperFrames made a video"], key);
      assert.deepEqual(await ends(newer(which), { unused: key }), [1, "HyperFrames made a video"], key);
    }
    assert.deepEqual(await ends(() => {}, { over: { running: () => true } }), [1, "Quit HyperFrames first, "]);
    assert.deepEqual(await ends(() => {}, { over: { running: () => null } }), [1, "Studio can't tell whethe"]);
    assert.deepEqual(await ends(({ t, found }) => lockAt(workCopyLockOf(t.home, found.name)), { over: alive }), [1, "The video for HyperFrame"]);
    assert.deepEqual(await ends(({ t, found }) => lockAt(lockOf(t.home, found.name)), { over: alive }), [1, "Studio is still at work "]);
    assert.deepEqual(await ends(({ found }) => away(found.recording)), [1, "The recording of Kept he"]);
    assert.deepEqual(await ends(({ found }) => writeFileSync(found.recording, "another recording")), [1, "The recording of Kept he"]);
    assert.deepEqual(await ends(({ project }) => { away(join(project, "renders")); writeFileSync(join(project, "renders"), "a file"); }), [1, "The folder for Kept here"]);
    assert.deepEqual(await ends(({ project }) => shut(join(project, "media"))), [1, "Part of it could not be "]);
    assert.deepEqual(await ends(({ project }) => shut(project)), [1, "Took away 9 bytes, but p"]);
    // Every line free.js can say to the window was said, but the one of another Mac's video, which offers no Free up space.
    assert.equal(heard.size, 23, [...heard].join("\n"));
  });
});

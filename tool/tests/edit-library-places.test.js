// `library places <hyperframes|transcripts|tests>` and `library places hyperframes open <key>` (library window design 5.7, 5.2 Form; plan L1
// Task 22): the other places, read-only. Each test has a made-up root and home of its own (episodes.js setup); the transcript tool's folders
// are made beside the made-up BRIMM Video, as they are in Dropbox. No test runs HyperFrames, ffprobe or `claude`: each is a stand-in here.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, mkdirSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { editMain } from "../edit.js";
import { fixedZone } from "../exports.js";
import { UPDATING, updatingFile } from "../busy.js";
import { WORDS, dropKey, mayRun } from "../library.js";
import { episodesFolder, workFolder } from "../settings.js";
import { setup } from "./episodes.js";
import { manyVideos, snapshotOf } from "./library-world.js";

/** The line HyperFrames' opening ends with whenever the app opened (app.js BUTTONS). */
const BUTTONS = "In HyperFrames, share only with people you invite, and export on This Mac: the Export dialog may start on Cloud. The BRIMM doesn't use AI avatars or an AI Sallie, her face or her voice, for now.";
/** A chat's id, as Claude Code gives one: the handover would hand it over, were it ever asked. */
const CHAT = "0d6b1f0e-3c4a-4b5e-9f00-1a2b3c4d5e6f";

/** The settings of the made-up Mac: the light import, HyperFrames set up, and the app's handover of a chat on, so that a test sees it is
    never made here. */
const settingsOf = (t) => ({ ...t.ctx.settings, import: "light", drop: "Drop", handoffVersion: 2, app: "hyperframes", appHandover: true });

/** The stand-ins of a world: `runs` every program `run` was asked to run (ffprobe, which answers `seconds`), `spawns` every one the app's
    opening spawned (HyperFrames' command line, which answers that it opened). */
function standIns(t, { seconds = "12.500000\n" } = {}) {
  const runs = [];
  const spawns = [];
  const run = async (cmd, args) => {
    runs.push([cmd, ...args]);
    return cmd === "FFPROBE" ? { code: 0, stderr: "", stdout: seconds } : { code: 0, stderr: "" };
  };
  const spawn = (cmd, args, options) => {
    spawns.push({ cmd, args, env: options.env });
    return { status: 0, stdout: JSON.stringify({ opened: true, handedOver: false }), stderr: "" };
  };
  // The pinned command line is looked for only by its file: a made-up one is there.
  const cli = join(t.dir, "hyperframes-cli.mjs");
  writeFileSync(cli, "// a stand-in nothing runs");
  return { runs, spawns, deps: { run, app: { cli, node: process.execPath, spawn, chat: () => ({ sessionId: CHAT, held: false }) } } };
}

/** `words` through editMain on the made-up Mac of `t`: its code, what it said, and its one line read as JSON (null unless it said one line of
    JSON). Its days are New York's in winter, whatever the zone the tests run in. `over` lays other deps on it. */
async function on(t, words, over = {}) {
  const said = [];
  const code = await editMain(words, { ...t.ctx.deps, settings: settingsOf(t), zone: fixedZone(-300), ...over, say: (line) => said.push(line) });
  let line = null;
  try {
    line = said.length === 1 ? JSON.parse(said[0]) : null;
  } catch {
    line = null;
  }
  return { code, said, line };
}

/** A folder made with `files` in it, it and each of them changed last at `when` (ms) when given. */
function folderWith(at, files = [], { when } = {}) {
  mkdirSync(at, { recursive: true });
  for (const name of files) {
    writeFileSync(join(at, name), "a file");
    if (when !== undefined) utimesSync(join(at, name), new Date(when), new Date(when));
  }
  if (when !== undefined) utimesSync(at, new Date(when), new Date(when));
  return at;
}

/** The transcript tool's folders beside BRIMM Video, with a dated folder in each and one more in Transfer; files named for a client among
    them, and a folder of Transfer that is not a day's, named for one too. */
function transcriptTool(t) {
  const db = dirname(t.root);
  const transfer = join(db, "BRIMM VIDEO Transfer");
  folderWith(join(transfer, "2026-10-13"), ["ZZCLIENTZZ talk.mp4", "ZZCLIENTZZ talk.srt", "ZZCLIENTZZ talk.transcript.txt", ".DS_Store"]);
  folderWith(join(transfer, "2026-10-13-2"), ["Another.mp4"]);
  folderWith(join(transfer, "ZZCLIENTZZ notes"), ["ZZCLIENTZZ.txt"]);
  writeFileSync(join(transfer, "ZZCLIENTZZ waiting.mp4"), "a video waiting");
  folderWith(join(transfer, "Zoom Video Transfer", "2026-10-14"), ["GMT20261014-140000_Recording ZZCLIENTZZ.mp4", "GMT20261014-140000_Recording.m4a"]);
  folderWith(join(db, "BRIMM VIDEO MacBook", "2026-10-15"), ["ZZCLIENTZZ away.mov", "ZZCLIENTZZ away.srt"]);
  return { db, transfer };
}

/** The Mac Studio's saved test recordings, one named for a client, and a note that is no video. */
function testRecordings(t) {
  const folder = join(workFolder(t.home), "Saved test recordings");
  folderWith(folder, ["ZZCLIENTZZ session.mov"], { when: Date.parse("2026-10-18T10:00:00-05:00") });
  folderWith(folder, ["Plain test.mp4"], { when: Date.parse("2026-10-19T10:00:00-05:00") });
  writeFileSync(join(folder, "ZZCLIENTZZ notes.txt"), "notes");
  return folder;
}

/** HyperFrames' projects folder at its default, ~/.hyperframes-studio: two projects she made in the app, and Studio's own project, a link
    into BRIMM Video Work, as app.js leaves one there. */
function appProjects(t) {
  const folder = join(t.home, ".hyperframes-studio");
  folderWith(join(folder, "Holiday hours"), ["index.html"], { when: Date.parse("2026-10-16T09:00:00-05:00") });
  folderWith(join(folder, "Spring offer"), ["index.html"], { when: Date.parse("2026-10-17T09:00:00-05:00") });
  const own = folderWith(join(workFolder(t.home), "2026-10-14 Pricing talk (Mac Studio)", "Pricing- what to charge- main"), ["index.html"]);
  symlinkSync(own, join(folder, "Pricing- what to charge- main"));
  writeFileSync(join(folder, ".DS_Store"), "Finder's");
  return folder;
}

const PLACE_FORMS = [["library", "places", "hyperframes"], ["library", "places", "transcripts"], ["library", "places", "tests"]];

describe("library places", () => {
  it("refuses under CLAUDECODE", async () => {
    const t = setup(); manyVideos(t, 3);
    transcriptTool(t); testRecordings(t); appProjects(t);
    const s = standIns(t);
    const chat = { ...s.deps, env: { CLAUDECODE: "1" } };
    const key = (await on(t, ["library", "places", "hyperframes"], s.deps)).line.items[0].key;
    for (const words of [...PLACE_FORMS, ["library", "places", "hyperframes", "open", key], ["library", "places", "nothing"], ["library", "places"]]) {
      const r = await on(t, words, chat);
      assert.deepEqual([r.code, r.said], [1, [WORDS.placesInChat]], words.join(" "));
    }
    // Under --json, the same one line, as a reply.
    const json = await on(t, ["library", "places", "hyperframes", "open", key, "--json"], chat);
    assert.deepEqual([json.code, json.line.ok, json.line.words], [1, false, [WORDS.placesInChat]]);
    assert.deepEqual([s.runs, s.spawns], [[], []]);
    // Plain `library` does not refuse a chat's run: it is the window's read, and names no place's items.
    const library = await on(t, ["library"], chat);
    assert.deepEqual([library.code, library.said.length, library.line.library], [0, 1, 1]);
    assert.ok(Array.isArray(library.line.videos));
    t.done();
  });

  it("never says ZZCLIENTZZ", async () => {
    const t = setup(); manyVideos(t, 3);
    transcriptTool(t); testRecordings(t);
    // HyperFrames' projects folder with a link named for a client, to a folder named for one, and a dotfolder named for one: none is listed.
    const projects = appProjects(t);
    symlinkSync(folderWith(join(t.dir, "ZZCLIENTZZ session folder"), ["ZZCLIENTZZ.mp4"]), join(projects, "ZZCLIENTZZ session"));
    folderWith(join(projects, ".ZZCLIENTZZ"), ["index.html"]);
    const s = standIns(t);
    const said = [];
    for (const words of [["library"], ...PLACE_FORMS]) {
      const r = await on(t, words, s.deps);
      assert.equal(r.code, 0, words.join(" "));
      said.push(...r.said);
    }
    assert.equal(said.join("\n").includes("ZZCLIENTZZ"), false, said.join("\n"));
    // The transcript tool's dated folders, newest first (a day's second folder, "-2", before its first), each by its day and its kind, with the number of files in it (Finder's own left out).
    const transcripts = JSON.parse(said[2]);
    assert.deepEqual([transcripts.library, transcripts.place], [1, "transcripts"]);
    assert.deepEqual(transcripts.items.map(({ words, count }) => [words, count]), [
      [WORDS.videoDay("15 Oct"), 2], [WORDS.zoomCall("14 Oct"), 2], [WORDS.videoDay("13 Oct"), 1], [WORDS.videoDay("13 Oct"), 3]
    ]);
    assert.deepEqual(WORDS.zoomCall("14 Oct"), "Zoom call, 14 Oct");
    assert.deepEqual(WORDS.videoDay("13 Oct"), "Video, 13 Oct");
    // No transcript item has an action, a picture or a time of its own: a file count alone.
    for (const item of transcripts.items) assert.deepEqual(Object.keys(item), ["key", "words", "count"]);
    // The test recordings, newest first, each by its day, with its size and its length as ffprobe reads it; the note is no video.
    const tests = JSON.parse(said[3]);
    assert.deepEqual(tests.items.map(({ words, bytes, seconds }) => [words, bytes, seconds]), [
      [WORDS.testRecording("19 Oct"), 6, 12.5], [WORDS.testRecording("18 Oct"), 6, 12.5]
    ]);
    assert.equal(WORDS.testRecording("19 Oct"), "Test recording, 19 Oct");
    for (const item of tests.items) assert.deepEqual(Object.keys(item), ["key", "words", "bytes", "seconds"]);
    // A length ffprobe can't read is left out, never NaN or 0.
    const unread = await on(t, ["library", "places", "tests"], standIns(t, { seconds: "N/A\n" }).deps);
    for (const item of unread.line.items) assert.deepEqual(Object.keys(item), ["key", "words", "bytes"]);
    // Keys name nothing, and stay the same from one look to the next.
    for (const item of [...transcripts.items, ...tests.items]) assert.match(item.key, /^[a-z]-[0-9a-f]{12}$/);
    assert.deepEqual((await on(t, ["library", "places", "tests"], s.deps)).line.items.map((i) => i.key), tests.items.map((i) => i.key));
    // HyperFrames' place: her two projects alone, by their own names.
    assert.deepEqual(JSON.parse(said[1]).items.map((i) => i.words), ["Spring offer", "Holiday hours"]);
    // The top line gains each place that is here, with its count.
    const top = JSON.parse(said[0]);
    assert.deepEqual(top.places, [
      { id: "hyperframes", words: "HyperFrames", count: 2 }, { id: "transcripts", words: "Transcript tool", count: 4 }, { id: "tests", words: "Test recordings", count: 2 }
    ]);
    // The top line runs no program for them: ffprobe was asked only by `library places tests`.
    assert.ok(s.runs.every((r) => r[0] === "FFPROBE") && s.runs.length === 4, JSON.stringify(s.runs));
    t.done();
  });

  it("lists Studio's own projects under their videos, not here", async () => {
    const t = setup(); manyVideos(t, 3);
    const folder = appProjects(t);
    const s = standIns(t);
    const r = await on(t, ["library", "places", "hyperframes"], s.deps);
    assert.deepEqual([r.code, r.line.library, r.line.place], [0, 1, "hyperframes"]);
    // Her own projects, by their own names, the one changed last first, with the day of that change; Studio's link and Finder's file left out.
    assert.deepEqual(r.line.items.map(({ words, when }) => [words, when]), [["Spring offer", "2026-10-17"], ["Holiday hours", "2026-10-16"]]);
    for (const item of r.line.items) {
      assert.deepEqual(item.action, ["library", "places", "hyperframes", "open", item.key, "--json"]);
      assert.equal(mayRun(item.action), true);
    }
    // A link elsewhere is left out too: the window never offers to open what a link points at.
    folderWith(join(t.dir, "Elsewhere", "Linked"), ["index.html"]);
    symlinkSync(join(t.dir, "Elsewhere", "Linked"), join(folder, "Linked"));
    assert.deepEqual((await on(t, ["library", "places", "hyperframes"], s.deps)).line.items.map((i) => i.words), ["Spring offer", "Holiday hours"]);
    // The top line counts them.
    assert.deepEqual((await on(t, ["library"], s.deps)).line.places, [{ id: "hyperframes", words: "HyperFrames", count: 2 }]);
    // The folder the app's projects-folder.json names, when it names one, in place of the default.
    const named = folderWith(join(t.dir, "Dropbox", "HyperFrames projects", "Autumn talk"), ["index.html"]);
    mkdirSync(join(t.home, "Library", "Application Support", "HyperFrames"), { recursive: true });
    writeFileSync(join(t.home, "Library", "Application Support", "HyperFrames", "projects-folder.json"), JSON.stringify({ current: dirname(named) }));
    assert.deepEqual((await on(t, ["library", "places", "hyperframes"], s.deps)).line.items.map((i) => i.words), ["Autumn talk"]);
    // A place not here lists nothing, and the top line leaves it out.
    rmSync(dirname(named), { recursive: true });
    const gone = await on(t, ["library", "places", "hyperframes"], s.deps);
    assert.deepEqual([gone.code, gone.line], [0, { library: 1, place: "hyperframes", items: [] }]);
    assert.deepEqual((await on(t, ["library"], s.deps)).line.places, []);
    // A place the window does not know is no command.
    const unknown = await on(t, ["library", "places", "elsewhere"], s.deps);
    assert.equal(unknown.code, 2);
    t.done();
  });

  it("opens a listed project and refuses a key no longer listed, and a link", async () => {
    const t = setup(); manyVideos(t, 3);
    const folder = appProjects(t);
    const s = standIns(t);
    const items = (await on(t, ["library", "places", "hyperframes"], s.deps)).line.items;
    const spring = items.find((i) => i.words === "Spring offer");
    const opened = await on(t, spring.action, s.deps);
    assert.deepEqual([opened.code, opened.line.ok, opened.line.words], [0, true, ["It's open in HyperFrames.", BUTTONS]]);
    // Opened as `app` asks the app: the pinned command line's `open <folder> --json`, with no chat handed over, though this Mac's setting wants it.
    assert.equal(s.spawns.length, 1);
    assert.deepEqual([s.spawns[0].cmd, s.spawns[0].args], [process.execPath, [s.deps.app.cli, "open", join(folder, "Spring offer"), "--json"]]);
    assert.equal(Object.hasOwn(s.spawns[0].env, "CLAUDE_CODE_SESSION_ID"), false);
    // A project taken away since the window looked: its key is no longer listed.
    rmSync(join(folder, "Spring offer"), { recursive: true });
    const gone = await on(t, spring.action, s.deps);
    assert.deepEqual([gone.code, gone.line.words], [1, [WORDS.projectGone]]);
    // One put back as a link, under the same name, and a link's own key: neither is listed, so neither opens.
    const holiday = items.find((i) => i.words === "Holiday hours");
    renameSync(join(folder, "Holiday hours"), join(t.dir, "Holiday hours"));
    symlinkSync(join(t.dir, "Holiday hours"), join(folder, "Holiday hours"));
    const linked = await on(t, holiday.action, s.deps);
    assert.deepEqual([linked.code, linked.line.words], [1, [WORDS.projectGone]]);
    const linkKey = `h-${dropKey(lstatSync(join(folder, "Holiday hours")))}`;
    const ownKey = `h-${dropKey(lstatSync(join(folder, "Pricing- what to charge- main")))}`;
    for (const key of [linkKey, ownKey, "h-000000000000"]) {
      const refused = await on(t, ["library", "places", "hyperframes", "open", key, "--json"], s.deps);
      assert.deepEqual([refused.code, refused.line.words], [1, [WORDS.projectGone]], key);
    }
    assert.equal(s.spawns.length, 1, "nothing refused was opened");
    // A Mac not set up for HyperFrames, or without its command line, says so, as `app` does.
    folderWith(join(folder, "Winter"), ["index.html"]);
    const winter = (await on(t, ["library", "places", "hyperframes"], s.deps)).line.items.find((i) => i.words === "Winter");
    const notSetUp = await on(t, winter.action, { ...s.deps, settings: { ...settingsOf(t), app: undefined } });
    assert.deepEqual([notSetUp.code, notSetUp.line.words], [1, ["This Mac isn't set up for HyperFrames yet: ask Jason."]]);
    const noCli = await on(t, winter.action, { ...s.deps, app: { ...s.deps.app, cli: join(t.dir, "no-such-cli.mjs") } });
    assert.deepEqual([noCli.code, noCli.line.words], [1, ["HyperFrames' command line isn't on this Mac yet: ask Jason."]]);
    assert.equal(s.spawns.length, 1);
    t.done();
  });

  it("changes no file", async () => {
    const t = setup(); manyVideos(t, 3);
    transcriptTool(t); testRecordings(t); appProjects(t);
    const s = standIns(t);
    const before = snapshotOf(t.dir);
    for (const words of [["library"], ...PLACE_FORMS]) assert.equal((await on(t, words, s.deps)).code, 0, words.join(" "));
    // A refused open changes nothing either.
    await on(t, ["library", "places", "hyperframes", "open", "h-000000000000", "--json"], s.deps);
    assert.deepEqual(snapshotOf(t.dir), before);
    t.done();
  });

  it("never says publish, cloud, lambda or cloudrun", async () => {
    const t = setup(); manyVideos(t, 3);
    transcriptTool(t); testRecordings(t); appProjects(t);
    const s = standIns(t);
    for (const words of [["library"], ...PLACE_FORMS]) await on(t, words, s.deps);
    for (const item of (await on(t, ["library", "places", "hyperframes"], s.deps)).line.items) await on(t, item.action, s.deps);
    const ran = [...s.runs, ...s.spawns.map(({ cmd, args }) => [cmd, ...args])];
    assert.equal(ran.length, 4, JSON.stringify(ran));
    for (const words of ran) assert.equal(/publish|cloud|lambda/i.test(words.join(" ")), false, words.join(" "));
    t.done();
  });
  it("lists only the folders the transcript tool names by a day", async () => {
    const t = setup(); manyVideos(t, 3);
    const transfer = join(dirname(t.root), "BRIMM VIDEO Transfer");
    // Its lib.js isDayName: the day, or the day with a number from 2 after it.
    for (const name of ["2026-10-13", "2026-10-13-2", "2026-10-13-10", "2026-10-13-1", "2026-10-13-02", "2026-10-13 x", "2026-10-13-", "2026-1-13"]) {
      folderWith(join(transfer, name), ["a.mp4"]);
    }
    const r = await on(t, ["library", "places", "transcripts"], standIns(t).deps);
    assert.equal(r.line.items.length, 3, JSON.stringify(r.line.items));
    t.done();
  });

  it("never lists Studio's own folders as HyperFrames' projects", async () => {
    // Studio's work folder, Episodes, BRIMM Video and a folder in one; and the work folder named in other letters, as a Mac's disk takes it.
    const cases = [[(t) => workFolder(t.home)], [(t) => episodesFolder(t.root)], [(t) => t.root], [(t) => join(workFolder(t.home), "2026-10-14 Pricing talk (Mac Studio)")], [(t) => workFolder(t.home), (at) => join(dirname(at), basename(at).toUpperCase())]];
    for (const [own, named = (at) => at] of cases) {
      const t = setup(); manyVideos(t, 3);
      const folder = own(t);
      folderWith(join(folder, "2026-10-14 ZZCLIENTZZ call (Mac Studio)"), ["index.html"]);
      mkdirSync(join(t.home, "Library", "Application Support", "HyperFrames"), { recursive: true });
      writeFileSync(join(t.home, "Library", "Application Support", "HyperFrames", "projects-folder.json"), JSON.stringify({ current: named(folder) }));
      const s = standIns(t);
      const listed = await on(t, ["library", "places", "hyperframes"], s.deps);
      assert.deepEqual([listed.code, listed.line.items], [0, []], folder);
      const top = await on(t, ["library"], s.deps);
      assert.equal(top.line.places.some((p) => p.id === "hyperframes"), false, folder);
      assert.equal([...listed.said, ...top.said].join("\n").includes("ZZCLIENTZZ"), false);
      // Its own folder's key is refused, as one no longer listed is.
      const key = `h-${dropKey(lstatSync(join(folder, "2026-10-14 ZZCLIENTZZ call (Mac Studio)")))}`;
      const refused = await on(t, ["library", "places", "hyperframes", "open", key, "--json"], s.deps);
      assert.deepEqual([refused.code, refused.line.words], [1, [WORDS.projectGone]]);
      assert.deepEqual(s.spawns, []);
      t.done();
    }
  });

  it("lists and opens HyperFrames' projects in a folder inside BRIMM Video, as on the Mac Studio", async () => {
    // The Mac Studio's projects-folder.json names BRIMM Video's HyperFrames folder (docs/wiki/macs.md: Jason, 2026-11-05): inside root, and
    // none of Studio's own folders, so its projects are listed and open.
    const t = setup(); manyVideos(t, 3);
    const folder = join(t.root, "HyperFrames");
    folderWith(join(folder, "Holiday hours"), ["index.html"], { when: Date.parse("2026-10-16T09:00:00-05:00") });
    folderWith(join(folder, "Spring offer"), ["index.html"], { when: Date.parse("2026-10-17T09:00:00-05:00") });
    const own = folderWith(join(workFolder(t.home), "2026-10-14 Pricing talk (Mac Studio)", "Pricing- what to charge- main"), ["index.html"]);
    symlinkSync(own, join(folder, "Pricing- what to charge- main"));
    mkdirSync(join(t.home, "Library", "Application Support", "HyperFrames"), { recursive: true });
    writeFileSync(join(t.home, "Library", "Application Support", "HyperFrames", "projects-folder.json"), JSON.stringify({ current: folder }));
    const s = standIns(t);
    const listed = await on(t, ["library", "places", "hyperframes"], s.deps);
    assert.deepEqual([listed.code, listed.line.items.map((i) => i.words)], [0, ["Spring offer", "Holiday hours"]]);
    const top = await on(t, ["library"], s.deps);
    assert.deepEqual(top.line.places.find((p) => p.id === "hyperframes"), { id: "hyperframes", words: "HyperFrames", count: 2 });
    const spring = listed.line.items.find((i) => i.words === "Spring offer");
    const opened = await on(t, spring.action, s.deps);
    assert.deepEqual([opened.code, opened.line.ok], [0, true]);
    assert.deepEqual(s.spawns.map(({ cmd, args }) => [cmd, args]), [[process.execPath, [s.deps.app.cli, "open", join(folder, "Spring offer"), "--json"]]]);
    t.done();
  });

  it("opens no project while BRIMM Video Studio is being updated, and still lists the places", async () => {
    const t = setup(); manyVideos(t, 3);
    transcriptTool(t); testRecordings(t); appProjects(t);
    const s = standIns(t);
    const key = (await on(t, ["library", "places", "hyperframes"], s.deps)).line.items[0].key;
    // The update's marker, live: written now, by the made-up Mac's clock.
    const marker = updatingFile(t.home);
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, "{}");
    const now = new Date(t.ctx.deps.now());
    utimesSync(marker, now, now);
    const refused = await on(t, ["library", "places", "hyperframes", "open", key, "--json"], s.deps);
    assert.deepEqual([refused.code, refused.line.ok, refused.line.words], [1, false, [UPDATING]]);
    assert.deepEqual(s.spawns, [], "nothing was opened");
    // The listings, and the library's own line, only read: they run while it updates.
    for (const words of [["library"], ...PLACE_FORMS]) {
      const r = await on(t, words, s.deps);
      assert.deepEqual([r.code, r.said.length], [0, 1], words.join(" "));
      assert.equal(r.line.library, 1, words.join(" "));
    }
    t.done();
  });
});

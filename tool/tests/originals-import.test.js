// L3 of the library window, "Done when" (spec 5.10; plan Task 9), end to end on a made-up Mac: every new video's recording goes into its episode's
// Original files within the run of its import, a session's too, and nothing else of a session is ever in Dropbox; a video answered a session while
// its upload is owed still goes up, named by its label alone; and nothing in Dropbox is removed but the removals the plan lists. The Mac is the
// local() world of unedited.test.js (a drop folder of its own, ~/BRIMM Video Work/Drop; its files in video/; BRIMM Video in the test's folder),
// built here on episodes.js' setup() so that the import (unedited.js) and her commands (edit.js) share one home, one root and one clock. Jason's
// Dropbox word is given at the world's clock unless a test says "none". Claude, osascript, ffprobe, ffmpeg, the transcriber, Dropbox's upload flag
// and its online-only ask are stand-ins: no real program is run, and nothing touches Dropbox, a drop folder or the real home.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs, { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { syncBuiltinESMExports } from "node:module";
import { editMain } from "../edit.js";
import { layoutOf, readEpisode, recordFile, recordText, shownName } from "../episode.js";
import { readPendingAt, readPendingsOf } from "../filing.js";
import { ORIGINALS_WAIT } from "../access.js";
import { uneditedFolder } from "../unedited.js";
import { LATE_CHECK_MS } from "../dropbox.js";
import { readOriginalsNote } from "../originals.js";
import { wordFile, wordWhole } from "../dropbox-word.js";
import { episodeFilesFolder, readSettings, workFolder, writeSettings } from "../settings.js";
import { noProgress } from "../progress.js";
import { probed } from "./fixtures.js";
import { setup, giveWord, listAll } from "./episodes.js";
import { deleted } from "./deleted-world.js";

const SENTINEL = "ZZCLIENTZZ";
const OSASCRIPT = "/usr/bin/osascript";
const ACCOUNT = "sallie@example.com (BRIMM)";
const STATUS = { loggedIn: true, authMethod: "claude.ai", email: "sallie@example.com", orgName: "BRIMM" };
/** The training gate as `settings.js sessions --teachings on` writes it, five days before the world's clock. */
const TAUGHT = { on: true, at: "2026-10-15T09:00:00-05:00", accounts: { cli: ACCOUNT, app: ACCOUNT } };
/** What Claude reads in the session: one principle, one recurring principle, and one Reel idea cut from the session. */
const TEACHINGS = {
  frameworks: [{ name: "Price the outcome", category: "pricing", description: "Charge for what the work changes.", steps: ["Name the result."], red_flags: [], green_flags: [], decision_criteria: [], example_application: "A baker prices a cake by the celebration.", verbatim_key_phrases: [], source_context: "Early on." }],
  recurring_principles: ["Price is a message."],
  reel_ideas: [{ from: "p1", to: "p2", idea: "Why price is a message", words: "Your price is a message.", why: "It stands alone.", refilm: false, principle: 1 }]
};

/** The words she says, run as edit.js runs them on this Mac: { code, said, text }. */
async function on(t, ...argv) {
  const said = [];
  const code = await editMain(argv, { ...t.ctx.deps, say: (line) => said.push(line) });
  return { code, said, text: said.join("\n") };
}

/** A Mac with a drop folder of its own (Phase 3, L3), as unedited.test.js' local() world has it, on episodes.js' setup(): its settings name
    ~/BRIMM Video Work/Drop, teachings are on, and its programs are stand-ins. `t.importRun()` is a run of the launch agent on the drop folder,
    with the import's own deps: an import of what is in it, and the run's start and its checks. Dropbox's flag answers `t.dropbox.flag` (null
    unless a test says true), and each path its online-only ask is given is written down in `t.dropbox.onlineAsked`. Every notice is kept in
    `t.notices`, and every log line, the run's and the tool log's, in `t.lines()`. `probe(path)` is what ffprobe writes of a recording: one of
    two minutes with sound unless a test says otherwise. */
function world({ word = "given", probe = () => probed({ duration: "120.000000" }) } = {}) {
  const asks = [];
  const t = setup({
    word,
    programs: {
      FFPROBE: (args) => {
        writeFileSync(args[args.indexOf("-o") + 1], probe(args[args.length - 1]));
        return { code: 0, stderr: "" };
      },
      CLAUDE: (args, asked) => {
        if (args.includes("auth")) return { code: 0, stderr: "", stdout: JSON.stringify(STATUS) };
        asks.push(asked.input);
        return { code: 0, stderr: "", stdout: JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify(TEACHINGS) }) };
      },
      [OSASCRIPT]: (args) => (args.join(" ").includes("They agreed") ? { code: 0, stdout: "button returned:They agreed, text returned:The client, by email\n", stderr: "" } : { code: 0, stdout: "", stderr: "" })
    }
  });
  const drop = join(workFolder(t.home), "Drop");
  mkdirSync(drop, { recursive: true });
  const { settings: onDisk } = readSettings(t.home);
  writeSettings(t.home, { ...onDisk, drop: "Drop", dropPath: drop, sessionTeachings: TAUGHT, handoffVersion: 2 });
  t.ctx.settings = { ...t.ctx.settings, drop: "Drop", dropPath: drop, sessionTeachings: TAUGHT, handoffVersion: 2 };
  t.ctx.deps.tools = { ...t.ctx.deps.tools, claude: "CLAUDE" };
  const logs = [];
  // What Dropbox's stand-ins answer and were asked, shared by the import's deps and the test.
  const dropbox = { flag: null, onlineAsked: [] };
  for (const d of ["tmp", "locks"]) mkdirSync(join(t.dir, d), { recursive: true });
  const importDeps = () => ({
    build: { mode: "dev" }, run: t.ctx.deps.run, runGuarded: t.ctx.deps.runGuarded, tools: { ffmpeg: "FFMPEG", ffprobe: "FFPROBE", whisper: "WHISPER", swift: "", claude: "" },
    model: "/models/model.bin", tmpDir: join(t.dir, "tmp"), lockDir: join(t.dir, "locks"), home: t.home, today: () => new Date(t.now()).toLocaleDateString("en-CA"),
    rulesOnly: true, settings: { version: 1, machine: "Mac Studio", root: t.root, checkout: "/checkout", drop: "Drop", dropPath: drop },
    now: () => new Date(t.now()), clock: t.now, wait: t.ctx.deps.wait, notify: t.ctx.deps.notify, log: (line) => logs.push(line),
    clone: t.ctx.deps.clone, sameDisk: () => true, commit: "abc1234", keepAwake: () => {}, progress: noProgress, isWhole: () => true, alive: () => false,
    uploaded: () => dropbox.flag, onlineOnly: (path) => {
      dropbox.onlineAsked.push(path);
      return true;
    }
  });
  const toolLog = () => {
    try {
      return readFileSync(join(t.home, "Library", "Logs", "brimm-video.log"), "utf8").split("\n").filter(Boolean);
    } catch (e) {
      return [];
    }
  };
  return {
    ...t, drop, asks, logs, dropbox,
    put: (name, bytes = "the whole recording") => writeFileSync(join(drop, name), bytes),
    importRun: () => uneditedFolder(drop, importDeps()),
    lines: () => [...logs, ...toolLog()],
    folder: (name) => join(t.root, "Episodes", name),
    record: (name) => readEpisode(join(t.root, "Episodes", name)).record,
    video: (name) => episodeFilesFolder(t.home, name)
  };
}

/** Stage Zoom's own files for the session `name` in its video/ on this Mac, and list them in a new record, as meetingTranscripts reads them. */
function stageZoom(t, name) {
  const files = {
    [`${SENTINEL}-meeting.vtt`]: `WEBVTT\n\n1\n00:00:00.000 --> 00:00:04.000\nSallie Ogden: Welcome back, everyone.\n\n2\n00:00:04.500 --> 00:00:09.000\n${SENTINEL}: Thanks for having me.\n`,
    "closed_caption.txt": `[Sallie Ogden] 00:00:00\nWelcome back, everyone.\n\n[${SENTINEL}] 00:00:04\nThanks for having me.\n`
  };
  for (const [rel, text] of Object.entries(files)) writeFileSync(join(t.video(name), rel), text);
  const record = t.record(name);
  const next = { ...record, rev: record.rev + 1, files: { ...record.files, ...Object.fromEntries(Object.entries(files).map(([rel, text]) => [rel, Buffer.byteLength(text)])) } };
  writeFileSync(recordFile(t.folder(name), next.rev), recordText({ ...next, version: layoutOf(next) }));
}

/** The one episode in the made-up Episodes whose folder name holds `part`. */
const episodeOf = (t, part) => readdirSync(join(t.root, "Episodes")).find((n) => !n.startsWith(".") && n.includes(part));

/** A session's whole walk on this Mac: imported from the drop folder as `file` (not a Zoom download's name), answered a session, Zoom's own files staged
    beside it, its teachings read by the stand-in Claude and decided, a client's agreement noted, and handed off. Gives { name, file, session }: its folder,
    its recording's name, and its name as a session (its session label, which `kind` gives it). */
async function sessionWalk(t, file, { beforeHandOff = () => {} } = {}) {
  t.put(file);
  await t.importRun();
  const name = episodeOf(t, SENTINEL);
  const said = async (...argv) => {
    const r = await on(t, ...argv);
    assert.equal(r.code, 0, `${argv[0]}: ${r.text}`);
    return r;
  };
  await said("kind", t.record(name).label, "session", "--private", "yes");
  const session = t.record(name).name.text;
  stageZoom(t, name);
  await said("teachings", session);
  const [, args] = t.started[t.started.length - 1];
  assert.deepEqual(args.slice(1, 3), ["read", "--now"]);
  await said(...args.slice(1));
  assert.equal(t.asks.length, 1, "Claude read the session once");
  await said("principles", session, "keep", "1");
  await said("principles", session, "recurring", "keep", "1");
  await said("ideas", session, "keep", "1");
  await said("reel", session, "1", "--client-agreed");
  await beforeHandOff(name);
  await said("finish", session);
  return { name, file, session };
}

/** The checks after a hand-off: Dropbox says each copy is uploaded, and the launch agent runs twice, each a late check's wait after the last. */
async function checksAfter(t) {
  t.dropbox.flag = true;
  for (let n = 0; n < 2; n++) {
    await t.ctx.deps.wait(LATE_CHECK_MS);
    await t.importRun();
  }
}

/** What of a session's may never be in Dropbox (where.js:31-35; teachings.js:75-94; edit.js:3913): its transcripts and words, its teachings, Zoom's own
    files, who agreed, and a poster. */
const NEVER_IN_DROPBOX = /\.srt$|\.transcript\.txt$|\.words\.json$|\.principles\.|\.reel-ideas\.txt$|\.vtt$|closed_caption\.txt$|agreements\.txt$|(^|\/)poster\//;

describe("L3's done-when on a made-up Mac", () => {
  it("a session leaves only its recording in Dropbox", async () => {
    const t = world();
    // Dropbox says each copy is uploaded from the start: the import's own upload is noted, and the Mac keeps its copy until the hand-off.
    t.dropbox.flag = true;
    const { name, file, session } = await sessionWalk(t, `${SENTINEL} call.mov`);
    assert.ok(name.includes(SENTINEL) && file.includes(SENTINEL), "the session's folder and file name hold the client's name");
    assert.equal(session, "Session, 2026-10-20");
    // Who agreed is on this Mac, in its work folder for the episode, and Zoom's files are in its video/.
    assert.ok(existsSync(join(workFolder(t.home), name, "agreements.txt")));
    assert.ok(existsSync(join(t.video(name), `${SENTINEL}-meeting.vtt`)) && existsSync(join(t.video(name), "closed_caption.txt")));
    await checksAfter(t);

    // The episode's folder in Dropbox holds its record, its hand-off and its recording in Original files, and nothing else.
    const folder = t.folder(name);
    assert.deepEqual(readdirSync(folder).sort(), ["Original files", "final", "record"]);
    assert.deepEqual(readdirSync(join(folder, "Original files")), [file]);
    assert.equal(readFileSync(join(folder, "Original files", file), "utf8"), "the whole recording");
    assert.deepEqual(readdirSync(join(folder, "final")), [`${session}.brimm-ops.json`]);
    assert.ok(readdirSync(join(folder, "record")).every((n) => /^\d{4}\.json$/.test(n)), readdirSync(join(folder, "record")).join(", "));
    const everywhere = listAll(t.root);
    assert.deepEqual(everywhere.filter((rel) => NEVER_IN_DROPBOX.test(rel)), []);
    // Nothing of it is anywhere else in BRIMM Video, by name or in what a file holds: every file there is Jason's word or the design file.
    const elsewhere = everywhere.filter((rel) => !rel.startsWith(`Episodes/${name}/`));
    assert.ok(elsewhere.every((rel) => !rel.includes(SENTINEL)), elsewhere.join(", "));
    for (const rel of elsewhere) assert.ok(!readFileSync(join(t.root, rel), "utf8").includes(SENTINEL), rel);
    // Jason's word, as give writes it, is the one file in .studio-checks; this Mac, with a drop folder of its own, leaves no import's status in Episodes/.importing.
    assert.deepEqual(elsewhere.filter((rel) => rel.startsWith(".studio-checks/")), [".studio-checks/dropbox-word.json"]);
    assert.equal(wordWhole(JSON.parse(readFileSync(wordFile(t.root), "utf8"))), true);
    assert.deepEqual(elsewhere.filter((rel) => rel.startsWith("Episodes/.importing/")), []);
    // The hand-off names no one the session's own files name as a speaker.
    assert.ok(!readFileSync(join(folder, "final", `${session}.brimm-ops.json`), "utf8").includes(SENTINEL));
    // The record lists the copy, and this Mac noted it uploaded.
    const record = t.record(name);
    assert.equal(record.files[`Original files/${file}`], "the whole recording".length);
    assert.equal(readOriginalsNote(t.home).uploaded[record.id].bytes, "the whole recording".length);
    // The Mac's copy is gone, and Dropbox was asked once to keep the copy in Original files online-only.
    assert.equal(existsSync(join(t.video(name), file)), false);
    assert.deepEqual(t.dropbox.onlineAsked, [join(folder, "Original files", file)]);
    // No notice and no log line holds the client's name.
    assert.deepEqual([...t.notices, ...t.lines()].filter((line) => line.includes(SENTINEL)), []);
    t.done();
  });
  it("a video answered a session while its upload is owed still goes up, named by its label", async () => {
    // No word from Jason yet: the import owes the upload, and it waits on this Mac.
    const t = world({ word: "none" });
    const file = `${SENTINEL} call.mov`;
    t.put(file);
    await t.importRun();
    const name = episodeOf(t, SENTINEL);
    const imported = t.record(name);
    const label = `${imported.label} (${imported.id.slice(-6)})`;
    const pending = () => readPendingAt(t.home, `original/${imported.id}.json`);
    assert.deepEqual([pending().stage, pending().owed], ["upload", true]);
    assert.deepEqual(readdirSync(t.folder(name)), ["record"]);
    // Minutes later she answers it a session, while the upload is owed.
    const kind = await on(t, "kind", imported.label, "session", "--private", "yes");
    assert.equal(kind.code, 0, kind.text);
    // And it has a chosen name that is a client's. `name` refuses one the session's own files show (edit.js sessionNameWhy), but a session's own chosen name
    // may be a client's (episode.js:329), and shownName gives it: written onto its record here, as one the check could not see.
    const session = t.record(name);
    const named = { ...session, rev: session.rev + 1, name: { text: `${SENTINEL} catch-up`, placeholder: false, chosen: true } };
    writeFileSync(recordFile(t.folder(name), named.rev), recordText({ ...named, version: layoutOf(named) }));
    assert.equal(shownName(t.record(name)), `${SENTINEL} catch-up`);
    assert.deepEqual([pending().stage, pending().owed], ["upload", true]);
    // Jason gives his word. The next run's start clones the session's recording into Original files: sessions go too.
    giveWord(t.root, t.now());
    await t.importRun();
    assert.deepEqual(readdirSync(join(t.folder(name), "Original files")), [file]);
    assert.equal(readFileSync(join(t.folder(name), "Original files", file), "utf8"), "the whole recording");
    const after = t.record(name);
    assert.deepEqual([after.kind, after.name.text, after.files[`Original files/${file}`]], ["session", `${SENTINEL} catch-up`, "the whole recording".length]);
    // The Mac keeps its copy: the session is not handed off.
    assert.equal(existsSync(join(t.video(name), file)), true);
    // Every line of the upload names it by its label, with its short id; no notice and no log line holds the client's name.
    const upload = t.lines().filter((line) => /its recording|Original files/.test(line));
    assert.ok(upload.length >= 2, t.lines().join("\n"));
    assert.deepEqual(upload.filter((line) => !line.startsWith(`${label}: `)), []);
    assert.ok(t.notices.includes(ORIGINALS_WAIT.word), t.notices.join("\n"));
    assert.deepEqual([...t.notices, ...t.lines()].filter((line) => line.includes(SENTINEL)), []);
    t.done();
  });
  it("every new video's original is in Original files within the run, and noted uploaded", async () => {
    // A finished video, a raw video, a silent clip and a video she leaves alone, all dropped at once.
    const silent = probed({ picture: { width: 1080, height: 1920 }, sound: null, duration: "8.000000" });
    const t = world({ probe: (path) => (path.includes("Silent") ? silent : probed({ duration: "120.000000" })) });
    t.dropbox.flag = true;
    const files = { finished: "Finished talk.mov", raw: "Raw talk.mov", clip: "Silent clip.mov", left: "Left alone.mov" };
    for (const [what, file] of Object.entries(files)) t.put(file, `the recording of the ${what} video`);
    const results = await t.importRun();
    assert.deepEqual(results.map((r) => r.ok), [true, true, true, true], JSON.stringify(results));
    const names = Object.fromEntries(Object.entries(files).map(([what, file]) => [what, episodeOf(t, file.replace(/\.mov$/, ""))]));
    /** Each video's recording is in its Original files, listed by its record and noted uploaded on this Mac, and the Mac keeps its copy. */
    const allUp = () => {
      const note = readOriginalsNote(t.home).uploaded;
      for (const [what, file] of Object.entries(files)) {
        const folder = t.folder(names[what]);
        const bytes = `the recording of the ${what} video`.length;
        const record = t.record(names[what]);
        assert.deepEqual(readdirSync(join(folder, "Original files")), [file], what);
        assert.equal(readFileSync(join(folder, "Original files", file), "utf8"), `the recording of the ${what} video`, what);
        assert.deepEqual([record.files[`Original files/${file}`], record.local.original.bytes, note[record.id] && note[record.id].bytes], [bytes, bytes, bytes], what);
        assert.equal(readFileSync(join(t.video(names[what]), file), "utf8"), `the recording of the ${what} video`, what);
        assert.equal(readPendingAt(t.home, `original/${record.id}.json`), null, what);
      }
    };
    // Within the run of their import, before anything is answered.
    assert.deepEqual(Object.values(names).map((n) => t.record(n).answer.state), ["needs your answer", "needs your answer", "needs your answer", "needs your answer"]);
    allUp();
    // Answered, and left alone, they stay as they are at the next run. A silent clip can only be footage for a planned video: it waits for its answer.
    for (const [what, argv] of [["finished", ["kind", "finished", "--private", "no"]], ["raw", ["kind", "raw", "--private", "no"]], ["left", ["leave"]]]) {
      const r = await on(t, argv[0], t.record(names[what]).label, ...argv.slice(1));
      assert.equal(r.code, 0, `${what}: ${r.text}`);
    }
    await t.ctx.deps.wait(LATE_CHECK_MS);
    await t.importRun();
    allUp();
    assert.deepEqual(Object.values(names).map((n) => t.record(n).answer.state), ["answered", "answered", "needs your answer", "not for brimm-video"]);
    assert.deepEqual(t.dropbox.onlineAsked, []);
    t.done();
  });
  it("removes nothing from Dropbox but the documented removals", async () => {
    const t = world();
    t.dropbox.flag = true;
    // The move's record write fails once, after its clone into Original files: the move takes its own copy away again (originals.js, the move's rollback),
    // and cloneIn its own failed clone of the record; the move is made again later in the run.
    const clone = t.ctx.deps.clone;
    let failed = false;
    t.ctx.deps.clone = (from, to) => {
      const episode = join(to, "..", "..");
      if (!failed && /\/record\/\d{4}\.json$/.test(to) && existsSync(join(episode, "Original files")) && readdirSync(join(episode, "Original files")).length) {
        failed = true;
        throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
      }
      return clone(from, to);
    };
    let walked;
    const removals = await removalsDuring(async () => {
      walked = await sessionWalk(t, `${SENTINEL} call.mov`, {
        // A short copy in Original files at the hand-off: the release's check puts it back from the Mac's copy (replaceIn).
        beforeHandOff: (name) => writeFileSync(join(t.folder(name), "Original files", `${SENTINEL} call.mov`), "short")
      });
      await checksAfter(t);
    });
    const { name, file } = walked;
    assert.equal(failed, true, "the move's record write failed once");
    // The walk ended as it should: the whole copy in Original files, listed, and the Mac's copy released.
    assert.equal(readFileSync(join(t.folder(name), "Original files", file), "utf8"), "the whole recording");
    assert.equal(t.record(name).files[`Original files/${file}`], "the whole recording".length);
    assert.equal(existsSync(join(t.video(name), file)), false);
    // Every removal under BRIMM Video is one the plan lists (Global Constraints, "Removals from Dropbox").
    const inDropbox = removals.filter((r) => r.path === t.root || r.path.startsWith(`${t.root}/`));
    const kinds = inDropbox.map((r) => [allowedRemoval(r), r.fn, r.path.slice(t.root.length + 1), r.caller]);
    assert.deepEqual(kinds.filter(([kind]) => !kind), [], kinds.map((k) => k.join(" | ")).join("\n"));
    // And each removal the walk was built to make was made, by its own code.
    const rel = (sub) => `Episodes/${name}/${sub}`;
    assert.deepEqual(new Set(kinds.map(([kind, , path]) => `${kind}: ${path.replace(/record\/\d{4}\.json$/, "record/N.json")}`)), new Set([
      `cloneIn's own failed clone: ${rel("record/N.json")}`,
      `the move's rollback: ${rel(`Original files/${file}`)}`,
      `replaceIn's delete: ${rel(`Original files/${file}`)}`
    ]));
    t.done();
  });
});

/** The removals Studio may make in Dropbox (Global Constraints, "Removals from Dropbox"), by the code that makes the call: `cloneIn`'s own failed clone
    (dropbox.js), the move's rollback of the clone it just made (originals.js takeCopyAway), `replaceIn`'s delete (dropbox.js), and the hand-off's and the
    import's existing rollbacks (finish.js finishFinished and finishSession, :1609-1617 and :1826-1868; filing.js fileEpisode and fileLocal, :237-280 and
    :379-431). Gives the kind, or "" for any other, a call from a function with no name among them. */
function allowedRemoval({ caller }) {
  const at = /^at (?:async )?(\S+) \(.*\/tool\/([\w-]+\.js):\d+:\d+\)$/.exec(caller);
  if (!at) return "";
  const [, fn, file] = at;
  if (file === "dropbox.js" && fn === "cloneIn") return "cloneIn's own failed clone";
  if (file === "dropbox.js" && fn === "replaceIn") return "replaceIn's delete";
  if (file === "originals.js" && fn === "takeCopyAway") return "the move's rollback";
  if (file === "finish.js" && (fn === "finishFinished" || fn === "finishSession")) return "the hand-off's rollback";
  if (file === "filing.js" && (fn === "fileEpisode" || fn === "fileLocal")) return "the import's rollback";
  return "";
}

/** Run `walk` with fs's rmSync, unlinkSync and rmdirSync watched: each call, by every module (their named imports are fs's own, kept in step by
    syncBuiltinESMExports), is written down as { fn, path, caller }, `caller` the stack's frame of the code that made it. fs is put back however the walk ends. */
async function removalsDuring(walk) {
  const real = { rmSync: fs.rmSync, unlinkSync: fs.unlinkSync, rmdirSync: fs.rmdirSync };
  const calls = [];
  for (const fn of Object.keys(real)) {
    fs[fn] = function (...args) {
      const caller = String(new Error().stack).split("\n")[2].trim();
      calls.push({ fn, path: resolve(String(args[0])), caller: decodeURIComponent(caller) });
      return real[fn].apply(this, args);
    };
  }
  syncBuiltinESMExports();
  try {
    await walk();
  } finally {
    Object.assign(fs, real);
    syncBuiltinESMExports();
  }
  return calls;
}

describe("L4c: a deleted recording whose file is dropped again", () => {
  it("owes nothing for a deleted recording when its file is dropped again", async () => {
    const t = world();
    const file = "Raw talk.mov";
    t.put(file);
    await t.importRun();
    const name = episodeOf(t, "Raw talk") || readdirSync(join(t.root, "Episodes")).find((n) => !n.startsWith("."));
    const record = t.record(name);
    const original = join(t.folder(name), "Original files", file);
    assert.ok(existsSync(original), "the import put it in Original files");
    deleted(t, { id: record.id, name, folder: t.folder(name), file });
    // The import took it out of the drop folder; it is dropped again.
    assert.equal(existsSync(join(t.drop, file)), false);
    t.put(file);
    const results = await t.importRun();
    await t.importRun();
    assert.equal(results.length, 1);
    assert.match(results[0].held, /Already in your library|already imported/);
    assert.equal(existsSync(original), false);
    assert.deepEqual(readPendingsOf(t.home, "original"), []);
    assert.equal(t.record(name).files[`Original files/${file}`], undefined);
    assert.equal(readdirSync(join(t.root, "Episodes")).filter((n) => !n.startsWith(".")).length, 1, "no second video");
    assert.ok([...t.lines(), ...t.notices].every((line) => !line.includes(SENTINEL)));
    t.done();
  });
});

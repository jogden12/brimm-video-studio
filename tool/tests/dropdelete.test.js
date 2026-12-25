// Delete from Dropbox… (tool/dropdelete.js look and take; spec 2026-12-16-library-window-design 5.11; plan 2026-12-23-library-window-l4c, Tasks 3 and
// 4): what of a recording Studio may delete from Dropbox, and the deleting. Every root here is a made-up folder under the system's temp folder, and a
// root anywhere else is refused before anything is done with it: nothing touches Dropbox, the real home or a program. A plain file stands for a file in
// Dropbox, isWhole saying false for an online-only one; the process table and whether Dropbox has a file uploaded are stand-ins.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs, { chmodSync, existsSync, linkSync, lutimesSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { syncBuiltinESMExports } from "node:module";
import { PassThrough } from "node:stream";
import { FILES_WORDS, videoOf } from "../app-only.js";
import { deletedNote, readDeletedNote } from "../deleted-note.js";
import { lockOf, releaseEpisodeLock, takeEpisodeLock } from "../detached.js";
import { dropdeleteMain, itemsOf } from "../dropdelete.js";
import { takeAnswerLock } from "../edit.js";
import { acceptRev, layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { releaseLateCheckLock, takeLateCheckLock } from "../filing.js";
import { sizeText } from "../kinds.js";
import { readOriginalsNote, settleDeleted } from "../originals.js";
import { sweepPosters } from "../posters.js";
import { TRASH_STAGING } from "../trash-note.js";
import { episodeFilesFolder, episodeWork, pendingFolder, writeSettings } from "../settings.js";
import { FILE, STAMP, deleted, kept, logOf, removedIn } from "./deleted-world.js";
import { reread, setup } from "./episodes.js";
import { snapshotOf } from "./library-world.js";

const TMP = realpathSync.native(tmpdir());
const MAC = "Mac Studio";
const LAPTOP = "Sallie's laptop";
const ID = "e-20261014-dddd01";
const OTHER = "e-20261014-dddd02";
const FOLDER = "2026-10-14 Talk (Mac Studio)";
/** What stands for a client's name. */
const MARKER = "ZZCLIENTZZ";
const AT = "2026-10-20T08:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: "Sallie Ogden", on: MAC, at: AT, private: "no" };
const SESSION = { kind: "session", answer: { ...ANSWERED, private: "yes" }, session: { marked: AT, on: MAC, teachings: null, cleared: null }, title: `${MARKER} coaching` };
const PART = { kind: null, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at: AT, private: "no" }, partOf: { id: OTHER, as: "talking", shot: null, client: false } };
const PLANNED = { route: "script", title: "Talk 1", voice: null, at: AT, on: MAC, set: AT, cues: [], shots: [{ n: 1, kind: "talking", what: "Open to the camera." }], lines: ["One."], filmed: null };
const PLAN = { kind: null, video: null, reading: undefined, answer: { state: "planned", by: "Sallie Ogden", on: MAC, at: AT, private: "no" }, planned: PLANNED };
/** The private video's label: the Mac's own, as the import writes it. */
const LABEL = "Video of 14 Oct, 09:00 (Mac Studio)";
const HANDOFF = { revision: 1, at: AT, on: MAC, handoff: "final/x.brimm-ops.json", parts: { main: { file: "final/x.mp4", project: "x", bytes: 5, source: { bytes: 5, mtimeMs: 1 } } } };

/** A made-up world whose root is under the system's temp folder, and nothing else. */
function world(options) {
  const t = setup(options);
  assert.ok(realpathSync.native(t.root).startsWith(`${TMP}/`), "a test root is under the system temp folder");
  return t;
}

const START = "Thu Dec 17 09:00:00 2026";
const tableOf = (...rows) => () => rows.map(([pid, ppid, args]) => `${String(pid).padStart(5)} ${String(ppid).padStart(5)} ${START} ${args}`).join("\n") + "\n";
const APP = "/Applications/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio";
const noClaude = tableOf([1, 0, "/sbin/launchd"], [500, 1, APP], [process.pid, 500, "node dropdelete.js look"]);

/** dropdelete.js `verb` run in this process as the app runs it, `request` written to stdin: its code, its lines and the last of them, and everything
    on stdout and stderr. Dropbox has every file uploaded unless `deps` say otherwise. */
async function run(verb, t, request, { deps = {}, env = {}, home = t.home } = {}) {
  const stdin = new PassThrough();
  const signals = new EventEmitter();
  const [out, lines, err] = [[], [], []];
  const stdout = {
    write: (chunk) => {
      out.push(String(chunk));
      for (const one of String(chunk).split("\n").filter(Boolean)) lines.push(JSON.parse(one));
      return true;
    }
  };
  const realErr = process.stderr.write;
  const realError = console.error;
  process.stderr.write = (chunk) => (err.push(String(chunk)), true);
  console.error = (...words) => err.push(words.join(" "));
  stdin.write(`${JSON.stringify(request)}\n`);
  let code;
  try {
    code = await dropdeleteMain([verb], { home, env, stdin, stdout, deps: { ...t.ctx.deps, ps: noClaude, signals, uploaded: () => true, ...(typeof deps === "function" ? deps({ signals }) : deps) } });
  } finally {
    process.stderr.write = realErr;
    console.error = realError;
  }
  return { code, lines, last: lines[lines.length - 1], out: out.join(""), err: err.join(""), stdin };
}

/** look's one line for `id`, as the window reads it: the run must have ended 0 and said nothing on stderr. */
async function look(t, id = ID, options = {}) {
  const r = await run("look", t, { id }, options);
  assert.deepEqual([r.code, r.err, r.lines.length], [0, "", 1], r.out);
  const { files, ...rest } = r.last;
  assert.equal(files, 1);
  return rest;
}

/** The paths opened, read or copied while `walk` runs, whatever it resolves to. */
async function openedDuring(walk) {
  const real = { openSync: fs.openSync, readFileSync: fs.readFileSync, createReadStream: fs.createReadStream, copyFileSync: fs.copyFileSync };
  const opened = [];
  for (const name of Object.keys(real)) {
    fs[name] = (path, ...rest) => (opened.push(resolve(String(path))), real[name](path, ...rest));
  }
  syncBuiltinESMExports();
  try {
    await walk();
  } finally {
    Object.assign(fs, real);
    syncBuiltinESMExports();
  }
  return opened;
}
const ofDropboxFiles = (opened) => opened.filter((path) => /\/Episodes\/[^/]+\/(Original files|poster)\//.test(path));

const nameOfIt = (t, id = ID) => videoOf(t.ctx, id).name;
const historyOf = (found) => join(found.folder, "history");
function write(path, text = "x") {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
/** `record`'s next revision written over `found`, `over` laid over it, as another command or Mac writes one. */
function changed(found, over) {
  const { record } = readEpisode(found.folder);
  const next = { ...record, ...over, rev: record.rev + 1 };
  writeFileSync(recordFile(found.folder, next.rev), recordText({ ...next, version: Math.max(next.version, layoutOf(next)) }));
}

const BYTES = Buffer.byteLength("the recording, as it was made");
const SIZE = sizeText(BYTES);
const HERE = "A copy stays on this Mac.";
const NONE = "No other copy is left.";
const CANT = "Studio can't tell whether another copy is left.";
const HISTORY = "An older copy stays in Dropbox, in this video's history. Ask Jason about that one.";
const REST = "Other files of this video stay in Dropbox. Ask Jason about those.";
const TO_POST = "This recording is the video you post. With no copy left, there is nothing to post.";
const LAST = "Dropbox keeps deleted files for a while; after that it is gone.";

describe("dropdelete.js look", () => {
  it("answers the title, the first sentence, what stays, the warning, the button and the keys, and reads no file of Dropbox", async () => {
    const t = world();
    kept(t);
    const before = snapshotOf(t.root);
    let r;
    const opened = await openedDuring(async () => {
      r = await look(t);
    });
    assert.deepEqual(Object.keys(r).sort(), ["button", "keys", "list", "stays", "title", "warning"]);
    assert.equal(r.title, `Delete the recording of ${nameOfIt(t)} from Dropbox?`);
    assert.deepEqual(r.list, [`This deletes the recording (${SIZE}) from Dropbox.`]);
    assert.equal(r.stays, HERE);
    assert.equal(r.warning, LAST);
    assert.equal(r.button, "Delete");
    assert.equal(r.keys.length, 3);
    for (const key of r.keys) assert.match(key, /^[0-9a-f]{12}$/);
    assert.deepEqual(ofDropboxFiles(opened), []);
    assert.deepEqual(snapshotOf(t.root), before);
    t.done();
  });

  it("says the recording's size as the library window's list does: 204 KB of the 203,9xx bytes of 24 Dec 2026, and not the 199 KB that counting in 1024s gave", async () => {
    const t = world();
    kept(t, { text: "r".repeat(203950) });
    assert.deepEqual((await look(t)).list, ["This deletes the recording (204 KB) from Dropbox."]);
    t.done();
  });

  it("says no other copy is left when the Mac's copy is gone, and keys what it saw", async () => {
    const t = world();
    const found = kept(t);
    const first = await look(t);
    rmSync(found.macCopy);
    let second;
    // Another video of the library and an older captions file are looked for by their records and their names alone.
    kept(t, { id: OTHER, name: "2026-10-14 Other (Mac Studio)", file: "Other.mov", text: "another recording" });
    write(join(historyOf(found), "2026-10-20T15-00-00-05-00 Talk.srt"));
    const opened = await openedDuring(async () => {
      second = await look(t);
    });
    assert.deepEqual(ofDropboxFiles(opened), []);
    assert.equal(second.stays, NONE);
    assert.equal(second.keys[0], first.keys[0], "the recording is the same");
    assert.notEqual(second.keys[2], first.keys[2], "the sentences she read are not");
    t.done();
  });

  it("looks at an online-only recording without bringing it down, and keys it as online-only", async () => {
    const t = world();
    const found = kept(t);
    const whole = await look(t);
    const online = await look(t, ID, { deps: { isWhole: (path) => path !== found.original } });
    assert.deepEqual([online.list, online.stays], [whole.list, whole.stays]);
    assert.notEqual(online.keys[0], whole.keys[0]);
    t.done();
  });

  it("says the file is already gone from Dropbox, with no last sentence and the key of gone", async () => {
    const t = world();
    const found = kept(t);
    const first = await look(t);
    rmSync(found.original);
    const gone = await look(t, ID, { deps: { uploaded: () => assert.fail("nothing is asked of a file that is gone") } });
    assert.deepEqual(gone.list, [`The recording (${SIZE}) is already gone from Dropbox. Delete keeps Studio from putting it back.`]);
    assert.deepEqual([gone.stays, gone.warning], [HERE, null]);
    assert.notEqual(gone.keys[0], first.keys[0]);
    rmSync(dirname(found.original), { recursive: true });
    assert.deepEqual((await look(t)).list, gone.list);
    t.done();
  });

  for (const [what, over] of Object.entries({
    "an archived video": { archived: { at: AT } },
    "a video she left alone": { kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null } },
    "a video not answered": { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } },
    "a video handed off": { finished: HANDOFF }
  })) {
    it(`looks at ${what} as any other`, async () => {
      const t = world();
      kept(t, over);
      const r = await look(t);
      assert.deepEqual([r.error, r.list, r.stays], [undefined, [`This deletes the recording (${SIZE}) from Dropbox.`], HERE]);
      t.done();
    });
  }

  it("looks at an older version of a hand-off as any other", async () => {
    const t = world();
    kept(t, { finished: HANDOFF });
    kept(t, { id: OTHER, name: "2026-10-14 Talk again (Mac Studio)", file: "Again.mov", text: "the next recording", versionOf: ID });
    const r = await look(t);
    assert.deepEqual([r.error, r.list, r.stays], [undefined, [`This deletes the recording (${SIZE}) from Dropbox.`], HERE]);
    t.done();
  });

  it("names a session, and a video held beside one, by its label alone, and says nothing of the client", async () => {
    const t = world();
    const session = kept(t, { id: ID, name: `2026-10-14 ${MARKER} (Mac Studio)`, file: `${MARKER} call.mov`, ...SESSION });
    const beside = kept(t, { id: OTHER, name: `2026-10-14 ${MARKER} two (Mac Studio)`, file: `${MARKER} two.mov`, versionOf: ID, title: `${MARKER} again`, label: "Video of 14 Oct, 09:05 (Mac Studio)" });
    for (const [found, label] of [[session, LABEL], [beside, "Video of 14 Oct, 09:05 (Mac Studio)"]]) {
      const r = await run("look", t, { id: found.id });
      assert.equal(r.last.error, undefined, r.out);
      assert.equal(r.last.title, `Delete the recording of ${label} from Dropbox?`);
      assert.ok(!`${r.out}${r.err}`.includes(MARKER), r.out);
    }
    t.done();
  });

  it("warns that the recording is the video she posts when it was handed off as it is and no copy stays", async () => {
    const t = world();
    const found = kept(t, { finished: { ...HANDOFF, parts: { main: { ...HANDOFF.parts.main, import: true } } } });
    assert.equal((await look(t)).warning, LAST, "a copy stays on this Mac");
    rmSync(found.macCopy);
    assert.equal((await look(t)).warning, `${TO_POST} ${LAST}`);
    t.done();
  });

  it("takes the poster's key when there is one, and none when there is not", async () => {
    const t = world();
    const found = kept(t);
    assert.equal((await look(t)).keys.length, 3);
    rmSync(found.poster);
    assert.equal((await look(t)).keys.length, 2);
    symlinkSync(found.macCopy, found.poster);
    assert.equal((await look(t)).keys.length, 2, "a link is no poster");
    rmSync(found.poster);
    mkdirSync(join(t.dir, "elsewhere"));
    writeFileSync(join(t.dir, "elsewhere", `${ID}.jpg`), "a picture");
    rmSync(dirname(found.poster), { recursive: true });
    symlinkSync(join(t.dir, "elsewhere"), dirname(found.poster));
    assert.equal((await look(t)).keys.length, 2, "nor is one in a poster/ that is a link");
    t.done();
  });
});

describe("dropdelete.js look: whether another copy is left", () => {
  /** look's `stays` once `change` has been made to the world. */
  async function staysAfter(change, options) {
    const t = world();
    const found = kept(t);
    change(t, found);
    const r = await look(t, ID, options ? options(t, found) : {});
    t.done();
    return r.stays;
  }
  const gone = (t, found) => rmSync(found.macCopy);

  for (const [why, change, options] of [
    ["the Mac's copy is a link", (t, f) => { renameSync(f.macCopy, `${f.macCopy}.real`); symlinkSync(`${f.macCopy}.real`, f.macCopy); }],
    // A link as long as the recording is, of the same time.
    ["the Mac's copy is a link of the same size and time", (t, f) => { const at = fs.statSync(f.macCopy).mtime; rmSync(f.macCopy); symlinkSync("x".repeat(BYTES), f.macCopy); lutimesSync(f.macCopy, at, at); }],
    ["the Mac's copy has another size", (t, f) => { const at = fs.statSync(f.macCopy); truncateSync(f.macCopy, 3); utimesSync(f.macCopy, at.atime, at.mtime); }],
    ["the Mac's copy has another time", (t, f) => utimesSync(f.macCopy, new Date("2026-10-15T00:00:00Z"), new Date("2026-10-15T00:00:00Z"))],
    ["the Mac's copy is not whole", () => {}, (t, f) => ({ deps: { isWhole: (path) => path !== f.macCopy } })],
    ["the video's folder on this Mac is a link elsewhere", (t, f) => { const dir = dirname(f.macCopy); renameSync(dir, `${dir} moved`); symlinkSync(`${dir} moved`, dir); }],
    ["this Mac's work folder is a link into BRIMM Video", (t) => { const work = join(t.home, "BRIMM Video Work"); renameSync(work, join(t.root, "moved work")); symlinkSync(join(t.root, "moved work"), work); }],
    ["the Mac's copy cannot be looked at", (t, f) => { rmSync(dirname(f.macCopy), { recursive: true }); writeFileSync(dirname(f.macCopy), "a file where the folder was"); }]
  ]) {
    it(`cannot tell when ${why}`, async () => {
      assert.equal(await staysAfter(change, options), CANT);
    });
  }

  it("cannot tell of a copy whose work folder is inside BRIMM Video", () => {
    const t = world();
    kept(t);
    const video = videoOf(t.ctx, ID);
    assert.equal(itemsOf(t.ctx, video).copy, "here");
    assert.equal(itemsOf({ ...t.ctx, root: t.dir }, video).copy, "cant-tell");
    t.done();
  });

  it("says no other copy is left with a .DS_Store in Original files, and cannot tell with anything else there", async () => {
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(dirname(f.original), ".DS_Store")); }), NONE);
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(dirname(f.original), "notes.txt")); }), CANT);
  });

  it("cannot tell when the library's episodes cannot be listed", { skip: process.getuid?.() === 0 && "root reads a folder that is shut" }, () => {
    const t = world();
    gone(t, kept(t));
    const video = videoOf(t.ctx, ID);
    // Passed through, so that the video's own folder is still reached.
    chmodSync(join(t.root, "Episodes"), 0o100);
    try {
      assert.equal(itemsOf(t.ctx, video).copy, "cant-tell");
    } finally {
      chmodSync(join(t.root, "Episodes"), 0o700);
    }
    t.done();
  });

  it("says the older copy stays in the video's history, and never that no other copy is left", async () => {
    const stamp = "2026-10-20T15-00-00-05-00";
    const stem = FILE.replace(/\.mov$/, "");
    for (const name of [`${stamp} ${stem} (Sallie's laptop's conflicted copy 2026-10-20).mov`, `${stamp} ${FILE}`, `${stamp} ${FILE.toUpperCase()}`]) {
      assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(historyOf(f), name)); }), HISTORY, name);
      assert.equal(await staysAfter((t, f) => write(join(historyOf(f), name))), `${HERE} ${HISTORY}`, name);
      assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(historyOf(f), name)); write(join(dirname(f.original), "notes.txt")); }), `${CANT} ${HISTORY}`, name);
      assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(historyOf(f), "set aside", name)); }), HISTORY, `${name}, in a folder`);
    }
  });

  it("cannot tell with another media file in history, and says nothing of a captions file there", async () => {
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(historyOf(f), "2026-10-20T15-00-00-05-00 Talk final.mp4")); }), CANT);
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(historyOf(f), "2026-10-20T15-00-00-05-00 Talk.srt")); }), NONE);
  });

  // The library itself finds no video whose history it cannot list, so the list is shut here once the video is found.
  it("cannot tell when history cannot be listed", { skip: process.getuid?.() === 0 && "root reads a folder that is shut" }, () => {
    const t = world();
    const found = kept(t);
    gone(t, found);
    const video = videoOf(t.ctx, ID);
    mkdirSync(historyOf(found), { mode: 0o000 });
    try {
      const items = itemsOf(t.ctx, video);
      assert.deepEqual([items.copy, items.history], ["cant-tell", false]);
    } finally {
      chmodSync(historyOf(found), 0o700);
    }
    t.done();
  });

  it("cannot tell while a copy that Play or Show in Finder made may hold the recording", async () => {
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(episodeWork(t.home, FOLDER), "shown", "a clone.mov")); }), CANT);
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(episodeWork(t.home, FOLDER), "shown", "a poster.jpg")); }), NONE);
    // On an open-lock Mac the copies are by the video's id.
    const open = (t) => writeSettings(t.home, { machine: MAC, root: t.root, checkout: "/checkout", lock: "open" });
    const named = () => ({ deps: { minimum: "1.0.0" } });
    const byId = (t) => join(t.home, "BRIMM Video Work", "shown", ID, "clone.mov");
    assert.equal(await staysAfter((t, f) => { gone(t, f); open(t); write(byId(t)); }, named), CANT);
    assert.equal(await staysAfter((t, f) => { gone(t, f); open(t); }, named), NONE);
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(byId(t)); }), NONE, "a strict Mac makes no copy by id");
  });

  it("cannot tell while something waits in the video's work folder to go to the Trash", async () => {
    assert.equal(await staysAfter((t, f) => { gone(t, f); mkdirSync(join(episodeWork(t.home, FOLDER), TRASH_STAGING), { recursive: true }); }), CANT);
  });

  it("cannot tell when another work folder holds the file, and can when another holds some other file", async () => {
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(episodeFilesFolder(t.home, "2026-10-14 Renamed (Mac Studio)"), FILE)); }), CANT);
    assert.equal(await staysAfter((t, f) => { gone(t, f); write(join(episodeFilesFolder(t.home, "2026-10-14 Renamed (Mac Studio)"), "other.mov")); write(join(t.home, "BRIMM Video Work", ".DS_Store")); }), NONE);
  });

  it("cannot tell when another video of the library is this recording, on this Mac or the other, until that one is deleted too", async () => {
    for (const machine of [MAC, LAPTOP]) {
      const t = world();
      const found = kept(t);
      const other = kept(t, { id: OTHER, name: "2026-10-14 Again (Mac Studio)", file: "Again.mov", machine });
      rmSync(found.macCopy);
      assert.equal((await look(t)).stays, CANT, machine);
      rmSync(other.macCopy);
      deleted(t, other);
      assert.equal((await look(t)).stays, NONE, `${machine}, deleted`);
      t.done();
    }
  });

  it("says the other files of a private video stay in Dropbox, and says it of no other", async () => {
    const stays = async (over, change = () => {}) => {
      const t = world();
      const found = kept(t, over);
      change(t, found);
      const r = await look(t);
      t.done();
      return r.stays;
    };
    const captions = (t, f) => write(join(historyOf(f), "2026-10-20T15-00-00-05-00 Talk.srt"));
    const final = (t, f) => write(join(f.folder, "final", "Talk final.mp4"));
    for (const change of [captions, final]) assert.equal(await stays(SESSION, change), `${HERE} ${REST}`);
    assert.equal(await stays(SESSION, (t, f) => write(join(f.folder, "final", "Talk final.srt"))), HERE);
    assert.equal(await stays(SESSION), HERE);
    assert.equal(await stays({}, captions), HERE);
    assert.equal(await stays({}, final), HERE);
  });
});

describe("dropdelete.js look: the refusals", () => {
  /** look's error for the video, once `change` has been made: [code, words]. */
  async function refused(change, { id = ID, over = {}, options = () => ({}) } = {}) {
    const t = world();
    const found = kept(t, over);
    change(t, found);
    const r = await run("look", t, { id }, options(t, found));
    assert.equal(r.code, 0, r.out);
    const { code, words } = r.last.error || {};
    t.done();
    return [code, words];
  }
  const NAMED = "Pricing talk";
  const words = {
    "not-now": `That can't be done with ${NAMED} now. Look again at the list.`,
    "at-work": `Studio is still at work on ${NAMED}. Try again when that is done.`,
    uploading: `Studio hasn't finished putting the recording of ${NAMED} into Dropbox. Try again later. If it still says this tomorrow, ask Jason.`,
    "not-uploaded": `Dropbox hasn't said the recording of ${NAMED} is uploaded, so nothing was deleted. Check that Dropbox is running, then try again.`,
    missing: `That file of ${NAMED} isn't where Studio left it. Ask Jason.`,
    nothing: `No recording of ${NAMED} is in Dropbox.`
  };
  const because = (code) => [code, words[code]];

  it("refuses a video that is not found, without its name", async () => {
    assert.deepEqual(await refused(() => {}, { id: "e-20261014-999999" }), ["not-now", "That can't be done with this video now. Look again at the list."]);
  });

  for (const [why, over, change, code] of [
    ["another Mac's", { local: { on: LAPTOP, original: { file: FILE, bytes: BYTES, mtimeMs: 1 } } }, () => {}, "not-now"],
    ["a plan", PLAN, () => {}, "not-now"],
    ["a footage part", PART, () => {}, "not-now"],
    ["held by the other Mac", { editing: { by: LAPTOP, since: AT } }, () => {}, "at-work"],
    ["made from a plan", { planned: PLANNED }, () => {}, "nothing"]
  ]) {
    it(`refuses one that is ${why}`, async () => {
      assert.equal((await refused(change, { over }))[0], code);
    });
  }

  it("refuses while a run is at work on it", async () => {
    const [code] = await refused((t) => {
      mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
      takeEpisodeLock(lockOf(t.home, FOLDER), "test", () => true);
    }, { options: () => ({ deps: { alive: (pid) => pid === process.pid } }) });
    assert.equal(code, "at-work");
  });

  it("refuses while a check of the upload or the release is owed, or cannot be read", async () => {
    const pending = (text) => (t) => write(join(pendingFolder(t.home), "original", `${ID}.json`), text);
    assert.deepEqual(await refused(pending("{ garbled")), because("uploading"));
    assert.deepEqual(await refused(pending(JSON.stringify({ version: 1, kind: "original", stage: "release" }))), because("uploading"));
  });

  it("refuses a file Dropbox has not said it uploaded, or cannot tell of", async () => {
    for (const answer of [false, null]) {
      assert.deepEqual(await refused(() => {}, { options: () => ({ deps: { uploaded: () => answer } }) }), because("not-uploaded"), String(answer));
    }
  });

  for (const [why, change] of [
    ["a link in the file's place", (t, f) => { renameSync(f.original, `${f.original}.real`); symlinkSync(`${f.original}.real`, f.original); }],
    ["a link as long as the recording", (t, f) => { rmSync(f.original); symlinkSync("x".repeat(BYTES), f.original); }],
    ["a folder in the file's place", (t, f) => { rmSync(f.original); mkdirSync(f.original); }],
    ["a file of another size", (t, f) => writeFileSync(f.original, "x")],
    ["a link in the folder's place", (t, f) => { renameSync(dirname(f.original), join(f.folder, "moved")); symlinkSync(join(f.folder, "moved"), dirname(f.original)); }],
    ["a file in the folder's place", (t, f) => { rmSync(dirname(f.original), { recursive: true }); writeFileSync(dirname(f.original), "x"); }]
  ]) {
    it(`refuses ${why}`, async () => {
      assert.deepEqual(await refused(change), because("missing"));
    });
  }

  it("refuses a record whose local.original is of another file", async () => {
    const t = world();
    const found = kept(t);
    changed(found, { local: { on: MAC, original: { file: "another.mov", bytes: BYTES, mtimeMs: 1 } } });
    assert.equal((await look(t)).error.code, "missing");
    t.done();
  });

  it("builds no path from a name that is not a plain one", () => {
    const t = world();
    const found = kept(t);
    const video = videoOf(t.ctx, ID);
    for (const file of ["..", ".", "../x.mov", "a/b.mov", ""]) {
      const record = { ...video.record, video: { ...video.record.video, file }, files: { [`Original files/${file}`]: BYTES }, local: { on: MAC, original: { file, bytes: BYTES, mtimeMs: 1 } } };
      assert.equal(itemsOf(t.ctx, { ...video, record }).code, "missing", JSON.stringify(file));
    }
    assert.ok(existsSync(found.original));
    t.done();
  });

  it("never looks past its own episode: the same file name in another is untouched and unlisted", async () => {
    const t = world();
    const found = kept(t);
    const other = kept(t, { id: OTHER, name: "2026-10-14 Other (Mac Studio)" });
    rmSync(found.original);
    const r = await look(t);
    assert.deepEqual([r.error, r.list[0].includes("already gone")], [undefined, true]);
    assert.ok(existsSync(other.original));
    t.done();
  });

  it("says there is no recording in Dropbox for one with a poster and no listed original, and leaves the poster", async () => {
    const t = world();
    const found = kept(t, { files: { [FILE]: BYTES } });
    assert.deepEqual((await look(t)).error, { code: "nothing", words: words.nothing });
    assert.ok(existsSync(found.poster));
    t.done();
  });

  it("refuses one already deleted whose file is gone", async () => {
    const t = world();
    deleted(t, kept(t));
    assert.equal((await look(t)).error.code, "not-now");
    t.done();
  });

  it("looks at one already deleted whose file is back, and can delete it again", async () => {
    const t = world();
    const found = kept(t);
    deleted(t, found);
    mkdirSync(dirname(found.original), { recursive: true });
    writeFileSync(found.original, "the recording, as it was made");
    const r = await look(t);
    assert.deepEqual([r.error, r.list], [undefined, [`This deletes the recording (${SIZE}) from Dropbox.`]]);
    t.done();
  });

  for (const [what, path] of [
    ["the poster", (f) => join(f.folder, "poster", `${ID} (Sallie's laptop's conflicted copy 2026-10-20).jpg`)],
    ["the recording", (f) => join(dirname(f.original), `Talk about pricing (Sallie's laptop's conflicted copy 2026-10-20).mov`)],
    ["a record", (f) => join(f.folder, "record", "0001 (Sallie's laptop's conflicted copy 2026-10-20).json")]
  ]) {
    it(`refuses while there is a conflicted copy of ${what}`, async () => {
      assert.equal((await refused((t, f) => write(path(f))))[0], "not-now");
    });
  }
});

describe("dropdelete.js: only the app runs it", () => {
  const rows = (...extra) => tableOf([1, 0, "/sbin/launchd"], ...extra);
  const ME = process.pid;
  const CASES = {
    "under CLAUDECODE": { env: { CLAUDECODE: "1" } },
    "with a claude in the chain": { deps: { ps: rows([400, 1, APP], [500, 400, "/usr/local/bin/claude --resume"], [ME, 500, "node dropdelete.js look"]) } },
    "with a process table it cannot read": { deps: { ps: () => null } },
    "as a direct child of launchd": { deps: { ps: rows([ME, 1, "node dropdelete.js look"]) } },
    "with a shell and Terminal above it": { deps: { ps: rows([400, 1, "/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal"], [500, 400, "-zsh"], [ME, 500, "node dropdelete.js look"]) } },
    "with BRIMM_VIDEO_HOME set and a root outside the temp folder": { env: (t) => ({ BRIMM_VIDEO_HOME: t.home }), prepare: (t) => writeSettings(t.home, { machine: MAC, root: "/Users/nobody/made-up/BRIMM Video", checkout: "/checkout" }) }
  };
  for (const [why, { env = {}, deps = {}, prepare = () => {} }] of Object.entries(CASES)) {
    it(`says nothing, reads nothing and ends 2 ${why}, for both verbs`, async () => {
      const t = world();
      const found = kept(t);
      // The keys a look in the app would give, so that a take that ran would delete.
      const { keys } = await look(t);
      prepare(t);
      const before = snapshotOf(t.root);
      for (const verb of ["look", "take"]) {
        const r = await run(verb, t, { id: ID, keys }, { env: typeof env === "function" ? env(t) : env, deps });
        assert.deepEqual([r.code, r.out, r.err], [2, "", ""], verb);
        assert.notEqual(r.stdin.readableFlowing, true, "stdin is not read");
        assert.equal(r.stdin.listenerCount("data"), 0);
      }
      assert.deepEqual(snapshotOf(t.root), before);
      assert.ok(existsSync(found.original));
      t.done();
    });
  }

  it("runs with the app's own program above it, a BRIMM_VIDEO_HOME whose root is under the temp folder too", async () => {
    const t = world();
    kept(t);
    for (const ps of [
      noClaude,
      rows([500, 1, `${APP} -NSDocumentRevisionsDebugMode YES`], [600, 500, "/bin/zsh"], [ME, 600, "node dropdelete.js look"])
    ]) {
      assert.equal((await look(t, ID, { deps: { ps } })).title !== undefined, true);
    }
    assert.equal((await look(t, ID, { env: { BRIMM_VIDEO_HOME: t.home } })).title !== undefined, true);
    t.done();
  });
});

/** take's one line for `id` and `keys`: the run must have ended 0 and said nothing on stderr. */
async function take(t, id, keys, options = {}) {
  const r = await run("take", t, { id, keys }, options);
  assert.deepEqual([r.code, r.err, r.lines.length], [0, "", 1], r.out);
  return r.last;
}
const keysFor = async (t, id = ID, options = {}) => (await look(t, id, options)).keys;
const answered = (last) => [last.ok, last.code];
/** Every file of BRIMM Video, as it is, but the folders' own times. */
const filesOf = (dir) => Object.fromEntries(Object.entries(snapshotOf(dir)).filter(([, value]) => value.length > 1));
const noteOf = (t) => readDeletedNote(t.home).videos[ID];
const noteDir = (t) => dirname(deletedNote(t.home));
const thrown = (code) => () => {
  throw Object.assign(new Error(`stand-in ${code}`), { code });
};
const SKIP_ROOT = { skip: process.getuid?.() === 0 && "root writes a folder that is shut" };

/** `walk` with unlinkSync of the recording's own name given to `fake(path, real)`. */
async function withUnlink(fake, walk) {
  const real = fs.unlinkSync;
  fs.unlinkSync = (path) => (String(path) === FILE ? fake(path, real) : real(path));
  syncBuiltinESMExports();
  try {
    return await walk();
  } finally {
    fs.unlinkSync = real;
    syncBuiltinESMExports();
  }
}

/** The record unmarked and listing the file, the file there, the Mac's copy not noted kept, and the note naming nothing (or `note`). */
function asBefore(t, found, note) {
  const record = reread(found);
  assert.equal(record.originalDeleted, undefined);
  assert.equal(record.files[`Original files/${FILE}`], BYTES);
  assert.ok(existsSync(found.original), "the recording is there");
  assert.ok(existsSync(found.poster), "the poster is there");
  assert.equal(readOriginalsNote(t.home).kept[ID], undefined);
  assert.deepEqual(noteOf(t), note);
}

/** The next run's start, as agentRun calls it: the ids it marked and what it told her. */
function nextRun(t) {
  const notices = [];
  const { settled } = settleDeleted({ episode: { root: t.root, machine: MAC, home: t.home }, clock: t.now, notify: (text) => notices.push(text), deps: t.ctx.deps });
  return { settled, notices };
}

describe("dropdelete.js take", () => {
  it("deletes the recording and the poster, and nothing else, after it has written her wish down twice", async () => {
    const t = world();
    const found = kept(t);
    const other = kept(t, { id: OTHER, name: "2026-10-14 Other (Mac Studio)" });
    write(join(found.folder, "final", "Talk final.mp4"));
    write(join(historyOf(found), "2026-10-20T15-00-00-05-00 Talk.srt"));
    const keys = await keysFor(t);
    const before = filesOf(t.root);
    const mine = readFileSync(found.macCopy, "utf8");
    let last;
    let removed;
    const opened = await openedDuring(async () => {
      removed = await removedIn(t, async () => {
        last = await take(t, ID, keys);
      });
    });
    assert.deepEqual([last.ok, last.code, last.words], [true, "deleted", "The recording of Pricing talk is deleted from Dropbox."]);
    assert.deepEqual(removed.sort(), [`Episodes/${FOLDER}/Original files/${FILE}`, `Episodes/${FOLDER}/poster/${ID}.jpg`]);
    assert.deepEqual(reread(found).originalDeleted, { at: STAMP });
    assert.equal(reread(found).files[`Original files/${FILE}`], undefined);
    assert.deepEqual(noteOf(t), { at: STAMP, rev: reread(found).rev });
    assert.deepEqual(ofDropboxFiles(opened), []);
    const after = filesOf(t.root);
    const gone = [`/Episodes/${FOLDER}/Original files/${FILE}`, `/Episodes/${FOLDER}/poster/${ID}.jpg`];
    assert.deepEqual(Object.keys(before).filter((path) => !(path in after)).sort(), gone);
    for (const path of Object.keys(before)) if (!gone.includes(path)) assert.deepEqual(after[path], before[path], path);
    assert.deepEqual(Object.keys(after).filter((path) => !(path in before)), [`/Episodes/${FOLDER}/record/${String(reread(found).rev).padStart(4, "0")}.json`]);
    assert.ok(existsSync(other.original) && existsSync(other.poster));
    assert.equal(readFileSync(found.macCopy, "utf8"), mine);
    const noted = readOriginalsNote(t.home).kept[ID];
    assert.ok(noted && !("at" in noted), "the Mac's copy is noted kept, for good");
    t.done();
  });

  it("holds the video's three locks while it writes and deletes, and lets all three go", async () => {
    const t = world();
    kept(t);
    const held = [];
    const free = () => {
      const answer = takeAnswerLock(t.ctx, FOLDER, "test");
      const episode = takeEpisodeLock(lockOf(t.home, FOLDER), "test", () => true);
      const late = takeLateCheckLock(t.home, FOLDER, "test", () => true);
      if (episode.taken) releaseEpisodeLock(lockOf(t.home, FOLDER), episode.text);
      if (answer) releaseEpisodeLock(answer.file, answer.text);
      if (late) releaseLateCheckLock(late);
      return [Boolean(answer), Boolean(episode.taken), Boolean(late)];
    };
    assert.deepEqual(free(), [true, true, true]);
    const last = await take(t, ID, await keysFor(t), { deps: { alive: () => true, after: (step) => held.push([step, free()]) } });
    assert.equal(last.ok, true);
    assert.deepEqual(held, ["noted", "written", "unlinked"].map((step) => [step, [false, false, false]]), JSON.stringify(held));
    assert.deepEqual(free(), [true, true, true]);
    t.done();
  });

  for (const [which, hold] of [
    ["answer", (t) => takeAnswerLock(t.ctx, FOLDER, "test")],
    ["episode's", (t) => takeEpisodeLock(lockOf(t.home, FOLDER), "test", () => true)],
    ["late check's", (t) => takeLateCheckLock(t.home, FOLDER, "test", () => true)]
  ]) {
    it(`deletes nothing while the ${which} lock is held`, async () => {
      const t = world();
      const found = kept(t);
      const keys = await keysFor(t);
      mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
      hold(t);
      const last = await take(t, ID, keys, { deps: { alive: () => true } });
      assert.deepEqual(answered(last), [false, "at-work"]);
      asBefore(t, found);
      t.done();
    });
  }

  it("deletes an online-only recording without reading it", async () => {
    const t = world();
    const found = kept(t);
    const deps = { isWhole: (path) => path !== found.original };
    const keys = await keysFor(t, ID, { deps });
    let last;
    const opened = await openedDuring(async () => {
      last = await take(t, ID, keys, { deps });
    });
    assert.deepEqual(answered(last), [true, "deleted"]);
    assert.equal(existsSync(found.original), false);
    assert.deepEqual(ofDropboxFiles(opened), []);
    t.done();
  });

  it("refuses keys that are not the ones look gave: one missing, one more, another video's", async () => {
    const t = world();
    const found = kept(t);
    const other = kept(t, { id: OTHER, name: "2026-10-14 Other (Mac Studio)", file: "Other.mov", text: "another recording" });
    const keys = await keysFor(t);
    for (const wrong of [keys.slice(1), [...keys, "0123456789ab"], await keysFor(t, OTHER), []]) {
      assert.deepEqual(answered(await take(t, ID, wrong)), [false, "changed"]);
    }
    asBefore(t, found);
    assert.ok(existsSync(other.original));
    t.done();
  });

  it("answers no line that is no request of its own, and changes nothing", async () => {
    const t = world();
    const found = kept(t);
    for (const keys of [undefined, "abc", [1]]) {
      const r = await run("take", t, { id: ID, keys });
      assert.deepEqual([r.code, r.out], [1, ""]);
    }
    asBefore(t, found);
    t.done();
  });

  const replaced = (path) => {
    writeFileSync(`${path}.new`, readFileSync(path));
    renameSync(`${path}.new`, path);
  };
  const conflicted = (path) => path.replace(/(\.[^.]*)$/, " (Sallie's laptop's conflicted copy 2026-10-20)$1");
  for (const [why, code, change, options = () => ({})] of [
    ["the file replaced under its name", "changed", (t, f) => replaced(f.original)],
    ["the file swapped for a link", "missing", (t, f) => { renameSync(f.original, `${f.macCopy}.real`); symlinkSync(`${f.macCopy}.real`, f.original); }],
    ["the file made online-only", "changed", () => {}, (t, f) => ({ deps: { isWhole: (path) => path !== f.original } })],
    ["Original files swapped for a link", "missing", (t, f) => { renameSync(dirname(f.original), join(f.folder, "moved")); symlinkSync(join(f.folder, "moved"), dirname(f.original)); }],
    ["Original files swapped for another folder holding the file", "changed", (t, f) => { const dir = dirname(f.original); renameSync(dir, join(f.folder, "moved")); mkdirSync(dir); renameSync(join(f.folder, "moved", FILE), f.original); }],
    ["a new check of the original owed", "uploading", (t) => write(join(pendingFolder(t.home), "original", `${ID}.json`), JSON.stringify({ version: 1, kind: "original", stage: "upload" }))],
    ["Dropbox no longer saying it has it", "not-uploaded", () => {}, () => ({ deps: { uploaded: () => null } })],
    ["a hand-off begun", "at-work", (t) => { mkdirSync(episodeWork(t.home, FOLDER), { recursive: true }); takeEpisodeLock(lockOf(t.home, FOLDER), "test", () => true); }, () => ({ deps: { alive: () => true } })],
    ["the other Mac opening it", "at-work", (t, f) => changed(f, { editing: { by: LAPTOP, since: AT } })],
    ["this Mac's copy gone", "changed", (t, f) => rmSync(f.macCopy)],
    ["Dropbox undoing a change", "not-now", (t, f) => acceptRev(t.home, ID, f.record.rev + 5)],
    ["a conflicted copy of its poster", "not-now", (t, f) => write(conflicted(f.poster))],
    ["a conflicted copy of its recording", "not-now", (t, f) => write(conflicted(f.original))],
    ["a conflicted copy of a record", "not-now", (t, f) => write(conflicted(join(f.folder, "record", "0001.json")))]
  ]) {
    it(`deletes nothing after ${why} between look and take`, async () => {
      const t = world();
      const found = kept(t);
      const keys = await keysFor(t);
      change(t, found);
      const before = filesOf(t.root);
      let last;
      const removed = await removedIn(t, async () => {
        last = await take(t, ID, keys, options(t, found));
      });
      assert.deepEqual(answered(last), [false, code]);
      assert.deepEqual(removed, []);
      assert.deepEqual(filesOf(t.root), before);
      assert.equal(noteOf(t), undefined);
      t.done();
    });
  }

  it("deletes nothing when the video is held as a session by then, and names it by its label", async () => {
    const t = world();
    const found = kept(t, { title: `${MARKER} coaching` });
    const keys = await keysFor(t);
    // As the answer that holds it leaves it: its record, and its poster taken.
    changed(found, { kind: "session", answer: SESSION.answer, session: SESSION.session });
    rmSync(found.poster);
    const last = await take(t, ID, keys);
    assert.deepEqual([...answered(last), last.words], [false, "changed", `The recording of ${LABEL} changed while you were looking. Nothing was deleted. Try again.`]);
    assert.ok(existsSync(found.original));
    t.done();
  });

  it("deletes nothing of a video found in another folder once its locks are held", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    let asked = 0;
    const last = await take(t, ID, keys, { deps: { uploaded: () => (asked++ === 0 && renameSync(found.folder, `${found.folder} renamed`), true) } });
    assert.deepEqual(answered(last), [false, "not-now"]);
    assert.ok(existsSync(join(`${found.folder} renamed`, "Original files", FILE)));
    assert.equal(noteOf(t), undefined);
    t.done();
  });

  // What look and the first asking saw, changed before take holds the episode's lock: everything is asked again once it does.
  for (const [why, code, change, then = true] of [
    ["another run took the episode's lock", "at-work", (t) => takeEpisodeLock(lockOf(t.home, FOLDER), "test", () => true)],
    ["a new check of the original is owed", "uploading", (t) => write(join(pendingFolder(t.home), "original", `${ID}.json`), "{")],
    ["Dropbox stopped saying it has the file", "not-uploaded", () => {}, null]
  ]) {
    it(`deletes nothing when ${why} after the first asking`, async () => {
      const t = world();
      const found = kept(t);
      const keys = await keysFor(t);
      mkdirSync(episodeWork(t.home, FOLDER), { recursive: true });
      let asked = 0;
      const last = await take(t, ID, keys, { deps: { alive: () => true, uploaded: () => (asked++ === 0 ? (change(t), true) : then) } });
      assert.deepEqual(answered(last), [false, code]);
      asBefore(t, found);
      t.done();
    });
  }

  const moveFolder = (f) => renameSync(dirname(f.original), join(f.folder, "moved"));
  for (const [why, change, deps = () => ({})] of [
    ["replaced under its name", (f) => replaced(f.original)],
    ["rewritten at another size", (f) => writeFileSync(f.original, "x")],
    ["made online-only", () => {}, (f, at) => ({ isWhole: (path) => path !== f.original || !at.written })],
    ["in a folder that is a link by then", (f) => { moveFolder(f); symlinkSync(join(f.folder, "moved"), dirname(f.original)); }],
    ["in another folder of that name by then, the very same file", (f) => { moveFolder(f); mkdirSync(dirname(f.original)); linkSync(join(f.folder, "moved", FILE), f.original); }],
    ["in a folder that is gone by then", (f) => moveFolder(f)]
  ]) {
    it(`unlinks nothing when the recording is ${why}, once the record is written`, async () => {
      const t = world();
      const found = kept(t);
      const at = { written: false };
      const given = deps(found, at);
      const keys = await keysFor(t, ID, { deps: given });
      let last;
      const removed = await removedIn(t, async () => {
        last = await take(t, ID, keys, { deps: { ...given, after: (step) => step === "written" && ((at.written = true), change(found)) } });
      });
      assert.deepEqual(answered(last), [false, "failed"]);
      assert.deepEqual(removed, []);
      assert.equal(reread(found).originalDeleted, undefined);
      assert.equal(noteOf(t), undefined);
      t.done();
    });
  }

  it("does not say deleted when the file is still there after the unlink", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    const last = await withUnlink(() => {}, () => take(t, ID, keys));
    assert.deepEqual(answered(last), [false, "failed"]);
    asBefore(t, found);
    t.done();
  });

  // With no copy on this Mac, the sentences she read are the same after a rename: the keys are what tell.
  for (const [what, arrange] of [["with its recording there", () => {}], ["with its recording gone", (f) => rmSync(f.original)]]) {
    it(`deletes nothing after the episode's folder is renamed between look and take, ${what}`, async () => {
      const t = world();
      const found = kept(t);
      rmSync(found.macCopy);
      arrange(found);
      const keys = await keysFor(t);
      renameSync(found.folder, `${found.folder} renamed`);
      let last;
      const removed = await removedIn(t, async () => {
        last = await take(t, ID, keys);
      });
      assert.deepEqual(answered(last), [false, "changed"]);
      assert.deepEqual(removed, []);
      assert.equal(noteOf(t), undefined);
      t.done();
    });
  }

  it("marks a recording that was already gone, and one that goes while it is being deleted", async () => {
    for (const [when, arrange] of [
      ["before the look", (t, f) => ({ first: () => rmSync(f.original), deps: {} })],
      ["after the record is written", (t, f) => ({ first: () => {}, deps: { after: (step) => step === "written" && rmSync(f.original) } })],
      ["with its folder's file between the look at it and the unlink", () => ({ first: () => {}, deps: {}, unlink: true })]
    ]) {
      const t = world();
      const found = kept(t);
      const { first, deps, unlink } = arrange(t, found);
      first();
      const keys = await keysFor(t);
      const go = () => take(t, ID, keys, { deps });
      const last = unlink ? await withUnlink((path, real) => (real(path), real(path)), go) : await go();
      assert.deepEqual(answered(last), [true, "deleted"], when);
      assert.deepEqual(reread(found).originalDeleted, { at: STAMP }, when);
      assert.equal(existsSync(found.poster), false, when);
      t.done();
    }
  });

  it("deletes nothing when the note cannot be written", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    write(deletedNote(t.home), "{ half written");
    const last = await take(t, ID, keys);
    assert.deepEqual([...answered(last), last.words], [false, "failed", "Couldn't delete the recording of Pricing talk. It is still in Dropbox."]);
    assert.equal(reread(found).originalDeleted, undefined);
    assert.ok(existsSync(found.original));
    assert.equal(readFileSync(deletedNote(t.home), "utf8"), "{ half written");
    t.done();
  });

  for (const [code, words, how] of [
    ["CONFLICTED", "changed", (t, f) => ({ after: (step) => step === "noted" && write(conflicted(join(f.folder, "record", "0001.json"))) })],
    ["CHANGED", "changed", (t, f) => ({ after: (step) => step === "noted" && changed(f, {}) })],
    ["NEWER", "failed", () => ({ writeDeleted: thrown("NEWER") })],
    ["FAULT", "failed", () => ({ writeDeleted: thrown("FAULT") })]
  ]) {
    it(`deletes nothing and takes the note back when the record's write says ${code}`, async () => {
      const t = world();
      const found = kept(t);
      const keys = await keysFor(t);
      const last = await take(t, ID, keys, { deps: how(t, found) });
      assert.deepEqual(answered(last), [false, words]);
      // A conflicted copy of the record makes it unreadable: it is taken away to look at what take left.
      rmSync(conflicted(join(found.folder, "record", "0001.json")), { force: true });
      asBefore(t, found);
      assert.ok(logOf(t).some((line) => line.includes(code)), logOf(t).join("\n"));
      t.done();
    });
  }

  it("says partial when the note cannot be taken back after the record's write was refused, and the next run marks the video", SKIP_ROOT, async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    let last;
    try {
      last = await take(t, ID, keys, { deps: { after: (step) => step === "noted" && chmodSync(noteDir(t), 0o500), writeDeleted: thrown("FAULT") } });
    } finally {
      chmodSync(noteDir(t), 0o700);
    }
    assert.deepEqual([...answered(last), last.words], [false, "partial", "The recording of Pricing talk couldn't be deleted and is still in Dropbox. Try again. If it says this again, ask Jason."]);
    assert.ok(noteOf(t), "her wish stays on record");
    assert.equal(reread(found).originalDeleted, undefined);
    assert.ok(existsSync(found.original));
    const { settled, notices } = nextRun(t);
    assert.deepEqual([settled, notices.length], [[ID], 1]);
    assert.ok(reread(found).originalDeleted);
    assert.ok(existsSync(found.original), "the run deletes nothing");
    t.done();
  });

  it("puts the record and the note back when the recording cannot be unlinked", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    const before = reread(found).files;
    const last = await withUnlink(thrown("EPERM"), () => take(t, ID, keys));
    assert.deepEqual(answered(last), [false, "failed"]);
    asBefore(t, found);
    assert.deepEqual(reread(found).files, before);
    t.done();
  });

  it("says partial when the recording cannot be unlinked and the record cannot be written back", SKIP_ROOT, async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    const dir = join(found.folder, "record");
    let last;
    try {
      last = await withUnlink(thrown("EPERM"), () => take(t, ID, keys, { deps: { after: (step) => step === "written" && chmodSync(dir, 0o500) } }));
    } finally {
      chmodSync(dir, 0o700);
    }
    assert.deepEqual(answered(last), [false, "partial"]);
    assert.ok(reread(found).originalDeleted && noteOf(t), "marked and noted");
    assert.ok(existsSync(found.original) && existsSync(found.poster));
    t.done();
  });

  it("says partial when the recording cannot be unlinked and the note cannot be taken back", SKIP_ROOT, async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    let last;
    try {
      last = await withUnlink(thrown("EPERM"), () => take(t, ID, keys, { deps: { after: (step) => step === "written" && chmodSync(noteDir(t), 0o500) } }));
    } finally {
      chmodSync(noteDir(t), 0o700);
    }
    assert.deepEqual(answered(last), [false, "partial"]);
    assert.ok(noteOf(t));
    assert.equal(reread(found).originalDeleted, undefined);
    assert.ok(existsSync(found.original));
    assert.deepEqual(nextRun(t).settled, [ID]);
    t.done();
  });

  it("never says it is still in Dropbox of a recording that was already gone at the look, when nothing could be written", SKIP_ROOT, async () => {
    const unfinished = [false, "unfinished", "That didn't finish. Ask Jason."];
    for (const [shut, deps] of [
      [null, () => ({ writeDeleted: thrown("FAULT") })],
      ["noted", () => ({ writeDeleted: thrown("FAULT") })],
      ["before", () => ({})]
    ]) {
      const t = world();
      const found = kept(t);
      rmSync(found.original);
      const keys = await keysFor(t);
      let last;
      try {
        if (shut === "before") {
          mkdirSync(noteDir(t), { recursive: true });
          chmodSync(noteDir(t), 0o500);
        }
        last = await take(t, ID, keys, { deps: { ...deps(), after: (step) => step === shut && chmodSync(noteDir(t), 0o500) } });
      } finally {
        if (shut) chmodSync(noteDir(t), 0o700);
      }
      assert.deepEqual([...answered(last), last.words], unfinished, `${shut}: ${logOf(t).join("\n")}`);
      t.done();
    }
  });

  it("says deleted when the unlink worked and what is there cannot be looked at after it", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    const real = fs.lstatSync;
    let unlinked = false;
    fs.lstatSync = (path, ...rest) => (unlinked && String(path) === FILE ? thrown("EACCES")() : real(path, ...rest));
    syncBuiltinESMExports();
    let last;
    try {
      last = await withUnlink((path, unlink) => {
        unlink(path);
        unlinked = true;
      }, () => take(t, ID, keys));
    } finally {
      fs.lstatSync = real;
      syncBuiltinESMExports();
    }
    assert.deepEqual(answered(last), [true, "deleted"]);
    assert.ok(reread(found).originalDeleted && noteOf(t), "marked and noted");
    assert.equal(existsSync(found.original), false);
    t.done();
  });

  it("keeps the first mark and note when a recording that came back cannot be unlinked", async () => {
    const t = world();
    const found = kept(t);
    deleted(t, found, { at: AT });
    write(found.original, "the recording, as it was made");
    const note = noteOf(t);
    const keys = await keysFor(t);
    const last = await withUnlink(thrown("EPERM"), () => take(t, ID, keys));
    assert.deepEqual(answered(last), [false, "failed"]);
    assert.deepEqual(reread(found).originalDeleted, { at: AT });
    assert.deepEqual(noteOf(t), note);
    assert.ok(existsSync(found.original));
    t.done();
  });

  it("leaves a poster it cannot take, or that is another file than look saw, and says deleted", SKIP_ROOT, async () => {
    for (const [what, change, undo = () => {}] of [
      ["cannot be taken", (f) => chmodSync(dirname(f.poster), 0o500), (f) => chmodSync(dirname(f.poster), 0o700)],
      ["is another file", (f) => replaced(f.poster)]
    ]) {
      const t = world();
      const found = kept(t);
      const keys = await keysFor(t);
      let last;
      try {
        last = await take(t, ID, keys, { deps: { after: (step) => step === "written" && change(found) } });
      } finally {
        undo(found);
      }
      assert.deepEqual(answered(last), [true, "deleted"], what);
      assert.equal(existsSync(found.original), false, what);
      assert.ok(existsSync(found.poster), what);
      t.done();
    }
  });

  it("takes a conflicted copy of the poster that came after the record was written, and nothing else in poster/", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    const copy = conflicted(found.poster);
    const theirs = join(dirname(found.poster), `${OTHER}.jpg`);
    write(theirs);
    const last = await take(t, ID, keys, { deps: { after: (step) => step === "unlinked" && write(copy) } });
    assert.equal(last.ok, true);
    assert.deepEqual(readdirSync(dirname(found.poster)), [`${OTHER}.jpg`]);
    t.done();
  });

  it("heeds a stop before it writes anything, and none after", async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    const early = await take(t, ID, keys, { deps: ({ signals }) => ({ uploaded: () => (signals.emit("SIGTERM"), true) }) });
    assert.deepEqual([...answered(early), early.words], [false, "stopped", "Stopped. Nothing was left behind."]);
    asBefore(t, found);
    const late = await take(t, ID, keys, { deps: ({ signals }) => ({ after: () => signals.emit("SIGTERM") }) });
    assert.deepEqual(answered(late), [true, "deleted"]);
    assert.equal(existsSync(found.original), false);
    t.done();
  });

  it("leaves an archived video archived", async () => {
    const t = world();
    const found = kept(t, { archived: { at: AT } });
    assert.equal((await take(t, ID, await keysFor(t))).ok, true);
    assert.deepEqual(reread(found).archived, { at: AT });
    t.done();
  });

  it("says nothing of a client in any reply, log line, note or pending of a session", async () => {
    const t = world();
    const found = kept(t, { ...SESSION, name: `2026-10-14 ${MARKER} (Mac Studio)`, file: `${MARKER} call.mov` });
    const keys = await keysFor(t);
    const eperm = await (async () => {
      const real = fs.unlinkSync;
      fs.unlinkSync = (path) => {
        if (String(path).includes(MARKER)) throw Object.assign(new Error(`EPERM: ${found.original}`), { code: "EPERM" });
        return real(path);
      };
      syncBuiltinESMExports();
      try {
        return await run("take", t, { id: ID, keys });
      } finally {
        fs.unlinkSync = real;
        syncBuiltinESMExports();
      }
    })();
    const again = await run("take", t, { id: ID, keys: await keysFor(t) });
    assert.deepEqual([eperm.last.code, again.last.code], ["failed", "deleted"]);
    assert.ok(logOf(t).length > 0, "a line was logged");
    for (const [what, text] of Object.entries({ replies: eperm.out + again.out + eperm.err + again.err, log: logOf(t).join("\n"), note: readFileSync(deletedNote(t.home), "utf8") })) {
      assert.ok(!text.includes(MARKER), `${what}: ${text}`);
    }
    assert.equal(existsSync(join(pendingFolder(t.home), "original", `${ID}.json`)), false);
    t.done();
  });

  it("logs, and goes on, when the Mac's copy cannot be noted as kept", SKIP_ROOT, async () => {
    const t = world();
    const found = kept(t);
    const keys = await keysFor(t);
    let last;
    try {
      last = await take(t, ID, keys, { deps: { after: (step) => step === "written" && chmodSync(noteDir(t), 0o500) } });
    } finally {
      chmodSync(noteDir(t), 0o700);
    }
    assert.deepEqual(answered(last), [true, "deleted"]);
    assert.equal(existsSync(found.original), false);
    assert.equal(readOriginalsNote(t.home).kept[ID], undefined);
    assert.ok(logOf(t).some((line) => line.includes("could not be noted")), logOf(t).join("\n"));
    t.done();
  });

  for (const step of ["noted", "written", "unlinked"]) {
    it(`leaves nothing to put back after a crash once it has ${step}`, async () => {
      const t = world();
      const found = kept(t);
      const keys = await keysFor(t);
      const r = await run("take", t, { id: ID, keys }, { deps: { after: (at) => at === step && thrown("CRASH")() } });
      assert.deepEqual([r.code, r.out], [1, ""]);
      assert.equal(existsSync(found.original), step !== "unlinked");
      const { notices } = nextRun(t);
      assert.ok(reread(found).originalDeleted, "marked");
      assert.ok(noteOf(t), "noted");
      assert.equal(notices.length, step === "unlinked" ? 0 : 1);
      sweepPosters({ episode: { root: t.root, home: t.home } });
      assert.equal(existsSync(found.poster), step !== "unlinked");
      assert.equal(existsSync(found.original), step !== "unlinked", "the run deletes and puts back nothing");
      t.done();
    });
  }
});

describe("dropdelete.js: how the file leaves Dropbox", () => {
  it("unlinks one name, and never trashes, moves, copies, reads or runs anything", () => {
    const source = readFileSync(new URL("../dropdelete.js", import.meta.url), "utf8");
    assert.equal(source.split("unlinkSync(").length - 1, 1);
    for (const never of ["rmSync(", "rmdirSync(", "renameSync(", "cpSync(", "copyFile", "readFileSync(", "createReadStream(", "openSync(", "child_process", "osascript", "/bin/rm"]) {
      assert.ok(!source.includes(never), never);
    }
  });
});

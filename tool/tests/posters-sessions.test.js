// A poster goes when its video becomes a session (plan L3, Task 13; spec 2026-12-16-library-window-design 5.10, question 11). The mark made by `kind … session` deletes
// the poster of the video, of its other versions and of a video whose words matched it, at once; the run's sweep is the catch-all for a mark the branch missed; a mark made
// while a poster was being made leaves none. A poster already made is deleted only when its video is certainly a session (ruling F6), never while Studio is unsure.
// Every world is a made-up root and home (episodes.js), ffmpeg is a stand-in, and the only files taken out of the made-up Dropbox are posters (a spy over rmSync, unlinkSync,
// rmdirSync).
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs, { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join, sep } from "node:path";
import { LOCAL_VERSION, layoutOf, readEpisode, recordFile, recordText } from "../episode.js";
import { linksOf } from "../finish.js";
import { checkPoster, dropPosters, owePoster, posterPath, sweepPosters } from "../posters.js";
import { noteDeleted } from "../deleted-note.js";
import { nameIn } from "../originals.js";
import { editMain } from "../edit.js";
import { readPendingAt } from "../filing.js";
import { episodeFilesFolder, runsFolder } from "../settings.js";
import { LATE_CHECK_MS } from "../dropbox.js";
import { setup, episodeAs } from "./episodes.js";

const STUDIO = "Mac Studio";
const JPEG = "a JPEG of the video";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: STUDIO, on: STUDIO, at: "2026-10-20T08:00:00-05:00", private: "no" };
const MARK = { marked: "2026-10-20T08:00:00-05:00", on: STUDIO, teachings: null, cleared: null };
const VIDEO = { kind: "finished", answer: ANSWERED, label: "Video of 21 Oct, 10:00 (Mac Studio)", local: { on: STUDIO } };
const asSession = { kind: "session", answer: { ...ANSWERED, private: "yes" }, session: MARK };
const ID1 = "e-20261021-b1b1b1";

// A spy over what the files module removes: only the paths taken out of the made-up Dropbox are held, and only while a test is running.
const removed = [];
let watching = true;
const originals = { rmSync: fs.rmSync, unlinkSync: fs.unlinkSync, rmdirSync: fs.rmdirSync };
for (const [name, fn] of Object.entries(originals)) {
  fs[name] = (path, ...rest) => {
    if (watching) removed.push(String(path));
    return fn(path, ...rest);
  };
}
syncBuiltinESMExports();
after(() => {
  Object.assign(fs, originals);
  syncBuiltinESMExports();
});

/** A Mac with ffmpeg stood in; the log and the notices collect in `t.logs` and `t.notices`. */
function world() {
  const t = setup();
  let at = t.now();
  t.at = () => at;
  t.advance = (ms) => {
    at += ms;
  };
  t.logs = [];
  t.spawn = (cmd, args) => {
    writeFileSync(args[args.length - 1], JPEG);
    return { status: 0 };
  };
  t.ctx2 = { home: t.home, root: t.root, machine: STUDIO, now: () => at, isWhole: () => true, agentRunning: () => false, kickstart: () => t.kicks.push("kickstart") };
  return t;
}
/** Close the world: the spy is put down first, since the world's own tidying removes the whole made-up Dropbox. */
const done = (t) => {
  watching = false;
  t.done();
  watching = true;
};
function depsOf(t, over = {}) {
  const said = new Set();
  return {
    episode: { root: t.root, machine: STUDIO, home: t.home, checkout: "/checkout" }, commit: "c709b57",
    log: (line) => t.logs.push(line), notify: (text) => t.notices.push(text), clock: () => t.at(), alive: (pid) => pid === process.pid,
    once: (line) => {
      if (said.has(line)) return;
      said.add(line);
      t.logs.push(line);
    },
    clone: t.ctx.deps.clone, sameDisk: () => true, isWhole: () => true, tools: { ffmpeg: "FFMPEG" }, spawnSync: t.spawn, ...over
  };
}
/** An answered video kept on this Mac, with its own copy in its video/ folder. */
function video(t, id, { record = {}, file = "Talk.mp4" } = {}) {
  const name = `2026-10-21 ${id.slice(-6)} (Mac Studio)`;
  const found = episodeAs(t, { id, name, record: { ...VIDEO, video: { file, bytes: 1, seconds: 30, recorded: "2026-10-22", recordedFrom: "video" }, ...record } });
  mkdirSync(episodeFilesFolder(t.home, name), { recursive: true });
  writeFileSync(join(episodeFilesFolder(t.home, name), file), "the video");
  return found;
}
const pendingOf = (t, found) => readPendingAt(t.home, `poster/${found.record.id}.json`);
const posterOf = (found) => posterPath(found.folder, found.record);
/** A poster put into the made-up Dropbox as a check makes it. */
const posterMade = (t, found) => {
  assert.equal(owePoster(t.ctx2, { folder: found.folder, name: found.name, record: found.record }).owed, true);
  checkPoster(pendingOf(t, found), depsOf(t));
  assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
};
/** A poster file written straight into the folder, with no pending. */
const posterWritten = (found) => {
  mkdirSync(join(found.folder, "poster"), { recursive: true });
  writeFileSync(posterOf(found), JPEG);
};
const rewrite = (found, over) => {
  const next = { ...readEpisode(found.folder).record, rev: 2, ...over };
  writeFileSync(recordFile(found.folder, 2), recordText({ ...next, version: layoutOf(next) }));
};
const run = async (t, ...argv) => {
  const said = [];
  const code = await editMain(argv, { ...t.ctx.deps, say: (line) => said.push(line) });
  return { code, said, text: said.join("\n") };
};
const sweep = (t, over = {}) => sweepPosters({ episode: { root: t.root, machine: STUDIO, home: t.home }, log: (line) => t.logs.push(line), isWhole: () => true, ...over });

describe("a poster goes when its video is marked a session", () => {
  it("kind session deletes the poster at once", async () => {
    const t = world();
    const found = video(t, ID1);
    posterMade(t, found);
    const r = await run(t, "kind", found.record.label, "session", "--private", "yes", "--again");
    assert.equal(r.code, 0, r.text);
    assert.equal(existsSync(posterOf(found)), false);
    assert.equal(pendingOf(t, found), null);
    done(t);
  });

  it("deletes the posters of its other versions and of a video whose words matched it", async () => {
    const t = world();
    const found = video(t, ID1);
    const other = video(t, "e-20261021-c1c1c1", { record: { versionOf: ID1, label: "Video of 21 Oct, 11:00 (Mac Studio)" } });
    const matched = video(t, "e-20261021-d1d1d1", { record: { answer: { ...ANSWERED, match: ID1 }, label: "Video of 21 Oct, 12:00 (Mac Studio)" } });
    const unrelated = video(t, "e-20261021-e1e1e1", { record: { label: "Video of 21 Oct, 13:00 (Mac Studio)" } });
    for (const one of [found, other, matched, unrelated]) posterWritten(one);
    const r = await run(t, "kind", found.record.label, "session", "--private", "yes", "--again");
    assert.equal(r.code, 0, r.text);
    for (const one of [found, other, matched]) assert.equal(existsSync(posterOf(one)), false, one.name);
    assert.equal(readFileSync(posterOf(unrelated), "utf8"), JPEG, "a video of no relation keeps its poster");
    done(t);
  });

  it("a session answered with --version-of a non-session video deletes that video's poster", async () => {
    const t = world();
    const target = video(t, ID1);
    const waiting = episodeAs(t, { id: "e-20261021-f1f1f1", name: "2026-10-21 f1f1f1 (Mac Studio)", record: { version: LOCAL_VERSION, kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null }, label: "Video of 21 Oct, 14:00 (Mac Studio)", local: { on: STUDIO }, video: { file: "Other.mp4", bytes: 1, seconds: 30, recorded: "2026-10-22", recordedFrom: "video" } } });
    mkdirSync(episodeFilesFolder(t.home, waiting.name), { recursive: true });
    writeFileSync(join(episodeFilesFolder(t.home, waiting.name), "Other.mp4"), "the video");
    posterWritten(target);
    const r = await run(t, "kind", waiting.record.label, "session", "--private", "yes", "--version-of", target.record.id);
    assert.equal(r.code, 0, r.text);
    assert.equal(existsSync(posterOf(target)), false);
    done(t);
  });
});

describe("the run's sweep", () => {
  it("a poster left by a session mark the branch missed is gone after any Mac's next run", () => {
    const t = world();
    const found = video(t, ID1);
    posterMade(t, found);
    rewrite(found, asSession);
    const r = sweep(t);
    assert.equal(r.dropped, 1);
    assert.equal(existsSync(posterOf(found)), false);
    assert.equal(pendingOf(t, found), null);
    done(t);
  });

  it("deletes no poster while a folder of Episodes is arriving: only a certain session's goes", () => {
    const t = world();
    const kept = video(t, ID1);
    const session = video(t, "e-20261021-e1e1e1");
    const coming = video(t, "e-20261021-d2d2d2");
    posterWritten(kept);
    posterWritten(session);
    rewrite(session, asSession);
    const arriving = (path) => !path.includes(coming.name);
    const r = sweep(t, { isWhole: arriving });
    assert.equal(readFileSync(posterOf(kept), "utf8"), JPEG, "an unsure poster stays");
    assert.equal(existsSync(posterOf(session)), false, "a certain session's goes");
    assert.equal(r.dropped, 1);
    // A folder that is arriving is skipped, and nothing of it is read or removed.
    posterWritten(coming);
    sweep(t, { isWhole: arriving });
    assert.equal(readFileSync(posterOf(coming), "utf8"), JPEG);
    done(t);
  });

  it("a conflicted copy in poster/ is gone after one run, and the poster beside it stays", () => {
    const t = world();
    const found = video(t, ID1);
    posterMade(t, found);
    const copy = join(found.folder, "poster", `${found.record.id} (Jason's MacBook's conflicted copy 2026-10-21).jpg`);
    writeFileSync(copy, JPEG);
    sweep(t);
    assert.equal(existsSync(copy), false);
    assert.equal(readFileSync(posterOf(found), "utf8"), JPEG);
    done(t);
  });

  it("reads and removes nothing in an episode without a poster/ folder", () => {
    const t = world();
    video(t, ID1);
    const before = removed.length;
    assert.equal(sweep(t).dropped, 0);
    assert.equal(removed.length, before);
    done(t);
  });
});

describe("a session mark made while a poster is being made", () => {
  it("leaves none: no poster, no pending and no work folder", () => {
    const t = world();
    const found = video(t, ID1);
    owePoster(t.ctx2, { folder: found.folder, name: found.name, record: found.record });
    checkPoster(pendingOf(t, found), depsOf(t, { spawnSync: (cmd, args) => {
      t.spawn(cmd, args);
      rewrite(found, asSession);
      return { status: 0 };
    } }));
    assert.equal(existsSync(posterOf(found)), false);
    assert.equal(pendingOf(t, found), null);
    assert.deepEqual(readdirSync(runsFolder(t.home)), []);
    done(t);
  });

  it("the late check never puts back a poster of a video now gated, and deletes it", () => {
    const t = world();
    const found = video(t, ID1);
    posterMade(t, found);
    assert.equal(pendingOf(t, found).owed, false);
    // The poster in Dropbox is cut short, and the video is marked a session before the late check looks.
    writeFileSync(posterOf(found), "short");
    rewrite(found, asSession);
    t.advance(LATE_CHECK_MS);
    checkPoster(pendingOf(t, found), depsOf(t));
    assert.equal(existsSync(posterOf(found)), false, "not put back, and not left short");
    assert.equal(pendingOf(t, found), null);
    assert.deepEqual(readdirSync(runsFolder(t.home)), []);
    done(t);
  });
});

describe("dropPosters", () => {
  it("drops the posters of the record, of each of its versions and of each video matched to any of them", () => {
    const t = world();
    const a = video(t, ID1);
    const b = video(t, "e-20261021-c1c1c1", { record: { versionOf: ID1 } });
    const m = video(t, "e-20261021-d1d1d1", { record: { answer: { ...ANSWERED, match: "e-20261021-c1c1c1" } } });
    for (const one of [a, b, m]) posterWritten(one);
    dropPosters({ home: t.home, log: (line) => t.logs.push(line) }, linksOf(t.root), { folder: a.folder, record: a.record });
    for (const one of [a, b, m]) assert.equal(existsSync(posterOf(one)), false, one.name);
    done(t);
  });
});

describe("a mark whose posters could not be looked for says so, by the label", () => {
  it("logs one line naming the video by its label and no path, and still marks it", async () => {
    const t = world();
    const found = video(t, ID1);
    posterWritten(found);
    // Only once the mark is written is a record file asked of isWhole and refused: the look for the posters of its versions then throws.
    const isWhole = (path) => {
      if (path.endsWith("0002.json")) throw Object.assign(new Error(`boom ${path}`), { code: "EIO" });
      return true;
    };
    const said = [];
    const code = await editMain(["kind", found.record.label, "session", "--private", "yes", "--again"], { ...t.ctx.deps, isWhole, say: (line) => said.push(line) });
    const log = readFileSync(join(t.home, "Library", "Logs", "brimm-video.log"), "utf8");
    const mine = log.split("\n").filter((line) => line.includes("posters of its versions could not be looked for"));
    assert.equal(mine.length, 1, `${log}\n${said.join("\n")}`);
    assert.ok(mine[0].startsWith("Video of 21 Oct"), mine[0]);
    assert.equal(mine[0].includes(t.root), false, "no path");
    assert.equal(mine[0].includes("boom"), false, "nor the error's own words");
    assert.match(mine[0], /\(EIO\)/);
    assert.equal(readEpisode(found.folder).record.kind, "session", `${code}: the mark was written all the same`);
    done(t);
  });
});

describe("what the sweep and the mark take out of Dropbox", () => {
  it("removes nothing in Dropbox but the exact poster files, and a conflicted copy of a poster, when it runs by itself", async () => {
    const t = world();
    const marked = video(t, ID1);
    const swept = video(t, "e-20261021-c1c1c1", { record: { label: "Video of 21 Oct, 11:00 (Mac Studio)", kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null } } });
    const kept = video(t, "e-20261021-d1d1d1", { record: { label: "Video of 21 Oct, 12:00 (Mac Studio)" } });
    for (const one of [marked, swept, kept]) posterWritten(one);
    const copy = (one) => `${one.record.id} (Jason's MacBook's conflicted copy 2026-12-19).jpg`;
    // Files that are not a poster, in every folder a poster may sit beside: none of them may be taken out.
    for (const one of [marked, swept, kept]) {
      writeFileSync(join(one.folder, "poster", "notes.txt"), "mine");
      writeFileSync(join(one.folder, "poster", "ZZCLIENTZZ.key"), "mine");
      writeFileSync(join(one.folder, "poster", copy(one)), "copy");
    }
    // Beside the poster/ folders: a file of the record folder, which nothing here may take out.
    const recordFileOf = join(kept.folder, "record", "0001.json");
    const recordBefore = readFileSync(recordFileOf, "utf8");
    const before = removed.length;
    sweep(t);
    const r = await run(t, "kind", marked.record.label, "session", "--private", "yes", "--again");
    assert.equal(r.code, 0, r.text);
    watching = false;
    const inDropbox = removed.slice(before).filter((path) => path.includes(`${sep}Episodes${sep}`));
    watching = true;
    const expected = [
      posterOf(marked), join(marked.folder, "poster", copy(marked)),
      posterOf(swept), join(swept.folder, "poster", copy(swept)), join(kept.folder, "poster", copy(kept))
    ];
    assert.deepEqual([...new Set(inDropbox)].sort(), expected.sort(), "exactly the posters and conflicted copies of posters that were meant to go");
    assert.equal(existsSync(posterOf(kept)), true, "a poster of a video that is no session is kept");
    assert.equal(readFileSync(recordFileOf, "utf8"), recordBefore);
    for (const one of [marked, swept, kept]) assert.equal(readFileSync(join(one.folder, "poster", "notes.txt"), "utf8"), "mine");
    done(t);
  });
});

describe("L4c: the sweep and a poster a stopped delete left", () => {
  const AT_DELETE = "2026-10-22T10:00:00-05:00";
  /** The ways the delete is known: by the record's mark, by this Mac's note, and, on another Mac, by the mark alone. */
  const MARKS = {
    "by the record": (t, found) => rewrite(found, { originalDeleted: { at: AT_DELETE } }),
    "by the note": (t) => noteDeleted(t.home, ID1, { at: AT_DELETE, rev: 2 })
  };
  const originalOf = (found) => join(found.folder, "Original files", "Talk.mp4");

  it("the sweep takes the poster a stopped delete left, leaves it while the recording is in Original files, and says nothing of a session", () => {
    for (const [how, mark] of Object.entries(MARKS)) {
      const t = world();
      const found = video(t, ID1);
      posterMade(t, found);
      mkdirSync(join(found.folder, "Original files"), { recursive: true });
      writeFileSync(originalOf(found), "the video");
      mark(t, found);
      t.logs = [];
      assert.deepEqual(sweep(t), { dropped: 0 }, how);
      assert.ok(existsSync(posterOf(found)), how);
      // Not one of Studio's removals, so the spy is put down for it.
      watching = false;
      rmSync(originalOf(found));
      watching = true;
      assert.deepEqual(sweep(t), { dropped: 1 }, how);
      assert.equal(existsSync(posterOf(found)), false, how);
      assert.deepEqual(t.logs, [`${nameIn(found.record)}: its poster is taken away from Dropbox: its recording was deleted from Dropbox.`], how);
      done(t);
    }
  });

  it("leaves a poster whose recording was not deleted, or whose place cannot be looked into", () => {
    const t = world();
    const found = video(t, ID1);
    posterMade(t, found);
    assert.deepEqual(sweep(t), { dropped: 0 }, "no file there, and nothing deleted");
    rewrite(found, { originalDeleted: { at: AT_DELETE } });
    // A file where Original files should be: its look fails otherwise than as not there.
    writeFileSync(join(found.folder, "Original files"), "not a folder");
    assert.deepEqual(sweep(t), { dropped: 0 });
    assert.ok(existsSync(posterOf(found)));
    done(t);
  });
});

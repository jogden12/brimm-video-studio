// A run's start and the posters (the final review's I-5 and (h)): the real start of filing.js importEpisodes sweeps the posters of videos that are certainly sessions and owes
// the posters missing; a video dropped meanwhile is imported first, and posters are made one a pass; every poster owed is still made, later in the same run. The world is a
// made-up root, home and drop folder (checks-world.js); ffmpeg is a stand-in that writes a made-up picture and notes the order of things.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readEveryPending } from "../filing.js";
import { posterPath } from "../posters.js";
import { episodeFilesFolder } from "../settings.js";
import { MAC, run, world } from "./checks-world.js";
import { episodeAs, giveWord } from "./episodes.js";

const JPEG = "a JPEG";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: "2026-10-20T08:00:00-05:00", private: "no" };
const VIDEO = { kind: "finished", answer: ANSWERED, local: { on: MAC } };
const WAITING = { kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null }, local: { on: MAC } };
const START = Date.parse("2026-10-21T12:00:00-05:00");

/** An answered video kept on this Mac (`record` over it), with its own copy whole in its video/ folder. */
function video(w, id, record = VIDEO) {
  const name = `2026-10-21 ${id.slice(-6)} (${MAC})`;
  const found = episodeAs(w, { id, name, record: { label: `Video of 21 Oct, ${id.slice(-2)}:00 (${MAC})`, ...record, video: { file: "Talk.mp4", bytes: 1, seconds: 30, recorded: "2026-10-22", recordedFrom: "video" } } });
  mkdirSync(episodeFilesFolder(w.home, name), { recursive: true });
  writeFileSync(join(episodeFilesFolder(w.home, name), "Talk.mp4"), "the video");
  return found;
}
const posterOf = (found) => posterPath(found.folder, found.record);
const putPoster = (found) => {
  mkdirSync(join(found.folder, "poster"), { recursive: true });
  writeFileSync(posterOf(found), JPEG);
};
/** The deps of a run on this world: ffmpeg is a stand-in that notes itself in `order` (and does what `during` says), Jason's word is given. */
function standIn(w, order, { during = () => {}, ...over } = {}) {
  giveWord(w.root, START);
  return {
    tools: { ffmpeg: "FFMPEG" }, isWhole: () => true,
    spawnSync: (cmd, args) => {
      order.push("ffmpeg");
      writeFileSync(args[args.length - 1], JPEG);
      during();
      return { status: 0 };
    },
    ...over
  };
}
const ids = ["e-20261021-a1a1a1", "e-20261021-a2a2a2", "e-20261021-a3a3a3"];

describe("a run's start sweeps and owes posters (the real start, not the units)", () => {
  it("takes away the poster of a video that is certainly gated, owes and makes the posters missing, and imports nothing it was not given", async () => {
    const w = world();
    try {
      const gated = video(w, "e-20261021-b1b1b1", WAITING);
      putPoster(gated);
      const answered = video(w, "e-20261021-b2b2b2");
      const order = [];
      const r = await run(w, START, { ...standIn(w, order), importOne: async () => assert.fail("nothing was waiting") });
      assert.equal(existsSync(posterOf(gated)), false, `the gated poster was taken away: ${r.logs.join("|")}`);
      assert.ok(r.logs.some((line) => line.includes("its poster is taken away from Dropbox")), r.logs.join("|"));
      assert.equal(readFileSync(posterOf(answered), "utf8"), JPEG, "the poster missing was owed, and made in the same run");
      assert.deepEqual(order, ["ffmpeg"]);
      assert.equal(readEveryPending(w.home).filter((p) => p.kind === "poster" && p.owed).length, 0);
    } finally {
      w.done();
    }
  });
});

describe("posters wait for imports, one a pass, and every one owed is still made (I-5)", () => {
  it("imports a dropped video before the first ffmpeg, and one dropped while a poster is made before the next", async () => {
    const w = world();
    try {
      const found = ids.map((id) => video(w, id));
      writeFileSync(join(w.drop, "B.mov"), "b");
      const order = [];
      const r = await run(w, START, {
        ...standIn(w, order, { during: () => { if (!existsSync(join(w.drop, "C.mov"))) writeFileSync(join(w.drop, "C.mov"), "c"); } }),
        importOne: async (name) => {
          order.push(`import ${name}`);
          return { ok: true, name };
        }
      });
      assert.deepEqual(order, ["import B.mov", "ffmpeg", "import C.mov", "ffmpeg", "ffmpeg"], "imports first, and one poster each pass");
      for (const one of found) assert.equal(readFileSync(posterOf(one), "utf8"), JPEG, one.name);
      assert.ok(r.waits.length < 200, "the run ends: no pending is left open for ever");
      assert.deepEqual(readEveryPending(w.home).filter((p) => p.kind === "poster" && p.owed), []);
    } finally {
      w.done();
    }
  });

  it("makes no poster during an import, whatever its timer's passes find due, and makes them all after", async () => {
    const w = world();
    try {
      const found = ids.map((id) => video(w, id));
      writeFileSync(join(w.drop, "B.mov"), "b");
      const order = [];
      let tick = null;
      const r = await run(w, START, {
        ...standIn(w, order),
        every: (fn) => {
          tick = fn;
          return { unref() {} };
        },
        cancel: () => {},
        importOne: async (name) => {
          order.push(`import ${name}`);
          tick();
          tick();
          order.push("import done");
          return { ok: true, name };
        }
      });
      assert.deepEqual(order, ["import B.mov", "import done", "ffmpeg", "ffmpeg", "ffmpeg"], r.logs.join("|"));
      for (const one of found) assert.equal(existsSync(posterOf(one)), true, one.name);
    } finally {
      w.done();
    }
  });

  it("makes every poster owed at the next run when this one ends first (an owed pending written by hand)", async () => {
    const w = world();
    try {
      const found = ids.map((id) => video(w, id));
      const order = [];
      await run(w, START, { ...standIn(w, order), importOne: async () => assert.fail("nothing was waiting") });
      assert.deepEqual(order, ["ffmpeg", "ffmpeg", "ffmpeg"]);
      for (const one of found) assert.equal(existsSync(posterOf(one)), true);
      // A second run owes nothing and makes nothing more.
      const again = [];
      await run(w, START + 3 * 60 * 60 * 1000, { ...standIn(w, again), importOne: async () => assert.fail("nothing was waiting") });
      assert.deepEqual(again, []);
    } finally {
      w.done();
    }
  });
});

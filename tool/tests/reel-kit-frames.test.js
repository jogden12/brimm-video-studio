// Studio's look for stray frames in a finished Reel Kit render (reel-kit-frames.js): a frame of the page at another time, flashed in
// for one frame (RK7's render of 4 Dec 2026: frames 1 and 4 were the page at 82 s). The rule on small gray frames, on made-up frames;
// then the look itself on small videos made with ffmpeg here, as the real one decodes a render. No test runs HyperFrames.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FAR_FRAMES, FRAME_H, FRAME_W, STRAY_APART, STRAY_STILL, checkFrames, momentsSaid, strayFrames } from "../reel-kit-frames.js";

const N = FRAME_W * FRAME_H;

/** Frames as the look reads them, from a list of what each one is: a number (a flat gray), or a function of the pixel's index. */
function frames(list) {
  const buf = Buffer.alloc(list.length * N);
  list.forEach((f, i) => {
    for (let k = 0; k < N; k++) buf[i * N + k] = typeof f === "function" ? f(k) : f;
  });
  return buf;
}
/** A frame of the shot: a gradient, so that frames of two shots differ by far more than a threshold. */
const shot = (base) => (k) => (base + (k % FRAME_W) * 3) & 0xff;
const run = (n, f) => Array.from({ length: n }, () => f);

describe("strayFrames: the rule", () => {
  it("is the rule that found RK7's two frames: apart from both neighbours, the neighbours alike", () => {
    assert.equal(STRAY_APART, 12);
    assert.equal(STRAY_STILL, 6);
    assert.equal(FRAME_W, 32);
    assert.equal(FRAME_H, 56);
  });

  it("finds one frame of another shot between two frames of the same one, in the first second as later", () => {
    const list = run(40, shot(40));
    list[1] = shot(200);
    list[4] = shot(200);
    list[25] = 230;
    assert.deepEqual(strayFrames(frames(list)), [1, 4, 25]);
  });

  it("leaves hard cuts, a card's start and end, fades and a caption popping in alone", () => {
    const list = [...run(10, shot(40)), ...run(10, shot(180)), ...run(10, shot(40))];
    // A fade over five frames: each step under the threshold from the next.
    for (let i = 0; i < 6; i++) list.push((k) => (shot(40)(k) + i * 8) & 0xff);
    // A caption pops in, and stays: a band of the frame, white.
    const caption = (k) => (k >= 20 * FRAME_W && k < 26 * FRAME_W ? 255 : shot(40)(k));
    list.push(...run(4, shot(40)), ...run(6, caption));
    // A card one frame long between two shots is a cut and a cut: its neighbours differ.
    list.push(shot(40), 250, shot(180), shot(180));
    assert.deepEqual(strayFrames(frames(list)), []);
  });

  it("leaves a strobe of two frames a side alone (impact-frame: two negative, two positive, two negative)", () => {
    const neg = (k) => 255 - shot(40)(k);
    const list = [...run(5, shot(40)), neg, neg, shot(40), shot(40), neg, neg, ...run(5, shot(40))];
    assert.deepEqual(strayFrames(frames(list)), []);
  });

  it("says the first or last frame is stray only when it is also a copy of the video a second or more away", () => {
    // The page at a later time, as RK7's frames were: the first and last frames each a copy of a shot far from them.
    const list = [...run(40, shot(40)), ...run(40, shot(200)), ...run(40, shot(40))];
    list[0] = shot(200);
    list[119] = shot(200);
    assert.deepEqual(strayFrames(frames(list)), [0, 119]);
    // A cut on the last frame, or a first frame of its own (Reel Kit's previews end and begin so): like nothing else, so no stray.
    list[0] = 250;
    list[119] = 0;
    assert.deepEqual(strayFrames(frames(list)), []);
    // Like a frame close by, but not a second away: no stray either.
    assert.deepEqual(strayFrames(frames([shot(200), ...run(10, shot(40)), shot(200), ...run(5, shot(40))])), [11]);
    assert.equal(FAR_FRAMES, 30);
  });

  it("never takes the first and last frames for copies of each other (both black, or both the bare ground)", () => {
    const list = [0, ...run(60, shot(40)), ...run(60, shot(120)), 0];
    assert.deepEqual(strayFrames(frames(list)), []);
    // A copy far from both ends still counts.
    list[0] = shot(120);
    assert.deepEqual(strayFrames(frames(list)), [0]);
  });

  it("leaves a layer Reel Kit hides for one frame on a picture cut (post-wall, search-suggest: CUTF) alone, and says it passed it", () => {
    // The wall over the room, the room bare on the cut frame, the wall again on the next framing.
    const wall = (k) => (k < 20 * FRAME_W ? 230 : shot(40)(k));
    const list = [...run(30, wall), shot(40), ...run(30, wall)];
    assert.deepEqual(strayFrames(frames(list)), [30]);
    assert.deepEqual(strayFrames(frames(list), { cuts: [30] }), []);
    // A frame off by one from the cut, as a timeline rounds it, passes too; one further away does not.
    assert.deepEqual(strayFrames(frames(list), { cuts: [29] }), []);
    assert.deepEqual(strayFrames(frames(list), { cuts: [27] }), [30]);
    const passed = [];
    assert.deepEqual(strayFrames(frames(list), { cuts: [31], passed }), []);
    assert.deepEqual(passed, [30]);
  });

  it("says nothing of a video too short to judge, and reads only whole frames", () => {
    assert.deepEqual(strayFrames(frames([shot(40), 250])), []);
    assert.deepEqual(strayFrames(Buffer.alloc(0)), []);
    const list = frames([shot(40), 250, shot(40)]);
    assert.deepEqual(strayFrames(Buffer.concat([list, Buffer.alloc(N - 1)])), [1]);
  });
});

/** ffmpeg on this Mac, to make the small videos: Reel Kit's own decodes the render on a Mac. */
const FFMPEG = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find((p) => spawnSync(p, ["-version"]).status === 0);

/** A small upright video, `n` frames at 30 a second: its luma `lum(N)` per frame (geq's own words), mpeg4 at the best quality. */
function video(dir, name, n, lum) {
  const file = join(dir, name);
  const made = spawnSync(FFMPEG, ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=108x192:r=30:d=${n / 30}`,
    "-vf", `geq=lum='${lum}':cb=128:cr=128`, "-frames:v", String(n), "-c:v", "mpeg4", "-q:v", "1", "-pix_fmt", "yuv420p", file]);
  assert.equal(made.status, 0, String(made.stderr));
  return file;
}

describe("checkFrames: the look at a render", { skip: !FFMPEG && "no ffmpeg on this Mac" }, () => {
  it("decodes the render small and gray and names each stray frame with its time", () => {
    const dir = mkdtempSync(join(tmpdir(), "rk frames-"));
    try {
      // A shot with a gradient, two stray frames in its first second, a hard cut at 40 to another shot, and a white frame at 70.
      const file = video(dir, "render.mp4", 90, "if(eq(N,1)+eq(N,4)+eq(N,70),235,if(lt(N,40),40+X/2,150-X/2))");
      const got = checkFrames(file, { ffmpeg: FFMPEG });
      assert.deepEqual(got, { checked: true, frames: 90, stray: [{ frame: 1, at: 0.033 }, { frame: 4, at: 0.133 }, { frame: 70, at: 2.333 }] });
      // The edit's picture cuts (timeline.json's, in seconds): a frame flagged on one is passed, and said apart.
      assert.deepEqual(checkFrames(file, { ffmpeg: FFMPEG, cuts: [70 / 30] }), { checked: true, frames: 90, stray: [{ frame: 1, at: 0.033 }, { frame: 4, at: 0.133 }], onCuts: [{ frame: 70, at: 2.333 }] });
      const clean = video(dir, "clean.mp4", 60, "if(lt(N,30),40+X/2,150-X/2)");
      assert.deepEqual(checkFrames(clean, { ffmpeg: FFMPEG }), { checked: true, frames: 60, stray: [] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs ffmpeg behind what it is given to run it in, with nothing written", () => {
    const dir = mkdtempSync(join(tmpdir(), "rk frames-"));
    try {
      const file = video(dir, "render.mp4", 30, "40+X/2");
      const log = join(dir, "wrap.log");
      const wrap = join(dir, "wrap");
      writeFileSync(wrap, `#!/bin/sh\nprintf '%s\\n' "$@" > '${log}'\nshift 2\nexec "$@"\n`);
      chmodSync(wrap, 0o755);
      assert.deepEqual(checkFrames(file, { ffmpeg: FFMPEG, wrap: [wrap, "-f", "/the/profile"] }), { checked: true, frames: 30, stray: [] });
      const args = readFileSync(log, "utf8").trim().split("\n");
      assert.deepEqual(args.slice(0, 3), ["-f", "/the/profile", FFMPEG]);
      assert.ok(args.includes("-nostdin") && args.includes(file) && args.at(-1) === "-", args.join(" "));
      assert.ok(args.includes("scale=32:56:flags=area,format=gray"), args.join(" "));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("says it couldn't look, and why, when the render can't be read or ffmpeg isn't there", () => {
    const dir = mkdtempSync(join(tmpdir(), "rk frames-"));
    try {
      const file = join(dir, "render.mp4");
      writeFileSync(file, "A MADE-UP RENDER");
      const bad = checkFrames(file, { ffmpeg: FFMPEG });
      assert.equal(bad.checked, false);
      assert.match(bad.why, /ffmpeg ended 1|could not be read/);
      const none = checkFrames(file, { ffmpeg: join(dir, "no-ffmpeg") });
      assert.equal(none.checked, false);
      assert.match(none.why, /ENOENT/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("momentsSaid: the seconds she is told to watch", () => {
  it("says each moment as a player shows it, once, joined in her words", () => {
    assert.equal(momentsSaid([0.033, 0.133]), "0:00");
    assert.equal(momentsSaid([0.033, 82.4]), "0:00 and 1:22");
    assert.equal(momentsSaid([1, 2, 3.5]), "0:01, 0:02 and 0:03");
    assert.equal(momentsSaid([1, 2, 3, 4, 5, 6, 7]), "0:01, 0:02, 0:03, 0:04, 0:05, and others");
    assert.equal(momentsSaid([]), "");
  });
});

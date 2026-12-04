// Studio's look for stray frames in a finished Reel Kit render (Jason, 4 Dec 2026: "Yes, build it").
//
// RK7's render of 4 Dec 2026 (ce2211-main-v1-v1.mp4) had two frames, 1 and 4, that were each the page at about 82 s: HyperFrames
// captured the wrong time for them, now and then (the render of 3 Dec had none), and Reel Kit's own checks passed it. Its cut was
// clean. The look that found them: every frame decoded small and gray (32 by 56), and a frame is stray when it is far from both
// frames beside it (a mean difference above STRAY_APART, of 255) while those two are close to each other (under STRAY_STILL). That
// is a frame of something else for one frame, and nothing Reel Kit draws on purpose:
//   - a hard cut, a card's start or end: the frames each side of the cut differ, so no frame between alike neighbours;
//   - a fade, a push, a caption popping in: each frame close to the next, or the change stays;
//   - a layer hidden for one frame on a picture cut (post-wall and search-suggest, their CUTF: the wall or the panel sits the cut frame
//     out): the frame is the bare picture between two frames with the layer, so it would be taken for a stray. The edit's picture cuts
//     and reframes (its timeline.json, `cuts`) are known, and a frame flagged within a frame of one is passed, and said apart (onCuts);
//   - impact-frame's strobes are two frames a side (two negative, two positive, two negative), and its stamp holds; blade-slice's
//     flash is a hairline, far under the threshold at this size; live-cursor's flash is a guide line's opacity.
// The first and last frames have one neighbour, and a cut on the last frame (or a first frame of its own) looks the same as a stray
// there: each is judged against the two frames beside it (frame 0 against 1 and 2), and is stray only when it is also a copy (closer
// than STRAY_APART) of a frame FAR_FRAMES or more away, and as far from the other end (so a first and last frame both black are not
// copies of each other), the page at another time, as RK7's were (its frame 1 is 10.4 from frame 2462,
// the page at 82 s; the edge frames of four of Reel Kit's previews that pass the first test are 18.9 or more from every other frame).
// On RK7's two renders it finds frames 1 and 4 of the bad one (each about 47 from its neighbours, which differ by 3 to 4), and
// nothing in the good one, in its cut (public/clean.mp4), nor in any of the 83 videos Reel Kit 1.2.0 ships (fx previews, examples);
// the next highest frame in either render scores 3.5.
//
// What is here:
//   - strayFrames: the rule, on frames already decoded (FRAME_W by FRAME_H, one byte a pixel, one after another);
//   - checkFrames: ffmpeg run on the render (behind `wrap`, the render's own sandbox, when given) to decode it so, and the rule on
//     what it gave: { checked: true, frames, stray: [{ frame, at }] } (`at` in seconds, to the thousandth), or { checked: false, why }
//     when it couldn't look.
import { spawnSync } from "node:child_process";

/** The size each frame is looked at: small enough that grain, a caption's letters and a hairline wash out. */
export const FRAME_W = 32;
export const FRAME_H = 56;
/** How far (mean absolute difference, of 255) a stray frame is from each frame beside it. */
export const STRAY_APART = 12;
/** How close (the same) the two frames beside it are to each other. */
export const STRAY_STILL = 6;
/** How far away (frames) the frame a first or last frame copies must be: a second at 30 a second. */
export const FAR_FRAMES = 30;
/** The most of ffmpeg's output read: about 300,000 frames at this size, close to three hours at 30 a second. */
const MOST_BYTES = 512 * 1024 * 1024;
/** How long ffmpeg may take on a render: it decodes at many times real time. */
const LOOK_MS = 20 * 60 * 1000;

/** The frames of `buf` (FRAME_W by FRAME_H gray, one after another; a partial frame at its end is not read) that are stray: each one far
    from both its neighbours (above STRAY_APART) while they are close to each other (under STRAY_STILL); the first against frames 1 and 2,
    the last against the two before it, and each of those only when it is also closer than STRAY_APART to a frame FAR_FRAMES or more
    away and as far from the other end. Fewer than three frames: none. A frame within a frame of one of `cuts` (frame numbers: the
    edit's picture cuts) is not stray: it is put in `passed`, when given. */
export function strayFrames(buf, { cuts = [], passed = [] } = {}) {
  const size = FRAME_W * FRAME_H;
  const n = Math.floor(buf.length / size);
  if (n < 3) return [];
  const apart = (a, b) => {
    let sum = 0;
    const x = a * size;
    const y = b * size;
    for (let k = 0; k < size; k++) sum += Math.abs(buf[x + k] - buf[y + k]);
    return sum / size;
  };
  const stray = (i, p, q) => apart(i, p) > STRAY_APART && apart(i, q) > STRAY_APART && apart(p, q) < STRAY_STILL;
  const copies = (i) => {
    const other = n - 1 - i;
    for (let j = 0; j < n; j++) if (Math.abs(j - i) >= FAR_FRAMES && Math.abs(j - other) >= FAR_FRAMES && apart(i, j) < STRAY_APART) return true;
    return false;
  };
  const onCut = (i) => cuts.some((c) => Math.abs(c - i) <= 1);
  const found = [];
  for (let i = 0; i < n; i++) {
    const edge = i === 0 || i === n - 1;
    const [p, q] = i === 0 ? [1, 2] : i === n - 1 ? [n - 2, n - 3] : [i - 1, i + 1];
    if (!stray(i, p, q) || (edge && !copies(i))) continue;
    if (onCut(i)) passed.push(i);
    else found.push(i);
  }
  return found;
}

/** Look at the render `file` for stray frames: `ffmpeg` (Reel Kit's own, in a render) decodes every frame small and gray to its output,
    run behind `wrap` when given (the program and its first arguments: `[sandbox-exec, "-f", profile]`), with `env`; `run` is spawnSync
    (a test's). Its frame rate is read from what ffmpeg says of the video. `cuts` are the edit's picture cuts and reframes, in seconds.
    { checked: true, frames, stray: [{ frame, at }], onCuts } (`onCuts` those passed for a cut, only when there are any), or
    { checked: false, why } (why for Jason's log) when ffmpeg could not be run or could not read it. */
export function checkFrames(file, { ffmpeg, wrap = [], env = process.env, run = spawnSync, timeout = LOOK_MS, cuts = [] } = {}) {
  const args = ["-nostdin", "-hide_banner", "-nostats", "-v", "info", "-i", file, "-an", "-sn", "-dn", "-map", "0:v:0",
    "-vf", `scale=${FRAME_W}:${FRAME_H}:flags=area,format=gray`, "-f", "rawvideo", "-pix_fmt", "gray", "-"];
  const [program, ...first] = wrap.length ? wrap : [ffmpeg];
  const ran = run(program, wrap.length ? [...first, ffmpeg, ...args] : args, { env, maxBuffer: MOST_BYTES, timeout, stdio: ["ignore", "pipe", "pipe"] });
  if (ran.error) return { checked: false, why: `ffmpeg could not be run (${ran.error.code || ran.error.message})` };
  const said = String(ran.stderr ?? "");
  if (ran.status !== 0) return { checked: false, why: `ffmpeg ended ${ran.status ?? ran.signal}: ${said.trim().split("\n").slice(-2).join(" ").slice(0, 300)}` };
  const buf = ran.stdout ?? Buffer.alloc(0);
  const frames = Math.floor(buf.length / (FRAME_W * FRAME_H));
  const fps = Number(/Video:.*?, ([0-9.]+) fps/.exec(said)?.[1]);
  if (!frames || !(fps > 0)) return { checked: false, why: "the render could not be read as a video" };
  const at = (frame) => ({ frame, at: Math.round((frame / fps) * 1000) / 1000 });
  const passed = [];
  const stray = strayFrames(buf, { cuts: cuts.filter((c) => Number.isFinite(c) && c >= 0).map((c) => Math.round(c * fps)), passed }).map(at);
  return { checked: true, frames, stray, ...(passed.length ? { onCuts: passed.map(at) } : {}) };
}

/** The moments `seconds` (a render's flagged seconds) in her words: each as a player shows it (m:ss, a moment's second, each said once),
    the first five, joined "a, b and c" (", and others" after the fifth). */
export function momentsSaid(seconds) {
  const shown = [...new Set((Array.isArray(seconds) ? seconds : []).filter((s) => Number.isFinite(s) && s >= 0).map((s) => {
    const whole = Math.floor(s);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }))];
  const said = shown.slice(0, 5);
  if (shown.length > 5) return `${said.join(", ")}, and others`;
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : (said[0] ?? "");
}

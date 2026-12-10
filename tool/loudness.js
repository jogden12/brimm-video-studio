// How loud a recording is, 20 ms at a time, read from the import's own 16 kHz mono 16-bit .wav (lib.js ffmpegArgs writes it):
// the level its pauses are found at, and the gaps between words that a cut is moved into (spec 2026-12-10, rough-cut joins).
// The transcriber's word times are off by a tenth to a third of a second, so a cut placed by them alone can fall while she is
// still speaking. The sound itself says where the gaps are.
// Nothing here touches a disk or runs a program: it is given the .wav's bytes, so all of it is tested with made-up sound.

/** How long a frame is, in seconds. */
export const FRAME = 0.02;
/** The level the pauses were found at before the recording's own was measured, and still are when it cannot be. */
export const DEFAULT_LEVEL = -35;
/** The pauses are found this far below the recording's median frame, held between the two levels after it. */
const BELOW_MEDIAN = 12;
const LOWEST_LEVEL = -55;
const HIGHEST_LEVEL = -35;
/** A frame with no sound at all, which would be minus infinity. */
const SILENT_FRAME = -120;
/** How far an edge in speech is moved, at most, to find a gap between words: the listening test of 10 December used this. */
const FARTHEST = 0.5;
/** A kept range is never left shorter than this by moving its edges: a piece this short between two cuts plays as a stray
    syllable. One that was shorter already is not made shorter. */
const SHORTEST_KEPT = 0.5;

const RATE = 16000;
const PER_FRAME = Math.round(RATE * FRAME);
/** A time in seconds, to the millisecond. */
const ms = (t) => Math.round(t * 1000) / 1000;

/** How loud each 20 ms frame of a .wav is, in dBFS (0 is the loudest a sample can be), from its bytes. Only the .wav ffmpegArgs
    writes is read: 16 kHz, one channel, 16-bit samples. ffmpeg puts a LIST chunk before the sound, so the chunks are walked to
    find it. A part frame at the end is left out. Anything else, or nothing, gives no frames. */
export function framesOf(bytes) {
  if (!bytes || bytes.length < 12 || bytes.toString("latin1", 0, 4) !== "RIFF" || bytes.toString("latin1", 8, 12) !== "WAVE") return [];
  let format = null;
  let data = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = bytes.toString("latin1", at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      format = { kind: bytes.readUInt16LE(body), channels: bytes.readUInt16LE(body + 2), rate: bytes.readUInt32LE(body + 4), bits: bytes.readUInt16LE(body + 14) };
    } else if (id === "data") {
      // A .wav that was still being written says its sound is longer than it is: what is there is read.
      data = [body, Math.min(bytes.length, body + size)];
      break;
    }
    at = body + size + (size % 2);
  }
  if (!format || !data || format.kind !== 1 || format.channels !== 1 || format.rate !== RATE || format.bits !== 16) return [];
  const [from, to] = data;
  const count = Math.floor((to - from) / 2 / PER_FRAME);
  const frames = new Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    const start = from + f * PER_FRAME * 2;
    for (let i = 0; i < PER_FRAME; i++) {
      const v = bytes.readInt16LE(start + i * 2);
      sum += v * v;
    }
    const rms = Math.sqrt(sum / PER_FRAME);
    frames[f] = rms > 0 ? Math.max(SILENT_FRAME, 20 * Math.log10(rms / 32768)) : SILENT_FRAME;
  }
  return frames;
}

/** The level, in whole dB, below which a recording is quiet: its median frame less 12 dB, held between -55 and -35 dB. A fixed
    -35 dB sat 2 dB below the median frame of the recording of 22 October, and most of the "pauses" found at it held soft speech.
    With no frames it is DEFAULT_LEVEL. */
export function pauseLevel(frames) {
  if (!Array.isArray(frames) || !frames.length) return DEFAULT_LEVEL;
  const sorted = [...frames].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(Math.min(HIGHEST_LEVEL, Math.max(LOWEST_LEVEL, median - BELOW_MEDIAN)));
}

/** One edge of a cut, at `t` seconds of the video, moved into a gap between words. `sound` is {frames, level, shift}: the
    frames framesOf gave, the level below which a frame is quiet, and how many seconds after the picture the sound starts.
    Before the sound starts and after it ends is quiet: there is nothing to hear there. `side` is "end" for the end of a kept
    range (the cut comes after it) and "start" for its start (the cut comes before it).
    An edge that sits in speech is moved into the kept side, back for an end and forward for a start, to the nearest quiet
    frame, at most half a second away; with none that near it stays where it is. Then, in the gap it is in, it keeps as much of
    the quiet beside the kept words as `keep` allows: `keep` seconds after the words before an end, or before the words after a
    start, or the whole gap when that is shorter. Quiet is looked for only from `lo` to `hi`, and the edge is never put outside
    them. With no frames it stays where it is. */
export function edgeInGap(t, side, sound, { keep, lo = 0, hi = Infinity }) {
  const frames = sound && Array.isArray(sound.frames) ? sound.frames : [];
  if (!frames.length) return t;
  const { level, shift = 0 } = sound;
  // The frames are on the sound's clock, and the first that can be reached is the one at the start of the video.
  const first = Math.floor(-shift / FRAME);
  const quiet = (k) => k < 0 || k >= frames.length || frames[k] < level;
  const startOf = (k) => k * FRAME + shift;
  const within = (k) => k >= first && startOf(k + 1) > lo && startOf(k) < hi;
  const at = Math.floor((t - shift) / FRAME + 1e-9);
  let q = at;
  if (!quiet(at)) {
    const step = side === "end" ? -1 : 1;
    const reach = Math.round(FARTHEST / FRAME);
    q = null;
    for (let k = at + step; Math.abs(k - at) <= reach && within(k); k += step) {
      if (quiet(k)) {
        q = k;
        break;
      }
    }
    if (q === null) return t;
  }
  let a = q;
  while (a - 1 >= first && quiet(a - 1)) a -= 1;
  let b = q;
  while (b + 1 < frames.length && quiet(b + 1)) b += 1;
  const gapStart = startOf(a);
  const gapEnd = b + 1 >= frames.length ? Infinity : startOf(b + 1);
  const placed = side === "end" ? Math.min(gapEnd, gapStart + keep) : Math.max(gapStart, gapEnd - keep);
  const held = Math.min(hi, Math.max(lo, placed));
  return Number.isFinite(held) ? held : t;
}

/** The ranges of a plan (cuts.js rangesOf) with each edge between a kept range and a cut moved into a gap between words, as
    edgeInGap moves it, `keep` seconds of quiet kept beside the kept words. The start of the recording and its end stay, and
    so does an edge between two cuts. An edge never passes the far edge of either range beside it. A move that would leave a
    kept range shorter than half a second (or shorter than it was, when it was shorter already), or a cut shorter than a frame,
    is not made: both edges of that range stay where they were. With no sound to go by the ranges come back as they were. */
export function edgesInGaps(ranges, sound, keep) {
  if (!sound || !Array.isArray(sound.frames) || !sound.frames.length || ranges.length < 2) return ranges;
  const was = ranges.map((r, k) => (k ? r.start : null)).slice(1);
  const moved = was.map((t, k) => {
    const [before, after] = [ranges[k], ranges[k + 1]];
    if (before.keep === after.keep) return t;
    return ms(edgeInGap(t, before.keep ? "end" : "start", sound, { keep, lo: before.start + FRAME, hi: after.end - FRAME }));
  });
  const startOf = (k) => (k ? moved[k - 1] : ranges[0].start);
  const endOf = (k) => (k < moved.length ? moved[k] : ranges[k].end);
  const short = (k) => {
    const r = ranges[k];
    const length = endOf(k) - startOf(k);
    return r.keep ? length < Math.min(SHORTEST_KEPT, r.end - r.start) - 1e-9 : length < Math.min(FRAME, r.end - r.start) - 1e-9;
  };
  // Putting an edge back can leave the range on its other side too short, so this goes on until no edge is put back.
  for (let again = true; again;) {
    again = false;
    ranges.forEach((r, k) => {
      if (!short(k)) return;
      for (const e of [k - 1, k]) {
        if (e >= 0 && e < moved.length && moved[e] !== was[e]) {
          moved[e] = was[e];
          again = true;
        }
      }
    });
  }
  return ranges.map((r, k) => ({ ...r, start: startOf(k), end: endOf(k) }));
}

/** What a cut plan keeps of its recording's sound, so that a plan changed later, perhaps on the other Mac with no sound file,
    has its edges moved into the same gaps between words as the rules' own plan (notes.js applyDecisions): {shift, frames,
    quiet}, where `shift` is how many seconds after the picture the sound starts, `frames` how many frames there are, and
    `quiet` each run of quiet frames as [first, after], frames counted from 0. `sound` is {frames, level, shift}, as
    edgeInGap is given it. With no frames to go by it is null. */
export function gapsOf(sound) {
  const frames = sound && Array.isArray(sound.frames) ? sound.frames : [];
  if (!frames.length) return null;
  const quiet = [];
  frames.forEach((db, k) => {
    if (!(db < sound.level)) return;
    const last = quiet[quiet.length - 1];
    if (last && last[1] === k) last[1] = k + 1;
    else quiet.push([k, k + 1]);
  });
  return { shift: sound.shift || 0, frames: frames.length, quiet };
}

/** The sound that gaps a plan keeps (gapsOf) stand for, as edgeInGap and edgesInGaps are given it: every edge is moved as the
    sound they were made from moves it. Gaps that are missing or cannot be read give null, and the edges then stay where the
    words' times put them. */
export function soundOfGaps(gaps) {
  if (!gaps || typeof gaps !== "object") return null;
  const { shift, frames, quiet } = gaps;
  const whole = (n) => Number.isInteger(n) && n >= 0 && n <= frames;
  if (!Number.isFinite(shift) || !Number.isInteger(frames) || frames < 1 || !Array.isArray(quiet)) return null;
  if (!quiet.every((run) => Array.isArray(run) && run.length === 2 && whole(run[0]) && whole(run[1]) && run[0] < run[1])) return null;
  // A quiet frame is put as far below the level as a frame of speech is above it.
  const made = new Array(frames).fill(0);
  for (const [first, after] of quiet) made.fill(-120, first, after);
  return { frames: made, level: -60, shift };
}

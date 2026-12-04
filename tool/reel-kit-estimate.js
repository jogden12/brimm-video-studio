// How long a Reel Kit edit takes, by Studio's own sum, so that her chat can say it before an edit starts and while it is made.
//
// Each mode: a fixed part and a part per second of video, with the cutout (HyperFrames' background removal, which runs whenever anything
// goes behind her head) as its own term. Hi-fi's numbers are RK7's, the first real hi-fi edit (Mac Studio, 4 Dec 2026: a 44-second
// upright clip, one card, 18.5 minutes from start to storyboard, 7.6 of them the cutout on the CPU, which runs on CoreML since #94). Lo-fi's and showcase's are rough,
// from what Reel Kit's mode files say each builds (lo-fi: no cards; showcase: 4 to 8 effect agents and much denser sound), until each
// has a timed run: `timed` says which are measured. docs/memory/decisions.md has the timings and the reasoning.

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A render's seconds for each second of video, in every mode: RK7's 7.35 minutes for 44 seconds (the full video and its phone copy). */
export const RENDER_PER_SECOND = 10;

/** The minutes a render of `seconds` of video takes, unrounded. */
export const renderMinutes = (seconds) => (RENDER_PER_SECOND * seconds) / 60;

/** The cutout's seconds for each second of video on CoreML, which its profile allows since #94: 5.0 to 5.3 measured under the profile
    (Mac Studio, 4 Dec 2026, a 20-second clip), counted as 6. Counted on the whole part's length, which the cut only shortens. */
export const CUTOUT_PER_SECOND = 6;
/** The same on the CPU, where the cutout falls back when CoreML can't start: about 12, as RK7 measured it (7.6 minutes; Jason, 4 Dec
    2026). Not counted in the estimate; the cutout's limit (reel-kit-hf.js CUTOUT_MS_PER_SECOND) is set above it. */
export const CUTOUT_CPU_PER_SECOND = 12;

/** Each mode's fixed minutes, its seconds for each second of video (the cutout aside), whether a real run timed it, and each step's
    share of the time without the cutout (the cutout falls in the cut step). */
export const MODEL = Object.freeze({
  hifi: Object.freeze({ fixed: 8, perSecond: 4, timed: true, shares: Object.freeze({ intake: 0.04, cut: 0.23, beats: 0.11, build: 0.45, sound: 0.07, storyboard: 0.1 }) }),
  lofi: Object.freeze({ fixed: 6, perSecond: 4, timed: false, shares: Object.freeze({ intake: 0.05, cut: 0.3, beats: 0.14, build: 0.29, sound: 0.08, storyboard: 0.14 }) }),
  showcase: Object.freeze({ fixed: 12, perSecond: 12, timed: false, shares: Object.freeze({ intake: 0.02, cut: 0.12, beats: 0.06, build: 0.65, sound: 0.1, storyboard: 0.05 }) })
});

const modelOf = (mode) => {
  if (!Object.hasOwn(MODEL, mode)) throw new Error(`reel-kit-estimate: ${JSON.stringify(mode)} is not a mode`);
  return MODEL[mode];
};

/** Whether the mode's numbers come from a timed run. */
export const timed = (mode) => modelOf(mode).timed;

const withoutCutout = (mode, seconds) => modelOf(mode).fixed + (modelOf(mode).perSecond * seconds) / 60;
const cutoutOf = (seconds) => (CUTOUT_PER_SECOND * seconds) / 60;

/** The minutes a first edit of `seconds` of video takes in `mode`, unrounded; the cutout counted unless `cutout` is false. */
export function editMinutes(mode, seconds, { cutout = true } = {}) {
  return withoutCutout(mode, seconds) + (cutout ? cutoutOf(seconds) : 0);
}

/** Minutes as she is told them: to the nearest 5, at least 5. */
export const aboutMinutes = (minutes) => Math.max(5, Math.round(minutes / 5) * 5);

/** An hour or more, to the nearest half hour (review of #91, finding 3: a long main video's edit is hours, never "about 150 minutes"). */
function hoursSaid(minutes) {
  const halves = Math.round(minutes / 30) / 2;
  const whole = Math.floor(halves);
  if (halves === whole) return `about ${whole} hour${whole === 1 ? "" : "s"}`;
  return `about ${whole} and a half hours`;
}

/** An edit's time as she is told it: to the nearest 5 minutes (at least 5) under an hour, else in hours to the nearest half hour. */
export function timeSaid(minutes) {
  const n = aboutMinutes(minutes);
  return n < 60 ? `about ${n} minutes` : hoursSaid(minutes);
}

/** The minutes left as she is told them: whole (at least 1) under 10, else to the nearest 5, and in hours from an hour. */
export function leftSaid(minutes) {
  const n = minutes < 10 ? Math.max(1, Math.ceil(minutes)) : Math.round(minutes / 5) * 5;
  if (n >= 60) return hoursSaid(minutes);
  return `about ${n} minute${n === 1 ? "" : "s"}`;
}

/** A video's length as she is told it: to the nearest 5 seconds under a minute (at least 5), else to the nearest half minute. */
export function lengthSaid(seconds) {
  const fives = Math.max(5, Math.round(seconds / 5) * 5);
  if (fives < 60) return `about ${fives} seconds`;
  const halves = Math.round(seconds / 30) / 2;
  const whole = Math.floor(halves);
  if (halves === whole) return `about ${whole} minute${whole === 1 ? "" : "s"}`;
  return `about ${whole} and a half minutes`;
}

/** Where an edit stands against its estimate: `total` minutes, `left` (never below 0) and `late`, once `elapsed` minutes have passed the
    share of the steps up to and including `step` (a step it doesn't know is taken as the first). A run that carried on at the step `from`
    counts its `elapsed` from there: the steps before it are done (review of #91, finding 4). */
export function progressOf({ mode, seconds, cutout = true, step, elapsed, from }) {
  const { shares } = modelOf(mode);
  const steps = Object.keys(shares);
  const at = Math.max(0, steps.indexOf(step));
  const base = withoutCutout(mode, seconds);
  const extra = cutout ? cutoutOf(seconds) : 0;
  const upTo = (n) => base * steps.slice(0, n).reduce((sum, s) => sum + shares[s], 0) + (n > steps.indexOf("cut") ? extra : 0);
  const begun = Math.min(at, Math.max(0, steps.indexOf(from)));
  const done = upTo(begun);
  const total = base + extra;
  return { total, left: Math.max(0, total - done - elapsed), late: elapsed > upTo(at + 1) - done };
}

/** The seconds of the part `key` of the episode with `record`: the main video's recording, a Reel's end less its start; null when it
    can't be read. */
export function secondsOf(record, key) {
  if (!isObject(record)) return null;
  const good = (n) => (Number.isFinite(n) && n > 0 ? n : null);
  if (key === "main") return good(record.video?.seconds);
  const n = Number(/^reel ([1-9]\d*)$/.exec(key ?? "")?.[1]);
  const reel = (Array.isArray(record.reels) ? record.reels : []).find((r) => isObject(r) && r.n === n);
  return reel ? good(reel.to - reel.from) : null;
}

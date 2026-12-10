// The check of an edit's joins (spec 2026-12-10, rough-cut joins, goal 1). The app's agent cuts the main video its own way, and a listening
// test of 10 December found its joins cut while she was still speaking, and left pieces of the recording of 0.15 s between two cuts that play
// as a stray syllable. The project's notes give the agent the rules (project.js CUTTING_RULE), and this checks what it did: it reads where
// the main video's page puts pieces of the recording (on-timeline.js recordingPlacements) and how loud the recording is (loudness.js), and
// names each piece kept between two cuts that is shorter than half a second, and each join with speech within 60 ms of one of its edges.
// The hand-off says what it found as a note, at the times she sees on the edit's timeline in HyperFrames, and goes ahead whatever it found
// (finish.js).
//
// Pure but for checkJoins, which reads the project's page, has ffmpeg take the sound of the project's recording into the run's own folder,
// and reads it back. It never writes into the project.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ffmpegArgs } from "./lib.js";
import { FRAME, framesOf, pauseLevel } from "./loudness.js";
import { RECORDING, recordingPlacementsIn } from "./on-timeline.js";
import { stamp } from "./shared/text.js";

/** A piece of the recording kept between two cuts and shorter than this plays as a stray syllable: the listening test left such pieces out. */
export const SHORTEST_PIECE = 0.5;
/** A join cuts while she is speaking when the sound is loud this near one of its edges, on either side. */
export const NEAR_EDGE = 0.06;
/** Two placements that meet within this, on the recording's clock, are one piece: the app splits a clip where a graphic goes in, and that
    cuts nothing. So are two that overlap, to within this: the picture and the sound of a stretch, or sound that runs past its picture or
    starts before it. An edge this near the start or the end of the recording cuts nothing either. */
const MEETS = 0.01;
/** How many times of each kind the note names, at most. */
const NAMED_MOST = 8;

/** A time in seconds, to the millisecond. */
const ms = (t) => Math.round(t * 1000) / 1000;

/** The pieces of the recording an edit keeps, in the order the timeline plays them, each { start, end, timeline }: where it starts and
    ends on the recording's clock, and where it starts on the edit's timeline, which is where its first placement starts. Each placement
    shows the recording from its in-point for duration × rate seconds of it, and a placement that starts within the piece before it on the
    timeline, or where that piece ended, in the recording, is the same piece, which then ends where the later of the two ends. */
export function piecesOf(placements) {
  const sorted = (Array.isArray(placements) ? placements : []).map((p, i) => ({ p, i })).sort((a, b) => a.p.start - b.p.start || a.i - b.i).map(({ p }) => p);
  const pieces = [];
  for (const p of sorted) {
    const piece = { start: ms(p.mediaStart), end: ms(p.mediaStart + p.duration * p.rate), timeline: ms(p.start) };
    const last = pieces[pieces.length - 1];
    if (last && piece.start >= last.start - MEETS && piece.start <= last.end + MEETS) last.end = Math.max(last.end, piece.end);
    else pieces.push(piece);
  }
  return pieces;
}

/** What is wrong with the joins of an edit, by the sound: { short, speaking }. `placements` are on-timeline.js recordingPlacements', and
    `sound` is { frames, level, shift } (loudness.js): a frame at or above the level is loud, and the frames start `shift` seconds after the
    picture. Before the sound starts and after it ends is quiet.
    - `short` is each piece kept between two cuts that is shorter than half a second, { start, end, timeline }: where it starts and ends on
      the recording's clock, and where it starts on the edit's timeline. A cut is a join to another piece, or the recording left out before
      the first piece or after the last; nothing is cut before a piece that starts the recording.
    - `speaking` is each join with a loud frame within 60 ms of one of its edges, on either side: { at, from, to, timeline }, where the
      piece before it ends (`from`) and the piece after it starts (`to`), on the recording's clock, `at` the edge that is in speech, the end
      when both are, and `timeline` where the join is on the edit's timeline, which is where the piece after it starts.
    With no frames, or fewer than two pieces, nothing is named. */
export function joinFaults(placements, sound) {
  const none = { short: [], speaking: [] };
  const frames = sound && Array.isArray(sound.frames) ? sound.frames : [];
  const pieces = piecesOf(placements);
  if (!frames.length || pieces.length < 2) return none;
  const { level, shift = 0 } = sound;
  const startOf = (k) => k * FRAME + shift;
  /** Is the sound loud within NEAR_EDGE of `t`? Only the frames that reach into that stretch are looked at. */
  const loud = (t) => {
    const from = Math.max(0, Math.floor((t - NEAR_EDGE - shift) / FRAME));
    const to = Math.min(frames.length - 1, Math.floor((t + NEAR_EDGE - shift) / FRAME));
    for (let k = from; k <= to; k++) if (startOf(k) < t + NEAR_EDGE - 1e-9 && startOf(k + 1) > t - NEAR_EDGE + 1e-9 && frames[k] >= level) return true;
    return false;
  };
  const length = startOf(frames.length);
  const short = pieces.filter((piece, i) => {
    const before = i > 0 || piece.start > MEETS;
    const after = i < pieces.length - 1 || piece.end < length - MEETS;
    return before && after && piece.end - piece.start < SHORTEST_PIECE - 1e-9;
  });
  const speaking = [];
  for (let i = 0; i + 1 < pieces.length; i++) {
    const [from, to] = [pieces[i].end, pieces[i + 1].start];
    const ends = loud(from);
    if (ends || loud(to)) speaking.push({ at: ends ? from : to, from, to, timeline: pieces[i + 1].timeline });
  }
  return { short: short.map(({ start, end, timeline }) => ({ start, end, timeline })), speaking };
}

/** Times as words: "7:46", "7:46 and 9:09", and so on, each m:ss once, at most NAMED_MOST of them, then how many more. */
function timesText(times) {
  // Two faults in the same second of the edit, as the joins either side of a short piece, are one place to listen to: it is named once.
  const places = [...new Set(times.map(stamp))];
  const shown = places.slice(0, NAMED_MOST);
  const more = places.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown.join("");
}

/** What the hand-off says of joinFaults' answer, in one note, or "" when nothing was found. Times are on the edit's timeline, as m:ss, as
    she sees them in HyperFrames: once anything is cut, a time of the recording is somewhere else in the edit. */
export function joinsNote(found) {
  const speaking = found && Array.isArray(found.speaking) ? found.speaking : [];
  const short = found && Array.isArray(found.short) ? found.short : [];
  if (!speaking.length && !short.length) return "";
  const said = [];
  if (speaking.length) said.push(`${speaking.length} ${speaking.length === 1 ? "join cuts" : "joins cut"} while she is speaking, at ${timesText(speaking.map((j) => j.timeline))} in the edit`);
  if (short.length) said.push(`${short.length} ${short.length === 1 ? "piece of the recording shorter than half a second is" : "pieces of the recording shorter than half a second are"} kept between two cuts, at ${timesText(short.map((p) => p.timeline))} in the edit, and can play as a stray syllable`);
  return `A check of the main video's edit: ${said.join("; ")}. Listen to ${speaking.length + short.length === 1 ? "it" : "them"} in HyperFrames.`;
}

/** The check of the edit of the project in the folder `dir`: joinsNote of what its page and its recording show, or "" when there is nothing
    to say or the check cannot be made (no page, a page with no join, no recording, a sound ffmpeg cannot take or that is not the .wav it
    writes). ffmpeg writes the recording's sound into the run's own folder `work`, as `run` runs `tools.ffmpeg`, and it is deleted once read.
    It never throws. The recording is the working copy, whose sound starts with its picture (workcopy.js), so there is no shift. */
export async function checkJoins({ dir, work, run, tools }) {
  const wav = join(work, "joins.wav");
  try {
    const placements = recordingPlacementsIn(dir);
    if (piecesOf(placements).length < 2) return "";
    const recording = join(dir, RECORDING);
    if (!existsSync(recording)) return "";
    const ended = await run(tools.ffmpeg, ffmpegArgs(recording, wav));
    if (!ended || ended.code !== 0 || !existsSync(wav)) return "";
    const frames = framesOf(readFileSync(wav));
    if (!frames.length) return "";
    return joinsNote(joinFaults(placements, { frames, level: pauseLevel(frames), shift: 0 }));
  } catch (e) {
    return "";
  } finally {
    try {
      rmSync(wav, { force: true });
    } catch (e) {
      // The run's own folder is cleared when the run ends.
    }
  }
}

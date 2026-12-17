// The made-up world the library's tests and its timing share (edit-library.test.js, library-timing.js): many videos in one made-up root, in a
// spread of the stages the library lists, on this Mac on the light import (as guide-world.js depsOf; without it `guide` only refuses,
// edit.js guideCommand). Each record is written through episodes.js episodeAs, and each recording is stood in by a small file. Nothing here
// touches the real home, Downloads, Dropbox or a program: the root and the home are episodes.js setup's temporary folder.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { editMain } from "../edit.js";
import { PIN } from "../hyperframes.js";
import { projectName } from "../project.js";
import { episodeWork } from "../settings.js";
import { episodeAs } from "./episodes.js";

/** The stages the made-up videos are spread over, in the order they are written, so that a plan is written before the footage that is a part
    of it. */
export const STAGES = ["waiting", "read", "named", "hyperframes", "handed", "session", "plan", "part", "left", "archived"];

const MAC = "Mac Studio";
const AT = "2026-10-20T08:00:00-05:00";
const ANSWERED = { state: "answered", guess: null, seen: "", came: "camera", by: MAC, on: MAC, at: AT, private: "no" };
const READ = (kind) => ({ kind, model: "m", at: "2026-10-20T08:05:00-05:00", on: MAC, account: "a", outcome: "read" });
const OFFERS = { spellings: [], answered: { reading: "2026-10-20T08:05:00-05:00", at: "2026-10-20T08:06:00-05:00", on: MAC, applied: [], left: [] } };

/** The day of the i-th video, from 1 to 20 October (the made-up clock is at 15:00 on the 20th), and its minute of 09:00 to 09:59 that day. */
const dayOf = (i) => String(1 + (i % 20)).padStart(2, "0");
const minuteOf = (i) => String(Math.floor(i / 20) % 60).padStart(2, "0");
/** The i-th video's id: its day, and a short id of its own. */
export const idOf = (i) => `e-202610${dayOf(i)}-${(0xa00000 + i).toString(16)}`;

/** The i-th video's record, in its stage, over the import's first record (episodes.js episodeAs). `plan` is the id of the plan a part is
    footage for. */
function recordOf(i, stage, plan) {
  const day = `2026-10-${dayOf(i)}`;
  const at = `${day}T09:${minuteOf(i)}:00-05:00`;
  const text = `Talk ${i + 1}`;
  const label = `Video of ${Number(dayOf(i))} Oct, 09:${minuteOf(i)} (${MAC})`;
  const video = { file: `${text}.mp4`, bytes: 12, seconds: 60 + i, recorded: day, recordedFrom: "video" };
  const base = { video, imported: { on: MAC, at } };
  const answered = { ...base, answer: ANSWERED, offers: OFFERS, name: { text, placeholder: false } };
  switch (stage) {
    case "waiting":
      return { ...base, kind: null, answer: { state: "needs your answer", guess: "raw", seen: "wide, 2:00", came: "camera", match: null }, label };
    case "read":
      // Read by Claude, its spellings card not yet answered.
      return { ...base, kind: "raw", answer: ANSWERED, reading: READ("raw"), name: { text, placeholder: false } };
    case "named":
      return { ...answered, kind: "raw", reading: READ("raw") };
    case "hyperframes": {
      const project = { key: "main", name: projectName({ name: text, part: "main", id: idOf(i) }), madeAt: at, on: MAC, from: { file: video.file, bytes: video.bytes, modified: at }, workingCopy: { bytes: 16, seconds: video.seconds, fps: 30 }, opened: [at], handover: false, fromSuggestion: null, state: "opened" };
      return { ...answered, kind: "raw", reading: READ("raw"), app: { toolchain: PIN.version, projects: [project] } };
    }
    case "handed":
      return { ...answered, kind: "finished", reading: READ("finished"), finished: { revision: 1, at: `${day}T13:00:00-05:00`, on: MAC, handoff: `final/${text}.brimm-ops.json`, parts: {} } };
    case "session":
      return { ...base, kind: "session", answer: { ...ANSWERED, private: "yes" }, label, name: { text: `Session, ${day}`, placeholder: false }, session: { marked: AT, on: MAC, teachings: null, cleared: null } };
    case "plan":
      // A plan made in her chat: no video and no kind (episode.js newPlannedEpisode), its shot list set.
      return { kind: null, video: null, imported: { on: MAC, at }, files: {}, name: { text, placeholder: false }, answer: { state: "planned", by: "plan new", on: MAC, at, private: "no" },
        planned: { route: "script", title: text, voice: null, at, on: MAC, set: at, cues: [], shots: [{ n: 1, kind: "talking", what: "Open to the camera." }], lines: ["One."], filmed: null } };
    case "part":
      return { ...base, kind: null, answer: { state: "part", guess: null, seen: "wide, 1:00", came: "camera", match: null, by: "footage", on: MAC, at, private: "no" }, label, partOf: { id: plan, as: "talking", shot: null, client: false } };
    case "left":
      return { ...base, kind: null, answer: { state: "not for brimm-video", guess: null, seen: "", came: null, match: null }, label };
    case "archived":
      return { ...answered, kind: "raw", reading: READ("raw"), archived: { at: `${day}T12:00:00-05:00` } };
    default:
      throw new Error(`No made-up stage ${stage}.`);
  }
}

/** `n` made-up videos in the root of `t` (episodes.js setup), on this Mac on the light import: with `mix`, spread evenly over STAGES in turn
    (waiting, read, named, in HyperFrames, handed off, session, plan, footage part, left alone, archived), each part footage for the plan
    written just before it; without, every one named and waiting for HyperFrames. A handed-off video has its hand-off (version 2) in final/,
    and each video that has a recording has a small file in its place. `t.ctx.settings` becomes the light import's, as timeGuidePass gives
    them. With `projects`, each video in HyperFrames also has its project's folder in this Mac's work folder (settings.js episodeWork), as
    the app leaves one, so that the library looks in it for exports (exports.js exportsFound). Gives the videos' ids, how many are archived
    and how many are parts (neither of which the library lists as a video of its own). */
export function manyVideos(t, n, { mix = true, projects = false } = {}) {
  t.ctx.settings = { ...t.ctx.settings, import: "light", drop: "Drop" };
  const ids = [];
  let archived = 0;
  let parts = 0;
  let plan = null;
  for (let i = 0; i < n; i += 1) {
    const stage = mix ? STAGES[i % STAGES.length] : "named";
    const id = idOf(i);
    const record = recordOf(i, stage, plan);
    const found = episodeAs(t, { id, name: `2026-10-${dayOf(i)} Talk ${i + 1} (${MAC})`, record });
    if (record.video) writeFileSync(join(found.folder, record.video.file), "a recording");
    if (stage === "handed") {
      mkdirSync(join(found.folder, "final"), { recursive: true });
      writeFileSync(join(found.folder, record.finished.handoff), JSON.stringify({ format: "brimm-video hand-off", version: 2, revision: 1, video: { id, kind: "finished", name: record.name.text }, main: { file: `${record.name.text}.mov` } }));
    }
    if (stage === "hyperframes" && projects) {
      const dir = join(episodeWork(t.home, found.name), record.app.projects[0].name);
      mkdirSync(join(dir, "renders"), { recursive: true });
      writeFileSync(join(dir, "index.html"), "<!doctype html>");
    }
    if (stage === "plan") plan = id;
    if (stage === "archived") archived += 1;
    if (stage === "part") parts += 1;
    ids.push(id);
  }
  return { ids, archived, parts };
}

/** One `guide` with no words on the world of `t` (the pass `library` is built on), its lines collected: how long it took, in ms, its code
    and what it said. `over` lays other deps on it, as the timing script's real isWhole. */
export async function timeGuidePass(t, over = {}) {
  const said = [];
  const start = performance.now();
  const code = await editMain(["guide"], { ...t.ctx.deps, settings: t.ctx.settings, ...over, say: (line) => said.push(line) });
  return { ms: performance.now() - start, code, said };
}

/** One `library` on the world of `t`, as the window runs it: how long it took, in ms, its code, what it said and its one line read as JSON
    (null unless it said one line of JSON). `over` lays other deps on it, as the timing script's real isWhole and its settings with the HyperFrames app on. */
export async function timeLibrary(t, over = {}) {
  const said = [];
  const start = performance.now();
  const code = await editMain(["library"], { ...t.ctx.deps, settings: t.ctx.settings, ...over, say: (line) => said.push(line) });
  const ms = performance.now() - start;
  let line = null;
  try {
    line = said.length === 1 ? JSON.parse(said[0]) : null;
  } catch {
    line = null;
  }
  return { ms, code, said, line };
}

/** Every file of a folder at any depth with its size, its time and what it holds, and the folders' own times: what "unchanged" means. */
export function snapshotOf(dir) {
  const out = {};
  const walk = (at) => {
    out[at.slice(dir.length) || "/"] = [statSync(at).mtimeMs];
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[path.slice(dir.length)] = [statSync(path).size, statSync(path).mtimeMs, createHash("sha1").update(readFileSync(path)).digest("hex")];
    }
  };
  walk(dir);
  return out;
}

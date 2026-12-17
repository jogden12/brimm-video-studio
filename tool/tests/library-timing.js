// How long the guide pass and `library` take at 300 made-up videos (spec 2026-12-16, 5.2 Speed: a budget of 1 second on the Mac Studio). A
// script, not a test: `node tool/tests/library-timing.js` prints one line for each, the best of 5 runs after one warm-up. The first two lines
// are on library-world.js's world as the tests have it (the HyperFrames app off); the third is `library` with the app on, handing off
// version 2, and each video in HyperFrames with its project's folder, as on the Mac Studio, so that the library looks in them for exports.
// Each world is in a temporary folder, read with the real isWhole (dropbox.js), as on a Mac; every program is still a stand-in, and nothing
// touches the real home, Downloads or Dropbox. A run that does not end with 0 is a failure, said loudly, and no time is printed for it.
import { setup } from "./episodes.js";
import { manyVideos, timeGuidePass, timeLibrary } from "./library-world.js";

const VIDEOS = 300;
const RUNS = 5;
const BUDGET_MS = 1000;

/** The best of RUNS runs of `pass` after one warm-up, each checked by `check`, which throws on a run that went wrong. */
async function bestOf(pass, check) {
  const times = [];
  for (let run = 0; run <= RUNS; run += 1) {
    const result = await pass();
    check(result);
    // The first run warms up: its time is not counted.
    if (run > 0) times.push(result.ms);
  }
  return Math.round(Math.min(...times));
}

const guideChecked = ({ code, said }) => {
  if (code !== 0) throw new Error(`The guide pass ended with ${code}, not 0: ${said.slice(0, 3).join(" | ")}`);
  if (!said.includes("Under way:")) throw new Error(`The guide pass listed nothing under way: ${said.slice(0, 3).join(" | ")}`);
};
/** A library run that listed every video but the archived ones and the parts; and, when `found` is given, found that many videos' project
    folders, each video in HyperFrames with an Open of its main project, so that the time is of a library that looked in them. */
const libraryChecked = (listed, found = null) => ({ code, said, line }) => {
  if (code !== 0) throw new Error(`library ended with ${code}, not 0: ${said.slice(0, 1).join("").slice(0, 200)}`);
  if (!line || line.error) throw new Error(`library said no list: ${said.slice(0, 1).join("").slice(0, 200)}`);
  if (line.videos.length !== listed) throw new Error(`library listed ${line.videos.length} videos, not ${listed}`);
  if (found === null) return;
  const opened = line.videos.filter((v) => v.projects.some((p) => p.action && p.action.do === "run" && p.action.run[0] === "app")).length;
  if (opened !== found) throw new Error(`library found ${opened} project folders, not ${found}`);
};

const worlds = [];
try {
  const t = setup();
  worlds.push(t);
  const { archived, parts } = manyVideos(t, VIDEOS);
  // `isWhole: undefined` takes away episodes.js's stand-in, so that edit.js contextFor gives the real one.
  const real = { isWhole: undefined };
  const guideMs = await bestOf(() => timeGuidePass(t, real), guideChecked);
  console.log(`guide pass, ${VIDEOS} videos: ${guideMs} ms (budget ${BUDGET_MS} ms)`);
  const libraryMs = await bestOf(() => timeLibrary(t, real), libraryChecked(VIDEOS - archived - parts));
  console.log(`library, ${VIDEOS} videos: ${libraryMs} ms (budget ${BUDGET_MS} ms)`);

  const on = setup();
  worlds.push(on);
  const made = manyVideos(on, VIDEOS, { projects: true });
  // One video in ten is in HyperFrames (library-world.js STAGES), each with its project's folder: 30 of 300.
  const inHyperFrames = VIDEOS / 10;
  const settings = { ...on.ctx.settings, app: "hyperframes", handoffVersion: 2 };
  const onMs = await bestOf(() => timeLibrary(on, { ...real, settings }), libraryChecked(VIDEOS - made.archived - made.parts, inHyperFrames));
  console.log(`library, ${VIDEOS} videos, HyperFrames on with project folders (${inHyperFrames} found): ${onMs} ms (budget ${BUDGET_MS} ms)`);
} catch (e) {
  console.error(`library-timing FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  for (const t of worlds) t.done();
}

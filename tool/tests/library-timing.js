// How long the guide pass the library is built on takes at 300 made-up videos (spec 2026-12-16, 5.2 Speed: a budget of 1 second on the Mac
// Studio). A script, not a test: `node tool/tests/library-timing.js` prints one line, the best of 5 runs after one warm-up. The world is
// library-world.js's, in a temporary folder, read with the real isWhole (dropbox.js), as on a Mac; every program is still a stand-in, and
// nothing touches the real home, Downloads or Dropbox. A run that does not end with 0 is a failure, said loudly, and no time is printed.
import { setup } from "./episodes.js";
import { manyVideos, timeGuidePass } from "./library-world.js";

const VIDEOS = 300;
const RUNS = 5;
const BUDGET_MS = 1000;

const t = setup();
try {
  manyVideos(t, VIDEOS);
  // `isWhole: undefined` takes away episodes.js's stand-in, so that edit.js contextFor gives the real one.
  const pass = () => timeGuidePass(t, { isWhole: undefined });
  const times = [];
  for (let run = 0; run <= RUNS; run += 1) {
    const { ms, code, said } = await pass();
    if (code !== 0) throw new Error(`The guide pass ended with ${code}, not 0: ${said.slice(0, 3).join(" | ")}`);
    if (!said.includes("Under way:")) throw new Error(`The guide pass listed nothing under way: ${said.slice(0, 3).join(" | ")}`);
    // The first run warms up: its time is not counted.
    if (run > 0) times.push(ms);
  }
  console.log(`guide pass, ${VIDEOS} videos: ${Math.round(Math.min(...times))} ms (budget ${BUDGET_MS} ms)`);
} catch (e) {
  console.error(`library-timing FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  t.done();
}

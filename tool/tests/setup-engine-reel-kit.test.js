// The setup engine's Reel Kit hook, on the made-up Mac: at the end of a repair or an update, once the installer has ended with 0 and
// before Studio Check, the engine asks Reel Kit's update hook (reel-kit-install.js refreshReelKitPrograms) to set Reel Kit's programs up
// again, with the programs the app's own tools folder gives. A setup does not. The hook is a stand-in here (the harness's, or the
// test's own), so the real one never runs. It sends no bar and adds no part, writes only its state for a developer, never its why or a
// path, and nothing it does or throws makes the run fail.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PARTS } from "../setup/protocol.js";
import { drive, mac } from "./setup-harness.js";

const ENGINE = fileURLToPath(new URL("../setup/engine.js", import.meta.url));

const EVERY_APP = ["claude-app", "dropbox", "hyperframes"];

/** Has the installer's own check of Claude find an answer, as setup-engine.test.js has it. */
const answering = (m) => writeFileSync(join(m.dir, "says", "check-log"), "Claude answered from here.\n");

/** The lines the engine wrote for a developer about Reel Kit's programs. */
const reelKitLines = (errors) => errors.filter((line) => line.startsWith("Reel Kit's programs"));

/** Runs `check` on a made-up Mac, and takes the Mac away. */
async function withMac(options, check) {
  const m = mac(options);
  try {
    return await check(m);
  } finally {
    m.done();
  }
}

/** The answers a setup on a Mac that is already set up is given: every question but the review's is passed through. */
const HELD = { welcome: true, apps: "continue", review: true };
const heldAnswers = (event) => (event.event === "question" && Object.hasOwn(HELD, event.id) ? { answer: event.id, value: HELD[event.id] } : undefined);

describe("the engine's Reel Kit hook", () => {
  it("an update calls it once, with this Mac's home and the three programs of the app's tools, after the installer and before Studio Check", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events, errors, refreshes } = await drive(m, { run: "update" });
      assert.equal(code, 0, JSON.stringify(events.at(-1)));
      assert.deepEqual(refreshes.map((r) => r.home), [m.home]);
      assert.deepEqual(refreshes[0].options, { programs: { node: join(m.tools, "node"), ffmpeg: join(m.tools, "ffmpeg"), ffprobe: join(m.tools, "ffprobe") } });
      // The installer had ended with 0: the record of this build and the last run's code were written, and Studio Check had not run.
      assert.deepEqual([refreshes[0].setUp, refreshes[0].lastRun, refreshes[0].checksBefore], [142, "ok", 0]);
      assert.equal(events.at(-1).outcome, "updated");
      assert.deepEqual(reelKitLines(errors), ["Reel Kit's programs: fresh"]);
      // It sends no bar of its own: the parts are the protocol's, as before.
      assert.ok(events.filter((e) => e.event === "progress").every((e) => PARTS.includes(e.part)));
      assert.equal(JSON.stringify(events).includes("Reel Kit"), false);
    });
  });

  it("a repair calls it too", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events, errors, refreshes } = await drive(m, { run: "repair" });
      assert.equal(code, 0, JSON.stringify(events.at(-1)));
      assert.equal(refreshes.length, 1);
      assert.equal(refreshes[0].home, m.home);
      assert.equal(events.at(-1).outcome, "repaired");
      assert.deepEqual(reelKitLines(errors), ["Reel Kit's programs: fresh"]);
    });
  });

  it("a setup does not call it", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events, errors, refreshes } = await drive(m, { run: "setup", answers: heldAnswers });
      assert.equal(code, 0, JSON.stringify(events.at(-1)));
      assert.equal(events.at(-1).outcome, "installed");
      assert.deepEqual(refreshes, []);
      assert.deepEqual(reelKitLines(errors), []);
    });
  });

  it("an update whose installer fails does not call it", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      writeFileSync(join(m.dir, "exits", "installer"), "1");
      const { code, errors, refreshes } = await drive(m, { run: "update" });
      assert.equal(code, 1);
      assert.deepEqual(refreshes, []);
      assert.deepEqual(reelKitLines(errors), []);
    });
  });

  it("a refresh that throws or rejects is written as failed, and the run still ends done", async () => {
    const throwing = [
      () => {
        throw new Error("the refresh broke at /Users/someone/.reel-kit/tools/bin");
      },
      async () => {
        throw new Error("the refresh broke at /Users/someone/.reel-kit/tools/bin");
      }
    ];
    for (const [i, refreshReelKitPrograms] of throwing.entries()) {
      await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
        answering(m);
        const { code, events, errors, checks } = await drive(m, { run: "update", refreshReelKitPrograms });
        assert.equal(code, 0, `${i}: ${JSON.stringify(events.at(-1))}`);
        assert.equal(events.at(-1).event, "done", `${i}`);
        assert.equal(events.at(-1).outcome, "updated", `${i}`);
        assert.equal(events.some((e) => e.event === "error"), false, `${i}`);
        assert.equal(checks.length, 1, `${i}: Studio Check still runs`);
        assert.deepEqual(reelKitLines(errors), ["Reel Kit's programs: failed"], `${i}`);
        const said = `${JSON.stringify(events)}\n${errors.join("\n")}`;
        assert.equal(said.includes("the refresh broke"), false, `${i}`);
        assert.equal(said.includes(".reel-kit"), false, `${i}`);
      });
    }
  });

  it("nothing of its why reaches the run's events, and only its state reaches a developer", async () => {
    for (const state of ["fresh", "skipped", "done", "failed"]) {
      await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
        answering(m);
        const why = `A Reel Kit edit holds this Mac, in ${join(m.home, ".reel-kit")}.`;
        const { code, events, errors } = await drive(m, { run: "update", refreshReelKitPrograms: async () => ({ state, why }) });
        assert.equal(code, 0, state);
        assert.deepEqual(reelKitLines(errors), [`Reel Kit's programs: ${state}`], state);
        const said = `${JSON.stringify(events)}\n${errors.join("\n")}`;
        assert.equal(said.includes(why), false, state);
        assert.equal(said.includes("A Reel Kit edit"), false, state);
      });
    }
    // A state that is none of the four, a path among them, is written as failed: no path reaches a developer's line either.
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, errors } = await drive(m, { run: "repair", refreshReelKitPrograms: async () => ({ state: join(m.home, ".reel-kit"), why: "" }) });
      assert.equal(code, 0);
      assert.deepEqual(reelKitLines(errors), ["Reel Kit's programs: failed"]);
      assert.equal(errors.join("\n").includes(".reel-kit"), false);
    });
  });

  it("on a Mac the hook is reel-kit-install.js's, loaded only when a run reaches it, so the engine's own load does not grow", async () => {
    const source = readFileSync(ENGINE, "utf8");
    assert.equal(/^import [^;]*from "\.\.\/reel-kit-install\.js";/m.test(source), false, "no import of it when the engine loads");
    const body = source.slice(source.indexOf("async function refreshReelKitHere("), source.indexOf("async function finish("));
    assert.match(body, /const \{ refreshReelKitPrograms \} = await import\("\.\.\/reel-kit-install\.js"\);/);
    assert.match(body, /return refreshReelKitPrograms\(home, options\);/);
    assert.match(source, /refreshReelKitPrograms = refreshReelKitHere,/);
    const { refreshReelKitPrograms } = await import("../reel-kit-install.js");
    assert.equal(typeof refreshReelKitPrograms, "function");
  });
});

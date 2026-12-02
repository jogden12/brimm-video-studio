// The setup engine's last part, Studio Check (`check`), on the made-up Mac: it runs once at the end of a repair or an update, after
// set-up.json and the last run's code are written and before Done, and nothing it does or throws makes the run fail. A repair or an
// update that stops once its installer has started keeps its code for the next check; one that stops before leaves the last run as
// it was. Studio Check itself is a stand-in here (the harness's, or the test's own).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { updateCheck } from "../health.js";
import { readLastRun, writeLastRun } from "../health-status.js";
import { readSetUp, setUpFile } from "../set-up.js";
import { afterFinish } from "../upkeep.js";
import { readUpkeep, writeUpkeep } from "../upkeep-record.js";
import { WHOLE } from "./app-copy.js";
import { drive, mac } from "./setup-harness.js";

const EVERY_APP = ["claude-app", "dropbox", "hyperframes"];

/** Has the installer's own check of Claude find an answer, as setup-engine.test.js has it. */
const answering = (m) => writeFileSync(join(m.dir, "says", "check-log"), "Claude answered from here.\n");

/** The states the check bar went through, in order. */
const checkBars = (events) => events.filter((e) => e.event === "progress" && e.part === "check").map((e) => e.state);

/** Runs `check` on a made-up Mac, and takes the Mac away. */
async function withMac(options, check) {
  const m = mac(options);
  try {
    return await check(m);
  } finally {
    m.done();
  }
}

describe("the engine's Studio Check", () => {
  it("an update runs Studio Check once, after set-up.json and the last run are written, before Done", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events, checks } = await drive(m, { run: "update" });
      assert.equal(code, 0);
      assert.deepEqual(checks.map((c) => [c.home, c.app, c.tools, c.build.build, c.setUp, c.lastRun, typeof c.now, c.copyChecked]), [[m.home, m.app, m.tools, 142, 142, "ok", "number", true]]);
      assert.deepEqual(checkBars(events), ["running", "done"]);
      const at = (pred) => events.findIndex(pred);
      assert.ok(at((e) => e.part === "check") > events.findLastIndex((e) => e.part === "claude"));
      assert.ok(at((e) => e.part === "check" && e.state === "done") < at((e) => e.event === "step" && e.id === "done"));
      assert.deepEqual(events.slice(-2).map((e) => e.event), ["summary", "done"]);
      assert.equal(events.at(-1).outcome, "updated");
    });
  });

  it("a Studio Check that throws never fails the run", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events, errors } = await drive(m, { run: "update", studioCheck: async () => { throw new Error("boom"); } });
      assert.equal(code, 0);
      assert.deepEqual(checkBars(events), ["running", "failed"]);
      assert.equal(events.some((e) => e.event === "error"), false);
      assert.equal(events.at(-1).outcome, "updated");
      assert.equal(readSetUp(m.home), 142);
      // The throw is kept for a developer, with its stack, and reaches no note or summary.
      assert.ok(errors.some((line) => line.includes("boom")));
      assert.equal(JSON.stringify(events).includes("boom"), false);
    });
  });

  it("a Studio Check that gives nothing is skipped", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events } = await drive(m, { run: "repair", studioCheck: async () => null });
      assert.equal(code, 0);
      assert.deepEqual(checkBars(events), ["running", "skipped"]);
      assert.equal(events.at(-1).outcome, "repaired");
    });
  });

  it("a repair whose installer fails keeps its code for the next check, and no check runs", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      writeFileSync(join(m.dir, "exits", "installer"), "1");
      const { code, checks } = await drive(m, { run: "repair" });
      assert.equal(code, 1);
      assert.deepEqual(checks, []);
      assert.equal(readLastRun(m.home), "install");
    });
  });

  it("the check bar starts only after the installer's bar is done, so a window may tell the installer is over", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      const { code, events } = await drive(m, { run: "update" });
      assert.equal(code, 0);
      const at = (pred) => events.findIndex(pred);
      const installerDone = at((e) => e.event === "progress" && e.part === "installer" && e.state === "done");
      assert.ok(installerDone >= 0);
      assert.ok(at((e) => e.event === "progress" && e.part === "check" && e.state === "running") > installerDone);
    });
  });

  it("a copy whose build file is broken stops before any check, and a repair, which never reached its installer, leaves the last run as it was", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      writeLastRun(m.home, "ok");
      writeFileSync(join(m.checkout, "build.json"), "{");
      const { code, events, checks } = await drive(m, { run: "repair" });
      assert.equal(code, 1);
      assert.equal(events.at(-1).code, "damaged");
      assert.deepEqual(checkBars(events), []);
      assert.deepEqual(checks, []);
      assert.equal(readLastRun(m.home), "ok");
    });
  });

  /** A stage that says it is running, waits long enough for a line from the shell to be read, then says it is done or throws. */
  const slowStage = (part, { fail } = {}) => async ({ progress }) => {
    progress({ part, label: part, done: 0, total: null, state: "running" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (fail) throw new Error("the stage broke");
    progress({ part, label: part, done: 0, total: null, state: "done" });
    return "done";
  };
  const onModel = (line) => (event) => (event.event === "progress" && event.part === "model" && event.state === "running" ? line : undefined);

  it("an update cancelled while it stages, before its installer starts, leaves the last run as it was, and no check runs", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      writeLastRun(m.home, "ok");
      const { code, events, checks } = await drive(m, { run: "update", stages: { model: slowStage("model") }, answers: onModel({ cancel: true }) });
      assert.equal(code, 0);
      assert.equal(events.at(-1).outcome, "cancelled");
      assert.deepEqual(checks, []);
      assert.equal(readLastRun(m.home), "ok");
    });
  });

  it("an update stopped by a line it cannot take, before its installer starts, leaves the last run as it was", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      writeLastRun(m.home, "ok");
      const { code, events } = await drive(m, { run: "update", stages: { model: slowStage("model") }, answers: onModel("not json") });
      assert.equal(code, 1);
      assert.equal(events.at(-1).code, "protocol");
      assert.equal(readLastRun(m.home), "ok");
    });
  });

  it("a repair stopped by a fault of the engine's own, before its installer starts, leaves the last run as it was", async () => {
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      writeLastRun(m.home, "ok");
      const { code, events } = await drive(m, { run: "repair", stages: { model: slowStage("model", { fail: true }) } });
      assert.equal(code, 1);
      assert.equal(events.at(-1).code, "engine");
      assert.equal(readLastRun(m.home), "ok");
    });
  });

  it("a setup that is cancelled writes no last run", async () => {
    await withMac({}, async (m) => {
      const { code, events } = await drive(m, { run: "setup", answers: (event) => (event.event === "question" && event.id === "welcome" ? { cancel: true } : undefined) });
      assert.equal(code, 0);
      assert.equal(events.at(-1).outcome, "cancelled");
      assert.equal(readLastRun(m.home), null);
    });
  });

  it("a status run sends no check bar", async () => {
    await withMac({ settings: "installed", apps: EVERY_APP }, async (m) => {
      const { code, events, checks } = await drive(m, { run: "status" });
      assert.equal(code, 0);
      assert.deepEqual(checkBars(events), []);
      assert.deepEqual(checks, []);
    });
  });
});

describe("a finish of this build that upkeep saw fail, once a run ends well", () => {
  /** The app copy's build, as buildOf gives it. */
  const BUILD = { mode: "installed", ...WHOLE, broken: false };
  const T = Date.parse("2026-12-02T10:00:00.000Z");
  /** A Studio Check that answers only the update check, the real one, as the run's own check sees it. */
  const updateChecks = () => {
    const seen = [];
    return { seen, studioCheck: async ({ home, build }) => (seen.push(updateCheck({ home, build })), {}) };
  };
  /** Upkeep's record after `n` finishes of build 142 that ended with `code`, as upkeep writes it. */
  const failedFinishes = (home, n, code = "root") => {
    for (let i = 0; i < n; i++) writeUpkeep(home, afterFinish(readUpkeep(home), BUILD, { code }, true, T + i * 900000));
    return readUpkeep(home);
  };

  it("an update that ends well, upkeep's retry or the window's after three, reports update ok from its own check", async () => {
    for (const failures of [1, 3]) {
      await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
        answering(m);
        const before = failedFinishes(m.home, failures);
        assert.equal(before.outcome.code, "root");
        assert.equal(updateCheck({ home: m.home, build: BUILD }), "fail:unfinished");
        const { seen, studioCheck } = updateChecks();
        const { code } = await drive(m, { run: "update", studioCheck });
        assert.equal(code, 0);
        assert.deepEqual(seen, ["ok"], `${failures} failures`);
        // The engine writes nothing of upkeep's: its record is upkeep's own.
        assert.deepEqual(readUpkeep(m.home), before);
      });
    }
  });

  it("an outcome of this build that no failed finish wrote is still said: a repair does not hide an update's fault", async () => {
    await withMac({ settings: "installed", record: "this", apps: EVERY_APP }, async (m) => {
      answering(m);
      // The updater's step ended needing a person: upkeep's `ended` writes no finish.
      writeUpkeep(m.home, { version: 1, finish: null, outcome: { code: "needs-person", build: 142, at: new Date(T).toISOString() }, looked: { at: new Date(T).toISOString() } });
      const { seen, studioCheck } = updateChecks();
      assert.equal((await drive(m, { run: "repair", studioCheck })).code, 0);
      assert.deepEqual(seen, ["fail:needs-person"]);
    });
    await withMac({ settings: "installed", record: "older", apps: EVERY_APP }, async (m) => {
      answering(m);
      // A finish of this build failed, and an outcome of another kind was written after it.
      const record = failedFinishes(m.home, 1);
      writeUpkeep(m.home, { ...record, outcome: { code: "timeout", build: 142, at: new Date(T + 3600000).toISOString() } });
      const { seen, studioCheck } = updateChecks();
      assert.equal((await drive(m, { run: "update", studioCheck })).code, 0);
      assert.deepEqual(seen, ["fail:timeout"]);
    });
  });

  it("a run whose set-up.json cannot be written still reports the update unfinished", async () => {
    await withMac({ settings: "installed", record: "none", apps: EVERY_APP }, async (m) => {
      answering(m);
      mkdirSync(join(setUpFile(m.home), "held"), { recursive: true });
      failedFinishes(m.home, 1);
      const { seen, studioCheck } = updateChecks();
      assert.equal((await drive(m, { run: "update", studioCheck })).code, 0);
      assert.deepEqual(seen, ["fail:unfinished"]);
    });
  });
});

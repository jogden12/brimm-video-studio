# Reel Kit Set Up Back to Back: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upkeep's Reel Kit chore runs setup stages one after another inside one quiet run, while the Mac stays quiet, on AC power, unwanted by any waiter, and within 60 minutes.

**Architecture:**
- `reelKitChore` (tool/upkeep.js) takes the kit in hand once, then loops `quietStep`. It goes on after an answer that leaves more to do (`goesOn`), but only while the run's `goOn()` says yes, and hands each such answer to `onStage`.
- `runDeps` builds `goOn` from `reelKitGoOn`, which checks quietWhy, updatingWhy, runLockHolder, the power (`onMains`), the stop signal and REEL_KIT_RUN_MS.
- `decide` gives an `onStage` that writes upkeep's record and log line, as it does for the last answer.
- `reelkit status` gains one line for a Mac whose BRIMM Video holds the kit zip.

**Tech Stack:** Node 22 ES modules, `node:test`, no packages.

**Spec:** `docs/superpowers/specs/2026-12-03-reel-kit-back-to-back-design.md`

## Global Constraints

- Node 22 or later, no npm packages. Tests run with `cd tool && node --test`. No test calls the real `claude`, HyperFrames, HeyGen or the network.
- Write a failing test first, then the code (CLAUDE.md).
- `REEL_KIT_RUN_MS = 3600000` (60 min). No stage begins after it. `QUIET_STEP_MS` stays 1200000.
- AC power is read from `/usr/bin/pmset -g ps` with a 5000 ms timeout. Only a first line containing `'AC Power'` counts as mains; anything else, or a read that fails, counts as battery.
- Log and status lines are fixed words, never a path.
- The hand-off contract files, `madeBy`, `tool/shared/`, `tool/lib.js` and `tool/run.js` are not touched.
- No launch agent and no install.sh change. Nothing is installed or released.

## Review Focus

1. **The signal fires during a stage.** quietStep answers waiting/stopped, the loop stops, and the scratch is taken away once. Test in Task 2.
2. **`onStage` throws** (a record that can't be written). The loop stops and returns that answer, so `decide` writes it once more, and nothing throws. Test in Task 2.
3. **pmset is missing or hangs.** That counts as no AC, and the run does one stage. Test in Task 1.
4. **A clock that jumps back during the run.** `now() - started` goes negative. Treat any elapsed time outside [0, REEL_KIT_RUN_MS) as over the limit, the careful side. Test in Task 3.
5. **A run-lock taken by this upkeep process itself.** runLockHolder ignores this pid, so the loop is never stopped by its own Studio Check lock, which is let go before the chore anyway. Covered by Task 3's holder test using another live pid.

---

### Task 1: `goesOn` and `onMains`

**Files:**
- Modify: `tool/upkeep.js` (beside REEL_KIT_HELD_MS)
- Test: `tool/tests/upkeep.test.js` (new `describe("Reel Kit back to back")`)

**Interfaces:**
- Produces:
  - `export const REEL_KIT_RUN_MS = 3600000`.
  - `export function goesOn(got) -> boolean`: true for state "done" with `total > 0 && done < total`, or for state "waiting" with reason "slice". Pure.
  - `export function onMains({ run = spawnSync } = {}) -> boolean`: runs `/usr/bin/pmset`, `["-g", "ps"]`, `{ encoding: "utf8", timeout: 5000 }`. True only for status 0 with a first line that includes `'AC Power'`. Never throws.

- [ ] **Step 1: Write the failing tests**

```js
it("goesOn: a stage done with parts left, or a slice, goes on; nothing else does", () => {
  assert.equal(REEL_KIT_RUN_MS, 3600000);
  assert.equal(goesOn({ state: "done", reason: "", done: 3, total: 11 }), true);
  assert.equal(goesOn({ state: "waiting", reason: "slice", done: 6, total: 11 }), true);
  for (const got of [
    { state: "done", reason: "", done: 11, total: 11 }, { state: "done", reason: "", done: 0, total: 0 },
    { state: "fresh", reason: "", done: 11, total: 11 }, { state: "waiting", reason: "room", done: 6, total: 11 },
    { state: "waiting", reason: "stopped", done: 6, total: 11 }, { state: "waiting", reason: "notYet", done: 0, total: 0 },
    { state: "skipped", reason: "busy", done: 0, total: 0 }, { state: "skipped", reason: "updating", done: 0, total: 0 },
    { state: "failed", reason: "failing", done: 6, total: 11 }, { state: "stale", reason: "", done: 6, total: 11 }, null
  ]) assert.equal(goesOn(got), false, JSON.stringify(got));
});
it("onMains: only pmset's AC Power line is mains; battery, a failure or a throw is not", () => {
  const ran = [];
  const with_ = (r) => onMains({ run: (p, a, o) => (ran.push([p, a, o.timeout]), typeof r === "function" ? r() : r) });
  assert.equal(with_({ status: 0, stdout: "Now drawing from 'AC Power'\n -InternalBattery-0 ...\n" }), true);
  assert.deepEqual(ran[0], ["/usr/bin/pmset", ["-g", "ps"], 5000]);
  assert.equal(with_({ status: 0, stdout: "Now drawing from 'Battery Power'\n" }), false);
  assert.equal(with_({ status: 1, stdout: "Now drawing from 'AC Power'\n" }), false);
  assert.equal(with_({ status: null, error: new Error("ETIMEDOUT"), stdout: "" }), false);
  assert.equal(with_(() => { throw new Error("ENOENT"); }), false);
});
```

- [ ] **Step 2: Run it.** `cd tool && node --test --test-name-pattern="goesOn|onMains" tests/upkeep.test.js`. Expected: FAIL, the names are not exported.
- [ ] **Step 3: Implement `REEL_KIT_RUN_MS`, `goesOn(got)` and `onMains({ run })` in `tool/upkeep.js`,** each with a comment in the file's own style.
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(upkeep): goesOn and onMains for Reel Kit set up back to back`

### Task 2: the chore's loop

**Files:**
- Modify: `tool/upkeep.js` reelKitChore and its doc comment
- Test: `tool/tests/upkeep.test.js`

**Interfaces:**
- Consumes: `goesOn` (Task 1).
- Produces: `reelKitChore({ ..., goOn = () => false, onStage = () => {} })`.
  - It calls `kitInHand` once and loops `quietStep`. After each mapped answer `got`:
    - if `!goesOn(got)`, return `got`;
    - else if `!goOn()`, return `got`;
    - else call `onStage(got)`; if that throws, return `got`; otherwise go on.
  - The first `quietStep` call has no `keepAwake` key. Every later call passes `keepAwake: () => {}`, since the first caffeinate lasts until the process ends.
  - `takeAwayScratch` is called once, after the loop, whatever happened.
  - A `quietStep` that throws mid-loop gives `failed`/`failing`, as today.
  - The answer shape is unchanged.

- [ ] **Step 1: Write the failing tests.** A stand-in kit as in the existing chore test: `quietStep` answers from a queue and records its args.
  - `"the chore sets stages up back to back while goOn says yes, handing each to onStage but the last"`:
    - queue: done 1/11, done 2/11, waiting slice 6/11, done 7/11, failed failing 7/11 models code 22; `goOn = () => true`;
    - expect 5 quietStep calls and the returned answer to be the failed one;
    - expect `onStage` to get the first four answers in order;
    - expect `kitInHand` called once and `takeAwayScratch` called once;
    - expect call 1 to have no `"keepAwake"` key, and calls 2 to 5 to have a function `keepAwake` that returns undefined.
  - `"each answer that does not go on ends the loop at once"`: for each of done 11/11, fresh, waiting room, waiting stopped, skipped busy, skipped updating, stale and failed as the second answer, with done 1/11 first: 2 calls, that answer returned, `onStage` got only the first.
  - `"goOn saying no ends the loop after the stage it was asked after"`: `goOn` true, true, then false; queue of done 1, 2, 3, 4/11. Expect 3 calls, done 3/11 returned, `onStage` got 1 and 2, and `goOn` asked 3 times.
  - `"without goOn the chore does one stage, as before"`: done 1/11 with no hooks gives 1 call.
  - `"an onStage that throws ends the loop with that answer"`: expect 1 call, done 1/11 returned, no throw.
  - `"a stage that throws mid-loop is failed, and the scratch is taken away once"`: expect `FAILED`, `onStage` got the first, and `takeAwayScratch` called once.
- [ ] **Step 2: Run them.** `node --test --test-name-pattern="back to back|goOn|onStage" tests/upkeep.test.js`. Expected: FAIL, since only one stage runs.
- [ ] **Step 3: Implement the loop in `reelKitChore`.** Keep the existing answer mapping in one local `answerOf(got)`. Update the doc comment: back to back while `goOn`, `onStage` per stage, keepAwake once, and why the locks are not held across stages.
- [ ] **Step 4: Run the whole file.** `node --test tests/upkeep.test.js`. Expected: PASS, the old chore tests included.
- [ ] **Step 5: Commit.** `feat(upkeep): Reel Kit's chore sets stages up back to back while the run says go on`

### Task 3: the run's `goOn` and `onStage`

**Files:**
- Modify: `tool/upkeep.js` (new `reelKitGoOn`, `runDeps`, `decide`)
- Test: `tool/tests/upkeep.test.js` (the world helper, runDeps tests, decide tests)

**Interfaces:**
- Consumes: `REEL_KIT_RUN_MS` and `onMains` (Task 1), and `reelKitChore`'s `goOn`/`onStage` (Task 2).
- Produces:
  - `export function reelKitGoOn({ signal, started, now, quiet, updating, holder, power, limitMs = REEL_KIT_RUN_MS }) -> () => boolean`.
    - True only when `!signal?.aborted`, `0 <= now() - started < limitMs`, `quiet() === ""`, `updating() === ""`, `holder() === 0` and `power() === true`, asked in that order and stopping at the first no.
    - Any throw is false.
  - `runDeps`'s `reelKit({ root, onStage })` calls `runChore({ home, root, tools, signal, onStage, goOn })`, with `goOn = reelKitGoOn({ signal: chore.stop.signal, started: now(), now, quiet: () => quietWhy({ home, now: now() }), updating: () => updatingWhy({ home, now: now() }), holder: () => runLockHolder({ home }), power: () => onMains() })`.
  - `decide` calls `deps.reelKit({ root, onStage })`, where `onStage(got)` writes `afterReelKit` to upkeep's record and tells `reelKitLine(got)`, exactly as for the last answer. Factor these into one local `recordReelKit(got)`, used by both.

- [ ] **Step 1: Write the failing tests.**
  - `"reelKitGoOn says go on only while quiet, with no update marker, no run-lock holder, on mains, unstopped and inside the hour"`: with stand-ins all good it is true. Then each one alone made bad gives false:
    - `quiet` gives `CHAT_RECENT`;
    - `updating` gives "x";
    - `holder` gives 42;
    - `power` gives false;
    - the signal is aborted;
    - `now` is `started + REEL_KIT_RUN_MS`;
    - `now` is `started - 1` (a clock gone back);
    - `quiet` throws.

    At `started + REEL_KIT_RUN_MS - 1` it is true.
  - `"a take-over, a setup's lock or a chat that begins during stage 3 stops the chore before stage 4"`, with a real temp home:
    - build `goOn = reelKitGoOn({ ..., quiet: () => quietWhy({ home, now: NOW, agentPid: null }), updating: () => updatingWhy({ home, now: NOW }), holder: () => runLockHolder({ home }), power: () => true })`;
    - run `reelKitChore` with a stand-in kit whose `quietStep`, on its third call, does one of:
      - (a) `markUpdating({ home, now: NOW })`;
      - (b) `takeRunLock({ home, pid: process.ppid })`, a live pid that isn't this process;
      - (c) `noteChat({ home, now: NOW })`, using busy.js's writer, whatever its options are;
    - each time it answers done n/11. Expect exactly 3 quietStep calls each time.
  - Update `"the run's own deps give Reel Kit's chore the program's stop signal"`:
    - the keys become `["goOn", "home", "onStage", "root", "signal", "tools"]`;
    - `made.reelKit({ root, onStage })` passes `onStage` through;
    - `asked[0].goOn` is a function.
  - `"each stage the chore hands on is written to upkeep's record and log as it comes"`, using the world helper:
    - the `reelKit` stand-in calls `args.onStage(done 1/11 kit)` and checks `readUpkeep(w.home).reelKit` is done 1/11 at that moment;
    - it then calls `onStage(done 2/11 python)` and returns done 3/11 venv;
    - expect the record to end at done 3/11, and told to be `["Reel Kit: kit done", "Reel Kit: python done", "Reel Kit: venv done"]`.
  - In the world helper, record only `{ root }` from the reelKit args, so the existing `[{ root: w.root }]` assertions stand, and keep `onStage` for the new test.
- [ ] **Step 2: Run them.** Expected: FAIL, since `reelKitGoOn` is not exported and `onStage` is not given.
- [ ] **Step 3: Implement `reelKitGoOn`, wire it into `runDeps.reelKit`, and add `recordReelKit` with `onStage` in `decide`.** Update the decide comment: the chore may run several stages, each written as it ends, and the run lasts at most REEL_KIT_RUN_MS plus one stage.
- [ ] **Step 4: Run the file, then the suite.** `node --test tests/upkeep.test.js`, then `cd tool && node --test`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(upkeep): the run lets Reel Kit's chore go on while quiet, unwaited for, on mains and within the hour, and records each stage`

### Task 4: `reelkit status` on a Mac with the kit zip

**Files:**
- Modify: `tool/reel-kit-commands.js` (INSTALL_SAY, statusCommand and its comment)
- Modify: `README.md` (the `reelkit status` row: one sentence for the new line, word for word)
- Test: `tool/tests/edit-reelkit-install.test.js`

**Interfaces:**
- Produces: `INSTALL_SAY.byItself(version)`, which says: `` `Reel Kit${v(version)} sets itself up on this Mac while it's quiet, so nothing is needed from you.` ``
  - statusCommand says it in place of `INSTALL_SAY.none` when there is no install result, Reel Kit is not ready, and `sharedKitZip(ctx.settings?.root)` (from reel-kit-install.js) is a file.
  - A root that is missing or not a string, or a look that throws, keeps `none`.

- [ ] **Step 1: Write the failing test** `"says Reel Kit sets itself up, not none, on a Mac whose BRIMM Video holds the kit zip"`:
  - On `mac()` with no zip, status gives `[INSTALL_SAY.none]`.
  - Write a file at `sharedKitZip(<the test settings' root>)`. Status gives `[INSTALL_SAY.byItself(PIN.version)]`.
  - With a chore record under way (done 3/11), it gives `INSTALL_SAY.quiet(...)`, unchanged.
  - With an install result, the result's own lines, unchanged.
  - With the zip taken away, `none` again.
  - `byItself`'s text holds no "/".
- [ ] **Step 2: Run it.** `node --test --test-name-pattern="sets itself up" tests/edit-reelkit-install.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement it, and add the README sentence.**
- [ ] **Step 4: Run the README readers and the suite.** `cd tool && node --test`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(reelkit): status says Reel Kit sets itself up on a Mac whose BRIMM Video holds the kit zip`

### Task 5: documents

**Files:**
- Modify: `docs/wiki/architecture.md` (the Reel Kit-by-itself line: back to back while quiet, on mains, within the hour)
- Modify: `docs/memory/progress.md` (release 3: back to back on its branch, PR open, not merged)
- Modify: `docs/memory/decisions.md` (the 60 minutes, AC only, and loop in the chore, each with its why)
- Modify: `tool/reel-kit-install.js` comments that say "one stage a call" for upkeep's chore. quietStep still does one stage a call; only the chore's description changes.

- [ ] **Step 1: Make the edits.** Run `cd tool && node --test`. Expected: PASS, since some tests read README and the docs.
- [ ] **Step 2: Commit.** `docs: Reel Kit set up back to back`
